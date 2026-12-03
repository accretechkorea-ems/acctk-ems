/**
 * **화면별 엑셀 열 — 한 파일에 모았다** (2026-12-04, 야간 7부-2 [4]-2).
 *
 * 열을 화면 안에 적어 두면 두 가지가 생긴다 —
 *   ① 화면 파일이 길어진다(이미 1,500줄짜리가 둘이다).
 *   ② **아무도 그 열을 돌려 보지 않는다.** 열이 어긋났는지는 엑셀을 열어 봐야 안다.
 * 그래서 열과 「줄 만들기」를 여기 순수 함수로 두고 `scripts/list-excel-check.js` 가
 * 실제로 돌린다. 화면은 **거른 줄을 넘기고 부르는 일**만 한다.
 *
 * 규칙은 `lib/listExcel.ts` 의 그것이다 — **열은 화면의 열**이고, 날짜·금액은 숫자형이다.
 */

import type { ListExcelColumn } from './listExcel'
import type { Holding } from '@/components/customer/types'
import { deviceLabel, elapsedDays } from '@/components/customer/holding'
import { engineerLabel } from './engineers'
import { inquiryStatusLabel, INQUIRY_TYPE_LABEL, type InquiryType } from './inquiries'
import { contentPreview, type InquiryExtras } from './inquirySearch'

// ─────────────────────────────────────────────────────────────────────────────
// 활동 현황 `/activity`
//
//   화면은 **사람 × 활동 종류**의 카드 격자다(줄 목록이 아니다). 엑셀도 그 모양 그대로
//   가로로 펼친다 — 「이번 달 누가 몇 번 갔나」가 이 화면에 묻는 말이고, 그 답은
//   사람이 줄이고 종류가 열인 표다.
//
//   ⚠ 종류 목록은 **고정이 아니다.** activity_types 표에서 오고, 거기서 빠진 옛 종류도
//     뒤에 붙는다(화면의 typeList 가 그렇게 짜여 있다). 그래서 열을 **받아서** 만든다 —
//     여기에 종류 이름을 적어 두면 관리 화면에서 종류를 더한 날 엑셀만 뒤처진다.
// ─────────────────────────────────────────────────────────────────────────────

export type ActivityExcelRow = {
  engineer: { name: string; position: string | null; teams: string | null }
  counts: Record<string, number>
  total: number
}

export function activityExcelColumns(
  types: readonly string[],
): ListExcelColumn<ActivityExcelRow>[] {
  return [
    { label: '이름', value: r => r.engineer.name, width: 12 },
    { label: '직급', value: r => r.engineer.position ?? '', width: 8 },
    { label: '팀', value: r => r.engineer.teams ?? '', width: 14 },
    // 센 값이 0 이면 0 을 쓴다 — 빈 칸으로 두면 「활동이 없었다」와 「세지 않았다」가 섞인다.
    ...types.map((t): ListExcelColumn<ActivityExcelRow> => ({
      label: t, kind: 'num', value: r => r.counts[t] ?? 0,
    })),
    { label: '합계', value: r => r.total, kind: 'num' },
  ]
}

// ─────────────────────────────────────────────────────────────────────────────
// 홀딩 현황 `/holdings`
//
//   「무엇이 왜 멈춰 있나」를 돌려 보는 목록이다. 그래서 **경과일**이 열에 있어야 한다 —
//   화면은 「30일째」처럼 글자로 보여 주지만 엑셀에서는 그 값으로 **정렬**해야 한다.
//   그 둘이 같은 계산(elapsedDays)을 쓰게 두어 어긋나지 않게 한다.
// ─────────────────────────────────────────────────────────────────────────────

/** 가장 최근 메모 한 건 — 화면의 latestNote 와 같은 기준(created_at 이 가장 큰 것). */
const latestHoldingNote = (h: Holding) => {
  const notes = h.holding_notes ?? []
  if (notes.length === 0) return null
  return notes.reduce((a, b) => (a.created_at > b.created_at ? a : b))
}

export const HOLDING_COLUMNS: readonly ListExcelColumn<Holding>[] = [
  { label: '업체', value: h => h.customers?.company_name ?? '', width: 20 },
  { label: '장비', value: h => deviceLabel(h), width: 20 },
  { label: '제목', value: h => h.title ?? '', width: 30 },
  { label: '담당', value: h => h.engineers?.name ?? '', width: 10 },
  { label: '시작일', value: h => h.started_at, kind: 'date' },
  { label: '해제일', value: h => h.resolved_at ?? null, kind: 'date' },
  // 진행 중이면 오늘까지, 해제됐으면 해제일까지 — 화면의 「N일째」와 같은 수다.
  { label: '경과일', value: h => elapsedDays(h), kind: 'num' },
  { label: '최근 메모', value: h => latestHoldingNote(h)?.content ?? '', width: 30 },
  { label: '메모일', value: h => latestHoldingNote(h)?.created_at ?? null, kind: 'date' },
]

