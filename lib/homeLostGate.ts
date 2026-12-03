/**
 * 홈 **만료 건 처리** — 무엇이 대상이고, 무엇을 받아야 저장되나 (2026-12-03).
 *
 * ── 왜 홈을 덮는가 ────────────────────────────────────────────────────────
 *   `docs/analytics-data-20261203.md`: `quotes.lost_reason_id` 가 238건 중 **2건**,
 *   `competitor` 는 **0%** 다. 목록에 「사유 대기」를 한 줄 적어 두는 것으로는 아무도
 *   적지 않았다. 그래서 **홈을 덮는다** — 사람이 아침에 한 번 지나가는 자리다.
 *
 *   다른 화면은 **그대로 쓴다.** 막는 것은 홈 하나다(견적을 써야 하는 사람이 사유
 *   때문에 일을 못 하면 안 된다). 그리고 기준일(2026-12-04) **뒤에 만료·실주되는
 *   건만** 받는다 — lib/lostReasonPolicy.ts.
 *
 * ── 세 갈래 ──────────────────────────────────────────────────────────────
 *   ⓐ `opp`   포캐스트 마감일(expected_close)이 지났는데 아직 **진행 중**이다
 *   ⓑ `quote` 견적 유효기간이 지났는데 아직 **'견적중'** 이다
 *   ⓒ `lost`  **실주인데 사유(lost_reason_id)가 비어 있다**
 *
 *   ⓑ 가 「만료·사유 대기」다 — **새 상태값을 만들지 않았다.** 자동 만료
 *   (/api/auto-fail)가 기준일 뒤 건을 '실패' 로 바꾸지 **않고** '견적중' 으로 두므로,
 *   「유효기간 지남 + 견적중」이 그 자리에 그대로 선다(DB 를 건드리지 않는 길이다).
 *
 * ── 이어진 것은 한 줄 ────────────────────────────────────────────────────
 *   견적에 `opportunity_id` 가 있으면 그 포캐스트와 **한 줄**로 묶는다. 둘을 따로
 *   물으면 같은 일을 두 번 처리하게 된다(mergeLinked).
 *
 * ── 사람이 고르는 두 가지 ────────────────────────────────────────────────
 *   「실주」    사유 **필수** · 경쟁사·메모는 사유가 요구할 때만(lib/lostReason.ts)
 *   「진행 중 — 연장」 새 마감일/유효기간 **필수** + 연장 사유 **필수**
 *
 * ※ 순수 함수만 둔다. DB·화면을 모른다.
 */

import { enforcedDate, enforcedFor } from '@/lib/lostReasonPolicy'
import { lostBlockedReason, type LostForm, type LostReason } from '@/lib/lostReason'

/** 그 줄이 어느 갈래인가. */
export type GateKind = 'opp' | 'quote' | 'lost'

/** 홈이 덮고 물어보는 한 줄. */
export type GateRow = {
  /** 줄을 가리키는 열쇠 — 갈래와 번호. */
  kind: GateKind
  /** 포캐스트 번호(ⓐ·이어진 ⓑ). */
  opportunityId?: number | null
  /** 견적 번호(ⓑ·ⓒ 중 견적 쪽). */
  quoteId?: number | null
  /** 보여 줄 이름 — 포캐스트 제목 또는 견적번호. */
  title: string
  /** 고객사 이름(있으면). */
  company?: string | null
  /** 금액(원). */
  amount?: number | null
  /** 지난 날 — 마감일 또는 유효기간. 'YYYY-MM-DD'. */
  expiry: string
  /** 담당자. */
  engineerId: number | null
}

/** 사람이 그 줄에 적은 값. */
export type GateAnswer =
  | { what: 'lost'; lost: LostForm }
  | { what: 'extend'; until: string; note: string }

export const GATE_TITLE = '만료된 건을 정리해 주세요'
export const GATE_NOTE =
  '아래 건은 기한이 지났습니다. 실주 사유를 적거나 기한을 연장해야 홈이 열립니다 — 다른 화면은 그대로 쓸 수 있습니다.'
