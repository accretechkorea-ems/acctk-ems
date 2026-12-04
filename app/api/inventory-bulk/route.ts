/**
 * 엑셀 일괄 입·출고 — `bulk_uploads` · `inventory_items` · `inventory_logs`
 * (2026-12-04, 낮 5부).
 *
 *   POST /api/inventory-bulk   { type: 'out', fileName: '…xlsx', rows: [ … ] }
 *   ← { ok: true, results: [{ partCode, itemName, qty, success, error? }, … ] }
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   브라우저가 표 셋을 직접 고치고 있었다. 수량은 **화면이 셈한 값**이었고,
 *   출고는 재고를 **줄이는** 일이다. 콘솔에서 이 길을 그대로 흉내 내면 아무 품목의
 *   수량이나 적어 넣을 수 있었다(막는 것은 RLS 하나였다).
 *
 * ── 무엇이 달라지나 ───────────────────────────────────────────────────────
 *   · 지금 수량을 **서버가 읽고 서버가 셈한다**. 화면은 새 수량을 보내지 않는다.
 *   · 누가 올렸는지는 세션이 정한다(`caller.engineer_id`).
 *   · 재고 메뉴 권한을 본다 — 화면(`usePageGuard`)이 보던 것과 같은 열쇠다.
 *
 * ── 바뀌지 않는 것 ────────────────────────────────────────────────────────
 *   · 시트를 읽는 일(xlsx)은 **브라우저가 한다** — 라우트로는 읽어 낸 줄이 온다.
 *     칸을 꺼내는 규칙은 lib/inventoryBulk.ts 로 글자 하나 바꾸지 않고 옮겼다.
 *   · 줄마다의 판정 순서와 결과 문구 — 부품코드 없음 → 미등록 부품코드 →
 *     수량 오류 → 재고 부족. 결과표의 모양도 그대로다.
 *   · 한 줄이 실패해도 **나머지는 계속 간다**(일괄의 성질이다).
 *   · 기록 넣기가 실패하면 그 줄의 수량을 **되돌린다**(종전 그대로).
 *   · 같은 품목이 여러 줄에 나오면 앞 줄의 결과를 **메모리에서 이어 받는다** —
 *     종전에 화면이 liveItems 를 고쳐 가며 하던 그것이다.
 *   · `bulk_uploads` 를 만들지 못해도 **멈추지 않는다**(기록용 줄이다). 그때는
 *     bulk_upload_id 가 null 로 들어간다 — 종전과 같다.
 *
 * ⚠ 줄 수에 윗한계를 두지 않았다 — 지금 화면에도 없다. 보고서 「판단 필요」.
 * ⚠ 이 표들의 쓰기 GRANT 는 아직 회수하지 않는다 — 회수는 옮긴 표가 다 모인 뒤다.
 */

import { NextRequest, NextResponse } from 'next/server'
import { loadCaller } from '@/lib/apiCaller'
import {
  BULK_BAD_QTY, BULK_BAD_REQUEST, BULK_BAD_REQUEST_MESSAGE,
  BULK_NO_PART_CODE, BULK_UNKNOWN_PART,
  bulkFields, bulkItemPatch, bulkNote, bulkRequest, bulkShortText,
  type BulkResult,
} from '@/lib/inventoryBulk'

const TAG = 'inventory-bulk'

type Item = { item_id: number; part_code: string | null; item_name: string | null; quantity: number }

