-- 견적 — **대리점 재고 보유(E.U 없음)** 한 칸 (2026-11-30)
--
-- ── 무슨 일인가 ──────────────────────────────────────────────────────────
--   대리점이 **제 재고로 사 두는** 건이 있다. 그 순간에는 최종 사용 업체(E.U)가 없다 —
--   아직 누가 쓸지 정해지지 않았다. 그런데 지금 견적 화면은 대리점을 고르면 E.U 를
--   **반드시** 받는다(app/quote/page.tsx 의 검증). 그래서 그 건을 쓰려면 아무 사업장이나
--   골라 넣어야 했고, 그렇게 들어간 사업장에 **남의 거래 이력**이 붙었다.
--
--   이 칸은 그 상태에 이름을 준다: 「E.U 가 비어 있다」가 **빠뜨린 것이 아니라 그런 건**임을
--   한 칸으로 못 박는다.
--
--     dealer_stock = true  → customer_id 는 null, dealer_id 는 그 대리점
--     dealer_stock = false → 지금까지와 같다(직판이든 대리점이든 E.U 가 있다)
--
--   ⚠ FK 는 더하지 않는다. 지금 quotes → customers 길이 둘(customer_id · dealer_id)이라
--     하나만 더해도 임베드가 또 모호해진다(scripts/embed-hint-check.js).
--
-- ── 적용 전에도 돈다 ─────────────────────────────────────────────────────
--   · 저장 — 화면이 42703/PGRST204 를 만나면 **그 칸만 빼고** 저장한다. 그러면 그 줄은
--     「대리점은 있고 E.U 는 없는」 모양으로 남는데, 화면은 그 모양도 「대리점 재고」로
--     읽는다(lib/quoteEuName.ts 의 isDealerStock — 칸과 모양 **둘 다** 본다).
--   · 폼  — 칸이 없으면 그 항목을 **숨기고** 「DB 적용 필요」 한 줄을 적는다.
--
-- ── 통계 ─────────────────────────────────────────────────────────────────
--   customer_id 가 null 이므로 **고객사 집계에는 들어가지 않는다**(지금 규칙 그대로).
--   대리점 매출로는 dealer_id 로 집계되어 그대로 들어간다. 바꿀 코드가 없다.
--
-- 재실행 안전 — add column if not exists.

-- ── [0단계] 지금 어떤가 ───────────────────────────────────────────────────
--
--   select column_name, data_type, column_default, is_nullable
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'quotes' and column_name = 'dealer_stock';
--   기대(적용 전): 0행 · (적용 후): 1행 boolean / false / NO
--
--   -- 지금 「대리점은 있고 E.U 는 없는」 줄이 몇인가(적용 뒤 true 로 볼 후보다).
--   select count(*) from public.quotes where dealer_id is not null and customer_id is null;
--
--   select count(*) from public.quotes;   -- 전체 줄 수를 적어 둔다

begin;

alter table public.quotes
  add column if not exists dealer_stock boolean not null default false;

comment on column public.quotes.dealer_stock is
  '대리점이 제 재고로 사 두는 건 — 최종 사용 업체(E.U)가 아직 없다. true 면 customer_id 는 null 이고 dealer_id 만 있다. 고객사 집계에는 들어가지 않고 대리점 매출로만 잡힌다.';

commit;

-- ── 확인 ──────────────────────────────────────────────────────────────────
--   위 [0단계] 를 다시 돌린다 → 1행(boolean · false · NO) · 전체 줄 수 그대로
--
--   ⚠ 지난 줄은 **소급하지 않는다.** 「대리점은 있고 E.U 는 없는」 줄이 있더라도 그것이
--     재고 건이었는지 적다 만 것이었는지 지금은 알 수 없다 — 화면은 그 모양도 「대리점
--     재고」로 읽으므로, 값을 지어 넣지 않아도 읽히는 데 문제가 없다.
--
--   ⚠ create_quote 함수는 **이 칸을 담지 않는다**(칸 목록이 박혀 있다).
--     화면이 견적을 만든 **바로 뒤에** 그 줄만 한 번 더 업데이트한다
--     (hooks/quote/useQuoteSubmit.tsx). 함수를 고치지 않은 까닭: 저장소의
--     db/create_quote_current.sql 이 지금 운영 함수와 같은지 확인할 길이 없어,
--     통째로 다시 만들면 그 사이의 다른 손질을 조용히 되돌릴 수 있다.

notify pgrst, 'reload schema';
