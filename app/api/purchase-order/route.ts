import { adminClient } from '@/lib/supabase/admin'
import { dbMessage } from '@/lib/apiError'
import { applyOrderDate, syncForecastOf } from '@/lib/forecastSync'
import { pickOrderDate } from '@/lib/quoteOrderDate'
import { kstYmd, todayKST } from '@/lib/date'
import { DEVICE_PENDING } from '@/lib/deviceStatus'
import { draftsBlocked, type DeliveryDraft } from '@/lib/deliveryPending'
import { writeCustomerEvents } from '@/lib/customerEvents'
import { loadCaller } from '@/lib/apiCaller'
import { NextResponse } from 'next/server'
import { canViewMenu } from '@/lib/permissions'
import { memoSaveVerdict } from '@/lib/memoPerm'
import { loadTeamPerms, attachTeamPerm } from '@/lib/teamPermsServer'
import { josa } from '@/lib/josa'
import { gateAllows, GATE_BLOCK_MESSAGE, loadQuoteGates, SUBMITTED_STATUS } from '@/lib/approval/quoteApproval'
import { APPROVABLE_STATUSES } from '@/lib/quoteStatus'

/** 요청 메모 길이 상한. 화면도 같은 값으로 입력을 막는다. */
const REQUEST_MEMO_MAX = 500
/** 알림에 덧붙이는 메모 미리보기 길이. */
const MEMO_PREVIEW_MAX = 40

const supabaseAdmin = adminClient()

