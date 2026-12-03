// 실주 사유의 **규칙** — 순수 함수만 둔다(DB·화면을 모른다).
//
// 목록은 표에 있다(db/lost_reasons_20261126.sql). 여기서 정하는 것은 셋이다.
//   ① 무엇을 더 받아야 하는가 — 「기타」는 설명, 「경쟁사」는 회사 이름.
//   ② 무엇이 모자라서 저장을 막는가(한 번에 **한 가지만** 말한다).
//   ③ 「사유 대기」는 무엇인가 — 실패·실주인데 사유가 비어 있는 건.
//
// ── 막지 않는다 → **기준일 뒤로는 막는다** (2026-12-03) ──────────────────────
// 처음 규칙은 「막지 않는다(지시 L3)」였다 — 막으면 사람들은 아무 사유나 골라 통계를
// 더 망친다는 까닭이었다. 그런데 재어 보니 `lost_reason_id` 가 **238건 중 2건**이고
// `competitor` 는 **0%** 였다(docs/analytics-data-20261203.md) — 안내만으로는 아무도
// 적지 않았다. 그래서 2026-12-03 지시로 **막는 쪽**으로 바꾼다.
//
// 막는 범위는 **기준일(2026-12-04) 뒤에 만료·실주되는 건**뿐이고, 덮는 화면은 **홈
// 하나**다(lib/lostReasonPolicy.ts). 그 둘이 「아무 사유나 고르게 되는」 쪽을 누른다 —
// 옛 건 수백 개를 한꺼번에 떠안기지 않고, 다른 화면은 그대로 쓸 수 있다.
// 기준일 **전** 건은 종전 그대로 — 「사유 대기」를 한 줄로 **안내만** 한다.

import { REASON_REQUIRED, enforcedFor } from '@/lib/lostReasonPolicy'

/** lost_reasons 한 줄. */
export type LostReason = {
  reason_id: number
  label: string
  sort: number
  active: boolean
  requires_note: boolean
  requires_competitor: boolean
}

/**
 * 표가 아직 없을 때 쓰는 **같은 여덟 줄**(SQL 의 시드와 글자가 같다).
 *
 * 왜 두는가 — 적용 전에도 실주 처리는 돌아야 한다. 그때는 id 없이 **글자만** 저장한다
 * (옛 sales_opportunities.lost_reason 칸이 그대로 받는다). 적용 뒤에는 id 가 함께 들어간다.
 */
export const FALLBACK_REASONS: readonly LostReason[] = [
  { reason_id: 0, label: '가격', sort: 10, active: true, requires_note: false, requires_competitor: false },
  { reason_id: 0, label: '경쟁사', sort: 20, active: true, requires_note: false, requires_competitor: true },
  { reason_id: 0, label: '예산 없음·보류', sort: 30, active: true, requires_note: false, requires_competitor: false },
  { reason_id: 0, label: '시기 안 맞음', sort: 40, active: true, requires_note: false, requires_competitor: false },
  { reason_id: 0, label: '사양·요구 불일치', sort: 50, active: true, requires_note: false, requires_competitor: false },
  { reason_id: 0, label: '무응답·연락 두절', sort: 60, active: true, requires_note: false, requires_competitor: false },
  { reason_id: 0, label: '프로젝트 취소', sort: 70, active: true, requires_note: false, requires_competitor: false },
  { reason_id: 0, label: '기타', sort: 80, active: true, requires_note: true, requires_competitor: false },
]

/** 표를 아직 안 만들었을 때 창이 한 줄로 띄우는 글. 고르기는 그래도 된다. */
export const LOST_SCHEMA_NOTE = '사유 목록을 아직 표로 옮기지 않았습니다 — 고른 글자만 저장됩니다(db/lost_reasons_20261126.sql)'

/** 자동 실주가 넣는 글자 — **사유가 아니다**(lib/quoteStatus.ts 의 AUTO_FAIL_REASON 과 같은 값). */
export const NOT_A_REASON = '유효기간 만료'

/** 「사유 대기」로 보여 주는 글자 — 목록·할 일 줄이 같은 말을 쓴다. */
export const PENDING_LABEL = '실주 사유 입력 필요'

/** 창이 들고 있는 값. */
export type LostForm = {
  /** 고른 사유의 글자. 빈 글자면 아직 고르지 않았다. */
  label: string
  note: string
  competitor: string
  /** 실주일 'YYYY-MM-DD'. */
  lostAt: string
}

export const emptyLostForm = (today: string): LostForm => ({ label: '', note: '', competitor: '', lostAt: today })

/** 고른 줄 — 글자로 찾는다(표가 없을 때도 같은 길이다). */
export const findReason = (reasons: readonly LostReason[], label: string): LostReason | null =>
  reasons.find(r => r.label === label.trim()) ?? null

export const needsNote = (reasons: readonly LostReason[], label: string): boolean =>
  findReason(reasons, label)?.requires_note ?? false
export const needsCompetitor = (reasons: readonly LostReason[], label: string): boolean =>
  findReason(reasons, label)?.requires_competitor ?? false

/**
 * 저장을 막는 까닭 **한 가지**(위에서 아래 차례로 본다). 없으면 null.
 * 창에서 고르고 있을 때만 쓴다 — 목록·카드는 이것으로 아무것도 막지 않는다.
 */
