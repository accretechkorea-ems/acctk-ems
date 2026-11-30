-- 회사 2574(하나무역)를 **왜 숨겼는지** 한 줄 남긴다 (2026-11-30, 단건 3)
--
-- ── 무슨 일이 있었나 ──────────────────────────────────────────────────────
-- 하나무역은 EMS 에 **두 줄**로 있었다:
--     customer_id 1767  대리점 하나무역   (is_agency = true)   ← 쓰는 줄
--     customer_id 2574  회사   하나무역   (is_parent = true)   ← 1767 을 담아 두던 껍데기
-- 2026-11-29 에 2574 의 `deleted_at` 이 채워졌다(23:40:27 UTC). 1767 의 부모 연결도
-- 이미 끊겨 있다(parent_customer_id = null) — 그래서 2574 에 묶인 사업장은 **0곳**이다.
--
-- 그런데 그 일은 **화면이 아니라 SQL 로** 이루어져서, /api/customer-delete 가 늘 적는
-- `customer_events` 한 줄이 없다. 2026-11-30 읽기 확인:
--
--     select * from customer_events where customer_id = 2574;   → 0행
--
-- 활동 이력에서 2574 를 열면 **왜 사라졌는지 아무 데도 없다.** 이 파일이 그 한 줄을 넣는다.
--
-- ── 이 줄 말고 또 있나 — 세어 봤다 (2026-11-30, 읽기만) ───────────────────
--   지워진 회사·사업장 **159줄**을 전부 훑었다:
--     · customer_deleted 사건 있음 ............................   2
--     · sites_merged 의 merged_ids 에 있음 ....................  58   (병합으로 사라진 줄.
--       사건은 **남은 줄에** 적힌다 — 설계대로다. 빠진 것이 아니다)
--     · 어느 쪽도 아님 ........................................  99
--   그 99줄 가운데 **11-24 이후에 지워진 것은 2574 하나뿐**이다. 나머지 98줄은 전부
--   11-23 이전, 곧 `customer_events` 자체가 생기기 전이다(가장 오래된 사건은
--   2026-11-23 01:40). **소급해 지어내지 않는다** — 그때 무엇이 까닭이었는지 아무도 모른다.
--
-- ── 무엇을 넣나 ───────────────────────────────────────────────────────────
--   event_type   customer_deleted      (화면이 「삭제」로 읽는 종류)
--   payload      { kind: 'company', name: '하나무역', reason: '대리점과 중복 등록' }
--   occurred_at  **실제로 지워진 시각**(2574 의 deleted_at)을 그대로 쓴다 — 지금 시각을
--                넣으면 이력의 차례가 어긋난다.
--   actor        null — 사람이 화면에서 누른 것이 아니라 SQL 로 적용한 일이다.
--                누구였는지 적을 근거가 없으므로 **비워 둔다**(지어내지 않는다).
--
--   보이는 모습:  삭제 │ 하나무역 │ 회사 숨김 — 대리점과 중복 등록
--
-- ── 덤 — 줄 자신에게도 적는다(칸이 있을 때만) ─────────────────────────────
--   db/customers_soft_delete_20261130.sql 을 먼저 돌렸으면 `customers.delete_reason` 이
--   있다. 있으면 2574 에도 같은 까닭을 적어 **그 줄만 보고도** 알 수 있게 한다.
--   없으면 조용히 건너뛴다 — 두 파일의 순서를 따지지 않아도 된다.
--
-- 재실행 안전 — 사건은 `not exists` 로 한 번만, 칸 쓰기는 같은 값을 다시 쓸 뿐이다.
-- ⚠ 지우는 문장이 없다. deleted_at 도 건드리지 않는다(이미 찍혀 있다).

-- ── [0단계] 돌리기 전에 눈으로 본다 ───────────────────────────────────────
--
--   -- ① 2574 가 정말 그 줄인가 · 이미 숨겨져 있나
--   select customer_id, company_name, site_name, is_parent, parent_customer_id, deleted_at
--     from public.customers where customer_id = 2574;
--   기대: 하나무역 · is_parent = true · parent 없음 · deleted_at 2026-11-29T23:40:27Z
--
--   -- ② 1767(쓰는 대리점 줄)은 멀쩡한가
--   select customer_id, company_name, is_agency, parent_customer_id, deleted_at
--     from public.customers where customer_id = 1767;
--   기대: 하나무역 · is_agency = true · parent 없음 · deleted_at **null**
--
--   -- ③ 2574 에 묶인 사업장이 없나
--   select count(*) from public.customers where parent_customer_id = 2574;   -- 기대 0
--
--   -- ④ 사건이 정말 없나
--   select id, event_type, occurred_at from public.customer_events where customer_id = 2574;
--   기대: 0행 (있으면 이 파일은 아무것도 하지 않는다)

begin;

-- ── ① 사건 한 줄 ─────────────────────────────────────────────────────────
insert into public.customer_events (customer_id, event_type, occurred_at, actor_engineer_id, payload)
select 2574,
       'customer_deleted',
       c.deleted_at,
       null,
       jsonb_build_object(
         'kind',   'company',
         'name',   coalesce(nullif(btrim(c.company_name), ''), '하나무역'),
         'reason', '대리점과 중복 등록',
         'note',   '2026-11-29 에 SQL 로 숨겼다 — 화면을 거치지 않아 사건이 남지 않았다. '
                   || '2026-11-30 에 이 줄을 뒤에서 채웠다(db/hanamuyeok_2574_event_20261130.sql).',
         'counts', null
       )
  from public.customers c
 where c.customer_id = 2574
   and c.deleted_at is not null
   and not exists (
     select 1 from public.customer_events e
      where e.customer_id = 2574 and e.event_type = 'customer_deleted'
   );

-- ── ② 줄 자신에게도 — `delete_reason` 칸이 있을 때만 ─────────────────────
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'customers' and column_name = 'delete_reason'
  ) then
    update public.customers
       set delete_reason = '대리점과 중복 등록'
     where customer_id = 2574
       and deleted_at is not null
       and delete_reason is null;
    raise notice '2574 의 delete_reason 을 적었다';
  else
    raise notice 'customers.delete_reason 칸이 아직 없다 — 사건만 남기고 넘어간다 (db/customers_soft_delete_20261130.sql)';
  end if;
end $$;

commit;

-- ── 확인 ──────────────────────────────────────────────────────────────────
--   select id, event_type, occurred_at, actor_engineer_id, payload
--     from public.customer_events where customer_id = 2574;
--   기대: 1행 · customer_deleted · occurred_at = 2574 의 deleted_at
--         payload.reason = '대리점과 중복 등록'
--
--   화면: 고객사 → 2574 의 활동 이력 → 「삭제 │ 하나무역 │ 회사 숨김 — 대리점과 중복 등록」
--   (지워진 줄이라 목록에는 안 보인다 — 관리의 복구 목록에서 연다)
--
--   다시 돌려도 0행이 들어간다(not exists).
