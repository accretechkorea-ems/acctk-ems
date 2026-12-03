-- 장비 **납입 시점**을 한 쌍으로 — `install_at` + `install_day_known` (2026-12-04 초안)
--
-- ── 왜 ───────────────────────────────────────────────────────────────────
--   `devices.install_date` 는 **text** 이고 세 꼴이 섞여 있다(2026-12-03 실측, 1,473줄) —
--
--     1~12 (**달만**)           1,101줄   엑셀 시절. 연도는 install_year 에 있다
--     YYYY-MM-DD (날짜까지)       214줄   화면에서 적은 것
--     YYYY-MM (달까지)             59줄   ⚠ 셋째 꼴 — 조사에서 처음 드러났다
--     빈 값·공백                   99줄
--
--   그래서 글자 순으로 정렬된다 — `"9"` 가 `"2026"` 보다 크다. 「설치 연도별」 카드를
--   그릴 수 없고, 정렬·필터·엑셀마다 세 꼴을 다시 가려야 한다.
--   `install_year` 는 연도(빈 값 455줄, 1978~2026).
--
-- ── 무엇으로 옮기나 ──────────────────────────────────────────────────────
--     install_at         timestamptz   납입 시점. **달만 알면 그 달 1일**
--     install_day_known  boolean       날짜까지 아는가 (false = 달까지만 안다)
--
--   화면 표기 — false 면 「2024년 3월」, true 면 「2024-03-15」.
--   그러면 「달까지만 아는 것」을 숨기지 않으면서 날짜로 정렬·집계할 수 있다.
--
-- ── 옛 칸은 **지우지 않는다** ────────────────────────────────────────────
--   `install_date` · `install_year` 를 그대로 둔다. 읽는 코드를 다 옮긴 뒤에
--   따로 판단한다(그 사이에 둘이 어긋나지 않게 아래 ⑤의 트리거는 **두지 않았다** —
--   한쪽만 고치는 길이 생기면 그때 넣는다).
--
-- ⚠ **적용은 Kevin.** [0단계] 숫자를 눈으로 보고 [2단계]를 트랜잭션으로 돌린다.

-- ══════════════════════════════════════════════════════════════════════════
-- [0단계] 먼저 본다 (읽기만)
-- ══════════════════════════════════════════════════════════════════════════

-- ① 꼴이 몇 가지인가 — **예상: 달만 1,101 · 날짜 214 · YYYY-MM 59 · 빈 값 99**
select
  count(*)                                                                   as 전체,
  count(*) filter (where install_date is null or btrim(install_date) = '')    as 빈_값,
  count(*) filter (where btrim(install_date) ~ '^\d{1,2}$')                   as 달만,
  count(*) filter (where btrim(install_date) ~ '^\d{4}-\d{2}$')               as 연월,
  count(*) filter (where btrim(install_date) ~ '^\d{4}-\d{2}-\d{2}')          as 날짜까지,
  count(*) filter (where btrim(install_date) <> ''
                     and btrim(install_date) !~ '^\d{1,2}$'
                     and btrim(install_date) !~ '^\d{4}-\d{2}$'
                     and btrim(install_date) !~ '^\d{4}-\d{2}-\d{2}')         as 그_밖
  from public.devices;

-- ② **달만 있는 줄에 연도가 있나** — 없으면 그 줄은 시점을 모른다(null 이 된다).
--    예상: 달만 1,101 가운데 install_year 가 빈 줄이 얼마쯤 있다.
select
  count(*)                                                                as 달만인_줄,
  count(*) filter (where install_year ~ '^\d{4}$')                        as 연도_있음,
  count(*) filter (where install_year is null or install_year !~ '^\d{4}$') as 연도_없음
  from public.devices
 where btrim(install_date) ~ '^\d{1,2}$';

-- ③ 1~12 를 벗어난 「달만」 값이 있나 — 있으면 그 줄은 버린다(null).
select install_date as 값, count(*) as 줄수
  from public.devices
 where btrim(install_date) ~ '^\d{1,2}$'
   and (btrim(install_date)::int < 1 or btrim(install_date)::int > 12)
 group by 1 order by 2 desc;

