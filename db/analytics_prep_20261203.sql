-- 분석 자료 손질 — **날짜 칸 넷을 timestamptz 로** + 연결 후보 보기 (2026-12-03)
--
-- ── 왜 ───────────────────────────────────────────────────────────────────
--   docs/analytics-data-20261203.md 가 재어 본 것 —
--
--     customers.created_at        text · **빈 글자 1,213줄(53%)**
--     devices.install_date        text · 가장 작은 값 `" "`, 가장 큰 값 `"9"`
--     devices.install_year        text · null 408줄
--     service_history.visit_year  text · 「2026 」처럼 **뒤 공백**
--
--   그래서 「신규 고객 추이」·「장비 설치 연도별」 카드는 **그릴 수 없다**(글자 순으로
--   정렬되어 `"9"` 가 「2026」보다 크다). 분석 페이지보다 이것이 먼저다.
--
-- ── 무엇을 하나 ──────────────────────────────────────────────────────────
--   [0단계]  조회만 — 변환되는 줄·안 되는 줄을 **눈으로 본다**
--   [1단계]  백업 표를 만든다(원본 글자를 그대로 남긴다)
--   [2단계]  칸을 바꾼다 — 변환 실패는 **null**, 건수를 돌려준다
--   [3단계]  견적↔포캐스트 **자동 연결 후보**를 본다 (UPDATE 는 주석 — 돌리지 않는다)
--
-- ⚠ **되돌릴 수 있다.** 원본은 `analytics_backup_20261203` 네 표에 글자 그대로 남는다.
--   되돌리기는 맨 아래 [되돌리기] 절에 적어 두었다.
-- ⚠ [2단계]는 **트랜잭션 안**이다. [0단계] 숫자가 뜻에 맞을 때만 commit 한다.

-- ══════════════════════════════════════════════════════════════════════════
-- [0단계] 먼저 본다 (읽기만)
-- ══════════════════════════════════════════════════════════════════════════

-- ① 지금 그 칸들이 **무슨 꼴**인가. 넷 다 text 여야 한다(이미 timestamptz 면 돌릴 것이 없다).
select table_name, column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and (table_name, column_name) in (
     ('customers', 'created_at'), ('devices', 'install_date'),
     ('devices', 'install_year'), ('service_history', 'visit_year'))
 order by table_name, column_name;

-- ② 몇 줄이 변환되고 몇 줄이 **못 되나**.
--    2026-12-03 조회 기준 **예상** —
--      customers.created_at        전체 2,286 · 값 있음 2,286 · **빈 글자 1,213** → null 1,213
--      devices.install_date        전체 1,473 · 값 있음 1,427 · 공백·`"9"` 류가 섞여 있다
--      devices.install_year        전체 1,473 · 값 있음 1,065 · 연도 네 자리
--      service_history.visit_year  전체   378 · 값 있음   148 · 「2026 」 뒤 공백
with s as (
  select 'customers.created_at' as 칸,
         count(*) as 전체,
         count(*) filter (where created_at is not null and btrim(created_at) <> '') as 값_있음,
         count(*) filter (where created_at is null or btrim(created_at) = '') as 빈_값
    from public.customers
  union all
  select 'devices.install_date',
         count(*),
         count(*) filter (where install_date is not null and btrim(install_date) <> ''),
         count(*) filter (where install_date is null or btrim(install_date) = '')
    from public.devices
  union all
  select 'devices.install_year',
         count(*),
         count(*) filter (where install_year is not null and btrim(install_year) <> ''),
         count(*) filter (where install_year is null or btrim(install_year) = '')
    from public.devices
  union all
  select 'service_history.visit_year',
         count(*),
         count(*) filter (where visit_year is not null and btrim(visit_year) <> ''),
         count(*) filter (where visit_year is null or btrim(visit_year) = '')
    from public.service_history
)
select * from s order by 칸;

-- ③ **변환되지 않는 값**을 하나씩 본다 — 이 목록이 곧 null 이 될 줄들이다.
--    `"9"`·`" "`·「2026 」처럼 사람이 보면 까닭을 아는 값들이다.
select 'devices.install_date' as 칸, install_date as 값, count(*) as 줄수
  from public.devices
 where install_date is not null
   and btrim(install_date) <> ''
   and to_timestamp_or_null(install_date) is null
 group by 1, 2 order by 3 desc limit 30;
