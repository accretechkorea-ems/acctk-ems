/**
 * 목표 금액 — `sales_targets` 담기·고치기·지우기 (2026-12-04, 낮 5부).
 *
 *   POST /api/sales-target   { engineerId, year, amount, orderAmount }
 *
 *   한 길로 셋을 다 한다 — 화면의 창이 하는 일이 「이 사람의 이 해 목표를 이렇게
 *   둔다」 하나이기 때문이다. 둘 다 비면 **지우기**다(화면도 그랬다).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   관리 화면이 브라우저 열쇠로 이 표를 직접 고쳤다. 막는 것은 RLS 하나였다.
 *   이 표는 실적 현황의 **달성률 분모**다 — 목표를 낮추면 모든 달성률이 올라간다.
 *
 * ── 무엇이 달라지나 ───────────────────────────────────────────────────────
 *   · 자격을 **라우트가 본다** — 관리 메뉴 권한(`admin`)이다. 화면의 「목표 금액
 *     관리」 카드는 super admin 으로 좁히지 않는다(관리 메뉴가 열리면 보인다) —
 *     **그 기준을 그대로** 옮겼다.
 *   · 어느 줄을 고칠지 **서버가 (사람, 해) 로 찾는다**. 화면이 들고 있던 목록으로
 *     찾으면 그 사이 담긴 줄을 못 보고 한 사람에게 두 줄을 만든다.
 *   · 쓰기는 service role 로 한다(「쓰기는 service role 라우트에서만」).
 *
 * ── 바뀌지 않는 것 ────────────────────────────────────────────────────────
 *   · 금액은 쉼표를 걷고 수로 본다. 빈 칸은 null 이다(「값 없음」과 0 은 다르다).
 *   · 하나만 적어도 저장된다 — 다른 쪽은 null 로 간다.
 *   · 수가 아니거나 음수면 「올바른 금액을 입력해주세요」다.
 *   · 분기 목표는 다루지 않는다 — 연간(quarter is null) 한 줄이다.
 *
 * ⚠ 이 표의 쓰기 GRANT 는 아직 회수하지 않는다 — 회수는 옮긴 표가 다 모인 뒤다.
 */

import { NextResponse } from 'next/server'
import { loadCaller } from '@/lib/apiCaller'
import { dbMessage } from '@/lib/apiError'
import {
  TARGET_BAD_AMOUNT, TARGET_BAD_AMOUNT_MESSAGE,
  TARGET_BAD_REQUEST, TARGET_BAD_REQUEST_MESSAGE,
  salesTargetRequest,
} from '@/lib/salesTargetWrite'

const TAG = 'sales-target'

const dbFail = (e: { code?: string | null; message?: string | null }, where: string) => {
  console.error(`[${TAG}] ${where} 실패`, e)
  return NextResponse.json({ error: dbMessage(e, TAG), code: e.code ?? '' }, { status: 400 })
}

export async function POST(req: Request) {
  // 화면의 「목표 금액 관리」 카드는 관리 메뉴 권한으로 열린다 — 같은 기준이다.
  const { error: authErr, sb } = await loadCaller(
    { kind: 'menu', keys: ['admin'] }, { tag: TAG, method: 'POST' })
  if (authErr) return authErr

  const want = salesTargetRequest(await req.json().catch(() => null))
  if ('code' in want) {
    const amountWrong = want.code === TARGET_BAD_AMOUNT
    return NextResponse.json({
      error: amountWrong ? TARGET_BAD_AMOUNT_MESSAGE : TARGET_BAD_REQUEST_MESSAGE,
      code: amountWrong ? TARGET_BAD_AMOUNT : TARGET_BAD_REQUEST,
    }, { status: 400 })
  }

  // 어느 줄인가 — **(사람, 해, 연간)** 으로 서버가 찾는다.
  const { data: existing, error: findErr } = await sb
    .from('sales_targets')
    .select('target_id')
    .eq('engineer_id', want.engineerId)
    .eq('year', want.year)
    .is('quarter', null)
    .maybeSingle()
  if (findErr) return dbFail(findErr, '목표 조회')

  // ── 둘 다 비었으면 지우기 ───────────────────────────────────────────────
  if (want.clear) {
    if (!existing) return NextResponse.json({ ok: true, action: 'none' })
    const { error } = await sb.from('sales_targets').delete().eq('target_id', existing.target_id)
    if (error) return dbFail(error, '지우기')
    return NextResponse.json({ ok: true, action: 'deleted' })
  }

  if (existing) {
    const { error } = await sb.from('sales_targets')
      .update({ target_amount: want.sales, order_target_amount: want.order })
      .eq('target_id', existing.target_id)
    if (error) return dbFail(error, '고치기')
    return NextResponse.json({ ok: true, action: 'updated' })
  }

  const { error } = await sb.from('sales_targets').insert({
    engineer_id: want.engineerId,
    year: want.year,
    quarter: null,
    target_amount: want.sales,
    order_target_amount: want.order,
  })
  if (error) return dbFail(error, '담기')
  return NextResponse.json({ ok: true, action: 'inserted' })
}
