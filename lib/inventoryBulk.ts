/**
 * 엑셀 일괄 입·출고 — **한 줄을 읽는 규칙 한 곳** (2026-12-04, 낮 5부).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   엑셀 일괄 처리가 **브라우저에서** 표 셋을 고치고 있었다(app/inventory/page.tsx).
 *     ① `bulk_uploads` 한 줄을 만들고(누가·무슨 파일·몇 줄),
 *     ② 줄마다 `inventory_items.quantity` 를 **화면이 셈한 값**으로 덮어쓰고,
 *     ③ `inventory_logs` 에 줄을 넣고, 끝에 ①의 성공·실패 수를 고쳤다.
 *   재입고와 같은 꼴의 위험이다 — 화면이 들고 있던 수량이 낡았으면 그 값으로
 *   덮어쓴다. 거기에 **출고는 재고를 줄이는 일**이라 더 무겁다.
 *
 * ── 여기 있는 것 ──────────────────────────────────────────────────────────
 *   엑셀 한 줄에서 칸을 꺼내는 규칙과 메모 글자 — 화면이 하던 것을 **글자 하나
 *   바꾸지 않고** 옮겼다. 시트를 읽는 일(xlsx)은 그대로 브라우저가 한다:
 *   라우트로는 **읽어 낸 줄**이 간다.
 *
 * ⚠ 수를 Number() 로 바꾸는 자리도 여기다. 숫자가 아닌 칸은 NaN 이 되고,
 *   `qty <= 0` 은 NaN 에 대해 거짓이라 **「수량 오류」로 걸리지 않는다** — 종전과
 *   같다(그 줄은 DB 가 거절해서 그 말이 결과에 적힌다). 고치면 동작이 바뀐다.
 */

/** 꼴이 아니다. */
export const BULK_BAD_REQUEST = 'BULK_BAD_REQUEST'
export const BULK_BAD_REQUEST_MESSAGE = '보낸 값이 올바르지 않습니다'

/** 엑셀에서 읽어 낸 한 줄. 칸 이름은 사람이 적은 머리글 그대로다. */
export type BulkRow = Record<string, string | number | null>

export type BulkKind = 'in' | 'out'

export type BulkRequest = {
  type: BulkKind
  fileName: string
  rows: BulkRow[]
}

/** 줄마다의 결과 — 화면의 결과표가 이 모양을 그린다. */
export type BulkResult = {
  partCode: string
  itemName: string | null
  qty: number
  success: boolean
  error?: string
}

/** 엑셀 날짜 시리얼 → YYYY-MM-DD 변환 */
export const parseExcelDate = (val: string | number | null | undefined): string | null => {
  if (val === null || val === undefined || val === '') return null
  if (typeof val === 'number') {
    const ms = Math.round((val - 25569) * 86400 * 1000)
    return new Date(ms).toISOString().split('T')[0]
  }
  return String(val).trim() || null
}

/** 보낸 값을 꼴로 가른다. 아니면 낱말을 돌려준다. */
export function bulkRequest(body: unknown): BulkRequest | { code: string } {
  if (!body || typeof body !== 'object') return { code: BULK_BAD_REQUEST }
  const b = body as { type?: unknown; fileName?: unknown; rows?: unknown }
  if (b.type !== 'in' && b.type !== 'out') return { code: BULK_BAD_REQUEST }
  if (!Array.isArray(b.rows) || b.rows.length === 0) return { code: BULK_BAD_REQUEST }
  if (b.rows.some(r => !r || typeof r !== 'object' || Array.isArray(r))) return { code: BULK_BAD_REQUEST }
  const fileName = typeof b.fileName === 'string' ? b.fileName : ''
  return { type: b.type, fileName, rows: b.rows as BulkRow[] }
}

/** 한 줄에서 꺼내는 칸들 — 화면이 하던 그대로다. */
export type BulkFields = {
  partCode: string
  qty: number
  outletCompany: string | null
  reason: string | null
  dept: string | null
  poNo: string | null
  lotNo: string | null
  location: string | null
  receivedDate: string | null
}

export function bulkFields(row: BulkRow, type: BulkKind): BulkFields {
  const text = (v: unknown) => String(v ?? '').trim() || null
  return {
    partCode: String(row['부품코드'] ?? '').trim(),
    qty: Number(row['출고수량'] ?? row['입고수량'] ?? row['수량'] ?? 0),
    outletCompany: text(row['출고업체']),
    reason: text(row['사유']),
    dept: text(row['부서명']),
    poNo: type === 'in' ? (String(row['PO No.'] ?? row['PO번호'] ?? '').trim() || null) : null,
    lotNo: type === 'in' ? text(row['제번']) : null,
    location: type === 'in' ? text(row['보관장소']) : null,
    receivedDate: type === 'in' ? parseExcelDate(row['매입일자']) : null,
  }
}

/** 기록에 남길 메모 — 입고는 PO·제번·부서, 출고는 부서만. */
export function bulkNote(f: BulkFields, type: BulkKind): string | null {
  if (type === 'in') {
    return [f.poNo ? `PO: ${f.poNo}` : '', f.lotNo ? `제번: ${f.lotNo}` : '', f.dept ? `부서: ${f.dept}` : '']
      .filter(Boolean).join(' / ') || null
  }
  return f.dept ? `부서: ${f.dept}` : null
}

/** 결과에 적는 말 — 글자가 바뀌면 화면의 결과표도 달라 보인다. */
export const BULK_NO_PART_CODE = '부품코드 없음'
export const BULK_UNKNOWN_PART = '미등록 부품코드'
export const BULK_BAD_QTY = '수량 오류'
export const bulkShortText = (current: number) => `재고 부족 (현재 ${current}개)`

/** 입고일 때만 함께 고치는 칸들(값이 있는 것만). */
export function bulkItemPatch(f: BulkFields, type: BulkKind, quantity: number): Record<string, unknown> {
  const patch: Record<string, unknown> = { quantity }
  if (type === 'in') {
    if (f.poNo) patch.po_no = f.poNo
    if (f.lotNo) patch.lot_no = f.lotNo
    if (f.location) patch.location = f.location
    if (f.receivedDate) patch.received_date = f.receivedDate
  }
  return patch
}
