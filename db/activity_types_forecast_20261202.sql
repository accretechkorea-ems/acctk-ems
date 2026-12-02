-- 영업활동 종류 — **포캐스트에서 적는 여섯** (2026-12-02) · 초안
--
-- ── 지금 무엇이 있나 (2026-12-02 읽기 확인) ──────────────────────────────
--   public.activity_types (code · label · sort_order · is_active · is_system · is_remote)
--     사양검토 · 경쟁입찰 · 리드 등록 · 전화상담 · 방문미팅 · A/S
--
-- ── 무엇을 맞추나 ────────────────────────────────────────────────────────
--   포캐스트 Composer 에서 적는 것은 여섯이다 —
--     전화상담 · 방문미팅 · 사양검토 · **견적제출** · **협상** · 경쟁입찰
--   없는 둘(견적제출·협상)을 **더하고**, 「리드 등록」·「A/S」는 **그 창에서만 뺀다**.
--
--   ⚠ 「리드 등록」·「A/S」를 **표에서 지우지 않는다.** 둘은 다른 자리에서 쓰는 이름이고
--     (리드 접수 화면 · 서비스 기록), 지난 줄의 activity_type 글자도 그 값이다. 지우면
--     옛 줄이 어느 종류였는지 말할 수 없게 된다. 창에서 빼는 일은 **코드**가 한다
--     (lib/activityComposer.ts 의 COMPOSER_EXCLUDED_TYPES) — 그래서 이 파일을 돌리지
--     않아도 창은 이미 여섯만 보여 준다.
--
-- ── 돌릴까 ───────────────────────────────────────────────────────────────
--   **Kevin 판단이다.** 돌리면 견적제출·협상이 **다른 화면의 종류 목록에도** 함께 뜬다
--   (고객 활동 등록 등 — 같은 표를 본다). 그것이 맞다고 보면 돌린다. 돌리지 않아도
--   포캐스트 창에서는 코드의 기본값으로 고를 수 있다.
--
-- 재실행 안전 — on conflict do nothing · update 는 같은 값으로 끝난다.


-- ════════════════════════════════════════════════════════════════
-- [0단계] 지금 어떻게 되어 있나 — 돌리기 전에 본다
-- ════════════════════════════════════════════════════════════════
--
-- ① 지금 목록(차례·켜짐까지).
--   select code, label, sort_order, is_active, is_system
--     from public.activity_types order by sort_order, label;
--
-- ② 열쇠(code)가 무엇으로 생겼나 — 아래가 같은 꼴을 따라야 한다.
--   select code, label from public.activity_types order by code;
--
-- ③ 실제로 쓰인 종류와 건수 — 지우면 안 되는 이름을 여기서 본다.
--   select activity_type, count(*) from public.sales_activities
--    group by activity_type order by 2 desc;
--
-- ④ 띄어쓰기만 다른 이름이 있나(2026-12-02 확인: **0건**).
--   select replace(activity_type, ' ', '') as 열쇠,
--          array_agg(distinct activity_type) as 쓰인_이름, count(*) as 건수
--     from public.sales_activities
--    where activity_type is not null
--    group by 1 having count(distinct activity_type) > 1;


-- ════════════════════════════════════════════════════════════════
-- [1단계] 없는 둘을 더한다
-- ════════════════════════════════════════════════════════════════
--
-- ⚠ code 는 [0단계] ②에서 본 꼴을 따라 적는다. 아래는 **초안**이다 — 그 표가 code 를
--   영문으로 쓰고 있으면 'quote_submitted' · 'negotiation' 쪽을, 한글 label 을 그대로
--   code 로 쓰고 있으면 label 과 같은 값을 쓴다. 돌리기 전에 맞춰라.

begin;

insert into public.activity_types (code, label, sort_order, is_active, is_system, is_remote)
values
  ('quote_submitted', '견적제출', 40, true, false, false),
  ('negotiation',     '협상',     50, true, false, false)
on conflict (code) do nothing;

-- 차례 — 포캐스트에서 읽는 순서대로 둔다(전화상담 → 방문미팅 → 사양검토 → 견적제출 → 협상 → 경쟁입찰).
-- label 로 짚는다(code 가 무엇인지 위에서 확인한 뒤 code 로 바꿔 적어도 된다).
update public.activity_types set sort_order = 10 where label = '전화상담';
update public.activity_types set sort_order = 20 where label = '방문미팅';
update public.activity_types set sort_order = 30 where label = '사양검토';
update public.activity_types set sort_order = 40 where label = '견적제출';
update public.activity_types set sort_order = 50 where label = '협상';
update public.activity_types set sort_order = 60 where label = '경쟁입찰';

commit;


-- ── 「리드 등록」·「A/S」 ─────────────────────────────────────────────────
--   **지우지 않는다.** 포캐스트 창에서 빼는 일은 코드가 한다. 다른 화면에서도 빼야
--   한다고 Kevin 이 판단하면 아래 두 줄로 **끄기만** 한다(줄은 그대로 남는다).
--
--   update public.activity_types set is_active = false where label in ('리드 등록', 'A/S');
--
--   ⚠ 끄면 지난 줄의 종류 이름은 그대로 남지만, 새로 고를 수는 없다. 서비스 기록이
--     'A/S' 를 쓰고 있으면 그쪽이 먼저 막힌다 — [0단계] ③으로 건수를 보고 판단한다.


-- ── 확인 ─────────────────────────────────────────────────────────────────
--   select code, label, sort_order, is_active from public.activity_types
--    order by sort_order, label;
--                → 전화상담 10 · 방문미팅 20 · 사양검토 30 · 견적제출 40 · 협상 50 · 경쟁입찰 60
--                  (리드 등록 · A/S 는 그대로 남아 있다)

notify pgrst, 'reload schema';