-- ⚠ 위 조회는 아래 [1단계]에서 만드는 함수(to_timestamp_or_null)를 쓴다.
--   먼저 [1단계]를 돌린 뒤 이 줄을 다시 보라(함수는 조회만 하므로 안전하다).

-- ══════════════════════════════════════════════════════════════════════════
-- [1단계] 백업 표와 도우미 함수 (재실행 안전)
-- ══════════════════════════════════════════════════════════════════════════

create schema if not exists analytics_backup_20261203;

comment on schema analytics_backup_20261203 is
  '2026-12-03 날짜 칸 변환 전의 **원본 글자**. 되돌릴 때 쓴다(db/analytics_prep_20261203.sql).';

-- 원본을 글자 그대로 — id 와 그 칸만 담는다(표를 통째로 복사하지 않는다).
create table if not exists analytics_backup_20261203.customers_created_at as
  select customer_id, created_at::text as created_at_text from public.customers;
create table if not exists analytics_backup_20261203.devices_install as
  select device_id, install_date::text as install_date_text, install_year::text as install_year_text
    from public.devices;
create table if not exists analytics_backup_20261203.service_visit_year as
  select service_id, visit_year::text as visit_year_text from public.service_history;

-- 글자를 날짜로 — **못 되면 null**. 던지지 않는다(한 줄 때문에 전체가 멈추지 않게).
create or replace function to_timestamp_or_null(v text)
returns timestamptz
language plpgsql
immutable
as $$
begin
  if v is null or btrim(v) = '' then return null; end if;
  -- 「2026 」처럼 공백이 붙은 값, 「2026」처럼 연도만 있는 값을 함께 받는다.
  if btrim(v) ~ '^\d{4}$' then return (btrim(v) || '-01-01')::timestamptz; end if;
  if btrim(v) ~ '^\d{4}-\d{2}$' then return (btrim(v) || '-01')::timestamptz; end if;
  return btrim(v)::timestamptz;
exception when others then
  return null;
end;
$$;

comment on function to_timestamp_or_null(text) is
  '글자를 timestamptz 로. 못 되면 null(던지지 않는다). 2026-12-03 분석 자료 손질용.';

-- 연도만 있는 칸을 **정수**로 — 1900~2100 밖이면 null.
create or replace function to_year_or_null(v text)
returns integer
language plpgsql
immutable
as $$
declare n integer;
begin
  if v is null or btrim(v) = '' then return null; end if;
  if btrim(v) !~ '^\d{4}$' then return null; end if;
  n := btrim(v)::integer;
  if n < 1900 or n > 2100 then return null; end if;
  return n;
exception when others then
  return null;
end;
$$;

-- ══════════════════════════════════════════════════════════════════════════
-- [2단계] 칸을 바꾼다 (트랜잭션 — [0단계] ②·③ 을 보고 나서)
-- ══════════════════════════════════════════════════════════════════════════

begin;

-- 전 — 몇 줄이 null 이 될 것인가. **이 숫자를 눈으로 보고** 아래를 돌린다.
select
  (select count(*) from public.customers
    where created_at is not null and btrim(created_at::text) <> ''
      and to_timestamp_or_null(created_at::text) is null)        as customers_못_바꿈,
  (select count(*) from public.devices
    where install_date is not null and btrim(install_date::text) <> ''
      and to_timestamp_or_null(install_date::text) is null)      as devices_날짜_못_바꿈,
  (select count(*) from public.devices
    where install_year is not null and btrim(install_year::text) <> ''
      and to_year_or_null(install_year::text) is null)           as devices_연도_못_바꿈,
  (select count(*) from public.service_history
    where visit_year is not null and btrim(visit_year::text) <> ''
      and to_year_or_null(visit_year::text) is null)             as service_연도_못_바꿈;

-- ① customers.created_at → timestamptz
--    ⚠ **기본값을 함께 준다.** 지금은 text 라 기본값이 없어 새 줄도 빈 글자가 됐다 —
--      그래서 53%가 비어 있는 것이다. 바꾸고 나면 새 줄은 now() 가 들어간다.
alter table public.customers
  alter column created_at type timestamptz using to_timestamp_or_null(created_at::text);
