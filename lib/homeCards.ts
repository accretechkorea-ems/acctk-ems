// 개인 대시보드 카드의 **숫자 규칙** — 순수 함수만 둔다.
//
// 카드마다 조회는 따로 하지만(하나가 실패해도 나머지는 뜬다) 숫자를 만드는 규칙은 여기 모은다.
// 화면에서 계산하면 카드와 「내 견적」 표가 조용히 어긋난다 — 같은 달을 보는데 숫자가 다르면
// 둘 중 어느 쪽이 맞는지 알 길이 없다. DB·화면을 모른다(날짜 유틸 하나만 쓴다).

import { kstYmd } from './date'

// ── 이번 달 실적 ────────────────────────────────────────────────────────────

/** KPI 를 내는 데 필요한 견적의 최소 모양. */
export type CardQuote = {
  status: string | null
  quote_date: string | null
  purchase_order_at: string | null
  tax_invoice_completed_at: string | null
  total_supply: number | null
  total_profit: number | null
  engineer_id: number | null
  /**
   * ── 아래 셋은 **포캐스트 막대**가 보는 칸이다 (2026-12-02) ──────────────
   * 홈의 「내 실적」 그래프에도 미래 칸이 서면서, 그 칸을 채우는 줄을 만들려면
   * lib/forecast.ts 가 보는 칸이 필요하다(견적 줄의 번호·실패 사유·연결 포캐스트).
   * 카드 넷은 이 셋을 보지 않는다 — 늘어난 것은 조회 한 줄뿐이다.
   */
  quote_id?: number | null
  fail_reason?: string | null
  opportunity_id?: number | null
  /**
   * ── 아래 여섯은 **「내 분석」 모달**이 보는 칸이다 (2026-12-04, [6]) ────
   * 분류·양식·대리점·고객·이익률·견적번호. 카드 넷과 「내 실적」은 보지 않는다.
   *
   * ⚠ 이 칸들을 **따로 읽지 않는다.** 처음에는 모달이 열릴 때 견적을 다시
   *   읽었는데, 그러면 브라우저가 직접 보는 조회(규칙 1)가 늘어 arch 가 막았다.
   *   같은 표를 홈이 이미 읽고 있으니 **칸만 더한다** — 왕복도 줄어든다.
   */
  quote_number?: string | null
  category?: string | null
  form_kind?: string | null
  dealer_id?: number | null
  customer_id?: number | null
  profit_rate?: number | null
}

export type MonthKpi = {
  /** 그 달에 **낸** 견적(견적일 기준). */
  quoted: number
  /** 그 달에 **발주가 난** 건(발주일 기준). */
  ordered: number
  /** 그 달에 **계산서가 끝난** 건(완료 시각 기준). */
  revenue: number
  profit: number
  profitRate: number | null
  orderTarget: number
  salesTarget: number
  /** 목표가 0이면 null(0으로 나누지 않는다). */
  orderAchieve: number | null
  salesAchieve: number | null
}

/** 수주로 보는 상태 — lib/quoteStatus.ts 의 ORDERED_STATUSES 와 같은 값이다(그 파일이 정본). */
const ORDERED = new Set(['수주', '발주(주문 대기)', '주문완료', '세금계산서 요청', '매출완료'])
const REVENUE = '매출완료'

/** 'YYYY-MM-DD…' 가 그 달인가. timestamptz 는 **한국 기준**으로 읽는다. */
const inMonth = (at: string | null | undefined, month: string, instant = false): boolean => {
  if (!at) return false
  const ymd = instant ? kstYmd(at) : at
  return ymd.slice(0, 7) === month
}

/**
 * 한 달치 숫자. 기간을 재는 날짜가 지표마다 다르다 — 「내 견적」 표와 같은 규칙이다.
 *   견적 제출 : quote_date
 *   수주      : purchase_order_at (시각이라 한국 날짜로 읽는다)
 *   매출·순이익: tax_invoice_completed_at + 상태가 매출완료
 * 목표는 **연간 목표 ÷ 12**. 실적 귀속자가 본인인 건만 센다(대필해 준 남의 건은 그 사람 실적이다).
 */
export function monthKpi(
  quotes: readonly CardQuote[],
  opts: { month: string; engineerId: number; yearTarget: { sales: number; order: number } },
): MonthKpi {
  const mine = quotes.filter(q => q.engineer_id === opts.engineerId)
  const quoted = mine.filter(q => inMonth(q.quote_date, opts.month))
    .reduce((s, q) => s + (q.total_supply ?? 0), 0)
  const ordered = mine.filter(q => ORDERED.has(q.status ?? '') && inMonth(q.purchase_order_at, opts.month, true))
    .reduce((s, q) => s + (q.total_supply ?? 0), 0)
  const revenueRows = mine.filter(q => q.status === REVENUE && inMonth(q.tax_invoice_completed_at, opts.month, true))
  const revenue = revenueRows.reduce((s, q) => s + (q.total_supply ?? 0), 0)
  const profit = revenueRows.reduce((s, q) => s + (q.total_profit ?? 0), 0)

  const salesTarget = Math.round(opts.yearTarget.sales / 12)
  const orderTarget = Math.round(opts.yearTarget.order / 12)
  return {
    quoted, ordered, revenue, profit,
    profitRate: revenue > 0 ? (profit / revenue) * 100 : null,
    salesTarget, orderTarget,
    orderAchieve: orderTarget > 0 ? (ordered / orderTarget) * 100 : null,
    salesAchieve: salesTarget > 0 ? (revenue / salesTarget) * 100 : null,
  }
}

