/**
 * 홈 **만료 건 처리** — 대상 조회와 저장 (2026-12-03).
 *
 * ── 왜 라우트인가 ─────────────────────────────────────────────────────────
 *   세 표(`quotes`·`sales_opportunities`·`opportunity_stage_history`)를 한 번에 보고,
 *   저장은 **사유 없이 통과할 수 없어야** 한다. 화면이 보낸 값을 믿으면 콘솔에서
 *   빈 사유로 저장할 수 있다 — 그래서 판정은 여기서 다시 한다.
 *
 * ── 하는 일 둘 ────────────────────────────────────────────────────────────
 *   list    내 담당의 만료 건을 센다. 기준일 뒤 건만(lib/lostReasonPolicy.ts).
 *   answer  한 줄을 처리한다 — 「실주」 또는 「진행 중 — 연장」.
 *
 * ── 셋 가운데 무엇을 보나 ─────────────────────────────────────────────────
 *   ⓐ 포캐스트 `expected_close` 가 어제까지인데 단계가 **진행 중**이다
 *   ⓑ 견적 유효기간이 지났는데 상태가 **'견적중'** 이다 (= 「만료·사유 대기」.
 *      자동 만료가 기준일 뒤 건을 건드리지 않으므로 여기 그대로 선다)
 *   ⓒ 견적이 '실패' 인데 `lost_reason_id` 가 **비어 있다**
 *
 * ── 누가 ──────────────────────────────────────────────────────────────────
 *   **제 담당 건만**(engineer_id). 남의 만료 건을 내 홈에서 묻지 않는다 —
 *   화면이 보낸 번호를 믿지 않고 라우트가 다시 읽어 담당자를 본다.
 *
 * ── 칸이 아직 없을 때 ─────────────────────────────────────────────────────
 *   `lost_reason_id`·`lost_at`·`competitor` 는 db/lost_reasons_20261126.sql 이 더한다.
 *   그 칸이 없으면(42703) **글자만** 저장한다 — 적용 전에도 돈다.
 */

import { NextResponse } from 'next/server'
import { adminClient, loadCaller } from '@/lib/apiCaller'
import { todayKST } from '@/lib/date'
import { FAIL_STATUS, PENDING_STATUS, isExpired, quoteExpiry } from '@/lib/quoteStatus'
import { expiryBase } from '@/lib/quoteRevive'
import { ENFORCE_NOTE, REASON_REQUIRED, enforcedDate, enforcedNow } from '@/lib/lostReasonPolicy'
import { gateBlockedReason, inGate, mergeLinked, type GateRow } from '@/lib/homeLostGate'
import { FALLBACK_REASONS, lostPatch, type LostReason } from '@/lib/lostReason'

const supabaseAdmin = adminClient()
const TAG = 'lost-gate'
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

/** 아직 결과가 안 난 단계 — 마감일이 지났으면 물어볼 대상이다. */
const OPEN_STAGES = ['상담', '사양검토', '견적제출', '협상'] as const

/** 그 칸이 아직 없다는 뜻인가. */
const missingColumn = (e: { code?: string | null } | null | undefined) =>
  e?.code === '42703' || e?.code === 'PGRST204'

/** 사유 목록 — 표가 없으면 같은 여덟 줄을 글자로 쓴다. */
async function loadReasons(): Promise<LostReason[]> {
  const { data, error } = await supabaseAdmin
    .from('lost_reasons').select('*').eq('active', true).order('sort')
  if (error || !data) return [...FALLBACK_REASONS]
  return data as unknown as LostReason[]
}

