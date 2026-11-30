-- 포캐스트 **등록 창 V2** 가 쓰는 칸과 함수 (2026-11-30)
--
-- 시안: docs/design/opp-create.html · opp-create.png
--
-- ── 둘을 담는다 ──────────────────────────────────────────────────────────
--   ① 칸 넷 + 이음표 하나 — 「어디서 온 건인가 · 무엇을 달라고 했나 · 누가 고객인가」
--   ② 함수 하나      — 새 회사까지 **한 트랜잭션**으로 만든다
--
-- ════════════════════════════════════════════════════════════════════════
-- ① 칸
-- ════════════════════════════════════════════════════════════════════════
--
--   request_note        고객이 원하는 것(장비·수량·범위·시기·예산).
--                       ⚠ **리드의 칸과 같은 이름**이다(leads.request_note) — 리드에서
--                         넘어온 건은 그 글자가 그대로 옮겨 온다. 이름이 다르면 옮기는
--                         자리마다 짝을 외워야 한다.
--   source_kind         'direct'(직판) | 'partner'(대리점). 비면 직판으로 읽는다.
--   partner_id          대리점 — customers 의 대리점 줄(is_agency).
--                       ⚠ 리드는 이것을 **글자**로 들고 있다(leads.partner_company).
--                         포캐스트는 **id** 로 건다 — 대리점은 이 저장소에 이미 줄로 있고,
--                         글자로 두면 하나무역처럼 같은 곳이 두 이름으로 갈린다.
--   partner_contact_id  대리점 담당자 — contacts 줄. 리드의 partner_name/partner_contact
--                       (글자 둘)에 해당한다. 같은 까닭으로 id 로 건다.
--
--   opportunity_contacts  **고객 담당자 여럿** — 한 건에 둘 이상 붙는다(품질·구매).
--                         sales_opportunities 에 칸 하나로는 담을 수 없어 이음표를 둔다.
--
-- 2026-11-30 읽기 확인: sales_opportunities 에 memo · kind · created_by 는 **있고**
--   (db/opportunity_memo_20261130.sql 적용 완료), 위 넷은 **없다**(400 42703).
--
-- ── 적용 전에도 돈다 ─────────────────────────────────────────────────────
--   등록 창은 42703/PGRST204 를 만나면 **그 칸들을 빼고 다시 저장한다**. 포캐스트는
--   그대로 만들어지고 출처·요청 내용·고객 담당자만 비어 있다. 한 줄도 못 담는 것보다 낫다.
--
-- 재실행 안전 — add column if not exists · create table if not exists ·
--               create or replace function.

-- ── [0단계] 지금 어떤가 ───────────────────────────────────────────────────
--
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'sales_opportunities'
--      and column_name in ('request_note', 'source_kind', 'partner_id', 'partner_contact_id');
--   기대(적용 전): 0행 · (적용 후): 4행
--
--   select to_regclass('public.opportunity_contacts');        -- 적용 전 null
--   select to_regproc('public.create_opportunity_full');      -- 적용 전 null
--   select count(*) from public.sales_opportunities;          -- 지금 줄 수를 적어 둔다

begin;

-- ── 칸 넷 ─────────────────────────────────────────────────────────────────
alter table public.sales_opportunities
  add column if not exists request_note       text,
  add column if not exists source_kind        text,
  add column if not exists partner_id         integer references public.customers(customer_id),
  add column if not exists partner_contact_id integer references public.contacts(contact_id);

comment on column public.sales_opportunities.request_note is
  '고객이 원하는 것(장비·수량·범위·시기·예산). leads.request_note 와 **같은 이름**이다 — 리드에서 넘어온 건은 그 글자가 그대로 온다.';
comment on column public.sales_opportunities.source_kind is
  '어디서 온 건인가 — direct(직판) · partner(대리점). 비면 직판으로 읽는다. CHECK 는 걸지 않는다(값이 늘 수 있다).';
