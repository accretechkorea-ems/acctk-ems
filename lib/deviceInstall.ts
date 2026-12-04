// 장비 **납입 시점** 한 곳 — 읽기·쓰기·정렬을 같은 규칙으로 (2026-12-04).
//
// ── 왜 이 파일이 생겼나 ─────────────────────────────────────────────────────
//   `devices.install_date` 는 **text** 이고 꼴이 셋 섞여 있었다(2026-12-03 실측 1,473줄) —
//
//     1~12 (**달만**)      1,101줄   엑셀 시절. 연도는 `install_year` 에 따로 있다
//     YYYY-MM-DD             214줄   화면에서 적은 것
//     YYYY-MM                 59줄
//     빈 값·공백              99줄
//
//   그래서 **글자 순으로 정렬**됐다(`"9"` 가 `"2026"` 보다 크다). 2026-12-04 에 Kevin 이
//   `db/devices_install_at_20261204.sql` 을 돌려 한 쌍으로 옮겼다 —
//
//     install_at         timestamptz   납입 시점. **달까지만 알면 그 달 1일**
//     install_day_known  boolean       날짜까지 아는가
//
//   옛 두 칸은 **그대로 둔다**(지우는 날은 따로 판단한다). 그래서 지금은 네 칸이 있고,
//   네 칸을 네 군데에서 따로 읽으면 화면·엑셀·정렬이 서로 다른 말을 한다 —
//   **이 파일이 그 한 곳**이다. 화면 글자는 `getInstallDisplay`, 엑셀의 연·월은
//   `installYearMonthOf`, 줄 순서는 `installSortKey`, 저장은 `toInstallWrite` 뿐이다.
//
// ── 규칙 (Kevin 결정 2026-12-04) ────────────────────────────────────────────
//   **옛날 자료는 연월만, 새로 들어오는 건 날짜까지.**
//
//     install_at 있음 · day_known = true           → '2024-03-15'
//     install_at 있음 · false/null · 달을 안다      → '2024-03'
//     install_at 있음 · false/null · 달도 모른다    → '2024'      ← 아래 ⚠
//     install_at 없음                              → **옛 두 칸으로 지금과 똑같이**
//
//   ⚠ **「달도 모른다」를 가리는 법.** SQL 은 연도만 아는 줄을 **그 해 1월 1일**로 적었다
//     (규칙 ⓓ). 그 줄을 '2024-01' 로 적으면 **1월이라고 지어내는 것**이다 — 1월이 부풀어
//     보인다. 그 줄은 `install_date` 가 **비어** 있다(연도가 `install_year` 에만 있었다)
//     는 점으로 가린다. 2026-12-04 실측 **3줄**.
//
//   ⚠ **`install_day_known` 이 null 이면 false 로 읽는다.** SQL 의 규칙은 「그 밖이면
//     false」였는데 적용 뒤 재어 보니 **null 인 줄이 46** 있다(43줄은 네 칸이 다 비어
//     뜻이 같고, 3줄이 위의 연도만인 줄이다). null 을 「날짜까지 안다」로 읽으면
//     **1월 1일을 납입일이라고 적는다** — 그래서 모를 때는 덜 말하는 쪽으로 읽는다.
//
// ── 옛 칸으로 **되돌아가는 길을 남겨 둔다** ─────────────────────────────────
//   `install_at` 이 `undefined` 로 오는 길이 둘 있다 — ① 조회가 그 칸을 안 불렀다
//   ② 그 칸이 아직 없다(42703 폴백이 빼고 다시 부른다). 그때는 **옛 두 칸으로
//   지금까지와 똑같이** 적는다. 화면이 빈칸이 되는 일은 없어야 한다.
//
// 순수 — 열쇠도 서버도 쓰지 않는다. 시험은 scripts/device-install-check.js.

