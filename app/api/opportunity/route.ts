/**
 * 포캐스트(`sales_opportunities`) **쓰기 한 곳** (2026-12-04, 보안 2-1 ①).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   이 표의 쓰기가 **브라우저에 있었다** — `hooks/customer/useOpportunityCrud.ts` 가
 *   `supabase.from('sales_opportunities').update(...)` 를 직접 불렀다(아홉 자리).
 *   그래서 둘이 막혔다 —
 *
 *     ① **권한을 화면이 판정한다.** `canEditOpp` 는 좋은 함수지만 화면에만 있다 —
 *        콘솔에서 같은 토큰으로 남의 포캐스트를 실주로 바꿀 수 있었다.
 *     ② **문턱을 둘 자리가 없다.** 2026-12-03 에 실주 사유를 필수로 만들 때
 *        라우트가 없어 400 을 둘 곳이 없었고, 막는 자리를 「네 길이 함께 쓰는 창」
 *        으로 삼아야 했다(`components/forecast/LostModal.tsx`).
 *
 *   이제 쓰기는 **여기만** 지나간다. 화면이 보낸 번호를 믿지 않고 **그 줄을 다시 읽어**
 *   담당자를 본다(`docs/ARCHITECTURE.md` 규칙 1·5·6).
 *
 * ── 하는 일 일곱 ──────────────────────────────────────────────────────────
 *   create    새 포캐스트 한 줄 — **만든 줄을 그대로 돌려준다**
 *   update    고치기(제목·금액·마감·담당자·단계 밖의 칸)
 *   stage     단계 옮기기 — 종료 시점(`closed_at`)을 함께 맞춘다
 *   lose      실주·종료 — **사유 없이 저장되지 않는다**(기준일 뒤 건)
 *   close     수동 종료 / 종료 해제
 *   reopen    **닫은 건을 다시 연다** — 사유까지 비우고 단계를 되돌린다
 *   remove    지우기 — 활동의 연결을 먼저 끊는다
 *
 * ── 그 칸이 아직 없는 DB ─────────────────────────────────────────────────
 *   42703 을 만나면 **500 이 아니라 400 + `missing_column`** 을 돌려준다.
 *   화면이 그 줄을 읽기 전용으로 접고 「어느 SQL 을 적용해야 하는지」 알린다 —
 *   라우트로 옮기면서 그 길을 잃지 않게 한다(`hooks/pipeline/useDealDetail.ts`).
 *
 * ── 누가 ──────────────────────────────────────────────────────────────────
 *   담당자 본인 **또는** super_admin. 화면의 `canEditOpp` 와 **같은 규칙**이고,
 *   판정 함수는 하나다(`lib/opportunityWrite.ts` 의 `canWriteOpportunity`).
 *
 * ── 자국 ──────────────────────────────────────────────────────────────────
 *   `opportunity_stage_history` 한 줄(단계가 바뀐 때) + `customer_events` 한 줄.
 *   **실패해도 일을 되돌리지 않는다** — 기록이 일을 막지 않는다.
 */

import { NextResponse } from 'next/server'
import { adminClient, loadCaller } from '@/lib/apiCaller'
import { isSuperAdminGate } from '@/lib/roles'
import { todayKST } from '@/lib/date'
import { krwShort } from '@/lib/forecastBoard'
import { FALLBACK_REASONS, lostPatch, type LostReason } from '@/lib/lostReason'
import { REASON_REQUIRED, enforcedFor } from '@/lib/lostReasonPolicy'
import {
  OPP_BAD_OWNER, OPP_FIELDS, OPP_NOT_MINE,
  canHandOverOpportunity, canWriteOpportunity, oppMissingColumn, pickOppFields,
} from '@/lib/opportunityWrite'

const supabaseAdmin = adminClient()
const TAG = 'opportunity'
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

/** 그 칸이 아직 없다는 뜻인가 — 판정은 `lib/opportunityWrite.ts` 한 곳이다. */
const missingColumn = oppMissingColumn