comment on column public.sales_opportunities.partner_id is
  '대리점(customers 의 is_agency 줄). 리드는 글자(partner_company)로 들고 있지만 포캐스트는 id 로 건다 — 글자로 두면 같은 대리점이 두 이름으로 갈린다.';
comment on column public.sales_opportunities.partner_contact_id is
  '대리점 담당자(contacts). 리드의 partner_name/partner_contact 에 해당한다.';

-- ── 고객 담당자 여럿 ──────────────────────────────────────────────────────
create table if not exists public.opportunity_contacts (
  opportunity_id integer not null references public.sales_opportunities(opportunity_id) on delete cascade,
  contact_id     integer not null references public.contacts(contact_id) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (opportunity_id, contact_id)
);
comment on table public.opportunity_contacts is
  '한 포캐스트의 고객 담당자 여럿(품질·구매처럼 둘 이상이 붙는다). 포캐스트가 지워지면 함께 사라진다(cascade) — 담당자 줄 자체는 남는다.';

create index if not exists opportunity_contacts_contact_idx
  on public.opportunity_contacts (contact_id);

alter table public.opportunity_contacts enable row level security;

-- 읽기는 로그인 전원(화면이 상세에서 보여 준다), 쓰기도 로그인 전원 —
-- 포캐스트 자체가 그렇다(sales_opportunities 의 RLS 와 같은 폭으로 둔다).
drop policy if exists opportunity_contacts_select on public.opportunity_contacts;
create policy opportunity_contacts_select on public.opportunity_contacts
  for select to authenticated using (true);
drop policy if exists opportunity_contacts_insert on public.opportunity_contacts;
create policy opportunity_contacts_insert on public.opportunity_contacts
  for insert to authenticated with check (true);
drop policy if exists opportunity_contacts_delete on public.opportunity_contacts;
create policy opportunity_contacts_delete on public.opportunity_contacts
  for delete to authenticated using (true);

-- ════════════════════════════════════════════════════════════════════════
-- ② 함수 — 회사 → 사업장 → 포캐스트를 **한 트랜잭션**으로
-- ════════════════════════════════════════════════════════════════════════
--
-- 왜 함수인가 — 새 회사로 포캐스트를 열면 쓰기가 셋이다(회사·사업장·포캐스트).
-- 화면에서 셋을 차례로 쏘면 둘째가 실패했을 때 **회사만 덩그러니 남는다**. 한 함수
-- 안에서 하면 하나라도 실패할 때 전부 되돌아간다.
--
-- ⚠ 적용 전에도 등록은 된다 — 화면이 함수가 없으면(42883/PGRST202) 셋을 차례로 쓰고,
--   중간에 실패하면 **앞서 만든 것을 지운다**(lib/addCustomer.ts 의 rollback 과 같은 태도).
--   그래도 함수 쪽이 낫다: 되돌리는 일 자체가 실패할 수 있다.
--
-- 돌려주는 것: 만들어진 포캐스트 id.
create or replace function public.create_opportunity_full(
  p_company_id       integer,          -- 기존 회사면 그 id, 새로 만들면 null
  p_company_name     text,             -- 새 회사일 때만
  p_company_name_en  text,
  p_is_agency        boolean,          -- 새 회사의 구분(회사/대리점)
  p_company_phone    text,
  p_site_id          integer,          -- 기존 사업장이면 그 id, 새로 만들면 null
  p_site_name        text,             -- 새 사업장일 때만
  p_site_phone       text,
  p_site_address     text,
  p_title            text,
  p_stage            text,
  p_engineer_id      integer,
  p_expected_amount  bigint,
  p_expected_close   date,
  p_kind             text,
  p_request_note     text,
  p_memo             text,
  p_source_kind      text,
  p_partner_id       integer,
  p_partner_contact_id integer,
  p_contact_ids      integer[],        -- 고객 담당자 여럿
  p_created_by       integer
) returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_company_id integer := p_company_id;
  v_site_id    integer := p_site_id;
  v_opp_id     integer;
  v_contact    integer;