/** 네 칸 가운데 읽는 것만. 조회가 새 칸을 안 불렀으면 `undefined` 로 온다. */
export type InstallRow = {
  install_at?: string | null
  install_day_known?: boolean | null
  install_date?: string | null
  install_year?: string | number | null
}

/** 저장할 네 칸 한 벌. 옛 두 칸도 **함께** 적는다 — 한쪽만 고치면 둘이 어긋난다. */
export type InstallWrite = {
  install_at: string | null
  install_day_known: boolean | null
  install_date: string | null
  install_year: string | null
}

/**
 * `install_at` 의 앞 열 글자('YYYY-MM-DD')를 토막으로. 못 읽으면 null.
 *
 * **Date 로 돌리지 않는다** — `new Date('2016-03-01T00:00:00+00:00')` 을 그 자리의
 * 표준시로 적으면 하루가 밀려 보인다(KST 는 같은 날이지만, 그 가정에 기대지 않는다).
 * timestamptz 는 PostgREST 가 늘 `YYYY-MM-DDTHH:MM:SS+00:00` 으로 준다.
 */
function partsOf(at: string | null | undefined): { y: string; m: string; d: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(at ?? '').trim())
  return m ? { y: m[1], m: m[2], d: m[3] } : null
}

/** 달을 아는가 — 날짜까지 알거나, 옛 `install_date` 에 값이 있었으면 안다. */
function monthKnown(row: InstallRow): boolean {
  return row.install_day_known === true || String(row.install_date ?? '').trim() !== ''
}

/**
 * 납입년·납입월 — **옛 두 칸만 보던 셈**(2026-10-23 부터 쓰던 것 그대로다).
 *
 * devices 의 두 칸은 옛 자료가 섞여 있다(2026-10-23 집계, 살아있는 1,447행):
 *   · install_year + install_date='3' 처럼 **월만** 들어간 꼴 … 1,116행
 *   · install_date='2014-02-01' / '2016-05' 처럼 날짜인 꼴 … 248행
 * 그래서 연도는 install_year 를 먼저 보고, 없으면 날짜의 앞 네 자리를 쓴다.
 * 월은 날짜에서 뽑고, 날짜가 월 하나뿐이면 그 숫자를 그대로 쓴다.
 * 1~12 를 벗어난 월은 버린다 — 엑셀에 둘 수 없는 값을 억지로 싣지 않는다.
 *
 * ※ 2026-12-04 에 `lib/customerExcel.ts` 에서 **옮겨 왔다**(글자 한 자 그대로).
 *   그 파일은 이름을 그대로 다시 내보낸다 — 부르는 자리를 건드리지 않는다.
 *   새로 쓰는 자리는 아래 `installYearMonthOf` 를 쓴다(새 칸을 먼저 본다).
 */
export function installYearMonth(
  year: string | number | null | undefined,
  date: string | null | undefined,
): { year: number | ''; month: number | '' } {
  const y = String(year ?? '').trim()
  const d = String(date ?? '').trim()
  const full = /^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/.exec(d)
  const monthOnly = /^(\d{1,2})$/.exec(d)

  const outYear = /^\d{4}$/.test(y) ? Number(y) : full ? Number(full[1]) : ''
  const rawMonth = full ? Number(full[2]) : monthOnly ? Number(monthOnly[1]) : NaN
  const outMonth = Number.isFinite(rawMonth) && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : ''
  return { year: outYear, month: outMonth }
}

/**
 * 납입년·납입월 — **새 칸을 먼저 본다.** 엑셀의 연·월 칸과 줄 순서가 이것을 쓴다.
 * 연도만 아는 줄은 **월을 비운다**(1월이라고 지어내지 않는다 — 머리말의 ⚠).
 */
export function installYearMonthOf(row: InstallRow): { year: number | ''; month: number | '' } {
  const p = partsOf(row.install_at)
  if (!p) return installYearMonth(row.install_year, row.install_date)
  return { year: Number(p.y), month: monthKnown(row) ? Number(p.m) : '' }
}

