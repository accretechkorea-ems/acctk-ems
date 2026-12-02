/**
 * 실적 현황 그래프의 **창(window)** — 막대 = 고른 단위, 현재가 늘 오른쪽 끝 (2026-12-02).
 *
 * ── 무엇이 바뀌었나 ───────────────────────────────────────────────────────
 *   전에는 **회계연도 한 해**를 그렸다(4월→3월 열두 칸). 그래서 11월에 열면 오른쪽에
 *   아직 오지 않은 넉 달이 빈 채로 서 있었고, 「지난 1년이 어땠나」를 보려면 FY 드롭다운을
 *   한 해 뒤로 돌려 **두 화면을 머릿속에서 이어 붙여야** 했다.
 *
 *   이제 창은 **현재 기간에서 왼쪽으로** 뻗는다 — 오른쪽 끝이 늘 지금이다.
 *     월별 12 · 분기 6 · 반기 6 · 연간 6
 *   그래서 회계연도 경계를 넘어가고, FY 드롭다운이 필요 없다(걷었다).
 *
 * ── 고르는 일 ────────────────────────────────────────────────────────────
 *   막대를 누르면 **그 기간이 선택**된다(진한 막대 + 밑줄). ‹ › 는 선택을 한 칸 옮긴다.
 *   선택은 화면 전체가 쓴다 — 위 여섯 칸·아래 다섯 칸이 그 기간으로 갱신된다.
 *   그 연결은 `mode`·`month` 두 칸이 맡는다(lib/salesStats.ts 의 matchPeriod 가 쓰는 값) —
 *   **집계 규칙은 하나도 바꾸지 않았다.** 창은 「무엇을 고르나」만 정한다.
 *
 * 순수 모듈이다 — 조회도 화면도 모른다(하네스가 그대로 돌린다).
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
 * 창에 세우는 칸 수 — **월별 12 · 분기 6 · 반기 6 · 연간 6**.
 *
 * 월별만 12인 까닭: 열두 달이 한 해라, 계절이 한 바퀴 도는 것을 한 눈에 봐야 한다.
 * 나머지는 여섯이면 3년(반기)·1년 반(분기)·6년(연간)이라 비교에 넉넉하다.
 */
export const WINDOW_LEN: Readonly<Record<WindowUnit, number>> = {
  month: 12, quarter: 6, half: 6, year: 6,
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

/**
 * 창 — **오른쪽 끝이 늘 지금**이고 왼쪽으로 과거다.
 * 길이는 WINDOW_LEN 이 정한다(월별 12 · 나머지 6).
 */
export function periodWindow(unit: WindowUnit, today: string): PeriodSpan[] {
  const now = currentSpan(unit, today)
  const len = WINDOW_LEN[unit]
  const out = Array.from({ length: len }, (_, i) => shiftSpan(now, i - (len - 1)))
  return withYearMarks(out)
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

/** 그 기간이 속한 회계연도 — 아래 누적 카드가 쓴다(lib/salesStats.ts 의 fiscalYearOf 와 같은 규칙). */
export function spanFy(span: PeriodSpan): number {
  return span.fy
}

/** 오늘의 회계연도 — 화면이 처음 열릴 때의 기준. */
export const todayFy = (today: string): number => fiscalYearOf(today)
