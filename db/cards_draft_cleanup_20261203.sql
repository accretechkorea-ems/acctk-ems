-- 명함 **검토 대기(draft) 한 번 치우기** — 쌓인 것을 비운다 (2026-12-03, V3)
--
-- ── 왜 ───────────────────────────────────────────────────────────────────
--   「검토 이어서」를 걷었다(V3). 전에는 검토를 끝내지 않고 나가면 그 묶음의 draft 줄이
--   **그대로 남았고**, 다음에 명함첩 위의 띠에서 「이어서」를 눌러 다시 볼 수 있었다.
--   그런데 그 길이 **쌓이기만 했다** —
--     · 쪽 이미지는 브라우저 메모리에만 있어서, 이어서 들어가면 **글자만** 보며 검토해야 했다.
--     · 명함첩·검색·엑셀에는 draft 가 나오지 않으므로(status='draft') 아무도 그 줄을 보지 않는다.
--     · 255쪽·259쪽을 시험하면서 수백 줄이 한 번에 쌓였다.
--
--   이제 **검토 화면을 떠나면 그 묶음이 사라진다**(화면이 묻고 지운다 — app/cards/import
--   의 leave). 그래서 **그 전에 쌓인 것**을 한 번 치운다.
--
-- ── 무엇을 지우나 ────────────────────────────────────────────────────────
--   `business_cards` 에서 **status = 'draft'** 인 줄 전부. 그 줄은 「읽었지만 사람이
--   승인하지 않은 것」이고, 승인한 줄은 `active` 라 **건드리지 않는다.**
--
--   ⚠ 되돌릴 수 없다. 지우는 것은 **읽힌 글자**다(사진은 애초에 저장하지 않는다).
--     [0단계]에서 건수와 묶음을 **눈으로 보고** 돌린다.
--
-- ── 함께 지우는 것 ───────────────────────────────────────────────────────
--   `business_card_events` 는 FK 가 `on delete cascade` 다(db/APPLIED.md 2026-11-25) —
--   그 줄의 자국도 함께 사라진다. 자국만 남겨 둘 까닭이 없다(가리키는 명함이 없다).
--
-- ── 앞으로 ───────────────────────────────────────────────────────────────
--   이 파일은 **한 번 쓰는 것**이다. 다음부터는 화면이 떠날 때 지우므로 쌓이지 않는다.
--   그래도 남는 것이 보이면(탭을 강제로 닫은 경우 — beforeunload 중의 fetch 는 끝까지
--   가지 않는다) 이 파일을 다시 돌리면 된다. 재실행 안전하다.

-- ══════════════════════════════════════════════════════════════════════════
-- [0단계] 먼저 본다 (읽기만 — 네 줄)
-- ══════════════════════════════════════════════════════════════════════════

-- ① 모두 몇 줄인가 · 승인된 줄은 몇인가.
--    → draft 가 0 이면 돌릴 것이 없다.
select status, count(*) as 줄수
  from public.business_cards
 group by status
 order by 1;

-- ② 묶음별로 — 어느 가져오기가 남겼나. 날짜를 보면 시험으로 쌓인 것이 보인다.
select coalesce(import_batch_id::text, '(묶음 없음)') as 묶음,
       count(*) as 대기줄,
       min(registered_at) as 처음,
       max(registered_at) as 마지막
  from public.business_cards
 where status = 'draft'
 group by 1
 order by 마지막 desc nulls last;

-- ③ 누가 담았나 — 남의 것을 지우는 것이 아닌지 본다.
select engineer_id, count(*) as 대기줄
  from public.business_cards
 where status = 'draft'
 group by 1
 order by 2 desc;

-- ④ 함께 사라질 자국 수(cascade).
select count(*) as 사라질_자국
  from public.business_card_events e
 where exists (
   select 1 from public.business_cards c
    where c.card_id = e.card_id and c.status = 'draft'
 );

-- ══════════════════════════════════════════════════════════════════════════
-- [1단계] 지운다 — [0단계]의 ①②를 **보고** 돌린다
-- ══════════════════════════════════════════════════════════════════════════

begin;

-- 지우기 전 수를 한 번 더 찍는다(트랜잭션 안이라 되돌릴 수 있다).
select count(*) as 지울_줄 from public.business_cards where status = 'draft';

delete from public.business_cards
 where status = 'draft';

-- 지운 뒤 — draft 가 0 이어야 한다.
select status, count(*) as 줄수
  from public.business_cards
 group by status
 order by 1;

commit;

-- ══════════════════════════════════════════════════════════════════════════
-- [2단계] 한 묶음만 지우고 싶을 때 (주석을 걷고 묶음 id 를 넣는다)
-- ══════════════════════════════════════════════════════════════════════════
-- delete from public.business_cards
--  where status = 'draft'
--    and import_batch_id = '여기에-묶음-id';

notify pgrst, 'reload schema';
