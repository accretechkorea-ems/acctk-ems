-- RLS 선언이 없던 표 넷 (2026-11-28, 야간5 6 · 보안 조사 상-1)
--
-- 근거: docs/security-audit-20261127.md 상-1
--   `notifications` · `holding_notes` · `inventory_items` · `suggestions` —
--   저장소의 어느 *.sql 에도 `enable row level security` 가 없다.
--
-- ── 먼저 본 것 (2026-11-28, 읽기만) ───────────────────────────────────────
--   anon 키로(로그인 없이) 네 표를 읽어 보면 **401** 이다. 즉 **바깥에는 닫혀 있다** —
--   조사가 걱정한 「누구나」는 아니었다. 남은 위험은 **로그인한 사람끼리**다:
--   로그인만 하면 남의 알림을 읽고, 남의 건의를 고칠 수 있다.
--
-- ── 지금 화면이 하는 일을 깨지 않는다 ─────────────────────────────────────
--   정책을 「본인 것만」으로 좁히면 **멈추는 화면이 있다**. 그래서 하는 일을 먼저 적고
--   그 일만 허락한다.
--
--     notifications    브라우저가 **남에게** 알림을 만든다(여섯 자리) — 결재 차례·배정 알림.
--                      → 읽기는 **내 것만**, 쓰기는 로그인 전원(남에게 보내야 한다),
--                        고치기는 **내 것만**(읽음 표시), 지우기는 두지 않는다.
--     holding_notes    홀딩 쪽지 — 같은 홀딩을 보는 사람이 함께 읽는다.
--                      → 읽기 전원, 쓰기 전원, 고치기·지우기는 **쓴 사람만**.
--     inventory_items  재고 — 함께 보고 함께 고친다(수량·위치).
--                      → 읽기·쓰기·고치기 전원, 지우기는 두지 않는다.
--     suggestions      건의 — 글쓴이가 아닌 사람이 고치거나 지울 수 있었다(조사의 지적).
--                      → 읽기 전원(관리자가 답해야 한다), 쓰기 전원,
--                        고치기·지우기는 **글쓴이만**.
--
--   서버 라우트는 service_role 이라 RLS 를 지나지 않는다 — 관리자 답변(admin_reply)·
--   일괄 처리는 그대로 돈다.
--
-- ── 코드 쪽 폴백 ──────────────────────────────────────────────────────────
--   적용 전에도 화면은 지금 그대로다(정책이 없으면 RLS 도 없다). 적용 **뒤에** 혹시
--   막히는 자리가 있으면 42501 로 떨어지는데, 그 자리는 전부 **실패해도 본 일을 막지
--   않는** 길이다(알림 쓰기·쪽지). 막히면 이 파일의 해당 정책만 넓히면 된다.
--
-- 재실행해도 안전하다(drop policy if exists → create).

-- ═══════════════════════════════════════════════════════════════════════════
-- [0단계] 적용 전에 **먼저 돌려 보고** 눈으로 확인한다. 아무것도 바꾸지 않는다.
-- ═══════════════════════════════════════════════════════════════════════════

-- 0-1. 지금 RLS 가 켜져 있나. (relrowsecurity = false 면 꺼져 있다)
select relname, relrowsecurity, relforcerowsecurity
  from pg_class
 where relname in ('notifications', 'holding_notes', 'inventory_items', 'suggestions')
 order by relname;

-- 0-2. 이미 붙어 있는 정책이 있나. (0줄이면 없다)
select schemaname, tablename, policyname, cmd, roles
  from pg_policies
 where tablename in ('notifications', 'holding_notes', 'inventory_items', 'suggestions')
 order by tablename, policyname;

-- 0-3. 줄 수 — 켠 뒤에도 같은 수가 보여야 한다(관리자 눈으로).
select
  (select count(*) from notifications)   as 알림,
  (select count(*) from holding_notes)   as 홀딩쪽지,
  (select count(*) from inventory_items) as 재고,
  (select count(*) from suggestions)     as 건의;

-- 0-4. 사람을 가리는 칸 — 이메일로 engineers 를 찾는다(다른 표의 정책과 같은 방식).
select engineer_id, email from engineers where email = auth.jwt() ->> 'email';

-- ═══════════════════════════════════════════════════════════════════════════
-- [본문] 트랜잭션 하나.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

