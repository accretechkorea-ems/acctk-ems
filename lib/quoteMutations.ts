// 견적 관련 mutation(DB write / API 호출) 공용 모듈.
// 실적 현황(EngineerQuoteModal)과 개인 대시보드가 동일 로직을 공유하기 위한 것.
// 규칙: 순수하게 DB/API 호출만 한다. toast/refetch/UI state 는 호출부가 처리한다.
//   - 실패는 throw(상태 변경) 또는 반환값 { ok, error }(발주/세금)로 알린다.

// ⚠ `createClient`·`customerChange`·`APPROVAL_STATUS` 는 2026-12-04 에 **빠졌다** —
//   상태 바꾸기가 `/api/quote-status` 로 가면서 이 파일은 더 이상 DB 를 직접 만지지
//   않고, 포캐스트 맞추기와 결재중 판정도 그 라우트가 한다.
import type { DeliveryDraft } from '@/lib/deliveryPending'
import type { LineInput } from '@/lib/approval/types'

export type MutationResult = { ok: boolean; error?: string }

/**
 * 실주 사유 창(components/forecast/LostModal.tsx)이 고른 값 **한 벌**.
 *
 * 화면 둘(실적 현황·내 견적 목록)이 이 꼴로 들고 있다가 상태 변경과 **함께** 보낸다.
 * 꼴을 여기 한 번만 적는다 — 화면마다 다시 적으면 칸 하나가 조용히 빠진다
 * (실제로 `lost_reason` 글자가 빠져 라우트가 번호를 못 찾은 일이 있다).
 */
export type LostPicked = {
  lost_reason: string
  lost_reason_id: number | null
  lost_note: string | null
  competitor: string | null
  lost_at: string
}

export type UpdateQuoteStatusParams = {
  quoteId: number
  status: string
  /** 사유. 삭제 요청이면 delete_reason 에, 그 밖의 상태면 fail_reason 에 저장된다. */
  reason?: string
  /**
   * 고른 **실주 사유 카테고리**(2026-11-26, 지시 L3). 실패로 바꿀 때 창에서 고른 값이다
   * (components/forecast/LostModal.tsx). 칸이 아직 없으면 **이 셋만 빼고** 다시 쓴다 —
   * fail_reason(글자)은 어느 쪽이든 들어가므로 적용 전에도 실패 처리가 끝까지 된다.
   *
   * ⚠ 2026-12-04 — `lost_reason`(**고른 글자**)이 함께 간다. 라우트가 **그 글자로**
   *   번호를 찾는다(`lostPatch`) — 보낸 번호를 믿지 않는다. 번호도 그대로 보내지만
   *   서버는 쓰지 않는다(옛 호출부를 깨지 않으려고 꼴만 남겨 둔다).
   */
  lost?: {
    lost_reason?: string
    lost_reason_id: number | null
    lost_note?: string | null
    competitor: string | null
    lost_at: string
  }
}

// ⚠ 사유를 어느 칸에 남기나('취소요청' → delete_reason · 그 밖 → fail_reason)는
//   2026-12-04 에 `app/api/quote-status/route.ts` 로 옮겼다 — **규칙은 그대로**이고
//   쓰는 자리와 같은 곳에 있어야 한다(여기 두면 두 벌이 생긴다).

/**
 * 견적 상태 변경(취소요청/실패 등). 실패 시 **throw** 한다(호출부가 toast 를 띄운다).
 *
 * ── **2026-12-04 — 라우트를 지난다**(`/api/quote-status`, 보안 2-1 ②) ──────
 *   전에는 이 함수가 브라우저에서 `quotes` 를 직접 고쳤다. 그래서 이 파일의
 *   짝인 `lib/lostReason.ts` 머리글이 이렇게 적어 두어야 했다 —
 *
 *     「실주를 적는 길 넷은 브라우저가 직접 쓴다 — 그 사이에 라우트가 없어서
 *       **400 을 둘 자리가 없다**. 네 길을 라우트 뒤로 옮기는 일은 따로 해야 한다.」
 *
 *   넷째 길이 이것이고, 이제 넷 다 라우트 뒤에 있다.
 *
 * ⚠ **막는 넓이는 바뀌지 않았다.** 라우트도 `supabaseAdmin` 이 아니라 **사용자
 *   토큰**으로 쓴다 — RLS 가 그대로 적용된다. 남의 견적을 막던 것은 화면이 아니라
 *   RLS 였고, 그 정책을 코드에서 읽을 수 없어 다시 쓰면 좁아지거나 넓어진다.
 *
 * 라우트가 종전 동작을 **그대로** 들고 있다 — 조건부 UPDATE(결재 중이면 0행) ·
 * 42703 폴백(사유 칸 없음) · 포캐스트 맞추기(service role). 그리고 **사유 문턱**이
 * 거기 생겼다(기준일 뒤 건은 사유 없이 저장되지 않는다).
 */
