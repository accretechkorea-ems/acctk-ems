-- 포캐스트 상세 모달이 쓰는 칸 셋 — **메모 · 만든 사람 · 종류** (2026-11-30)
--
-- ── 왜 ───────────────────────────────────────────────────────────────────
-- 새 상세 모달(components/forecast/DealDetailModal.tsx)의 좌 칸이 둘을 쓴다:
--
--   memo        아래 「메모」 카드 — 그 자리에서 고친다(저장 버튼 없음).
--               지금은 담을 칸이 없어 메모를 적을 데가 영업활동밖에 없었는데, 활동은
--               **벌어진 일**이라 「이 건에 대해 알아 둘 것」과 성격이 다르다.
--   created_by  좌 칸 맨 아래 「만든 사람」(읽기 전용).
--               `engineer_id` 는 **담당 영업**이지 만든 사람이 아니다 — 담당을 넘기면
--               누가 열었는지가 사라진다.
--   kind        좌 칸의 「종류」 — 그 자리에서 고친다.
--               ⚠ **값 목록을 못 박지 않았다.** 신규·교체·증설 … 무엇으로 부를지는
--                 쓰는 사람들이 정할 일이고, 지금 지어내면 그 말이 그대로 굳는다.
--                 자유 입력에 **이미 쓰인 값을 제안**으로 띄운다(화면의 datalist).
--                 목록이 정해지면 그때 CHECK 로 좁히면 된다 — 그 전에는 좁히지 않는다.
--
-- 2026-11-30 읽기 확인(PostgREST): sales_opportunities 의 칸은
--   opportunity_id · customer_id · engineer_id · title · stage · expected_amount ·
--   expected_close · lost_reason · lost_note · closed_at · created_at · updated_at ·
--   lost_reason_id · competitor · lost_at
-- 셋 다 **없다**(memo · created_by · kind → 400 42703).
--
-- ── 적용 전에도 화면은 돈다 ──────────────────────────────────────────────
--   메모·종류는 칸이 없으면(42703/PGRST204) **읽기 전용**으로 서고 「이 SQL 을 먼저
--   적용해야 한다」고 한 줄 적는다. 나머지(제목·금액·마감·담당·단계·활동·할 일·
--   타임라인)는 전부 그대로 돈다.
--   만든 사람은 칸이 없으면 「—」다. 지난 줄은 **소급하지 않는다** — 누가 만들었는지가
--   아무 데도 남아 있지 않아, 틀린 사람을 적는 것보다 비워 두는 쪽이 낫다.
--
-- 재실행 안전 — add column if not exists.

-- ── [0단계] 지금 어떤가 ───────────────────────────────────────────────────
--
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'sales_opportunities'
--      and column_name in ('memo', 'created_by', 'kind');
--   기대(적용 전): 0행 · (적용 후): 3행
--
--   select count(*) from public.sales_opportunities;   -- 2026-11-30 기준 줄 수를 적어 둔다

begin;

alter table public.sales_opportunities
  add column if not exists memo       text,
  add column if not exists created_by integer references public.engineers(engineer_id),
  add column if not exists kind       text;

comment on column public.sales_opportunities.memo is
  '이 건에 대해 알아 둘 것. 상세 모달의 메모 카드가 그 자리에서 고친다. 활동(벌어진 일)과 다른 자리다.';
comment on column public.sales_opportunities.created_by is
  '포캐스트를 만든 사람(engineers). engineer_id 는 담당 영업이라 넘기면 바뀐다 — 이 칸은 그대로 남는다.';
comment on column public.sales_opportunities.kind is
  '건의 종류. 값 목록을 못 박지 않았다 — 자유 입력이고 화면이 이미 쓰인 값을 제안한다. 목록이 정해지면 CHECK 로 좁힌다.';

commit;

-- ── 확인 ──────────────────────────────────────────────────────────────────
--   위 [0단계] 의 첫 조회를 다시 돌린다 → 3행
--
--   그 뒤 화면에서 [검증용] 포캐스트를 하나 만들어 메모를 적고 다시 읽는다:
--     select opportunity_id, title, memo, created_by, kind
--       from public.sales_opportunities order by opportunity_id desc limit 3;
--   ⚠ 운영 줄로 시험하지 말 것 — [검증용] 줄을 만들고 그 id 로 지운다.

notify pgrst, 'reload schema';
