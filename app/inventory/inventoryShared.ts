// 재고 화면이 읽는 **표 세 개의 모양**과 엑셀 날짜 변환 (2026-12-04, 낮 6부에 옮겼다).
//
//   app/inventory/page.tsx 는 1,571줄이었다. 화면 함수 밖에 있던 타입 여섯과
//   parseExcelDate 를 옮긴다. 이름과 몸은 그대로다 — 자리만 바뀐다.
//
//   ⚠ 색과 **색을 쥔 것들**은 옮기지 않았다(BLUE·ORANGE·PAGE_BG·CARD_BG·BORDER·TEXT·
//     MUTED·STATUS_STYLE·LOC_STYLE·CloseBtn·ModalHeader·PartTag). 값이 hex 인 것을 옆으로
//     옮기면 「직접 hex 가 있는 파일」이 하나 늘고, 그 수는 늘릴 수 없는 기준선이다
//     (arch 규칙 3 — 파일 수로 센다). 화면 안에도 직접 hex 가 여든 줄 넘게 남아 있어서
//     색만 옮겨서는 그 수가 줄지 않는다.

import type { TeamPerm } from '@/lib/permissions'

export type InventoryItem = {
  item_id: number
  item_no: string | null
  part_code: string | null
  item_name: string | null
  po_no: string | null
  lot_no: string | null
  quantity: number
  location: string | null
  received_date: string | null
}

export type InventoryLog = {
  log_id: number
  item_id: number
  engineer_id: number | null
  requester_id: number | null
  quantity_out: number
  log_type: 'out' | 'in'
  is_restocked: boolean
  outlet_company: string | null
  reason: string | null
  note: string | null
  logged_at: string
  inventory_items?: { item_name: string | null; part_code: string | null } | null
}

export type InventoryRequest = {
  request_id: number
  item_id: number
  requester_id: number
  quantity: number
  outlet_company: string | null
  reason: string | null
  note: string | null
  status: '대기중' | '승인' | '반려'
  reject_reason: string | null
  requested_at: string
  processed_at: string | null
  processed_by: number | null
  inventory_items?: { item_name: string | null; part_code: string | null; location: string | null } | null
}

export type ExcelRow = Record<string, string | number | null>

// 엑셀 날짜 시리얼 → YYYY-MM-DD 변환
export const parseExcelDate = (val: string | number | null | undefined): string | null => {
  if (val === null || val === undefined || val === '') return null
  if (typeof val === 'number') {
    const ms = Math.round((val - 25569) * 86400 * 1000)
    return new Date(ms).toISOString().split('T')[0]
  }
  return String(val).trim() || null
}

export type ExcelResult = {
  partCode: string
  itemName: string | null
  qty: number
  success: boolean
  error?: string
}

export type Engineer = {
  engineer_id: number
  name: string
  position: string | null
  teams: string | null
  email: string | null
  permission_level: string | null
  resigned_date: string | null
  perm?: TeamPerm | null
}
