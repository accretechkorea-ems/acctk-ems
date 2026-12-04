// 실적 현황 화면의 **타입과 작은 함수** (2026-12-04, 낮 6부에 옮겼다).
//
//   app/sales/page.tsx 는 2,191줄이었다. 그 가운데 **화면 함수 밖**에 있던 표 타입과
//   작은 함수를 옆으로 옮긴다. 이름과 몸은 그대로다 — 자리만 바뀐다.
//
//   ⚠ 색은 **옮기지 않았다**(BLUE·PAGE_BG·CARD_BG·BORDER·TEXT·MUTED·ORANGE·achieveColorOf).
//     값이 hex 인 색을 옆으로 옮기면 「직접 hex 가 있는 파일」이 하나 늘고, 그 수는
//     늘릴 수 없는 기준선이다(arch 규칙 3 — 파일 수로 센다). 화면에는 모달 안에도
//     직접 hex 가 남아 있어서, 색만 옮겨서는 그 수가 줄지 않는다.
//
//   ⚠ 큰 조각 둘(TeamCard 95줄 · EngineerQuoteModal 1,180줄)도 **그대로 두었다** —
//     둘 다 몸 안에 직접 hex 를 쥐고 있어서 옮기면 같은 수가 늘어난다.
//     docs/day-20261204.md 의 「판단 필요」에 적어 두었다.

import type { ForecastQuote } from '@/lib/forecast'
import type { TeamPerm } from '@/lib/permissions'

export type Quote = {
  quote_id: number
  quote_number: string
  pdf_url?: string | null
  quote_date: string
  total_supply: number
  total_tax: number
  total_amount: number
  total_cost: number | null
  total_profit: number | null
  profit_rate: number | null
  status: string
  quote_type?: string | null
  /** 견적서 양식 — 수리·문서 단추를 20 견적서 행에만 내려고 읽는다(select 는 * 다). */
  form_kind?: string | null
  /** 사후 실적 입력으로 적어 넣은 줄이면 그 시각(db/quote_backfill_20261123.sql). 칸이 없으면 undefined. */
  backfilled_at?: string | null
  // order_date · revenue_date 는 코드에서 쓰지 않는다(수주·매출 시점은 처리 시각 컬럼이 정본).
  fail_reason: string | null
  /** 분류 코드(quote_categories.code). 포캐스트 줄에 실어 보낸다 — select 는 * 다. */
  category?: string | null
  /** 이 견적이 대표하는 영업기회. 있으면 그 영업기회는 포캐스트에서 빠진다(이중 집계 방지). */
  opportunity_id?: number | null
  /** 미수주에서 되돌린 시각. 칸이 없는 DB 에서는 undefined 다(그때는 작성일만 본다). */
  revived_at?: string | null
  /** 숨긴 시각(2026-12-03). 있으면 목록·집계에 서지 않는다. 칸이 없는 DB 에서는 undefined. */
  deleted_at?: string | null
  recipient: string | null
  engineer_id: number
  /** 실제로 쓴 사람. 대필이면 engineer_id 와 다르다(결재 상신은 이 사람만 한다). */
  created_by?: number | null
  /** 생성 시각. 결재 도입 경계를 가르는 값이다(견적일이 아니다 — lib/quoteStatus.ts 설명). */
  created_at?: string | null
  customer_id: number | null
  dealer_id: number | null
  delivery_info: string | null
  purchase_order_url?: string | null
  purchase_order_at?: string | null
  tax_invoice_completed_at?: string | null
  shipping_date?: string | null
  order_memo?: string | null
  /** 발주서를 올린 견적 작성자가 남긴 요청 메모. order_memo 와 다른 칸이다. */
  order_request_memo?: string | null
  order_completed_at?: string | null
  order_completed_by?: string | null
  tax_invoice_date?: string | null
  tax_invoice_requested_at?: string | null
  tax_completed_by?: string | null
  delivery_method?: string | null
  engineers?: { name: string; position: string | null }
  customers?: { company_name: string } | null
  dealer?: { company_name: string } | null
  quote_items?: { product_name: string | null; row_kind?: string | null; price_list?: { model_jp: string | null } | null }[]
}
export type Engineer = {
  engineer_id: number
  name: string
  position: string | null
  teams: string | null
  permission_level: string
  resigned_date?: string | null
  /** 견적번호를 자동으로 받을 때 쓰는 이니셜(사후 실적 입력). */
  initials?: string | null
  perm?: TeamPerm | null
}

export type SalesTarget = {
  target_id: number
  engineer_id: number | null
  year: number
  quarter: number | null
  target_amount: number | null        // 매출 목표
  order_target_amount: number | null  // 수주 목표
}


export const POSITION_ORDER: Record<string, number> = {
  '총괄': 0, '관리자': 1, '수석': 2, '책임': 3, '선임': 4, '사원': 5,
}

export const numKR = (n: number) => Math.round(n).toLocaleString('ko-KR')
export const PAGE_SIZE = 20

/** 실적 현황의 두 탭. 「실적」은 목표 대비, 「분석」은 **왜 그렇게 됐나**다. */
export const SALES_TABS = ['실적', '분석'] as const
export type SalesTab = (typeof SALES_TABS)[number]

/** 분석 탭의 실주 카드가 세는 만큼만. 포캐스트 응답에서 갈라 쓴다. */
export type LostOppRow = {
  engineer_id: number | null
  lost_at?: string | null
  lost_reason_id?: number | null
  competitor?: string | null
}

/**
 * 견적 한 줄 → **포캐스트 모듈이 보는 칸만** (2026-12-02 v2).
 *
 * 화면은 select('*') 로 읽어 칸이 훨씬 많다. 그대로 넘기면 타입이 맞지 않고(선택 칸이
 * 섞여 있다) 무엇을 보는지도 흐려진다 — lib/forecast.ts 의 ForecastQuote 가 **보는 칸**을
 * 여기 한 줄씩 적어 둔다. 없는 칸은 null 로 떨어진다(revived_at 은 DB 에 없을 수 있다).
 */
export const forecastQuoteOf = (q: Quote): ForecastQuote => ({
  quote_id: q.quote_id,
  quote_number: q.quote_number,
  status: q.status,
  quote_date: q.quote_date,
  purchase_order_at: q.purchase_order_at ?? null,
  fail_reason: q.fail_reason,
  total_supply: q.total_supply,
  category: q.category ?? null,
  form_kind: q.form_kind ?? null,
  engineer_id: q.engineer_id,
  customer_id: q.customer_id,
  dealer_id: q.dealer_id,
  opportunity_id: q.opportunity_id ?? null,
  created_at: q.created_at ?? null,
  pdf_url: q.pdf_url ?? null,
  revived_at: q.revived_at ?? null,
})