/** 내 담당의 만료 건 — 셋을 모아 한 줄씩. */
async function gatherRows(engineerId: number): Promise<{ rows: GateRow[]; note?: string }> {
  const today = todayKST()
  const out: GateRow[] = []
  let note: string | undefined

  // ── ⓐ 포캐스트 — 마감일이 지났는데 진행 중 ──
  const { data: opps } = await supabaseAdmin
    .from('sales_opportunities')
    .select('opportunity_id, title, stage, expected_amount, expected_close, customer_id, engineer_id')
    .eq('engineer_id', engineerId)
    .in('stage', OPEN_STAGES as unknown as string[])
    .lt('expected_close', today)
  for (const o of opps ?? []) {
    out.push({
      kind: 'opp',
      opportunityId: Number(o.opportunity_id),
      quoteId: null,
      title: String(o.title ?? '').trim() || `포캐스트 #${o.opportunity_id}`,
      company: null,
      amount: o.expected_amount == null ? null : Number(o.expected_amount),
      expiry: String(o.expected_close ?? '').slice(0, 10),
      engineerId: Number(o.engineer_id ?? 0) || null,
    })
  }

  /**
   * ── ⓑ·ⓒ 견적 ──
   * '견적중' 과 '실패' 를 한 번에 읽고 코드에서 가른다 — 유효기간은 월 단위 계산이라
   * SQL 한 줄로 자를 수 없다(lib/quoteStatus.ts 의 quoteExpiry).
   */
  const COLS = 'quote_id, quote_number, quote_date, revived_at, status, total_amount, customer_id, engineer_id, opportunity_id, lost_reason_id, lost_at, fail_reason'
  const COLS_BASE = 'quote_id, quote_number, quote_date, revived_at, status, total_amount, customer_id, engineer_id, opportunity_id, fail_reason'
  // 칸 사다리 — 사유 칸이 없는 DB 에서도 한 번 더 묻는다(명함·호출자 사다리와 같은 꼴).
  const readQuotes = async (cols: string) => {
    const r = await supabaseAdmin
      .from('quotes').select(cols)
      .eq('engineer_id', engineerId)
      .in('status', [PENDING_STATUS, FAIL_STATUS])
      .is('deleted_at', null)
    return { data: r.data as unknown as Record<string, unknown>[] | null, error: r.error }
  }
  let { data: quotes, error: qErr } = await readQuotes(COLS)
  if (qErr && missingColumn(qErr)) {
    note = '실주 사유 칸이 아직 없습니다 — db/lost_reasons_20261126.sql'
    ;({ data: quotes, error: qErr } = await readQuotes(COLS_BASE))
  }
  if (qErr) {
    console.error(`[${TAG}] 견적을 읽지 못했다`, { code: qErr.code })
    throw qErr
  }

  for (const q of quotes ?? []) {
    const row = q as unknown as {
      quote_id: number; quote_number: string | null; quote_date: string | null
      revived_at?: string | null; status: string | null; total_amount: number | null
      engineer_id: number | null; opportunity_id: number | null
      lost_reason_id?: number | null; lost_at?: string | null; fail_reason?: string | null
    }
    const base = expiryBase(row)
    const expired = isExpired(base, today)
    const expiry = base ? quoteExpiry(base) : ''
    const common = {
      opportunityId: row.opportunity_id ?? null,
      quoteId: Number(row.quote_id),
      title: String(row.quote_number ?? '').trim() || `견적 #${row.quote_id}`,
      company: null,
      amount: row.total_amount == null ? null : Number(row.total_amount),
      engineerId: Number(row.engineer_id ?? 0) || null,
    }
    if (row.status === PENDING_STATUS && expired) {
      out.push({ kind: 'quote', ...common, expiry })
      continue
    }
    // ⓒ 실패인데 사유가 없다. 「유효기간 만료」는 사유가 아니다(lib/lostReason.ts).
    if (row.status === FAIL_STATUS && row.lost_reason_id == null) {
      const lostAt = String(row.lost_at ?? '').slice(0, 10) || expiry
      if (inGate({ kind: 'lost', expiry, lostAt })) {
        out.push({ kind: 'lost', ...common, expiry: lostAt || expiry })
      }
    }
  }

  // 기준일 뒤 건만 남긴다. 그리고 이어진 것을 한 줄로 묶는다.
  const kept = out.filter(r => inGate({ kind: r.kind, expiry: r.expiry, lostAt: r.expiry }))
  return { rows: mergeLinked(kept), note }
}

