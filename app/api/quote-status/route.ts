/**
 * 견적 **상태 바꾸기 한 곳** (2026-12-04, 보안 2-1 ②).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   `lib/quoteMutations.ts` 의 `updateQuoteStatus` 가 **브라우저에서 직접**
 *   `quotes` 를 고쳤다. 그 함수의 머리글이 스스로 적어 둔 한계가 있었다 —
 *
 *     「실주를 적는 길 넷(견적 상태 바꾸기·포캐스트 실주·칸반·상세 모달)은
 *       브라우저가 직접 쓴다 — 그 사이에 라우트가 없어서 **400 을 둘 자리가
 *       없다**. 네 길을 라우트 뒤로 옮기는 일은 따로 해야 한다.」
 *
 *   포캐스트 쪽 셋은 2절 ① 에서 옮겼다(`/api/opportunity`). **넷째가 이것이다.**
 *
 * ── ⚠ 넓이를 바꾸지 않으려고 **사용자 토큰으로 쓴다** ───────────────────
 *   종전에 남의 견적을 막은 것은 화면이 아니라 **RLS** 였다. 그 정책을 코드에서
 *   읽을 수 없고(pg_policies 는 PostgREST 로 보이지 않는다), 추측으로 다시 쓰면
 *   **좁아지거나 넓어진다** — 둘 다 사고다. 대필 건(`created_by ≠ engineer_id`)이
 *   실제로 있어서 어느 칸 기준인지도 단정할 수 없다.
 *
 *   그래서 이 라우트는 `supabaseAdmin`(service role)이 **아니라** 요청 쿠키의
 *   사용자 토큰으로 쓴다(`lib/supabase/server.ts`, `/api/quote-delete` 와 같은 꼴).
 *   **RLS 가 그대로 적용된다 — 넓이가 정확히 같다.**
 *
 *   그래도 옮긴 값이 있다. 브라우저는 `update(아무 칸)` 을 부를 수 있었고,
 *   여기서는 **상태·사유 칸만** 지난다. 그리고 문턱을 둘 자리가 생겼다.
 *
 * ── 지키는 것 ─────────────────────────────────────────────────────────────
 *   ① **결재 중인 건은 못 바꾼다** — 조건부 UPDATE(`.neq('status', 결재중)`) 에
 *      0행이면 그렇게 알린다. 종전 동작 그대로다(전자결재 6단계 B).
 *   ② **실주 사유 강제**(2026-12-03 기준일 뒤 건) — 네 길이 함께 쓰는
 *      `lostSaveBlocked` 를 **서버에서 다시 본다**. 창을 거치지 않고 보낸 요청도
 *      막힌다. 12-03 에는 이 자리가 없어 창에만 둘 수 있었다.
 *   ③ 사유 칸이 아직 없는 DB(42703)에서는 **글자만 적고 끝까지 간다**.
 *   ④ 연결된 포캐스트 맞추기는 **service role 로** 한다 — 포캐스트는 남의 것일
 *      수 있다. 실패해도 상태 변경은 되돌리지 않는다(맞추기가 일을 막지 않는다).
 */

import { NextResponse } from 'next/server'
import { adminClient, loadCaller } from '@/lib/apiCaller'
import { createClient as createServerClient } from '@/lib/supabase/server'
import { APPROVAL_STATUS, FAIL_STATUS, QUOTE_STATUSES, quoteExpiry } from '@/lib/quoteStatus'
import { FALLBACK_REASONS, lostPatch, lostSaveBlocked, type LostReason } from '@/lib/lostReason'
import { enforcedFor } from '@/lib/lostReasonPolicy'
import { todayKST } from '@/lib/date'
import { oppMissingColumn } from '@/lib/opportunityWrite'
import { syncForecastOf } from '@/lib/forecastSync'

const supabaseAdmin = adminClient()
const TAG = 'quote-status'
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

/** 결재가 도는 동안은 사람이 상태를 못 바꾼다 — 그때 하는 말. */
export const IN_APPROVAL = '결재 중인 견적은 상태를 바꿀 수 없습니다'

/**
 * **사유를 안 보낸 요청도 막을까** — 2026-12-04 부터 `true` 다.
 *
 * 켜지 못하게 막고 있던 것은 실적 현황(`app/sales/page.tsx`)에 사유 고르는 창이
 * 없다는 것이었다. 같은 날 그 화면에 **같은 창**을 붙여서 켰다 — **이 한 줄이
 * 문턱의 스위치**이고, 되돌릴 때도 그 줄만 본다.
 *
 * ⚠ 이 깃발은 **사유를 보낸 요청에는 아무 영향이 없다**. 고르다 만 요청은
 *   끄나 켜나 막힌다(「기타」인데 설명이 없다 · 목록에 없는 사유 · 실주일이 틀렸다).
 * ⚠ **기준일(2026-12-04) 전 건에는 아무 영향이 없다** — `enforcedFor` 가 가른다.
 */
