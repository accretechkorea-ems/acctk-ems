'use client'

import { useRef, useEffect, useState } from 'react'
import { openPdf, pdfNameOf } from '@/lib/pdfViewer'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { loadMe } from '@/lib/appData/me'
import { loadEngineers } from '@/lib/appData/engineers'
import { SALES_STATUS_COLORS, DELIVERY_METHOD_COLORS, getCategoryColor, salesStatusLabel } from '@/lib/categoryColors'
import { canViewMenu, type TeamPerm } from '@/lib/permissions'
import QuoteExcelButton from '@/components/quote/QuoteExcelButton'
import ExcelIconButton from '@/components/common/ExcelIconButton'
import { exportListXlsx } from '@/lib/listExcel'
import { PURCHASE_LIST_COLUMNS } from '@/lib/listExcelColumns'
import { useQuoteSelection } from '@/hooks/useQuoteSelection'
import AccessGate from '@/components/common/AccessGate'
import ModalOverlay from '@/components/common/ModalOverlay'
import { todayKST } from '@/lib/date'
import { withLiveFilter } from '@/lib/quoteSoftDelete'
import { isFutureOrderDate, orderDateOf, ORDER_DATE_FUTURE } from '@/lib/quoteOrderDate'
import ModalCard, { keepPads } from '@/components/common/ModalCard'
import Popover from '@/components/common/Popover'
import MemoPopover from '@/components/common/MemoPopover'
import { saveQuoteMemo } from '@/lib/quoteMutations'
import { useToast } from '@/components/common/Toast'
import AssigneePicker from '@/components/quote/AssigneePicker'
import Pager from '@/components/common/Pager'
import { PAGE_SIZE, pageRange } from '@/lib/pager'
import { DEALER_STOCK_LABEL } from '@/lib/quoteEuName'
import { canEditOrderMemo, canEditRequestMemo } from '@/lib/memoPerm'
import { companyPickOr } from '@/lib/companySearch'
import { withNameEnFallback } from '@/lib/nameEn'
import { R } from '@/lib/radius'
import { BAND_BG, BLUE_TINT, NEUTRAL_BG, SUB } from '@/components/common/ui'

const BLUE = '#234ea2'
const PAGE_BG = '#f4f5f7'
const CARD_BG = '#ffffff'
const BORDER = '#e2e4e9'
const TEXT = '#111113'
const GRAY = SUB
const MUTED = '#6b7280'
const GREEN = '#15803d'

type PurchaseQuote = {
  quote_id: number
  quote_number: string
  quote_date: string
  total_supply: number
  status: string
  pdf_url: string | null
  purchase_order_url: string | null
  purchase_order_at: string | null
  shipping_date: string | null
  order_memo: string | null
  /** 발주서를 올린 견적 작성자가 남긴 요청 메모. order_memo 와 다른 칸이다. */
  order_request_memo: string | null
  order_completed_at: string | null
  order_completed_by: string | null
  tax_invoice_date: string | null
  tax_invoice_requested_at: string | null
  tax_invoice_completed_at: string | null
  tax_completed_by: string | null
  delivery_info: string | null
  delivery_method: string | null
  engineer_id: number
  customer_id: number | null
  engineers?: { name: string; position: string | null } | null
}

type Engineer = {
  engineer_id: number
  name: string
  email: string
  teams: string | null
  permission_level: string
  perm?: TeamPerm | null
}

/** 이 화면이 보는 상태 넷 — 조회 조건이자 현황 카드의 차례다. */
const PURCHASE_STATUSES = ['발주(주문 대기)', '주문완료', '세금계산서 요청', '매출완료'] as const
const EMPTY_COUNTS: Record<string, number> =
  Object.fromEntries(PURCHASE_STATUSES.map(s => [s, 0]))
/**
 * 이름으로 검색할 때 주소에 실어 보낼 고객사 id 의 상한.
 * 더 많으면(「주」 한 글자 같은 것) 주소가 너무 길어진다 — 그때는 견적번호만으로 좁힌다.
 */
const SEARCH_ID_MAX = 300
/**
 * 「이 조건 전체 선택」이 한 번에 고르는 상한 (2026-11-26, 지시 O).
 * 엑셀 한 장에 수천 건을 담는 일은 보고가 아니라 사고다 — 넘으면 조건을 좁히라고 알린다.
 */
const SELECT_ALL_MAX = 500
/**
 * 목록 엑셀이 한 번에 담는 상한 (2026-12-04, 야간 7부-2 [4]-6).
 * 위 500 보다 넉넉하다 — 고르는 일과 달리 받는 쪽은 「이번 달 전부」를 한 장으로 본다.
 * 그래도 상한은 둔다. 넘으면 **잘렸다고 말한다**(조용히 자르지 않는다).
 */
const EXPORT_MAX = 2000

/**
 * 읽는 칸 — **쪽 조회와 목록 엑셀이 같다**(2026-12-04). 두 벌로 베끼면 엑셀에만
 * 빈 열이 생기는 날이 온다.
 *
 * quotes 는 engineers 를 engineer_id(실적 귀속자)·created_by(작성자) 두 번 참조한다.
 * 관계를 지정하지 않으면 PGRST201(300 Multiple Choices)로 조회 전체가 실패한다.
 * 이 화면의 「담당자」 열과 처리 알림 수신자는 모두 실적 귀속자다.
 */
const PURCHASE_SELECT = 'quote_id, quote_number, quote_date, total_supply, status, pdf_url, purchase_order_url, purchase_order_at, shipping_date, order_memo, order_request_memo, order_completed_at, order_completed_by, tax_invoice_date, tax_invoice_requested_at, tax_invoice_completed_at, tax_completed_by, delivery_info, delivery_method, engineer_id, customer_id, engineers!quotes_engineer_id_fkey(name, position)'

const numKR = (n: number) => Math.round(n).toLocaleString('ko-KR')
const fmtShort = (s: string | null) => {
  if (!s) return '-'
  return s.slice(0, 10)
}

/**
 * 모달 셋이 함께 쓰는 여백 — 옛 카드의 padding 28 그대로다.
 * 머리 간격 0: 제목 아래 둘째 줄이 스스로 marginBottom(20·16)을 들고 있다.
 * 바닥 간격 0: 본문 마지막 줄의 marginBottom 20 이 버튼까지의 거리를 든다.
 */
const MODAL_PADS = keepPads({ x: 28, top: 28, bottom: 28 }, 0, 0)

/**
 * **E.U 가 없는 건**(대리점 재고)의 안내 — 2026-12-02.
 * 발주는 납품할 자리가 있어야 끝난다. 그 건은 수요처 칸이 비어 있으니, 무엇을 해야
 * 하는지 그 자리에서 적는다.
 */
// 글자는 lib 한 곳에서 온다.
export const STOCK_NO_EU_NOTE = 'E.U 가 없는 건입니다 — 납품 사업장을 고르세요'