// ─────────────────────────────────────────────────────────────────────────────
// 의뢰 `/inquiries`
//
//   ⚠ 이 화면은 **서버가 페이지를 끊는다**(search_inquiries 의 p_limit·p_offset).
//     그래서 지금 `rows` 에 있는 것은 **보고 있는 한 쪽**뿐이다. 엑셀이 그것만 담으면
//     「50건 받았는데 141건이라고 쓰여 있다」가 된다 — 화면은 받은 사람이 못 본다.
//     → 화면이 **같은 조건으로 전부 다시 물어** 넘긴다(쇼룸 사용 탭이 쪽 나눔을
//       무시하는 것과 같은 태도다).
//
//   「내용」·「회신」 두 열은 별도 함수(inquiry_list_extras)에서 온다. 화면과 **같은
//   해석 함수**(contentPreview·replyView)를 쓴다 — 두 벌로 베끼면 한쪽만 고쳐진다.
// ─────────────────────────────────────────────────────────────────────────────

export type InquiryExcelRow = {
  id: string
  inquiry_no: string
  title: string | null
  status: string
  inquiry_type: string
  issued_date: string
  owner_name: string | null
  owner_position: string | null
}

export function inquiryExcelColumns(
  extras: Readonly<Record<string, InquiryExtras>>,
): ListExcelColumn<InquiryExcelRow>[] {
  const ex = (r: InquiryExcelRow) => extras[r.id]
  return [
    { label: '번호', value: r => r.inquiry_no, width: 20 },
    {
      label: '종류',
      value: r => INQUIRY_TYPE_LABEL[r.inquiry_type as InquiryType] ?? r.inquiry_type,
      width: 12,
    },
    { label: '업체명', value: r => r.title ?? '', width: 24 },
    // 화면의 「내용」 칸과 같다 — 본문이 먼저고, 없으면 파일 이름이다.
    { label: '내용', value: r => contentPreview(ex(r)).text, width: 40 },
    // 화면은 「회신 3」 뱃지다. 엑셀에서는 **셀 수 있어야** 하므로 수로 가른다.
    { label: '회신 건수', value: r => ex(r)?.reply_count ?? 0, kind: 'num' },
    { label: '회신 첨부', value: r => ex(r)?.reply_file_count ?? 0, kind: 'num' },
    { label: '최근 회신일', value: r => ex(r)?.last_reply_date ?? null, kind: 'date' },
    { label: '상태', value: r => inquiryStatusLabel(r.status), width: 10 },
    {
      label: '담당자',
      value: r => engineerLabel({ name: r.owner_name, position: r.owner_position }),
      width: 12,
    },
    { label: '발행일', value: r => r.issued_date, kind: 'date' },
  ]
}


// ─────────────────────────────────────────────────────────────────────────────
// 수리 `/repair`
//
//   1부가 꼽은 까닭 — 「들여오기(엑셀 일괄 등록)는 있는데 **내보내기가 없다**.
//   짝이 맞지 않는다」. 362건이다.
//
//   ⚠ 금액은 **수리 기록에 없다.** 연결된 견적서(quotes.total_supply)가 유일한 출처다
//     (Repair 타입의 quote_id 주석이 그렇게 적었다). 그래서 견적을 찾아 주는 함수를
//     받는다 — 여기서 DB 를 읽지 않는다(이 파일은 순수해야 하네스가 돌린다).
// ─────────────────────────────────────────────────────────────────────────────

export type RepairExcelRow = {
  repair_id: number
  received_date: string
  customer_name: string | null
  product_type: string | null
  serial_number: string | null
  item_type: string | null
  status: string
  shipped_date: string | null
  special_type: string | null
  repair_content: string | null
  quote_id: number | null
}

export type RepairExcelQuote = { quote_number: string; total_supply: number | null }

export function repairExcelColumns(
  /** 화면과 **같은 순번**을 준다(입고일 내림차순 목록에서 최신이 큰 번호). */
  seqOf: (r: RepairExcelRow) => number | null | undefined,
  quoteOf: (r: RepairExcelRow) => RepairExcelQuote | undefined,
): ListExcelColumn<RepairExcelRow>[] {
  return [
    { label: '순번', value: r => seqOf(r) ?? null, kind: 'num' },
    { label: '구분', value: r => r.item_type ?? '', width: 8 },
    { label: '입고일', value: r => r.received_date, kind: 'date' },
    { label: '회사명', value: r => r.customer_name ?? '', width: 20 },
    { label: '제품 구분', value: r => r.product_type ?? '', width: 18 },
    { label: '시리얼번호', value: r => r.serial_number ?? '', width: 16 },
    { label: '출고일', value: r => r.shipped_date ?? null, kind: 'date' },
    { label: '견적번호', value: r => quoteOf(r)?.quote_number ?? '', width: 16 },
    // 견적이 없으면 **빈 칸**이다 — 0 으로 적으면 「0원에 고쳤다」로 읽힌다.
    { label: '청구금액', value: r => quoteOf(r)?.total_supply ?? null, kind: 'money' },
    { label: '상태', value: r => r.status, width: 10 },
    { label: '특이사항', value: r => r.special_type ?? '', width: 12 },
    { label: '메모', value: r => r.repair_content ?? '', width: 30 },
  ]
}