alter table public.customers
  alter column created_at set default now();

-- ② devices.install_date → timestamptz · install_year → integer
alter table public.devices
  alter column install_date type timestamptz using to_timestamp_or_null(install_date::text);
alter table public.devices
  alter column install_year type integer using to_year_or_null(install_year::text);

-- ③ service_history.visit_year → integer
alter table public.service_history
  alter column visit_year type integer using to_year_or_null(visit_year::text);

comment on column public.customers.created_at is
  '등록 시각. 2026-12-03 에 text → timestamptz (빈 글자 1,213줄은 null 이 됐다). 기본값 now().';
comment on column public.devices.install_date is
  '설치일. 2026-12-03 에 text → timestamptz (`" "`·`"9"` 같은 값은 null 이 됐다).';
comment on column public.devices.install_year is
  '설치 연도. 2026-12-03 에 text → integer (1900~2100 밖은 null).';
comment on column public.service_history.visit_year is
  '방문 연도. 2026-12-03 에 text → integer (「2026 」 뒤 공백을 걷었다).';

-- 후 — 꼴이 바뀌었나, null 이 몇 줄인가.
select table_name, column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and (table_name, column_name) in (
     ('customers', 'created_at'), ('devices', 'install_date'),
     ('devices', 'install_year'), ('service_history', 'visit_year'))
 order by table_name, column_name;

select
  (select count(*) from public.customers where created_at is null)        as customers_null,
  (select count(*) from public.devices where install_date is null)        as devices_날짜_null,
  (select count(*) from public.devices where install_year is null)        as devices_연도_null,
  (select count(*) from public.service_history where visit_year is null)  as service_연도_null;

-- 최초·최근이 **날짜로** 정렬되는지 — 이것이 바꾼 까닭이다.
select min(install_date) as 가장_오래된_설치, max(install_date) as 가장_최근_설치
  from public.devices;

-- 눈으로 보고 — 맞으면 commit, 아니면 rollback.
commit;
-- rollback;

-- ══════════════════════════════════════════════════════════════════════════
-- [3단계] 견적 ↔ 포캐스트 **자동 연결 후보** (조회만 — UPDATE 는 주석)
-- ══════════════════════════════════════════════════════════════════════════
--
--   `quotes.opportunity_id` 가 **234/238(98.3%)** 비어 있다. 그 고리가 없으면 깔때기
--   (리드 → 포캐스트 → 견적 → 수주)를 그릴 수 없다.
--
--   후보 규칙 — 같은 고객사 · 같은 담당 · 견적일과 마감일이 **±60일** 안이고,
--   그 조건에 맞는 포캐스트가 **딱 하나**인 견적. 둘 이상이면 사람이 골라야 한다.
--
--   ⚠ **UPDATE 는 돌리지 않는다.** 아래 주석을 떼는 일은 후보 표를 눈으로 보고
--     사람이 정한다 — 잘못 이으면 두 건의 금액이 한 건으로 세어진다.

with cand as (
  select q.quote_id,
         q.quote_number,
         q.quote_date,
         q.customer_id,
         q.engineer_id,
         o.opportunity_id,
         o.title           as 포캐스트,
         o.expected_close,
         o.stage,
         abs(o.expected_close - q.quote_date) as 날짜차
    from public.quotes q
    join public.sales_opportunities o
      on o.customer_id = q.customer_id
     and o.engineer_id = q.engineer_id
     and abs(o.expected_close - q.quote_date) <= 60
   where q.opportunity_id is null
     and q.deleted_at is null
),
only_one as (
  select quote_id from cand group by quote_id having count(*) = 1
)
select c.*
  from cand c
  join only_one one using (quote_id)
 order by c.quote_date desc;

-- 둘 이상 걸린 견적 — **사람이 골라야 한다**(자동으로 잇지 않는다).
with cand as (
  select q.quote_id, q.quote_number, o.opportunity_id, o.title
    from public.quotes q
    join public.sales_opportunities o
      on o.customer_id = q.customer_id
     and o.engineer_id = q.engineer_id
     and abs(o.expected_close - q.quote_date) <= 60
   where q.opportunity_id is null and q.deleted_at is null
)
select quote_id, quote_number, count(*) as 후보수,
       string_agg(opportunity_id::text || ' ' || title, ' / ') as 후보들
  from cand group by 1, 2 having count(*) > 1 order by 3 desc;

