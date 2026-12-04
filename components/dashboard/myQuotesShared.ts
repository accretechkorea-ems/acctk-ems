// 「내 견적」 패널의 **기간 셈**과 **표 모양** (2026-12-04, 낮 6부에 옮겼다).
//
//   components/dashboard/MyQuotesPanel.tsx 는 1,714줄이었다. 그 가운데 화면 함수 밖에
//   있던 두 묶음을 옮긴다. 이름과 몸은 그대로다 — 자리만 바뀐다.
//
//     ① 기간 — 드롭다운 다섯 갈래와 그 날짜 범위(pad·lastDay·PERIODS·periodRange·
//        periodDates·periodLabel). 들어오는 값은 (고른 갈래, 회계연도, 달, 분기) 넷이고
//        나오는 값은 날짜 두 개다. 화면을 보지 않는다.
//     ② 읽어 오는 견적 한 줄의 모양(Quote·QuoteItem)과 검색이 보는 품목 글자(itemsTextOf).
//
//   ⚠ 색은 **옮기지 않았다**(BLUE·TEXT·GRAY·BORDER·ORANGE). 값이 hex 인 색을 옆으로
//     옮기면 「직접 hex 가 있는 파일」이 하나 늘고, 그 수는 늘릴 수 없는 기준선이다
//     (arch 규칙 3 — 파일 수로 센다). 패널 안에도 직접 hex 가 서른 줄 넘게 남아 있어서
//     색만 옮겨서는 그 수가 줄지 않는다.
//
//   ⚠ 칸 모양(CELL·LINE1·LINE2)과 PENDING_LIVE 도 그대로 두었다 — 앞의 둘은 MUTED(색)를
//     보고, PENDING_LIVE 는 패널이 내보내는 이름이다.

export const pad = (n: number) => String(n).padStart(2, '0')

export const UNIT_DIVISOR = { month: 12, quarter: 4, half: 2, year: 1 } as const
export type PeriodUnit = keyof typeof UNIT_DIVISOR
export const lastDay = (y: number, mm: number) => new Date(y, mm, 0).getDate()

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
export const PERIODS = [
  { key: 'month', label: '이번 달' },
  { key: 'quarter', label: '이번 분기' },
  // 「반기」를 되살렸다(2026-11-28, 야간5 4) — 야간4 2-3 에서 다섯 갈래로 줄이며 빠졌는데,
  // 상·하반기로 끊어 보는 일이 남아 있었다. **이번 반기**다(고르는 칸을 더 두지 않는다).
  { key: 'half', label: '이번 반기' },
  { key: 'thisFy', label: 'FY' },
  { key: 'prevFy', label: 'FY' },
  { key: 'all', label: '전체' },
] as const
export type Period = typeof PERIODS[number]['key']

/** 기간 → **나눔수**. 연간·전체는 나누지 않는다(÷1). */
export const PERIOD_DIVISOR: Record<Period, number> = {
  month: UNIT_DIVISOR.month, quarter: UNIT_DIVISOR.quarter, half: UNIT_DIVISOR.half,
  thisFy: UNIT_DIVISOR.year, prevFy: UNIT_DIVISOR.year, all: UNIT_DIVISOR.year,
}

export function periodRange(fy: number, unit: PeriodUnit, sel: number): { start: string; end: string } {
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
export function periodDates(period: Period, curFy: number, cm: number, curQuarter: number): { start: string; end: string } {
  if (period === 'month') return periodRange(cm >= 4 ? curFy : curFy, 'month', cm)
  if (period === 'quarter') return periodRange(curFy, 'quarter', curQuarter)
  // 상반기 4~9월 · 하반기 10~3월(회계연도 기준).
  if (period === 'half') return periodRange(curFy, 'half', cm >= 4 && cm <= 9 ? 1 : 2)
  if (period === 'thisFy') return periodRange(curFy, 'year', 1)
  if (period === 'prevFy') return periodRange(curFy - 1, 'year', 1)
  return { start: '1900-01-01', end: '2999-12-31' }
}

/** 기간 드롭다운에 적는 글자 — FY 두 갈래만 해가 들어간다. */
export function periodLabel(period: Period, curFy: number): string {
  if (period === 'thisFy') return `FY${curFy}`
  if (period === 'prevFy') return `FY${curFy - 1}`
  return PERIODS.find(x => x.key === period)!.label
}

/** 검색이 보는 품목 글자 — 줄에 적는 것과 **같은 규칙**이다(할인 줄은 뺀다). */
export function itemsTextOf(q: { quote_items?: QuoteItem[] | null }): string {
  return (q.quote_items ?? [])
    .filter(i => i.row_kind !== 'discount')
    .map(i => i.product_name || i.price_list?.model_jp)
    .filter(Boolean)
    .join(', ')
}

export type QuoteItem = { product_name: string | null; row_kind?: string | null; price_list?: { model_jp: string | null } | null }
export type Quote = {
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