// ─────────────────────────────────────────────────────────────────────────────
// 재고 `/inventory` — 재고 목록 탭
//
//   수리와 같은 까닭이다(들여오기만 있었다). 열은 화면의 표 그대로다.
//   ⚠ 이 ⬇ 는 **재고 목록 탭**의 것이다. 입출고 기록·출고 요청 탭은 다른 표라서
//     열이 다르다 — 이 절에서는 넣지 않았다(「남은 것」에 적는다).
// ─────────────────────────────────────────────────────────────────────────────

export type InventoryExcelRow = {
  item_no: string | null
  part_code: string | null
  item_name: string | null
  po_no: string | null
  lot_no: string | null
  quantity: number
  location: string | null
  received_date: string | null
}

export const INVENTORY_COLUMNS: readonly ListExcelColumn<InventoryExcelRow>[] = [
  { label: '재고번호', value: r => r.item_no ?? '', width: 12 },
  { label: '부품코드', value: r => r.part_code ?? '', width: 18 },
  { label: '품명', value: r => r.item_name ?? '', width: 26 },
  { label: 'PO번호', value: r => r.po_no ?? '', width: 16 },
  { label: '제번', value: r => r.lot_no ?? '', width: 14 },
  // 수량 0 은 **0 으로 쓴다** — 「0개 남았다」와 「세지 않았다」는 다른 말이다.
  { label: '수량', value: r => r.quantity, kind: 'num' },
  { label: '보관장소', value: r => r.location ?? '', width: 10 },
  { label: '매입일자', value: r => r.received_date ?? null, kind: 'date' },
]

// ─────────────────────────────────────────────────────────────────────────────
// 결재함 `/approval`
//
//   1부가 꼽은 까닭 — 「월말 결재 건수 집계」.
//
//   ⚠ 첫 열의 **이름과 값이 함에 따라 바뀐다**(기안일 / 결재일). 화면이 그렇다
//     (components/approval/boxes.ts 의 dateColumnLabel·approvalDate). 엑셀만 늘
//     「기안일」로 적으면 기결함에서 **다른 날짜에 다른 이름이 붙는다**.
//   ⚠ 결재상태는 「종결(이상철 사장)」·「진행(3/5)」처럼 한 덩어리다 — 화면과 **같은
//     함수**(statusText)를 쓴다. 두 벌로 베끼면 한쪽만 고쳐진다.
// ─────────────────────────────────────────────────────────────────────────────

export type ApprovalExcelCtx<D> = {
  /** 첫 열 이름 — 「기안일」 또는 「결재일」. 화면의 dateColumnLabel 을 그대로 넘긴다. */
  dateLabel: string
  /** 그 함에서 쓰는 날짜. 화면의 approvalDate 를 그대로 넘긴다. */
  dateOf: (d: D) => string | null
  /** 문서 종류 이름. 등록표(DOC_TYPES)에서 온다 — 여기에 유형 이름을 적지 않는다. */
  typeLabel: (d: D) => string
  /** 결재상태 한 덩어리. 화면의 statusText 를 그대로 넘긴다. */
  statusOf: (d: D) => string
  /** 기안자 이름·부서. */
  requesterOf: (d: D) => { name: string; teams: string }
  /** 첨부 수. 화면의 attachmentCount 를 그대로 넘긴다. */
  filesOf: (d: D) => number
}

export function approvalExcelColumns<D extends { title: string; doc_no: string }>(
  ctx: ApprovalExcelCtx<D>,
): ListExcelColumn<D>[] {
  return [
    { label: ctx.dateLabel, value: d => ctx.dateOf(d), kind: 'date' },
    { label: '제목', value: d => d.title, width: 36 },
    { label: '문서 종류', value: d => ctx.typeLabel(d), width: 14 },
    { label: '문서번호', value: d => d.doc_no, width: 18 },
    { label: '기안자', value: d => ctx.requesterOf(d).name, width: 12 },
    { label: '기안부서', value: d => ctx.requesterOf(d).teams, width: 14 },
    { label: '결재상태', value: d => ctx.statusOf(d), width: 20 },
    { label: '첨부', value: d => ctx.filesOf(d), kind: 'num' },
  ]
}