export default function PurchasePage() {
  const supabase = createClient()
  const router = useRouter()
  const toast = useToast()
  /** 「이 조건 전체 선택」을 묻는 중인가 — 단추를 잠근다(지시 O). */
  const [selectingAll, setSelectingAll] = useState(false)
  /** 목록 엑셀을 받아오는 중 — 조건을 다시 묻는 동안 ⬇ 가 눌리지 않게. */
  const [exporting, setExporting] = useState(false)
  const [quotes, setQuotes] = useState<PurchaseQuote[]>([])
  const [custMap, setCustMap] = useState<Record<number, string>>({})
  const [engMap, setEngMap] = useState<Record<string, string>>({})
  const [me, setMe] = useState<Engineer | null>(null)
  const [loading, setLoading] = useState(true)
  // 조회가 실패했는지. 빈 목록과 구분해서 알려주기 위한 것이다.
  const [loadError, setLoadError] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string>('전체')
  const [search, setSearch] = useState('')
  /** 한 박자 쉬고 서버로 보내는 검색어(아래 효과가 300ms 뒤에 맞춘다). */
  const [debounced, setDebounced] = useState('')
  /**
   * 지금 쪽 — **1부터** 세고 주소의 ?page= 와 같은 수다.
   * 첫 값은 주소에서 읽는다(새로고침·뒤로가기로 보던 쪽이 그대로 열린다).
   */
  const [page, setPage] = useState(() => {
    if (typeof window === 'undefined') return 1
    const n = Math.floor(Number(new URLSearchParams(window.location.search).get('page')))
    return Number.isFinite(n) && n >= 1 ? n : 1
  })
  /** 조건에 맞는 **전체** 건수(지금 쪽의 줄 수가 아니다). */
  const [total, setTotal] = useState(0)
  /** 현황 카드의 네 숫자 — 상태별 전체 건수. */
  const [counts, setCounts] = useState<Record<string, number>>(EMPTY_COUNTS)
  /**
   * 이름표의 **지금 값**을 조회 함수가 읽는 자리.
   * 효과의 의존성에 custMap 을 넣으면 이름표가 올 때마다 쪽을 다시 받아 온다.
   */
  const custMapRef = useRef<Record<number, string>>({})
  /** 조회 차례표 — 늦게 온 대답을 버리는 데 쓴다(아래 fetchPage). */
  const reqRef = useRef(0)

  // 주문완료 처리 모달
  const [orderModal, setOrderModal] = useState<PurchaseQuote | null>(null)
  const [shippingDate, setShippingDate] = useState('')
  const [orderMemo, setOrderMemo] = useState('')
  const [processing, setProcessing] = useState(false)
  // PDF 를 여는 중인 견적 id — 연타 방지 + 그 줄만 흐리게.
  const [pdfBusyId, setPdfBusyId] = useState<number | null>(null)
  const pdfBusyRef = useRef(false)

  // 세금계산서 발행완료 모달
  const [taxModal, setTaxModal] = useState<PurchaseQuote | null>(null)
  const [taxProcessing, setTaxProcessing] = useState(false)
  // 메모 툴팁
  // 표 컨테이너가 잘라서 툴팁을 포털로 띄운다. 앵커는 지금 가리키고 있는 줄.
  // 배송 주소 팝업
  const [addressPopupId, setAddressPopupId] = useState<number | null>(null)
  // 열린 행의 배송 배지. 포털 팝오버가 이 좌표를 기준으로 뜬다.
  const addressAnchorRef = useRef<HTMLDivElement>(null)
  const [copiedId, setCopiedId] = useState<number | null>(null)
  // 견적서 대필 — 실적을 받을 담당자 고르기
  const [assigneeOpen, setAssigneeOpen] = useState(false)
  // 출하일정/메모 편집 모달
  const [editScheduleModal, setEditScheduleModal] = useState<PurchaseQuote | null>(null)
  /**
   * 고치는 **발주일** (2026-12-02). 창을 열 때 그 견적의 날짜로 채운다.
   * 이 날이 실적이 서는 달을 정하므로, 늦게 올라온 발주서를 바로잡는 자리다.
   */
  const [editOrderDate, setEditOrderDate] = useState('')
  const [editShippingDate, setEditShippingDate] = useState('')
  const [editSaving, setEditSaving] = useState(false)

  /** 한 번만 읽는 것 — 본인과 직원 이름표. */
  const fetchBase = async () => {
    const [{ me: meData }, engData] = await Promise.all([loadMe(), loadEngineers()])
    // 진입 판정(발주 메뉴 권한)에 팀의 메뉴 목록이 필요하다.
    setMe(meData as unknown as Engineer | null)   // perm 은 loadMe 가 이미 붙여 왔다
    const em: Record<string, string> = {}
    for (const e of engData || []) if (e.name && e.position) em[e.name] = e.position
    setEngMap(em)
  }

  /**
   * 그 쪽에 **보이는 고객사의 이름만** 받아 둔다.
   *
   * 전에는 customers 를 통째로 읽어 두고 이름을 찾았다 — 그 조회에는 PostgREST 의
   * 기본 상한(1,000줄)이 걸려 있어서, 그 밖의 고객사는 이름이 「-」로 보였고 이름
   * 검색에도 걸리지 않았다(2026-11-26 실측: 「현대」로 0건). 쪽마다 필요한 id 만 묻는다.
   */
  const fetchNames = async (ids: number[]) => {
    const need = [...new Set(ids.filter(n => Number.isInteger(n) && n > 0))]
      .filter(id => custMapRef.current[id] === undefined)
    if (need.length === 0) return
    const { data } = await supabase.from('customers').select('customer_id, company_name').in('customer_id', need)
    const next = { ...custMapRef.current }
    for (const c of data || []) next[c.customer_id] = c.company_name
    custMapRef.current = next
    setCustMap(next)
  }

  /**
   * 현황 카드의 네 숫자 — **검색·쪽과 무관한 전체 건수**다(종전과 같은 뜻).
   * 줄을 받아 오지 않고 수만 센다(head: true).
   */
  const fetchCounts = async () => {
    const got = await Promise.all(PURCHASE_STATUSES.map(s =>
      supabase.from('quotes').select('quote_id', { count: 'exact', head: true }).eq('status', s)))
    const next = { ...EMPTY_COUNTS }
    PURCHASE_STATUSES.forEach((s, i) => { next[s] = got[i].count ?? 0 })
    setCounts(next)
  }

  /**
   * **조건 하나 — 셋이 같은 함수를 쓴다** (2026-12-04, 야간 7부-2 [4]-6).
   *
   * 쪽 조회(`fetchPage`) · 「이 조건 전체 선택」(`selectAllMatching`) · 목록 엑셀
   * (`exportPurchaseList`)이 **같은 줄을 집어야** 한다. 전에는 두 벌이 베껴져 있었고
   * 그 자리에 「한쪽만 고치면 다른 줄을 집는다」는 경고가 적혀 있었다 — 셋째가 생기는
   * 날 지킬 수 없는 경고다. 그래서 글을 한 벌로 줄였다.
   *
   * 검색은 견적번호(ilike)와 **고객사 이름**을 함께 본다. 고객사 이름은 quotes 에 없으므로
   * **customers 를 먼저 물어** 이름이 맞는 id 를 받고 `customer_id.in.(…)` 로 넘긴다.
   * 그 수는 상한을 둔다 — 「주」 한 글자처럼 수백 곳이 맞으면 주소가 너무 길어진다.
   *
   * 이름이 맞는 회사 id 는 **수요처(customer_id)와 대리점(dealer_id) 둘 다**로 본다
   * (2026-12-02). 대리점 재고 건은 수요처가 비어 있어, 대리점 이름으로 찾아도 한 건도
   * 안 나왔다 — 그 건을 찾는 손은 대리점 이름을 친다.
   *
   * 검색어가 없으면 `null` — 부르는 쪽은 `.or()` 를 걸지 않는다.
   */
  const purchaseSearchOr = async (rawTerm: string): Promise<string[] | null> => {
    const term = rawTerm.trim()
    if (!term) return null
    // ilike 의 와일드카드와 or() 의 구분자를 글자 그대로 넘긴다.
    const safe = term.replace(/[%,()]/g, ' ')
    // 회사는 **한 함수로** 찾는다 — 회사명과 영문명을 함께 본다(lib/companySearch.ts ⓑ).
    // 영문명 칸이 아직 없는 DB 에서는 그 칸만 빼고 다시 읽는다(lib/nameEn.ts).
    const { data: hits } = await withNameEnFallback(useEn => supabase.from('customers')
      .select('customer_id').or(companyPickOr(safe, useEn)).limit(SEARCH_ID_MAX))
    const ids = (hits || []).map(h => Number(h.customer_id)).filter(n => Number.isInteger(n))
    const parts = [`quote_number.ilike.%${safe}%`]
    if (ids.length > 0) parts.push(`customer_id.in.(${ids.join(',')})`, `dealer_id.in.(${ids.join(',')})`)
    return parts
  }

  /** 「전체」면 발주에 드는 상태 전부, 아니면 그 하나. 위 셋이 함께 쓴다. */
  const purchaseStatusIn = (status: string): readonly string[] =>
    status === '전체' ? PURCHASE_STATUSES : [status]

  /** 그 쪽의 줄만 받아 온다 — **서버에서 끊는다**(lib/pager.ts 의 range). */
  const fetchPage = async (opts: { page: number; status: string; term: string }) => {
    // **늦게 온 대답은 버린다.** 조건이 잇달아 바뀌면(검색어를 치면 쪽도 1로 돌아간다)
    // 조회가 둘 이상 날아가는데, 먼저 보낸 쪽이 늦게 오면 화면이 그 옛 결과로 덮인다
    // (2026-11-26 실측에서 같은 검색이 한 번은 3건, 한 번은 0건으로 보였다).
    const seq = ++reqRef.current
    const mine = () => reqRef.current === seq
    setLoading(true)
    let q = supabase.from('quotes')
      // quotes 는 engineers 를 engineer_id(실적 귀속자)·created_by(작성자) 두 번 참조한다.
      // 관계를 지정하지 않으면 PGRST201(300 Multiple Choices)로 조회 전체가 실패한다.
      // 이 화면의 「담당자」 열과 처리 알림 수신자는 모두 실적 귀속자다.
      .select(PURCHASE_SELECT, { count: 'exact' })
      .in('status', purchaseStatusIn(opts.status))

    const parts = await purchaseSearchOr(opts.term)
    if (parts) q = q.or(parts.join(','))

    const { from, to } = pageRange(opts.page, PAGE_SIZE)
    /**
     * 숨긴 견적은 서지 않는다(2026-12-03, 2절 2-1).
     *   칸이 아직 없는 DB 에서는 42703 이 나므로 **거르지 않고 한 번 더** 읽는다
     *   (그 DB 에는 숨긴 줄이 없어 결과가 같다 — 적용 전에도 목록이 그대로 뜬다).
     */
    const { data, error, count } = await withLiveFilter(live => {
      const run = q
        .order('purchase_order_at', { ascending: false })
        .range(from, to)
      return live ? run.is('deleted_at', null) : run
    })
    if (error) console.error('[purchase] 발주 목록 조회 실패', error)
    if (!mine()) return                   // 그 사이에 조건이 또 바뀌었다 — 이 대답은 버린다
    setLoadError(!!error)
    setTotal(count ?? 0)
    setQuotes((data || []) as unknown as PurchaseQuote[])
    setLoading(false)
    // 이름표는 **그 쪽에 보이는 고객사만** 뒤따라 채운다(줄이 먼저 서고 이름이 든다).
    void fetchNames((data || []).map(r => Number(r.customer_id)))
  }

  /**
   * 「이 조건 전체 선택」 (2026-11-26, 지시 O) — 조건에 맞는 **id 전부**를 서버에 다시 묻는다.
   *
   * 화면에 보이는 쪽만으로는 알 수 없다(한 쪽은 50건이다). 줄을 받아 오지 않고 **id 하나씩**만
   * 받으므로 가볍고, 쪽 조회와 **같은 조건**을 쓴다(그래서 목록과 어긋나지 않는다).
   * 상한을 둔다 — 엑셀 한 장에 수천 건을 담는 일은 보고가 아니라 사고다.
   */
  const selectAllMatching = async () => {
    if (selectingAll) return
    setSelectingAll(true)
    try {
      let q = supabase.from('quotes').select('quote_id')
        .in('status', purchaseStatusIn(statusFilter))
      // 조건은 purchaseSearchOr 한 곳이다 — 쪽 조회·목록 엑셀과 같은 줄을 집는다.
      const parts = await purchaseSearchOr(debounced)
      if (parts) q = q.or(parts.join(','))
      const { data, error } = await q
        .order('purchase_order_at', { ascending: false })
        .limit(SELECT_ALL_MAX)
      if (error) { console.error('[purchase] 조건 전체 선택 실패', error); toast.error('전체를 고르지 못했습니다'); return }
      const ids = (data || []).map(r => Number(r.quote_id)).filter(n => Number.isInteger(n))
      sel.selectCondition(ids)
      if (ids.length >= SELECT_ALL_MAX) {
        toast.error(`한 번에 ${SELECT_ALL_MAX}건까지 고릅니다 — 조건을 좁혀 나눠 받아주세요`)
      }
    } finally {
      setSelectingAll(false)
    }
  }

  /** 지금 화면이 보고 있는 조건 — 쪽을 다시 받아 오는 곳들이 함께 쓴다. */
  const reload = async () => {
    await Promise.all([fetchCounts(), fetchPage({ page, status: statusFilter, term: debounced })])
  }

  // 처음 한 번 — 이름표와 현황 숫자. (함수는 매 렌더 새로 만들어지므로 의존성에 두지 않는다)
  useEffect(() => { void fetchBase() }, [])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void fetchCounts() }, [])

  // 검색은 **한 박자 쉬고** 보낸다 — 글자마다 조회를 보내지 않는다.
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300)
    return () => clearTimeout(t)
  }, [search])

  // 쪽·상태·검색 가운데 하나라도 바뀌면 그 쪽을 다시 받아 온다.
  useEffect(() => {
    void fetchPage({ page, status: statusFilter, term: debounced })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, statusFilter, debounced])

  /**
   * 조건이 바뀌면 **1쪽으로**. 보던 쪽에 머물면 빈 화면이 뜬다.
   * **처음 한 번은 건너뛴다** — 주소로 들어온 ?page=2 를 그 자리에서 1 로 돌려놓으면
   * 새로고침·뒤로가기가 늘 첫 쪽으로 떨어진다(2026-11-26 실측에서 그랬다).
   */
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return }
    setPage(1)
    // 「이 조건 전체 선택」은 **그 조건**의 목록이다 — 조건이 바뀌면 버린다(지시 O).
    // 쪽 넘김과 조건 변경을 가릴 수 있는 것은 이 화면뿐이다(훅에서는 둘이 똑같이 보인다).
    sel.clear()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, debounced])

  /** 주소에 쪽을 남긴다 — 새로고침·뒤로가기로 그 쪽이 그대로 열린다. */
  useEffect(() => {
    const url = new URL(window.location.href)
    if (page <= 1) url.searchParams.delete('page')
    else url.searchParams.set('page', String(page))
    window.history.replaceState(null, '', url.toString())
  }, [page])

  const isAllowed = canViewMenu(me, 'purchase')
  /** 메모를 누가 고치나 — 판정은 lib/memoPerm.ts 한 곳이다(서버도 같은 함수를 쓴다). */
  const memoUser = { engineerId: me?.engineer_id ?? null, isPurchaseTeam: isAllowed }

  // 거르기·검색은 **서버가** 한다(2026-11-26) — 받아 온 줄이 곧 이 쪽의 목록이다.
  // 전에는 전부 받아 놓고 여기서 걸렀다. 줄이 늘수록 첫 화면이 그만큼 느려졌다.
  const filtered = quotes

  // 고른 것은 **보이는 쪽 안에서만** 셈한다 — 쪽을 넘기면 그 쪽의 줄이 기준이 된다.
  const visibleIds = filtered.map(q => q.quote_id)
  const sel = useQuoteSelection(visibleIds)
  const allSelected = visibleIds.length > 0 && visibleIds.every(id => sel.isSelected(id))

  const fmtTaxDate = (s: string | null) => {
    if (!s) return ''
    const d = new Date(s)
    const yy = String(d.getFullYear()).slice(2)
    return `희망 발행일 : ${yy}년 ${d.getMonth() + 1}월 ${d.getDate()}일`
  }

  // PDF 를 여는 중인 견적 id — 견적서·발주서가 같은 상태를 쓴다(한 번에 하나만 연다).
  const handleViewQuotePDF = async (q: PurchaseQuote) => {
    if (pdfBusyRef.current) return
    if (!q.pdf_url) return
    if (q.pdf_url.includes('synology')) { window.open(q.pdf_url, '_blank'); return }
    const path = q.pdf_url.startsWith('quote-pdfs/') ? q.pdf_url.replace('quote-pdfs/', '') : q.pdf_url.split('/quote-pdfs/')[1]
    if (!path) return
    pdfBusyRef.current = true
    setPdfBusyId(q.quote_id)
    try {
      const res = await fetch(`/api/quote-pdf?path=${encodeURIComponent(path)}`)
      const json = await res.json()
      if (json.signedUrl) openPdf({ url: json.signedUrl, name: pdfNameOf(json.signedUrl, '견적서.pdf') })
    } finally { pdfBusyRef.current = false; setPdfBusyId(null) }
  }

  const handleViewPO = async (q: PurchaseQuote) => {
    if (pdfBusyRef.current) return
    if (!q.purchase_order_url) return
    pdfBusyRef.current = true
    setPdfBusyId(q.quote_id)
    try {
      const res = await fetch(`/api/purchase-order?path=${encodeURIComponent(q.purchase_order_url)}`)
      const json = await res.json()
      if (json.signedUrl) openPdf({ url: json.signedUrl, name: pdfNameOf(json.signedUrl, '발주서.pdf') })
    } finally { pdfBusyRef.current = false; setPdfBusyId(null) }
  }

  const handleCompleteOrder = async () => {
    if (!orderModal) return
    setProcessing(true)
    const fd = new FormData()
    fd.append('quoteId', String(orderModal.quote_id))
    fd.append('action', 'complete_order')
    if (shippingDate) fd.append('shippingDate', shippingDate)
    if (orderMemo) fd.append('orderMemo', orderMemo)
    await fetch('/api/purchase-order', { method: 'POST', body: fd })
    setProcessing(false)
    setOrderModal(null)
    setShippingDate('')
    setOrderMemo('')
    await reload()
  }

  const handleCompleteTax = async () => {
    if (!taxModal) return
    setTaxProcessing(true)
    const fd = new FormData()
    fd.append('quoteId', String(taxModal.quote_id))
    fd.append('action', 'complete_tax')
    await fetch('/api/purchase-order', { method: 'POST', body: fd })
    setTaxProcessing(false)
    setTaxModal(null)
    await reload()
  }

  /** 메모만 저장한다 — 목록의 메모 팝오버가 부른다(보낸 칸만 갱신된다). */
  const saveMemo = async (quoteId: number, patch: { requestMemo?: string; orderMemo?: string }): Promise<boolean> => {
    const r = await saveQuoteMemo({ quoteId, ...patch })
    if (!r.ok) { toast.error('메모를 저장하지 못했습니다: ' + r.error); return false }
    toast.success('메모를 저장했습니다')
    await reload()
    return true
  }

  /** 목록·팝오버가 쓰는 고객사 이름. */
  const customerName = (q: PurchaseQuote): string => custMap[q.customer_id ?? 0] ?? '-'

  /**
   * **둘째 ⬇ — 지금 걸린 조건의 목록 그대로** (2026-12-04, 야간 7부-2 [4]-6).
   *
   * 옆의 ⬇ 는 고른 견적의 **이익률 분석표**다(틀린 것이 아니라 다른 일이다 —
   * lib/listExcelColumns.ts 의 그 자리 머리말). 월말에 「이번 달 발주 전부」를
   * 받으려면 체크박스를 50개 눌러야 했다.
   *
   * ⚠ 이 화면은 **서버가 쪽을 끊는다** — 화면에 든 `quotes` 는 그 쪽 50건뿐이다.
   *   그것을 그대로 내보내면 **조용히 한 쪽만** 나간다(받는 쪽은 전부인 줄 안다).
   *   그래서 조건을 다시 물어 한꺼번에 받는다 — `/inquiries`·`/approval` 과 같은 길이다.
   *   조건은 `purchaseSearchOr` 한 곳에서 오므로 목록과 어긋나지 않는다.
   */
  const exportPurchaseList = async () => {
    if (exporting) return
    setExporting(true)
    try {
      let q = supabase.from('quotes').select(PURCHASE_SELECT)
        .in('status', purchaseStatusIn(statusFilter))
      const parts = await purchaseSearchOr(debounced)
      if (parts) q = q.or(parts.join(','))
      // 숨긴 견적은 서지 않는다 — 칸이 아직 없는 DB 는 거르지 않고 한 번 더 읽는다.
      const { data, error } = await withLiveFilter(live => {
        const run = q.order('purchase_order_at', { ascending: false }).limit(EXPORT_MAX)
        return live ? run.is('deleted_at', null) : run
      })
      if (error) {
        console.error('[purchase] 목록 엑셀 조회 실패', error)
        toast.error('목록을 받아오지 못했습니다')
        return
      }
      const all = (data || []) as unknown as PurchaseQuote[]
      // 이름표는 쪽마다 채워 왔다 — 엑셀은 쪽 밖의 줄까지 담으므로 모자란 이름을 더 받는다.
      await fetchNames(all.map(r => Number(r.customer_id)))
      const names = custMapRef.current
      const n = await exportListXlsx({
        base: '발주목록',
        columns: PURCHASE_LIST_COLUMNS,
        rows: all.map(r => {
          const eng = r.engineers as { name?: string | null; position?: string | null } | null
          return {
            quoteNumber: r.quote_number,
            // 수요처가 빈 줄은 대리점 재고 건이다 — 화면과 같은 글자를 적는다.
            company: r.customer_id == null ? DEALER_STOCK_LABEL : (names[r.customer_id] ?? '-'),
            owner: eng ? [eng.name, eng.position].filter(Boolean).join(' ') : '',
            deliveryMethod: r.delivery_method ?? '',
            deliveryInfo: r.delivery_info ?? '',
            supply: r.total_supply,
            orderedAt: r.purchase_order_at?.slice(0, 10) ?? null,
            shippingDate: r.shipping_date ?? null,
            requestMemo: r.order_request_memo ?? '',
            salesMemo: r.order_memo ?? '',
            status: salesStatusLabel(r.status),
          }
        }),
        todayIso: todayKST(),
        note: [statusFilter === '전체' ? '' : statusFilter, debounced.trim()].filter(Boolean).join('_'),
      })
      if (n === 0) { toast.error('그 조건에 받을 줄이 없습니다'); return }
      toast.success(`${n}건을 엑셀로 받았습니다.`)
      if (all.length >= EXPORT_MAX) toast.error(`${EXPORT_MAX}건까지만 담았습니다. 조건을 좁혀 주세요.`)
    } finally {
      setExporting(false)
    }
  }

  const handleEditSchedule = async () => {
    if (!editScheduleModal) return
    // 미래 날짜는 보내지 않는다 — 서버도 400 으로 막지만 창에서 먼저 말해 준다.
    if (isFutureOrderDate(editOrderDate, todayKST())) { toast.error(ORDER_DATE_FUTURE); return }
    setEditSaving(true)
    const fd = new FormData()
    fd.append('quoteId', String(editScheduleModal.quote_id))
    fd.append('action', 'update_schedule')
    fd.append('shippingDate', editShippingDate)
    // **보낸 경우에만** 서버가 손댄다. 같은 날을 다시 보내면 아무 일도 하지 않는다.
    if (editOrderDate) fd.append('orderDate', editOrderDate)
    const res = await fetch('/api/purchase-order', { method: 'POST', body: fd })
    setEditSaving(false)
    if (!res.ok) {
      const j = await res.json().catch(() => ({}))
      toast.error(j.error || '저장하지 못했습니다')
      return
    }
    setEditScheduleModal(null)
    await reload()
  }

  const inp: React.CSSProperties = { padding: '7px 10px', border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 13, outline: 'none', background: '#fff', boxSizing: 'border-box', width: '100%' }

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh', fontSize: 16, color: GRAY }}>불러오는 중...</div>
  )

  if (!isAllowed) return <AccessGate loading={false} />

  return (
    <div style={{ background: PAGE_BG, minHeight: '100vh', padding: '24px 28px' }}>
      <style>{`
        /* 폰(≤768) — 표 대신 **카드 목록**이다 (2026-11-26, 지시 O).
           표는 열 열한 개라 1,200px 이 넘는다. 폰에서는 옆으로 밀어 보던 것을 한 장씩 읽는
           쪽이 빠르다(쪽 나누기·선택은 그대로 쓴다). PC 는 종전 표 그대로다.
           현황 카드도 4열이 들어가지 않으므로 2열로 접는다. */
        .po-cards { display: none; }
        @media (max-width: 768px) {
          .po-table { display: none; }
          .po-cards { display: flex; flex-direction: column; }
          .po-counts { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
        }
      `}</style>
      <div style={{ maxWidth: 1600, margin: '0 auto' }}>

        {/* 현황 카드 */}
        <div className="po-counts" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
          {([
            { label: '주문 대기', key: '발주(주문 대기)' },
            { label: '주문 완료', key: '주문완료' },
            { label: '세금계산서 요청', key: '세금계산서 요청' },
            { label: '매출 완료', key: '매출완료' },
          ] as const).map(({ label, key }) => {
            const cc = getCategoryColor(SALES_STATUS_COLORS, key)
            return (
            <div key={key}
              onClick={() => setStatusFilter(statusFilter === key ? '전체' : key)}
              style={{ background: CARD_BG, borderRadius: R.card, padding: '14px 16px', border: `1.5px solid ${statusFilter === key ? cc.text : BORDER}`, cursor: 'pointer', transition: 'all 0.15s' }}>
              <div style={{ fontSize: 11, color: GRAY, marginBottom: 6, fontWeight: 600 }}>{label}</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: cc.text }}>{counts[key]}</div>
              <div style={{ fontSize: 10, color: MUTED, marginTop: 2 }}>건</div>
            </div>
            )
          })}
        </div>

        {/* 검색 + 필터 */}
        <div style={{ background: CARD_BG, borderRadius: R.card, padding: '12px 16px', marginBottom: 16, border: `1px solid ${BORDER}`, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="견적번호 / 고객사 검색"
            style={{ ...inp, width: 240 }} />
          {/* 상태 띠 — 폰에서 **줄바꿈**한다(2026-11-26 실측: 390 에서 31px 넘쳤다).
              다섯 칸이 한 줄에 들어가지 않는데 띠가 접히지 않아, 화면 전체가 그만큼
              옆으로 밀렸다(카드 목록을 만들어도 이 띠 때문에 가로로 밀렸다). */}
          <div style={{ display: 'flex', flexWrap: 'wrap', background: NEUTRAL_BG, borderRadius: R.tile, padding: 3, gap: 1, rowGap: 3 }}>
            {['전체', '발주(주문 대기)', '주문완료', '세금계산서 요청', '매출완료'].map(s => (
              <button key={s} onClick={() => setStatusFilter(s)}
                style={{ padding: '5px 10px', borderRadius: R.control, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 11, whiteSpace: 'nowrap', background: statusFilter === s ? (s === '전체' ? BLUE : getCategoryColor(SALES_STATUS_COLORS, s).text) : 'transparent', color: statusFilter === s ? '#fff' : GRAY, transition: 'all 0.12s' }}>
                {s}
              </button>
            ))}
          </div>
          {/* 발주서만 먼저 오는 건은 견적이 없어 등록할 수 없다. 영업관리가 대신 견적을 쓰고
              실적은 원래 담당자에게 남긴다. 담당자를 고르면 견적 작성 화면으로 넘어간다. */}
          <button onClick={() => setAssigneeOpen(true)}
            style={{ marginLeft: 'auto', padding: '6px 12px', borderRadius: R.control, border: `1px solid ${BORDER}`, background: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 12, color: GRAY, whiteSpace: 'nowrap' }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = BLUE; e.currentTarget.style.color = BLUE }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = BORDER; e.currentTarget.style.color = GRAY }}>
            견적서 대필
          </button>
          {/* 「이 조건 전체 선택」 (2026-11-26, 지시 O) — 쪽을 나누면서 「전부 내보내기」가
              막혔다(쪽을 넘기면 선택이 걷힌다). 조건에 맞는 id 를 서버에 다시 물어 한꺼번에
              고르고, 그때부터는 쪽을 넘겨도 선택이 남는다. 조건이 바뀌면 버린다. */}
          {total > visibleIds.length && (
            <button
              type="button"
              onClick={() => { if (sel.wide) sel.clear(); else void selectAllMatching() }}
              disabled={selectingAll || total === 0}
              title={sel.wide ? '고른 것을 전부 해제합니다' : `지금 조건에 맞는 ${total}건을 전부 고릅니다(쪽을 넘겨도 남습니다)`}
              style={{
                padding: '6px 12px', borderRadius: R.control,
                border: `1px solid ${sel.wide ? BLUE : BORDER}`,
                background: sel.wide ? BLUE_TINT : '#fff',
                color: sel.wide ? BLUE : GRAY,
                cursor: selectingAll ? 'wait' : 'pointer', fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap',
              }}
            >
              {selectingAll ? '고르는 중…' : sel.wide ? `선택 해제 (${sel.count}건)` : `이 조건 전체 선택 (${total}건)`}
            </button>
          )}
          {/* ⬇ 가 **둘**이다 — 틀이 다르다(lib/listExcelColumns.ts 의 그 자리 머리말).
              ① 지금 조건의 **목록**(쪽 밖까지 다시 묻는다)  ② 고른 견적의 **이익률 분석표**
              생김새가 같으므로 툴팁이 서로 다른 말을 한다. */}
          <ExcelIconButton
            onClick={() => void exportPurchaseList()}
            busy={exporting}
            disabled={total === 0}
            count={total}
            label="목록 엑셀"
            size={30}
          />
          {/* 선택한 견적을 이익률 분석표 엑셀로 내보낸다. 조건 전체 선택이면 쪽 밖의 줄도 들어간다. */}
          <QuoteExcelButton
            quoteIds={sel.selected}
            engineerId={me?.engineer_id ?? null}
            onDone={sel.clear}
            size={30}
          />
        </div>

        {/* 테이블 */}
        <div style={{ background: CARD_BG, borderRadius: R.modal, border: `1px solid ${BORDER}`, overflow: 'hidden' }}>
          {loadError ? (
            // 빈 목록과 조회 실패는 구분해서 보여준다 — 둘 다 빈 화면이면 장애를 알아챌 수 없다.
            <div style={{ textAlign: 'center', padding: 60, color: '#ef4444', fontSize: 14, fontWeight: 700 }}>데이터를 불러오지 못했습니다</div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 60, color: MUTED, fontSize: 14 }}>해당 조건의 발주가 없습니다</div>
          ) : (
            <table className="po-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: BAND_BG, borderBottom: `1px solid ${BORDER}` }}>
                  <th style={{ width: 36, padding: '9px 6px', textAlign: 'center' }}>
                    <input type="checkbox" checked={allSelected} onChange={() => sel.toggleAll(visibleIds)}
                      title="전체 선택/해제" style={{ cursor: 'pointer' }} />
                  </th>
                  {['견적서(견적번호)', '고객사', '담당자', '배송', '공급가액', '발주일', '출하예정', '메모', '상태', '발주서'].map(h => (
                    <th key={h} style={{ padding: '9px 10px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: MUTED, whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                  <th style={{ padding: '9px 10px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: MUTED, whiteSpace: 'nowrap' }}>처리</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(q => {
                  const company = custMap[q.customer_id ?? 0] ?? '-'
                  /**
                   * **E.U 가 없는 건**(대리점 재고) — 수요처 칸이 비어 있다(2026-12-02).
                   * 「-」만 적혀 있으면 자료가 빠진 줄로 읽혀 매번 되묻게 된다. 무엇을
                   * 해야 하는지 그 자리에서 적는다.
                   */
                  const noEu = q.customer_id == null
                  // 임베드는 한 줄로도 배열로도 올 수 있다 — 읽는 칸은 이름·직급 둘이다.
                  const eng = q.engineers as { name?: string | null; position?: string | null } | null
                  const engName = eng ? [eng.name, eng.position].filter(Boolean).join(' ') : '-'
                  const sc = getCategoryColor(SALES_STATUS_COLORS, q.status)
                  const dc = getCategoryColor(DELIVERY_METHOD_COLORS, q.delivery_method)
                  const isParcel = q.delivery_method === '택배발송'
                  return (
                    /* 호버·고른 줄이 **같은 링**이다(2026-11-26 묶음2 D).
                       전에는 호버에 바탕 #f8fafc 만 깔렸고 고른 줄(체크)에는 아무 표시도
                       없어, 긴 목록에서 무엇을 골랐는지 체크박스를 하나씩 봐야 했다. */
                    <tr key={q.quote_id}
                      className="ems-pick"
                      aria-selected={sel.isSelected(q.quote_id)}
                      style={{ borderBottom: `1px solid ${BORDER}` }}>
                      <td style={{ padding: '9px 6px', textAlign: 'center' }}>
                        <input type="checkbox" checked={sel.isSelected(q.quote_id)} onChange={() => sel.toggle(q.quote_id)} style={{ cursor: 'pointer' }} />
                      </td>
                      <td style={{ padding: '9px 10px', fontWeight: 700, color: BLUE, whiteSpace: 'nowrap', textAlign: 'center' }}>
                        <span
                          onClick={() => handleViewQuotePDF(q)}
                          title={pdfBusyId === q.quote_id ? '여는 중…' : undefined}
                          style={{ cursor: q.pdf_url && pdfBusyId === null ? 'pointer' : 'default', textDecoration: q.pdf_url ? 'underline' : 'none', textUnderlineOffset: 2, opacity: pdfBusyId === q.quote_id ? 0.5 : 1, transition: 'opacity 0.15s ease' }}>
                          {q.quote_number}
                          {q.pdf_url && <span style={{ marginLeft: 4, fontSize: 9, color: MUTED }}>PDF</span>}
                        </span>
                      </td>
                      <td style={{ padding: '9px 10px', fontWeight: 600, whiteSpace: 'nowrap', maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'center' }}>
                        {noEu
                          ? <span title={STOCK_NO_EU_NOTE} style={{ color: MUTED, fontWeight: 500 }}>{DEALER_STOCK_LABEL}</span>
                          : company}
                      </td>
                      <td style={{ padding: '9px 10px', color: GRAY, whiteSpace: 'nowrap', textAlign: 'center' }}>{engName}</td>
                      <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', textAlign: 'center' }}>
                        {/* 표 컨테이너(overflow: hidden)가 팝오버를 자르므로, 열린 행에만 앵커를 걸어 포털로 띄운다 */}
                        {q.delivery_method ? (
                          <div ref={addressPopupId === q.quote_id ? addressAnchorRef : null} style={{ display: 'inline-block' }}>
                            <span
                              onClick={() => isParcel && q.delivery_info ? setAddressPopupId(addressPopupId === q.quote_id ? null : q.quote_id) : undefined}
                              style={{ fontSize: 10, padding: '3px 8px', borderRadius: R.tag, fontWeight: 700, background: dc.bg, color: dc.text, cursor: isParcel && q.delivery_info ? 'pointer' : 'default', userSelect: 'none' }}>
                              {q.delivery_method}
                            </span>
                            {q.delivery_info && (
                              <Popover
                                anchorRef={addressAnchorRef}
                                open={addressPopupId === q.quote_id}
                                onClose={() => setAddressPopupId(null)}
                                gap={6}
                                width={280}
                                style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: R.tile, padding: '12px 14px', boxShadow: '0 4px 20px rgba(0,0,0,0.15)' }}
                              >
                                <div>
                                  <div style={{ fontSize: 10, color: MUTED, fontWeight: 700, marginBottom: 8 }}>배송 정보</div>
                                  <div style={{ marginBottom: 10 }}>
                                    {q.delivery_info!.split('\n').map((line, i) => {
                                      const [key, ...rest] = line.split(': ')
                                      const val = rest.join(': ')
                                      return (
                                        <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 4, fontSize: 12, lineHeight: 1.5 }}>
                                          <span style={{ color: MUTED, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>{key}</span>
                                          <span style={{ color: TEXT, wordBreak: 'break-all' }}>{val}</span>
                                        </div>
                                      )
                                    })}
                                  </div>
                                  <button
                                    onClick={() => {
                                      const addressLine = q.delivery_info!.split('\n').find(l => l.startsWith('주소: '))
                                      const addressOnly = addressLine ? addressLine.replace('주소: ', '') : q.delivery_info!
                                      navigator.clipboard.writeText(addressOnly)
                                      setCopiedId(q.quote_id)
                                      setTimeout(() => setCopiedId(null), 1500)
                                    }}
                                    style={{ width: '100%', padding: '5px 0', background: copiedId === q.quote_id ? '#f0fdf4' : NEUTRAL_BG, border: `1px solid ${copiedId === q.quote_id ? '#bbf7d0' : BORDER}`, borderRadius: R.icon, cursor: 'pointer', fontSize: 11, fontWeight: 700, color: copiedId === q.quote_id ? GREEN : GRAY, transition: 'all 0.2s' }}>
                                    {copiedId === q.quote_id ? '✓ 복사됨' : '주소 복사'}
                                  </button>
                                </div>
                              </Popover>
                            )}
                          </div>
                        ) : <span style={{ color: MUTED, fontSize: 11 }}>-</span>}
                      </td>
                      <td style={{ padding: '9px 10px', fontWeight: 700, whiteSpace: 'nowrap', textAlign: 'center' }}>₩{numKR(q.total_supply)}</td>
                      <td style={{ padding: '9px 10px', color: TEXT, fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', textAlign: 'center' }}>{fmtShort(q.purchase_order_at?.slice(0, 10) ?? null)}</td>
                      <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', textAlign: 'center' }}>
                        {q.shipping_date
                          ? <span style={{ color: '#1d4ed8', fontWeight: 700, fontSize: 12 }}>{fmtShort(q.shipping_date)}</span>
                          : <span style={{ color: MUTED, fontSize: 12 }}>-</span>}
                      </td>
                      <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', textAlign: 'center' }}>
                        {/* 메모 둘 — 공용 부품으로 본다(components/common/MemoPopover.tsx).
                            **누가 고치는지는 lib/memoPerm.ts 한 곳이 정한다**(2026-11-26) —
                            화면에 참을 박아 두면 규칙이 두 벌이 된다(서버도 같은 함수를 본다).
                            요청 메모는 작성자 본인 또는 영업관리, 영업관리 메모는 영업관리만. */}
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <MemoPopover
                            title={`${q.quote_number} · ${customerName(q)}`}
                            value={q.order_request_memo}
                            badge="요청"
                            label="요청 메모"
                            canEdit={canEditRequestMemo(memoUser, q.engineer_id)}
                            onSave={text => saveMemo(q.quote_id, { requestMemo: text })}
                          />
                          <MemoPopover
                            title={`${q.quote_number} · ${customerName(q)}`}
                            value={q.order_memo}
                            badge="영업관리"
                            label="영업관리 메모"
                            canEdit={canEditOrderMemo(memoUser)}
                            onSave={text => saveMemo(q.quote_id, { orderMemo: text })}
                          />
                        </span>
                      </td>
                      <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', textAlign: 'center' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'center' }}>
                          <span style={{ padding: '3px 8px', borderRadius: R.icon, fontSize: 10, fontWeight: 700, background: sc.bg, color: sc.text, whiteSpace: 'nowrap' }}>
                            {q.status === '세금계산서 요청' ? '세금계산서 발행 요청' : salesStatusLabel(q.status)}
                          </span>
                          {q.status === '세금계산서 요청' && q.tax_invoice_date && (
                            <span style={{ fontSize: 10, color: '#b45309', fontWeight: 600, whiteSpace: 'nowrap' }}>{fmtTaxDate(q.tax_invoice_date)}</span>
                          )}
                          {q.status === '주문완료' && q.order_completed_by && (
                            <span style={{ fontSize: 10, color: MUTED, whiteSpace: 'nowrap' }}>
                              처리 <span style={{ color: '#0369a1', fontWeight: 700 }}>
                                {q.order_completed_by.includes(' ') ? q.order_completed_by : [q.order_completed_by, engMap[q.order_completed_by]].filter(Boolean).join(' ')}
                              </span>
                            </span>
                          )}
                          {q.status === '매출완료' && q.tax_completed_by && (
                            <span style={{ fontSize: 10, color: MUTED, whiteSpace: 'nowrap' }}>
                              처리 <span style={{ color: GREEN, fontWeight: 700 }}>
                                {q.tax_completed_by.includes(' ') ? q.tax_completed_by : [q.tax_completed_by, engMap[q.tax_completed_by]].filter(Boolean).join(' ')}
                              </span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', textAlign: 'center' }}>
                        {q.purchase_order_url ? (
                          <button onClick={() => handleViewPO(q)} disabled={pdfBusyId !== null}
                            style={{ padding: '4px 9px', background: NEUTRAL_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, cursor: pdfBusyId === null ? 'pointer' : 'default', fontSize: 11, fontWeight: 700, color: TEXT, opacity: pdfBusyId === q.quote_id ? 0.5 : 1, transition: 'opacity 0.15s ease' }}>
                            {pdfBusyId === q.quote_id ? '여는 중…' : 'PDF'}
                          </button>
                        ) : <span style={{ color: MUTED, fontSize: 11 }}>-</span>}
                      </td>
                      <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', position: 'relative' }}>
                        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', paddingRight: 28 }}>
                          {q.status === '발주(주문 대기)' && (
                            <button
                              onClick={() => { setOrderModal(q); setShippingDate(q.shipping_date || ''); setOrderMemo(q.order_memo || '') }}
                              style={{ padding: '4px 10px', background: '#7c3aed', border: 'none', borderRadius: R.control, cursor: 'pointer', fontSize: 11, fontWeight: 700, color: '#fff' }}>
                              주문완료 처리
                            </button>
                          )}
                          {q.status === '세금계산서 요청' && (
                            <button
                              onClick={() => setTaxModal(q)}
                              style={{ padding: '4px 10px', background: '#b45309', border: 'none', borderRadius: R.control, cursor: 'pointer', fontSize: 11, fontWeight: 700, color: '#fff' }}>
                              발행완료 처리
                            </button>
                          )}
                          {(q.status === '주문완료' || q.status === '매출완료') && (
                            <span style={{ fontSize: 10, color: MUTED, padding: '3px 8px', borderRadius: R.icon, border: `1px solid ${BORDER}`, fontWeight: 600 }}>처리완료</span>
                          )}
                        </div>
                        <button
                          onClick={() => { setEditScheduleModal(q); setEditShippingDate(q.shipping_date || ''); setEditOrderDate(orderDateOf(q.purchase_order_at)) }}
                          style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: `1px solid ${BORDER}`, borderRadius: R.icon, cursor: 'pointer', fontSize: 13, color: MUTED }}
                          onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = NEUTRAL_BG; (e.currentTarget as HTMLButtonElement).style.color = GRAY }}
                          onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'none'; (e.currentTarget as HTMLButtonElement).style.color = MUTED }}>
                          ⋮
                        </button>
                      </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
          )}

          {/* 폰 카드 목록 — 표와 **같은 줄**을 그린다(지시 O). 보이는 것만 다르다.
              회사 · 번호 · 상태 · 금액 · 발주일 다섯과 체크박스, 그리고 그 상태에서 해야
              하는 처리 단추 하나다. 쪽 나누기·선택은 표와 같은 것을 쓴다. */}
          {!loadError && filtered.length > 0 && (
            <div className="po-cards">
              {filtered.map(q => {
                const company = custMap[q.customer_id ?? 0] ?? '-'
                // 표와 같은 규칙 — E.U 가 없는 건은 「대리점 재고」로 적는다.
                const noEu = q.customer_id == null
                const sc = getCategoryColor(SALES_STATUS_COLORS, q.status)
                return (
                  <div key={q.quote_id} style={{ padding: '12px 14px', borderBottom: `1px solid ${BORDER}`, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <input type="checkbox" checked={sel.isSelected(q.quote_id)} onChange={() => sel.toggle(q.quote_id)}
                      aria-label={`${q.quote_number} 선택`} style={{ cursor: 'pointer', marginTop: 3, flexShrink: 0, width: 18, height: 18 }} />
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0 }}>
                        <b style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 700, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {noEu ? DEALER_STOCK_LABEL : company}
                        </b>
                        <span style={{ flexShrink: 0, padding: '2px 7px', borderRadius: R.icon, fontSize: 10, fontWeight: 700, background: sc.bg, color: sc.text, whiteSpace: 'nowrap' }}>
                          {q.status === '세금계산서 요청' ? '계산서 요청' : salesStatusLabel(q.status)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0, fontSize: 12 }}>
                        {/* 번호를 누르면 견적서 PDF — 표와 같은 길이다. */}
                        <span onClick={() => handleViewQuotePDF(q)}
                          style={{ color: BLUE, fontWeight: 700, whiteSpace: 'nowrap', cursor: q.pdf_url && pdfBusyId === null ? 'pointer' : 'default', textDecoration: q.pdf_url ? 'underline' : 'none', textUnderlineOffset: 2 }}>
                          {q.quote_number}
                        </span>
                        <span className="num" style={{ marginLeft: 'auto', fontWeight: 700, color: TEXT, whiteSpace: 'nowrap' }}>
                          ₩{numKR(q.total_supply ?? 0)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: MUTED }}>
                        <span style={{ whiteSpace: 'nowrap' }}>발주 {fmtShort(q.purchase_order_at?.slice(0, 10) ?? null)}</span>
                        <span style={{ flex: 1 }} />
                        {/* 그 상태에서 해야 하는 일 하나 — 폰에서도 처리할 수 있어야 한다. */}
                        {q.status === '발주(주문 대기)' && (
                          <button onClick={() => { setOrderModal(q); setShippingDate(q.shipping_date || ''); setOrderMemo(q.order_memo || '') }}
                            style={{ minHeight: 32, padding: '0 12px', background: '#7c3aed', border: 'none', borderRadius: R.control, cursor: 'pointer', fontSize: 11, fontWeight: 700, color: '#fff', fontFamily: 'inherit' }}>
                            주문완료 처리
                          </button>
                        )}
                        {q.status === '세금계산서 요청' && (
                          <button onClick={() => setTaxModal(q)}
                            style={{ minHeight: 32, padding: '0 12px', background: '#b45309', border: 'none', borderRadius: R.control, cursor: 'pointer', fontSize: 11, fontWeight: 700, color: '#fff', fontFamily: 'inherit' }}>
                            발행완료 처리
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          {/* 쪽 나누기 — 공용 부품이다(components/common/Pager.tsx).
              50줄씩 **서버에서 끊어** 온다(lib/pager.ts). 조건이 바뀌면 1쪽으로 돌아가고,
              지금 쪽은 주소의 ?page= 에 남아 새로고침·뒤로가기에도 그대로 열린다. */}
          <Pager page={page} total={total} size={PAGE_SIZE} onChange={setPage} />
        </div>
      </div>

      {/* 주문완료 처리 모달 */}
      {/* 견적서 대필 — 담당자를 고르면 그 사람 실적으로 잡히는 견적 작성 화면으로 넘어간다.
          허용 여부는 화면이 아니라 /quote 진입 때 서버(/api/quote-on-behalf)가 판정한다. */}
      <AssigneePicker
        open={assigneeOpen}
        onClose={() => setAssigneeOpen(false)}
        onPick={a => { setAssigneeOpen(false); router.push(`/quote?on_behalf=${a.engineer_id}`) }}
      />

      {orderModal && (
        <ModalOverlay onClose={() => setOrderModal(null)} confirmClose closeOn={processing ? 'none' : 'both'} style={{ background: 'rgba(0,0,0,0.55)' }}>
          {/* 구조는 공용 카드가 든다 — 머리줄 고정 / 본문 스크롤 / 바닥줄 고정.
              겉모양(제목 16/800 · 둘째 줄 12 · 여백 28 · 버튼 둘이 반씩)은 옛 값 그대로다.
              ✕ 는 두지 않는다 — 길은 [취소]·Esc·바깥 클릭 셋이고 처리 중에는 셋 다 막힌다. */}
          <ModalCard
            width={400}
            closeX={false}
            {...MODAL_PADS}
            title={<>
              <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 4 }}>주문완료 처리</div>
              <div style={{ fontSize: 12, color: GRAY, marginBottom: 20 }}>{orderModal.quote_number} · {custMap[orderModal.customer_id ?? 0] ?? '-'}</div>
            </>}
            footer={<>
              <button onClick={() => setOrderModal(null)} disabled={processing}
                style={{ flex: 1, padding: 10, background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>
                취소
              </button>
              <button onClick={handleCompleteOrder} disabled={processing}
                style={{ flex: 1, padding: 10, background: BLUE, color: '#fff', border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700, fontSize: 13, opacity: processing ? 0.7 : 1 }}>
                {processing ? '처리 중...' : '주문완료 확정'}
              </button>
            </>}
          >

            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: GRAY, marginBottom: 5, fontWeight: 600 }}>출하 예정일</div>
              <input type="date" className="date-fit" value={shippingDate} onChange={e => setShippingDate(e.target.value)}
                style={{ ...inp, colorScheme: 'light' }} />
            </div>
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 11, color: GRAY, marginBottom: 5, fontWeight: 600 }}>기타사항</div>
              <textarea value={orderMemo} onChange={e => setOrderMemo(e.target.value)} rows={3}
                placeholder="납품 조건, 특이사항 등 메모"
                style={{ ...inp, resize: 'vertical', lineHeight: 1.5 }} />
            </div>

          </ModalCard>
        </ModalOverlay>
      )}

      {/* 세금계산서 발행완료 모달 */}
      {taxModal && (
        <ModalOverlay onClose={() => setTaxModal(null)} confirmClose closeOn={taxProcessing ? 'none' : 'both'} style={{ background: 'rgba(0,0,0,0.55)' }}>
          {/* 같은 공용 카드. 겉모양은 옛 값 그대로다(폭 380 · 여백 28). */}
          <ModalCard
            width={380}
            closeX={false}
            {...MODAL_PADS}
            title={<>
              <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 4 }}>세금계산서 발행 완료</div>
              <div style={{ fontSize: 12, color: GRAY, marginBottom: 16 }}>{taxModal.quote_number} · {custMap[taxModal.customer_id ?? 0] ?? '-'}</div>
            </>}
            footer={<>
              <button onClick={() => setTaxModal(null)} disabled={taxProcessing}
                style={{ flex: 1, padding: 10, background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>
                취소
              </button>
              <button onClick={handleCompleteTax} disabled={taxProcessing}
                style={{ flex: 1, padding: 10, background: GREEN, color: '#fff', border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700, fontSize: 13, opacity: taxProcessing ? 0.7 : 1 }}>
                {taxProcessing ? '처리 중...' : '발행완료 확정'}
              </button>
            </>}
          >

            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: R.tile, padding: '12px 14px', marginBottom: 20 }}>
              <div style={{ fontSize: 11, color: '#92400e', fontWeight: 700, marginBottom: 4 }}>요청 내용</div>
              <div style={{ fontSize: 12, color: '#78350f' }}>
                {taxModal.tax_invoice_date ? `요청일: ${fmtShort(taxModal.tax_invoice_date)}` : '요청일 미지정'}
              </div>
            </div>

            <p style={{ fontSize: 13, color: TEXT, marginBottom: 20, lineHeight: 1.6 }}>
              세금계산서 발행 완료 처리 시 상태가 <strong style={{ color: GREEN }}>매출완료</strong>로 변경되고 견적 발행자에게 알림이 전송됩니다.
            </p>

          </ModalCard>
        </ModalOverlay>
      )}

      {/* 출하일정/메모 편집 모달 */}
      {editScheduleModal && (
        <ModalOverlay onClose={() => setEditScheduleModal(null)} confirmClose closeOn={editSaving ? 'none' : 'both'} style={{ background: 'rgba(0,0,0,0.55)' }}>
          {/* 같은 공용 카드. 겉모양은 옛 값 그대로다(폭 400 · 여백 28). */}
          <ModalCard
            width={400}
            closeX={false}
            {...MODAL_PADS}
            title={<>
              <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 4 }}>발주·출하 일정 수정</div>
              <div style={{ fontSize: 12, color: GRAY, marginBottom: 20 }}>{editScheduleModal.quote_number} · {custMap[editScheduleModal.customer_id ?? 0] ?? '-'}</div>
            </>}
            footer={<>
              <button onClick={() => setEditScheduleModal(null)} disabled={editSaving}
                style={{ flex: 1, padding: 10, background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>
                취소
              </button>
              <button onClick={handleEditSchedule} disabled={editSaving}
                style={{ flex: 1, padding: 10, background: BLUE, color: '#fff', border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700, fontSize: 13, opacity: editSaving ? 0.7 : 1 }}>
                {editSaving ? '저장 중...' : '저장'}
              </button>
            </>}
          >
            {/* **발주일** — 이 날이 실적이 서는 달을 정한다(2026-12-02).
                늦게 올라온 발주서를 바로잡는 자리다. 미래는 고를 수 없고, 바꾸면
                사건으로 남으며 포캐스트의 종료일·수주 전환 이력도 같은 날로 맞춰진다.
                고칠 수 있는 사람은 **발주 메뉴가 있는 팀·관리자와 그 견적의 작성자**다
                — 이 화면이 이미 그 문턱이고, 라우트가 한 번 더 본다. */}
            {editScheduleModal.purchase_order_at && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, color: GRAY, marginBottom: 5, fontWeight: 600 }}>발주일</div>
                <input type="date" className="date-fit" value={editOrderDate} max={todayKST()}
                  onChange={e => setEditOrderDate(e.target.value)}
                  style={{ ...inp, colorScheme: 'light' }} />
                {isFutureOrderDate(editOrderDate, todayKST()) && (
                  <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 600, marginTop: 5 }}>{ORDER_DATE_FUTURE}</div>
                )}
              </div>
            )}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: GRAY, marginBottom: 5, fontWeight: 600 }}>출하 예정일</div>
              <input type="date" className="date-fit" value={editShippingDate} onChange={e => setEditShippingDate(e.target.value)}
                style={{ ...inp, colorScheme: 'light' }} />
            </div>
            {/* 메모 칸은 걷었다 — 목록의 메모 아이콘에서 바로 고친다(MemoPopover). */}
            <div style={{ marginBottom: 20, fontSize: 11, color: GRAY, lineHeight: 1.6 }}>
              메모는 목록의 메모 아이콘에서 적고 고칩니다.
            </div>
          </ModalCard>
        </ModalOverlay>
      )}
    </div>
  )
}
