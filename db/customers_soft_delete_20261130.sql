-- 회사·사업장·대리점·담당자 **숨기기의 자국** — 누가·왜 (2026-11-30, 단건 3)
--
-- ── 무엇이 비어 있었나 ────────────────────────────────────────────────────
-- /api/customer-delete 는 지울 때 **세 칸을 함께** 적는다:
--
--     const full = { deleted_at: now, deleted_by: caller.engineer_id, delete_reason: reason }
--     let { error } = await sb.from(table).update(full).eq(key, id)
--     if (error && (error.code === '42703' || error.code === 'PGRST204')) {
--       const again = await sb.from(table).update({ deleted_at: now }).eq(key, id)   // ← 여기로 떨어진다
--     }
--
-- 그런데 뒤의 두 칸은 **devices 에만** 있다(db/devices_soft_delete_20261125.sql 이
-- devices 만 손봤다). customers·contacts 는 늘 42703 으로 떨어져 **시각만** 적힌다.
--
--   2026-11-30 읽기 확인(PostgREST):
--     customers.delete_reason  → 400 42703  column customers.delete_reason does not exist
--     customers.deleted_by     → 400 42703
--     contacts.delete_reason   → 400 42703
--     contacts.deleted_by      → 400 42703
--     devices.delete_reason    → 200  있다
--     devices.deleted_by       → 200  있다
--
-- ── 그럼 까닭은 어디 있었나 — **사라지지 않았다** ─────────────────────────
-- 같은 라우트가 `customer_events` 에 `customer_deleted` 한 줄을 **늘** 적고, 그 payload 에
-- `reason` 이 들어 있다. 활동 이력은 그 줄을 「삭제 · {이름} · {대상} 숨김 — {까닭}」으로
-- 보여 준다. 즉 **이력은 멀쩡하다.** 이 파일이 채우는 것은 다른 쪽이다.
--
-- ── 그래도 칸이 있어야 하는 까닭 ──────────────────────────────────────────
-- devices 파일의 머리말이 그 둘을 왜 갈라 두었는지 적고 있다:
--
--     「표의 두 칸은 "지금 이 줄이 왜 숨어 있나"를 **그 줄만 보고** 알 수 있게 하는
--       쪽이고, 사건은 이력이다.」
--
-- 복구 목록(/api/customer-delete 의 list-deleted)이 지금 「회사 · 2026-11-29 숨김」까지만
-- 적는 것도 그 때문이다 — 줄에 까닭이 없어서 사건 표를 따로 뒤져야 한다. 칸이 생기면
-- 그 자리에서 까닭을 함께 보여 줄 수 있다. **devices 와 모양을 맞춘다.**
--
-- ⚠ 이 파일은 **칸만 만든다.** 화면·라우트는 고치지 않는다 — 라우트는 이미 위 `full` 로
--   세 칸을 적으려 하고 있으므로, 칸이 생기는 순간부터 **저절로** 채워진다.
--   지난 줄은 비어 있다(소급하지 않는다 — 까닭은 사건에 있고, 없는 것을 지어내지 않는다).
--
-- 재실행 안전 — add column if not exists.

-- ── [0단계] 지금 어떤가 — 돌리기 전에 눈으로 본다 ─────────────────────────
--
--   select table_name, column_name
--     from information_schema.columns
--    where table_schema = 'public'
--      and table_name in ('customers', 'contacts', 'devices')
--      and column_name in ('deleted_at', 'deleted_by', 'delete_reason')
--    order by table_name, column_name;
--   기대(적용 전): customers·contacts 는 deleted_at 만, devices 는 셋 다 → 5행
--   기대(적용 후): 세 표 모두 셋 다 → 9행
--
--   select count(*) from public.customers where deleted_at is not null;   -- 2026-11-30: 159
--   select count(*) from public.contacts  where deleted_at is not null;

begin;

alter table public.customers
  add column if not exists deleted_by    integer references public.engineers(engineer_id),
  add column if not exists delete_reason text;

alter table public.contacts
  add column if not exists deleted_by    integer references public.engineers(engineer_id),
  add column if not exists delete_reason text;

comment on column public.customers.deleted_by    is '숨긴 사람(engineers). /api/customer-delete 가 세션에서 넣는다.';
comment on column public.customers.delete_reason is '숨긴 까닭(창에서 필수로 받는다). 같은 값이 customer_events 의 customer_deleted 에도 남는다.';
comment on column public.contacts.deleted_by     is '숨긴 사람(engineers). /api/customer-delete 가 세션에서 넣는다.';
comment on column public.contacts.delete_reason  is '숨긴 까닭(창에서 필수로 받는다). 같은 값이 customer_events 의 customer_deleted 에도 남는다.';

-- 숨긴 줄만 따로 보는 자리(복구 목록)가 빠르게 읽도록 — devices 와 같은 모양이다.
create index if not exists customers_deleted_idx
  on public.customers (deleted_at) where deleted_at is not null;
create index if not exists contacts_deleted_idx
  on public.contacts (customer_id, deleted_at) where deleted_at is not null;

commit;

-- ── 확인 ──────────────────────────────────────────────────────────────────
--   위 [0단계] 의 첫 조회를 다시 돌린다 → 9행
--
--   그 뒤 화면에서 사업장 하나를 지워 보고(까닭을 적고), 그 줄에 값이 들어갔는지 본다:
--     select customer_id, company_name, deleted_at, deleted_by, delete_reason
--       from public.customers where deleted_at is not null
--      order by deleted_at desc limit 5;
--   ⚠ 실제 운영 줄로 시험하지 말 것 — [검증용] 줄을 만들어 지우고 그 id 로 되돌린다.

notify pgrst, 'reload schema';