export async function POST(req: Request) {
  // 로그인·재직 확인만 공용 함수로 받는다 — **문턱은 아래에서 갈린다**:
  // 발주 메뉴가 있는 팀(또는 관리자)은 모든 견적, 그 밖에는 본인 견적만.
  const { error: authErr, caller } = await loadCaller({ kind: 'login' }, { tag: 'purchase-order', req })
  if (authErr) return authErr

  // 팀 권한 플래그 — caller 판정과 아래 알림 대상 선별에 함께 쓴다.
  // 발주·계산서 상태를 바꾸는 라우트다. 권한 변경이 즉시 반영돼야 해 캐시를 건너뛴다.
  const teamPerms = await loadTeamPerms({ fresh: true })

  const formData = await req.formData()
  const file = formData.get('file') as File | null
  const quoteId = formData.get('quoteId') as string | null
  const quoteNumber = formData.get('quoteNumber') as string | null
  const action = formData.get('action') as string | null

  if (!quoteId) return NextResponse.json({ error: '필수 값 누락' }, { status: 400 })

  // 권한: superadmin/발주 메뉴가 있는 팀은 모든 견적. 그 외에는 본인 견적(소유자)만 허용.
  // 모든 action 이 quoteId 를 필수로 받으므로(위 검증) 항상 소유자 판정이 가능하다.
  // service role(supabaseAdmin)로 조회해 RLS 를 우회하므로, 아래에서 engineer_id 를 명시적으로 비교한다.
  const privileged = canViewMenu(attachTeamPerm(teamPerms, caller), 'purchase')
  if (!privileged) {
    const { data: ownerQuote, error: ownerErr } = await supabaseAdmin
      .from('quotes')
      .select('engineer_id')
      .eq('quote_id', Number(quoteId))
      .single()
    if (ownerErr) console.error(' owner lookup failed', { action, quoteId, error: ownerErr })
    if (!ownerQuote || ownerQuote.engineer_id !== caller.engineer_id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  // ── 승인 게이트 (전자결재 6단계 B) ──
  //
  // 승인되지 않은 견적이 수주·회계 단계로 빠져나가지 못하게 막는다. 상태만 보면 안 된다 —
  // 반려·회수된 견적은 '견적중' 으로 돌아오지만 승인된 적이 없다(quoteApprovalKeys.ts 의 gateOf).
  //
  // 막는 범위를 **첫 전이에만** 둔다.
  //   · '결재중'           — 모든 action 을 막는다. 결재가 도는 동안은 아무것도 진행하지 않는다.
  //   · '견적중'·'수리중'  — 여기서 발주·세금계산서로 넘어가는 것이 첫 전이다. 게이트를 본다.
  //   · 발주 이후 상태     — **막지 않는다.** 이미 수주된 건의 주문완료·세금계산서·매출완료·일정
  //                          수정을 막으면, 배포 시점에 진행 중이던 견적이 중간에 끊긴다.
  //                          (발주서 재등록도 이 갈래라 그대로 된다.)
  const qid = Number(quoteId)
  const gateRes = await loadQuoteGates(supabaseAdmin, [qid])
  if (!gateRes.ok) {
    console.error('[purchase-order] 게이트 조회 실패', { action, quoteId, error: gateRes.error })
    return NextResponse.json({ error: gateRes.error }, { status: 500 })
  }
  const gateRow = gateRes.gates.get(qid)
  if (!gateRow) return NextResponse.json({ error: '견적을 찾을 수 없습니다.' }, { status: 404 })
  const firstTransition = (APPROVABLE_STATUSES as readonly string[]).includes(gateRow.status)
  // 메모만 고치는 것은 **전이가 아니다** — 결재가 도는 동안에도 적어 둘 수 있어야 한다.
  const movesForward = action !== 'save_memo'
  if (movesForward && (gateRow.status === SUBMITTED_STATUS || (firstTransition && !gateAllows(gateRow.gate)))) {
    console.warn('[purchase-order] 게이트 차단', { action, quoteId, status: gateRow.status, gate: gateRow.gate })
    return NextResponse.json({ error: GATE_BLOCK_MESSAGE }, { status: 409 })
  }

  // 로그: 누가 어떤 action 을 어떤 견적에 했는지 추적
  console.log('[purchase-order]', { action, quoteId, callerId: caller.engineer_id, callerEmail: caller.email, privileged, gate: gateRow.gate })

  const sender = caller
  const senderLabel = [sender.name, sender.position].filter(Boolean).join(' ') || caller.email

  // 발주서 업로드
  if (action === 'upload') {
    if (!file || !quoteNumber) return NextResponse.json({ error: '파일 또는 견적번호 누락' }, { status: 400 })

    const arrayBuffer = await file.arrayBuffer()

    // PDF 파일 시그니처 검증 (magic bytes: %PDF = 0x25 0x50 0x44 0x46)
    const header = new Uint8Array(arrayBuffer.slice(0, 4))
    if (header[0] !== 0x25 || header[1] !== 0x50 || header[2] !== 0x44 || header[3] !== 0x46) {
      return NextResponse.json({ error: 'PDF 파일만 업로드 가능합니다.' }, { status: 400 })
    }

    const fileName = `${quoteNumber}_${Date.now()}.pdf`
    const { error: uploadError } = await supabaseAdmin.storage
      .from('purchase_orders')
      .upload(fileName, arrayBuffer, { contentType: 'application/pdf', upsert: true })

    if (uploadError) return NextResponse.json({ error: dbMessage(uploadError, 'purchase-order') }, { status: 500 })

    const deliveryMethod = formData.get('deliveryMethod') as string | null
    const deliveryAddress = formData.get('deliveryAddress') as string | null
    // 견적 작성자가 남기는 요청 메모. 영업관리가 쓰는 order_memo 와 다른 칸이라 서로 덮어쓰지 않는다.
    // **보낸 경우에만** 갱신한다 — 발주서만 다시 올리는 길에서 빈 값이 기존 메모를 지웠다
    // (화면이 메모 칸을 늘 빈 채로 열어 두었기 때문이다. 지금은 메모를 따로 고친다).
    const rawMemo = formData.get('requestMemo') as string | null
    const requestMemo = (rawMemo ?? '').trim().slice(0, REQUEST_MEMO_MAX)

    /**
     * **발주일** — 사람이 고른 날(기본 오늘·미래 불가)의 09:00 KST 다 (2026-12-02).
     *
     * 전에는 「발주서를 올린 순간」이었다. 발주서는 며칠 지나 올라오는 일이 흔해서
     * (주말·출장·메일 확인) 11월 말 발주가 12월 실적으로 잡혔다. 규칙은
     * lib/quoteOrderDate.ts 하나이고 화면도 같은 함수로 막는다 — 서버가 마지막으로 본다.
     */
    const picked = pickOrderDate(formData.get('orderDate') as string | null, todayKST())
    if (!picked.ok) return NextResponse.json({ error: picked.error }, { status: 400 })

    const { error: updErr } = await supabaseAdmin.from('quotes').update({
      status: '발주(주문 대기)',
      purchase_order_url: `purchase_orders/${fileName}`,
      purchase_order_at: picked.at,
      delivery_method: deliveryMethod || null,
      delivery_info: deliveryAddress || null,
      ...(rawMemo === null ? null : { order_request_memo: requestMemo || null }),
    }).eq('quote_id', Number(quoteId))
    if (updErr) console.error(' quotes update failed', { action, quoteId, error: updErr })

    // ── 납품 예정 장비(E) ────────────────────────────────────────────
    //
    // 장비를 파는 견적이면 창이 「납품 예정 장비」를 함께 보낸다. 그 줄을 **여기서**
    // 만든다 — 발주 상태 변경과 **한 번의 요청**으로 묶는다.
    // 장비를 넣지 못하면 **발주 상태를 되돌린다**(반쪽으로 끝나지 않게).
    const rawDevices = formData.get('devices') as string | null
    if (rawDevices) {
      const made = await insertPendingDevices(supabaseAdmin, Number(quoteId), rawDevices, caller.engineer_id)
      if (!made.ok) {
        await supabaseAdmin.from('quotes').update({
          status: '견적중', purchase_order_url: null, purchase_order_at: null,
        }).eq('quote_id', Number(quoteId))
        console.error('[purchase-order] 납품 예정 장비 실패 — 발주를 되돌렸다', { quoteId, error: made.error })
        return NextResponse.json({ error: `납품 예정 장비를 만들지 못했습니다: ${made.error}` }, { status: 500 })
      }
    }

    // 연결된 포캐스트를 **수주**로 올린다(2026-11-26) — 단계·금액·수주일(= 발주일).
    // 규칙은 lib/forecastSync.ts 한 곳이고 **올리는 쪽으로만** 간다. 실패해도 발주는 그대로다.
    await syncForecastOf(supabaseAdmin, Number(quoteId))
    // 고른 발주일을 **종료일·수주 전환 이력**에도 맞춘다(2026-12-02) — 셋이 한 날이어야 한다.
    await applyOrderDate(supabaseAdmin, Number(quoteId), picked.at, caller.engineer_id)

    // 알림에 메모 첫 줄을 덧붙인다 — 목록을 열기 전에 무슨 건인지 보이게.
    const memoPreview = requestMemo.split('\n')[0].trim().slice(0, MEMO_PREVIEW_MAX)

    // 영업관리팀 + superadmin 알림
    const { data: allEng, error: engErr } = await supabaseAdmin
      .from('engineers')
      .select('engineer_id, teams, permission_level, resigned_date')
    if (engErr) console.error(' engineers lookup failed', { action, quoteId, error: engErr })

    const targets = (allEng || []).filter((e: { engineer_id: number; teams: string | null; permission_level: string; resigned_date: string | null }) =>
      canViewMenu(attachTeamPerm(teamPerms, e), 'purchase') && !e.resigned_date && e.engineer_id !== caller.engineer_id
    )

    if (targets.length > 0) {
      const { error: notiErr } = await supabaseAdmin.from('notifications').insert(
        targets.map((m: { engineer_id: number }) => ({
          engineer_id: m.engineer_id,
          title: '📦 발주서 등록',
          message: memoPreview
            ? `${senderLabel}${josa(senderLabel, '이')} 발주서를 등록했습니다. [${quoteNumber}] 메모: ${memoPreview}`
            : `${senderLabel}${josa(senderLabel, '이')} 발주서를 등록했습니다. [${quoteNumber}]`,
          type: 'purchase_order',
          link: '/purchase',
          is_read: false,
        }))
      )
      if (notiErr) console.error(' notification insert failed', { action, quoteId, targets: targets.length, error: notiErr })
    }
    return NextResponse.json({ success: true })
  }

  // 주문완료 처리
  if (action === 'complete_order') {
    const shippingDate = formData.get('shippingDate') as string | null
    // 메모는 **보낸 경우에만** 갱신한다 — 목록의 메모 팝오버가 따로 저장하기 때문에
    // 이 길에서는 아예 보내지 않는 경우가 있다(안 보낸 칸을 null 로 지우면 안 된다).
    const orderMemo = formData.get('orderMemo') as string | null

    const { data: quote, error: quoteErr } = await supabaseAdmin
      .from('quotes')
      .select('quote_number, engineer_id')
      .eq('quote_id', Number(quoteId))
      .single()
    if (quoteErr) console.error(' quote lookup failed', { action, quoteId, error: quoteErr })

    const { error: updErr } = await supabaseAdmin.from('quotes').update({
      status: '주문완료',
      shipping_date: shippingDate || null,
      ...(orderMemo === null ? null : { order_memo: orderMemo.trim() || null }),
      order_completed_at: new Date().toISOString(),
      order_completed_by: senderLabel,
    }).eq('quote_id', Number(quoteId))
    if (updErr) console.error(' quotes update failed', { action, quoteId, error: updErr })

    // 견적 발행자에게 알림
    if (quote?.engineer_id && quote.engineer_id !== caller.engineer_id) {
      const { error: notiErr } = await supabaseAdmin.from('notifications').insert({
        engineer_id: quote.engineer_id,
        title: '✅ 주문 완료',
        message: `[${quote.quote_number}] 주문이 완료되었습니다.${shippingDate ? ` 출하 예정: ${shippingDate}` : ''}`,
        type: 'order_completed',
        link: '/sales',
        is_read: false,
      })
      if (notiErr) console.error(' notification insert failed', { action, quoteId, error: notiErr })
    }
    return NextResponse.json({ success: true })
  }

  // 세금계산서 발행 요청
  if (action === 'request_tax') {
    const taxDate = formData.get('taxDate') as string | null

    const { error: updErr } = await supabaseAdmin.from('quotes').update({
      status: '세금계산서 요청',
      tax_invoice_date: taxDate || null,
      tax_invoice_requested_at: new Date().toISOString(),
    }).eq('quote_id', Number(quoteId))
    if (updErr) console.error(' quotes update failed', { action, quoteId, error: updErr })

    const { data: taxAllEng, error: taxEngErr } = await supabaseAdmin
      .from('engineers')
      .select('engineer_id, teams, permission_level, resigned_date')
    if (taxEngErr) console.error(' engineers lookup failed', { action, quoteId, error: taxEngErr })

    const taxTargets = (taxAllEng || []).filter((e: { engineer_id: number; teams: string | null; permission_level: string; resigned_date: string | null }) =>
      canViewMenu(attachTeamPerm(teamPerms, e), 'purchase') && !e.resigned_date && e.engineer_id !== caller.engineer_id
    )

    const { data: quote, error: quoteErr } = await supabaseAdmin
      .from('quotes')
      .select('quote_number')
      .eq('quote_id', Number(quoteId))
      .single()
    if (quoteErr) console.error(' quote lookup failed', { action, quoteId, error: quoteErr })

    if (taxTargets.length > 0) {
      const { error: notiErr } = await supabaseAdmin.from('notifications').insert(
        taxTargets.map((m: { engineer_id: number }) => ({
          engineer_id: m.engineer_id,
          title: '🧾 세금계산서 발행 요청',
          message: `${senderLabel}${josa(senderLabel, '이')} 세금계산서 발행을 요청했습니다. [${quote?.quote_number}]${taxDate ? ` 요청일: ${taxDate}` : ''}`,
          type: 'tax_invoice_request',
          link: '/purchase',
          is_read: false,
        }))
      )
      if (notiErr) console.error(' notification insert failed', { action, quoteId, targets: taxTargets.length, error: notiErr })
    }
    return NextResponse.json({ success: true })
  }

  // 세금계산서 발행완료
  if (action === 'complete_tax') {
    const { data: quote, error: quoteErr } = await supabaseAdmin
      .from('quotes')
      .select('quote_number, engineer_id, opportunity_id')
      .eq('quote_id', Number(quoteId))
      .single()
    if (quoteErr) console.error(' quote lookup failed', { action, quoteId, error: quoteErr })

    const { error: updErr } = await supabaseAdmin.from('quotes').update({
      status: '매출완료',
      tax_invoice_completed_at: new Date().toISOString(),
      tax_completed_by: senderLabel,
    }).eq('quote_id', Number(quoteId))
    if (updErr) console.error(' quotes update failed', { action, quoteId, error: updErr })

    // 매출이 확정되면 연결된 영업기회를 종료한다(closed_at 기록).
    // 영업 단계는 수주까지만 다루고, 그 뒤 회계 흐름은 quotes.status 가 담당한다.
    // 이미 종료된 건은 최초 종료 시점을 덮지 않는다. 실패해도 매출 처리는 되돌리지 않는다.
    if (!updErr && quote?.opportunity_id) {
      const { error: oppErr } = await supabaseAdmin
        .from('sales_opportunities')
        .update({ closed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('opportunity_id', quote.opportunity_id)
        .is('closed_at', null)
      if (oppErr) console.error(' opportunity auto-close failed', { action, quoteId, opportunityId: quote.opportunity_id, error: oppErr })
    }

    if (quote?.engineer_id && quote.engineer_id !== caller.engineer_id) {
      const { error: notiErr } = await supabaseAdmin.from('notifications').insert({
        engineer_id: quote.engineer_id,
        title: '🎉 세금계산서 발행 완료',
        message: `[${quote.quote_number}] 세금계산서가 발행되었습니다. 매출 완료 처리되었습니다.`,
        type: 'tax_invoice_completed',
        link: '/sales',
        is_read: false,
      })
      if (notiErr) console.error(' notification insert failed', { action, quoteId, error: notiErr })
    }
    return NextResponse.json({ success: true })
  }

  // 출하일정/메모 수정
  if (action === 'update_schedule') {
    const shippingDate = formData.get('shippingDate') as string | null
    /**
     * **발주일 고치기** (2026-12-02) — 보낸 경우에만 손댄다.
     *
     * 문턱은 이 라우트의 공통 판정이 이미 세웠다(발주 메뉴가 있는 팀·관리자, 또는
     * **그 견적의 작성자**). 미래 날짜는 여기서 한 번 더 막는다 — 화면을 고쳐도 통하지 않게.
     */
    const rawOrderDate = formData.get('orderDate') as string | null
    const pickedEdit = rawOrderDate === null ? null : pickOrderDate(rawOrderDate, todayKST())
    if (pickedEdit && !pickedEdit.ok) return NextResponse.json({ error: pickedEdit.error }, { status: 400 })
    // 메모는 **보낸 경우에만** 갱신한다 — 목록의 메모 팝오버가 따로 저장하기 때문에
    // 이 길에서는 아예 보내지 않는 경우가 있다(안 보낸 칸을 null 로 지우면 안 된다).
    const orderMemo = formData.get('orderMemo') as string | null

    const { data: quote, error: quoteErr } = await supabaseAdmin
      .from('quotes')
      .select('quote_number, engineer_id, customer_id, purchase_order_at')
      .eq('quote_id', Number(quoteId))
      .single()
    if (quoteErr) console.error(' quote lookup failed', { action, quoteId, error: quoteErr })

    // 발주일이 **정말 바뀌었나** — 같은 날을 다시 보낸 것은 바꾼 것이 아니다.
    const beforeAt = quote?.purchase_order_at ?? null
    const beforeDate = beforeAt ? kstYmd(beforeAt).slice(0, 10) : ''
    const orderMoved = !!(pickedEdit && pickedEdit.ok && beforeAt && pickedEdit.date !== beforeDate)

    const { error: updErr } = await supabaseAdmin.from('quotes').update({
      shipping_date: shippingDate || null,
      ...(orderMoved && pickedEdit.ok ? { purchase_order_at: pickedEdit.at } : null),
      ...(orderMemo === null ? null : { order_memo: orderMemo.trim() || null }),
    }).eq('quote_id', Number(quoteId))
    if (updErr) console.error(' quotes update failed', { action, quoteId, error: updErr })

    // 바꿨으면 **자국을 남기고** 포캐스트의 종료일·수주 전환 이력도 같은 날로 맞춘다.
    if (orderMoved && pickedEdit.ok) {
      await applyOrderDate(supabaseAdmin, Number(quoteId), pickedEdit.at, caller.engineer_id)
      if (quote?.customer_id) {
        await writeCustomerEvents(supabaseAdmin, [{
          customer_id: quote.customer_id,
          event_type: 'quote_order_date_changed',
          occurred_at: new Date().toISOString(),
          actor_engineer_id: caller.engineer_id,
          payload: {
            quote_id: Number(quoteId),
            quote_number: quote?.quote_number ?? null,
            before: beforeDate || null,
            after: pickedEdit.date,
          },
        }])
      }
    }

    if (quote?.engineer_id && quote.engineer_id !== caller.engineer_id) {
      const parts: string[] = []
      if (shippingDate) parts.push(`출하 예정: ${shippingDate}`)
      if (orderMemo) parts.push(`메모: ${orderMemo}`)
      const { error: notiErr } = await supabaseAdmin.from('notifications').insert({
        engineer_id: quote.engineer_id,
        title: '📅 출하일정/메모 업데이트',
        message: `[${quote.quote_number}] ${senderLabel}${josa(senderLabel, '이')} 일정/메모를 수정했습니다.${parts.length > 0 ? ' ' + parts.join(' / ') : ''}`,
        type: 'schedule_updated',
        link: '/sales',
        is_read: false,
      })
      if (notiErr) console.error(' notification insert failed', { action, quoteId, error: notiErr })
    }
    return NextResponse.json({ success: true })
  }

  /**
   * 메모만 저장한다 — 파일 없이, 상태도 건드리지 않는다.
   *
   * 메모를 고치는 길이 「발주서 등록」 모달 안에만 있어서, 올리고 나면 자기가 쓴 요청 메모를
   * 다시 볼 수도 고칠 수도 없었다. 그래서 메모를 **따로** 뗀다.
   *
   *   requestMemo — 견적 작성자가 쓴 요청. **작성자 본인 또는 영업관리**만 고친다.
   *   orderMemo   — 영업관리가 쓴 메모. 영업관리만 고친다.
   *
   * 둘 다 **보낸 칸만** 갱신한다(안 보낸 칸은 그대로 둔다 — 서로 덮어쓰지 않는다).
   */
  if (action === 'save_memo') {
    const rawRequest = formData.get('requestMemo') as string | null
    const rawOrder = formData.get('orderMemo') as string | null

    // 판정은 화면과 **같은 함수**로 한다(lib/memoPerm.ts) — 라우트 안에 규칙을 또 적으면
    // 화면 쪽과 조용히 갈린다. 남의 견적은 위에서 이미 걸러지지만, 여기서 한 번 더 본다.
    const { data: ownerRow } = await supabaseAdmin
      .from('quotes').select('engineer_id').eq('quote_id', Number(quoteId)).maybeSingle()
    const verdict = memoSaveVerdict({
      privileged,
      isOwner: !!ownerRow && ownerRow.engineer_id === caller.engineer_id,
      hasRequestMemo: rawRequest !== null,
      hasOrderMemo: rawOrder !== null,
    })
    if (!verdict.ok) {
      console.warn('[purchase-order] memo 거절', { quoteId, status: verdict.status, reason: verdict.reason })
      return NextResponse.json({ error: verdict.reason }, { status: verdict.status })
    }

    const patch: Record<string, string | null> = {}
    if (rawRequest !== null) patch.order_request_memo = rawRequest.trim().slice(0, REQUEST_MEMO_MAX) || null
    if (rawOrder !== null) patch.order_memo = rawOrder.trim().slice(0, REQUEST_MEMO_MAX) || null

    const { error: memoErr } = await supabaseAdmin.from('quotes').update(patch).eq('quote_id', Number(quoteId))
    if (memoErr) {
      console.error('[purchase-order] memo update failed', { quoteId, error: memoErr })
      return NextResponse.json({ error: '메모를 저장하지 못했습니다.' }, { status: 500 })
    }
    return NextResponse.json({ success: true, ...patch })
  }

  return NextResponse.json({ error: '알 수 없는 action' }, { status: 400 })
}

export async function GET(req: Request) {
  // 발주서 PDF 서명 — 로그인·재직 확인만 한다. **그 파일이 실제 발주서인지**는 아래에서
  // 조회로 확인한다(종전과 같다. 읽기라 팀 권한 캐시를 그대로 쓴다).
  const { error: authErr, sb: supabase } = await loadCaller({ kind: 'login' }, { tag: 'purchase-order', method: 'GET' })
  if (authErr) return authErr

  const { searchParams } = new URL(req.url)
  const path = searchParams.get('path')
  if (!path) return NextResponse.json({ error: 'path required' }, { status: 400 })

  // 경로 정규화 및 순회 공격 방지
  const safePath = path.replace(/\.\./g, '').replace(/^\/+/, '')
  const fileName = safePath.startsWith('purchase_orders/')
    ? safePath.slice('purchase_orders/'.length)
    : safePath

  if (!fileName || fileName.includes('/')) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
  }

  // DB에서 해당 파일이 실제 발주서인지 확인 (RLS 적용됨)
  const { count, error: countErr } = await supabase
    .from('quotes')
    .select('quote_id', { count: 'exact', head: true })
    .eq('purchase_order_url', `purchase_orders/${fileName}`)
  if (countErr) console.error(' GET quote lookup failed', { fileName, error: countErr })
  if (!count || count === 0) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const { data, error } = await supabaseAdmin.storage
    .from('purchase_orders')
    .createSignedUrl(fileName, 600)

  if (error || !data?.signedUrl) return NextResponse.json({ error: 'URL 생성 실패' }, { status: 500 })
  return NextResponse.json({ signedUrl: data.signedUrl })
}

/**
 * 발주서 등록이 만드는 **납품 예정 장비** (2026-11-26).
 *
 * 창이 보낸 줄을 그대로 믿지 않는다 — 장비명·사업장·설치 예정월 셋을 서버가 다시 본다
 * (창의 검사는 거들 뿐이다). 한 줄이라도 모자라면 **아무것도 만들지 않는다**.
 * 만든 줄에는 `source_quote_id` 를 적어 둔다 — 발주가 취소되면 그 줄만 숨긴다.
 *
 * 칸이 아직 없는 DB(42703)에서는 **만들지 않고 그냥 지나간다** — 발주 자체는 끝난다.
 */
async function insertPendingDevices(
  sb: ReturnType<typeof adminClient>,
  quoteId: number,
  raw: string,
  actorId: number | null,
): Promise<{ ok: true; made: number } | { ok: false; error: string }> {
  let drafts: DeliveryDraft[]
  try {
    const parsed = JSON.parse(raw)
    drafts = Array.isArray(parsed) ? parsed as DeliveryDraft[] : []
  } catch {
    return { ok: false, error: '장비 목록을 읽지 못했습니다' }
  }
  if (drafts.length === 0) return { ok: true, made: 0 }
  const blocked = draftsBlocked(drafts)
  if (blocked) return { ok: false, error: blocked }

  const rows = drafts.map(d => ({
    customer_id: d.customer_id,
    device_name: d.device_name.trim(),
    device_name2: d.device_name2.trim() || null,
    option: d.option.trim() || null,
    status: DEVICE_PENDING,
    install_due_month: d.install_due_month,
    source_quote_id: quoteId,
    master_pending: d.master_pending === true,
  }))
  const { data, error } = await sb.from('devices').insert(rows).select('device_id, customer_id, device_name, device_name2, install_due_month')
  if (error) {
    if (error.code === '42703' || error.code === 'PGRST204') {
      console.warn('[purchase-order] devices 의 납품 예정 칸이 아직 없다 — 장비를 만들지 않고 지나간다', error.code)
      return { ok: true, made: 0 }
    }
    return { ok: false, error: dbMessage(error, 'purchase-order') }
  }
  // 사업장 활동 이력에 「납품 예정 등록」으로 남는다.
  const now = new Date().toISOString()
  await writeCustomerEvents(sb, (data ?? [])
    .filter(r => Number.isInteger(Number(r.customer_id)) && Number(r.customer_id) > 0)
    .map(r => ({
      customer_id: Number(r.customer_id),
      event_type: 'device_edited' as const,
      occurred_at: now,
      actor_engineer_id: actorId,
      payload: {
        mode: 'delivery_pending',
        device_id: Number(r.device_id),
        device: [r.device_name, r.device_name2].filter(Boolean).join(' ') || null,
        changes: [{ field: 'install_due_month', label: '설치 예정월', before: null, after: String(r.install_due_month ?? '') }],
      },
    })))
  return { ok: true, made: (data ?? []).length }
}