/**
 * 「그 칸이 아직 없다」를 **화면이 알아볼 수 있게** 돌려준다.
 *
 * 전에는 브라우저가 직접 썼으므로 화면이 `error.code === '42703'` 를 그대로 봤다.
 * 라우트를 거치면 그 코드가 사라진다 — 그러면 화면은 「메모 칸이 아직 없습니다 —
 * db/opportunity_memo_20261130.sql 을 적용해주세요」를 **더는 말할 수 없다**.
 * 그래서 코드 대신 **칸 이름**을 돌려준다(500 이 아니라 400 이다. 고장이 아니다).
 */
const missing = (field: string) =>
  NextResponse.json({ error: '그 칸이 아직 없습니다', missing_column: field }, { status: 400 })

/**
 * **아직 적용되지 않았을 수 있는 칸** — 42703 이 나면 범인은 거의 이 안에 있다.
 *
 * 화면 하나하나가 「어느 SQL 을 적용해주세요」를 말할 수 있으려면 라우트가
 * **칸 이름**을 돌려줘야 한다. 여러 칸을 한꺼번에 보낸 경우 어느 칸이 범인인지
 * DB 가 알려 주지 않으므로(42703 메시지는 신뢰할 꼴이 아니다) 이 목록으로 고른다.
 *
 * ⚠ SQL 이 다 적용되면 이 목록은 **쓸모가 없어진다 — 그래도 해롭지 않다**
 *   (42703 자체가 안 나므로 이 길로 오지 않는다). 칸을 새로 만들 때 여기 더한다.
 */
const YOUNG_COLUMNS = new Set(['kind', 'memo', 'business', 'request_note', 'source_kind'])

/** 사유 목록 — 표가 없으면 같은 여덟 줄을 글자로 쓴다. */
async function loadReasons(): Promise<LostReason[]> {
  const { data, error } = await supabaseAdmin
    .from('lost_reasons').select('*').eq('active', true).order('sort')
  if (error || !data) return [...FALLBACK_REASONS]
  return data as unknown as LostReason[]
}

/**
 * 넘길 담당자가 **일하는 사람인가**.
 *
 * 담당자 본인도 건을 넘길 수 있다(옮기기 전부터 그랬다). 다만 라우트는 보낸
 * 숫자를 믿지 않는다 — `engineers` 에 그 줄이 있고 **퇴사하지 않았나**를 본다.
 * 퇴사한 사람에게 넘기면 그 건은 아무의 목록에도 뜨지 않고 조용히 사라진다.
 */
async function liveEngineer(id: number): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('engineers').select('engineer_id, left_at, resigned_date')
    .eq('engineer_id', id).maybeSingle()
  if (error || !data) return false
  return data.left_at == null && data.resigned_date == null
}

/** 자국 — 단계 이력. 표가 없으면 조용히 지나간다. */
async function logStage(input: {
  opportunityId: number; from: string | null; to: string; by: number | null
}) {
  const { error } = await supabaseAdmin.from('opportunity_stage_history').insert({
    opportunity_id: input.opportunityId,
    from_stage: input.from,
    to_stage: input.to,
    changed_at: new Date().toISOString(),
    changed_by: input.by,
  })
  if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
    console.warn(`[${TAG}] 단계 이력을 남기지 못했다`, { code: error.code })
  }
}

/** 자국 — 고객 이력 한 줄. 같은 태도다. */
async function logEvent(input: {
  customerId: number | null; type: string; payload: Record<string, unknown>; at?: string
}) {
  if (!input.customerId) return
  const { error } = await supabaseAdmin.from('customer_events').insert({
    customer_id: input.customerId,
    event_type: input.type,
    occurred_at: input.at ?? new Date().toISOString(),
    payload: input.payload,
  })
  if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
    console.warn(`[${TAG}] 고객 이력을 남기지 못했다`, { code: error.code })
  }
}

