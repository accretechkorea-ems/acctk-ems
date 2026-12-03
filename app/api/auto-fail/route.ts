// 유효기간이 지난 견적을 자동으로 미수주(status '실패') 처리한다.
//
// 기준은 lib/quoteStatus.ts 의 quoteExpiry — 작성일 + 1개월 − 1일이며, 견적서 PDF 에 찍히는
// 「작성일로부터 1개월」 문구와 같다. 예전에는 이 라우트만 30일을 세어 31일 달에 하루가 어긋났다.
//
// 부르는 길이 둘이다.
//   GET  — Vercel Cron(하루 한 번). Authorization: Bearer <CRON_SECRET> 로만 통과한다.
//   POST — 화면에서 부르는 기존 경로. 로그인한 superadmin 만(canManageEngineers).
// 둘 다 같은 함수(sweep)를 쓴다 — 처리 규칙이 갈리지 않게.
//
// 만료 여부는 SQL 로 자르지 않고 읽어 온 뒤 코드에서 판정한다. quoteExpiry 는 달마다 길이가
// 다른 월 단위 계산이라 `quote_date < 오늘-30일` 같은 한 줄로는 정확히 표현되지 않는다.
// '견적중' 건만 읽으므로 양이 적다(전체 견적의 일부).

import { adminClient } from '@/lib/supabase/admin'
import { loadCaller } from '@/lib/apiCaller'
import { NextResponse } from 'next/server'
import { todayKST } from '@/lib/date'
import { AUTO_FAIL_REASON, FAIL_STATUS, PENDING_STATUS, isExpired, quoteExpiry } from '@/lib/quoteStatus'
import { expiryBase } from '@/lib/quoteRevive'
import { enforcedDate } from '@/lib/lostReasonPolicy'

const supabaseAdmin = adminClient()

/** 국내수리 견적은 '견적중' 을 거치지 않는 별도 흐름이라 자동 실주 대상이 아니다. */
const SKIP_QUOTE_TYPE = 'repair_domestic'

type SweepResult = { updated: number; checked: number; ids: number[] }

/** 그 견적의 만료일 — 기준일과 견주려면 날짜가 필요하다(기준일 판정은 날짜로 한다). */
const quoteExpiryOf = (q: { quote_date: string | null; revived_at?: string | null }): string => {
  const base = expiryBase(q)
  return base ? quoteExpiry(base) : ''
}

/**
 * 되돌리기 칸(revived_at)이 표에 있나 — db/quote_revive_20261125.sql 전일 수 있다.
 * 없으면 작성일만 보고 쓸던 대로 돈다(그때는 되돌린 건을 다음 날 또 실패로 돌린다 —
 * 그 자리를 고치는 SQL 이 아직 적용되지 않은 것이다).
 */
const COLUMNS_WITH_REVIVE = 'quote_id, quote_date, revived_at'
const COLUMNS_BASE = 'quote_id, quote_date'
let reviveKnown: boolean | null = null

