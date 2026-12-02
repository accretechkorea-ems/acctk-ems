-- 명함 **읽는 범위를 주인으로** 좁힌다 — RLS (2026-12-02)
--
-- ── 왜 ───────────────────────────────────────────────────────────────────
--   지금 정책은 `using (true)` 다 — 로그인한 사람이면 **전원의 명함을 다 읽는다**.
--   화면이 제 것만 그려도 줄은 이미 브라우저까지 내려와 있다. 명함은 받은 사람의
--   인맥이고 그 집계가 곧 실적이라, 읽는 범위부터 주인으로 좁힌다.
--
--     owner_engineer_id = 나   읽는다.
--     내가 담은 줄            읽는다 — 대신 담아 준 뒤 **검토 화면**이 그 줄을 쓴다
--                             (app/api/cards/import 는 draft 를 engineer_id 로 찾는다).
--                             승인된 뒤로는 목록에 서지 않는다(화면이 주인만 남긴다).
--     super_admin             전부.
--     그 밖(admin 포함)       남의 명함은 **한 줄도** 읽지 못한다.
--
--   쓰기 정책은 종전대로 **두지 않는다** — 쓰는 길은 service role 라우트뿐이고,
--   그 라우트가 줄마다 같은 규칙으로 한 번 더 판정한다
--   (lib/businessCardBulk.ts 의 canSeeCard = canEditCard = canDeleteCard).
--
-- ── ⚠ 순서가 있다 ────────────────────────────────────────────────────────
--   **db/cards_owner_20261201.sql 을 먼저 돌려야 한다**(미적용). 이 파일의 정책이
--   `owner_engineer_id` 를 이름으로 부르므로, 그 칸이 없으면 create policy 가 멈춘다.
--   [0단계] ②가 그것을 먼저 보여 준다.
--
--   `engineers.role` 은 있어도 없어도 된다 — 아래 판정은 to_jsonb 로 꺼내 보고
--   없으면 옛 `permission_level` 로 떨어진다(lib/permissions.ts 의 rawRole 과 같은 순서).
--
-- ── 적용 전에도 화면은 돈다 ──────────────────────────────────────────────
--   화면이 이미 조회에 범위를 얹고(app/cards/page.tsx 의 scope) 거르기도 한다
--   (lib/businessCardQuery.ts 의 applyCardFilter). 이 파일은 **그 울타리를 DB 에**
--   한 벌 더 두는 것이다 — 주소를 손으로 고치거나 열쇠로 직접 묻는 길까지 막는다.
--
-- 재실행 안전 — create or replace function · drop policy if exists.


-- ════════════════════════════════════════════════════════════════
-- [0단계] 지금 어떻게 되어 있나 — 돌리기 전에 본다
-- ════════════════════════════════════════════════════════════════
--
-- ① 지금 걸린 정책. `business_cards_select_authenticated` 가 qual = true 로 나온다.
--   select policyname, cmd, roles::text, qual, with_check
--     from pg_policies
--    where schemaname = 'public' and tablename in ('business_cards', 'business_card_events')
--    order by tablename, policyname;
--
-- ② 주인 칸이 있나 — **없으면 여기서 멈추고** db/cards_owner_20261201.sql 을 먼저 돌린다.
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'business_cards'
--      and column_name = 'owner_engineer_id';                 → 1행이어야 한다
--
-- ③ 역할 칸이 있나(없어도 된다 — 옛 깃발로 떨어진다).
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'engineers'
--      and column_name in ('role', 'permission_level')
--    order by column_name;
--
-- ④ 좁힌 뒤 누가 몇 장을 보게 되나 — 돌리기 전에 가늠해 본다(service role 로 읽는다).
--   select coalesce(owner_engineer_id, engineer_id) as owner, count(*)
--     from public.business_cards
--    where deleted_at is null
--    group by 1 order by 2 desc;
--
-- ⑤ 되돌리는 길 — 이 파일을 돌린 뒤 문제가 생기면 이 두 줄로 옛 모습으로 돌아간다.
--   drop policy if exists "business_cards_select_owner" on public.business_cards;
--   create policy "business_cards_select_authenticated"
--     on public.business_cards for select to authenticated using (true);


