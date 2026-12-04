/**
 * 실적 현황 그래프의 **창(window)** — 막대 = 고른 단위, 현재가 늘 오른쪽 끝 (2026-12-02).
 *
 * ── 무엇이 바뀌었나 ───────────────────────────────────────────────────────
 *   전에는 **회계연도 한 해**를 그렸다(4월→3월 열두 칸). 그래서 11월에 열면 오른쪽에
 *   아직 오지 않은 넉 달이 빈 채로 서 있었고, 「지난 1년이 어땠나」를 보려면 FY 드롭다운을
 *   한 해 뒤로 돌려 **두 화면을 머릿속에서 이어 붙여야** 했다.
 *
 *   이제 창은 **고른 칸을 가운데 두고 좌우로 펼친다**(2026-12-02 v2) — 왼쪽은 지난 것,
 *   오른쪽은 아직 오지 않은 것이다.
 *     월별 13(과거 6 · 고른 칸 · 미래 6) · 분기 7(3·1·3) · 반기 5(2·1·2)
 *     연간 = **그 회계연도의 열두 달**(4월~3월) 고정 — ‹ › 는 해를 옮긴다
 *   그래서 회계연도 경계를 넘어가고, FY 드롭다운이 필요 없다(걷었다).
 *
 *   ── 왜 미래를 그리나 (v2) ───────────────────────────────────────────
 *   오른쪽 끝을 현재로 묶어 두었더니 **앞을 볼 수가 없었다.** 실적 현황은 지난 것을
 *   되짚는 화면이기도 하지만, 「이번 분기 남은 두 달에 무엇이 들어오나」를 묻는
 *   화면이기도 하다. 미래 칸은 실적이 없으니 **포캐스트를 쌓아** 그 자리를 채운다
 *   (lib/salesForecast.ts). 지난 칸은 실적만이다 — 지나간 달에 예상을 얹지 않는다.
 *
 * ── 고르는 일 ────────────────────────────────────────────────────────────
 *   막대를 누르면 **그 기간이 선택**된다(진한 막대 + 밑줄). ‹ › 는 선택을 한 칸 옮긴다.
 *   선택은 화면 전체가 쓴다 — 위 여섯 칸·아래 다섯 칸이 그 기간으로 갱신된다.
 *   그 연결은 `mode`·`month` 두 칸이 맡는다(lib/salesStats.ts 의 matchPeriod 가 쓰는 값) —
 *   **집계 규칙은 하나도 바꾸지 않았다.** 창은 「무엇을 고르나」만 정한다.
 *
 * 순수 모듈이다 — 조회도 화면도 모른다(하네스가 그대로 돌린다).
 *
 * ── ⚠ **수주·매출을 어느 칸으로 세나** (2026-12-04 — Kevin 결정) ──────────
 *
 *     수주 = `quotes.purchase_order_at`          발주를 받은 때
 *     매출 = `quotes.tax_invoice_completed_at`   **세금계산서 발행일**
 *
 *   ⚠ `order_completed_at` 은 **매출 기준이 아니다.** 2026-12-03 에 이 자리에
 *     그렇게 적어 두었는데(「주문이 끝난 때」), 코드는 그때도
 *     `tax_invoice_completed_at` 으로 세고 있었다(lib/salesStats.ts 의
 *     `inRevenuePeriod`). **글자가 코드를 따라오지 못한 것**이고, 2026-12-04 에
 *     Kevin 이 코드 쪽이 맞다고 정했다 — 돈이 잡히는 때는 계산서를 끊은 때다.
 *     그래서 **코드는 한 줄도 바꾸지 않았다**(docs/decisions.md 2026-12-04).
 *     `order_completed_at` 은 주문 처리 화면(/purchase)이 제 일로 쓴다 — 지우지 않는다.
 *
 *   `order_date` · `revenue_date` 는 **쓰지 않는다.** 둘 다 **0%** 다 —
 *   2026-12-03 실측 0/238 (docs/analytics-data-20261203.md). 칸은 있지만 아무도
 *   채우지 않는다. 그것으로 집계하면 모든 숫자가 0이 된다.
 *
 *   이 창을 쓰는 화면과 **앞으로 만드는 분석 페이지**가 같은 칸을 봐야 한다 —
 *   갈리면 「실적 현황 12억 vs 분석 11억」이 생긴다. 규칙은 여기와
 *   db/analytics_prep_20261203.sql 의 [날짜 규칙] 절에 같은 말로 적혀 있다.
 */

