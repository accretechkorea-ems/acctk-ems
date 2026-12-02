-- 포캐스트 **사업 칸**(20 · 80) — `sales_opportunities.business` (2026-12-02)
--
-- ── 왜 ───────────────────────────────────────────────────────────────────
--   한 사업장에 20(계측)과 80(반도체) 일이 함께 쌓인다. 활동 이력은 줄마다 사업을
--   **판정**할 수 있다 — 견적은 견적 종류로, 서비스·의뢰는 연결 장비의 계열로
--   (lib/timelineBusiness.ts). 그런데 **포캐스트는 판정할 거리가 없다**: 그 줄에는
--   장비도 견적 종류도 없다. 그래서 칸을 하나 둔다.
--
--   값은 '20' · '80' 둘뿐이고 **null 을 허용한다** — 모르는 건은 모르는 채로 둔다.
--   활동 이력 필터에서 null 은 **둘 다에 보인다**(한쪽으로 접으면 다른 쪽에서 사라진다).
--
-- ── 화면이 채우는 규칙 ───────────────────────────────────────────────────
--   등록 창·상세 모달에 드롭다운(20 / 80 / 비움)을 둔다. 사람이 고르지 않아도
--   **짐작해 채운다** — 연결 견적의 종류 · 관심 라인업의 계열 · 리드 장비의 계열
--   (lib/forecastBusiness.ts 의 guessBusiness). 짐작할 거리가 없으면 비운다.
--
-- ── 적용 전에도 전부 돈다 ────────────────────────────────────────────────
--   칸이 없으면(42703 · PGRST204) 조회는 그 칸을 뺀 목록으로 내려가고, 담을 때도
--   그 칸만 빼고 담는다. 드롭다운은 **칸이 생긴 뒤에만** 뜬다(골라도 담기지 않는 칸을
--   보여 주지 않는다). 그때 모든 포캐스트 줄의 사업은 null 이라 필터에서 둘 다에 보인다.
--
-- 재실행 안전 — add column if not exists · drop constraint if exists.


-- ════════════════════════════════════════════════════════════════
-- [0단계] 지금 어떻게 되어 있나 — 돌리기 전에 본다
-- ════════════════════════════════════════════════════════════════
--
-- ① 그 칸이 이미 있나(있으면 아래는 아무 일도 하지 않는다).
--   select column_name, data_type, is_nullable
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'sales_opportunities'
--      and column_name = 'business';
--
-- ② 지금 걸린 CHECK — 같은 이름이 있으면 아래가 지우고 다시 건다.
--   select conname, pg_get_constraintdef(oid)
--     from pg_constraint
--    where conrelid = 'public.sales_opportunities'::regclass and contype = 'c'
--    order by conname;
--
-- ③ 건 수 — 채워 넣을 줄이 얼마나 되나(화면이 고치는 대로 채워진다. 백필은 하지 않는다).
--   select count(*) as 전체,
--          count(*) filter (where closed_at is null) as 진행중
--     from public.sales_opportunities;
--
-- ④ 짐작의 바탕이 얼마나 있나 — 연결 견적이 있는 건.
--   select count(*) from public.sales_opportunities o
--    where exists (select 1 from public.quotes q where q.opportunity_id = o.opportunity_id);


-- ════════════════════════════════════════════════════════════════
-- [1단계] 칸 하나
-- ════════════════════════════════════════════════════════════════

begin;

alter table public.sales_opportunities
  add column if not exists business text;

-- 값은 둘뿐이다. **null 은 허용한다** — 모르는 건을 한쪽으로 접지 않는다.
alter table public.sales_opportunities
  drop constraint if exists sales_opportunities_business_check;
alter table public.sales_opportunities
  add constraint sales_opportunities_business_check
  check (business is null or business in ('20', '80'));

comment on column public.sales_opportunities.business is
  '사업 — 20(계측) · 80(반도체). null 이면 모른다(활동 이력 필터에서 둘 다에 보인다).';

commit;


-- ── 백필은 하지 않는다 ───────────────────────────────────────────────────
--   짐작은 **화면이** 한다(lib/forecastBusiness.ts). 여기서 한 번 채워 넣으면 그때의
--   짐작이 사실처럼 굳고, 틀린 줄을 찾아내기 어려워진다. 사람이 상세 모달에서 고치면
--   그 값이 남는다.
--
--   그래도 한 번에 채우고 싶으면 아래를 **보고** 돌린다([0단계] ④로 수를 먼저 센다).
--   ⚠ Kevin 이 판단해 돌릴 줄이다 — 기본은 돌리지 않는다.
--
--   update public.sales_opportunities o
--      set business = q.biz
--     from (
--       select opportunity_id,
--              case when bool_or(form_kind = 'general20') and not bool_or(form_kind in ('equip80','parts80'))
--                     then '20'
--                   when bool_or(form_kind in ('equip80','parts80')) and not bool_or(form_kind = 'general20')
--                     then '80'
--                   else null end as biz
--         from public.quotes
--        where opportunity_id is not null and form_kind is not null
--        group by opportunity_id
--     ) q
--    where q.opportunity_id = o.opportunity_id
--      and q.biz is not null
--      and o.business is null;


-- ── 확인 ─────────────────────────────────────────────────────────────────
--   select column_name, data_type, is_nullable from information_schema.columns
--    where table_schema = 'public' and table_name = 'sales_opportunities' and column_name = 'business';
--                                        → 1행 · text · YES
--
--   select business, count(*) from public.sales_opportunities group by business;
--                                        → 처음에는 null 한 줄뿐이다

notify pgrst, 'reload schema';
