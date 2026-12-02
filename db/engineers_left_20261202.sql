-- 직원 **퇴사 시각** — `engineers.left_at` (2026-12-02)
--
-- ── 지금 무엇이 있나 (2026-12-02 읽기 확인) ──────────────────────────────
--   engineers 칸 20개. 그 가운데 **비활성 표식은 `resigned_date`(date) 하나**다
--   (지금 6명에 들어 있다). `is_active` 칸은 **없다.**
--
-- ── 무엇을 더하나 ────────────────────────────────────────────────────────
--   `left_at timestamptz` — 퇴사를 **누른 시각**이다. 날짜만 있는 resigned_date 로는
--   「오늘 퇴사 처리했다」와 「오늘이 마지막 근무일이다」를 가릴 수 없다.
--
--   ⚠ **`is_active` 를 새로 만들지 않았다.** 지시문은 「left_at + is_active false」인데,
--     이 표의 비활성 표식은 이미 `resigned_date` 이고 코드 전체가 그것을 본다
--     (lib/accountRules.ts 의 isResigned · 미들웨어 · lib/apiCaller.ts · 목록 전부).
--     깃발을 하나 더 두면 **셋이 어긋난다** — resigned_date 가 있는데 is_active 가 true 인
--     줄, 그 반대인 줄이 생기고 「어느 것이 맞나」를 매번 되묻게 된다.
--     그래서 **퇴사 = left_at(시각) + resigned_date(날짜)** 두 칸으로 둔다. 화면·라우트가
--     그 둘을 함께 쓴다. is_active 가 꼭 필요하면 그때 **resigned_date 에서 파생되는
--     뷰/생성열**로 두는 것이 맞다(따로 판단할 일이다).
--
-- ── 적용 전에도 전부 돈다 ────────────────────────────────────────────────
--   칸이 없으면(42703) 퇴사 처리는 **resigned_date 만** 쓰고 left_at 은 건너뛴다.
--   퇴사자 거르기·「(퇴사)」 꼬리표는 종전대로 resigned_date 로 돈다.
--
-- 재실행 안전 — add column if not exists.


-- ════════════════════════════════════════════════════════════════
-- [0단계] 지금 어떻게 되어 있나 — 돌리기 전에 본다
-- ════════════════════════════════════════════════════════════════
--
-- ① 그 칸이 이미 있나.
--   select column_name, data_type, is_nullable
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'engineers'
--      and column_name in ('left_at', 'resigned_date', 'is_active')
--    order by column_name;
--                → resigned_date 한 줄만 나오면 아래를 돌린다
--
-- ② **지금 비활성인 사람** — 이름·번호·퇴사일. 아래 UPDATE 줄을 Kevin 이 채울 바탕이다.
--   select engineer_id, name, position, teams, resigned_date, email is not null as 메일있음
--     from public.engineers
--    where resigned_date is not null
--    order by resigned_date, engineer_id;
--                → 2026-12-02 읽기 확인: **6명**
--
-- ③ 그 사람들이 아직 어디에 담당으로 남아 있나(퇴사자 거르기가 무엇을 지우는지 가늠한다).
--   select 'sales_opportunities' as 표, count(*) from public.sales_opportunities o
--     join public.engineers e on e.engineer_id = o.engineer_id where e.resigned_date is not null
--   union all
--   select 'sales_activities', count(*) from public.sales_activities a
--     join public.engineers e on e.engineer_id = a.engineer_id where e.resigned_date is not null
--   union all
--   select 'quotes', count(*) from public.quotes q
--     join public.engineers e on e.engineer_id = q.engineer_id where e.resigned_date is not null;


-- ════════════════════════════════════════════════════════════════
-- [1단계] 칸 하나
-- ════════════════════════════════════════════════════════════════

alter table public.engineers
  add column if not exists left_at timestamptz;

comment on column public.engineers.left_at is
  '퇴사를 누른 시각. 비활성 판정은 resigned_date 가 한다(이 칸은 언제 처리했는지를 남긴다).';


-- ════════════════════════════════════════════════════════════════
-- [2단계] 이미 비활성인 사람의 left_at — **Kevin 이 채운다**
-- ════════════════════════════════════════════════════════════════
--
-- [0단계] ②의 6명이다. 퇴사일(resigned_date)은 이미 있고, **처리 시각은 아무도 모른다** —
-- 그래서 우리가 짐작해 넣지 않는다. 그 날 자정으로 둘지(resigned_date), 비워 둘지는
-- Kevin 이 정한다. 비워 두어도 화면은 그대로 돈다(퇴사 판정은 resigned_date 가 한다).
--
-- ⚠ 아래 줄의 **번호와 값을 채운 뒤** 돌린다. 채우지 않은 줄은 그대로 두면 아무 일도 없다.
--
--   update public.engineers set left_at = '' where engineer_id = ;   --
--   update public.engineers set left_at = '' where engineer_id = ;   --
--   update public.engineers set left_at = '' where engineer_id = ;   --
--   update public.engineers set left_at = '' where engineer_id = ;   --
--   update public.engineers set left_at = '' where engineer_id = ;   --
--   update public.engineers set left_at = '' where engineer_id = ;   --
--
-- 한 번에 넣고 싶으면(퇴사일 자정으로):
--   update public.engineers
--      set left_at = resigned_date::timestamptz
--    where resigned_date is not null and left_at is null;


-- ── 열 권한 ──────────────────────────────────────────────────────────────
--   engineers 는 **열 단위로** 권한을 주는 표다(db/APPLIED.md 2026-10-28).
--   퇴사 처리는 **service role 라우트**가 한다(app/api/update-engineer) — 그래서
--   authenticated 에게 이 칸의 update 를 주지 않는다. 주지 마라.


-- ── 확인 ─────────────────────────────────────────────────────────────────
--   select column_name, data_type from information_schema.columns
--    where table_schema = 'public' and table_name = 'engineers' and column_name = 'left_at';
--                                        → 1행 · timestamp with time zone
--
--   select count(*) filter (where resigned_date is not null) as 비활성,
--          count(*) filter (where left_at is not null) as 시각있음
--     from public.engineers;

notify pgrst, 'reload schema';