begin
  -- ① 회사 — 주지 않았으면 만든다.
  if v_company_id is null then
    if coalesce(btrim(p_company_name), '') = '' then
      raise exception '회사명이 없습니다';
    end if;
    insert into customers (company_name, name_en, is_parent, is_agency, phone)
    values (btrim(p_company_name), nullif(btrim(coalesce(p_company_name_en, '')), ''),
            true, coalesce(p_is_agency, false), nullif(btrim(coalesce(p_company_phone, '')), ''))
    returning customer_id into v_company_id;
  end if;

  -- ② 사업장 — 주지 않았으면 만든다. **회사만 있고 사업장이 없는 상태를 만들지 않는다.**
  if v_site_id is null then
    if coalesce(btrim(p_site_name), '') = '' then
      raise exception '사업장명이 없습니다';
    end if;
    insert into customers (company_name, site_name, parent_customer_id, is_parent, is_agency, phone, address)
    values (btrim(coalesce(p_company_name, '')) || ' ' || btrim(p_site_name),
            btrim(p_site_name), v_company_id, false, false,
            nullif(btrim(coalesce(p_site_phone, '')), ''),
            nullif(btrim(coalesce(p_site_address, '')), ''))
    returning customer_id into v_site_id;
  end if;

  -- ③ 포캐스트
  insert into sales_opportunities (
    customer_id, engineer_id, title, stage, expected_amount, expected_close,
    kind, memo, request_note, source_kind, partner_id, partner_contact_id, created_by
  ) values (
    v_site_id, p_engineer_id, btrim(p_title), coalesce(nullif(btrim(coalesce(p_stage, '')), ''), '상담'),
    p_expected_amount, p_expected_close,
    nullif(btrim(coalesce(p_kind, '')), ''), nullif(btrim(coalesce(p_memo, '')), ''),
    nullif(btrim(coalesce(p_request_note, '')), ''),
    coalesce(nullif(btrim(coalesce(p_source_kind, '')), ''), 'direct'),
    p_partner_id, p_partner_contact_id, p_created_by
  ) returning opportunity_id into v_opp_id;

  -- ④ 고객 담당자 여럿
  if p_contact_ids is not null then
    foreach v_contact in array p_contact_ids loop
      insert into opportunity_contacts (opportunity_id, contact_id)
      values (v_opp_id, v_contact)
      on conflict do nothing;
    end loop;
  end if;

  return v_opp_id;
end;
$function$;

revoke all on function public.create_opportunity_full(
  integer, text, text, boolean, text, integer, text, text, text, text, text, integer,
  bigint, date, text, text, text, text, integer, integer, integer[], integer
) from public;
grant execute on function public.create_opportunity_full(
  integer, text, text, boolean, text, integer, text, text, text, text, text, integer,
  bigint, date, text, text, text, text, integer, integer, integer[], integer
) to authenticated;

commit;

-- ── 확인 ──────────────────────────────────────────────────────────────────
--   위 [0단계] 의 셋을 다시 돌린다 → 4행 · 표 있음 · 함수 있음
--
--   ⚠ 운영 줄로 시험하지 말 것. [검증용] 로 한 번 만들고 그 id 로 지운다:
--     select public.create_opportunity_full(
--       null, '[검증용] 테스트회사', null, false, null,
--       null, '본사', null, null,
--       '[검증용] 등록 확인', '상담', <내 engineer_id>, 1000000, '2026-12-01',
--       null, '요청 내용 확인', null, 'direct', null, null, null, <내 engineer_id>);
--     -- 돌아온 id 로: delete from sales_opportunities where opportunity_id = <id>;
--     --              delete from customers where company_name like '[검증용]%';

notify pgrst, 'reload schema';
