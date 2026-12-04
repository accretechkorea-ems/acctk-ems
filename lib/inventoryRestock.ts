/**
 * 재입고 — **보낸 값의 꼴 한 곳** (2026-12-04, 낮 5부).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   재입고가 **브라우저에서** 표 둘을 고치고 있었다(app/inventory/page.tsx).
 *     ① `inventory_items.quantity` 를 화면이 셈한 값으로 덮어썼다.
 *     ② `inventory_logs` 에 'in' 한 줄을 넣었다.
 *   막는 것은 RLS 하나였고, **새 수량을 화면이 정했다** — 화면이 들고 있던 수량이
 *   낡았으면(다른 사람이 그 사이에 출고했으면) 그 낡은 값 + 재입고분으로 덮어쓴다.
 *   창고 수량이 조용히 되살아나는 길이다.
 *
 * ── 보내는 것 ─────────────────────────────────────────────────────────────
 *   `{ log_id: 12, quantity: 3, reason: '오배송 반품' }`
 *   ⚠ **새 수량은 보내지 않는다**. 지금 수량은 서버가 읽고 서버가 더한다.
 *   ⚠ `engineer_id` 도 보내지 않는다 — 누가 했는지는 세션이 정한다.
 *
 * ── 넣지 않은 규칙 ────────────────────────────────────────────────────────
 *   「출고한 수량보다 많이 재입고하지 못한다」는 **넣지 않았다**. 지금 화면의 +
 *   단추에 윗한계가 없어서(스테퍼는 무한정 올라간다) 여기서 막으면 **동작이 바뀐다**.
 *   docs/day-20261204.md 의 「판단 필요」에 적어 둔다.
 */

/** 꼴이 아니다(번호가 없거나 수량이 1 보다 작다). */
export const RESTOCK_BAD_REQUEST = 'RESTOCK_BAD_REQUEST'
export const RESTOCK_BAD_REQUEST_MESSAGE = '보낸 값이 올바르지 않습니다'

/** 그 출고 기록이 없다. */
export const RESTOCK_LOG_NOT_FOUND = 'RESTOCK_LOG_NOT_FOUND'
export const RESTOCK_LOG_NOT_FOUND_MESSAGE = '출고 기록을 찾을 수 없습니다'

/** 이미 재입고된 줄이다. 화면이 그 단추를 감추지만 라우트도 제 손으로 본다. */
export const RESTOCK_ALREADY = 'RESTOCK_ALREADY'
export const RESTOCK_ALREADY_MESSAGE = '이미 재입고된 기록입니다'

/** 출고가 아닌 줄(이미 입고 줄)을 재입고하려 한다. */
export const RESTOCK_NOT_OUT = 'RESTOCK_NOT_OUT'
export const RESTOCK_NOT_OUT_MESSAGE = '출고 기록만 재입고할 수 있습니다'

/** 품목이 없다 — 화면이 쓰던 문구 그대로다. */
export const RESTOCK_ITEM_NOT_FOUND = 'RESTOCK_ITEM_NOT_FOUND'
export const RESTOCK_ITEM_NOT_FOUND_MESSAGE = '품목 정보를 찾을 수 없습니다.'

export type RestockRequest = {
  logId: number
  quantity: number
  reason: string | null
}

/**
 * 보낸 값을 꼴로 가른다. 아니면 낱말을 돌려준다.
 *
 * 수량은 **1 이상의 정수**만 받는다 — 화면의 스테퍼가 내는 값이 그것이다.
 * 사유는 비면 null 이다(화면이 `.trim() || null` 로 보내던 것과 같다).
 */
export function restockRequest(body: unknown): RestockRequest | { code: string } {
  if (!body || typeof body !== 'object') return { code: RESTOCK_BAD_REQUEST }
  const b = body as { log_id?: unknown; quantity?: unknown; reason?: unknown }
  const logId = Number(b.log_id)
  if (!Number.isInteger(logId) || logId <= 0) return { code: RESTOCK_BAD_REQUEST }
  const quantity = Number(b.quantity)
  if (!Number.isInteger(quantity) || quantity < 1) return { code: RESTOCK_BAD_REQUEST }
  const reason = typeof b.reason === 'string' ? b.reason.trim() || null : null
  return { logId, quantity, reason }
}