-- ④ 「그 밖」 값을 눈으로 — 셋 꼴에 안 드는 것들이다.
select install_date as 값, install_year as 연도, count(*) as 줄수
  from public.devices
 where btrim(coalesce(install_date, '')) <> ''
   and btrim(install_date) !~ '^\d{1,2}$'
   and btrim(install_date) !~ '^\d{4}-\d{2}$'
   and btrim(install_date) !~ '^\d{4}-\d{2}-\d{2}'
 group by 1, 2 order by 3 desc limit 30;

-- ══════════════════════════════════════════════════════════════════════════
-- [1단계] 칸을 더한다 (재실행 안전)
-- ══════════════════════════════════════════════════════════════════════════

alter table public.devices
  add column if not exists install_at        timestamptz,
  add column if not exists install_day_known boolean;

comment on column public.devices.install_at is
  '납입 시점. **달까지만 알면 그 달 1일**이다(install_day_known=false). 2026-12-04 에 '
  'install_date(text, 세 꼴 섞임) + install_year 에서 옮겼다. 옛 두 칸은 그대로 둔다.';
comment on column public.devices.install_day_known is
  '날짜까지 아는가. false 면 화면에 「2024년 3월」, true 면 「2024-03-15」로 적는다.';

-- ══════════════════════════════════════════════════════════════════════════
-- [2단계] 옮긴다 (트랜잭션 — [0단계] 숫자를 보고 나서)
-- ══════════════════════════════════════════════════════════════════════════

begin;

/**
 * 규칙 — 센 것부터.
 *   ⓐ install_date 가 **날짜까지**면 그대로 · day_known = true
 *   ⓑ install_date 가 **YYYY-MM** 이면 그 달 1일 · false
 *   ⓒ install_date 가 **1~12** 이고 install_year 가 네 자리면 그 해 그 달 1일 · false
 *   ⓓ install_date 가 비고 install_year 만 있으면 **그 해 1월 1일** · false
 *   ⓔ 그 밖 — null (시점을 모른다)
 *
 * ⚠ ⓓ 를 둘 것인가. 「연도만 아는 장비」를 1월 1일로 적으면 **1월이 부풀어 보인다**.
 *   그래서 day_known 만으로는 모자라고, 「달도 모른다」를 가릴 길이 필요하다 —
 *   지금은 `install_at` 의 월이 1 이고 `install_date` 가 비어 있는 것으로 가린다.
 *   화면 표기 규칙에 그 경우를 「2014년」(연도만)으로 적는다(아래 [4단계]).
 */
update public.devices d
   set install_at = sub.at,
       install_day_known = sub.day_known
  from (
    select device_id,
           case
             when btrim(install_date) ~ '^\d{4}-\d{2}-\d{2}'
               then btrim(substring(install_date from 1 for 10))::timestamptz
             when btrim(install_date) ~ '^\d{4}-\d{2}$'
               then (btrim(install_date) || '-01')::timestamptz
             when btrim(install_date) ~ '^\d{1,2}$'
                  and btrim(install_date)::int between 1 and 12
                  and btrim(coalesce(install_year, '')) ~ '^\d{4}$'
               then (btrim(install_year) || '-'
                     || lpad(btrim(install_date), 2, '0') || '-01')::timestamptz
             when btrim(coalesce(install_date, '')) = ''
                  and btrim(coalesce(install_year, '')) ~ '^\d{4}$'
               then (btrim(install_year) || '-01-01')::timestamptz
             else null
           end as at,
           case
             when btrim(install_date) ~ '^\d{4}-\d{2}-\d{2}' then true
             else false
           end as day_known
      from public.devices
  ) sub
 where d.device_id = sub.device_id;

-- 후 — 몇 줄이 찼고 몇 줄이 null 인가. **[0단계] ①과 견준다.**
select
  count(*)                                              as 전체,
  count(*) filter (where install_at is not null)         as 시점_있음,
  count(*) filter (where install_at is null)             as 시점_없음,
  count(*) filter (where install_day_known)              as 날짜까지_아는_줄,
  count(*) filter (where install_at is not null and not install_day_known) as 달까지만,
  min(install_at)                                        as 가장_오래된,
  max(install_at)                                        as 가장_최근
  from public.devices;