-- ════════════════════════════════════════════════════════════════
-- [1단계] 지금 묻는 사람은 누구인가 — 함수 둘
-- ════════════════════════════════════════════════════════════════
--
-- security definer 로 둔다. 정책 안에서 engineers 를 읽어야 하는데, 그 표의 RLS 가
-- 앞으로 좁혀지면 정책이 조용히 **아무것도 못 보게** 되기 때문이다.
-- search_path 를 박아 둔다(definer 함수의 기본 조심).

create or replace function public.my_engineer_id()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select e.engineer_id
    from public.engineers e
   where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
   limit 1
$$;

comment on function public.my_engineer_id() is
  '지금 로그인한 사람의 engineers.engineer_id. 명함 RLS 가 쓴다(db/cards_rls_20261202.sql).';

-- 역할이 먼저고, 그 칸이 없거나 비었으면 옛 깃발이다 — lib/permissions.ts 의 rawRole 과 같은 순서.
-- to_jsonb 로 꺼내므로 `role` 칸이 아직 없어도 이 함수는 만들어진다.
create or replace function public.i_am_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case
             when coalesce(to_jsonb(e) ->> 'role', '') <> ''
               then (to_jsonb(e) ->> 'role') = 'super_admin'
             else coalesce(to_jsonb(e) ->> 'permission_level', '') = 'superadmin'
           end
      from public.engineers e
     where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
     limit 1
  ), false)
$$;

comment on function public.i_am_super_admin() is
  '지금 로그인한 사람이 super_admin 인가(role 이 먼저, 없으면 옛 permission_level). 명함 RLS 가 쓴다.';

grant execute on function public.my_engineer_id() to authenticated;
grant execute on function public.i_am_super_admin() to authenticated;


-- ════════════════════════════════════════════════════════════════
-- [2단계] 명함 — 주인만 읽는다
-- ════════════════════════════════════════════════════════════════

begin;

-- 옛 정책을 걷는다(이름이 달라 둘 다 지운다 — 재실행에 안전하다).
drop policy if exists "business_cards_select_authenticated" on public.business_cards;
drop policy if exists "business_cards_select_owner" on public.business_cards;

create policy "business_cards_select_owner"
on public.business_cards for select to authenticated
using (
  public.i_am_super_admin()
  -- 주인 — 칸이 비면 담은 사람이 주인이다(lib/businessCard.ts 의 ownerIdOf 와 같은 규칙).
  or coalesce(business_cards.owner_engineer_id, business_cards.engineer_id) = public.my_engineer_id()
  -- 내가 담은 줄 — 대신 담아 준 뒤 검토 화면이 그 줄을 쓴다.
  or business_cards.engineer_id = public.my_engineer_id()
);

-- INSERT·UPDATE·DELETE 정책은 종전대로 두지 않는다 = authenticated 로는 쓸 수 없다.

commit;


-- ════════════════════════════════════════════════════════════════
-- [3단계] 자국(business_card_events) — 이번에는 건드리지 않는다
-- ════════════════════════════════════════════════════════════════
--
-- 지시 범위가 business_cards 라 그대로 둔다. 자국 줄에는 명함 이름이 payload 로 들어
-- 있으므로 좁히는 것이 맞지만, 화면이 그 표를 **명함 상세에서만** 읽고 그 상세가 이미
-- 주인으로 좁혀져 있어 급하지 않다. 좁힐 때는 아래 한 벌이면 된다(지금은 돌리지 않는다).
--
--   drop policy if exists "business_card_events_select_authenticated" on public.business_card_events;
--   create policy "business_card_events_select_owner"
--   on public.business_card_events for select to authenticated
--   using (exists (
--     select 1 from public.business_cards c
--      where c.card_id = business_card_events.card_id
--   ));   -- business_cards 의 정책이 한 번 더 걸리므로 이 한 줄로 같은 범위가 된다


-- ── 확인 ─────────────────────────────────────────────────────────────────
--   ① 정책이 바뀌었나.
--     select policyname, qual from pg_policies
--      where schemaname = 'public' and tablename = 'business_cards';
--                                        → business_cards_select_owner 한 줄
--
--   ② 함수가 사람을 찾나(**로그인한 계정으로** 돌려야 뜻이 있다 — service role 은 null 이다).
--     select public.my_engineer_id(), public.i_am_super_admin();
--
--   ③ 그 계정으로 몇 장이 보이나.
--     select count(*) from public.business_cards where deleted_at is null;
--                                        → 제 명함 수(super_admin 이면 전부)

notify pgrst, 'reload schema';
