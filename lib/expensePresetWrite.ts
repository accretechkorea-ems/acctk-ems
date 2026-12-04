/**
 * 부대비용 단가 — **보낸 값의 꼴 한 곳** (2026-12-04, 낮 5부).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   관리 화면이 브라우저 열쇠로 `expense_presets` 를 직접 담고·고치고·지웠다
 *   (app/admin/page.tsx). 화면의 단추는 super admin 에게만 열려 있지만,
 *   그것은 **단추의 생김새**다 — 막는 것은 RLS 하나였다.
 *   이 표는 견적서의 부대비용 단가를 정한다(견적을 쓸 때 복사되므로 과거 견적은
 *   영향받지 않지만, **앞으로 쓰는 모든 견적**의 값이다).
 *
 * ── 보내는 것 ─────────────────────────────────────────────────────────────
 *   · 담기  `{ itemName: '출장비', unitPrice: '50000' }`
 *   · 고치기 `{ presetId: 3, itemName: '출장비', unitPrice: '60000' }`
 *   · 지우기 `{ presetId: 3 }`
 *   ⚠ `display_order` 는 **보내지 않는다** — 지금 가장 큰 값을 서버가 읽어 +1 한다.
 *     화면이 들고 있던 목록으로 셈하면, 그 사이 다른 사람이 담은 줄과 같은 수가 된다.
 */

/** 꼴이 아니다. */
export const PRESET_BAD_REQUEST = 'PRESET_BAD_REQUEST'
export const PRESET_BAD_REQUEST_MESSAGE = '보낸 값이 올바르지 않습니다'

/** 항목명이 비었다 — 화면이 쓰던 문구 그대로다. */
export const PRESET_NAME_REQUIRED = 'PRESET_NAME_REQUIRED'
export const PRESET_NAME_REQUIRED_MESSAGE = '항목명을 입력해주세요'

/** 그 항목이 없다. */
export const PRESET_NOT_FOUND = 'PRESET_NOT_FOUND'
export const PRESET_NOT_FOUND_MESSAGE = '항목을 찾을 수 없습니다'

/** 담고·고칠 때 쓰는 두 칸. */
export type PresetInput = { itemName: string; unitPrice: number }

/**
 * 항목명과 단가를 가른다.
 *
 * 단가는 `parseInt(…) || 0` 이다 — 화면이 하던 그대로다(글자가 섞이면 앞의 수만
 * 읽고, 아무 수도 없으면 0 이다). 음수는 **받지 않는다**(단가에 음수는 없다).
 */
export function presetInput(body: unknown): PresetInput | { code: string } {
  if (!body || typeof body !== 'object') return { code: PRESET_BAD_REQUEST }
  const b = body as { itemName?: unknown; unitPrice?: unknown }
  const itemName = String(b.itemName ?? '').trim()
  if (!itemName) return { code: PRESET_NAME_REQUIRED }
  const unitPrice = parseInt(String(b.unitPrice ?? ''), 10) || 0
  if (unitPrice < 0) return { code: PRESET_BAD_REQUEST }
  return { itemName, unitPrice }
}

/** 몸통에서 항목 번호를 읽는다. 없거나 이상하면 null. */
export function presetIdOf(body: unknown): number | null {
  if (!body || typeof body !== 'object') return null
  const id = Number((body as { presetId?: unknown }).presetId)
  return Number.isInteger(id) && id > 0 ? id : null
}