-- **날짜로 정렬된다** — 이것이 옮긴 까닭이다(옛 칸은 `"9"` 가 `"2026"` 보다 컸다).
select device_id, device_name, install_at, install_day_known, install_date, install_year
  from public.devices
 where install_at is not null
 order by install_at desc limit 10;

-- 연도별 — 「설치 연도별」 카드가 쓸 값이다.
select date_part('year', install_at)::int as 연도, count(*) as 대수
  from public.devices
 where install_at is not null
 group by 1 order by 1;

-- 눈으로 보고 — 맞으면 commit, 아니면 rollback.
commit;
-- rollback;

-- ══════════════════════════════════════════════════════════════════════════
-- [3단계] 인덱스 (연도별 집계가 이것을 쓴다)
-- ══════════════════════════════════════════════════════════════════════════

create index if not exists devices_install_at_idx
  on public.devices (install_at desc nulls last)
  where deleted_at is null;

-- ══════════════════════════════════════════════════════════════════════════
-- [4단계] 코드 수정안 — 적용 **뒤에** 한 커밋으로
-- ══════════════════════════════════════════════════════════════════════════
--
-- ── 읽는 코드 전수 (2026-12-03 조사) ───────────────────────────────────────
--
--   install_date / install_year 를 **보는** 자리는 다섯뿐이다 —
--     ① lib/customerExcel.ts:144    installYearMonth(year, date)  ← **세 꼴을 이미 다룬다**
--     ② components/customer/utils.ts:23  getInstallDisplay(device)  ← 화면 글자
--     ③ lib/customerExportData.ts:94     연도만 뽑는다
--     ④ components/showroom/showroomData.ts:22  select 에 칸 이름만
--     ⑤ components/customer/types.ts:36~37      타입
--   **쓰는** 자리는 둘 —
--     ⑥ app/api/customer-change/route.ts:768  (장비 추가·수정 · 시운전)
--     ⑦ components/customer/modals/DeviceAddModal·DeviceEditModal  (input type=date)
--
--   ⚠ `service_history.visit_year` 는 **읽는 코드가 하나도 없다** — 글자만 들어 있고
--     아무도 보지 않는다. 그 칸은 이 SQL 에서 건드리지 않는다(분석에서만 쓸 값이다).
--
-- ── 바꿀 것 ───────────────────────────────────────────────────────────────
--   ① `installYearMonth` 를 `installAt` 한 곳으로 바꾼다 — **그 함수가 이미 세 꼴을
--      가리고 있으므로**, 옮긴 뒤에는 `install_at`·`install_day_known` 두 칸만 보면 된다.
--      그 함수 하나가 바뀌면 ①③④ 가 함께 따라온다(엑셀·내보내기가 그것을 쓴다).
--   ② `getInstallDisplay` 의 표기 규칙 —
--
--        install_at 없음                        → '-'
--        install_day_known = true               → '2024-03-15'
--        false, install_date 가 있었다(달 안다) → '2024년 3월'
--        false, install_date 가 비었다(연도만)  → '2024년'
--
--   ③ 쓰는 자리 둘(⑥⑦)은 `input type="date"` 라 **늘 날짜까지**다 —
--      `install_at = <그 날짜>` · `install_day_known = true` 로 적는다.
--      옛 두 칸도 **함께** 적어 둔다(한쪽만 고치면 둘이 어긋난다). 옛 칸을 지우는
--      날에 그 줄을 걷는다.
--
-- ── 하네스 ────────────────────────────────────────────────────────────────
--   세 꼴 → 한 쌍 변환을 **순수 함수로** 돌린다(1~12 · YYYY-MM · YYYY-MM-DD · 빈 값),
--   그리고 표기 규칙 네 경우. 지금 하네스가 `installYearMonth` 를 보고 있으므로
--   그 파일을 함께 고친다.