export function lostBlockedReason(form: LostForm, reasons: readonly LostReason[]): string | null {
  const label = form.label.trim()
  if (!label) return '실주 사유를 고르세요'
  if (!findReason(reasons, label)) return '목록에 없는 사유입니다'
  if (needsNote(reasons, label) && !form.note.trim()) return '「기타」는 설명을 적어주세요'
  if (needsCompetitor(reasons, label) && !form.competitor.trim()) return '어느 경쟁사인지 적어주세요'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.lostAt)) return '실주일을 고르세요'
  return null
}

/** 저장할 값 — 표가 없으면 id 는 비우고 글자만 담는다. */
export function lostPatch(form: LostForm, reasons: readonly LostReason[]): {
  lost_reason: string
  lost_reason_id: number | null
  lost_note: string | null
  competitor: string | null
  lost_at: string
} {
  const row = findReason(reasons, form.label)
  return {
    lost_reason: form.label.trim(),
    lost_reason_id: row && row.reason_id > 0 ? row.reason_id : null,
    lost_note: form.note.trim() || null,
    competitor: needsCompetitor(reasons, form.label) ? (form.competitor.trim() || null) : null,
    lost_at: form.lostAt,
  }
}

/**
 * 사유를 기다리는 건인가 — **끝났는데 사유가 비어 있다**.
 * 자동 실주가 넣은 「유효기간 만료」는 사유로 세지 않는다(그것은 사유가 아니다).
 */
export function isReasonPending(row: {
  lost_reason?: string | null
  fail_reason?: string | null
  lost_reason_id?: number | null
}): boolean {
  if (row.lost_reason_id != null) return false
  const text = (row.lost_reason ?? row.fail_reason ?? '').trim()
  if (!text) return true
  return text === NOT_A_REASON
}

/** 목록·카드에 보여 줄 사유 글자 — 사유가 없으면 「사유 대기」 글자다. */
export function reasonLabelOf(row: {
  lost_reason?: string | null
  fail_reason?: string | null
  lost_reason_id?: number | null
  competitor?: string | null
}, reasons: readonly LostReason[] = []): string {
  if (isReasonPending(row)) return PENDING_LABEL
  if (row.lost_reason_id != null) {
    const byId = reasons.find(r => r.reason_id === row.lost_reason_id)
    if (byId) return row.competitor ? `${byId.label} · ${row.competitor}` : byId.label
  }
  const text = (row.lost_reason ?? row.fail_reason ?? '').trim()
  return row.competitor ? `${text} · ${row.competitor}` : text
}

/**
 * ── **저장을 막는다** — 기준일 뒤 건은 사유 없이 못 넘어간다 (2026-12-03) ────
 *
 * `lostBlockedReason` 은 「창에서 고르고 있을 때」의 규칙이다. 이것은 그 위에
 * **기준일**을 얹은 것이다(lib/lostReasonPolicy.ts) —
 *
 *   ① 종전 규칙을 먼저 본다(사유·설명·경쟁사·실주일).
 *   ② 기준일 뒤 건인데 **표에 있는 사유가 안 붙었으면** 막는다.
 *      표가 아직 없는 DB(reason_id 가 모두 0)에서는 글자만으로 넘어간다 —
 *      적용 전에 일을 막지 않는다.
 *
 * ⚠ **왜 라우트가 아니라 여기인가** — 2026-12-03 의 까닭은 이것이었다:
 *   실주를 적는 길 넷(견적 상태 바꾸기·포캐스트 실주·칸반·상세 모달)이
 *   **브라우저에서 직접 썼고**, 그 사이에 라우트가 없어서 400 을 둘 자리가 없었다.
 *   그래서 그 넷이 **함께 쓰는 이 함수**를 문턱으로 삼았다.
 *
 * ── **2026-12-04 — 네 길이 다 라우트 뒤로 갔다** ────────────────────────
 *   포캐스트 쪽 셋 → `/api/opportunity`      (보안 2-1 ①)
 *   견적 상태 바꾸기 → `/api/quote-status`   (보안 2-1 ②)
 *
 *   그래서 이 함수는 더 이상 **유일한** 문턱이 아니다 — 창과 라우트가 **같은
 *   함수**를 본다. 창은 사람이 고르는 동안 알려 주고, 라우트는 **보낸 요청을**
 *   본다(창을 거치지 않은 요청도 막힌다). 둘로 갈리면 한쪽이 느슨해지므로
 *   판정은 계속 여기 하나다.
 *
 *   ⚠ 다만 견적 쪽 문턱은 **아직 전면이 아니다**. `app/sales/page.tsx`(실적 현황)
 *     에 사유 고르는 창이 없어서, 켜면 기준일 뒤 견적을 그 화면에서 실패로 못
 *     바꾼다. `app/api/quote-status/route.ts` 의 `ENFORCE_HERE` 가 그 스위치다.
 *
 *   서버 쪽 길 둘(`/api/lost-gate` · `/api/auto-fail`)은 각자 제 자리에서 다시 본다.
 */
export function lostSaveBlocked(
  form: LostForm,
  reasons: readonly LostReason[],
  when: { expiry?: string | null; changingNow?: boolean } = { changingNow: true },
  now?: string | number | Date,
): string | null {
  const basic = lostBlockedReason(form, reasons)
  if (basic) return basic
  if (!enforcedFor(when, now)) return null
  // 표가 아직 없으면(모든 reason_id 가 0) 글자만으로 넘어간다.
  const hasTable = reasons.some(r => r.reason_id > 0)
  if (!hasTable) return null
  return lostPatch(form, reasons).lost_reason_id == null ? REASON_REQUIRED : null
}
