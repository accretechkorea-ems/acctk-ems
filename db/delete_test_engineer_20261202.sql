-- 테스트 직원 **한 명**을 통째로 지운다 (2026-12-02) · ⚠ **실행 금지 — 읽고 판단한 뒤에**
--
-- ── 누구를 ───────────────────────────────────────────────────────────────
--   **engineer_id = 227** · 이름 「테스트」 · 메일 `E2E@accretechkorea.com` (대문자 E2E).
--   2026-12-02 읽기 확인으로 짚은 **한 줄**이다.
--
--   ⚠ **`email ilike` 를 쓰지 않는다.** 소문자 `e2e@…` 로 된 **다른 사람**(engineer_id = 226,
--     이름 「e2e」)이 있고 그 줄은 **남긴다**. ilike 로 걸면 둘 다 걸린다. 그래서 아래는
--     **engineer_id 로 박고**, 메일은 대소문자를 가리는 `=` 로 한 번 더 확인한다.
--
--   ⚠ 지시문의 이름은 「테스트 사원」인데 표의 값은 **「테스트」**다(2026-12-02 확인).
--     이름으로 짚지 않는 또 하나의 까닭이다 — 번호가 정본이다.
--
-- ── 왜 하드 삭제인가 ─────────────────────────────────────────────────────
--   퇴사(resigned_date)는 **사람**에게 쓰는 것이다. 이 줄은 사람이 아니라 시험용이라,
--   목록에 「퇴사한 테스트」로 남으면 그것도 치워야 할 것이 된다. 자식 줄을 먼저 지우고
--   마지막에 본 줄을 지운다 — **한 트랜잭션**이라 하나라도 실패하면 전부 되돌아간다.
--
-- ── auth 계정은 여기서 지울 수 없다 ──────────────────────────────────────
--   로그인 계정은 `auth.users` 에 있고 이 SQL 로는 손대지 않는다.
--   **Supabase 대시보드 → Authentication → Users** 에서 그 메일을 찾아 지운다.
--   순서는 **engineers 를 지운 뒤**가 좋다(먼저 지우면 그 사람이 로그인한 채 남을 수 있다).
--
-- 재실행 안전 — 두 번 돌리면 지울 줄이 없어 0건으로 끝난다.


-- ════════════════════════════════════════════════════════════════
-- [0단계] 정말 그 한 줄인가 — **여기서 멈추고 눈으로 본다**
-- ════════════════════════════════════════════════════════════════
--
-- ① 짚은 줄이 맞나. **1행**이어야 하고, 이름과 메일이 위에 적은 것과 같아야 한다.
--   select engineer_id, name, email, resigned_date, role, permission_level
--     from public.engineers
--    where engineer_id = 227;
--
-- ② 남겨야 하는 줄도 함께 본다 — 이 줄은 **지우지 않는다**.
--   select engineer_id, name, email from public.engineers
--    where engineer_id = 226;
--
-- ③ 대소문자를 가리는 메일 비교가 그 한 줄만 집는가(**1행**이어야 한다).
--   select engineer_id, name from public.engineers
--    where email = 'E2E@accretechkorea.com';
--
-- ④ **그 번호를 가리키는 모든 자리** — FK 전수. 여기 나오는 표가 아래 DELETE 목록과
--   같아야 한다. 다르면(새 표가 생겼다) **돌리지 말고** 아래 목록을 먼저 고친다.
--   select c.conname, t.relname as 자식표, a.attname as 자식칸, c.confdeltype as 삭제규칙
--     from pg_constraint c
--     join pg_class t on t.oid = c.conrelid
--     join unnest(c.conkey) k on true
--     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k
--    where c.contype = 'f'
--      and c.confrelid = 'public.engineers'::regclass
--    order by t.relname, a.attname;
--      confdeltype: a=제한없음(RESTRICT 아님) · r=RESTRICT · c=CASCADE · n=SET NULL
--
-- ⑤ **표마다 건수** — 무엇이 몇 줄 사라지는지 보고 판단한다. ④에서 나온 표를 전부 센다.
--   (아래는 2026-12-02에 ④로 본 자리들이다. ④의 결과와 다르면 그쪽을 믿는다.)
--   select 'sales_activities'      as 표, count(*) from public.sales_activities      where engineer_id = 227
--   union all select 'sales_opportunities',     count(*) from public.sales_opportunities     where engineer_id = 227
--   union all select 'sales_opportunities(만든)', count(*) from public.sales_opportunities   where created_by  = 227
--   union all select 'quotes',                  count(*) from public.quotes                  where engineer_id = 227
--   union all select 'service_engineers',       count(*) from public.service_engineers       where engineer_id = 227
--   union all select 'business_cards',          count(*) from public.business_cards          where engineer_id = 227
--   union all select 'business_cards(주인)',    count(*) from public.business_cards          where owner_engineer_id = 227
--   union all select 'business_card_events',    count(*) from public.business_card_events    where actor_engineer_id = 227
--   union all select 'customer_events',         count(*) from public.customer_events         where actor_engineer_id = 227
--   union all select 'tasks',                   count(*) from public.tasks                   where engineer_id = 227
--   union all select 'tasks(만든)',             count(*) from public.tasks                   where created_by  = 227
--   union all select 'holdings',                count(*) from public.holdings                where engineer_id = 227
--   union all select 'sales_targets',           count(*) from public.sales_targets           where engineer_id = 227
--   union all select 'admin_events',            count(*) from public.admin_events            where actor_id    = 227
--   union all select 'approval_documents',      count(*) from public.approval_documents      where created_by  = 227
--   union all select 'approval_lines',          count(*) from public.approval_lines          where engineer_id = 227
--   union all select 'opportunity_stage_history', count(*) from public.opportunity_stage_history where changed_by = 227;
--
--   ⚠ 건수가 **0이 아닌 표가 많으면 다시 생각한다.** 시험용 줄이라면 거의 0이어야 한다.
--     실제 업무 줄이 딸려 있으면 그것은 시험용 줄이 아니다 — 그때는 퇴사 처리로 간다.