/**
 * 「내 견적」 카드가 세는 상태 — **아직 손이 가야 하는 것들**이다.
 *
 * 매출완료는 넣지 않는다. 끝난 건이라 해마다 쌓이기만 해서, 세어 두면 숫자가 커지는 것 말고는
 * 아무 뜻이 없다(그 숫자는 실적 화면과 「내 견적」 모달이 기간과 함께 보여 준다).
 * 순서는 진행 순서다 — 견적을 내고, 발주를 받고, 주문이 끝나고, 계산서를 요청한다.
 */
export const CARD_QUOTE_STATUSES = ['견적중', '발주(주문 대기)', '주문완료', '세금계산서 요청'] as const

export type QuoteStatusCount = { status: string; count: number }

/**
 * 상태별 건수. **기간을 보지 않는다** — 진행 중인 건은 언제 쓴 것이든 끝날 때까지 내 일이다.
 * 실적 귀속자가 본인인 건만 센다(대필해 준 남의 건은 그 사람 목록에 뜬다).
 */
export function quoteStatusCounts(
  quotes: readonly CardQuote[], engineerId: number,
): QuoteStatusCount[] {
  const mine = quotes.filter(q => q.engineer_id === engineerId)
  return CARD_QUOTE_STATUSES.map(status => ({
    status,
    count: mine.filter(q => q.status === status).length,
  }))
}

// ── 열쇠별 건수 ─────────────────────────────────────────────────────────────

export type KeyCount = { key: string; count: number }

/**
 * 같은 열쇠끼리 센다 — 결재 문서 종류별·알림 묶음별 건수가 이걸로 만들어진다.
 *
 * order 에 있는 열쇠는 **그 순서로 먼저**, 없는 열쇠는 처음 나온 순서로 뒤에 붙는다
 * (등록표에 없는 doc_type 이나 새로 생긴 알림 종류가 조용히 사라지지 않게).
 * 0 건인 열쇠는 내지 않는다 — 활동 기록 카드가 0건 유형을 숨기는 것과 같은 규칙이다.
 */
export function countByKey<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
  order: readonly string[] = [],
): KeyCount[] {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const key = keyOf(row)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const known = order.filter(k => (counts.get(k) ?? 0) > 0).map(k => ({ key: k, count: counts.get(k) as number }))
  const rest = [...counts.keys()].filter(k => !order.includes(k)).map(k => ({ key: k, count: counts.get(k) as number }))
  return [...known, ...rest]
}

// ── 포캐스트 단계 막대 ──────────────────────────────────────────────────────

/** 보드에 세우는 단계(실주는 빼고 — 끝난 건이다). components/customer/opportunity.ts 와 같은 순서다. */
export const CARD_STAGES = ['상담', '사양검토', '견적제출', '협상', '수주'] as const

export type CardOpportunity = {
  opportunity_id: number
  stage: string | null
  expected_amount: number | null
  closed_at: string | null
  created_at: string | null
  engineer_id: number | null
  /** 예상 마감월 — **포캐스트 막대가 서는 달**이다(2026-12-02). 단계 카드는 보지 않는다. */
  expected_close?: string | null
  /**
   * 실주 사유·실주한 날 — 「내 분석」 카드의 **실주 사유 1위**가 본다 (2026-12-04, [6]).
   *
   * ⚠ 이 둘을 위해 조회를 **새로 만들지 않았다.** 같은 표를 이미 읽고 있어서
   *   칸 둘만 더했다 — 홈은 자료 요청이 가장 많은 화면이다(실측 18건, 3-8).
   */
  lost_reason_id?: number | null
  lost_at?: string | null
  /** 경쟁사 — 분석 모달의 「사유 미입력」 카드가 건수로만 센다. */
  competitor?: string | null
}

export type StageBar = { stage: string; count: number; amount: number }

/** 단계별 건수·금액. 종료된 건(closed_at)은 빼고 센다 — 지금 들고 있는 것만 보는 카드다. */
export function stageBars(opps: readonly CardOpportunity[]): StageBar[] {
  const open = opps.filter(o => !o.closed_at)
  return CARD_STAGES.map(stage => {
    const rows = open.filter(o => o.stage === stage)
    return { stage, count: rows.length, amount: rows.reduce((s, o) => s + (o.expected_amount ?? 0), 0) }
  })
}