export async function POST(req: Request) {
  const { error: authErr, caller } = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (authErr) return authErr

  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body) return bad('요청을 읽지 못했습니다')
  const action = String(body.action ?? '')
  const me = Number(caller.engineer_id ?? 0)
  if (!Number.isInteger(me) || me <= 0) return bad('담당자를 알 수 없습니다')

  // ── 대상 세기 ────────────────────────────────────────────────────────────
  if (action === 'list') {
    try {
      const { rows, note } = await gatherRows(me)
      return NextResponse.json({ ok: true, rows, note, enforceNote: ENFORCE_NOTE })
    } catch {
      // 못 읽었으면 **덮지 않는다** — 조회 실패로 홈을 잠그는 쪽이 더 나쁘다.
      return NextResponse.json({ ok: true, rows: [], failed: true })
    }
  }

  // ── 한 줄 처리 ───────────────────────────────────────────────────────────
  if (action === 'answer') {
    const kind = String(body.kind ?? '')
    const oppId = Number(body.opportunity_id) || null
    const quoteId = Number(body.quote_id) || null
    if (kind !== 'opp' && kind !== 'quote' && kind !== 'lost') return bad('무엇을 처리할지 알 수 없습니다')
    if (!oppId && !quoteId) return bad('처리할 건을 찾지 못했습니다')

    const reasons = await loadReasons()
    const today = todayKST()
    const what = String(body.what ?? '')
    const answer = what === 'extend'
      ? { what: 'extend' as const, until: String(body.until ?? ''), note: String(body.note ?? '') }
      : {
        what: 'lost' as const,
        lost: {
          label: String(body.label ?? ''), note: String(body.lost_note ?? ''),
          competitor: String(body.competitor ?? ''), lostAt: String(body.lost_at ?? today),
        },
      }

    // 사유·날짜 판정은 **여기서 다시** 한다 — 화면이 보낸 값을 믿지 않는다.
    const blocked = gateBlockedReason(answer, reasons, today)
    if (blocked) return bad(blocked)
    if (answer.what === 'lost' && enforcedNow()) {
      const patch = lostPatch(answer.lost, reasons)
      if (patch.lost_reason_id == null && reasons.some(r => r.reason_id > 0)) {
        // 표가 있는데 id 가 안 붙었다 — 목록에 없는 글자다.
        return bad(REASON_REQUIRED)
      }
    }

    const changed: string[] = []
    try {
      if (answer.what === 'lost') {
        const patch = lostPatch(answer.lost, reasons)
        if (oppId) { await loseOpportunity(oppId, me, patch); changed.push(`opp:${oppId}`) }
        if (quoteId) { await loseQuote(quoteId, me, patch); changed.push(`quote:${quoteId}`) }
      } else {
        if (oppId) { await extendOpportunity(oppId, me, answer.until, answer.note); changed.push(`opp:${oppId}`) }
        if (quoteId) { await extendQuote(quoteId, me, answer.until, answer.note); changed.push(`quote:${quoteId}`) }
      }
    } catch (e) {
      console.error(`[${TAG}] 저장 실패`, { kind, oppId, quoteId, code: (e as { code?: string })?.code })
      return NextResponse.json({ error: '저장하지 못했습니다' }, { status: 500 })
    }
    console.log(`[${TAG}] ${answer.what}`, { changed, by: caller.email })
    return NextResponse.json({ ok: true, changed })
  }

  return bad('무엇을 할지 알 수 없습니다')
}

type LostPatch = ReturnType<typeof lostPatch>

/** 포캐스트를 실주로 — **내 건만**. 단계 이력에 한 줄 남긴다. */
async function loseOpportunity(id: number, me: number, patch: LostPatch) {
  const full: Record<string, unknown> = {
    stage: '실주',
    lost_reason: patch.lost_reason,
    lost_note: patch.lost_note,
    lost_reason_id: patch.lost_reason_id,
    competitor: patch.competitor,
    lost_at: patch.lost_at,
    updated_at: new Date().toISOString(),
  }
  const run = (p: Record<string, unknown>) => supabaseAdmin
    .from('sales_opportunities').update(p)
    .eq('opportunity_id', id).eq('engineer_id', me).select('opportunity_id')
  let { data, error } = await run(full)
  if (error && missingColumn(error)) {
    // 칸이 아직 없다 — 글자만 저장한다(적용 전에도 돈다).
    const { lost_reason_id: _a, competitor: _b, lost_at: _c, ...base } = full
    void _a; void _b; void _c
    ;({ data, error } = await run(base))
  }
  if (error) throw error
  if ((data ?? []).length === 0) throw Object.assign(new Error('내 건이 아니다'), { code: 'not_mine' })
  await stageHistory(id, '실주', me)
}

