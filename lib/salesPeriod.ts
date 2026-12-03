/**
 * **고른 기간을 글자와 칸으로** — 제목 · 분기 글자 · 가로축 달 · 진하게 칠할 칸.
 * (2026-12-04, 3절 3-5 에서 `app/sales/page.tsx` 에서 옮겨 왔다)
 *
 * ── 왜 옮겼나 ──────────────────────────────────────────────────────────────
 *   이 함수들은 화면 파일에서 **`export` 돼 있었는데 앱의 어디서도 들여오지 않았다** —
 *   오직 하네스가 불러 보기 위한 export 였다(`scripts/sales-page-check.js` ·
 *   `scripts/sales-team-scope-check.js`). 그 말은 「화면 파일에 있을 까닭이 없다」는 뜻이다.
 *   Next 의 page 파일은 **화면을 내보내는 자리**이고, 거기서 다른 것을 내보내면
 *   하네스가 2,185줄짜리 화면 파일을 통째로 불러들여야 한다.
 *
 *   ⚠ 그리고 옮기면서 **겹쳐 있던 타입 하나가 없어졌다** — 화면 파일이 `PeriodMode` 를
 *     제 손으로 다시 적어 두고 있었다(`lib/salesStats.ts` 의 것과 **글자까지 같은 union**,
 *     적은 순서만 달랐다). 여기서는 lib 의 것을 들여온다. 둘이 따로 있으면,
 *     기간을 하나 더 만드는 날 **한쪽만 고쳐도 타입 검사가 통과한다**.
 *
 * ── 셈은 하지 않는다 ──────────────────────────────────────────────────────
 *   실적을 세는 일은 `lib/salesStats.ts`, 창(기간 범위)을 다루는 일은
 *   `lib/salesWindow.ts` 다. 여기는 **고른 기간을 사람이 읽는 말과 그릴 칸으로** 바꾸는
 *   자리만이다.
 */

import { daysBetween } from './date'
import { calendarYearOf } from './forecast'
import type { ChartUnit, PeriodMode } from './salesStats'
import { isSpanNow, spanRange, type PeriodSpan } from './salesWindow'

/** 분기 넷 중 하나인가. `mode.slice(1)` 로 번호를 떼기 전에 묻는다. */
export const isQuarterMode = (m: string): boolean =>
  m === 'q1' || m === 'q2' || m === 'q3' || m === 'q4'

/**
 * 제목 뒤의 「잔여 N일」 — **고른 칸이 진행 중일 때만** 적는다.
 *
 * 글자 규칙은 그대로다(30일 미만이면 「잔여 N일」, 아니면 「잔여 X개월 Y일」·월≈30일 근사).
 * 바뀐 것은 **묻는 방식**이다(2026-12-02) — 전에는 (mode, fy, month) 셋을 받아 다섯 갈래로
 * 「지금이 그 기간인가」와 「그 기간의 마지막 날」을 제 손으로 셈했다. 고른 칸이 그 둘을
 * 이미 들고 있다(isSpanNow · spanRange). 답은 전과 **한 글자도 다르지 않다** —
 * 다섯 갈래가 모두 「그 칸이 오늘을 품는가」였고, 끝날도 모두 그 칸의 마지막 달 말일이었다.
 */
export function getRemainingLabel(span: PeriodSpan, today: string): string | null {
  if (!isSpanNow(span, today)) return null
  const days = daysBetween(today, spanRange(span).to)
  if (days <= 0) return '기간 종료'
  if (days < 30) return `잔여 ${days}일`
  const months = Math.floor(days / 30)
  const rem = days - months * 30
  return rem > 0 ? `잔여 ${months}개월 ${rem}일` : `잔여 ${months}개월`
}

/**
 * **제목에 적는 기간** — 「2026년 11월」·「2026년 3분기」·「2026년 H1」·「2026년 연간」
 * (2026-11-27 야간3 1-2, SalesPage 시안).
 *
 * 필터 바 옆에 적던 글자(「FY2026 Q3 (10~12월)」)를 **대신한다**. 그쪽은 회계연도 범위까지
 * 밝히는 글이었다 — 제목은 사람이 읽는 말이라 **해와 기간**만 적는다.
 * 분기는 회계분기가 아니라 **그 분기가 걸친 달력 해**를 적는다 — Q4(1~3월)는 다음 해다.
 */
export function periodTitle(mode: PeriodMode, fy: number, month: number): string {
  if (mode === 'month') return `${calendarYearOf(fy, month)}년 ${month}월`
  if (mode === 'h1') return `${fy}년 H1`
  if (mode === 'h2') return `${fy}년 H2`
  if (mode === 'year') return `${fy}년 연간`
  if (isQuarterMode(mode)) {
    const q = Number(mode.slice(1))
    return `${q === 4 ? fy + 1 : fy}년 ${q}분기`
  }
  return `${fy}년`
}

/** 분기 스테퍼에 적는 글자 — 「3분기」. */
export const quarterStepLabel = (mode: PeriodMode): string =>
  isQuarterMode(mode) ? `${mode.slice(1)}분기` : ''

// getPeriodLabel(「FY2026 Q3 (10~12월)」)은 2026-11-27(야간3 1-1·1-2)에 걷었다 —
// 필터 바 옆에 적던 글자인데, 지금은 통합 카드의 제목이 사람이 읽는 말로 말한다
// (periodTitle: 「2026년 3분기」). 두 글자를 함께 두면 같은 말을 두 번 하게 된다.

/**
 * 가로축의 **단위** — 2026-11-27(묶음6 1-2)부터 **늘 달**이다.
 *
 * 전에는 연간·분기를 네 칸(분기)으로 그렸다. 그러면 기간을 바꿀 때마다 가로축의 **뜻이**
 * 바뀌어, 「연간에서 보던 11월 막대」를 「월별」로 옮기면 같은 것을 못 찾았다.
 * 단위를 달 하나로 두고 **보여 주는 범위만** 기간에 맞춘다(chartMonthsOf).
 */
export function chartUnitOf(_mode: PeriodMode): ChartUnit {
  return 'month'
}

/**
 * 그 기간에 **보여 줄 달들**(회계연도 차례: 4월 → 3월).
 *
 *   연간 · 월별  12칸 — 월별은 고른 달에 **밑줄**만 긋는다(앞뒤를 함께 봐야 한다)
 *   H1          4~9월 · H2 10~3월
 *   분기        그 석 달
 *
 * 월별에서 12칸을 다 두는 까닭: 한 칸만 그리면 「많은지 적은지」를 알 수 없다.
 */
export const FY_MONTHS: readonly number[] = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3]

export function chartMonthsOf(mode: PeriodMode): readonly number[] {
  if (mode === 'h1') return [4, 5, 6, 7, 8, 9]
  if (mode === 'h2') return [10, 11, 12, 1, 2, 3]
  if (isQuarterMode(mode)) {
    const q = Number(mode.slice(1))            // 'q3' → 3
    return FY_MONTHS.slice((q - 1) * 3, q * 3)
  }
  return FY_MONTHS                             // 연간 · 월별
}

/** 지금 고른 기간이 가로축의 **어느 칸**인가 — 그 칸만 진하게 칠한다(1-4). */
export function selectedBarKey(mode: PeriodMode, fy: number, month: number): string | null {
  if (mode === 'month') return `${calendarYearOf(fy, month)}-${month}`
  return null       // 연간·H1·H2·분기는 **범위**다 — 그 안의 한 칸을 고른 것이 아니다
}
