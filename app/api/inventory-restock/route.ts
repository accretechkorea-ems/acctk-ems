/**
 * 재입고 — `inventory_items.quantity` · `inventory_logs` (2026-12-04, 낮 5부).
 *
 *   POST /api/inventory-restock   { log_id: 12, quantity: 3, reason: '오배송 반품' }
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   브라우저가 표 둘을 직접 고치고 있었다. 수량은 **화면이 셈한 값**이었다 —
 *   화면이 들고 있던 수량이 낡았으면 그 낡은 값 + 재입고분으로 덮어썼다.
 *   창고 수량이 조용히 되살아나는 길이다(lib/inventoryRestock.ts 머리말).
 *
 * ── 무엇이 달라지나 ───────────────────────────────────────────────────────
 *   · 지금 수량을 **서버가 읽고 서버가 더한다**. 화면은 새 수량을 보내지 않는다.
 *   · 누가 했는지는 세션이 정한다(`caller.engineer_id`).
 *   · 재고 메뉴 권한을 본다 — 화면(`usePageGuard`)이 보던 것과 같은 열쇠다.
 *   · 출고 줄만 재입고할 수 있고, 이미 재입고된 줄은 **다시 처리하지 않는다**
 *     (화면이 이미 그 단추를 감추지만, 라우트도 제 손으로 본다).
 *
 * ── 바뀌지 않는 것 ────────────────────────────────────────────────────────
 *   · 세 가지 일의 순서 — 수량 더하기 → 'in' 줄 넣기 → 출고 줄에 깃발.
 *   · 깃발은 **그 RPC 로** 꽂는다(`mark_log_restocked`). 스키마 캐시가 is_restocked
 *     를 모르는 일이 있어 그렇게 두었던 것이고, 그 사정은 그대로다.
 *   · 만든 'in' 줄을 **그대로 돌려준다**(`*, inventory_items(...)`) — 화면이 목록
 *     맨 위에 끼워 넣는다. fetchAll() 로 다시 읽으면 캐시 지연에 깃발이 덮인다.
 *   · 윗한계(출고 수량보다 많이 재입고 금지)는 **넣지 않았다** — 지금 스테퍼에
 *     윗한계가 없어서 넣으면 동작이 바뀐다. 보고서 「판단 필요」.
 *
 * ⚠ 되돌리기는 없다. 수량을 더한 뒤 줄 넣기가 실패하면 수량만 올라간 채 남는다 —
 *   **종전과 같다**(브라우저도 그랬다). 한 트랜잭션으로 묶는 것은 RPC 가 필요하고,
 *   그것은 DB 변경이라 이 커밋의 일이 아니다. 보고서 「판단 필요」.
 *
 * ⚠ 이 표들의 쓰기 GRANT 는 아직 회수하지 않는다 — 회수는 옮긴 표가 다 모인 뒤다.
 */

import { NextRequest, NextResponse } from 'next/server'
import { loadCaller } from '@/lib/apiCaller'
import { dbMessage } from '@/lib/apiError'
import {
  RESTOCK_ALREADY, RESTOCK_ALREADY_MESSAGE,
  RESTOCK_BAD_REQUEST, RESTOCK_BAD_REQUEST_MESSAGE,
  RESTOCK_ITEM_NOT_FOUND, RESTOCK_ITEM_NOT_FOUND_MESSAGE,
  RESTOCK_LOG_NOT_FOUND, RESTOCK_LOG_NOT_FOUND_MESSAGE,
  RESTOCK_NOT_OUT, RESTOCK_NOT_OUT_MESSAGE,
  restockRequest,
} from '@/lib/inventoryRestock'

const TAG = 'inventory-restock'

const bad = (message: string, code: string, status = 400) =>
  NextResponse.json({ error: message, code }, { status })

const dbFail = (e: { code?: string | null; message?: string | null }, where: string) => {
  console.error(`[${TAG}] ${where} 실패`, e)
  return NextResponse.json({ error: dbMessage(e, TAG), code: e.code ?? '' }, { status: 400 })
}

export async function POST(req: NextRequest) {
  // 재고 메뉴 권한 + service role 클라이언트를 한 줄로(lib/apiCaller.ts).
  const { error: authErr, caller, sb } = await loadCaller(
    { kind: 'menu', keys: ['inventory'] }, { tag: TAG, method: 'POST' })
  if (authErr) return authErr

  const want = restockRequest(await req.json().catch(() => null))
  if ('code' in want) return bad(RESTOCK_BAD_REQUEST_MESSAGE, RESTOCK_BAD_REQUEST)

  // ── ① 그 출고 줄을 본다 ─────────────────────────────────────────────────
  const { data: log, error: logErr } = await sb
    .from('inventory_logs')
    .select('log_id, item_id, log_type, is_restocked')
    .eq('log_id', want.logId)
    .maybeSingle()
  if (logErr) return dbFail(logErr, '출고 기록 조회')
  if (!log) return bad(RESTOCK_LOG_NOT_FOUND_MESSAGE, RESTOCK_LOG_NOT_FOUND, 404)
  if (log.log_type !== 'out') return bad(RESTOCK_NOT_OUT_MESSAGE, RESTOCK_NOT_OUT, 409)
  if (log.is_restocked) return bad(RESTOCK_ALREADY_MESSAGE, RESTOCK_ALREADY, 409)

  // ── ② 지금 수량은 **서버가 읽는다** ─────────────────────────────────────
  const { data: item, error: itemErr } = await sb
    .from('inventory_items')
    .select('item_id, quantity')
    .eq('item_id', log.item_id)
    .maybeSingle()
  if (itemErr) return dbFail(itemErr, '품목 조회')
  if (!item) return bad(RESTOCK_ITEM_NOT_FOUND_MESSAGE, RESTOCK_ITEM_NOT_FOUND, 404)

  const quantity = Number(item.quantity) + want.quantity

  // ── ③ 수량 더하기 → 'in' 줄 → 깃발 (순서는 종전과 같다) ─────────────────
  const { error: upErr } = await sb
    .from('inventory_items')
    .update({ quantity })
    .eq('item_id', log.item_id)
  if (upErr) return dbFail(upErr, '수량 갱신')

  const { data: made, error: insErr } = await sb
    .from('inventory_logs')
    .insert([{
      item_id: log.item_id,
      engineer_id: caller.engineer_id,
      quantity_out: want.quantity,
      log_type: 'in',
      reason: want.reason,
      logged_at: new Date().toISOString(),
    }])
    .select('*, inventory_items(item_name, part_code)')
    .single()
  if (insErr) return dbFail(insErr, '입고 기록')

  // 스키마 캐시가 is_restocked 를 모르는 일이 있어 **RPC 로** 꽂는다(종전 그대로).
  const { error: flagErr } = await sb.rpc('mark_log_restocked', { p_log_id: want.logId })
  if (flagErr) return dbFail(flagErr, '재입고 표시')

  // 화면이 목록 맨 위에 끼워 넣고 수량을 그 자리에서 고친다.
  return NextResponse.json({ ok: true, log: made, quantity })
}
