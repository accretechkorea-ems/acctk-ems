-- 할 일에 **활동 종류**를 적는다 — `tasks.activity_type` (2026-11-30)
--
-- ── 왜 ───────────────────────────────────────────────────────────────────
-- 포캐스트 상세 모달의 입력줄이 하나가 됐다(시안 V2):
--
--     [종류 ▾] [내용 ………………] [날짜] [+ 기록]
--
--   날짜가 **오늘 이후**면 「예정」으로 올라가고(= `tasks` 한 줄),
--   **오늘 이전·오늘**이면 활동으로 담긴다(= `sales_activities` 한 줄).
--
-- 그런데 예정 줄에는 **종류를 담을 칸이 없었다.** 「목요일에 전화」인지 「방문 미팅」인지가
-- 사라지고, 체크해서 활동으로 넘길 때 종류를 다시 물어야 한다. 한 줄로 적는 자리에서
-- 두 번 묻는 것은 그 자리를 만든 까닭을 지운다.
--
-- ⚠ `tasks.kind` 와 **다른 칸**이다.
--     kind          그 줄이 **어디서 왔나** — manual · quote_expiry · lead · forecast …
--                   (db/tasks_20261126.sql 의 tasks_kind_chk)
--     activity_type 그 줄이 **무슨 일인가** — 방문 미팅 · 전화 · 메일 …
--                   (`public.activity_types` 가 정본이다. lib/activityTypes.ts)
--   둘을 한 칸에 담으면 「forecast 인 전화」를 적을 수 없다.
--
-- 2026-11-30 읽기 확인: tasks 의 칸은 task_id · title · due_date · done_at · kind ·
--   ref_type · ref_id · memo · created_at … 이고 `activity_type` 은 **없다**(400 42703).
--
-- ── 값 목록을 못 박지 않는다 ─────────────────────────────────────────────
--   `activity_types` 는 관리 화면에서 늘어나고 줄어드는 표다(admin 의 「영업활동 종류 관리」).
--   여기에 CHECK 를 걸면 종류를 하나 더할 때마다 이 칸이 막는다. **FK 도 걸지 않는다** —
--   종류를 지워도 지난 줄의 글자는 남아야 한다(활동 쪽 sales_activities.activity_type 과
--   같은 태도다).
--
-- ── 적용 전에도 돈다 ─────────────────────────────────────────────────────
--   화면은 42703/PGRST204 를 만나면 **그 칸만 빼고 다시 쓴다**. 예정 줄은 그대로 담기고
--   종류만 비어 보인다(목록에서는 「예정」으로 선다). 체크해서 활동으로 넘길 때는 그때
--   고른 기본 종류로 간다.
--
-- 재실행 안전 — add column if not exists.

-- ── [0단계] 지금 어떤가 ───────────────────────────────────────────────────
--
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'tasks'
--      and column_name in ('kind', 'activity_type');
--   기대(적용 전): kind 한 줄 · (적용 후): 두 줄
--
--   select count(*) from public.tasks;                      -- 지금 줄 수
--   select count(*) from public.tasks where ref_type = 'forecast';

begin;

alter table public.tasks
  add column if not exists activity_type text;

comment on column public.tasks.activity_type is
  '그 할 일이 **무슨 일인가**(방문 미팅·전화·메일 …). public.activity_types 가 정본이지만 CHECK·FK 는 걸지 않는다 — 종류가 지워져도 지난 줄의 글자는 남아야 한다. 어디서 왔나(manual·forecast …)는 kind 칸이다.';

commit;

-- ── 확인 ──────────────────────────────────────────────────────────────────
--   위 [0단계] 의 첫 조회를 다시 돌린다 → 2행
--
--   그 뒤 포캐스트 상세에서 **내일 날짜**로 한 줄 적고 그 줄을 본다:
--     select task_id, title, due_date, kind, activity_type
--       from public.tasks where ref_type = 'forecast' order by task_id desc limit 3;
--   ⚠ 운영 줄로 시험하지 말 것 — [검증용] 줄을 만들고 그 id 로 지운다.

notify pgrst, 'reload schema';