import { fiscalYearOf, type PeriodMode } from './salesStats'

/** 창의 단위. 화면 세그먼트의 차례와 같다(연간 → 월별). */
export type WindowUnit = 'year' | 'half' | 'quarter' | 'month'

export const WINDOW_UNITS: readonly WindowUnit[] = ['year', 'half', 'quarter', 'month']

/** 세그먼트에 적는 글자. */
export const UNIT_LABEL: Readonly<Record<WindowUnit, string>> = {
  year: '연간', half: '반기', quarter: '분기', month: '월별',
}

/**
 * 창에 세우는 칸 수 — **월별 13 · 분기 7 · 반기 5 · 연간 12** (2026-12-02 v2).
 *
 * 셋은 **홀수**다. 고른 칸을 정중앙에 두고 좌우를 같은 수로 펼치려면 홀수여야 한다
 * (13 = 6+1+6 · 7 = 3+1+3 · 5 = 2+1+2). 눈이 가운데를 「지금」으로 읽고, 왼쪽은
 * 지난 것 오른쪽은 올 것이라는 뜻이 자리로 드러난다.
 *
 * 월별 13 — 양쪽 여섯 달이면 지난 반년과 올 반년이 한 눈에 든다.
 * 분기 7 — 1년 9개월. 반기 5 — 2년 반.
 * 연간 12 — 칸이 **해**가 아니라 **그 회계연도의 달**이다(아래 fyMonthSpans).
 *   한 해를 고르면 그 해 열두 달을 보는 것이 「연간」이고, 해를 옮기는 일은 ‹ › 가 한다.
 */
export const WINDOW_LEN: Readonly<Record<WindowUnit, number>> = {
  month: 13, quarter: 7, half: 5, year: 12,
}

/** 고른 칸 **왼쪽**에 놓는 칸 수(연간은 창이 고정이라 쓰지 않는다). */
export const WINDOW_BACK: Readonly<Record<WindowUnit, number>> = {
  month: 6, quarter: 3, half: 2, year: 0,
}

/** 회계연도는 **4월 시작**이다 — 1~3월은 전년도 FY 에 든다. */
export const FY_START_MONTH = 4