export const LOST_LABEL = '실주'
export const EXTEND_LABEL = '진행 중 — 연장'
export const EXTEND_NOTE_PLACEHOLDER = '왜 더 가는지 한 줄 (예: 고객 예산 확정 대기)'

/** 하단 「남은 N / M」. */
export const remainLabel = (done: number, total: number): string => `남은 ${Math.max(0, total - done)} / ${total}`

/** 줄 머리에 적는 갈래 글자. */
export const KIND_LABEL: Readonly<Record<GateKind, string>> = {
  opp: '포캐스트 마감 지남',
  quote: '견적 유효기간 지남',
  lost: '실주 — 사유 없음',
}

/** 그 줄에 「연장」을 고를 수 있나 — 이미 실주로 처리된 건(ⓒ)은 연장할 것이 없다. */
export const canExtend = (kind: GateKind): boolean => kind !== 'lost'

/**
 * 그 줄이 **강제 대상**인가 — 기준일 뒤에 만료된 건만.
 *
 * ⓒ(이미 실주인데 사유가 없다)는 **실주한 날**이 아니라 그 건의 만료일로 가린다.
 * 실주 처리 시각(`lost_at`)이 있으면 그것을 쓴다 — 그쪽이 「언제 실주됐나」다.
 */
export function inGate(row: {
  kind: GateKind
  expiry?: string | null
  lostAt?: string | null
}): boolean {
  if (row.kind === 'lost') return enforcedDate(row.lostAt ?? row.expiry)
  return enforcedFor({ expiry: row.expiry })
}

/**
 * **이어진 것은 한 줄로.** 견적이 포캐스트를 가리키면 그 포캐스트 줄에 합친다.
 *
 * 합칠 때 남는 줄은 **포캐스트 쪽**이다(단계를 바꾸는 쪽이 그쪽이다). 견적 번호를
 * 함께 들고 있어, 저장할 때 둘을 한 번에 바꾼다.
 */
export function mergeLinked(rows: readonly GateRow[]): GateRow[] {
  const byOpp = new Map<number, GateRow>()
  const out: GateRow[] = []
  for (const r of rows) {
    if (r.kind === 'opp' && r.opportunityId != null) byOpp.set(r.opportunityId, r)
  }
  for (const r of rows) {
    if (r.kind === 'opp') { out.push(r); continue }
    const oppId = Number(r.opportunityId ?? 0)
    const parent = oppId > 0 ? byOpp.get(oppId) : undefined
    if (parent) {
      // 그 포캐스트 줄이 견적 번호를 함께 든다 — 저장은 한 번이다.
      parent.quoteId = parent.quoteId ?? r.quoteId ?? null
      continue
    }
    out.push(r)
  }
  return out
}

/** 줄을 가리키는 글자 열쇠 — 화면이 Map 에 쓴다. */
export const gateKey = (r: GateRow): string =>
  `${r.kind}:${r.opportunityId ?? '-'}:${r.quoteId ?? '-'}`

/**
 * 저장을 막는 까닭 **한 가지**. 없으면 null.
 *
 * 실주는 종전 규칙을 그대로 쓴다(`lostBlockedReason` — 사유·설명·경쟁사·실주일).
 * 연장은 **날짜와 사유 둘 다** 받는다 — 날짜만 밀면 왜 미뤘는지가 남지 않는다.
 */
export function gateBlockedReason(
  answer: GateAnswer,
  reasons: readonly LostReason[],
  today: string,
): string | null {
  if (answer.what === 'lost') return lostBlockedReason(answer.lost, reasons)
  const until = String(answer.until ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) return '새 기한을 고르세요'
  if (until <= today) return '새 기한은 오늘보다 뒤여야 합니다'
  if (!String(answer.note ?? '').trim()) return '연장 사유를 적어주세요'
  return null
}

/** 그 줄을 처리했나 — 화면이 ✓ 를 그리는 자리. */
export const isDone = (done: ReadonlySet<string>, r: GateRow): boolean => done.has(gateKey(r))

/** 전부 처리됐나 — 그때 창이 닫힌다. */
export const allDone = (done: ReadonlySet<string>, rows: readonly GateRow[]): boolean =>
  rows.length > 0 && rows.every(r => isDone(done, r))