-- 로그인한 사람의 engineer_id — 정책마다 다시 적지 않으려고 함수 하나로 둔다.
create or replace function public.current_engineer_id()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select e.engineer_id from public.engineers e
   where e.email = auth.jwt() ->> 'email'
   limit 1
$$;

comment on function public.current_engineer_id() is
  '로그인한 사람의 engineer_id. RLS 정책이 쓴다(2026-11-28, 야간5 6).';

grant execute on function public.current_engineer_id() to authenticated;

-- ── ① notifications — 내 알림만 읽는다 ───────────────────────────────────
alter table public.notifications enable row level security;

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select to authenticated
  using (engineer_id = public.current_engineer_id());

-- 쓰기는 전원이다 — 브라우저가 **남에게** 알림을 만든다(결재 차례·배정).
drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications
  for insert to authenticated
  with check (true);

-- 읽음 표시는 **내 것만**.
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update to authenticated
  using (engineer_id = public.current_engineer_id())
  with check (engineer_id = public.current_engineer_id());

-- 지우는 길은 두지 않는다.

-- ── ② holding_notes — 함께 읽고, 고치는 것은 쓴 사람만 ───────────────────
alter table public.holding_notes enable row level security;

drop policy if exists holding_notes_select on public.holding_notes;
create policy holding_notes_select on public.holding_notes
  for select to authenticated using (true);

drop policy if exists holding_notes_insert on public.holding_notes;
create policy holding_notes_insert on public.holding_notes
  for insert to authenticated with check (true);

drop policy if exists holding_notes_update on public.holding_notes;
create policy holding_notes_update on public.holding_notes
  for update to authenticated
  using (engineer_id = public.current_engineer_id())
  with check (engineer_id = public.current_engineer_id());

drop policy if exists holding_notes_delete on public.holding_notes;
create policy holding_notes_delete on public.holding_notes
  for delete to authenticated
  using (engineer_id = public.current_engineer_id());

-- ── ③ inventory_items — 함께 보고 함께 고친다 ────────────────────────────
alter table public.inventory_items enable row level security;

drop policy if exists inventory_items_select on public.inventory_items;
create policy inventory_items_select on public.inventory_items
  for select to authenticated using (true);

drop policy if exists inventory_items_insert on public.inventory_items;
create policy inventory_items_insert on public.inventory_items
  for insert to authenticated with check (true);

drop policy if exists inventory_items_update on public.inventory_items;
create policy inventory_items_update on public.inventory_items
  for update to authenticated using (true) with check (true);

-- 지우는 길은 두지 않는다 — 재고 줄은 수량 0 으로 두지 지우지 않는다.

-- ── ④ suggestions — 고치고 지우는 것은 **글쓴이만** ──────────────────────
alter table public.suggestions enable row level security;

drop policy if exists suggestions_select on public.suggestions;
create policy suggestions_select on public.suggestions
  for select to authenticated using (true);

drop policy if exists suggestions_insert on public.suggestions;
create policy suggestions_insert on public.suggestions
  for insert to authenticated
  with check (engineer_id = public.current_engineer_id());

drop policy if exists suggestions_update on public.suggestions;
create policy suggestions_update on public.suggestions
  for update to authenticated
  using (engineer_id = public.current_engineer_id())
  with check (engineer_id = public.current_engineer_id());

drop policy if exists suggestions_delete on public.suggestions;
create policy suggestions_delete on public.suggestions
  for delete to authenticated
  using (engineer_id = public.current_engineer_id());

commit;

notify pgrst, 'reload schema';

-- ═══════════════════════════════════════════════════════════════════════════
-- [확인] 적용 뒤에 돌린다.
-- ═══════════════════════════════════════════════════════════════════════════

-- 넷 다 켜져 있어야 한다.
select relname, relrowsecurity from pg_class
 where relname in ('notifications', 'holding_notes', 'inventory_items', 'suggestions')
 order by relname;

-- 정책이 붙었나. (알림 3 · 홀딩쪽지 4 · 재고 3 · 건의 4 = 14줄)
select tablename, policyname, cmd from pg_policies
 where tablename in ('notifications', 'holding_notes', 'inventory_items', 'suggestions')
 order by tablename, cmd, policyname;

-- 사람 하나로 눈으로 본다(그 사람 세션에서) — 내 알림만 보이는지.
--   select count(*) from notifications;            ← 내 것만큼
--   select count(*) from suggestions;              ← 전부(관리자가 답해야 한다)
--   update suggestions set title = title where suggestion_id = <남의 것>;  ← 0행이어야 한다