const ENFORCE_HERE = true

/**
 * 사유를 **어느 칸에** 남기나 — 종전 규칙 그대로(`lib/quoteMutations.ts`).
 *   · '취소요청' → `delete_reason`. `fail_reason` 은 건드리지 않는다.
 *   · 그 밖     → `fail_reason`. 남아 있던 삭제 사유는 지운다(반려 후 되돌린 건에
 *                 옛 요청 사유가 남지 않게).
 */
const reasonPatch = (status: string, reason?: string | null) =>
  status === '취소요청'
    ? { delete_reason: reason || null }
    : { fail_reason: reason || null, delete_reason: null }

/** 사유 목록 — 표가 없으면 같은 여덟 줄을 글자로 쓴다(적용 전에도 돈다). */
async function loadReasons(): Promise<LostReason[]> {
  const { data, error } = await supabaseAdmin
    .from('lost_reasons').select('*').eq('active', true).order('sort')
  if (error || !data) return [...FALLBACK_REASONS]
  return data as unknown as LostReason[]
}

export async function POST(req: Request) {
  const { error: authErr, caller } = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (authErr) return authErr

  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body) return bad('요청을 읽지 못했습니다')

  const quoteId = Number(body.quote_id) || 0
  if (!quoteId) return bad('어느 견적인지 알 수 없습니다')
  const status = String(body.status ?? '').trim()
  if (!status) return bad('어느 상태로 바꿀지 고르세요')
  /**
   * 아는 상태만 받는다 — 보낸 글자를 그대로 넣으면 목록에 없는 상태가 생기고
   * 그 건은 어느 화면에서도 걸러지지 않는다(「유령 상태」).
   */
  if (!(QUOTE_STATUSES as readonly string[]).includes(status)) return bad('모르는 상태입니다')
  if (status === APPROVAL_STATUS) return bad('결재 상태는 이 길로 바꿀 수 없습니다')
  const reason = body.reason == null ? '' : String(body.reason)

  /**
   * **쓰기는 사용자 토큰으로 한다** — RLS 가 그대로 적용된다(머리글 참고).
   * 조회도 같은 클라이언트로 한다. 그래야 「읽을 수 있는 것」과 「쓸 수 있는 것」이
   * 어긋나지 않는다 — service role 로 읽어 두고 사용자로 쓰면, 못 쓰는 건을
   * 읽어서 사유 문턱만 통과시키는 꼴이 된다.
   */
  const sb = await createServerClient()

  const { data: row, error: readErr } = await sb
    .from('quotes')
    .select('quote_id, quote_number, status, quote_date, lost_reason_id, engineer_id, created_by')
    .eq('quote_id', quoteId).maybeSingle()
  if (readErr || !row) {
    // RLS 가 가린 것과 없는 것을 **가려 주지 않는다** — 번호를 떠보는 길을 막는다.
    console.warn(`[${TAG}] 그 견적을 읽지 못했다`, { quoteId, code: readErr?.code })
    return bad('그 견적을 바꿀 수 없습니다', 403)
  }
  if (String(row.status ?? '') === APPROVAL_STATUS) return bad(IN_APPROVAL)

  /**
   * **실주 사유 강제** — 네 길이 함께 쓰는 `lostSaveBlocked` 를 서버에서 다시 본다.
   *
   * ⚠ **보낸 번호(`lost_reason_id`)를 믿지 않는다.** 화면과 같은 꼴로 **고른 글자**를
   *   받아 서버가 `lostPatch` 로 번호를 찾는다(`/api/opportunity` · `/api/lost-gate`
   *   와 같은 꼴이다). 목록에 없는 글자면 번호가 비고, 그러면 문턱에 걸린다.
   *
   * ⚠ **만료일은 보낸 값이 아니라 작성일에서 센다**(`quoteExpiry`) — 화면이 보낸
   *   만료일을 믿으면 옛 날짜를 적어 기준일 문턱을 넘을 수 있다.
   *
   * ⚠ **기준일 전 건은 사유 없이도 실패로 바뀐다** — 그것이 12-03 의 정책이다
   *   (옛 건까지 소급하면 기억에 없는 건에 아무 사유나 고르게 된다). 그래서
   *   `lostSaveBlocked` 를 **무조건** 부르지 않는다 — 그 함수는 기준일과 무관하게
   *   「사유를 고르세요」를 먼저 돌려주므로, 그대로 쓰면 옛 건의 실패 처리가 막힌다.
   *
   * ✅ **2026-12-04 — 문턱을 켰다**(`ENFORCE_HERE = true`).
   *
   *   켜지 못하게 막고 있던 것은 `app/sales/page.tsx`(실적 현황)에 **사유를 고르는
   *   창이 없다**는 것이었다 — 켜면 그 화면에서 실패 처리가 죽는다. 같은 커밋에서
   *   그 화면에 **같은 창**(components/forecast/LostModal.tsx)을 붙였다. 이제 실주를
   *   적는 길 **다섯이 모두 한 창을 지나고**, 그 뒤를 이 문턱이 받는다.
   *
   *   화면도 같은 조건으로 미리 막는다 — `lib/lostReasonPolicy.ts` 의
   *   `quoteLostBlocked` 를 화면 둘과 이 라우트가 함께 쓴다(여기서는
   *   `enforcedFor` 가 그 속이다). 화면이 느슨하면 사람이 누르고 나서 400 을 본다.
   *
   *   ⚠ **기준일 전 건은 그대로 통과한다** — 12-03 정책이다. 켠 것은 「기준일 뒤
   *     만료되는 건」과 「지금 실주로 바꾸는 건」뿐이다.
   */
  const form = {
    label: String((body.lost as Record<string, unknown> | null)?.lost_reason ?? body.lost_reason ?? ''),
    note: String((body.lost as Record<string, unknown> | null)?.lost_note ?? reason ?? ''),
    competitor: String((body.lost as Record<string, unknown> | null)?.competitor ?? ''),
    lostAt: String((body.lost as Record<string, unknown> | null)?.lost_at ?? todayKST()).slice(0, 10),
  }
  let lost: Record<string, unknown> | null = null
  if (status === FAIL_STATUS) {
    const reasons = await loadReasons()
    const when = { expiry: quoteExpiry(String(row.quote_date ?? '').slice(0, 10)), changingNow: true }
    const sent = form.label.trim() !== ''
    if (sent || (ENFORCE_HERE && enforcedFor(when))) {
      const blocked = lostSaveBlocked(form, reasons, when)
      if (blocked) return bad(blocked)
    }
    if (sent) {
      const p = lostPatch(form, reasons)
      /**
       * 실주 **시점**은 서버가 정한다 — 보낸 값을 쓰면 과거로 적어 분석을 비튼다.
       * 실주 **날짜**(사람이 고른 날)는 그대로 쓴다. 둘은 다른 칸이다.
       */
      lost = {
        lost_reason_id: p.lost_reason_id,
        competitor: p.competitor,
        lost_at: new Date().toISOString(),
      }
    }
  }

  const base = { status, ...reasonPatch(status, reason) }
  /** 결재가 도는 동안은 못 바꾼다 — 조건부 UPDATE 로 둔다(0행이면 그 뜻이다). */
  const run = (patch: Record<string, unknown>) => sb
    .from('quotes')
    .update(patch)
    .eq('quote_id', quoteId)
    .neq('status', APPROVAL_STATUS)
    .select('quote_id')

  let { data, error } = await run(lost ? { ...base, ...lost } : base)
  // 사유 칸이 아직 없으면(db/lost_reasons_20261126.sql 미적용) **글자만** 적는다.
  if (error && lost && oppMissingColumn(error)) {
    console.warn(`[${TAG}] 실주 사유 칸이 아직 없다 — 글자만 적는다`, { code: error.code })
    ;({ data, error } = await run(base))
  }
  if (error) {
    console.error(`[${TAG}] update failed`, { quoteId, status, code: error.code })
    return NextResponse.json({ error: '상태를 바꾸지 못했습니다' }, { status: 500 })
  }
  if (!data || data.length === 0) {
    /**
     * 0행이 되는 길은 둘이다 — 지금 '결재중' 이거나, RLS 가 막았거나(남의 견적).
     * 어느 쪽이든 사람이 할 일은 같아 한 문구로 알린다(종전과 같은 말이다).
     */
    console.error(`[${TAG}] update 0행`, { quoteId, status })
    return bad(IN_APPROVAL)
  }

  /**
   * 연결된 포캐스트의 단계·금액을 맞춘다 — **올리는 쪽으로만** 간다.
   * 규칙은 `lib/forecastSync.ts` 한 곳이다. 포캐스트는 **남의 것일 수 있어**
   * service role 로 한다. 실패해도 상태 변경은 그대로다 — 콘솔에만 남긴다.
   */
  try {
    await syncForecastOf(supabaseAdmin, quoteId)
  } catch (e) {
    console.error(`[${TAG}] forecast sync failed`, { quoteId, error: (e as Error)?.message })
  }

  console.log(`[${TAG}] ${status}`, { quoteId, by: caller.email })
  return NextResponse.json({ ok: true })
}