export async function POST(req: NextRequest) {
  const { error: authErr, caller, sb } = await loadCaller(
    { kind: 'menu', keys: ['inventory'] }, { tag: TAG, method: 'POST' })
  if (authErr) return authErr

  const want = bulkRequest(await req.json().catch(() => null))
  if ('code' in want) {
    return NextResponse.json({ error: BULK_BAD_REQUEST_MESSAGE, code: BULK_BAD_REQUEST }, { status: 400 })
  }
  const { type, rows } = want

  // ── ① 올린 기록 한 줄 — 만들지 못해도 멈추지 않는다 ─────────────────────
  const { data: bulkData, error: bulkErr } = await sb.from('bulk_uploads').insert({
    engineer_id: caller.engineer_id,
    upload_type: type,
    file_name: want.fileName,
    row_count: rows.length,
    success_count: 0,
    fail_count: 0,
  }).select().single()
  if (bulkErr) console.error(`[${TAG}] 올린 기록 만들기 실패`, bulkErr)
  const bulkId = bulkData?.upload_id ?? null

  // ── ② 지금 재고는 **서버가 읽는다** ─────────────────────────────────────
  const { data: latestItems, error: itemsErr } = await sb
    .from('inventory_items')
    .select('item_id, part_code, item_name, quantity')
  if (itemsErr) {
    console.error(`[${TAG}] 품목 조회 실패`, itemsErr)
    return NextResponse.json({ error: '품목을 읽지 못했습니다', code: itemsErr.code ?? '' }, { status: 400 })
  }
  const liveItems: Item[] = (latestItems as Item[]) ?? []

  const results: BulkResult[] = []
  let successCount = 0

  for (const row of rows) {
    const f = bulkFields(row, type)
    const qty = f.qty

    if (!f.partCode) { results.push({ partCode: '-', itemName: null, qty, success: false, error: BULK_NO_PART_CODE }); continue }
    const item = liveItems.find(i => i.part_code === f.partCode)
    if (!item) { results.push({ partCode: f.partCode, itemName: null, qty, success: false, error: BULK_UNKNOWN_PART }); continue }
    if (qty <= 0) { results.push({ partCode: f.partCode, itemName: item.item_name, qty, success: false, error: BULK_BAD_QTY }); continue }
    if (type === 'out' && item.quantity < qty) {
      results.push({ partCode: f.partCode, itemName: item.item_name, qty, success: false, error: bulkShortText(item.quantity) })
      continue
    }

    const newQty = type === 'out' ? item.quantity - qty : item.quantity + qty
    const { error: e1 } = await sb.from('inventory_items')
      .update(bulkItemPatch(f, type, newQty))
      .eq('item_id', item.item_id)
    if (e1) { results.push({ partCode: f.partCode, itemName: item.item_name, qty, success: false, error: e1.message }); continue }

    const { error: e2 } = await sb.from('inventory_logs').insert({
      item_id: item.item_id,
      engineer_id: caller.engineer_id,
      quantity_out: qty,
      log_type: type,
      outlet_company: f.outletCompany,
      reason: f.reason,
      note: bulkNote(f, type),
      bulk_upload_id: bulkId,
      logged_at: new Date().toISOString(),
    })
    if (e2) {
      // 수량만 바뀐 채 남지 않게 **되돌린다**(종전 그대로).
      await sb.from('inventory_items').update({ quantity: item.quantity }).eq('item_id', item.item_id)
      results.push({ partCode: f.partCode, itemName: item.item_name, qty, success: false, error: e2.message })
      continue
    }

    // 같은 품목이 다음 줄에 또 나오면 **이 결과를 이어 받는다**.
    const idx = liveItems.findIndex(i => i.item_id === item.item_id)
    if (idx !== -1) liveItems[idx] = { ...liveItems[idx], quantity: newQty }
    successCount++
    results.push({ partCode: f.partCode, itemName: item.item_name, qty, success: true })
  }

  // ── ③ 성공·실패 수를 기록 줄에 적는다 ───────────────────────────────────
  if (bulkId) {
    const { error: cntErr } = await sb.from('bulk_uploads')
      .update({ success_count: successCount, fail_count: results.length - successCount })
      .eq('upload_id', bulkId)
    if (cntErr) console.error(`[${TAG}] 올린 기록 갱신 실패`, cntErr)
  }

  return NextResponse.json({ ok: true, results })
}
