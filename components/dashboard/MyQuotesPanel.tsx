'use client'

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import Icon from '@/components/common/Icon'
import { createPortal } from 'react-dom'
import { useMe } from '@/lib/appData/MeProvider'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { SALES_STATUS_COLORS, getCategoryColor, salesStatusLabel } from '@/lib/categoryColors'
import { matchesCompany } from '@/lib/companySearch'
import { useToast } from '@/components/common/Toast'
import QuoteExcelButton from '@/components/quote/QuoteExcelButton'
import { useQuoteSelection } from '@/hooks/useQuoteSelection'
import { useFieldErrors, FieldError, errBorder } from '@/components/common/fieldErrors'
import {
  updateQuoteStatus, uploadPurchaseOrder, requestTaxInvoice, submitQuoteDelete, deleteQuoteSelf,
  checkQuoteApprovalLines, submitQuoteApproval, saveQuoteMemo as saveQuoteMemoApi,
  type LostPicked,
} from '@/lib/quoteMutations'
import MemoPopover from '@/components/common/MemoPopover'
import { requestDeleteVerdict, selfDeleteVerdict, REJECTED_DELETE_MESSAGE } from '@/lib/quoteDeletePolicy'
import LinePickerModal from '@/components/approval/LinePickerModal'
import { canSubmitApproval, loadQuoteApprovalDocIds, fetchQuoteGates, gateFor, docIdFor, docHistoryFor, type QuoteGateTable } from '@/lib/quoteApprovalDocs'
import { QUOTE_TYPE, SUBMITTED_STATUS, gateAllows, gateNotice } from '@/lib/approval/quoteApprovalKeys'
import { openQuotePdf } from '@/lib/openQuotePdf'
import { approvalDocPath, type LineInput } from '@/lib/approval/types'
import {
  isAutoFailed, isOrdered, isExpired,
  REVENUE_STATUS, REVERT_NOTICE, AUTO_FAIL_NOTICE,
  STATUS_FILTER_TABS, editStatusesFor, REJECTED_STATUS, FAIL_STATUS, PENDING_STATUS, quoteExpiry,
  type QuoteStatus,
} from '@/lib/quoteStatus'
import QuoteReviveModal from '@/components/quote/QuoteReviveModal'
import {
  DONE_MESSAGE as REVIVE_DONE, REVIVE_LABEL, canReviveQuote, expiryBase, isRevived, reviveBadge,
} from '@/lib/quoteRevive'
import { achieveColorOf } from '@/lib/fiscal'
import { Z } from '@/lib/zIndex'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard, { keepPads } from '@/components/common/ModalCard'
import Popover from '@/components/common/Popover'
import QuoteRowIcons from '@/components/quote/QuoteRowIcons'
import ForecastLink from '@/components/quote/ForecastLink'
import TaskAddButton from '@/components/task/TaskAddButton'
import LostModal from '@/components/forecast/LostModal'
// 문턱은 라우트(/api/quote-status)와 **같은 함수**다 — 화면이 느슨하면 400 을 나중에 본다.
import { ENFORCE_NOTE, pickReasonHint, quoteLostBlocked } from '@/lib/lostReasonPolicy'
import { PENDING_LABEL, isReasonPending } from '@/lib/lostReason'
import DeliveryDevices from '@/components/quote/DeliveryDevices'
import { draftsBlocked, draftsFromItems, needsDeliveryDevices, nextMonthKey, type DeliveryDraft } from '@/lib/deliveryPending'
import { openRepairDoc } from '@/lib/repairDocFlow'
import { isGeneral20Form } from '@/lib/quoteForms'
import RepairInfoModal from '@/components/quote/RepairInfoModal'
import { fetchRepairInfoStates, type RepairInfoRow, type RepairInfoState } from '@/lib/quoteRepairInfo'
import BackdatedMark from '@/components/quote/BackdatedMark'
import { nowKSTParts, todayKST } from '@/lib/date'
import { isFutureOrderDate, ORDER_DATE_FUTURE } from '@/lib/quoteOrderDate'
import { withLiveFilter } from '@/lib/quoteSoftDelete'
import { R } from '@/lib/radius'
import { errMessage } from '@/lib/errMessage'
import { isDealerStock, quoteCustomerLabel } from '@/lib/quoteEuName'
import StatTile from '@/components/sales/StatTile'
import { myQuotesSummary } from '@/lib/myQuotesSummary'
import { krwShort, krwFull } from '@/lib/forecastBoard'
import { BAND_BG, BLUE_BORDER, DANGER, FAINT, NEUTRAL_BG, PAGE_BG } from '@/components/common/ui'

// 대시보드 '내 견적' 패널. 실적 현황 EngineerQuoteModal 의 표시 + 관리 기능을 동일하게 구현한다.
// mutation 은 lib/quoteMutations.ts 공용 함수 사용(직접 supabase.update/fetch 안 씀).
// 본인 견적만 조회하므로(.eq engineer_id) 소유자 검사는 불필요(§5).

const numKR = (n: number) => Math.round(n).toLocaleString('ko-KR')
// 한 페이지에 싣는 기본 줄 수. fitToHeight 를 켜면 카드에 주어진 높이만큼 이 값에서 늘어난다.
const PAGE_SIZE = 10
const MAX_PAGE_SIZE = 40
/**
 * 한 줄 높이 — **42px 고정**이다(2026-11-28, 야간4 2-2).
 *
 * 위아래 3px 패딩 + 두 줄(줄간 1.25)이 42 에 들어간다. 전에는 33 이었는데 그것은
 * **빈 줄에만** 걸린 값이었고, 실제 줄은 상태 칸에 쌓이는 것(만료·출하예정·포캐스트·
 * 할 일·메모 둘)에 따라 50~90px 사이로 들쭉날쭉했다. 스무 줄을 훑는 눈이 줄마다
 * 자리를 다시 찾아야 했다. 이제 **모든 줄이 같은 높이**이고, 보조는 한 줄에 하나다.
 */
const ROW_H = 42
const TABLE_COLS = 7
// 상태 목록은 lib/quoteStatus.ts 한 곳에서 온다. 「전체」만 화면이 앞에 붙인다.
const STATUS_TABS: string[] = ['전체', ...STATUS_FILTER_TABS]

const BLUE = '#234ea2', TEXT = '#111827', GRAY = '#6b7280', MUTED = FAINT, BORDER = '#ebebeb'
// 대필 견적 — 쓴 사람(created_by)과 실적 담당자(engineer_id)가 다른 건.
// created_by 가 비어 있는 옛 데이터는 대필이 아니다.
const isOnBehalf = (q: { engineer_id: number; created_by: number | null }) =>
  q.created_by != null && q.created_by !== q.engineer_id