export async function updateQuoteStatus(params: UpdateQuoteStatusParams): Promise<void> {
  // order_date · revenue_date 는 더 이상 쓰지 않는다. 수주·매출 시점은
  // 발주 라우트가 남기는 purchase_order_at · tax_invoice_completed_at 이 정본이다.
  const res = await fetch('/api/quote-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      quote_id: params.quoteId,
      status: params.status,
      reason: params.reason ?? '',
      lost: params.lost ?? null,
    }),
  }).catch(() => null)
  if (!res) throw new Error('상태를 바꾸지 못했습니다 — 연결을 확인해주세요')
  if (!res.ok) {
    const json = await res.json().catch(() => null) as { error?: string } | null
    console.error('[quote] status update failed', { quoteId: params.quoteId, status: params.status, json })
    throw new Error(json?.error ?? '상태를 바꾸지 못했습니다')
  }
}

/** 발주 요청 메모 길이 상한. app/api/purchase-order 의 REQUEST_MEMO_MAX 와 같아야 한다. */
export const PO_MEMO_MAX = 500

export type UploadPurchaseOrderParams = {
  quoteId: number
  quoteNumber: string
  file: File
  deliveryMethod: string
  deliveryAddress?: string // 이미 구성된 배송정보 문자열(UI 파생). 있으면만 전송.
  /**
   * **발주일** 'YYYY-MM-DD' (2026-12-02). 안 보내면 서버가 오늘로 떨어뜨린다.
   * 그 날 09:00 KST 가 purchase_order_at 이 된다 — 규칙은 lib/quoteOrderDate.ts 하나다.
   */
  orderDate?: string
  /** 납품 예정 장비(장비 견적일 때만). 서버가 **같은 요청에서** 만든다. */
  devices?: DeliveryDraft[]
}

// 발주서 업로드(/api/purchase-order, action=upload). deliveryAddress 구성은 호출부 책임.
export async function uploadPurchaseOrder(p: UploadPurchaseOrderParams): Promise<MutationResult> {
  const fd = new FormData()
  fd.append('quoteId', String(p.quoteId))
  fd.append('quoteNumber', p.quoteNumber)
  fd.append('action', 'upload')
  fd.append('file', p.file)
  fd.append('deliveryMethod', p.deliveryMethod)
  // 발주일 — 사람이 고른 날(기본 오늘). 안 보내면 서버가 오늘로 떨어뜨린다.
  if (p.orderDate) fd.append('orderDate', p.orderDate)
  if (p.deliveryAddress) fd.append('deliveryAddress', p.deliveryAddress)
  // 납품 예정 장비(2026-11-26) — 장비를 파는 견적이면 창이 함께 보낸다. 서버가 같은 요청에서
  // 만들고, 만들지 못하면 **발주 상태를 되돌린다**(반쪽으로 끝나지 않게).
  if (p.devices && p.devices.length > 0) fd.append('devices', JSON.stringify(p.devices))
  // 메모는 **보내지 않는다** — 발주서 등록은 파일만 맡고, 요청 메모는 목록의 메모 팝오버가
  // 따로 저장한다(saveQuoteMemo). 안 보내면 서버가 기존 메모를 건드리지 않는다.
  const res = await fetch('/api/purchase-order', { method: 'POST', body: fd })
  const json = await res.json().catch(() => ({}))
  return res.ok ? { ok: true } : { ok: false, error: json.error || String(res.status) }
}

/** 메모만 저장한다 — 보낸 칸만 갱신된다(서로 덮어쓰지 않는다). */
export type SaveQuoteMemoParams = {
  quoteId: number
  /** 견적 작성자가 쓴 요청 메모. 작성자 본인·영업관리만 고칠 수 있다(서버가 다시 본다). */
  requestMemo?: string
  /** 영업관리가 쓴 메모. 발주 메뉴가 있는 사람만 고칠 수 있다. */
  orderMemo?: string
}

export async function saveQuoteMemo(p: SaveQuoteMemoParams): Promise<MutationResult> {
  const fd = new FormData()
  fd.append('quoteId', String(p.quoteId))
  fd.append('action', 'save_memo')
  if (p.requestMemo !== undefined) fd.append('requestMemo', p.requestMemo)
  if (p.orderMemo !== undefined) fd.append('orderMemo', p.orderMemo)
  const res = await fetch('/api/purchase-order', { method: 'POST', body: fd })
  const json = await res.json().catch(() => ({}))
  return res.ok ? { ok: true } : { ok: false, error: json.error || String(res.status) }
}

export type RequestTaxInvoiceParams = {
  quoteId: number
  taxDate?: string
}

// 세금계산서 발행 요청(/api/purchase-order, action=request_tax).
export async function requestTaxInvoice(p: RequestTaxInvoiceParams): Promise<MutationResult> {
  const fd = new FormData()
  fd.append('quoteId', String(p.quoteId))
  fd.append('action', 'request_tax')
  if (p.taxDate) fd.append('taxDate', p.taxDate)
  const res = await fetch('/api/purchase-order', { method: 'POST', body: fd })
  const json = await res.json().catch(() => ({}))
  return res.ok ? { ok: true } : { ok: false, error: json.error || String(res.status) }
}