/**
 * 화면에 적는 글자. 머리말의 표 그대로다.
 * 아무것도 모르면 `'-'` — 지금 화면이 그렇게 적고 있다.
 */
export function getInstallDisplay(row: InstallRow): string {
  const p = partsOf(row.install_at)
  if (p) {
    if (row.install_day_known === true) return `${p.y}-${p.m}-${p.d}`
    return monthKnown(row) ? `${p.y}-${p.m}` : p.y
  }

  // ── 폴백 — 옛 두 칸. **지금까지와 글자 하나 같게** 적는다. ──
  const rawYear = row.install_year?.toString().trim() || ''
  const rawDate = row.install_date?.toString().trim() || ''
  if (!rawDate && !rawYear) return '-'
  if (rawYear && rawDate) {
    if (rawDate.startsWith(rawYear)) return rawDate
    return `${rawYear} - ${rawDate}`
  }
  if (rawDate) return rawDate
  return rawYear
}

/**
 * 줄 순서 — **이른 것부터, 모르는 것은 뒤로**. 숫자가 클수록 뒤다.
 * 날짜까지 알면 날짜가, 달까지면 그 달이, 연도만이면 그 해가 자리를 정한다.
 */
export function installSortKey(row: InstallRow): number {
  const p = partsOf(row.install_at)
  if (p) {
    const month = monthKnown(row) ? Number(p.m) : 0
    const day = row.install_day_known === true ? Number(p.d) : 0
    return Number(p.y) * 10000 + month * 100 + day
  }
  const { year, month } = installYearMonth(row.install_year, row.install_date)
  if (year === '') return Number.MAX_SAFE_INTEGER
  return year * 10000 + (month === '' ? 0 : month) * 100
}

/**
 * 폼(`input type="date"`)의 초기값 — **날짜까지 아는 것만** 넣는다.
 * 달까지만 아는 줄은 날짜 칸에 넣을 값이 없다(`'2016-03'` 은 날짜 칸이 받지 못한다) —
 * 빈 칸으로 두고 **옆에 `getInstallDisplay` 로 지금 값을 적어 준다**. 그러면
 * 「건드리지 않았는데 지워졌다」가 생기지 않는다(쓰는 쪽은 아래 ⚠).
 */
export function installFormValue(row: InstallRow): string {
  const p = partsOf(row.install_at)
  if (p) return row.install_day_known === true ? `${p.y}-${p.m}-${p.d}` : ''
  const d = String(row.install_date ?? '').trim()
  return /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : ''
}

/**
 * 폼이 고른 날짜 → **네 칸 한 벌**. 날짜 선택이므로 늘 날짜까지다.
 *
 * ⚠ 옛 두 칸의 꼴은 **지금 코드가 쓰는 그대로**다 — `install_date` 는 'YYYY-MM-DD',
 *   `install_year` 는 네 자리 글자. 꼴을 바꾸면 폴백 글자가 달라진다.
 * ⚠ `install_at` 은 **UTC 자정**으로 적는다 — 이관 SQL 이 넣은 값과 같은 꼴이어야
 *   옛 줄과 새 줄이 한 자리에서 정렬된다(`'2026-11-26'::timestamptz` → `00:00+00`).
 * ⚠ 빈 값이 오면 네 칸을 **다 비운다**. 「건드리지 않은 것」과 「지운 것」은 부르는 쪽이
 *   가른다 — 수정 폼은 값이 그대로면 이 넷을 **아예 보내지 않는다**
 *   (hooks/customer/useDeviceCrud.ts).
 */
export function toInstallWrite(input: string | null | undefined): InstallWrite {
  const s = String(input ?? '').trim()
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return { install_at: null, install_day_known: null, install_date: null, install_year: null }
  return {
    install_at: `${s}T00:00:00+00:00`,
    install_day_known: true,
    install_date: s,
    install_year: m[1],
  }
}