const ORANGE = '#d97706'
/** 칸 하나 — 위아래 3px. 두 줄이 이 안에서 세로로 선다. */
const CELL: CSSProperties = { padding: '3px 10px', verticalAlign: 'middle', whiteSpace: 'nowrap' }
/** 첫 줄 — 먼저 읽히는 것(번호·고객사·품목·금액·상태·단추). 13px. */
const LINE1: CSSProperties = { fontSize: 13, lineHeight: 1.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
/** 둘째 줄 — 거드는 것(날짜·대리점·순이익·보조 링크·상태 보조). 11px. */
const LINE2: CSSProperties = { fontSize: 11, lineHeight: 1.25, color: MUTED, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
// 서브모달은 모달 위에 겹쳐 열린다.
const SUBMODAL_Z = Z.subModal

const pad = (n: number) => String(n).padStart(2, '0')

const UNIT_DIVISOR = { month: 12, quarter: 4, half: 2, year: 1 } as const
type PeriodUnit = keyof typeof UNIT_DIVISOR
const lastDay = (y: number, mm: number) => new Date(y, mm, 0).getDate()

/**
 * **기간 — 드롭다운 하나, 다섯 갈래** (2026-11-28, 야간4 2-3).
 *
 * ── 전에는 ───────────────────────────────────────────────────────────────
 *   셀렉트가 **셋**이었다: 회계연도(4갈래) × 단위(유효 견적·월·분기·반기·연간) ×
 *   그 안의 칸(월 12 / 분기 4 / 반기 2). 고를 수 있는 조합이 쉰 가지가 넘는데,
 *   실제로 보는 것은 「이번 달」·「이번 분기」·「올해」·「지난해」·「전부」뿐이었다.
 *   게다가 기본값이 「유효 견적」이라, 모달을 열면 **작성일+1개월 안의 건만** 보였다 —
 *   「내 견적」을 열었는데 지난달 수주가 없어 보이는 일이 여기서 났다.
 *
 * ── 지금은 ───────────────────────────────────────────────────────────────
 *   다섯 갈래 하나다. 기본은 **올해(FY)** 다 — 모달을 열면 올해 내가 한 일이 다 보인다.
 *
 * ⚠ 걷힌 것: 「유효 견적」·「반기」·회계연도 자유 선택(FY-2 이전). 유효기간이 지난
 *   건은 줄의 상태 보조에 「만료」로 서고(2-2), 그 목록은 할 일 카드가 따로 센다.
 *   **판단 필요** — 「유효 견적」을 다시 쓰려면 여기에 한 갈래를 더하면 된다.
 */
const PERIODS = [
  { key: 'month', label: '이번 달' },
  { key: 'quarter', label: '이번 분기' },
  // 「반기」를 되살렸다(2026-11-28, 야간5 4) — 야간4 2-3 에서 다섯 갈래로 줄이며 빠졌는데,
  // 상·하반기로 끊어 보는 일이 남아 있었다. **이번 반기**다(고르는 칸을 더 두지 않는다).
  { key: 'half', label: '이번 반기' },
  { key: 'thisFy', label: 'FY' },
  { key: 'prevFy', label: 'FY' },
  { key: 'all', label: '전체' },
] as const
type Period = typeof PERIODS[number]['key']

/** 기간 → **나눔수**. 연간·전체는 나누지 않는다(÷1). */
const PERIOD_DIVISOR: Record<Period, number> = {
  month: UNIT_DIVISOR.month, quarter: UNIT_DIVISOR.quarter, half: UNIT_DIVISOR.half,
  thisFy: UNIT_DIVISOR.year, prevFy: UNIT_DIVISOR.year, all: UNIT_DIVISOR.year,
}

function periodRange(fy: number, unit: PeriodUnit, sel: number): { start: string; end: string } {
  if (unit === 'year') return { start: `${fy}-04-01`, end: `${fy + 1}-03-31` }
  if (unit === 'half') return sel === 1
    ? { start: `${fy}-04-01`, end: `${fy}-09-30` }
    : { start: `${fy}-10-01`, end: `${fy + 1}-03-31` }
  if (unit === 'quarter') {
    const startMonth = [4, 7, 10, 1][sel - 1]
    const yr = sel === 4 ? fy + 1 : fy
    const endMonth = sel === 4 ? 3 : startMonth + 2
    return { start: `${yr}-${pad(startMonth)}-01`, end: `${yr}-${pad(endMonth)}-${pad(lastDay(yr, endMonth))}` }
  }
  const yr = sel >= 4 ? fy : fy + 1
  return { start: `${yr}-${pad(sel)}-01`, end: `${yr}-${pad(sel)}-${pad(lastDay(yr, sel))}` }
}

/**
 * 고른 기간의 **날짜 범위**. 요약 여섯 칸과 목록이 **같은 범위**를 쓴다.
 * 「전체」는 모든 날을 담는 넓은 범위다 — 조회를 거르지 않는 쪽이 아니라 범위를 넓히는
 * 쪽으로 둔다(요약의 셈이 범위 하나만 보면 되게).
 */
function periodDates(period: Period, curFy: number, cm: number, curQuarter: number): { start: string; end: string } {
  if (period === 'month') return periodRange(cm >= 4 ? curFy : curFy, 'month', cm)
  if (period === 'quarter') return periodRange(curFy, 'quarter', curQuarter)
  // 상반기 4~9월 · 하반기 10~3월(회계연도 기준).
  if (period === 'half') return periodRange(curFy, 'half', cm >= 4 && cm <= 9 ? 1 : 2)
  if (period === 'thisFy') return periodRange(curFy, 'year', 1)
  if (period === 'prevFy') return periodRange(curFy - 1, 'year', 1)
  return { start: '1900-01-01', end: '2999-12-31' }
}

/** 기간 드롭다운에 적는 글자 — FY 두 갈래만 해가 들어간다. */
function periodLabel(period: Period, curFy: number): string {
  if (period === 'thisFy') return `FY${curFy}`
  if (period === 'prevFy') return `FY${curFy - 1}`
  return PERIODS.find(x => x.key === period)!.label
}

/**
 * **「견적중(유효)」** — 상태가 견적중이면서 유효기간이 아직 안 지난 건(2026-11-28, 야간5 4).
 *
 * 야간4 2-3 에서 기간의 「유효 견적」 갈래가 빠졌다. 그런데 「아직 살아 있는 견적만」을
 * 보는 일은 남아 있었다 — 기간이 아니라 **상태** 쪽에 두는 편이 맞다. 기간은 「언제」를
 * 묻고 이것은 「어떤 것」을 묻기 때문이다. 둘을 함께 걸 수도 있다(이번 달 × 견적중(유효)).
 *
 * 유효기간 판정은 lib/quoteStatus.ts 한 곳이다 — 되돌린 건은 **되돌린 날**부터 다시 센다.
 */
export const PENDING_LIVE = '견적중(유효)'

/** 검색이 보는 품목 글자 — 줄에 적는 것과 **같은 규칙**이다(할인 줄은 뺀다). */
function itemsTextOf(q: { quote_items?: QuoteItem[] | null }): string {
  return (q.quote_items ?? [])
    .filter(i => i.row_kind !== 'discount')
    .map(i => i.product_name || i.price_list?.model_jp)
    .filter(Boolean)
    .join(', ')
}

type QuoteItem = { product_name: string | null; row_kind?: string | null; price_list?: { model_jp: string | null } | null }
type Quote = {
  quote_id: number
  quote_number: string
  quote_date: string
  /** 생성 시각. 결재 도입 경계를 가르는 값이다(견적일이 아니다 — lib/quoteStatus.ts 설명). */
  created_at: string | null
  total_supply: number
  total_profit: number | null
  profit_rate: number | null
  status: string
  quote_type: string | null
  /** 견적서 양식 — 수리·문서 단추를 20 견적서 행에만 내려고 읽는다. */
  form_kind: string | null
  customer_id: number | null
  /** 걸린 포캐스트(sales_opportunities). 없으면 null. */
  opportunity_id?: number | null
  dealer_id: number | null
  pdf_url: string | null
  shipping_date: string | null
  order_memo: string | null
  /** 발주서를 올린 견적 작성자가 남긴 요청 메모. order_memo 와 다른 칸이다. */
  order_request_memo: string | null
  order_completed_by: string | null
  tax_completed_by: string | null
  tax_invoice_date: string | null
  purchase_order_at: string | null
  tax_invoice_completed_at: string | null
  fail_reason: string | null
  quote_items: QuoteItem[] | null
  company_name: string
  dealer_name: string | null
  // engineer_id = 실적 귀속자, created_by = 실제로 쓴 사람. 대필이 아니면 두 값이 같다.
  engineer_id: number
  created_by: number | null
}

// 상태 변경 창의 선택지. 되돌리기(견적중)는 실패한 건에만 붙는다.
type EditStatus = QuoteStatus
// fitToHeight: 카드가 (옆 열에 맞춰) 늘어난 높이를 목록 줄 수로 채운다.
// 끄면 지금까지처럼 10줄 고정이다.
/**
 * 서브모달 셋이 함께 쓰는 여백 — 옛 카드의 padding 24 그대로다.
 * 머리 간격 0: 제목 아래 번호 줄이 스스로 marginBottom 16 을 들고 있다.
 * 바닥 간격 0: 본문 마지막 줄의 marginBottom 이 버튼까지의 거리를 든다.
 */
const SUB_PADS = keepPads({ x: 24, top: 24, bottom: 24 }, 0, 0)

export default function MyQuotesPanel({ engineerId, fitToHeight = false, initialStatus, controlsTarget = null, openReasonFor = null }: {
  engineerId: number
  fitToHeight?: boolean
  /**
   * 조종 칸(기간·상태·검색·엑셀)을 **심을 자리**. 모달이 제 머리줄의 한 칸을 내려 준다
   * (2026-11-28, 야간4 2-3). 주지 않으면 패널 안에 제 줄로 선다.
   */
  controlsTarget?: HTMLElement | null
  /**
   * 열자마자 **실주 사유 창**을 띄울 견적 번호 (2026-12-03, 3절 3-3).
   * 할 일의 「실주 사유 입력 필요」가 주소로 넘겨 준다 — 그 건을 다시 찾지 않아도 된다.
   */
  openReasonFor?: number | null
  /** 처음에 걸어 둘 상태 탭. 홈의 「내 견적」 카드가 상태 줄을 눌러 열 때 쓴다. */
  initialStatus?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  /** 되돌리기 단추는 **관리 메뉴를 가진 사람**에게만 보인다(lib/quoteRevive 의 canReviveQuote). */
  const { me } = useMe()
  const toast = useToast()
  const [quotes, setQuotes] = useState<Quote[]>([])
  // 결재 문서가 이미 있는 견적 id. null 이면 아직 못 읽었다(또는 실패) — 그때는 「결재 올리기」를
  // 보여 주지 않는다(이미 올린 건에 버튼이 다시 나타나는 쪽이 더 나쁘다. canSubmitApproval 설명).
  const [approvalDocIds, setApprovalDocIds] = useState<Set<number> | null>(null)
  // 행별 승인 게이트. null 이면 아직 못 읽었다(또는 실패) — 그 행은 「확인 중」으로 두고
  // 발주서 등록·계산서 요청·PDF 링크를 **보이지 않게** 한다(lib/quoteApprovalDocs.ts 의 gateFor).
  const [gates, setGates] = useState<QuoteGateTable | null>(null)
  /**
   * 수리정보 뱃지 — 수리 건 견적의 작성 상태다. 한 번에 물어본다(lib/quoteRepairInfo.ts).
   * repairs 는 견적 목록 사람들에게 열려 있지 않아 서비스 롤 라우트를 거친다.
   */
  /**
   * 수리·문서 단추를 낼 행인가 — **20 견적서 양식**일 때만이다.
   *
   * 수리 건 정보도 거래명세서·수리내역서도 20팀 수리 업무에서 나온 것이다. 80 파츠·
   * 80 장비 견적에 그 단추가 붙으면 쓰지 않을 문서가 목록마다 따라다닌다.
   */
  const isRepairForm = (q: { form_kind?: string | null }) => isGeneral20Form(q.form_kind)
  const [repairStates, setRepairStates] = useState<Map<number, RepairInfoRow>>(new Map())
  /** 열려 있는 수리 정보 모달. */
  const [repairDrawer, setRepairDrawer] = useState<{ quoteId: number; quoteNumber: string; fromDoc: boolean } | null>(null)
  /** 저장 뒤에는 수리 정보 줄이 생긴 것이므로 hasInfo 도 함께 세운다(아이콘 색). */
  const onRepairSaved = (quoteId: number, state: RepairInfoState) => {
    setRepairStates(prev => {
      const cur = prev.get(quoteId)
      return new Map(prev).set(quoteId, {
        isRepair: cur?.isRepair ?? true, state, hasInfo: true,
        hasTransaction: cur?.hasTransaction ?? false,
      })
    })
  }
  // 결재 올리기 — 결재선을 받을 대상 견적. null 이면 모달이 닫혀 있다.
  const [approvalQuote, setApprovalQuote] = useState<Quote | null>(null)
  const [approvalChecking, setApprovalChecking] = useState(false)
  const [approvalError, setApprovalError] = useState<string | null>(null)
  const [targetsByYear, setTargetsByYear] = useState<Record<number, { target: number; orderTarget: number }>>({})
  const [loading, setLoading] = useState(true)
  // 조회가 실패했는지. 빈 목록과 구분해서 알려주기 위한 것이다.
  const [loadError, setLoadError] = useState(false)
  /** 되돌리기 창 — 미수주 건을 견적중으로(2026-11-25). */
  const [reviveQuote, setReviveQuote] = useState<Quote | null>(null)
  const [reviving, setReviving] = useState(false)
  // 실제로 그리는 줄 수 = 페이징 단위. 화면 높이에 따라 달라지므로 상태로 둔다.
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const listBoxRef = useRef<HTMLDivElement>(null)   // 표가 들어가는 상자(남는 높이를 받는다)
  const headRef = useRef<HTMLTableSectionElement>(null)

  // 오늘·이번 달은 한국 기준.
  const nowParts = nowKSTParts()
  const curFy = nowParts.m >= 4 ? nowParts.y : nowParts.y - 1
  const cm = nowParts.m
  const curQuarter = cm >= 4 && cm <= 6 ? 1 : cm >= 7 && cm <= 9 ? 2 : cm >= 10 ? 3 : 4
  // 기본은 **올해**다(2026-11-28, 야간4 2-3) — 전에는 「유효 견적」이라 모달을 열면
  // 작성일+1개월 안의 건만 보였다.
  const [period, setPeriod] = useState<Period>('thisFy')
  // 모르는 값이 오면 「전체」로 떨어뜨린다(주소로 들어오는 값이라 무엇이든 올 수 있다).
  const [statusFilter, setStatusFilter] = useState(
    initialStatus && (STATUS_TABS.includes(initialStatus) || initialStatus === PENDING_LIVE) ? initialStatus : '전체')
  // 대필 알림(/dashboard?quote=견적번호)으로 들어오면 그 견적이 바로 보이도록 검색어로 시작한다.
  // 이 패널은 me 를 받은 뒤에야 붙어 서버 렌더에는 존재하지 않으므로 window 를 읽어도 안전하다.
  const [search, setSearch] = useState(() => {
    if (typeof window === 'undefined') return ''
    return new URLSearchParams(window.location.search).get('quote')?.trim() ?? ''
  })
  const [page, setPage] = useState(1)

  // 메모 툴팁 + 서브모달 상태
  // 목록 상자가 overflow 로 잘라서 툴팁을 포털로 띄운다. 앵커는 지금 가리키고 있는 줄.
  // 행 동작 메뉴(⋮). 한 번에 하나만 열리므로 앵커 ref 도 하나를 돌려 쓴다(메모 팝오버와 같은 방식).
  const [menuQuoteId, setMenuQuoteId] = useState<number | null>(null)
  // PDF 를 여는 중인 견적 id. 서명 URL 왕복 동안 아무 반응이 없으면 다시 누르게 된다.
  const [pdfBusyId, setPdfBusyId] = useState<number | null>(null)
  const pdfBusyRef = useRef(false)
  const menuAnchorRef = useRef<HTMLDivElement>(null)
  const router = useRouter()
  // 취소/실패
  const [editQuote, setEditQuote] = useState<Quote | null>(null)
  const [editStatus, setEditStatus] = useState<EditStatus>('취소요청')
  const [editFailReason, setEditFailReason] = useState('')
  /**
   * 사유 창이 떠 있는 견적 (2026-11-26, L3).
   *   reasonQuote — 목록의 「실주 사유 입력 필요」를 눌렀을 때. **사유만** 채운다.
   *   failPicked  — 실패로 바꾸는 창에서 고른 값. 상태 변경과 **함께** 저장된다.
   */
  const [reasonQuote, setReasonQuote] = useState<Quote | null>(null)
  /** 주소로 들어온 사유 창을 **한 번만** 연다(아래 loadData). */
  const reasonOpenedRef = useRef(false)
  const [reasonBusy, setReasonBusy] = useState(false)
  /**
   * ⚠ 2026-12-04 — `lost_reason`(**고른 글자**)을 함께 들고 간다. 전에는 세 칸만
   *   뽑아 글자를 **버렸다**. 라우트가 그 글자로 번호를 찾으므로(보낸 번호를 믿지
   *   않는다) 버리면 사유가 서버에 닿지 않는다.
   */
  const [failPicked, setFailPicked] = useState<LostPicked | null>(null)
  const [failPickOpen, setFailPickOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  // 삭제 요청은 결재로 올라간다 — 사유를 받은 뒤 이 모달에서 결재선을 지정한다.
  const [lineOpen, setLineOpen] = useState(false)
  // 본인 삭제의 2단 확인. 한 번 누르면 켜지고 3초 뒤 저절로 꺼진다(결재 문서 폐기와 같은 방식).
  const [confirmDelete, setConfirmDelete] = useState(false)
  // 발주서 등록
  const [poQuote, setPoQuote] = useState<Quote | null>(null)
  const [poFile, setPoFile] = useState<File | null>(null)
  const [poDelivery, setPoDelivery] = useState<'직납' | '택배발송'>('직납')
  /** 발주일 — 창을 열 때 오늘로 채운다(lib/quoteOrderDate.ts 의 규칙). */
  const [poOrderDate, setPoOrderDate] = useState(todayKST())
  const [poAddress, setPoAddress] = useState('')
  const [poAddressMode, setPoAddressMode] = useState<'company' | 'direct'>('company')
  const [poCompanyAddress, setPoCompanyAddress] = useState<string | null>(null)
  /** 납품 예정 장비(E) — 품목에 본체 묶음 줄이 있을 때만 섹션이 선다(2026-11-26 지시 ②). */
  const [poDevices, setPoDevices] = useState<DeliveryDraft[]>([])
  const [poSites, setPoSites] = useState<{ customer_id: number; label: string }[]>([])
  const [poContacts, setPoContacts] = useState<{ contact_id: number; name: string; phone: string | null; position: string | null; department: string | null }[]>([])
  /** 품목에 본체 묶음 줄이 있었는가 — 발주 창이 장비를 물을지 가른다(2026-11-26 지시 ②). */
  const [poNeedsDevices, setPoNeedsDevices] = useState(false)
  const [poContactId, setPoContactId] = useState<number | ''>('')
  const [poUploading, setPoUploading] = useState(false)
  const [poIsDragging, setPoIsDragging] = useState(false)
  const poFileRef = useRef<HTMLInputElement>(null)
  // 세금계산서 요청
  const [taxQuote, setTaxQuote] = useState<Quote | null>(null)
  const [taxDate, setTaxDate] = useState('')
  const [taxSending, setTaxSending] = useState(false)
  const { errors, setErrors, clearError, validate } = useFieldErrors<'taxDate'>()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setErrors({}) }, [taxQuote])

  const changePeriod = (next: Period) => { setPeriod(next); setPage(1) }

  // 데이터 로드(초기 + mutation 후 refetch). 본인 견적만.
  const loadData = async () => {
    /**
     * **되돌리기·사후입력 칸은 아직 없을 수 있다**(db/quote_revive_20261125.sql 미적용).
     * 함께 읽어 보고 42703 이면 빼고 한 번 더 읽는다 — 패널이 통째로 비지 않게.
     */
    const BASE = 'quote_id, quote_number, quote_date, created_at, total_supply, total_profit, profit_rate, status, quote_type, form_kind, customer_id, opportunity_id, dealer_id, pdf_url, shipping_date, order_memo, order_request_memo, order_completed_by, tax_completed_by, tax_invoice_date, fail_reason, purchase_order_at, tax_invoice_completed_at, engineer_id, created_by, quote_items(product_name, row_kind, price_list(model_jp))'
    /**
     * 숨긴 견적은 **목록에 서지 않는다**(2026-12-03, 2절 2-1).
     *   live 가 거짓인 판은 **칸이 아직 없는 DB** 를 위한 것이다(42703). 그 DB 에는
     *   숨긴 줄이 없으므로 결과가 같다 — 적용 전에도 목록이 그대로 뜬다.
     */
    const read = (cols: string, live: boolean) => {
      const q = supabase
        .from('quotes')
        // created_at — 결재 도입 경계를 가르는 값이다(견적일이 아니다. lib/quoteStatus.ts 설명).
        .select(cols)
        // 내 실적으로 잡히는 견적(engineer_id) + 내가 남 대신 쓴 견적(created_by).
        // 목록에는 둘 다 실리지만, 아래 실적 요약은 engineer_id 가 나인 것만 센다.
        .or(`engineer_id.eq.${engineerId},created_by.eq.${engineerId}`)
        .order('created_at', { ascending: false })
      return live ? q.is('deleted_at', null) : q
    }

    // dealer_stock 도 **함께 넣어 본다** — 없으면 아래 한 번 더 읽기가 받아 준다.
    //   숨김 칸도 마찬가지다(withLiveFilter) — 둘 다 없는 DB 에서는 종전 모양으로 떨어진다.
    let { data: qs, error } = await withLiveFilter(live => read(`${BASE}, revived_at, backfilled_at, dealer_stock`, live))
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const again = await withLiveFilter(live => read(BASE, live))
      qs = again.data
      error = again.error
    }
    // 조회가 실패해도 빈 배열이 되던 자리다. 그러면 "견적이 없다" 와 구분되지 않아
    // 장애를 알아챌 수 없었다 — 실패는 콘솔과 화면 양쪽에 남긴다.
    if (error) console.error('[myQuotes] 견적 조회 실패', error)
    setLoadError(!!error)
    /**
     * 칸 목록을 **글자로** 넘기면(위의 두 길) supabase 가 줄 모양을 좁혀 주지 못한다 —
     * 한 번 unknown 을 지나 이 화면이 쓰는 모양으로 읽는다(any 는 쓰지 않는다).
     */
    const list = (qs ?? []) as unknown as (Record<string, unknown> & {
      quote_id: number; customer_id: number | null; dealer_id: number | null; created_by?: number | null
    })[]
    // 고객사/대리점명: customers 별도 조회 후 병합(고객사 열람 권한이 없어 막히면 '-'/null).
    const ids = [...new Set(list.flatMap(q => [q.customer_id, q.dealer_id]).filter(Boolean))]
    const custMap: Record<number, string> = {}
    if (ids.length) {
      const { data: custs } = await supabase.from('customers').select('customer_id, company_name').in('customer_id', ids as number[])
      for (const c of custs ?? []) custMap[c.customer_id] = c.company_name
    }
    const { data: tgts } = await supabase.from('sales_targets').select('year, target_amount, order_target_amount').eq('engineer_id', engineerId).is('quarter', null)
    const tmap: Record<number, { target: number; orderTarget: number }> = {}
    for (const t of tgts ?? []) if (t.year != null) tmap[t.year] = { target: t.target_amount || 0, orderTarget: t.order_target_amount || 0 }
    /**
     * 주소로 들어온 **실주 사유 창**을 연다 (2026-12-03, 3절 3-3).
     *   할 일의 「실주 사유 입력 필요」 → /dashboard?reason=<번호> → 여기.
     *   목록을 읽은 **뒤**에 연다(그 줄을 찾아야 한다). 한 번만 연다 —
     *   닫고 나서 목록을 다시 읽을 때마다 또 뜨면 빠져나갈 수 없다.
     */
    if (openReasonFor && !reasonOpenedRef.current) {
      const hit = list.find(q => Number(q.quote_id) === Number(openReasonFor))
      if (hit) {
        reasonOpenedRef.current = true
        setReasonQuote(hit as unknown as Quote)
      }
    }
    setQuotes(list.map(q => ({
      ...q,
      // 사명이 **없는** 건과 **못 보는** 건은 다른 글자다(2026-11-28, 야간4 8-2).
      // 대리점 재고 건은 **비어 있는 것이 아니다** — 「대리점 재고」로 적는다(2026-11-30).
      company_name: quoteCustomerLabel(q.customer_id, q.customer_id == null ? null : custMap[q.customer_id], '-', isDealerStock(q)),
      dealer_name: (q.dealer_id != null && custMap[q.dealer_id]) || null,
      // 조회 칸이 Quote 보다 적다(임베드 모양도 다르다) — 화면이 쓰는 칸은 다 들어 있다.
      // 그래서 한 번 unknown 을 지난다. any 를 쓰지 않는 쪽을 골랐다.
    })) as unknown as Quote[])
    setTargetsByYear(tmap)

    // 「결재 올리기」 판정용 — 내가 쓴 견적만 물어본다(남의 견적에는 버튼이 나오지 않는다).
    // 결재 문서 조회는 RLS 가 「상신자 본인」을 열어 주므로 이 범위에서 전부 읽힌다.
    const mine = list.filter(q => q.created_by === engineerId).map(q => q.quote_id as number)
    setApprovalDocIds(await loadQuoteApprovalDocIds(mine))

    // 승인 게이트는 **목록 전체**를 물어본다 — 내 실적에 잡힌 남의 대필 견적도 발주서 등록·PDF 가
    // 나오는 행이라 게이트가 필요하다. 브라우저는 못 세므로 서버에 묻는다(fetchQuoteGates).
    setGates(await fetchQuoteGates(list.map(q => q.quote_id as number)))
    // 수리정보 뱃지 — 수리 건인 행만 담겨 온다(라우트가 가린다).
    setRepairStates(await fetchRepairInfoStates(list.map(q => q.quote_id as number)))
  }

  useEffect(() => {
    ;(async () => { await loadData(); setLoading(false) })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineerId])

  // 발주서 모달 열릴 때 연락처/회사주소 조회
  useEffect(() => {
    if (!poQuote?.customer_id) { setPoContacts([]); setPoCompanyAddress(null); return }
    Promise.all([
      supabase.from('contacts').select('contact_id, name, phone, position, department').is('deleted_at', null).eq('customer_id', poQuote.customer_id).order('contact_id'),
      supabase.from('customers').select('address').eq('customer_id', poQuote.customer_id).single(),
    ]).then(([{ data: contacts }, { data: cust }]) => {
      setPoContacts(contacts ?? [])
      setPoCompanyAddress(cust?.address ?? null)
      setPoAddressMode('company')
      setPoAddress('')
    })
    // 납품 예정 장비 — 품목을 읽고 **본체 묶음 줄이 있을 때만** 묻는다(lib/deliveryPending.ts).
    void Promise.all([
      supabase.from('quote_items').select('product_name, model_name, quantity, row_kind, group_kind').eq('quote_id', poQuote.quote_id),
      supabase.from('customers').select('customer_id, company_name, site_name, parent_customer_id').eq('customer_id', poQuote.customer_id).single(),
    ]).then(async ([{ data: items }, { data: site }]) => {
      // 판정은 **품목**이 한다(2026-11-26 지시 ②) — 본체 묶음 줄이 없으면 묻지 않는다.
      if (!needsDeliveryDevices(items ?? [])) { setPoDevices([]); setPoSites([]); setPoNeedsDevices(false); return }
      // 고를 수 있는 사업장 — 그 사업장과 **같은 회사의 형제 사업장**.
      const parent = site?.parent_customer_id ?? null
      const sibs = parent
        ? (await supabase.from('customers').select('customer_id, company_name, site_name').eq('parent_customer_id', parent).is('deleted_at', null).order('site_name')).data
        : null
      const list = (sibs && sibs.length > 0 ? sibs : [site].filter(Boolean)) as { customer_id: number; company_name: string | null; site_name: string | null }[]
      setPoSites(list.map(c => ({ customer_id: Number(c.customer_id), label: [c.company_name, c.site_name].filter(Boolean).join(' » ') })))
      setPoDevices(draftsFromItems(items ?? [], { customerId: poQuote.customer_id ?? null, month: nextMonthKey() }))
      setPoNeedsDevices(true)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poQuote])

  // 선택 기간 → 날짜 범위. KPI·테이블 모두 이 범위 기준.
  // 유효 견적: 견적 유효기간(작성일+1개월-1일)이 아직 안 지난 견적 = validFromDate(오늘) ~ 오늘.
  // 만료일 계산은 lib/quoteStatus.ts 에 모여 있다(자동 실주·80 대시보드와 같은 함수).
  const today = todayKST()
  const { start: rangeStart, end: rangeEnd } = periodDates(period, curFy, cm, curQuarter)
  const inRangeDate = (q: Quote) => q.quote_date >= rangeStart && q.quote_date <= rangeEnd
  /** 만료됐지만 아직 견적중인 건 — 줄에 「만료」 표를 붙인다(자동 실주 전이거나 판단이 남은 건이다). */
  // 기준일은 coalesce(revived_at, quote_date) 다 — 되돌린 건은 되돌린 날부터 다시 1개월이다.
  const isOverdue = (q: Quote) => q.status === PENDING_STATUS && isExpired(expiryBase(q), today)
  /**
   * 유효 견적 모드의 판정은 lib/quoteStatus.ts 의 inValidQuoteView 다 —
   * 유효기간은 **진행 중인 건에만** 적용하고(견적중·결재중·보류·발주 대기),
   * 주문완료·세금계산서 요청·매출완료·실패 같은 결과가 난 건은 기간과 무관하게 남는다.
   * 다른 기간 선택은 그 기간의 성적을 보는 화면이라 날짜로만 거른다.
   */
  const dateFiltered = quotes.filter(inRangeDate)
  // ── 실적 요약(아래 KPI·달성률)은 목록과 모수가 다르다. ──
  // 목록에는 내가 남 대신 쓴 견적도 실리지만, 그 실적은 원래 담당자의 것이다.
  // 그래서 집계는 engineer_id 가 나인 건만 쓴다 — 실적 현황(app/sales)과 같은 기준.
  // ── 달성률: 선택 기간에 맞춰 연간 목표를 분할(월÷12·분기÷4·반기÷2·연간×1). 유효 견적은 월에 준해 ÷12. ──
  const divisor = PERIOD_DIVISOR[period]
  // 「지난해」만 그 해 목표를 본다. 「전체」는 올해 목표로 잰다(해마다 견주는 일은 실적 현황이 맡는다).
  const targetYear = period === 'prevFy' ? curFy - 1 : curFy

  /**
   * 요약 여섯 칸의 숫자 — 셈은 **lib/myQuotesSummary.ts** 하나다(2026-11-28, 야간4 2-1).
   *
   * 정의는 한 줄도 바뀌지 않았다. 옮긴 까닭은 칸의 생김새를 바꾸면서 숫자가 함께
   * 흔들렸는지 **눈으로는 가릴 수 없기** 때문이다 — 순수 함수라 하네스가 그대로 돌린다
   * (scripts/my-quotes-summary-check.js).
   */
  const S = myQuotesSummary({
    quotes, engineerId, rangeStart, rangeEnd,
    isOrdered, revenueStatus: REVENUE_STATUS, pendingStatus: PENDING_STATUS,
    divisor, target: targetsByYear[targetYear] ?? null,
  })
  const achieveColor = achieveColorOf(S.achieve)
  const orderAchieveColor = achieveColorOf(S.orderAchieve)

  // 옆 열(활동·알림)에 맞춰 카드가 늘어나면, 표 상자에 남는 높이만큼 줄을 더 싣는다.
  // 표 상자는 flex: 1 + overflowY: hidden 이라 줄이 늘어도 상자가 되레 커지지 않는다 →
  // 줄 수가 계속 늘어나는 되먹임 없이 한두 번에 멈춘다.
  // 초기 측정도 ResizeObserver 가 등록 직후 한 번 호출해준다(그래서 effect 본문에서 상태를 건드리지 않는다).
  useEffect(() => {
    if (!fitToHeight) return
    const box = listBoxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const avail = box.clientHeight - (headRef.current?.offsetHeight ?? 0)
      const next = Math.max(PAGE_SIZE, Math.min(MAX_PAGE_SIZE, Math.floor(avail / ROW_H)))
      setPageSize(prev => (prev === next ? prev : next))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [fitToHeight])

  const filtered = dateFiltered.filter(q => {
    // 회사 쪽은 공용 함수가 본다(lib/companySearch.ts). 이 자리가 더 보는 것:
    // **견적번호와 품목**이다(2026-11-28, 야간4 2-3) — 「S-NEX」로 찾는 손이 있었다.
    // 2026-12-02 — **대리점 이름**도 본다. 대리점 재고 건은 수요처가 비어 있어
    //   대리점 이름으로 찾으면 한 건도 안 나왔다.
    const matchSearch = matchesCompany({ company_name: q.company_name }, search,
      [q.quote_number, itemsTextOf(q), q.dealer_name])
    const matchStatus = statusFilter === '전체' ? true
      // 「견적중(유효)」 — 견적중이면서 **만료되지 않은** 건. isOverdue 가 그 판정이다.
      : statusFilter === PENDING_LIVE ? (q.status === PENDING_STATUS && !isOverdue(q))
        : q.status === statusFilter
    return matchSearch && matchStatus
  })
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const pageSafe = Math.min(page, totalPages)
  const paged = filtered.slice((pageSafe - 1) * pageSize, pageSafe * pageSize)
  // 목록(검색·상태·기간)이 바뀌면 사라진 견적의 선택은 자동으로 걷힌다. 이 파일엔 sel 상태가 이미 있어 이름을 달리한다.
  const quoteSel = useQuoteSelection(filtered.map(q => q.quote_id))
  const pagedIds = paged.map(q => q.quote_id)
  const allPagedSelected = pagedIds.length > 0 && pagedIds.every(id => quoteSel.isSelected(id))

  /**
   * 견적서 PDF 열기 — **확정 때 저장된 파일**을 연다. 확정일이 찍힌 고객 발송용 문서이고
   * 결재 중·반려·승인 뒤 모두 같다(lib/openQuotePdf.tsx). 게이트를 보지 않는다.
   */
  const openPdf = async (q: Quote) => {
    // state 는 다음 렌더에야 반영돼 같은 틱의 연타를 못 막는다 — 판정은 ref 로 한다.
    if (pdfBusyRef.current) return
    if (!q.pdf_url) return
    pdfBusyRef.current = true
    setPdfBusyId(q.quote_id)
    try {
      const res = await openQuotePdf({
        quoteId: q.quote_id, pdfUrl: q.pdf_url, engineerId,
        // 열람 기록용 — 라우트를 거치지 않는 옛 URL 에서도 두 칸이 차게.
        quoteNumber: q.quote_number, companyName: q.company_name,
      })
      if (!res.ok) toast.error(res.error)
    } finally {
      pdfBusyRef.current = false
      setPdfBusyId(null)   // 실패해도 원래대로 돌아온다
    }
  }

  // 삭제 요청은 그 견적을 쓴 사람만 할 수 있다. 대필 건이면 실적 담당자가 아니라 대필한 사람이다
  // — 실적을 받은 쪽은 견적서를 만들지 않았으므로 지워도 되는 건인지 판단할 수 없다.
  // (대필이 아니면 두 값이 같아 종전과 똑같이 동작한다. created_by 가 빈 옛 데이터는 engineer_id 로 본다.)
  const canRequestDelete = (q: Quote) => (q.created_by ?? q.engineer_id) === engineerId

  // ── 결재 올리기(나중 상신) ──
  // 확정 때 상신이 실패한 건을 구제하는 길이다. 판정은 lib/quoteApprovalDocs.ts 하나에 있다
  // (실적 현황 목록도 같은 함수를 쓴다 — 두 곳에 짜면 버튼이 어긋난다).
  const canSubmitFor = (q: Quote) => canSubmitApproval(q, engineerId, approvalDocIds)

  // ── 승인 게이트 (전자결재 6단계 B) ──
  // allows=false 면 발주서 등록·계산서 요청·PDF 열기를 내지 않는다. 게이트를 못 읽었으면(null)
  // 「확인 중」이라 역시 내지 않는다 — 승인되지 않은 견적이 빠져나가는 쪽이 더 나쁘다.
  const gateOfRow = (q: Quote) => gateFor(q.quote_id, gates)
  const allowsFor = (q: Quote) => gateAllows(gateOfRow(q))
  /** 버튼을 숨긴 이유. 「확인 중」도 알려 준다 — 버튼이 왜 없는지 모르면 새로고침만 반복한다. */
  const gateTitleFor = (q: Quote) =>
    gates == null ? '결재 상태를 확인하는 중입니다' : (gateNotice(gateOfRow(q), q.status) ?? undefined)
  /** PDF 를 열 수 있는가 — 저장된 파일이 있으면 열 수 있다(게이트를 보지 않는다). */
  const pdfOpenableFor = (q: Quote) => !!q.pdf_url
  /** 결재가 도는 중인 행 — 상태 변경·삭제 요청을 아예 내지 않는다. */
  const isPendingRow = (q: Quote) => q.status === SUBMITTED_STATUS

  /** 결재선 모달의 [확인] — 'check' 로 먼저 걸러 내고, 통과하면 상신한다. */
  const submitApproval = async (lines: LineInput[]) => {
    const target = approvalQuote
    if (!target || approvalChecking) return
    setApprovalChecking(true)
    const chk = await checkQuoteApprovalLines(lines)
    if (!chk.ok) {
      setApprovalChecking(false)
      setApprovalError(chk.error ?? '결재선을 쓸 수 없습니다')
      return
    }
    const res = await submitQuoteApproval(target.quote_id, lines)
    setApprovalChecking(false)
    if (!res.ok) {
      // 서버가 상태를 되돌렸다. 모달을 닫지 않고 사유를 보여 준다.
      setApprovalError(res.error ?? '결재 상신에 실패했습니다')
      return
    }
    setApprovalQuote(null)
    setApprovalError(null)
    toast.success(`${target.quote_number} 결재를 올렸습니다`)
    await loadData()
  }

  // ── mutation 핸들러 (공용 함수 사용 + toast + refetch) ──
  // 삭제는 사유가 있어야 한다 — 본인 삭제든 결재든 왜 지웠는지가 남아야 한다.
  const reasonRequired = editStatus === '취소요청'
  /**
   * 실주 사유 문턱 (2026-12-04) — 라우트의 `ENFORCE_HERE` 를 켜면서 화면도 같은
   * 조건으로 미리 막는다. 만료일은 보낸 값이 아니라 **작성일에서 센다**(quoteExpiry).
   */
  const lostBlocked = editQuote != null && editStatus === FAIL_STATUS
    && quoteLostBlocked({ expiry: quoteExpiry(String(editQuote.quote_date ?? '').slice(0, 10)), picked: failPicked != null })
  const reasonMissing = (reasonRequired && !editFailReason.trim()) || lostBlocked
  // 아직 실적에 잡히지 않은 견적은 결재 없이 바로 지운다. 판정 기준은 서버와 같은 파일을 읽는다.
  /**
   * 본인 삭제 판정 — **서버(/api/quote-delete 의 self)와 같은 함수**다(lib/quoteDeletePolicy.ts).
   * 상태만으로는 가를 수 없다: 승인 뒤 '견적중' 으로 돌아온 견적도, 반려로 끝난 견적도
   * 상태만 보면 삭제가 열린다. 결재 문서 이력은 게이트 응답으로 받는다(작성자 건에만 담겨 온다).
   */
  const deleteVerdict = editQuote
    ? selfDeleteVerdict({
      status: editQuote.status,
      gate: gateFor(editQuote.quote_id, gates),
      docs: docHistoryFor(editQuote.quote_id, gates),
      // 유효기간 만료 건은 **사유가 먼저**다(2026-12-03, 2절 2-2) — 서버와 같은 판정이다.
      failReason: editQuote.fail_reason,
    })
    : null
  /**
   * 게이트 표를 아직 못 읽었다 — 어느 길로 갈지 정할 수 없으니 버튼을 잠근다.
   * **표는 읽었는데 이력이 없는 경우(남의 견적)는 잠그지 않는다** — 그때도 삭제 요청은
   * 올릴 수 있어야 한다(라우트가 작성자·관리자 권한을 다시 본다).
   */
  const deleteWaiting = gates == null
  /** 회수·폐기된 결재 문서까지 함께 지우는 길인가. 확인 문구가 달라진다. */
  const selfDeleteWithDocs = deleteVerdict?.ok === true && deleteVerdict.withDocuments
  /**
   * 삭제 요청(결재)을 올릴 수 있는가 — **서버와 같은 함수**다(lib/quoteDeletePolicy.ts).
   * 반려 견적은 어떤 경로로도 지울 수 없다. 남의 견적은 이력이 담겨 오지 않아 막지 않는다
   * (서버가 자기가 읽은 값으로 다시 본다).
   */
  const requestVerdict = editQuote
    ? requestDeleteVerdict({
      status: editQuote.status,
      docs: docHistoryFor(editQuote.quote_id, gates),
    })
    : null
  /** 삭제 요청마저 막혔다 — 창에서 할 수 있는 일이 없으니 확인을 잠근다. */
  const requestBlocked = requestVerdict != null && !requestVerdict.ok
  /** 결재 없이 바로 지울 수 있는 건인가. 판정은 서버와 같은 함수다. */
  const selfDelete = reasonRequired && deleteVerdict?.ok === true

  // 2단 확인은 3초만 열어 둔다 — 창을 띄워 두고 잊었다가 무심코 두 번째를 누르는 일이 없게.
  useEffect(() => {
    if (!confirmDelete) return
    const t = setTimeout(() => setConfirmDelete(false), 3000)
    return () => clearTimeout(t)
  }, [confirmDelete])

  // 다른 견적을 열거나 상태를 바꾸면 확인을 처음으로 되돌린다.
  useEffect(() => { setConfirmDelete(false) }, [editQuote, editStatus])

  const handleSave = async () => {
    if (!editQuote || reasonMissing) return
    // 본인 삭제 — 한 번 더 눌러야 실행된다.
    if (selfDelete) {
      if (!confirmDelete) { setConfirmDelete(true); return }
      setConfirmDelete(false)
      await runSelfDelete()
      return
    }
    // 그 밖의 상태는 결재로 올라간다 — 사유를 받은 다음 결재선을 지정한다.
    if (reasonRequired) { setLineOpen(true); return }
    setSaving(true)
    try {
      // 되돌릴 때는 미수주 사유를 지운다(빈 문자열 → 공용 함수가 null 로 저장한다).
      const reason = editStatus === '견적중' ? '' : editFailReason
      await updateQuoteStatus({
        quoteId: editQuote.quote_id, status: editStatus, reason,
        // 실패로 바꿀 때 창에서 고른 사유 카테고리를 함께 적는다(L3).
        lost: editStatus === FAIL_STATUS && failPicked ? failPicked : undefined,
      })
      toast.success(editStatus === '견적중' ? '견적중으로 되돌렸습니다' : `${editStatus} 처리되었습니다`)
      setEditQuote(null)
      await loadData()
    } catch (e) {
      toast.error(`처리 실패: ${errMessage(e, '오류')}`)
    } finally {
      setSaving(false)
    }
  }

  /** 본인 삭제 — 결재를 거치지 않고 바로 지운다. 되돌릴 수 없다. */
  const runSelfDelete = async () => {
    if (!editQuote) return
    setSaving(true)
    const res = await deleteQuoteSelf(editQuote.quote_id, editFailReason)
    setSaving(false)
    if (!res.ok) { toast.error(`삭제 실패: ${res.error}`); return }
    toast.success(`${editQuote.quote_number} 견적을 삭제했습니다`)
    setEditQuote(null)
    await loadData()
  }

  /**
   * 삭제 요청 상신. 상태를 '취소요청' 으로 바꾼 뒤 결재 문서를 만든다.
   *
   * 순서를 바꿀 수 없다 — 상신 라우트는 견적이 이미 '취소요청' 인지 보고 올린다. 대신 상신이
   * 실패하면 상태를 되돌린다. 그러지 않으면 결재도 삭제도 되지 않은 채 '취소요청' 에 갇힌다.
   * 상태 변경을 서버로 옮기지 않는 이유는 /api/quote-delete 머리말에 적혀 있다(감사 기록의 행위자).
   */
  const submitDelete = async (lines: LineInput[]) => {
    if (!editQuote) return
    const target = editQuote
    setLineOpen(false)
    setSaving(true)
    try {
      await updateQuoteStatus({ quoteId: target.quote_id, status: '취소요청', reason: editFailReason })
      const res = await submitQuoteDelete(target.quote_id, lines)
      if (!res.ok) {
        // 원래 상태로 되돌린다. 미수주 사유도 있던 그대로 살린다.
        await updateQuoteStatus({ quoteId: target.quote_id, status: target.status, reason: target.fail_reason ?? '' })
          .catch(e => console.error('[quote] delete submit rollback failed', { quoteId: target.quote_id, error: e }))
        toast.error(`삭제 요청 실패: ${res.error}`)
        return
      }
      toast.success('삭제 요청을 결재로 올렸습니다')
      setEditQuote(null)
      await loadData()
    } catch (e) {
      toast.error(`처리 실패: ${e instanceof Error ? e.message : '오류'}`)
    } finally {
      setSaving(false)
    }
  }

  /** 납품 예정 장비가 덜 찼으면 등록을 막는다(장비 견적일 때만). */
  const poBlocked = poQuote && poNeedsDevices ? draftsBlocked(poDevices) : null

  const handlePoUpload = async () => {
    if (!poQuote || !poFile) return
    setPoUploading(true)
    let deliveryAddress: string | undefined
    if (poDelivery === '택배발송') {
      const selectedContact = poContacts.find(c => c.contact_id === poContactId)
      const finalAddress = poAddressMode === 'company' ? (poCompanyAddress ?? '') : poAddress.trim()
      const parts: string[] = []
      if (selectedContact) {
        const label = [selectedContact.name, selectedContact.position || selectedContact.department].filter(Boolean).join(' ')
        parts.push(`받는사람: ${label}`)
        if (selectedContact.phone) parts.push(`연락처: ${selectedContact.phone}`)
      }
      if (finalAddress) parts.push(`주소: ${finalAddress}`)
      if (parts.length > 0) deliveryAddress = parts.join('\n')
    }
    const result = await uploadPurchaseOrder({
      quoteId: poQuote.quote_id, quoteNumber: poQuote.quote_number, file: poFile, deliveryMethod: poDelivery, deliveryAddress,
      devices: poNeedsDevices ? poDevices : undefined,
      orderDate: poOrderDate,
    })
    setPoUploading(false)
    if (!result.ok) { toast.error(`발주서 등록 실패: ${result.error}`); return }
    toast.success('발주서가 등록되었습니다')
    setPoQuote(null); setPoFile(null); setPoAddress(''); setPoAddressMode('company'); setPoCompanyAddress(null); setPoContactId(''); setPoContacts([]); setPoDevices([]); setPoSites([]); setPoNeedsDevices(false)
    await loadData()
  }

  /**
   * 메모만 저장한다 — 목록의 메모 팝오버가 부른다.
   * 발주서 등록과 **따로** 둔 이유: 등록 모달 안에만 메모 칸이 있어서, 올리고 나면 자기가 쓴
   * 요청 메모를 다시 볼 수도 고칠 수도 없었다(그 모달은 늘 빈 칸으로 열렸다).
   */
  const saveQuoteMemo = async (quoteId: number, patch: { requestMemo?: string; orderMemo?: string }): Promise<boolean> => {
    const r = await saveQuoteMemoApi({ quoteId, ...patch })
    if (!r.ok) { toast.error(`메모를 저장하지 못했습니다: ${r.error}`); return false }
    toast.success('메모를 저장했습니다')
    await loadData()
    return true
  }

  const handleTaxRequest = async () => {
    if (!taxQuote) return
    const ok = validate({ taxDate: taxDate ? null : '요청 발행일을 선택해주세요' })
    if (!ok) return
    setTaxSending(true)
    const result = await requestTaxInvoice({ quoteId: taxQuote.quote_id, taxDate: taxDate || undefined })
    setTaxSending(false)
    if (!result.ok) { toast.error(`세금계산서 요청 실패: ${result.error}`); return }
    toast.success('세금계산서 발행을 요청했습니다')
    setTaxQuote(null); setTaxDate('')
    await loadData()
  }

  const inp: CSSProperties = { padding: '6px 10px', border: `1px solid ${BORDER}`, borderRadius: R.icon, fontSize: 13, outline: 'none', background: '#fff', boxSizing: 'border-box', colorScheme: 'light' }
  /** 머리줄에 서는 조종 칸은 조금 낮다 — 제목(17px)과 한 줄에 서야 한다. */
  const headInp: CSSProperties = { ...inp, padding: '4px 8px', fontSize: 12, fontWeight: 600, color: TEXT }

  /**
   * 기간 · 상태 · 검색 · 엑셀 — **한 줄**이다(2026-11-28, 야간4 2-3).
   * controlsTarget 이 있으면 모달 머리줄에 포털로 심고, 없으면 패널 안에 제 줄로 선다.
   */
  const controlsRow = (
    <div className="myq-controls" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 }}>
      {/* 기간 — 다섯 갈래 하나. 요약 여섯 칸과 목록이 **같은 범위**를 본다. */}
      <select value={period} onChange={e => changePeriod(e.target.value as Period)}
        title="기간 — 요약과 목록이 함께 바뀝니다" aria-label="기간" style={headInp}>
        {PERIODS.map(x => <option key={x.key} value={x.key}>{periodLabel(x.key, curFy)}</option>)}
      </select>
      {/* 상태 — 칩 열두 개 한 줄을 드롭다운으로 바꿨다. 「전체」가 맨 위다. */}
      <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1) }}
        title="상태" aria-label="상태" style={headInp}>
        {STATUS_TABS.map(st => (
          <option key={st} value={st}>{st === '전체' ? '상태: 전체' : salesStatusLabel(st)}</option>
        ))}
        {/* 「견적중(유효)」는 저장된 상태가 아니라 **거르는 눈**이다 — 목록 끝에 따로 둔다. */}
        <option value={PENDING_LIVE}>{PENDING_LIVE}</option>
      </select>
      <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
        placeholder="번호 · 고객사 · 품목" aria-label="검색"
        style={{ ...headInp, fontWeight: 400, width: 170, minWidth: 110 }} />
      {/* 선택한 견적을 이익률 분석표 엑셀로 내보낸다(보이는 행만 선택 가능). */}
      <QuoteExcelButton
        quoteIds={quoteSel.selected}
        engineerId={engineerId}
        onDone={quoteSel.clear}
        size={26}
      />
    </div>
  )
  const controls = controlsTarget
    ? createPortal(controlsRow, controlsTarget)
    : (
      <div style={{ padding: '10px 16px', borderBottom: `1px solid ${BORDER}`, display: 'flex', justifyContent: 'flex-end' }}>
        {controlsRow}
      </div>
    )

  return (
    <div
      style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: R.control, overflow: 'hidden',
        ...(fitToHeight ? { flex: 1, display: 'flex', flexDirection: 'column' } as const : null) }}>
      {/* ── 요약 여섯 칸 (2026-11-28, 야간4 2-1) ─────────────────────────────
          제목 「내 견적」을 **걷었다**. 이 판은 늘 「내 견적」 모달 안에 뜨고, 모달
          머리줄에 이미 같은 글자가 17/800 으로 서 있었다 — 같은 말이 두 줄 겹치면
          그만큼 숫자가 아래로 밀린다. 그 자리를 요약이 받는다.

          생김새는 실적 현황의 여섯 칸과 **같은 것**이다(components/sales/StatTile.tsx) —
          같은 폭 회색 타일 한 줄, 금액은 억·만 축약이고 전체 자릿수는 호버로 본다.
          전에는 라벨+금액 묶음 여섯 개를 gap 20 flex 로 늘어놓아, 금액 자릿수에 따라
          칸 폭이 저마다 달라지고 줄이 접혔다. 숫자 정의는 바뀌지 않았다. */}
      <div style={{ padding: '12px 16px', borderBottom: `1px solid ${BORDER}` }}>
        {loading ? (
          <div style={{ fontSize: 13, color: MUTED }}>불러오는 중...</div>
        ) : loadError ? (
          // 조회 실패를 0원과 구분해서 보여준다 — 실적이 0 인 것과 못 읽은 것은 전혀 다르다.
          <div style={{ fontSize: 13, color: '#ef4444', fontWeight: 700 }}>데이터를 불러오지 못했습니다</div>
        ) : (
          <div className="myq-tiles">
            <StatTile label="견적 제출" value={krwShort(S.quotedAmt)} full={krwFull(S.quotedAmt)} sub={`${S.quotedCnt}건`} />
            {/* 견적중 — 위 모수 중 상태가 「견적중」인 것이다(견적 제출의 부분집합). */}
            <StatTile label="견적중" value={krwShort(S.pendingAmt)} full={krwFull(S.pendingAmt)} sub={`${S.pendingCnt}건`} />
            <StatTile label="수주액" value={krwShort(S.orderedAmt)} full={krwFull(S.orderedAmt)}
              color={S.orderedAmt > 0 ? undefined : MUTED}
              sub={S.convRate !== null ? `${S.orderedCnt}건 · 전환 ${S.convRate.toFixed(1)}%` : `${S.orderedCnt}건`} />
            {/* 매출 완료액 — 순이익·이익률을 보조 줄로 받는다(제 칸을 쓰지 않는다). */}
            <StatTile label="매출 완료액" value={krwShort(S.revenueAmt)} full={krwFull(S.revenueAmt)} color={BLUE}
              sub={S.profitAmt > 0
                ? `순이익 ${krwShort(S.profitAmt)}${S.profitRate !== null ? ` · ${S.profitRate.toFixed(1)}%` : ''}`
                : '순이익 —'}
              subFull={S.profitAmt > 0 ? krwFull(S.profitAmt) : undefined} />
            {/* 달성률 둘 — 목표가 없으면 「미설정」이다. 전에는 칸 자체가 사라져,
                목표를 안 넣은 사람에게는 여섯 칸이 네 칸으로 보였다. */}
            <StatTile label="수주 달성률" value={S.orderAchieve !== null ? `${S.orderAchieve.toFixed(1)}%` : '미설정'}
              color={orderAchieveColor} gauge={S.orderTarget > 0 ? (S.orderAchieve ?? 0) : null} gaugeColor={orderAchieveColor}
              sub={S.orderTarget > 0 ? `${krwShort(S.orderedAmt)} / ${krwShort(S.orderTarget)}` : null}
              subFull={S.orderTarget > 0 ? `${krwFull(S.orderedAmt)} / ${krwFull(S.orderTarget)}` : undefined} />
            <StatTile label="매출 달성률" value={S.achieve !== null ? `${S.achieve.toFixed(1)}%` : '미설정'}
              color={achieveColor} gauge={S.salesTarget > 0 ? (S.achieve ?? 0) : null} gaugeColor={achieveColor}
              sub={S.salesTarget > 0 ? `${krwShort(S.revenueAmt)} / ${krwShort(S.salesTarget)}` : null}
              subFull={S.salesTarget > 0 ? `${krwFull(S.revenueAmt)} / ${krwFull(S.salesTarget)}` : undefined} />
          </div>
        )}
      </div>

      {/* ── 제목 줄의 **조종 칸** (2026-11-28, 야간4 2-3) ────────────────────
          기간 · 상태 · 검색 · 엑셀이 **모달 머리줄**로 올라갔다(controlsTarget 이 있으면
          그 자리에 포털로 심는다 — components/dashboard/MyQuoteCard.tsx).

          전에는 줄이 **둘**이었다: 셀렉트 셋 + 검색 한 줄, 그 아래 상태 칩 열두 개 한 줄.
          두 줄이 합쳐 70px 을 먹고, 상태 칩은 좁아지면 가로로 밀려 **본 사람만** 뒤쪽
          상태를 보았다. 지금은 제목과 같은 줄에 **드롭다운 둘 + 검색 하나**다.
          칩을 드롭다운으로 바꾼 값: 열두 상태가 늘 같은 자리에서 한 번에 보인다. */}
      {controls}

      {/* 테이블 — fitToHeight 면 카드에서 남는 높이를 이 상자가 받고, 그 높이만큼 줄을 싣는다 */}
      <div ref={listBoxRef} style={{ overflowX: 'auto', ...(fitToHeight ? { flex: 1, minHeight: 0, overflowY: 'hidden' } as const : null) }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 32, color: MUTED, fontSize: 13 }}>불러오는 중...</div>
        ) : loadError ? (
          <div style={{ height: ROW_H * pageSize, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ef4444', fontSize: 13, fontWeight: 700 }}>데이터를 불러오지 못했습니다</div>
        ) : paged.length === 0 ? (
          <div style={{ height: ROW_H * pageSize, display: 'flex', alignItems: 'center', justifyContent: 'center', color: MUTED, fontSize: 13 }}>견적이 없습니다</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead ref={headRef}>
              <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                <th style={{ width: 36, padding: '8px 6px', textAlign: 'center', background: BAND_BG }}>
                  <input type="checkbox" checked={allPagedSelected} onChange={() => quoteSel.toggleAll(pagedIds)}
                    title="이 페이지 전체 선택/해제" style={{ cursor: 'pointer' }} />
                </th>
                {['견적번호', '고객사', '품목', '매출액', '상태', '관리'].map(h => (
                  <th key={h} style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: MUTED, whiteSpace: 'nowrap', background: BAND_BG }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paged.map(q => {
                const hasProfit = q.total_profit != null && q.total_profit !== 0
                const profitConfirmed = ['발주(주문 대기)', '주문완료', '세금계산서 요청', '매출완료'].includes(q.status)
                const profitColor = profitConfirmed ? '#15803d' : TEXT
                const profitRateColor = profitConfirmed ? ((q.profit_rate || 0) >= 40 ? '#15803d' : ORANGE) : GRAY
                // 품목명은 **저장된 값(product_name)이 먼저**다. 가격표(price_list)는 비었을 때만 쓴다 —
                // 가격표를 다시 등록하면 설명이 덮어쓰이는데, 그 글자를 먼저 쓰면 지난 견적의 품목명이
                // 따라 바뀌어 버린다(가격표 2단계에서 뒤집었다).
                // 검색도 **같은 글자**를 본다(itemsTextOf 하나다 — 보이는 것과 찾히는 것이 어긋나지 않게).
                const itemNames = itemsTextOf(q) || '-'
                const showOrderInfo = ['주문완료', '세금계산서 요청', '매출완료'].includes(q.status)
                /**
                 * **상태 보조 한 줄** — 뱃지 아래 11px 한 자리다(2026-11-28, 야간4 2-2).
                 *
                 * 전에는 이 칸이 세로로 계속 쌓였다: 뱃지 · 반려 사유 · 만료 · 실주 사유 ·
                 * 출하예정 · 포캐스트 · 할 일 · 메모 둘. 줄 높이가 건마다 달라져 **스무 줄을
                 * 훑는 눈이 매번 자리를 다시 찾아야** 했다. 보조는 **한 번에 하나**만 적는다 —
                 * 급한 것이 위다: 실주 사유 → 반려 사유 → 만료 → 출하예정 → 매출일.
                 */
                const statusSub = (() => {
                  if (q.status === FAIL_STATUS && isReasonPending(q)) return { kind: 'reason' } as const
                  if (q.status === REJECTED_STATUS && docIdFor(q.quote_id, gates) != null) return { kind: 'rejected' } as const
                  if (isOverdue(q)) return { kind: 'overdue' } as const
                  if (showOrderInfo && q.shipping_date) return { kind: 'ship', text: q.shipping_date } as const
                  if (q.tax_invoice_completed_at) return { kind: 'revenue', text: q.tax_invoice_completed_at.slice(0, 10) } as const
                  return null
                })()
                return (
                  // 호버·고른 줄이 **같은 링**이다(2026-11-26 묶음2 D).
                  // 높이는 **42px 고정**이다(2026-11-28, 야간4 2-2) — 위아래 3px 패딩에
                  // 두 줄(줄간 1.25)이 들어간다. 건마다 달라지던 높이를 못 박았다.
                  <tr key={q.quote_id}
                    className="ems-pick"
                    aria-selected={quoteSel.isSelected(q.quote_id)}
                    style={{ height: ROW_H, borderBottom: `1px solid ${BORDER}` }}>
                    <td style={{ ...CELL, padding: '3px 6px', textAlign: 'center' }}>
                      <input type="checkbox" checked={quoteSel.isSelected(q.quote_id)} onChange={() => quoteSel.toggle(q.quote_id)} style={{ cursor: 'pointer' }} />
                    </td>

                    {/* ① 견적번호 / 날짜 */}
                    <td style={{ ...CELL, textAlign: 'left' }}>
                      {/* PDF 는 승인 게이트가 허용할 때만 열린다(전자결재 6단계 B) — 막힌 행은
                          아이콘·클릭을 모두 거두고 이유를 title 로 알린다(서버도 409 로 막는다).
                          아이콘은 번호 **앞**에 선다(2026-11-28) — 「문서 하나」로 먼저 읽힌다. */}
                      {(() => {
                        const pdfOpen = pdfOpenableFor(q)
                        return (
                          <div
                            onClick={() => { if (pdfOpen) openPdf(q) }}
                            title={pdfBusyId === q.quote_id ? '여는 중…' : (!pdfOpen ? gateTitleFor(q) : undefined)}
                            style={{ ...LINE1, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 700, color: pdfOpen ? BLUE : TEXT, cursor: pdfOpen && pdfBusyId === null ? 'pointer' : 'default', opacity: pdfBusyId === q.quote_id ? 0.5 : 1, transition: 'opacity 0.15s ease' }}>
                            {pdfOpen && (
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={MUTED} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-label="PDF" style={{ flexShrink: 0 }}>
                                <title>PDF 열기</title>
                                <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
                                <path d="M14 3v6h6" />
                              </svg>
                            )}
                            {/* 대필 건 표시. 쓴 사람과 실적 담당자가 다른 견적에만 붙는다. */}
                            {isOnBehalf(q) && (
                              <span title="대필 견적" style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: BLUE, flexShrink: 0 }} />
                            )}
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{q.quote_number}</span>
                            {/* 견적 날짜와 실제로 넣은 날이 다르면 작은 표시(지난 날짜로 넣은 건). */}
                            <BackdatedMark quoteDate={q.quote_date} createdAt={q.created_at} color={MUTED} />
                            {/* 되돌림 — 미수주였다가 견적중으로 되살린 줄. 유효기간은 그 날부터 1개월이다. */}
                            {isRevived(q) && (
                              <span style={{
                                fontSize: 10, padding: '0 5px', borderRadius: R.tag, flexShrink: 0,
                                background: '#eff6ff', color: BLUE, fontWeight: 700, whiteSpace: 'nowrap',
                              }}>
                                {reviveBadge(q)}
                              </span>
                            )}
                          </div>
                        )
                      })()}
                      <div style={LINE2}>{q.quote_date}</div>
                    </td>

                    {/* ② 고객사 / 대리점 */}
                    <td style={{ ...CELL, maxWidth: 150, textAlign: 'left' }}>
                      <div style={{ ...LINE1, fontWeight: 600, color: TEXT }}>{q.company_name || '-'}</div>
                      <div style={LINE2}>{q.dealer_name || '직판'}</div>
                    </td>

                    {/* ③ 품목 / **보조 링크** — 포캐스트·할 일·메모가 여기로 내려왔다(2026-11-28).
                        전에는 상태 칸에 쌓여 줄을 밀어 올렸다. 아무것도 없으면 **빈 줄**이다 —
                        줄마다 자리가 같아야 눈이 멈추지 않는다. */}
                    <td style={{ ...CELL, maxWidth: 200, textAlign: 'left' }}>
                      <div style={{ ...LINE1, color: GRAY }} title={itemNames}>{itemNames}</div>
                      <div style={{ ...LINE2, display: 'flex', alignItems: 'center', gap: 6 }}>
                        {/* 포캐스트 연결/해제 — 쓴 뒤에 생각나는 일이라 **목록에서도** 건다(2026-11-26).
                            같은 회사의 진행 중 포캐스트만 후보다(components/quote/ForecastLink.tsx). */}
                        <ForecastLink
                          quoteId={q.quote_id}
                          customerId={q.customer_id}
                          opportunityId={q.opportunity_id ?? null}
                          title={`${q.quote_number} · ${q.company_name}`}
                          onChanged={loadData}
                        />
                        {/* 「＋ 할 일」 (2026-11-26, F1) — 이 앱에는 견적 **상세 화면**이 따로
                            없다. 한 건을 들여다보는 자리가 이 줄이라 여기에 둔다. */}
                        <TaskAddButton
                          preset={{ type: 'quote', id: q.quote_id, label: `${q.quote_number} · ${q.company_name}` }}
                          kind="quote_expiry"
                          label="＋ 할 일"
                        />
                        {/* 메모 둘 — **발주서가 올라간 건이면 상태와 무관하게** 낸다.
                            요청 메모는 작성자 본인이 여기서 바로 고친다. */}
                        {q.purchase_order_at && (
                          <>
                            <MemoPopover
                              title={`${q.quote_number} · ${q.company_name}`}
                              value={q.order_request_memo}
                              badge="요청"
                              label="요청 메모"
                              canEdit
                              onSave={text => saveQuoteMemo(q.quote_id, { requestMemo: text })}
                            />
                            {/* 영업관리가 쓴 메모는 여기서는 읽기만 한다(서로의 칸을 덮어쓰지 않는다). */}
                            <MemoPopover
                              title={`${q.quote_number} · ${q.company_name}`}
                              value={q.order_memo}
                              badge="영업관리"
                              label="영업관리 메모"
                            />
                          </>
                        )}
                      </div>
                    </td>

                    {/* ④ 매출액 / 순이익(%) */}
                    <td style={{ ...CELL, textAlign: 'right' }}>
                      <div className="num" style={{ ...LINE1, fontWeight: 700, color: TEXT }}>₩{numKR(q.total_supply)}</div>
                      {hasProfit ? (
                        <div style={LINE2}>
                          순이익 <span className="num" style={{ fontWeight: 700, color: profitColor }}>₩{numKR(q.total_profit!)}</span>
                          <span style={{ color: BORDER, margin: '0 3px' }}>·</span>
                          <span className="num" style={{ fontWeight: 700, color: profitRateColor }}>{q.profit_rate?.toFixed(0)}%</span>
                        </div>
                      ) : (
                        <div style={{ ...LINE2, color: BORDER }}>—</div>
                      )}
                    </td>

                    {/* ⑤ 상태 뱃지 / 상태 보조 한 줄 */}
                    <td style={{ ...CELL, textAlign: 'center' }}>
                      <div style={{ ...LINE1, display: 'flex', justifyContent: 'center' }}>
                        <span style={{ padding: '1px 7px', borderRadius: R.icon, fontSize: 10, fontWeight: 700, background: getCategoryColor(SALES_STATUS_COLORS, q.status).bg, color: getCategoryColor(SALES_STATUS_COLORS, q.status).text, whiteSpace: 'nowrap' }}>
                          {q.status === '세금계산서 요청' ? '세금계산서 발행 요청' : salesStatusLabel(q.status)}
                        </span>
                      </div>
                      <div style={{ ...LINE2, textAlign: 'center' }}>
                        {/* 「실주 사유 입력」 — 실패인데 사유가 비었거나 자동 실주가 넣은
                            「유효기간 만료」뿐인 건이다(2026-11-26, L3). **안내만 한다** —
                            사유가 비었다고 다른 일을 막지 않는다. 2026-11-28 부터 알약 단추가
                            아니라 **빨간 글자 링크**다: 줄 안에서 눌리는 것이 셋(번호·포캐스트·
                            이것)인데, 단추 모양이 둘이면 어느 쪽이 주된 일인지 흐려진다. */}
                        {statusSub?.kind === 'reason' && (
                          <button type="button" onClick={() => setReasonQuote(q)}
                            title="실주 사유를 골라 채웁니다 — 상태는 바뀌지 않습니다"
                            style={{ padding: 0, border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 11, fontWeight: 700, color: '#ef4444', whiteSpace: 'nowrap' }}>
                            {PENDING_LABEL}
                          </button>
                        )}
                        {/* 반려 사유는 **결재 문서**에 있다 — 목록에 사유 문자열을 내려받지 않는다. */}
                        {statusSub?.kind === 'rejected' && (
                          <a href={approvalDocPath(docIdFor(q.quote_id, gates)!)} target="_blank" rel="noopener noreferrer"
                            title="반려 사유를 결재 문서에서 확인합니다"
                            style={{ fontWeight: 700, color: BLUE, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                            반려 사유 보기
                          </a>
                        )}
                        {/* 유효기간이 지났는데 아직 견적중인 건 — 자동 실주 전이거나 판단이 남은 건이다. */}
                        {statusSub?.kind === 'overdue' && (
                          <span style={{ fontWeight: 700, color: getCategoryColor(SALES_STATUS_COLORS, FAIL_STATUS).text, whiteSpace: 'nowrap' }}>
                            만료 {expiryBase(q)}
                          </span>
                        )}
                        {statusSub?.kind === 'ship' && (
                          <span style={{ whiteSpace: 'nowrap' }}>
                            출하예정 <span className="num" style={{ color: '#0369a1', fontWeight: 700 }}>{statusSub.text}</span>
                          </span>
                        )}
                        {statusSub?.kind === 'revenue' && (
                          <span style={{ whiteSpace: 'nowrap' }}>
                            매출 <span className="num" style={{ color: BLUE, fontWeight: 700 }}>{statusSub.text}</span>
                          </span>
                        )}
                      </div>
                    </td>

                    {/* ⑥ 주 버튼 + ⋮ — 한 줄이다. ⋮ 는 기존 그대로. */}
                    <td style={{ ...CELL, textAlign: 'right' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, height: '100%' }}>
                        {/* 국내수리(repair_domestic)는 발주 없이 수리중→세금계산서 요청으로 바로 간다 → 발주서 등록 숨김 */}
                        {/* 결재 올리기 — 확정 때 상신이 실패한 건을 다시 올린다. */}
                        {canSubmitFor(q) && (
                          <button onClick={() => { setApprovalError(null); setApprovalQuote(q) }}
                            title="결재선을 지정해 이 견적을 결재로 올립니다"
                            style={{ padding: '3px 7px', background: '#eff6ff', border: `1px solid ${BLUE_BORDER}`, borderRadius: R.icon, cursor: 'pointer', fontSize: 10, fontWeight: 700, color: '#0369a1', whiteSpace: 'nowrap' }}>
                            결재 올리기
                          </button>
                        )}
                        {/* 수주 전환·계산서 요청은 승인 게이트가 허용할 때만 낸다(서버도 409 로 막는다). */}
                        {q.status === '견적중' && q.quote_type !== 'repair_domestic' && allowsFor(q) && (
                          <button onClick={() => { setPoQuote(q); setPoFile(null); setPoOrderDate(todayKST()) }}
                            style={{ padding: '3px 7px', background: '#f5f3ff', border: '1px solid #c4b5fd', borderRadius: R.icon, cursor: 'pointer', fontSize: 10, fontWeight: 700, color: '#7c3aed', whiteSpace: 'nowrap' }}>
                            발주서 등록
                          </button>
                        )}
                        {(q.status === '주문완료' || (q.quote_type === 'repair_domestic' && q.status === '수리중' && allowsFor(q))) && (
                          <button onClick={() => { setTaxQuote(q); setTaxDate(q.tax_invoice_date || '') }}
                            style={{ padding: '3px 7px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: R.icon, cursor: 'pointer', fontSize: 10, fontWeight: 700, color: '#b45309', whiteSpace: 'nowrap' }}>
                            계산서 요청
                          </button>
                        )}
                        {/* 20 견적서 행 — 문서·공구·영수증 아이콘 셋(components/quote/QuoteRowIcons.tsx). */}
                        {isRepairForm(q) && (
                          <QuoteRowIcons
                            quoteId={q.quote_id}
                            hasInfo={!!repairStates.get(q.quote_id)?.hasInfo}
                            state={repairStates.get(q.quote_id)?.state ?? 'none'}
                            hasTransaction={!!repairStates.get(q.quote_id)?.hasTransaction}
                            onOpenQuotePdf={() => { void openQuotePdf({ quoteId: q.quote_id, pdfUrl: q.pdf_url, engineerId, quoteNumber: q.quote_number, companyName: q.company_name }) }}
                            onOpenInfo={fromDoc => setRepairDrawer({ quoteId: q.quote_id, quoteNumber: q.quote_number, fromDoc })}
                            onTransactionMade={() => setRepairStates(prev => {
                              const cur = prev.get(q.quote_id)
                              return new Map(prev).set(q.quote_id, {
                                isRepair: cur?.isRepair ?? false, state: cur?.state ?? 'none',
                                hasInfo: cur?.hasInfo ?? false, hasTransaction: true,
                              })
                            })}
                            toast={toast}
                          />
                        )}
                        {/* 왜 버튼이 없는지 — 결재 중·미승인·확인 중을 짧게 알린다. */}
                        {(q.status === '견적중' || q.status === SUBMITTED_STATUS
                          || (q.quote_type === 'repair_domestic' && q.status === '수리중')) && !allowsFor(q) && (
                          <span title={gateTitleFor(q)} style={{ fontSize: 10, fontWeight: 700, color: MUTED, whiteSpace: 'nowrap' }}>
                            {gates == null ? '확인 중' : q.status === SUBMITTED_STATUS ? '결재 중' : '결재 전'}
                          </span>
                        )}
                        <div ref={menuQuoteId === q.quote_id ? menuAnchorRef : null} style={{ display: 'flex' }}>
                          <button
                            onClick={() => setMenuQuoteId(prev => prev === q.quote_id ? null : q.quote_id)}
                            title="행 동작"
                            style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', background: menuQuoteId === q.quote_id ? NEUTRAL_BG : 'none', border: `1px solid ${BORDER}`, borderRadius: R.icon, cursor: 'pointer', fontSize: 13, color: MUTED, lineHeight: 1, flexShrink: 0 }}
                          >⋮</button>
                          {/* 목록이 표 안이라 메뉴가 잘린다 — 메모 팝오버와 같은 포털(Popover)로 띄운다. */}
                          <Popover
                            anchorRef={menuAnchorRef}
                            open={menuQuoteId === q.quote_id}
                            onClose={() => setMenuQuoteId(null)}
                            align="end"
                            gap={4}
                            width={150}
                            style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: R.control, padding: 4, boxShadow: '0 4px 16px rgba(0,0,0,0.12)' }}
                          >
                            {/* 다시쓰기 — 원본은 그대로 두고 같은 내용으로 새 견적을 쓴다. 본인 견적만. */}
                            <button
                              onClick={() => { setMenuQuoteId(null); router.push(`/quote?duplicate=${q.quote_id}`) }}
                              disabled={!canRequestDelete(q)}
                              title={canRequestDelete(q) ? '같은 내용으로 새 견적을 씁니다(원본은 그대로)' : '본인이 작성한 견적만 다시 쓸 수 있습니다'}
                              style={{ width: '100%', textAlign: 'left', padding: '8px 10px', background: 'none', border: 'none', borderRadius: R.icon, cursor: canRequestDelete(q) ? 'pointer' : 'not-allowed', fontSize: 12, fontWeight: 700, color: canRequestDelete(q) ? TEXT : MUTED, fontFamily: 'inherit' }}
                            >다시쓰기</button>
                            {/* 결재가 도는 중이면 상태 변경·삭제 요청·본인 삭제를 아예 내지 않는다
                                — 그 창의 모든 동작이 updateQuoteStatus 를 지나고, 그 함수는
                                '결재중' 에서 0행이 된다(lib/quoteMutations.ts). */}
                            {/* 반려 견적은 상태 변경도 삭제 요청도 막혀 있다 — 「다시쓰기」만 남는다. */}
                            {q.status === REJECTED_STATUS ? (
                              <div style={{ padding: '8px 10px', fontSize: 11, color: MUTED, lineHeight: 1.6 }}>
                                {REJECTED_DELETE_MESSAGE}
                              </div>
                            ) : isPendingRow(q) ? (
                              <div style={{ padding: '8px 10px', fontSize: 11, color: MUTED, lineHeight: 1.6 }}>
                                {gateNotice('pending')}
                              </div>
                            ) : (
                              <button
                                onClick={() => { setMenuQuoteId(null); setEditQuote(q); setEditStatus(canRequestDelete(q) ? '취소요청' : FAIL_STATUS); setEditFailReason(q.fail_reason || '') }}
                                style={{ width: '100%', textAlign: 'left', padding: '8px 10px', background: 'none', border: 'none', borderRadius: R.icon, cursor: 'pointer', fontSize: 12, fontWeight: 700, color: TEXT, fontFamily: 'inherit' }}
                              >상태 변경·삭제 요청</button>
                            )}
                          </Popover>
                        </div>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {/* 다 안 차는 페이지는 빈 줄로 채워 목록 높이를 고정한다 */}
              {Array.from({ length: Math.max(0, pageSize - paged.length) }).map((_, i) => (
                <tr key={`pad-${i}`} style={{ height: ROW_H, borderBottom: `1px solid ${BORDER}` }}>
                  <td colSpan={TABLE_COLS} />
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* 페이지네이션 */}
      {!loading && filtered.length > pageSize && (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: `1px solid ${BORDER}` }}>
          <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={pageSafe <= 1}
            style={{ padding: '5px 12px', borderRadius: R.icon, border: `1px solid ${BORDER}`, background: '#fff', cursor: pageSafe <= 1 ? 'default' : 'pointer', color: pageSafe <= 1 ? MUTED : TEXT, fontSize: 12, fontWeight: 700 }}>이전</button>
          <span style={{ fontSize: 12, color: GRAY, fontWeight: 700 }}>{pageSafe} / {totalPages}</span>
          <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={pageSafe >= totalPages}
            style={{ padding: '5px 12px', borderRadius: R.icon, border: `1px solid ${BORDER}`, background: '#fff', cursor: pageSafe >= totalPages ? 'default' : 'pointer', color: pageSafe >= totalPages ? MUTED : TEXT, fontSize: 12, fontWeight: 700 }}>다음</button>
        </div>
      )}

      {/* ── 발주서 등록 서브모달 ── */}
      {poQuote && (
        <ModalOverlay onClose={() => { setPoQuote(null); setPoFile(null) }} confirmClose closeOn={poUploading ? 'none' : 'both'} style={{ background: 'rgba(0,0,0,0.6)', zIndex: SUBMODAL_Z, padding: 0 }}>
          {/* 구조는 공용 카드가 든다 — 머리줄 고정 / 본문 스크롤 / 바닥줄 고정.
              겉모양(제목 15/800 · 번호 줄 12 · 여백 24 · 버튼)은 옛 값 그대로다.
              ✕ 는 두지 않는다 — 길은 [취소]·Esc·바깥 클릭 셋이고 올리는 중에는 셋 다 막힌다
              (오버레이의 closeOn='none'). */}
          <ModalCard
            width={360}
            closeX={false}
            {...SUB_PADS}
            title={<>
              <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, marginBottom: 6 }}>발주서 등록</div>
              <div style={{ fontSize: 12, color: GRAY, marginBottom: 16 }}>{poQuote.quote_number}</div>
            </>}
            footer={<>
              <button onClick={() => { setPoQuote(null); setPoFile(null) }} disabled={poUploading}
                style={{ flex: 1, padding: 9, background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700 }}>취소</button>
              <button onClick={handlePoUpload} disabled={poUploading || !poFile || !!poBlocked}
                style={{ flex: 1, padding: 9, background: '#7c3aed', color: '#fff', border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700, opacity: (poUploading || !poFile || !!poBlocked) ? 0.6 : 1 }}>
                {poUploading ? '업로드 중...' : '등록'}
              </button>
            </>}
          >
            {/* 납품 예정 장비 — **품목에 본체 묶음 줄이 있을 때만**(2026-11-26 지시 ②).
                전부 채워야 등록된다. 판정은 품목을 읽은 뒤에 나므로 state 로 들고 있다. */}
            {poNeedsDevices && (
              <DeliveryDevices
                drafts={poDevices}
                onChange={setPoDevices}
                sites={poSites}
                blocked={poBlocked}
                disabled={poUploading}
              />
            )}
            {/* 발주일 — **종이의 날짜**다(2026-12-02). 기본은 오늘이고 과거는 고를 수 있다.
                발주서는 며칠 지나 올라오는 일이 흔해서(주말·출장·메일 확인), 올린 순간을
                쓰면 11월 말 발주가 12월 실적으로 잡혔다. 미래는 막는다 — 아직 나지 않은
                수주를 실적에 넣을 수 없다(서버도 같은 함수로 한 번 더 본다). */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: GRAY, marginBottom: 6, fontWeight: 600 }}>발주일</div>
              <input
                type="date" className="date-fit" value={poOrderDate} max={todayKST()}
                onChange={e => setPoOrderDate(e.target.value)} disabled={poUploading}
                style={{ width: '100%', padding: '8px 10px', border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 13, outline: 'none', background: '#fff', boxSizing: 'border-box', colorScheme: 'light' }}
              />
              {isFutureOrderDate(poOrderDate, todayKST()) && (
                <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 600, marginTop: 5 }}>{ORDER_DATE_FUTURE}</div>
              )}
            </div>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: GRAY, marginBottom: 6, fontWeight: 600 }}>배송 방법</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['직납', '택배발송'] as const).map(m => (
                  <button key={m} onClick={() => setPoDelivery(m)}
                    style={{ flex: 1, padding: '8px 0', borderRadius: R.control, border: `1.5px solid ${poDelivery === m ? '#7c3aed' : BORDER}`, cursor: 'pointer', fontWeight: 700, fontSize: 13, background: poDelivery === m ? '#f5f3ff' : '#f9fafb', color: poDelivery === m ? '#7c3aed' : GRAY, transition: 'all 0.12s' }}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
            {poDelivery === '택배발송' && (
              <>
                {poContacts.length > 0 && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: GRAY, marginBottom: 6, fontWeight: 600 }}>받는 담당자</div>
                    <select value={poContactId} onChange={e => setPoContactId(e.target.value ? Number(e.target.value) : '')}
                      style={{ width: '100%', padding: '7px 10px', border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 12, outline: 'none', background: '#fff', boxSizing: 'border-box' }}>
                      <option value=''>-- 담당자 선택 (선택사항) --</option>
                      {poContacts.map(c => {
                        const label = [c.name, c.position || c.department].filter(Boolean).join(' · ')
                        return <option key={c.contact_id} value={c.contact_id}>{label}{c.phone ? ` (${c.phone})` : ''}</option>
                      })}
                    </select>
                  </div>
                )}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, color: GRAY, marginBottom: 6, fontWeight: 600 }}>배송 주소</div>
                  <select value={poAddressMode} onChange={e => { setPoAddressMode(e.target.value as 'company' | 'direct'); setPoAddress('') }}
                    style={{ width: '100%', padding: '7px 10px', border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 12, outline: 'none', background: '#fff', boxSizing: 'border-box', marginBottom: 6 }}>
                    {poCompanyAddress && <option value="company">🏢 회사 주소: {poCompanyAddress}</option>}
                    <option value="direct">✏️ 직접 입력</option>
                  </select>
                  {poAddressMode === 'direct' && (
                    <textarea value={poAddress} onChange={e => setPoAddress(e.target.value)} placeholder="배송받을 주소를 입력하세요" rows={2}
                      style={{ width: '100%', padding: '7px 10px', border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 12, outline: 'none', resize: 'vertical', lineHeight: 1.5, boxSizing: 'border-box', fontFamily: 'inherit' }} />
                  )}
                  {poAddressMode === 'company' && poCompanyAddress && (
                    <div style={{ padding: '6px 10px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: R.control, fontSize: 12, color: '#15803d', lineHeight: 1.5 }}>
                      {poCompanyAddress}
                    </div>
                  )}
                </div>
              </>
            )}
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: GRAY, marginBottom: 6, fontWeight: 600 }}>발주서 PDF</div>
              <div
                onDragOver={e => { e.preventDefault(); setPoIsDragging(true) }}
                onDragLeave={() => setPoIsDragging(false)}
                onDrop={e => { e.preventDefault(); setPoIsDragging(false); const f = e.dataTransfer.files[0]; if (f && f.type === 'application/pdf') setPoFile(f) }}
                onClick={() => poFileRef.current?.click()}
                style={{ border: `2px dashed ${poIsDragging ? '#7c3aed' : poFile ? '#7c3aed' : BORDER}`, borderRadius: R.tile, padding: '18px 12px', textAlign: 'center', cursor: 'pointer', background: poIsDragging ? '#f5f3ff' : poFile ? '#faf5ff' : PAGE_BG, transition: 'all 0.15s' }}>
                {poFile ? (
                  <>
                    <div style={{ marginBottom: 4, display: 'flex', justifyContent: 'center', color: '#7c3aed' }}><Icon name="file" size="lg" /></div>
                    <div style={{ fontSize: 12, color: '#7c3aed', fontWeight: 700 }}>{poFile.name}</div>
                    <div style={{ fontSize: 10, color: MUTED, marginTop: 3 }}>클릭하여 다시 선택</div>
                  </>
                ) : (
                  <>
                    <div style={{ marginBottom: 6, display: 'flex', justifyContent: 'center', color: GRAY }}><Icon name="folder" size="lg" /></div>
                    <div style={{ fontSize: 12, color: GRAY, fontWeight: 600 }}>PDF를 여기에 드래그하거나</div>
                    <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>클릭하여 파일 선택</div>
                  </>
                )}
                <input ref={poFileRef} type="file" accept="application/pdf" onChange={e => setPoFile(e.target.files?.[0] || null)} style={{ display: 'none' }} />
              </div>
            </div>
            {/* 요청 메모 칸은 여기서 걷었다 — 이 모달은 **파일만** 맡는다.
                메모는 목록의 메모 아이콘에서 쓰고 고친다(올린 뒤에도 다시 볼 수 있게). */}
            <div style={{ marginBottom: 16, fontSize: 11, color: MUTED, lineHeight: 1.6 }}>
              요청 메모는 등록 뒤 목록의 메모 아이콘에서 적고 고칩니다.
            </div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 세금계산서 요청 서브모달 ── */}
      {taxQuote && (
        <ModalOverlay onClose={() => { setTaxQuote(null); setTaxDate('') }} confirmClose closeOn={taxSending ? 'none' : 'both'} style={{ background: 'rgba(0,0,0,0.6)', zIndex: SUBMODAL_Z, padding: 0 }}>
          {/* 같은 공용 카드. 겉모양은 옛 값 그대로다(폭 340 · 여백 24). */}
          <ModalCard
            width={340}
            closeX={false}
            {...SUB_PADS}
            title={<>
              <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, marginBottom: 6 }}>세금계산서 발행 요청</div>
              <div style={{ fontSize: 12, color: GRAY, marginBottom: 16 }}>{taxQuote.quote_number}</div>
            </>}
            footer={<>
              <button onClick={() => { setTaxQuote(null); setTaxDate('') }} disabled={taxSending}
                style={{ flex: 1, padding: 9, background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700 }}>취소</button>
              <button onClick={handleTaxRequest} disabled={taxSending || !taxDate}
                style={{ flex: 1, padding: 9, background: '#b45309', color: '#fff', border: 'none', borderRadius: R.control, cursor: taxDate ? 'pointer' : 'not-allowed', fontWeight: 700, opacity: (taxSending || !taxDate) ? 0.45 : 1 }}>
                {taxSending ? '요청 중...' : '발행 요청'}
              </button>
            </>}
          >
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: GRAY, marginBottom: 6, fontWeight: 600 }}>요청 발행일 <span style={{ color: DANGER }}>*</span></div>
              <input type="date" className="date-fit" value={taxDate} onChange={e => { setTaxDate(e.target.value); clearError('taxDate') }}
                style={{ width: '100%', padding: '7px 10px', border: errors.taxDate ? errBorder : `1px solid ${taxDate ? BORDER : '#fca5a5'}`, borderRadius: R.control, fontSize: 13, outline: 'none', colorScheme: 'light', boxSizing: 'border-box' }} />
              <FieldError message={errors.taxDate} />
            </div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 취소 / 실패 처리 서브모달 ── */}
      {editQuote && (
        <ModalOverlay onClose={() => setEditQuote(null)} confirmClose style={{ background: 'rgba(0,0,0,0.6)', zIndex: SUBMODAL_Z, padding: 0 }}>
          {/* 같은 공용 카드. 바닥줄 위 간격만 14 다(옛 버튼 줄의 marginTop). */}
          <ModalCard
            width={360}
            closeX={false}
            {...keepPads({ x: 24, top: 24, bottom: 24 }, 0, 14)}
            title={<>
              <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, marginBottom: 4 }}>삭제 / 실패 처리</div>
              <div style={{ fontSize: 12, color: GRAY, marginBottom: 16 }}>{editQuote.quote_number} · {editQuote.company_name || ''}</div>
            </>}
            footer={<>
              <button onClick={() => setEditQuote(null)} style={{ flex: 1, padding: '9px', background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700 }}>닫기</button>
              <button onClick={handleSave} disabled={saving || reasonMissing || deleteWaiting || requestBlocked}
                style={{ flex: 1, padding: '9px', background: getCategoryColor(SALES_STATUS_COLORS, editStatus).text, color: '#fff', border: 'none', borderRadius: R.control, cursor: (saving || reasonMissing || deleteWaiting || requestBlocked) ? 'not-allowed' : 'pointer', fontWeight: 700, opacity: (saving || reasonMissing || deleteWaiting || requestBlocked) ? 0.7 : 1 }}>
                {saving ? '처리 중...'
                  : requestBlocked ? '삭제 불가'
                  : deleteWaiting ? '확인 중...'
                  : selfDelete ? (confirmDelete ? '한 번 더 누르면 삭제' : '삭제')
                  : editStatus === '취소요청' ? '결재선 지정'
                  : editStatus === '견적중' ? '견적중으로 되돌리기'
                  : `${editStatus} 확정`}
              </button>
            </>}
          >
            {/* 되돌리기(견적중)는 사람이 손으로 실패시킨 건에만 연다.
                자동 실주 건은 견적일이 이미 한 달을 넘겨, 되살리면 고객에게 나간 PDF 의
                유효기간과 어긋나므로 선택지 자체를 만들지 않는다. */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              {/* 선택지는 lib/quoteStatus.ts 의 editStatusesFor 하나가 정한다(실적 현황과 같은 함수).
                  반려 견적은 삭제 요청만 남는다 — 기록을 남겨야 한다. */}
              {editStatusesFor(editQuote.status, isAutoFailed(editQuote.status, editQuote.fail_reason))
                // 남이 나 대신 쓴 견적은 삭제를 요청할 수 없다(실패 처리는 실적 담당자의 몫이라 남긴다).
                .filter(s => s !== '취소요청' || canRequestDelete(editQuote))
                .map(s => (
                <button key={s} onClick={() => setEditStatus(s)}
                  style={{ flex: 1, padding: '9px 0', borderRadius: R.control, border: `1.5px solid ${editStatus === s ? getCategoryColor(SALES_STATUS_COLORS, s).text : BORDER}`, cursor: 'pointer', fontWeight: 700, fontSize: 13, background: editStatus === s ? getCategoryColor(SALES_STATUS_COLORS, s).bg : '#f9fafb', color: editStatus === s ? getCategoryColor(SALES_STATUS_COLORS, s).text : GRAY, transition: 'all 0.12s' }}>
                  {s === '취소요청' ? '삭제' : salesStatusLabel(s)}
                </button>
              ))}
            </div>
            {/* 삭제 선택지가 왜 없는지 알려준다 */}
            {!canRequestDelete(editQuote) && (
              <div style={{ padding: '10px 12px', background: BAND_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 12, color: GRAY, lineHeight: 1.6, marginBottom: 12 }}>
                대신 작성된 견적입니다. 삭제 요청은 작성한 사람이 할 수 있습니다.
              </div>
            )}
            {/* 되돌릴 수 없는 건이면 왜 선택지가 없는지 알려준다 */}
            {isAutoFailed(editQuote.status, editQuote.fail_reason) && (
              <div style={{ padding: '10px 12px', background: BAND_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 12, color: GRAY, lineHeight: 1.6, marginBottom: 12 }}>
                {AUTO_FAIL_NOTICE}
              </div>
            )}
            {/* 관리자 되돌리기(2026-11-25) — 미수주 사유가 무엇이든(자동 실주 포함) 견적중으로
                되살린다. 유효기간은 **되돌린 날부터** 다시 1개월이다(lib/quoteRevive.ts).
                일반 사용자에게는 이 단추가 없고, 라우트도 같은 문턱을 다시 센다. */}
            {canReviveQuote(me, editQuote) && (
              <button onClick={() => { setReviveQuote(editQuote); setEditQuote(null) }}
                style={{
                  width: '100%', marginBottom: 12, padding: '9px', background: '#fff', color: BLUE,
                  border: `1px solid ${BLUE}`, borderRadius: R.control, cursor: 'pointer',
                  fontWeight: 700, fontSize: 13, fontFamily: 'inherit',
                }}>
                {REVIVE_LABEL}
              </button>
            )}

            <div style={{ marginBottom: 6 }}>
              {editStatus === '견적중' ? (
                <div style={{ padding: '10px 12px', background: BAND_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 12, color: GRAY, lineHeight: 1.6 }}>
                  {REVERT_NOTICE}
                </div>
              ) : (
                <>
                  <div style={{ fontSize: 11, color: GRAY, marginBottom: 5, fontWeight: 600 }}>
                    {editStatus === '취소요청' ? '삭제 사유' : '미수주 사유'}
                  </div>
                  {/* 실패는 **고르는 사유**다(2026-11-26, L3). 전에는 자유 입력이라 같은 뜻이
                      「가격」·「가격 차이」·「단가」로 흩어져 「왜 졌나」를 묶어 셀 수 없었다.
                      창은 포캐스트 실주와 **같은 창**이다. 삭제 사유는 그대로 자유 입력이다
                      (그것은 분류할 일이 아니라 결재에 적어 보내는 글이다). */}
                  {editStatus === FAIL_STATUS ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{
                          flex: 1, minWidth: 0, padding: '8px 10px',
                          border: lostBlocked ? errBorder : `1px solid ${BORDER}`,
                          borderRadius: R.control, fontSize: 13, color: editFailReason ? TEXT : MUTED,
                          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        }}>
                          {/* 「비워 두어도 처리됩니다」는 **기준일 전 건에만** 참이다 —
                              2026-12-04 에 라우트 문턱을 켜면서 글자도 갈라 둔다. */}
                          {editFailReason || pickReasonHint(lostBlocked)}
                        </div>
                        <button type="button" onClick={() => setFailPickOpen(true)}
                          style={{ padding: '8px 12px', border: `1px solid ${BLUE}`, borderRadius: R.control, background: '#fff', color: BLUE, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                          사유 고르기
                        </button>
                      </div>
                      {lostBlocked && (
                        <div style={{ fontSize: 11, color: GRAY, marginTop: 5, lineHeight: 1.5 }}>{ENFORCE_NOTE}</div>
                      )}
                    </>
                  ) : (
                    <>
                      <textarea value={editFailReason} onChange={e => setEditFailReason(e.target.value)} rows={3}
                        placeholder="삭제 요청 사유를 입력하세요"
                        style={{ width: '100%', padding: '8px 10px', border: reasonMissing ? errBorder : `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 13, outline: 'none', resize: 'vertical', lineHeight: 1.5, boxSizing: 'border-box' }} />
                      <FieldError message={reasonMissing ? '삭제 사유를 입력해주세요' : undefined} />
                    </>
                  )}
                </>
              )}
            </div>
            {/* 삭제는 견적 상태에 따라 갈린다. 어느 길로 가는지 버튼 위에 한 줄로 알린다 —
                누르고 나서 알게 되면 늦다. */}
            {reasonRequired && (
              <div style={{ fontSize: 12, lineHeight: 1.6, borderRadius: R.control, padding: '8px 10px', marginTop: 10,
                border: `1px solid ${BORDER}`,
                background: selfDelete ? getCategoryColor(SALES_STATUS_COLORS, '취소요청').bg : BAND_BG,
                color: selfDelete ? getCategoryColor(SALES_STATUS_COLORS, '취소요청').text : GRAY }}>
                {requestBlocked
                  ? requestVerdict!.message
                  : deleteWaiting
                  ? '결재 상태를 확인하는 중입니다'
                  : selfDelete
                    ? (selfDeleteWithDocs
                      ? '견적과 회수·폐기된 결재 문서가 함께 삭제됩니다. 되돌릴 수 없습니다.'
                      : '결재 없이 바로 삭제됩니다. 되돌릴 수 없습니다.')
                    : `${deleteVerdict && !deleteVerdict.ok ? deleteVerdict.message + ' ' : ''}결재선을 지정하면 삭제 요청이 결재로 올라갑니다.`}
              </div>
            )}
          </ModalCard>
        </ModalOverlay>
      )}

      {/* 삭제 요청 결재선. 확정하면 상태 변경과 상신이 이어진다. */}
      <LinePickerModal
        open={lineOpen}
        onClose={() => setLineOpen(false)}
        onConfirm={submitDelete}
        myId={engineerId}
        docType="quote_delete"
      />

      {/* 되돌리기 — 미수주 건을 견적중으로. 사유가 필수다(2026-11-25). */}
      {reviveQuote && (
        <QuoteReviveModal
          quote={{
            quote_number: reviveQuote.quote_number,
            company: reviveQuote.company_name ?? null,
            fail_reason: reviveQuote.fail_reason,
          }}
          busy={reviving}
          onClose={() => setReviveQuote(null)}
          onRevive={async (reason) => {
            setReviving(true)
            try {
              const res = await fetch('/api/quote-revive', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ quote_id: reviveQuote.quote_id, reason }),
              })
              const json = await res.json().catch(() => null) as { ok?: boolean; error?: string } | null
              if (!json?.ok) { toast.error(json?.error ?? '되돌리지 못했습니다'); return }
              toast.success(REVIVE_DONE)
              setReviveQuote(null)
              await loadData()
            } finally {
              setReviving(false)
            }
          }}
        />
      )}


      {/* 수리 정보 — 목록 행의 「수리정보」 단추가 연다. 안은 작성 화면과 같은 패널이다. */}
      {repairDrawer && (
        <RepairInfoModal
          quoteId={repairDrawer.quoteId}
          quoteNumber={repairDrawer.quoteNumber}
          onClose={() => setRepairDrawer(null)}
          onSaved={onRepairSaved}
          afterSave={repairDrawer.fromDoc ? () => {
            const m = repairDrawer
            setRepairDrawer(null)
            void openRepairDoc({
              quoteId: m.quoteId, toast,
              onEdit: () => setRepairDrawer({ ...m, fromDoc: true }),
            })
          } : undefined}
          toast={toast}
        />
      )}

      {/* 견적서 결재 올리기 — 삭제 요청과 다른 유형이라 모달을 따로 둔다(결재선 규칙·개인 결재선이 갈린다). */}
      <LinePickerModal
        open={approvalQuote !== null}
        onClose={() => { setApprovalQuote(null); setApprovalError(null) }}
        onConfirm={submitApproval}
        myId={engineerId}
        docType={QUOTE_TYPE}
        serverError={approvalError}
        busy={approvalChecking}
      />

      {/* 실주 사유 — **두 길이 같은 창을 쓴다**(2026-11-26, L3).
          ① 실패로 바꾸는 창에서 「사유 고르기」 — 고른 값을 들고 있다가 상태 변경과 함께 저장한다.
          ② 목록의 「실주 사유 입력 필요」 — 그 줄의 사유만 바로 채운다(상태는 그대로다). */}
      {failPickOpen && editQuote && (
        <LostModal
          title={`${editQuote.quote_number} · ${editQuote.company_name}`}
          what="실패"
          onClose={() => setFailPickOpen(false)}
          onSave={patch => {
            // 창이 만든 값을 **그대로** 들고 간다 — 골라 낸 칸만 보내면 글자가 사라진다.
            setFailPicked({
              lost_reason: patch.lost_reason, lost_reason_id: patch.lost_reason_id,
              lost_note: patch.lost_note, competitor: patch.competitor, lost_at: patch.lost_at,
            })
            // fail_reason(글자)에는 사유 + 설명을 한 줄로 담는다 — 칸이 아직 없어도 뜻이 남는다.
            setEditFailReason([patch.lost_reason, patch.competitor, patch.lost_note].filter(Boolean).join(' · '))
            setFailPickOpen(false)
          }}
        />
      )}

      {reasonQuote && (
        <LostModal
          title={`${reasonQuote.quote_number} · ${reasonQuote.company_name}`}
          what="실패"
          busy={reasonBusy}
          onClose={() => setReasonQuote(null)}
          onSave={async patch => {
            setReasonBusy(true)
            try {
              await updateQuoteStatus({
                quoteId: reasonQuote.quote_id,
                status: reasonQuote.status,
                reason: [patch.lost_reason, patch.competitor, patch.lost_note].filter(Boolean).join(' · '),
                lost: { lost_reason_id: patch.lost_reason_id, competitor: patch.competitor, lost_at: patch.lost_at },
              })
              toast.success('실주 사유를 채웠습니다')
              setReasonQuote(null)
              await loadData()
            } catch (e) {
              toast.error(`사유를 채우지 못했습니다: ${errMessage(e, '오류')}`)
            } finally {
              setReasonBusy(false)
            }
          }}
        />
      )}
    </div>
  )
}