export async function POST(req: Request) {
  const { error: authErr, caller } = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (authErr) return authErr

  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body) return bad('요청을 읽지 못했습니다')
  const action = String(body.action ?? '')
  const me = Number(caller.engineer_id ?? 0) || null
  const superAdmin = isSuperAdminGate(caller)

  /**
   * 그 줄이 **내가 쓸 수 있는** 것인가 — 화면이 보낸 번호를 믿지 않고 다시 읽는다.
   * 없으면 null(404 로 떨어뜨린다) — 「없다」와 「내 것이 아니다」를 가려 주지 않는다.
   */
  const mine = async (id: number) => {
    const { data, error } = await supabaseAdmin
      .from('sales_opportunities')
      .select('opportunity_id, customer_id, engineer_id, stage, title, expected_amount, expected_close, closed_at')
      .eq('opportunity_id', id).maybeSingle()
    if (error || !data) return null
    return canWriteOpportunity({ me, superAdmin }, data) ? data : null
  }

  // ── 새 줄 ────────────────────────────────────────────────────────────────
  if (action === 'create') {
    const fields = pickOppFields(body.patch)
    const customerId = Number(body.customer_id) || null
    if (!customerId) return bad('어느 업체의 건인지 알 수 없습니다')
    if (!String(fields.title ?? '').trim()) return bad('제목을 적어주세요')
    /**
     * 담당자는 **보낸 값이 아니라** 고른 값이거나 나다(규칙 6). super_admin 만 남을
     * 담당자로 세울 수 있다 — 그러지 않으면 남의 실적에 건을 꽂을 수 있다.
     */
    const engineerId = superAdmin ? (Number(body.engineer_id) || me) : me
    const { data, error } = await supabaseAdmin
      .from('sales_opportunities')
      .insert({ ...fields, customer_id: customerId, engineer_id: engineerId, created_by: me })
      // ⚠ `*` 다 — 견적 쓰다 만든 건을 화면이 **그 자리에서 목록에 꽂는다**
      //   (`hooks/quote/useQuoteCustomer.ts`). 번호만 주면 다시 조회해야 한다.
      .select('*').maybeSingle()
    if (error || !data) {
      console.error(`[${TAG}] create failed`, { code: error?.code })
      return NextResponse.json({ error: '포캐스트를 담지 못했습니다' }, { status: 500 })
    }
    /**
     * 자국 둘 — **첫 단계 이력**과 고객 이력. 전에는 화면이 적었다(그래서 콘솔로
     * 만든 줄에는 자국이 없었다). 금액 글자도 함께 남긴다(활동 이력이 그것을 읽는다).
     */
    await logStage({ opportunityId: data.opportunity_id, from: null, to: String(data.stage ?? ''), by: me })
    await logEvent({
      customerId: data.customer_id, type: 'forecast_created',
      payload: {
        opportunity_id: data.opportunity_id, title: data.title, stage: data.stage,
        amount_text: fields.expected_amount == null ? null : krwShort(Number(fields.expected_amount)),
      },
    })
    console.log(`[${TAG}] create`, { id: data.opportunity_id, by: caller.email })
    return NextResponse.json({
      ok: true, opportunity_id: data.opportunity_id, customer_id: data.customer_id, row: data,
    })
  }

  const id = Number(body.opportunity_id) || 0
  if (!id) return bad('어느 건인지 알 수 없습니다')
  const row = await mine(id)
  if (!row) return bad(OPP_NOT_MINE, 403)

  // ── 고치기 ───────────────────────────────────────────────────────────────
  if (action === 'update') {
    const fields = pickOppFields(body.patch)
    if (Object.keys(fields).length === 0) return bad('바꿀 것이 없습니다')
    const patch: Record<string, unknown> = { ...fields, updated_at: new Date().toISOString() }
    /**
     * **담당자 넘기기** — 담당자 본인도 할 수 있다(옮기기 전부터 그랬다).
     *
     * ⚠ 이 자리를 처음에 `super_admin` 만으로 좁혔다. 그것은 **기능을 줄인 것**이고
     *   내 실수였다 — 인수인계는 실제로 쓰는 길이다(`DealField` 에 `engineer_id`
     *   가 있고, 포캐스트 창에서 담당을 바꾼다). 되돌린다.
     *   대신 **넘길 사람이 일하는 사람인지**는 서버가 조회로 본다.
     */
    const nextOwner = Number(body.engineer_id) || 0
    if (nextOwner && nextOwner !== Number(row.engineer_id ?? 0)) {
      if (!canHandOverOpportunity({ me, superAdmin }, row)) return bad(OPP_NOT_MINE, 403)
      if (!(await liveEngineer(nextOwner))) return bad(OPP_BAD_OWNER)
      patch.engineer_id = nextOwner
    }
    const { error } = await supabaseAdmin
      .from('sales_opportunities').update(patch).eq('opportunity_id', id)
    if (error) {
      /**
       * 그 칸이 아직 없다 — **고장이 아니다**. 어느 칸인지 알려 주면 화면이 그 줄을
       * 접고 사람에게 어느 SQL 을 적용해야 하는지 말한다. 500 으로 뭉개면 그 말이
       * 「저장하지 못했습니다」로 바뀌고, 사람은 무엇을 해야 할지 모른다.
       */
      if (missingColumn(error)) {
        const guess = Object.keys(fields).find(f => YOUNG_COLUMNS.has(f)) ?? Object.keys(fields)[0]
        console.warn(`[${TAG}] 그 칸이 아직 없다`, { id, field: guess })
        return missing(guess)
      }
      console.error(`[${TAG}] update failed`, { id, code: error.code })
      return NextResponse.json({ error: '고치지 못했습니다' }, { status: 500 })
    }
    /**
     * 고치면서 **단계가 바뀐 때만** 이력을 남긴다 — 금액·제목 같은 잡 변경은
     * 담지 않는다(2026-11-28 의 규칙 그대로다).
     */
    const nextStage = fields.stage == null ? null : String(fields.stage)
    if (nextStage && nextStage !== row.stage) {
      await logStage({ opportunityId: id, from: row.stage, to: nextStage, by: me })
      await logEvent({
        customerId: row.customer_id, type: 'forecast_stage_changed',
        payload: { opportunity_id: id, title: row.title, from_stage: row.stage, to_stage: nextStage },
      })
    }
    // 담당자가 **바뀐 때만** 한 줄 — 누가 누구에게 넘겼는지 남아야 한다.
    if (patch.engineer_id) {
      await logEvent({
        customerId: row.customer_id, type: 'forecast_owner_changed',
        payload: {
          opportunity_id: id, title: row.title,
          from_engineer_id: row.engineer_id ?? null, to_engineer_id: patch.engineer_id,
        },
      })
    }
    console.log(`[${TAG}] update`, { id, by: caller.email })
    return NextResponse.json({ ok: true })
  }

  // ── 단계 옮기기 ──────────────────────────────────────────────────────────
  if (action === 'stage') {
    const next = String(body.stage ?? '').trim()
    if (!next) return bad('어느 단계로 옮길지 고르세요')
    const closed = next === '실주' || next === '구매취소'
    const { error } = await supabaseAdmin.from('sales_opportunities').update({
      stage: next,
      closed_at: closed ? (row.closed_at ?? new Date().toISOString()) : null,
      updated_at: new Date().toISOString(),
    }).eq('opportunity_id', id)
    if (error) {
      console.error(`[${TAG}] stage failed`, { id, code: error.code })
      return NextResponse.json({ error: '단계를 바꾸지 못했습니다' }, { status: 500 })
    }
    if (next !== row.stage) {
      await logStage({ opportunityId: id, from: row.stage, to: next, by: me })
      await logEvent({
        customerId: row.customer_id, type: 'forecast_stage_changed',
        payload: { opportunity_id: id, title: row.title, from_stage: row.stage, to_stage: next },
      })
    }
    console.log(`[${TAG}] stage`, { id, from: row.stage, to: next, by: caller.email })
    return NextResponse.json({ ok: true })
  }

  // ── 실주·종료 ────────────────────────────────────────────────────────────
  if (action === 'lose') {
    const closeOnly = body.close_only === true
    const reasons = await loadReasons()
    const form = {
      label: String(body.label ?? ''),
      note: String(body.lost_note ?? ''),
      competitor: String(body.competitor ?? ''),
      lostAt: String(body.lost_at ?? todayKST()),
    }
    const patch = lostPatch(form, reasons)
    /**
     * ── **기준일 뒤 건은 사유 없이 저장되지 않는다** (2026-12-03) ───────────
     *   전에는 이 문턱이 **창에만** 있었다(라우트가 없었다). 이제 서버가 본다 —
     *   콘솔로 빈 사유를 넣는 길이 막힌다.
     */
    if (!closeOnly && patch.lost_reason_id == null && reasons.some(r => r.reason_id > 0)
      && enforcedFor({ expiry: row.expected_close ?? null, changingNow: true })) {
      return bad(REASON_REQUIRED)
    }
    const now = new Date().toISOString()
    const base: Record<string, unknown> = {
      lost_reason: patch.lost_reason,
      lost_note: patch.lost_note,
      closed_at: row.closed_at ?? now,
      updated_at: now,
    }
    const nextStage = closeOnly ? null : String(body.stage ?? '실주')
    if (nextStage) base.stage = nextStage
    const full = {
      ...base,
      lost_reason_id: patch.lost_reason_id, competitor: patch.competitor, lost_at: patch.lost_at,
    }
    const run = (p: Record<string, unknown>) => supabaseAdmin
      .from('sales_opportunities').update(p).eq('opportunity_id', id)
    let { error } = await run(full)
    // 사유 칸이 아직 없는 DB — 글자만 적는다(적용 전에도 돈다).
    if (error && missingColumn(error)) { ({ error } = await run(base)) }
    /**
     * 옛 **글자** 칸에 값 목록을 못 박은 CHECK 가 남아 있으면 23514 로 막힌다 —
     * 그때는 글자를 빼고 **id 로만** 적는다(사유를 잃는 것보다 낫다).
     */
    if (error && error.code === '23514') {
      const noText = { ...full }
      delete (noText as Record<string, unknown>).lost_reason
      ;({ error } = await run(noText))
    }
    if (error) {
      console.error(`[${TAG}] lose failed`, { id, code: error.code })
      return NextResponse.json({ error: '실주 처리하지 못했습니다' }, { status: 500 })
    }
    if (nextStage && nextStage !== row.stage) {
      await logStage({ opportunityId: id, from: row.stage, to: nextStage, by: me })
    }
    await logEvent({
      customerId: row.customer_id, type: 'forecast_closed', at: patch.lost_at || undefined,
      payload: {
        title: row.title, result: closeOnly ? '종료' : (nextStage ?? '실주'),
        reason: patch.lost_reason || null, competitor: patch.competitor || null,
        amount_text: row.expected_amount == null ? null : krwShort(Number(row.expected_amount)),
      },
    })
    console.log(`[${TAG}] lose`, { id, closeOnly, by: caller.email })
    return NextResponse.json({ ok: true })
  }

  // ── 수동 종료 / 해제 ─────────────────────────────────────────────────────
  if (action === 'close') {
    const close = body.close !== false
    const { error } = await supabaseAdmin.from('sales_opportunities').update({
      closed_at: close ? (row.closed_at ?? new Date().toISOString()) : null,
      updated_at: new Date().toISOString(),
    }).eq('opportunity_id', id)
    if (error) {
      console.error(`[${TAG}] close failed`, { id, code: error.code })
      return NextResponse.json({ error: close ? '종료하지 못했습니다' : '되돌리지 못했습니다' }, { status: 500 })
    }
    // 종료할 때만 적는다(해제는 적지 않는다).
    if (close) {
      await logEvent({
        customerId: row.customer_id, type: 'forecast_closed',
        payload: {
          title: row.title, result: '종료',
          amount_text: row.expected_amount == null ? null : krwShort(Number(row.expected_amount)),
        },
      })
    }
    console.log(`[${TAG}] close`, { id, close, by: caller.email })
    return NextResponse.json({ ok: true })
  }

  // ── 닫은 건을 다시 연다 ──────────────────────────────────────────────────
  /**
   * 종료·실주로 닫힌 건을 **되살린다** (2026-12-02 에 생긴 길, 12-04 에 라우트로).
   *
   * 되돌리는 것 셋 —
   *   ① 닫은 자국(`closed_at`·`lost_at`)을 비운다.
   *   ② **종료 사유**(`lost_reason`·`lost_note`·`competitor`)를 비운다 — 열린 건에
   *     사유가 남아 있으면 다음 사람이 「이건 실주인가」를 매번 되묻는다.
   *   ③ 단계를 **닫기 전으로** 되돌린다. 어느 단계였는지는 **화면이 아니라 서버가**
   *     단계 이력에서 읽는다 — 보낸 값을 믿으면 아무 단계나 꽂을 수 있다.
   *
   * 사유 칸이 아직 없는 DB 에서는(42703) 그 칸들을 빼고 한 번 더 쓴다.
   */
  if (action === 'reopen') {
    /**
     * 닫기 전 단계 — 마지막으로 **수주·실주로 옮긴** 줄의 from 이다.
     * 이력이 없으면 「협상」(수주·실주 바로 앞 단계)으로 둔다.
     */
    const { data: hist } = await supabaseAdmin
      .from('opportunity_stage_history')
      .select('from_stage, to_stage, changed_at')
      .eq('opportunity_id', id).order('changed_at', { ascending: true })
    const closing = [...(hist ?? [])].reverse()
      .find(h => ['수주', '실주'].includes(String(h.to_stage ?? '').trim()))
    const back = String(closing?.from_stage ?? '').trim() || '협상'

    const base = {
      closed_at: null, lost_at: null, stage: back, updated_at: new Date().toISOString(),
    }
    const why = { lost_reason: null, lost_note: null, competitor: null }
    const put = (p: Record<string, unknown>) => supabaseAdmin
      .from('sales_opportunities').update(p).eq('opportunity_id', id)
    let { error } = await put({ ...base, ...why })
    if (error && missingColumn(error)) {
      // 사유 칸이 아직 없다 — **다시 여는 일은 그대로 한다**(그 칸들만 뺀다).
      console.warn(`[${TAG}] 종료 사유 칸이 아직 없다 — 그 칸들을 빼고 다시 연다`)
      ;({ error } = await put(base))
    }
    if (error) {
      console.error(`[${TAG}] reopen failed`, { id, code: error.code })
      return NextResponse.json({ error: '다시 열지 못했습니다' }, { status: 500 })
    }
    // 자국 둘 — 단계가 되돌아간 것도 **이력에 남는다**(끝난 줄이 왜 되살아났는지).
    await logStage({ opportunityId: id, from: row.stage, to: back, by: me })
    await logEvent({
      customerId: row.customer_id, type: 'forecast_reopened',
      payload: {
        opportunity_id: id, title: row.title, to_stage: back,
        reason: '닫은 건을 다시 열었습니다',
      },
    })
    console.log(`[${TAG}] reopen`, { id, to: back, by: caller.email })
    return NextResponse.json({ ok: true, stage: back })
  }

  // ── 지우기 ───────────────────────────────────────────────────────────────
  if (action === 'remove') {
    // 활동의 연결을 **먼저** 끊는다 — FK 가 걸려 있으면 지우기가 막힌다.
    const { error: unlinkErr } = await supabaseAdmin
      .from('sales_activities').update({ opportunity_id: null }).eq('opportunity_id', id)
    if (unlinkErr) {
      console.error(`[${TAG}] unlink failed`, { id, code: unlinkErr.code })
      return NextResponse.json({ error: '활동 연결을 끊지 못했습니다' }, { status: 500 })
    }
    const { error } = await supabaseAdmin
      .from('sales_opportunities').delete().eq('opportunity_id', id)
    if (error) {
      console.error(`[${TAG}] remove failed`, { id, code: error.code })
      return NextResponse.json({ error: '지우지 못했습니다' }, { status: 500 })
    }
    await logEvent({
      customerId: row.customer_id, type: 'forecast_deleted',
      payload: { opportunity_id: id, title: row.title },
    })
    console.log(`[${TAG}] remove`, { id, by: caller.email })
    return NextResponse.json({ ok: true })
  }

  return bad('무엇을 할지 알 수 없습니다')
}

/** 하네스가 그 목록을 본다 — 화면과 라우트가 같은 칸을 쓴다. */
export const __OPP_FIELDS = OPP_FIELDS
