/**
 * 포캐스트 쓰기의 **규칙 한 곳** (2026-12-04, 보안 2-1 ①).
 *
 * 화면과 라우트가 **같은 함수**를 쓴다 — 둘로 갈리면 한쪽이 느슨해진다.
 * 2026-12-03 에 실주 사유를 필수로 만들 때 그 벽에 부딪혔다: 쓰기가 브라우저에 있어
 * 라우트가 없었고, 권한 판정도 화면에만 있었다(콘솔에서 남의 건을 바꿀 수 있었다).
 *
 * ※ 순수 모듈이다 — 조회도 화면도 모른다.
 */

/** 라우트가 받는 칸 — **흰 목록**이다. 여기 없는 칸은 보내도 버린다. */
export const OPP_FIELDS = [
  'title', 'stage', 'expected_amount', 'expected_close',
  'kind', 'business', 'memo', 'request_note', 'source_kind',
  'partner_id', 'partner_contact_id',
] as const

export type OppField = (typeof OPP_FIELDS)[number]

/** 권한 밖일 때 돌려주는 말. 화면이 그대로 띄운다. */
export const OPP_NOT_MINE = '담당자 본인만 바꿀 수 있습니다'

/**
 * 그 줄을 **쓸 수 있는** 사람인가 — 담당자 본인 또는 super_admin.
 *
 * ⚠ `me` 가 없으면(로그인 계정에 engineer 줄이 없다) **아무것도 못 쓴다**.
 *   모르는 사람을 담당자로 보지 않는다(fail-closed).
 */
export function canWriteOpportunity(
  actor: { me: number | null; superAdmin: boolean },
  row: { engineer_id?: number | null } | null | undefined,
): boolean {
  if (!row) return false
  if (actor.superAdmin) return true
  const me = Number(actor.me ?? 0)
  return me > 0 && Number(row.engineer_id ?? 0) === me
}

/**
 * 보낸 값에서 **흰 목록의 칸만** 꺼낸다.
 *
 * 빈 글자는 null 로 떨어뜨린다(날짜·숫자 칸에 `''` 가 들어가면 DB 가 거절한다).
 * 숫자 칸은 숫자로 맞춘다 — 화면이 글자로 보내는 일이 흔하다.
 */
export function pickOppFields(patch: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!patch || typeof patch !== 'object') return out
  const NUM = new Set(['expected_amount', 'partner_id', 'partner_contact_id'])
  for (const f of OPP_FIELDS) {
    const raw = (patch as Record<string, unknown>)[f]
    if (raw === undefined) continue
    if (raw === null) { out[f] = null; continue }
    const s = String(raw).trim()
    if (s === '') { out[f] = null; continue }
    out[f] = NUM.has(f) ? (Number.isFinite(Number(s)) ? Number(s) : null) : s
  }
  return out
}
