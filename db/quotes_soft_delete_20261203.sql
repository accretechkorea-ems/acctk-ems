-- 견적 **삭제를 숨기기로** — quotes.deleted_at · deleted_by · delete_reason (2026-12-03, 2절)
--
-- ── 무엇이 문제인가 ──────────────────────────────────────────────────────
--   견적만 **행을 지운다**(hard delete). 고객사·사업장·담당자·장비는 전부 숨기기인데
--   (deleted_at), 견적은 `.delete()` 로 사라진다 — 자식(quote_items·quote_expenses)이
--   ON DELETE CASCADE 로 함께 사라지고, 되돌릴 길이 **없다**.
--
--   지워지는 것이 무엇인지 보면 더 분명하다 — 금액·품목·고객·담당자·작성 시각이다.
--   「왜 11월 수주가 줄었나」를 나중에 물으면 **답할 자료 자체가 없다**. 결재까지 거쳐
--   지운 건이면 결재 기록만 남고 그 결재가 무엇에 대한 것이었는지는 비어 버린다.
--
-- ── 무엇을 하나 ──────────────────────────────────────────────────────────
--   칸 셋을 더한다(devices·customers 와 **같은 모양**이다).
--     deleted_at     timestamptz  숨긴 시각
--     deleted_by     bigint       숨긴 사람(engineers.engineer_id, FK 는 걸지 않는다)
--     delete_reason  text         까닭 — **이미 있을 수 있다**(삭제 요청이 쓰는 칸이다)
--   그리고 목록이 늘 `deleted_at is null` 로 거르므로 **부분 인덱스** 하나를 둔다.
--
-- ── 코드는 이미 그 칸을 쓴다 ─────────────────────────────────────────────
--   lib/approval/quoteDelete.ts 가 **숨기기를 먼저 시도**하고, 칸이 없으면(42703)
--   종전처럼 행을 지운다. 그래서 **적용 전에도 전부 돈다** — 적용하는 순간부터
--   지우지 않고 숨긴다. 복구는 /api/quote-delete 의 `restore`(admin 이상)가 한다.
--
-- ⚠ 지난 줄은 **되살아나지 않는다**. 이미 지워진 견적은 DB 에 없다.
--
-- 재실행 안전 — `add column if not exists` · `create index if not exists`.


-- ════════════════════════════════════════════════════════════════
-- [0단계] 지금 어떻게 되어 있나 — 돌리기 전에 본다
-- ════════════════════════════════════════════════════════════════
--
-- ① 세 칸 중 무엇이 있나(delete_reason 은 있을 것이다).
--   select column_name, data_type from information_schema.columns
--    where table_schema = 'public' and table_name = 'quotes'
--      and column_name in ('deleted_at', 'deleted_by', 'delete_reason')
--    order by column_name;
--
-- ② 자식 표가 정말 CASCADE 인가 — 숨기기로 바꾸면 그 줄들이 **남는다**(그래야 복구가 된다).
--   select c.conname, t.relname as 자식표, c.confdeltype
--     from pg_constraint c join pg_class t on t.oid = c.conrelid
--    where c.contype = 'f' and c.confrelid = 'public.quotes'::regclass
--    order by t.relname;                      -- c = cascade
--
-- ③ 지금 견적이 몇 줄인가(인덱스가 쓸모 있는 크기인지).
--   select count(*) from public.quotes;
--
-- ④ 되돌리는 길 — 칸을 지우면 숨긴 줄이 **그냥 보인다**(지워지지는 않는다).
--   alter table public.quotes drop column if exists deleted_at;
--   alter table public.quotes drop column if exists deleted_by;


-- ════════════════════════════════════════════════════════════════
-- [1단계] 칸 셋 + 인덱스
-- ════════════════════════════════════════════════════════════════

begin;

alter table public.quotes add column if not exists deleted_at    timestamptz;
alter table public.quotes add column if not exists deleted_by    bigint;
-- 삭제 요청이 쓰던 칸이라 이미 있을 것이다. 없으면 만든다(모양을 맞춘다).
alter table public.quotes add column if not exists delete_reason text;

comment on column public.quotes.deleted_at is
  '숨긴 시각. 목록·집계·검색은 이 칸이 null 인 줄만 본다(2026-12-03, 2절).';
comment on column public.quotes.deleted_by is
  '숨긴 사람(engineers.engineer_id). FK 는 걸지 않는다 — 사람을 지워도 자국은 남아야 한다.';

-- 목록은 **늘 살아 있는 줄만** 본다 — 그 조건에 맞춘 부분 인덱스.
create index if not exists quotes_live_idx
  on public.quotes (quote_date desc)
  where deleted_at is null;

-- 복구 목록(숨긴 것만)도 빨라야 한다 — 보통 몇 줄뿐이라 작은 인덱스다.
create index if not exists quotes_deleted_idx
  on public.quotes (deleted_at desc)
  where deleted_at is not null;

commit;


-- ── 확인 ─────────────────────────────────────────────────────────────────
--   ① 칸 셋이 있나 — 위 [0단계] ①을 다시.
--   ② 화면이 그대로 도는가 — 실적 현황·내 견적·발주관리·포캐스트·활동 이력.
--   ③ 견적 하나를 **화면에서** 지워 본다(실측은 Kevin). 그 뒤
--     select quote_id, quote_number, deleted_at, deleted_by, delete_reason
--       from public.quotes where deleted_at is not null order by deleted_at desc limit 5;
--     → 줄이 **남아 있고** 시각·사람·까닭이 적혀 있어야 한다.
--   ④ 그 견적이 목록에서 사라졌는가(실적 현황·내 견적).
--   ⑤ 복구 — /api/quote-delete 의 restore(admin 이상)로 되돌리면 다시 보인다.

notify pgrst, 'reload schema';
