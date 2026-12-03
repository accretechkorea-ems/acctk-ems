// 명함 **소유자(명함 주인) 옮기기** — 고른 줄, 또는 가져오기 묶음 통째로 (2026-12-01).
//
// ── 왜 이 길이 필요한가 ──────────────────────────────────────────────────
//   남의 명함을 대신 담는 일이 잦다(비서가 임원 것을, 전시회 뒤 한 사람이 묶음을 통째로).
//   담은 사람과 주인이 다른 건을 **주인 쪽으로** 돌려놓는 자리다.
//
//   누가 — **super_admin 뿐**(2026-12-02, lib/businessCardBulk.ts canChangeCardOwner).
//     주인을 옮기는 일은 남의 인맥을 제 것으로 끌어오는 길이기도 하다 — 집계가 곧
//     실적이라서 그 길은 한 사람 손에만 둔다. 전에는 주인·등록자·admin 셋이었다.
//   **화면이 보낸 목록을 믿지 않는다** — 받은 id 를 다시 읽어 한 줄씩 판정하고, 권한 밖인
//   줄은 조용히 빼고 그 수를 돌려준다(skipped). 지우기 라우트와 같은 태도다.
//
// ── 칸이 아직 없으면 ─────────────────────────────────────────────────────
//   503 으로 **무엇을 돌려야 하는지** 말해 준다(db/cards_owner_20261201.sql).
//   화면은 그 문구를 그대로 띄우고, 「명함 주인」 고르기도 숨긴다.
//
// ── 왜 라우트인가 ────────────────────────────────────────────────────────
//   business_cards 에는 authenticated 쓰기 정책이 없다. 쓰는 길은 service role 뿐이다.

import { NextResponse } from 'next/server'
import { adminClient, loadCaller } from '@/lib/apiCaller'
import { EVENT_OWNER, canChangeCardOwner, isBatchId } from '@/lib/businessCardBulk'
import { ownerColumnMissing } from '@/lib/businessCard'
import { teamDivisionFor, teamDivisionReader } from '@/lib/cardRegistrar'

const supabaseAdmin = adminClient()
const TAG = 'cards-owner'
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

/** 칸이 아직 없을 때 화면에 그대로 뜨는 말. */
export const OWNER_SCHEMA_MESSAGE =
  '명함 주인 칸이 아직 없습니다 — db/cards_owner_20261201.sql 을 먼저 적용해 주세요'

/** 한 번에 받는 수 — 화면의 전체 선택이 이보다 많으면 나눠 보낸다. */
const MAX_IDS = 500

export async function POST(req: Request) {
  const { error: authErr, caller } = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (authErr) return authErr
  // 여기서 한 번 더 — 화면이 단추를 숨기는 것으로 끝내지 않는다.
  if (!canChangeCardOwner(caller)) return bad('명함 주인을 옮길 수 있는 사람이 아닙니다', 403)

  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body) return bad('요청을 읽지 못했습니다')

  const owner = Number(body.owner_engineer_id)
  if (!Number.isInteger(owner) || owner <= 0) return bad('명함 주인을 고르지 않았습니다')

  const batchId = String(body.import_batch_id ?? '')
  const ids = Array.isArray(body.card_ids)
    ? body.card_ids.map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, MAX_IDS)
    : []
  if (!isBatchId(batchId) && ids.length === 0) return bad('옮길 명함을 고르지 않았습니다')

  // 그 사람이 지금 있는 사람인가 — 없는 번호로 주인을 적으면 목록에서 아무에게도 안 잡힌다.
  const { data: who, error: whoErr } = await supabaseAdmin
    .from('engineers').select('engineer_id, name').eq('engineer_id', owner).maybeSingle()
  if (whoErr || !who) return bad('그 사람을 찾지 못했습니다')

  let q = supabaseAdmin
    .from('business_cards')
    .select('card_id, name, engineer_id, owner_engineer_id')
    .is('deleted_at', null)
  q = isBatchId(batchId) ? q.eq('import_batch_id', batchId) : q.in('card_id', ids)

  const { data: rows, error: readErr } = await q
  if (readErr) {
    if (ownerColumnMissing(readErr)) return NextResponse.json({ error: OWNER_SCHEMA_MESSAGE }, { status: 503 })
    console.error(`[${TAG}] read failed`, readErr)
    return NextResponse.json({ error: '명함을 읽지 못했습니다' }, { status: 500 })
  }

  const mine = (rows ?? []).filter(() => canChangeCardOwner(caller))
  const skipped = (rows ?? []).length - mine.length
  const targets = mine.map(r => Number(r.card_id))
  if (targets.length === 0) return NextResponse.json({ ok: true, moved: 0, skipped })

  /**
   * **사업부는 주인을 따라간다** (2026-12-03).
   *
   *   전에는 주인만 옮기고 `division` 은 그대로 뒀다. 그래서 반도체(SEM) 사람에게
   *   옮긴 명함이 계측 사업부에 남아 있었다 — 그 사람의 명함첩에서는 보이지 않는다.
   *   판정은 `lib/cardRegistrar.ts` 하나가 한다(담을 때·승인할 때와 같은 함수).
   *
   * ⚠ 주인의 팀이 **전사(ALL)** 이거나 팀이 없으면 **손대지 않는다** — 그 사람의
   *   사업부는 한쪽이 아니므로, 지금 적혀 있는 값이 더 많이 안다.
   */
  const nextDivision = await teamDivisionFor(teamDivisionReader(supabaseAdmin), owner)
  const { error } = await supabaseAdmin
    .from('business_cards')
    .update({
      owner_engineer_id: owner,
      ...(nextDivision ? { division: nextDivision } : {}),
      updated_at: new Date().toISOString(),
    })
    .in('card_id', targets)
  if (error) {
    if (ownerColumnMissing(error)) return NextResponse.json({ error: OWNER_SCHEMA_MESSAGE }, { status: 503 })
    console.error(`[${TAG}] update failed`, error)
    return NextResponse.json({ error: '주인을 옮기지 못했습니다' }, { status: 500 })
  }

  // 자국 — 줄마다 한 줄. 실패해도 옮긴 일은 되돌리지 않는다(기록이 일을 막지 않는다).
  const now = new Date().toISOString()
  const { error: evErr } = await supabaseAdmin.from('business_card_events').insert(
    mine.map(r => ({
      card_id: Number(r.card_id), event_type: EVENT_OWNER, occurred_at: now,
      actor_engineer_id: caller.engineer_id,
      payload: { before: r.owner_engineer_id ?? r.engineer_id ?? null, after: owner, to: who.name ?? null },
    })),
  )
  if (evErr && evErr.code !== '42P01' && evErr.code !== 'PGRST205') {
    console.error(`[${TAG}] 자국을 남기지 못했다`, { code: evErr.code })
  }

  console.log(`[${TAG}] move`, { moved: targets.length, skipped, owner, division: nextDivision, by: caller.email })
  return NextResponse.json({ ok: true, moved: targets.length, skipped })
}