/** 유효기간이 지난 '견적중' 견적을 미수주로 바꾼다. 실패하면 던진다(부른 쪽이 500 을 낸다). */
async function sweep(): Promise<SweepResult> {
  const today = todayKST()

  /**
   * 기준일은 **coalesce(revived_at, quote_date)** 다(lib/quoteRevive 의 expiryBase).
   * 되돌린 건은 되돌린 날부터 다시 1개월을 센다 — 그러지 않으면 되돌린 다음 날 또 실패다.
   */
  const read = async (withRevive: boolean) => supabaseAdmin
    .from('quotes')
    // NULL 을 살리기 위해 neq 대신 or(is null) 로 처리한다.
    .select(withRevive ? COLUMNS_WITH_REVIVE : COLUMNS_BASE)
    .eq('status', PENDING_STATUS)
    .or(`quote_type.is.null,quote_type.neq.${SKIP_QUOTE_TYPE}`)

  let { data, error } = await read(reviveKnown !== false)
  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    // 칸이 아직 없다 — 한 번만 알아내고 그 뒤로는 바로 작성일만 읽는다.
    reviveKnown = false
    console.warn('[auto-fail] revived_at 칸이 아직 없다 — db/quote_revive_20261125.sql 전이다')
    const again = await read(false)
    data = again.data
    error = again.error
  } else if (!error) {
    reviveKnown = reviveKnown !== false
  }
  if (error) throw error

  const rows = (data ?? []) as unknown as { quote_id: number; quote_date: string | null; revived_at?: string | null }[]
  /**
 * ── **기준일 뒤 건은 실패로 바꾸지 않는다** (2026-12-03) ───────────────────
 *
 *   전에는 유효기간이 지나면 모두 status='실패' + fail_reason='유효기간 만료' 로
 *   바꿨다. 그 글자는 **사유가 아니다**(lib/lostReason.ts 의 NOT_A_REASON) — 그래서
 *   실주 분석에 쓸 값이 하나도 쌓이지 않았다(238건 중 2건).
 *
 *   이제 기준일(2026-12-04) 뒤에 만료되는 건은 **'견적중' 으로 그대로 둔다.**
 *   그러면 「유효기간 지남 + 견적중」이 곧 **「만료·사유 대기」**이고, 홈의 만료 건
 *   처리 창이 그것을 받아 사람에게 사유를 묻는다(app/api/lost-gate · lib/homeLostGate).
 *   **새 상태값을 만들지 않았다** — status 의 CHECK 를 건드리지 않는 길이다.
 *
 *   기준일 **전**에 만료된 건은 종전 그대로 자동 실패다(소급하지 않는다).
 */
  const expired = rows.filter(q => isExpired(expiryBase(q), today))
  const waiting = expired.filter(q => enforcedDate(quoteExpiryOf(q)))
  const ids = expired.filter(q => !enforcedDate(quoteExpiryOf(q))).map(q => q.quote_id)
  if (waiting.length > 0) {
    console.log(`[auto-fail] 기준일 뒤 만료 — 사유 대기로 둔다`, { 건수: waiting.length })
  }
  if (ids.length === 0) return { updated: 0, checked: rows.length, ids }

  // 그사이 누군가 상태를 바꿨으면 건드리지 않는다(조건부 UPDATE).
  const { data: done, error: updErr } = await supabaseAdmin
    .from('quotes')
    .update({ status: FAIL_STATUS, fail_reason: AUTO_FAIL_REASON })
    .in('quote_id', ids)
    .eq('status', PENDING_STATUS)
    .select('quote_id')
  if (updErr) throw updErr

  return { updated: (done ?? []).length, checked: rows.length, ids }
}

// ── GET: Vercel Cron ────────────────────────────────────────────────
export async function GET(req: Request) {
  // Cron 호출 — 비밀값만 본다(사람이 아니다). 설정이 없으면 503, 틀리면 401 로
  // 종전과 같이 답한다(lib/apiCaller.ts 의 Need 'cron').
  const { error: authErr } = await loadCaller({ kind: 'cron' }, { tag: 'auto-fail', req })
  if (authErr) return authErr

  try {
    const r = await sweep()
    // Cron 은 사람이 보지 않으므로 로그에 남긴다.
    console.log('[auto-fail] cron', r)
    return NextResponse.json(r)
  } catch (e) {
    console.error('[auto-fail] cron failed', e)
    return NextResponse.json({ error: '자동 처리에 실패했습니다.' }, { status: 500 })
  }
}

// ── POST: 화면에서 부르는 기존 경로 ─────────────────────────────────
export async function POST() {
  // 인증·권한 — 관리자 전용(lib/apiCaller.ts 의 Need 가 그 판정을 한다).
  const { error: authErr } = await loadCaller({ kind: 'superadmin' }, { tag: 'auto-fail', method: 'POST' })
  if (authErr) return authErr

  try {
    const r = await sweep()
    return NextResponse.json(r)
  } catch (e) {
    console.error('[auto-fail] manual failed', e)
    return NextResponse.json({ error: '자동 처리에 실패했습니다.' }, { status: 500 })
  }
}
