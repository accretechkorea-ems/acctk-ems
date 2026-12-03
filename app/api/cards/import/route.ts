// 명함 **검토 대기**를 다룬다 — 승인·건너뛰기·버리기 (2026-11-25).
//
// ── 왜 ───────────────────────────────────────────────────────────────────
//   여러 장 등록이 읽은 줄은 `status='draft'` 로 담긴다. 목록·검색·엑셀에 나오지 않고,
//   담당자가 쪽 이미지와 대조해 **승인**해야 `active` 가 된다.
//
// ── 무엇을 하나 ──────────────────────────────────────────────────────────
//   list     — 그 묶음(또는 본인)의 대기 줄을 읽는다. 검토 화면이 연다.
//   approve  — 고친 값을 저장하고 status 를 active 로. 사건 card_approved.
//   skip     — 그 draft 를 **지운다**(사건 card_skipped 를 먼저 남긴다).
//   discard  — 그 묶음의 대기 줄을 통째로 버린다(목록 띠의 「버리기」).
//   create_draft — 합침을 푼 면을 **제 줄로** 세운다(2026-11-30). 그 면의 원본을 받는다.
//
// ── 누가 ─────────────────────────────────────────────────────────────────
//   **제가 읽은 줄만** 만진다(engineer_id). 남의 검토 대기에는 손대지 않는다 —
//   화면이 보낸 id 를 믿지 않고 라우트가 다시 읽어 확인한다.
//
// ── 표가 아직 없을 때 ────────────────────────────────────────────────────
//   status 칸이 없으면(db/business_cards_draft_20261125.sql 전) 503 으로
//   **무엇을 돌려야 하는지** 말해 준다. 화면이 그 문구를 그대로 띄운다.

import { NextResponse } from 'next/server'
import { adminClient, loadCaller } from '@/lib/apiCaller'
import { CARD_FIELDS, EN_FIELDS, FIELD_MAX, MEMO_MAX, cardBlockedReason } from '@/lib/businessCard'
import { BULK_METHOD, isBatchId } from '@/lib/businessCardBulk'
import {
  APPROVE_CHUNK, EVENT_APPROVED, EVENT_SKIPPED, STATUS_ACTIVE, STATUS_DRAFT,
  splitForApprove,
} from '@/lib/cardReview'
import { registrarFill, teamDivisionReader } from '@/lib/cardRegistrar'
import { findDup, ownerCards, type DupCard } from '@/lib/cardDupScope'

const supabaseAdmin = adminClient()
const TAG = 'cards-import'
/** 한 번에 다시 세어 줄 쪽 수 — 500쪽 묶음을 한 번에 받는다. */
const MAX_DUP_CHECK = 500
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

export const SCHEMA_MESSAGE =
  '검토 대기를 쓰려면 db/business_cards_draft_20261125.sql 을 먼저 적용해야 합니다'

/** 그 오류가 「status 칸이 아직 없다」인가. */
const missingStatus = (err: { code?: string | null } | null) =>
  err != null && (err.code === '42703' || err.code === 'PGRST204' || err.code === 'PGRST205')

/** 영문 칸이 표에 있나 — 없으면 빼고 쓴다. */
let enKnown: boolean | null = null
async function hasEn(): Promise<boolean> {
  if (enKnown != null) return enKnown
  const { error } = await supabaseAdmin.from('business_cards').select('name_en').limit(1)
  enKnown = !missingStatus(error)
  return enKnown
}

/** 화면이 보낸 값 중 **표의 칸만**, 길이를 맞춰서. */
async function pickFields(patch: unknown): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {}
  if (!patch || typeof patch !== 'object') return out
  const en = await hasEn()
  for (const f of CARD_FIELDS) {
    if (!en && (EN_FIELDS as readonly string[]).includes(f)) continue
    const raw = (patch as Record<string, unknown>)[f]
    if (raw === undefined) continue
    const max = f === 'memo' ? MEMO_MAX : FIELD_MAX
    const s = String(raw ?? '').trim().slice(0, max)
    out[f] = s || null
  }
  return out
}