/** 한 칸이 가리키는 기간. */
export type PeriodSpan = {
  unit: WindowUnit
  /** 목록 열쇠 — 단위가 달라도 겹치지 않는다. */
  key: string
  /** 막대 아래 첫 줄 — 「11월」·「2분기」·「상반기」·「FY2026」. */
  label: string
  /** 둘째 줄 — **연도가 바뀌는 칸에만** 적는다(그 밖에는 비운다). */
  sub?: string
  /** 그 기간이 속한 회계연도. 아래 누적 카드가 이 값을 쓴다. */
  fy: number
  /** 그 기간의 달들(달력 해·달). 목표 합산이 이것을 센다. */
  months: readonly { y: number; m: number }[]
  /** 집계로 잇는 값 — lib/salesStats.ts 의 matchPeriod 가 그대로 받는다. */
  mode: PeriodMode
  /** mode 가 'month' 일 때의 달. 그 밖에는 그 기간의 **첫 달**이다. */
  month: number
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' → { y, m }. */
function ym(dateStr: string): { y: number; m: number } {
  const [y, m] = String(dateStr).slice(0, 10).split('-').map(Number)
  return { y, m }
}

/** 그 달의 마지막 날. */
const lastDay = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** 달 하나를 n 만큼 옮긴다. */
function addMonths(y: number, m: number, delta: number): { y: number; m: number } {
  const total = y * 12 + (m - 1) + delta
  return { y: Math.floor(total / 12), m: (total % 12) + 1 }
}

/** 그 달이 속한 회계연도. */
const fyOfMonth = (y: number, m: number): number => (m >= FY_START_MONTH ? y : y - 1)

/** 그 달이 회계연도의 몇 번째 달인가(0‥11). 4월이 0이다. */
const fyIndexOf = (m: number): number => (m - FY_START_MONTH + 12) % 12

// ── 칸 하나 만들기 ────────────────────────────────────────────────────────

/** 달 한 칸. */
function monthSpan(y: number, m: number): PeriodSpan {
  return {
    unit: 'month',
    key: `m:${y}-${pad(m)}`,
    label: `${m}월`,
    fy: fyOfMonth(y, m),
    months: [{ y, m }],
    mode: 'month',
    month: m,
  }
}

/** 분기 한 칸 — 회계 분기다(1분기 = 4~6월). */
function quarterSpan(fy: number, q: number): PeriodSpan {
  const first = FY_START_MONTH + (q - 1) * 3
  const months = [0, 1, 2].map(k => {
    const mm = ((first - 1 + k) % 12) + 1
    return { y: mm >= FY_START_MONTH ? fy : fy + 1, m: mm }
  })
  return {
    unit: 'quarter',
    key: `q:${fy}-${q}`,
    label: `${q}분기`,
    fy,
    months,
    mode: (`q${q}`) as PeriodMode,
    month: months[0].m,
  }
}

/** 반기 한 칸 — **상반기 4~9월 · 하반기 10~3월**. */
function halfSpan(fy: number, h: 1 | 2): PeriodSpan {
  const months = Array.from({ length: 6 }, (_, k) => {
    const mm = ((FY_START_MONTH - 1 + (h - 1) * 6 + k) % 12) + 1
    return { y: mm >= FY_START_MONTH ? fy : fy + 1, m: mm }
  })
  return {
    unit: 'half',
    key: `h:${fy}-${h}`,
    label: h === 1 ? '상반기' : '하반기',
    fy,
    months,
    mode: (h === 1 ? 'h1' : 'h2') as PeriodMode,
    month: months[0].m,
  }
}

/** 한 해 — 회계연도다(4월~다음해 3월). */
function yearSpan(fy: number): PeriodSpan {
  const months = Array.from({ length: 12 }, (_, k) => {
    const mm = ((FY_START_MONTH - 1 + k) % 12) + 1
    return { y: mm >= FY_START_MONTH ? fy : fy + 1, m: mm }
  })
  return {
    unit: 'year',
    key: `y:${fy}`,
    label: `FY${fy}`,
    fy,
    months,
    mode: 'year',
    month: FY_START_MONTH,
  }
}

// ── 지금 · 옮기기 · 창 ────────────────────────────────────────────────────

/** 오늘이 든 칸. */
export function currentSpan(unit: WindowUnit, today: string): PeriodSpan {
  const { y, m } = ym(today)
  const fy = fyOfMonth(y, m)
  if (unit === 'month') return monthSpan(y, m)
  if (unit === 'quarter') return quarterSpan(fy, Math.floor(fyIndexOf(m) / 3) + 1)
  if (unit === 'half') return halfSpan(fy, fyIndexOf(m) < 6 ? 1 : 2)
  return yearSpan(fy)
}

/** 그 칸에서 delta 칸 옮긴 칸(음수면 과거). */
export function shiftSpan(span: PeriodSpan, delta: number): PeriodSpan {
  if (span.unit === 'month') {
    const { y, m } = addMonths(span.months[0].y, span.months[0].m, delta)
    return monthSpan(y, m)
  }
  if (span.unit === 'quarter') {
    const q = Number(span.key.split('-')[1])
    const n = span.fy * 4 + (q - 1) + delta
    return quarterSpan(Math.floor(n / 4), (((n % 4) + 4) % 4) + 1)
  }
  if (span.unit === 'half') {
    const h = Number(span.key.split('-')[1])
    const n = span.fy * 2 + (h - 1) + delta
    return halfSpan(Math.floor(n / 2), ((((n % 2) + 2) % 2) + 1) as 1 | 2)
  }
  return yearSpan(span.fy + delta)
}

/** 그 회계연도의 **열두 달** — 연간 창의 칸들이다(4월 → 다음해 3월). */
export function fyMonthSpans(fy: number): PeriodSpan[] {
  return Array.from({ length: 12 }, (_, i) => {
    const m = FY_START_MONTH + i
    const mm = m <= 12 ? m : m - 12
    return monthSpan(mm >= FY_START_MONTH ? fy : fy + 1, mm)
  })
}

/**
 * 창 — **고른 칸이 정중앙**이고 좌우로 같은 수만큼 펼친다 (2026-12-02 v2).
 *
 * 연간은 다르다 — 칸이 해가 아니라 **그 회계연도의 열두 달**이고, 창은 그 해에
 * 고정이다(‹ › 가 해를 옮기면 창이 통째로 그 해로 간다).
 *
 * 창이 **고른 칸만 보고** 만들어지는 것이 v1 과 다른 점이다(v1 은 오늘을 봤다).
 * 그래서 미래 칸을 고르면 창이 그 칸을 가운데 두고 따라 움직인다 — 「지금」이
 * 창의 끝이라는 울타리가 없다.
 */
export function spanWindow(span: PeriodSpan): PeriodSpan[] {
  if (span.unit === 'year') return withYearMarks(fyMonthSpans(span.fy))
  const len = WINDOW_LEN[span.unit]
  const back = WINDOW_BACK[span.unit]
  return withYearMarks(Array.from({ length: len }, (_, i) => shiftSpan(span, i - back)))
}

/** 오늘이 든 칸을 가운데 둔 창 — 화면이 처음 열릴 때의 모습이다. */
export function periodWindow(unit: WindowUnit, today: string): PeriodSpan[] {
  return spanWindow(currentSpan(unit, today))
}

/**
 * **연도가 바뀌는 칸에만** 둘째 줄에 연도를 적는다 (시안 규칙).
 *
 * 열두 칸에 연도를 다 적으면 줄이 빽빽해 읽히지 않고, 하나도 없으면 「12월」이 어느 해인지
 * 알 수 없다. 첫 칸과 **해가 바뀐 칸**에만 적는다.
 */
export function withYearMarks(spans: readonly PeriodSpan[]): PeriodSpan[] {
  let prev: number | null = null
  return spans.map(s => {
    // 연간은 라벨에 이미 FY 가 있다 — 둘째 줄을 두지 않는다.
    if (s.unit === 'year') return { ...s }
    const mark = s.unit === 'month' ? s.months[0].y : s.fy
    const sub = prev === null || mark !== prev
      ? (s.unit === 'month' ? String(mark) : `FY${mark}`)
      : undefined
    prev = mark
    return sub ? { ...s, sub } : { ...s }
  })
}

// ── 글자 ──────────────────────────────────────────────────────────────────

/** 그 기간의 첫날·마지막날 — 'YYYY-MM-DD'. */
export function spanRange(span: PeriodSpan): { from: string; to: string } {
  const first = span.months[0]
  const last = span.months[span.months.length - 1]
  return {
    from: `${first.y}-${pad(first.m)}-01`,
    to: `${last.y}-${pad(last.m)}-${pad(lastDay(last.y, last.m))}`,
  }
}

/**
 * 제목 뒤의 **기간 범위** — 「(26.11.1–11.30)」.
 *
 *   월   (26.11.1–11.30)   같은 해·같은 달이라 뒤쪽은 날짜만
 *   분기 (26.7–26.9)       달 단위로 적는다(날짜까지 적으면 길다)
 *   반기 (26.4–26.9)
 *   연간 (26.4–27.3)       해가 바뀌므로 뒤쪽에도 해를 적는다
 */
export function spanRangeLabel(span: PeriodSpan): string {
  const first = span.months[0]
  const last = span.months[span.months.length - 1]
  const yy = (y: number) => String(y % 100)
  if (span.unit === 'month') {
    return `(${yy(first.y)}.${first.m}.1–${last.m}.${lastDay(last.y, last.m)})`
  }
  return `(${yy(first.y)}.${first.m}–${yy(last.y)}.${last.m})`
}

/**
 * 제목에 적는 기간 이름 — 「2026년 11월」·「FY2026 2분기」·「FY2026 상반기」·「FY2026」.
 * 달은 **달력 해**로 적는다(사람이 달력으로 말한다). 그 밖은 회계연도로 적는다.
 */
export function spanTitle(span: PeriodSpan): string {
  if (span.unit === 'month') return `${span.months[0].y}년 ${span.months[0].m}월`
  if (span.unit === 'year') return `FY${span.fy}`
  return `FY${span.fy} ${span.label}`
}

/** ‹ › 단추의 귀띔 — 「한 달 전」·「다음 분기」. */
export function stepLabel(unit: WindowUnit, back: boolean): string {
  const one = unit === 'month' ? '달' : unit === 'quarter' ? '분기' : unit === 'half' ? '반기' : '해'
  return back ? `지난 ${one}` : `다음 ${one}`
}

// ── 목표 ──────────────────────────────────────────────────────────────────

/**
 * 그 기간의 **목표** — 월 목표를 더한다(분기 3 · 반기 6 · 연간 12).
 *
 * ⚠ 연간 목표를 ÷4 하지 않는다(2026-12-02 지시). 둘은 반올림만큼 다르다 —
 *   월 목표(연간÷12의 반올림)를 셋 더한 값과 연간÷4 의 반올림은 1~2원 어긋날 수 있다.
 *   **화면에 보이는 월 목표의 합**과 분기 목표가 같아야 사람이 셈을 맞춰 볼 수 있다.
 *
 * monthlyTarget 은 「그 달이 속한 회계연도의 연간 목표 ÷ 12」다 — 창이 회계연도를 넘어가도
 * 각 달이 **제 해의 목표**로 재어진다.
 */
export function spanTarget(
  span: PeriodSpan,
  monthlyTarget: (fy: number) => number,
): number {
  return span.months.reduce((sum, { y, m }) => sum + monthlyTarget(fyOfMonth(y, m)), 0)
}

/** 그 날짜가 이 기간에 드는가 — 창이 회계연도를 넘어가도 달로 센다. */
export function inSpan(span: PeriodSpan, dateStr: string): boolean {
  if (!dateStr) return false
  const { y, m } = ym(dateStr)
  return span.months.some(x => x.y === y && x.m === m)
}

/** 그 기간이 **이미 끝났나** — 제목 뒤의 「· 기간 종료」가 이것을 본다. */
export function isSpanClosed(span: PeriodSpan, today: string): boolean {
  return spanRange(span).to < String(today).slice(0, 10)
}

/** 오늘이 그 칸인가 — 막대가 「진행 중」인지 가린다. */
export function isSpanNow(span: PeriodSpan, today: string): boolean {
  return currentSpan(span.unit, today).key === span.key
}

/**
 * 그 칸이 **아직 오지 않았나** — 첫 달이 이번 달보다 뒤다 (2026-12-02 v2).
 *
 * 미래 칸에는 실적이 없다(0이 아니라 **없다**). 그래서 막대 자리를 포캐스트가 채우고,
 * 요약 여섯 칸은 「예상」으로 바뀐다. 이번 달을 품은 칸은 미래가 아니다 —
 * 그 칸은 실적과 포캐스트가 **함께** 선다(현재 칸 쌓기).
 */
export function isSpanFuture(span: PeriodSpan, today: string): boolean {
  return monthKeysOf(span)[0] > String(today).slice(0, 7)
}

/** 그 칸의 달들 — 'YYYY-MM'. 포캐스트 월별 합을 꺼내는 열쇠다(lib/salesForecast.ts). */
export function monthKeysOf(span: PeriodSpan): string[] {
  return span.months.map(x => `${x.y}-${pad(x.m)}`)
}

/** 그 기간이 속한 회계연도 — 아래 누적 카드가 쓴다(lib/salesStats.ts 의 fiscalYearOf 와 같은 규칙). */
export function spanFy(span: PeriodSpan): number {
  return span.fy
}

/** 오늘의 회계연도 — 화면이 처음 열릴 때의 기준. */
export const todayFy = (today: string): number => fiscalYearOf(today)