-- ════════════════════════════════════════════════════════════════
-- [1단계] 자식 → 본 줄, 한 트랜잭션 — ⚠ **[0단계]를 다 본 뒤에만**
-- ════════════════════════════════════════════════════════════════
--
-- 아래 블록은 **주석으로 묶어 두었다**. [0단계] ①~⑤를 보고 판단한 뒤, 이 줄과 끝 줄의
-- 주석 표시를 걷어 돌린다. 그대로 두면 이 파일은 아무 일도 하지 않는다.
--
/*
begin;

-- 지우기 전에 **번호가 그 줄인지** 한 번 더 못 박는다. 아니면 트랜잭션이 멈춘다.
do $$
begin
  if not exists (
    select 1 from public.engineers
     where engineer_id = 227 and email = 'E2E@accretechkorea.com'
  ) then
    raise exception '227 번이 E2E@accretechkorea.com 이 아니다 — 지우지 않는다';
  end if;
end $$;

-- ── 자식 줄 ──
-- 가리키는 칸이 null 을 받으면 **비우는 쪽**이 낫다(그 줄 자체는 업무 기록이다).
-- 시험용 줄이라 보통 0건이지만, 남아 있으면 기록을 지우지 않고 사람만 떼어 낸다.
update public.sales_opportunities      set engineer_id = null where engineer_id = 227;
update public.sales_opportunities      set created_by  = null where created_by  = 227;
update public.quotes                   set engineer_id = null where engineer_id = 227;
update public.business_cards           set owner_engineer_id = null where owner_engineer_id = 227;
update public.tasks                    set created_by  = null where created_by  = 227;
update public.customer_events          set actor_engineer_id = null where actor_engineer_id = 227;
update public.business_card_events      set actor_engineer_id = null where actor_engineer_id = 227;
update public.opportunity_stage_history set changed_by = null where changed_by = 227;

-- 사람이 빠지면 뜻이 없어지는 줄은 **지운다**.
delete from public.service_engineers where engineer_id = 227;
delete from public.approval_lines    where engineer_id = 227;
delete from public.sales_targets     where engineer_id = 227;
delete from public.sales_activities  where engineer_id = 227;
delete from public.tasks             where engineer_id = 227;
delete from public.holdings          where engineer_id = 227;
delete from public.business_cards    where engineer_id = 227;

-- ── 본 줄 ──
delete from public.engineers where engineer_id = 227;

commit;
*/


-- ── 확인 ─────────────────────────────────────────────────────────────────
--   select count(*) from public.engineers where engineer_id = 227;      → 0
--   select engineer_id, name from public.engineers where engineer_id = 226;  → 남아 있다
--
--   그 다음: **Supabase 대시보드 → Authentication → Users** 에서 그 메일의 계정을 지운다.
--   (이 SQL 은 auth.users 를 손대지 않는다.)
