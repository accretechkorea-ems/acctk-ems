/**
 * 부대비용 단가 — `expense_presets` 담기·고치기·지우기 (2026-12-04, 낮 5부).
 *
 *   POST   /api/expense-preset   { itemName, unitPrice }
 *   PATCH  /api/expense-preset   { presetId, itemName, unitPrice }
 *   DELETE /api/expense-preset   { presetId }
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   관리 화면이 브라우저 열쇠로 이 표를 직접 고치고 있었다. 화면의 「관리하기」
 *   단추는 super admin 에게만 열리지만 그것은 **단추의 생김새**다 — 막는 것은
 *   RLS 하나였다. 이 표는 앞으로 쓰는 모든 견적의 부대비용 단가를 정한다.
 *
 * ── 무엇이 달라지나 ───────────────────────────────────────────────────────
 *   · 자격을 **라우트가 본다**(`superadmin`) — 화면의 단추와 같은 기준이다.
 *   · `display_order` 를 서버가 정한다. 지금 가장 큰 값 + 1 이다 — 화면이 들고
 *     있던 목록으로 셈하면 그 사이 담긴 줄과 같은 수가 된다(/api/team 과 같은 생각).
 *   · 쓰기는 service role 로 한다(「쓰기는 service role 라우트에서만」).
 *
 * ── 바뀌지 않는 것 ────────────────────────────────────────────────────────
 *   · 항목명은 다듬어 담고, 비면 「항목명을 입력해주세요」다(화면도 먼저 본다).
 *   · 단가는 `parseInt(…) || 0` — 글자가 섞이면 앞의 수만 읽는다(화면이 하던 그대로).
 *   · 담을 때 `is_active: true` 다.
 *   · 지우기는 **되돌릴 수 없다**. 이미 저장된 견적의 부대비용에는 영향이 없다
 *     (견적이 저장 시점 단가를 quote_expenses 에 복사해 둔다).
 *
 * ⚠ 이 표의 쓰기 GRANT 는 아직 회수하지 않는다 — 회수는 옮긴 표가 다 모인 뒤다.
 */

import { NextResponse } from 'next/server'
import { loadCaller } from '@/lib/apiCaller'
import { dbMessage } from '@/lib/apiError'
import {
  PRESET_BAD_REQUEST, PRESET_BAD_REQUEST_MESSAGE,
  PRESET_NAME_REQUIRED, PRESET_NAME_REQUIRED_MESSAGE,
  PRESET_NOT_FOUND, PRESET_NOT_FOUND_MESSAGE,
  presetIdOf, presetInput,
} from '@/lib/expensePresetWrite'

const TAG = 'expense-preset'

const bad = (message: string, code: string, status = 400) =>
  NextResponse.json({ error: message, code }, { status })

const dbFail = (e: { code?: string | null; message?: string | null }, where: string) => {
  console.error(`[${TAG}] ${where} 실패`, e)
  return NextResponse.json({ error: dbMessage(e, TAG), code: e.code ?? '' }, { status: 400 })
}

/** 꼴을 가르고, 아니면 그 자리에서 응답을 만든다. */
const inputOf = (body: unknown) => {
  const got = presetInput(body)
  if ('code' in got) {
    return {
      error: got.code === PRESET_NAME_REQUIRED
        ? bad(PRESET_NAME_REQUIRED_MESSAGE, PRESET_NAME_REQUIRED)
        : bad(PRESET_BAD_REQUEST_MESSAGE, PRESET_BAD_REQUEST),
    }
  }
  return { input: got }
}

export async function POST(req: Request) {
  const { error: authErr, sb } = await loadCaller({ kind: 'superadmin' }, { tag: TAG, method: 'POST' })
  if (authErr) return authErr

  const { error: badInput, input } = inputOf(await req.json().catch(() => null))
  if (badInput) return badInput

  // 맨 뒤에 붙인다 — **지금 가장 큰 값**을 읽어 +1 한다.
  const { data: last, error: maxErr } = await sb
    .from('expense_presets')
    .select('display_order')
    .order('display_order', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (maxErr) return dbFail(maxErr, '순서 조회')

  const { data: made, error } = await sb.from('expense_presets').insert({
    item_name: input.itemName,
    unit_price: input.unitPrice,
    display_order: Number(last?.display_order ?? 0) + 1,
    is_active: true,
  }).select().single()
  if (error) return dbFail(error, '담기')

  return NextResponse.json({ ok: true, preset: made })
}

export async function PATCH(req: Request) {
  const { error: authErr, sb } = await loadCaller({ kind: 'superadmin' }, { tag: TAG, method: 'PATCH' })
  if (authErr) return authErr

  const body = await req.json().catch(() => null)
  const presetId = presetIdOf(body)
  if (presetId === null) return bad(PRESET_BAD_REQUEST_MESSAGE, PRESET_BAD_REQUEST)
  const { error: badInput, input } = inputOf(body)
  if (badInput) return badInput

  // 순서·활성 여부는 **건드리지 않는다** — 창이 묻는 것은 이름과 단가 둘뿐이다.
  const { data: saved, error } = await sb.from('expense_presets')
    .update({ item_name: input.itemName, unit_price: input.unitPrice })
    .eq('preset_id', presetId)
    .select()
    .maybeSingle()
  if (error) return dbFail(error, '고치기')
  if (!saved) return bad(PRESET_NOT_FOUND_MESSAGE, PRESET_NOT_FOUND, 404)

  return NextResponse.json({ ok: true, preset: saved })
}

export async function DELETE(req: Request) {
  const { error: authErr, sb } = await loadCaller({ kind: 'superadmin' }, { tag: TAG, method: 'DELETE' })
  if (authErr) return authErr

  const presetId = presetIdOf(await req.json().catch(() => null))
  if (presetId === null) return bad(PRESET_BAD_REQUEST_MESSAGE, PRESET_BAD_REQUEST)

  const { data: gone, error } = await sb.from('expense_presets')
    .delete()
    .eq('preset_id', presetId)
    .select('preset_id')
    .maybeSingle()
  if (error) return dbFail(error, '지우기')
  if (!gone) return bad(PRESET_NOT_FOUND_MESSAGE, PRESET_NOT_FOUND, 404)

  return NextResponse.json({ ok: true })
}