export async function POST(req: Request) {
  const { error: authErr, caller } = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (authErr) return authErr

  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body) return bad('요청을 읽지 못했습니다')
  const action = String(body.action ?? '')
  /** 팀 사업부를 읽는 길 — 한 요청 안에서 같은 사람은 한 번만 묻는다. */
  const divisionReader = teamDivisionReader(supabaseAdmin)

  /** 그 줄이 **내 검토 대기**인가 — 아니면 손대지 않는다. */
  const myDraft = async (cardId: number) => {
    const { data, error } = await supabaseAdmin
      .from('business_cards')
      .select('card_id, name, engineer_id, status, import_batch_id, division')
      .eq('card_id', cardId).maybeSingle()
    if (error) return { row: null, schema: missingStatus(error) }
    if (!data) return { row: null, schema: false }
    if (data.status !== STATUS_DRAFT) return { row: null, schema: false }
    if (Number(data.engineer_id ?? 0) !== Number(caller.engineer_id)) return { row: null, schema: false }
    return { row: data, schema: false }
  }

  /**
   * 자국 — **여러 줄을 한 번에**. 실패해도 일을 되돌리지 않는다.
   *
   * ⚠ 전에는 승인 400건에 `for … await logEvent` 로 **400번** 넣었다(요청 하나가
   *   몇십 초가 된 까닭의 절반이다). insert 는 배열을 받는다 — 한 번이면 된다.
   */
  const logEvents = async (
    list: readonly { cardId: number; type: string; payload: Record<string, unknown> }[],
  ) => {
    if (list.length === 0) return
    const now = new Date().toISOString()
    const { error } = await supabaseAdmin.from('business_card_events').insert(list.map(e => ({
      card_id: e.cardId, event_type: e.type, occurred_at: now,
      actor_engineer_id: caller.engineer_id, payload: e.payload,
    })))
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      console.error(`[${TAG}] 자국을 남기지 못했다`, { 건수: list.length, code: error.code })
    }
  }
  /** 한 줄짜리 — 위를 그대로 쓴다. */
  const logEvent = (cardId: number, type: string, payload: Record<string, unknown>) =>
    logEvents([{ cardId, type, payload }])

  // ── 대기 줄 읽기 ───────────────────────────────────────────────────────
  if (action === 'list') {
    const batchId = String(body.import_batch_id ?? '')
    let q = supabaseAdmin
      .from('business_cards')
      .select('*')
      .eq('status', STATUS_DRAFT)
      .eq('engineer_id', caller.engineer_id)
      .is('deleted_at', null)
      .order('import_page', { ascending: true })
    if (isBatchId(batchId)) q = q.eq('import_batch_id', batchId)
    const { data, error } = await q
    if (error) {
      if (missingStatus(error)) return NextResponse.json({ error: SCHEMA_MESSAGE }, { status: 503 })
      console.error(`[${TAG}] list failed`, error)
      return NextResponse.json({ error: '검토 대기를 읽지 못했습니다' }, { status: 500 })
    }
    return NextResponse.json({ ok: true, rows: data ?? [] })
  }

  /**
   * ── **중복 다시 세기** — 주인을 바꿨다 (2026-12-03) ──────────────────────
   *
   * ── 왜 ──────────────────────────────────────────────────────────────────
   *   중복은 **그 명함의 주인 안에서만** 본다(lib/cardDupScope.ts). 그러면 화면의
   *   「명함 주인」 드롭다운을 바꾸는 순간 **판정이 달라진다** — 권재원의 명함첩에
   *   있던 사람이 박반도의 명함첩에는 없을 수 있다. 읽기를 다시 돌릴 수는 없으므로
   *   (돈이 든다) 화면이 들고 있는 **열쇠만**(휴대폰·이메일) 보내 다시 묻는다.
   *
   * ── 무엇을 돌려주나 ─────────────────────────────────────────────────────
   *   보낸 쪽 가운데 **그 주인의 명함첩에 이미 있는 것**만 — 쪽·명함 번호·이름·등록일.
   *   돌아오지 않은 쪽은 중복이 아니다(화면이 대기로 올린다).
   *
   * ⚠ 읽은 글자는 받지 않는다 — **휴대폰·이메일만** 본다(samePerson 이 보는 것이 그것뿐).
   */
  if (action === 'dup_check') {
    const owner = Number(body.owner_engineer_id) || Number(caller.engineer_id) || 0
    const people = Array.isArray(body.people) ? body.people.slice(0, MAX_DUP_CHECK) : []
    if (people.length === 0) return NextResponse.json({ ok: true, hits: [] })

    let list: DupCard[]
    try {
      list = await ownerCards(supabaseAdmin, owner, { activeOnly: true })
    } catch (err) {
      if (missingStatus(err as { code?: string })) {
        return NextResponse.json({ error: SCHEMA_MESSAGE }, { status: 503 })
      }
      console.error(`[${TAG}] dup_check failed`, { owner, code: (err as { code?: string })?.code })
      return NextResponse.json({ error: '명함첩을 읽지 못했습니다' }, { status: 500 })
    }

    const hits: { page: number; card_id: number; name: string | null; registered_at: string | null }[] = []
    for (const raw of people) {
      const one = raw as { page?: unknown; mobile?: unknown; email?: unknown }
      const page = Number(one.page)
      if (!Number.isInteger(page) || page < 0) continue
      const got = findDup(list, {
        mobile: one.mobile == null ? null : String(one.mobile),
        email: one.email == null ? null : String(one.email),
      })
      if (got) hits.push({ page, card_id: got.card_id, name: got.name, registered_at: got.registered_at })
    }
    return NextResponse.json({ ok: true, hits, owner })
  }

  // ── 떼어 낸 면을 **제 줄로** 세운다 (2026-11-30) ───────────────────────
  //
  //   읽을 때 뒷면으로 합쳐진 면은 제 draft 줄이 없다 — 값이 앞 명함으로 들어갔기
  //   때문이다. 검토 화면에서 그 합침을 풀면 그 면이 **홀로 서야** 하는데, 세울 줄이
  //   없어 승인할 수 없었다. 이 길이 그 줄을 만든다: 화면이 들고 있던 **그 면의 원본**
  //   으로 draft 한 줄을 담는다(status=draft 이므로 명함첩에는 아직 나오지 않는다).
  //
  //   ⚠ 같은 쪽을 두 번 떼어도 줄이 둘이 되지 않는다 — 그 묶음·그 쪽의 대기 줄이
  //     이미 있으면 그것을 돌려준다.
  if (action === 'create_draft') {
    const batchId = String(body.import_batch_id ?? '')
    const page = Number(body.import_page)
    if (!isBatchId(batchId)) return bad('가져오기 묶음을 찾지 못했습니다')
    if (!Number.isInteger(page) || page < 0) return bad('쪽을 찾지 못했습니다')

    const { data: had, error: hadErr } = await supabaseAdmin
      .from('business_cards')
      .select('card_id')
      .eq('status', STATUS_DRAFT)
      .eq('engineer_id', caller.engineer_id)
      .eq('import_batch_id', batchId)
      .eq('import_page', page)
      .is('deleted_at', null)
      .maybeSingle()
    if (hadErr && missingStatus(hadErr)) return NextResponse.json({ error: SCHEMA_MESSAGE }, { status: 503 })
    if (had?.card_id) return NextResponse.json({ ok: true, card_id: had.card_id })

    const fields = await pickFields(body.patch)
    const name = String(fields.name ?? '').trim()
    if (!name) return bad('이름을 적어주세요')
    /**
     * ⚠ **2026-12-03 — 여기가 「등록자가 비고 사업부가 계측」의 자리였다.**
     *   전에는 `engineer_id` 하나만 적었다. `registered_name`·`registered_team`·
     *   `registered_div` 는 null 이 되고(목록의 등록자 칸이 `-` 가 된다), `division`
     *   과 `input_method` 는 DB 기본값(`계측`·`manual`)이 됐다. 400쪽 묶음에서 이
     *   길로 올라온 **4건만** 그랬다 — 담는 길이 둘인데 적는 칸이 달랐기 때문이다.
     *   이제 담는 길과 승인하는 길이 lib/cardRegistrar.ts **하나**를 지난다.
     */
    const fill = await registrarFill(divisionReader, caller, {
      ownerEngineerId: Number(body.owner_engineer_id) || null,
      clientDivision: body.division,
      inputMethod: BULK_METHOD,
    })
    if ('error' in fill) return bad(fill.error)
    const insert: Record<string, unknown> = {
      ...fields,
      status: STATUS_DRAFT,
      import_batch_id: batchId,
      import_page: page,
      ...fill.fill,
    }
    const { data, error } = await supabaseAdmin
      .from('business_cards').insert(insert).select('card_id').maybeSingle()
    if (error) {
      if (missingStatus(error)) return NextResponse.json({ error: SCHEMA_MESSAGE }, { status: 503 })
      console.error(`[${TAG}] create_draft failed`, { page, code: error.code })
      return NextResponse.json({ error: '그 면을 세우지 못했습니다' }, { status: 500 })
    }
    return NextResponse.json({ ok: true, card_id: data?.card_id ?? null })
  }

  // ── 승인 — 고친 값 + status=active ────────────────────────────────────
  if (action === 'approve') {
    const cardId = Number(body.card_id)
    if (!Number.isInteger(cardId) || cardId <= 0) return bad('명함을 찾지 못했습니다')
    const { row, schema } = await myDraft(cardId)
    if (schema) return NextResponse.json({ error: SCHEMA_MESSAGE }, { status: 503 })
    if (!row) return bad('내 검토 대기가 아닙니다', 403)

    const fields = await pickFields(body.patch)
    const name = fields.name ?? String(row.name ?? '')
    const blocked = cardBlockedReason({ name, memo: fields.memo ?? '' })
    if (blocked) return bad(blocked)

    /**
     * 승인하는 순간 **등록자 네 칸을 다시 적는다** (2026-12-03).
     *   그 줄은 이미 「내 검토 대기」로 확인했으므로(myDraft) 등록자는 나다. 담을 때
     *   비어 있었더라도 여기서 채워진다 — **등록자가 빈 active 줄은 생길 수 없다.**
     *   사업부는 **그 줄의 값을 그대로 둔다**(rowDivision) — 담을 때 정한 것을
     *   승인이 덮어쓰면 사람이 고른 사업부가 사라진다.
     */
    const fill = await registrarFill(divisionReader, caller, { rowDivision: row.division })
    if ('error' in fill) return bad(fill.error)
    const patch: Record<string, unknown> = { ...fields, status: STATUS_ACTIVE, ...fill.fill }
    const { error } = await supabaseAdmin.from('business_cards').update(patch).eq('card_id', cardId)
    if (error) {
      console.error(`[${TAG}] approve failed`, { cardId, code: error.code })
      return NextResponse.json({ error: '등록하지 못했습니다' }, { status: 500 })
    }
    await logEvent(cardId, EVENT_APPROVED, { name })
    return NextResponse.json({ ok: true, card_id: cardId })
  }

  /**
   * ── **승인 취소** — 승인한 면을 다시 검토 대기로 (2026-12-03) ──────────
   *
   * ── 왜 필요한가 ────────────────────────────────────────────────────────
   *   255쪽 실측에서 읽지도 못한 면이 「승인」으로 찍혔다(그 버그는 화면에서 고쳤다).
   *   그때 **되돌릴 길이 아예 없었다** — 승인하면 명함첩에 들어가고, 검토 화면에서는
   *   그 줄을 「고칠 수 없습니다」로만 보여 줬다. 잘못 승인한 것을 사람이 되돌릴 수
   *   있어야 한다.
   *
   * ── 무엇을 되돌리나 ────────────────────────────────────────────────────
   *   `status` 를 active → draft 로만 바꾼다. **값은 그대로 둔다**(사람이 고친 값을
   *   지우지 않는다). 그 줄은 다시 검토 대기가 되어 목록·검색·엑셀에서 빠진다.
   *
   * ⚠ **내가 담은 이 묶음의 줄만** 되돌린다. 묶음 id 와 담은 사람을 함께 본다 —
   *   남의 명함이나 평소에 담은 명함을 이 길로 draft 로 만들 수 없다.
   */
  if (action === 'unapprove') {
    const cardId = Number(body.card_id)
    if (!Number.isInteger(cardId) || cardId <= 0) return bad('명함을 찾지 못했습니다')
    const batchId = String(body.import_batch_id ?? '')
    if (!isBatchId(batchId)) return bad('가져오기 묶음을 찾지 못했습니다')

    const { data, error } = await supabaseAdmin
      .from('business_cards')
      .update({ status: STATUS_DRAFT })
      .eq('card_id', cardId)
      .eq('import_batch_id', batchId)
      .eq('engineer_id', caller.engineer_id)
      .eq('status', STATUS_ACTIVE)
      .is('deleted_at', null)
      .select('card_id, name')
    if (error) {
      if (missingStatus(error)) return NextResponse.json({ error: SCHEMA_MESSAGE }, { status: 503 })
      console.error(`[${TAG}] unapprove failed`, { cardId, code: error.code })
      return NextResponse.json({ error: '되돌리지 못했습니다' }, { status: 500 })
    }
    if ((data ?? []).length === 0) return bad('되돌릴 승인을 찾지 못했습니다', 404)
    console.log(`[${TAG}] unapprove`, { cardId, by: caller.email })
    return NextResponse.json({ ok: true, card_id: cardId })
  }

  /**
   * ── **승인 전부 취소** — 이 묶음에서 내가 승인한 것 전부 (2026-12-03) ──
   * approve_all 의 짝이다. 묶음 밖은 건드리지 않는다.
   */
  if (action === 'unapprove_all') {
    const batchId = String(body.import_batch_id ?? '')
    if (!isBatchId(batchId)) return bad('가져오기 묶음을 찾지 못했습니다')
    const { data, error } = await supabaseAdmin
      .from('business_cards')
      .update({ status: STATUS_DRAFT })
      .eq('import_batch_id', batchId)
      .eq('engineer_id', caller.engineer_id)
      .eq('status', STATUS_ACTIVE)
      .is('deleted_at', null)
      .select('card_id')
    if (error) {
      if (missingStatus(error)) return NextResponse.json({ error: SCHEMA_MESSAGE }, { status: 503 })
      console.error(`[${TAG}] unapprove_all failed`, { code: error.code })
      return NextResponse.json({ error: '되돌리지 못했습니다' }, { status: 500 })
    }
    const ids = (data ?? []).map(r => r.card_id)
    console.log(`[${TAG}] unapprove_all`, { 건수: ids.length, by: caller.email })
    return NextResponse.json({ ok: true, reverted: ids.length, card_ids: ids })
  }

  /**
   * ── 대기 승인 — **묶어서, 그리고 다시 불러도 같게** (2026-12-03) ────────
   *
   * ── 전에는 ────────────────────────────────────────────────────────────
   *   `import_batch_id` 하나만 받아 **그 묶음의 대기 전부**를 승인했다. 두 가지가
   *   틀어졌다 —
   *     · 화면에서 **버린 줄**까지 되살아난다(그래서 화면은 버린 줄이 하나라도 있으면
   *       이 길을 못 쓰고 한 줄씩 400번 보냈다).
   *     · 자국 400줄을 `for … await` 로 **차례로** 넣어 요청 하나가 몇십 초였다.
   *       화면에는 아무 표시가 없었다.
   *
   * ── 이제 ──────────────────────────────────────────────────────────────
   *   화면이 **승인할 번호를 100개씩** 보낸다(card_ids). 무엇을 승인하는지 부르는
   *   쪽이 정하므로 버린 줄이 섞이지 않고, 묶음마다 끝나므로 진행을 셀 수 있다.
   *   자국은 **한 번에** 넣는다(400줄 400번 → 묶음마다 한 번).
   *
   * ── 두 번 와도 같다 ──────────────────────────────────────────────────
   *   고르는 조건이 `status = draft` 다. 이미 승인된 번호는 `already` 로 세어 돌려주고
   *   아무것도 바꾸지 않는다. 내 것이 아닌 번호는 `skipped` 다 — 조용히 빼고 수를 말한다.
   *
   * ⚠ `card_ids` 를 주지 않으면 **종전처럼 그 묶음의 대기 전부**다(되돌리기의 짝).
   */
  if (action === 'approve_all') {
    const batchId = String(body.import_batch_id ?? '')
    if (!isBatchId(batchId)) return bad('가져오기 묶음을 찾지 못했습니다')
    const asked = Array.isArray(body.card_ids)
      ? body.card_ids.map(Number).filter(n => Number.isInteger(n) && n > 0)
      : null
    if (asked && asked.length > APPROVE_CHUNK) {
      return bad(`한 번에 ${APPROVE_CHUNK}건까지 보낼 수 있습니다`)
    }

    // 그 번호들이 **무엇인지** 먼저 읽는다 — 상태를 보고 갈라야 두 번 와도 같아진다.
    let q = supabaseAdmin
      .from('business_cards')
      .select('card_id, name, status, division')
      .eq('import_batch_id', batchId)
      .eq('engineer_id', caller.engineer_id)
      .is('deleted_at', null)
    q = asked ? q.in('card_id', asked) : q.eq('status', STATUS_DRAFT)
    const { data, error } = await q
    if (error) {
      if (missingStatus(error)) return NextResponse.json({ error: SCHEMA_MESSAGE }, { status: 503 })
      console.error(`[${TAG}] approve_all read failed`, { code: error.code })
      return NextResponse.json({ error: '검토 대기를 읽지 못했습니다' }, { status: 500 })
    }
    const rows = data ?? []
    /**
     * 가르는 규칙은 **순수 함수 하나**다(lib/cardReview.ts 의 splitForApprove).
     * 하네스가 그 함수를 두 번 돌려 「두 번 와도 같다」를 실제로 증명한다
     * (scripts/card-approve-all-check.js).
     */
    const asked2 = asked ?? rows.map(r => Number(r.card_id))
    const split = splitForApprove(asked2, rows)
    const draftIds = new Set(split.approve)
    const drafts = rows.filter(r => draftIds.has(Number(r.card_id)))
    const already = split.already.length
    const skipped = split.skipped.length

    if (drafts.length > 0) {
      const fill = await registrarFill(divisionReader, caller, {})
      if ('error' in fill) return bad(fill.error)
      /**
       * 사업부는 **줄마다 제 값을 지킨다** — 한 묶음 안에서도 다를 수 있다(전사 팀이
       * 담았거나 주인이 바뀐 경우). 그래서 사업부별로 갈라 적는다. 보통은 한 묶음이다.
       * `registered_div` 가 그 줄의 `division` 과 어긋나지 않게 하는 자리다.
       */
      const byDivision = new Map<string, number[]>()
      for (const r of drafts) {
        const key = String(r.division ?? '')
        const list = byDivision.get(key)
        if (list) list.push(Number(r.card_id))
        else byDivision.set(key, [Number(r.card_id)])
      }
      for (const [div, ids] of byDivision) {
        const one = await registrarFill(divisionReader, caller, { rowDivision: div })
        const patch = 'error' in one ? fill.fill : one.fill
        const { error: upErr } = await supabaseAdmin
          .from('business_cards')
          .update({ status: STATUS_ACTIVE, ...patch })
          .in('card_id', ids)
          .eq('status', STATUS_DRAFT)
        if (upErr) {
          console.error(`[${TAG}] approve_all failed`, { code: upErr.code })
          return NextResponse.json({ error: '등록하지 못했습니다' }, { status: 500 })
        }
      }
      // 자국 — **한 번에**. 실패해도 승인은 되돌리지 않는다(기록이 일을 막지 않는다).
      await logEvents(drafts.map(r => ({
        cardId: Number(r.card_id), type: EVENT_APPROVED, payload: { name: r.name, how: 'all' },
      })))
    }

    console.log(`[${TAG}] approve_all`, {
      건수: drafts.length, 이미: already, 빠짐: skipped, by: caller.email,
    })
    return NextResponse.json({
      ok: true,
      approved: drafts.length,
      already,
      skipped,
      card_ids: drafts.map(r => Number(r.card_id)),
    })
  }

  // ── 건너뛰기 — 그 draft 를 지운다 ─────────────────────────────────────
  if (action === 'skip') {
    const cardId = Number(body.card_id)
    if (!Number.isInteger(cardId) || cardId <= 0) return bad('명함을 찾지 못했습니다')
    const { row, schema } = await myDraft(cardId)
    if (schema) return NextResponse.json({ error: SCHEMA_MESSAGE }, { status: 503 })
    if (!row) return bad('내 검토 대기가 아닙니다', 403)

    // 자국을 **먼저** 남긴다 — 줄을 지우면 사건도 함께 사라진다(FK cascade).
    await logEvent(cardId, EVENT_SKIPPED, { name: row.name })
    const { error } = await supabaseAdmin.from('business_cards').delete().eq('card_id', cardId)
    if (error) {
      console.error(`[${TAG}] skip failed`, { cardId, code: error.code })
      return NextResponse.json({ error: '건너뛰지 못했습니다' }, { status: 500 })
    }
    return NextResponse.json({ ok: true, card_id: cardId })
  }

  // ── 버리기 — 그 묶음의 대기 줄을 통째로 ───────────────────────────────
  if (action === 'discard') {
    const batchId = String(body.import_batch_id ?? '')
    if (!isBatchId(batchId)) return bad('가져오기 묶음을 찾지 못했습니다')
    const { data, error } = await supabaseAdmin
      .from('business_cards')
      .select('card_id')
      .eq('status', STATUS_DRAFT)
      .eq('import_batch_id', batchId)
      .eq('engineer_id', caller.engineer_id)
    if (error) {
      if (missingStatus(error)) return NextResponse.json({ error: SCHEMA_MESSAGE }, { status: 503 })
      return NextResponse.json({ error: '검토 대기를 읽지 못했습니다' }, { status: 500 })
    }
    const ids = (data ?? []).map(r => r.card_id)
    if (ids.length > 0) {
      const { error: delErr } = await supabaseAdmin.from('business_cards').delete().in('card_id', ids)
      if (delErr) {
        console.error(`[${TAG}] discard failed`, { code: delErr.code })
        return NextResponse.json({ error: '버리지 못했습니다' }, { status: 500 })
      }
    }
    console.log(`[${TAG}] discard`, { 건수: ids.length, by: caller.email })
    return NextResponse.json({ ok: true, discarded: ids.length })
  }

  return bad('무엇을 할지 알 수 없습니다')
}