-- ⚠ 아래는 **돌리지 않는다**. 위 첫 조회(후보 하나뿐인 견적)를 눈으로 보고,
--   맞다고 판단되면 그때 주석을 떼고 트랜잭션 안에서 돌린다.
--
-- begin;
-- with cand as (
--   select q.quote_id, o.opportunity_id
--     from public.quotes q
--     join public.sales_opportunities o
--       on o.customer_id = q.customer_id
--      and o.engineer_id = q.engineer_id
--      and abs(o.expected_close - q.quote_date) <= 60
--    where q.opportunity_id is null and q.deleted_at is null
-- ),
-- only_one as (select quote_id from cand group by quote_id having count(*) = 1)
-- update public.quotes q
--    set opportunity_id = c.opportunity_id
--   from cand c join only_one using (quote_id)
--  where q.quote_id = c.quote_id;
-- select count(*) as 이어진_견적 from public.quotes where opportunity_id is not null;
-- commit;

-- ══════════════════════════════════════════════════════════════════════════
-- [되돌리기] — 원본 글자가 백업 표에 그대로 있다
-- ══════════════════════════════════════════════════════════════════════════
--
-- begin;
-- alter table public.customers alter column created_at drop default;
-- alter table public.customers alter column created_at type text using created_at::text;
-- update public.customers c set created_at = b.created_at_text
--   from analytics_backup_20261203.customers_created_at b
--  where b.customer_id = c.customer_id;
--
-- alter table public.devices alter column install_date type text using install_date::text;
-- alter table public.devices alter column install_year type text using install_year::text;
-- update public.devices d set install_date = b.install_date_text, install_year = b.install_year_text
--   from analytics_backup_20261203.devices_install b
--  where b.device_id = d.device_id;
--
-- alter table public.service_history alter column visit_year type text using visit_year::text;
-- update public.service_history s set visit_year = b.visit_year_text
--   from analytics_backup_20261203.service_visit_year b
--  where b.service_id = s.service_id;
-- commit;
--
-- ⚠ 백업 표는 **지우지 않는다** — 되돌릴 일이 없다고 확인된 뒤에 지운다.

-- ══════════════════════════════════════════════════════════════════════════
-- [날짜 규칙] — 수주·매출을 어느 칸으로 세나 (코드와 같은 말)
-- ══════════════════════════════════════════════════════════════════════════
--
--   `quotes.order_date` · `quotes.revenue_date` 는 **쓰지 않는다** — 둘 다 **0%** 다
--   (2026-12-03 실측 0/238). 실제로 채워지는 칸은 —
--
--     수주 = purchase_order_at        85/238 (35.7%)   발주를 받은 때
--     매출 = order_completed_at       66/238 (27.7%)   주문이 끝난 때
--
--   ⚠⚠ **2026-12-04 정정 — 매출은 `tax_invoice_completed_at`(세금계산서 발행일)이다.**
--     위의 「매출 = order_completed_at」은 **틀렸다.** 코드는 그때도
--     tax_invoice_completed_at 으로 세고 있었다(lib/salesStats.ts 의 inRevenuePeriod) —
--     이 글이 코드를 따라오지 못한 것이고, Kevin 이 코드 쪽이 맞다고 정했다.
--     (docs/decisions.md 2026-12-04 · lib/salesWindow.ts 머리말)
--     위 숫자(27.7%)는 2026-12-03 실측 그대로 남겨 둔다 — **그때 센 것**이기 때문이다.
--
--   코드도 그 칸을 본다(lib/forecast.ts · lib/salesWindow.ts 주석).
--   분석 페이지도 **같은 칸**을 써야 「실적 현황 12억 vs 분석 11억」이 생기지 않는다.
--
--   ⚠ 두 칸을 지우지는 않는다. 옛 줄에 값이 들어 있을 수 있고(지금은 0이다),
--     지우는 일은 따로 판단할 것이다. **읽지 않는 것**으로 충분하다.
