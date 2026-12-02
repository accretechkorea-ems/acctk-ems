/**
 * **발주일** — 사람이 고르는 날짜 하나가 수주 시각이 된다 (2026-12-02).
 *
 * ── 왜 고르게 하나 ────────────────────────────────────────────────────────
 *   발주 시각은 `quotes.purchase_order_at` 하나다(`order_date` 는 전부 비어 있다 —
 *   쓰는 코드가 없다). 지금까지 그 값은 **발주서를 올린 순간**이었다. 그런데 발주서는
 *   며칠 지나 올라오는 일이 흔하고(주말·출장·메일 확인), 그러면 11월 말 발주가
 *   12월 실적으로 잡힌다. 실적·포캐스트가 **종이의 날짜**를 따르도록 사람이 고른다.
 *
 * ── 규칙 ──────────────────────────────────────────────────────────────────
 *   기본값   오늘(한국)
 *   과거     고를 수 있다 — 늦게 올리는 일이 잦다
 *   미래     **고를 수 없다** — 아직 나지 않은 수주를 실적에 넣을 수 없다
 *   저장값   그 날짜의 **09:00 KST**. 자정이 아니라 09:00 인 까닭은, 자정은 시간대가
 *            한 칸만 어긋나도 **전날**이 되어서다(UTC 로 보면 전날 15:00). 업무 시작
 *            시각이면 어느 시간대에서 읽어도 같은 날이다.
 *
 * 그 하나의 값이 세 곳을 함께 정한다 — 실적 집계(lib/salesStats.ts 의 inOrderPeriod),
 * 포캐스트 종료일(lib/forecastSync.ts 의 closed_at), 수주 전환 이력(changed_at).
 *
 * 순수 모듈이다 — 조회도 화면도 모른다(하네스가 그대로 돌린다).
 */

import { kstYmd } from './date'

/** 저장 시각의 시·분 — 그 날짜의 업무 시작 시각이다. */
export const ORDER_HOUR_KST = '09:00:00'

/** 한국 표준시의 오프셋. 저장값에 그대로 붙인다(DB 가 UTC 로 접어 둔다). */
export const KST_OFFSET = '+09:00'

/** 미래를 고르려 할 때의 글자 — 화면과 서버가 **같은 말**을 한다. */
export const ORDER_DATE_FUTURE = '발주일은 오늘 이후로 지정할 수 없습니다'
/** 날짜 모양이 아닐 때. */
export const ORDER_DATE_BAD = '발주일 형식이 올바르지 않습니다'

/** 'YYYY-MM-DD' 인가. */
export const isOrderDate = (v: unknown): boolean => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''))

/** 아직 오지 않은 날인가 — 오늘은 미래가 아니다. */
export const isFutureOrderDate = (date: string, today: string): boolean =>
  isOrderDate(date) && isOrderDate(today) && date > today

/** 'YYYY-MM-DD' → 그 날 09:00 KST 의 시각 글자. 모양이 아니면 null. */
export const orderedAtOf = (date: string): string | null =>
  (isOrderDate(date) ? `${date}T${ORDER_HOUR_KST}${KST_OFFSET}` : null)

/** 저장된 시각 → 화면의 날짜 칸 값(한국 날짜). 비었으면 빈 글자. */
export const orderDateOf = (at: string | null | undefined): string =>
  (at ? kstYmd(at).slice(0, 10) : '')

export type OrderDatePick =
  | { ok: true; date: string; at: string }
  | { ok: false; error: string }

/**
 * 받은 값을 **쓸 수 있는 하나**로 — 화면과 서버가 같은 함수를 쓴다.
 *
 * 비었으면 오늘로 떨어진다(칸을 비워 보내는 옛 화면도 그대로 돈다).
 * 미래거나 모양이 아니면 **거절**한다 — 서버가 마지막으로 한 번 더 본다.
 */
export function pickOrderDate(raw: string | null | undefined, today: string): OrderDatePick {
  const date = String(raw ?? '').trim() || today
  if (!isOrderDate(date)) return { ok: false, error: ORDER_DATE_BAD }
  if (isFutureOrderDate(date, today)) return { ok: false, error: ORDER_DATE_FUTURE }
  const at = orderedAtOf(date)
  if (!at) return { ok: false, error: ORDER_DATE_BAD }
  return { ok: true, date, at }
}