/**
 * 본인 삭제(/api/quote-delete, action=self) — 결재를 거치지 않고 바로 지운다.
 *
 * 아직 실적에 잡히지 않은 견적('견적중'·'실패')만 이 길로 간다. 그 판정은 서버가 다시 하므로
 * 화면이 틀려도 수주 이후 견적이 지워지지는 않는다.
 * 되돌릴 수 없는 일이라 실패를 삼키지 않는다 — 부르는 쪽이 결과를 보여 줘야 한다.
 */
export async function deleteQuoteSelf(quoteId: number, reason: string): Promise<MutationResult> {
  try {
    const res = await fetch('/api/quote-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quoteId, action: 'self', reason }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: json.error || String(res.status) }
    return { ok: true }
  } catch (e) {
    console.error('[quote] self delete failed', { quoteId, error: e })
    return { ok: false, error: '삭제에 실패했습니다.' }
  }
}

/**
 * 삭제 요청을 결재로 올린다(/api/quote-delete, action=request).
 *
 * 알림과 달리 실패를 삼키지 않는다 — 상신이 안 되면 그 견적은 결재도 삭제도 되지 않은 채
 * '취소요청' 에 남는다. 부르는 쪽이 결과를 보고 상태를 되돌릴 수 있어야 한다.
 * 결재선은 결재선 지정 모달(LinePickerModal)이 만든 값을 그대로 넘긴다.
 */
export async function submitQuoteDelete(quoteId: number, lines: LineInput[]): Promise<MutationResult> {
  try {
    const res = await fetch('/api/quote-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quoteId, action: 'request', lines }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: json.error || String(res.status) }
    return { ok: true }
  } catch (e) {
    console.error('[quote] delete submit failed', { quoteId, error: e })
    return { ok: false, error: '상신에 실패했습니다.' }
  }
}

// ── 견적서 결재 상신 ────────────────────────────────────────────────
// 두 단계로 나눠 부른다. 'check' 는 부작용이 없어 **확정(번호 발급) 전에** 결재선 오류를 걸러 내고,
// 'submit' 은 저장이 끝난 뒤 문서를 만든다. 번호는 되돌릴 수 없으므로 순서를 바꾸지 마라.
// 두 함수 모두 실패를 삼키지 않는다 — 부르는 쪽이 사유를 그대로 보여 준다.

/** 결재선만 검사한다(부작용 없음). 통과하면 ok. */
export async function checkQuoteApprovalLines(lines: LineInput[]): Promise<MutationResult> {
  try {
    const res = await fetch('/api/quote-approval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'check', lines }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: json.error || String(res.status) }
    return { ok: true }
  } catch (e) {
    console.error('[quote] approval line check failed', e)
    return { ok: false, error: '결재선을 확인하지 못했습니다.' }
  }
}

/** 저장된 견적을 결재로 올린다. 서버가 상태를 '결재중' 으로 바꾸고 문서를 만든다. */
export async function submitQuoteApproval(quoteId: number, lines: LineInput[]): Promise<MutationResult> {
  try {
    const res = await fetch('/api/quote-approval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'submit', quote_id: quoteId, lines }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: json.error || String(res.status) }
    return { ok: true }
  } catch (e) {
    console.error('[quote] approval submit failed', { quoteId, error: e })
    return { ok: false, error: '결재 상신에 실패했습니다.' }
  }
}

export type OnBehalfAssignee = { engineer_id: number; name: string; position: string | null; tel: string | null }

/**
 * 대필 대상이 유효한지 서버에 묻는다(/api/quote-on-behalf, action=resolve).
 * ?on_behalf= 는 주소창으로 아무나 만들 수 있어, 화면은 이 응답이 성공했을 때만 대필 모드로 들어간다.
 */
export async function resolveOnBehalf(engineerId: number): Promise<{ ok: true; assignee: OnBehalfAssignee } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/quote-on-behalf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resolve', engineerId }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: json.error || String(res.status) }
    return { ok: true, assignee: json.assignee as OnBehalfAssignee }
  } catch (e) {
    console.error('[quote] on-behalf resolve failed', { engineerId, error: e })
    return { ok: false, error: '담당자 확인에 실패했습니다.' }
  }
}

/**
 * 대필 견적이 확정됐음을 실적 담당자에게 알린다(/api/quote-on-behalf, action=notify).
 * 알림은 부가 처리라 실패해도 화면 흐름을 막지 않고 콘솔에만 남긴다 — 견적은 이미 저장돼 있다.
 * 대필이 아닌 견적이면 서버가 스스로 걸러 알림을 만들지 않는다.
 */
export async function notifyOnBehalf(quoteId: number): Promise<void> {
  try {
    const res = await fetch('/api/quote-on-behalf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'notify', quoteId }),
    })
    if (!res.ok) {
      const json = await res.json().catch(() => ({}))
      console.error('[quote] on-behalf notify failed', { quoteId, status: res.status, json })
    }
  } catch (e) {
    console.error('[quote] on-behalf notify failed', { quoteId, error: e })
  }
}