/** 견적을 실패로 — **내 건만**. */
async function loseQuote(id: number, me: number, patch: LostPatch) {
  const full: Record<string, unknown> = {
    status: FAIL_STATUS,
    fail_reason: patch.lost_reason,
    lost_reason_id: patch.lost_reason_id,
    competitor: patch.competitor,
    lost_at: patch.lost_at,
  }
  const run = (p: Record<string, unknown>) => supabaseAdmin
    .from('quotes').update(p).eq('quote_id', id).eq('engineer_id', me).select('quote_id')
  let { data, error } = await run(full)
  if (error && missingColumn(error)) {
    const { lost_reason_id: _a, competitor: _b, lost_at: _c, ...base } = full
    void _a; void _b; void _c
    ;({ data, error } = await run(base))
  }
  if (error) throw error
  if ((data ?? []).length === 0) throw Object.assign(new Error('내 건이 아니다'), { code: 'not_mine' })
}

/** 포캐스트 마감일을 미룬다 — 단계는 그대로. 이력에 사유를 남긴다. */
async function extendOpportunity(id: number, me: number, until: string, note: string) {
  const { data, error } = await supabaseAdmin
    .from('sales_opportunities')
    .update({ expected_close: until, updated_at: new Date().toISOString() })
    .eq('opportunity_id', id).eq('engineer_id', me).select('opportunity_id, stage')
  if (error) throw error
  if ((data ?? []).length === 0) throw Object.assign(new Error('내 건이 아니다'), { code: 'not_mine' })
  const stage = String((data ?? [])[0]?.stage ?? '')
  await stageHistory(id, stage, me, `기한 연장 → ${until} · ${note}`)
}

/**
 * 견적 유효기간을 미룬다 — **되돌리기 칸(`revived_at`)을 쓴다.**
 *
 * 유효기간은 `coalesce(revived_at, quote_date) + 1개월` 이므로(lib/quoteRevive 의
 * expiryBase), 「새 기한까지」는 그 기준일을 옮기는 일이다. 새 기한에서 한 달을 빼
 * 기준일로 넣는다 — 그러면 자동 만료도 같은 날짜를 본다.
 */
async function extendQuote(id: number, me: number, until: string, note: string) {
  const base = minusOneMonth(until)
  const patch: Record<string, unknown> = {
    status: PENDING_STATUS,
    revived_at: base,
    revive_reason: `기한 연장 · ${note}`,
    fail_reason: null,
  }
  const { data, error } = await supabaseAdmin
    .from('quotes').update(patch).eq('quote_id', id).eq('engineer_id', me).select('quote_id')
  if (error && missingColumn(error)) {
    // 되돌리기 칸이 없는 DB — 유효기간을 미룰 길이 없다. 그 사실을 말한다.
    throw Object.assign(new Error('revived_at 칸이 없다'), { code: 'no_revive' })
  }
  if (error) throw error
  if ((data ?? []).length === 0) throw Object.assign(new Error('내 건이 아니다'), { code: 'not_mine' })
}

/** 그 날짜에서 한 달 전 — 유효기간 기준일을 만든다. */
function minusOneMonth(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const prevY = m === 1 ? y - 1 : y
  const prevM = m === 1 ? 12 : m - 1
  const last = new Date(prevY, prevM, 0).getDate()
  const dt = new Date(prevY, prevM - 1, Math.min(d, last))
  dt.setDate(dt.getDate() + 1)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`
}

/**
 * 단계 이력에 한 줄 — **연장도 남긴다**(지시). 표가 없으면 조용히 지나간다
 * (기록이 일을 막지 않는다 — 명함 자국과 같은 태도다).
 */
async function stageHistory(oppId: number, toStage: string, me: number, memo?: string) {
  const row: Record<string, unknown> = {
    opportunity_id: oppId, to_stage: toStage,
    changed_at: new Date().toISOString(), changed_by: me,
  }
  const { error } = await supabaseAdmin.from('opportunity_stage_history').insert(row)
  if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
    console.warn(`[${TAG}] 단계 이력을 남기지 못했다`, { oppId, code: error.code, memo: memo ? '있음' : '없음' })
  }
}

/** 기준일 판정을 이 파일 안에서도 쓴다 — 하네스가 그 사실을 본다. */
export const __enforcedDate = enforcedDate
