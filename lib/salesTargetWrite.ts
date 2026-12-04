/**
 * 목표 금액 — **보낸 값의 꼴 한 곳** (2026-12-04, 낮 5부).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   관리 화면이 브라우저 열쇠로 `sales_targets` 를 담고·고치고·지웠다
 *   (app/admin/page.tsx). 막는 것은 RLS 하나였다. 이 표는 실적 현황의
 *   **달성률 분모**다 — 목표를 낮추면 모든 달성률이 올라간다.
 *
 * ── 보내는 것 ─────────────────────────────────────────────────────────────
 *   `{ engineerId: 12, year: 2026, amount: '1,200,000', orderAmount: '' }`
 *   · 글자로 온 금액을 여기서 가른다 — 쉼표를 걷고 수로 바꾼다(화면이 하던 그대로).
 *   · **둘 다 비면 「지우기」다**(기존 목표 한 줄을 없앤다). 화면도 그랬다.
 *   ⚠ 어느 줄인지(target_id)는 **보내지 않는다** — (사람, 해) 로 서버가 찾는다.
 *     화면이 들고 있던 목록으로 찾으면, 그 사이 다른 사람이 담은 줄을 못 보고
 *     **한 사람에게 두 줄**을 만든다.
 */

/** 꼴이 아니다. */
export const TARGET_BAD_REQUEST = 'TARGET_BAD_REQUEST'
export const TARGET_BAD_REQUEST_MESSAGE = '보낸 값이 올바르지 않습니다'

/** 금액이 수가 아니거나 음수다 — 화면이 쓰던 문구 그대로다. */
export const TARGET_BAD_AMOUNT = 'TARGET_BAD_AMOUNT'
export const TARGET_BAD_AMOUNT_MESSAGE = '올바른 금액을 입력해주세요'

export type SalesTargetRequest = {
  engineerId: number
  year: number
  /** 둘 다 null 이면 **지우기**다. */
  sales: number | null
  order: number | null
  clear: boolean
}

/** 쉼표를 걷고 수로. 빈 글자는 null 이다(「값 없음」과 0 은 다르다). */
export function targetAmount(raw: unknown): number | null | { code: string } {
  const text = String(raw ?? '').trim()
  if (!text) return null
  const n = Number(text.replace(/,/g, ''))
  if (isNaN(n) || n < 0) return { code: TARGET_BAD_AMOUNT }
  return n
}

export function salesTargetRequest(body: unknown): SalesTargetRequest | { code: string } {
  if (!body || typeof body !== 'object') return { code: TARGET_BAD_REQUEST }
  const b = body as { engineerId?: unknown; year?: unknown; amount?: unknown; orderAmount?: unknown }

  const engineerId = Number(b.engineerId)
  if (!Number.isInteger(engineerId) || engineerId <= 0) return { code: TARGET_BAD_REQUEST }
  const year = Number(b.year)
  // 해는 네 자리만 받는다 — 2000~2100 밖은 손이 미끄러진 값이다.
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return { code: TARGET_BAD_REQUEST }

  const sales = targetAmount(b.amount)
  if (sales !== null && typeof sales === 'object') return sales
  const order = targetAmount(b.orderAmount)
  if (order !== null && typeof order === 'object') return order

  return { engineerId, year, sales, order, clear: sales === null && order === null }
}
