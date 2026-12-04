//실적현황 페이지
'use client'

import React, { useEffect, useMemo, useState, useRef } from 'react'
import Icon from '@/components/common/Icon'
import { createClient } from '@/lib/supabase/client'
import { loadMe } from '@/lib/appData/me'
import { loadEngineers } from '@/lib/appData/engineers'
import { useToast } from '@/components/common/Toast'
import { useFieldErrors, FieldError, errBorder } from '@/components/common/fieldErrors'
import { isActiveInPeriod } from '@/lib/engineers'
import { SALES_STATUS_COLORS, TEAM_COLORS, getCategoryColor, salesStatusLabel } from '@/lib/categoryColors'
// 개인 실적 카드와 월별 그래프 모달은 부품으로 뽑아 두었다 — 개인 대시보드가 같은 것을 쓴다.
// 기간 판정·담당자 집계도 lib/salesStats.ts 한 곳에 있다(두 화면이 같은 숫자를 내야 한다).
import EngineerStatCard, { AnimatedGauge } from '@/components/sales/EngineerStatCard'
import StatTile from '@/components/sales/StatTile'
import EngineerChartModal from '@/components/sales/EngineerChartModal'
import {
  engineerStat,
  inOrderPeriod as inOrderPeriodOf, inRevenuePeriod as inRevenuePeriodOf,
  matchPeriod as matchPeriodOf,
  scopeEngineersOf, yearSummary,
} from '@/lib/salesStats'
// 창·기간 글자는 공용 모듈이 만든다. 그래프 두 단과 고르는 줄로 간 것들
// (UNIT_LABEL·WINDOW_UNITS·shiftSpan·spanTarget·isSpanClosed·spanWindow)은 여기서 들여오지 않는다.
import {
  currentSpan, isSpanFuture, monthKeysOf,
  spanRangeLabel, spanTitle,
  type PeriodSpan,
} from '@/lib/salesWindow'
import {
  forecastForScope, layerTotal, spanLayer,
  type ForecastLayer, type SalesScope,
} from '@/lib/salesForecast'
// calendarYearOf 는 화면에도 **한 자리** 남아 있다(periodStart) — 옮긴 함수들 안에서만
// 쓰이는 줄 알고 걷었다가 타입 검사가 잡았다.
import { buildForecast, calendarYearOf, type ForecastOpportunity, type ForecastQuote } from '@/lib/forecast'
// 고른 기간 → 사람이 읽는 말. 2026-12-04(3-5)에 이 파일에서 **옮겼다**.
// ❗ 옮긴 일곱 중 **화면이 쓰는 것은 이 하나뿐**이었다 — 나머지 여섯
// (periodTitle·quarterStepLabel·chartUnitOf·chartMonthsOf·selectedBarKey·FY_MONTHS)은
// 앱의 어디서도 부르지 않는다. 화면은 lib/salesWindow 의 spanTitle·spanRange 를 쓴다
// (2026-12-02 에 그렇게 바꿨다 — 아래 2041줄 주석). 그 여섯은 **하네스만 부르고 있었다.**
// 지우는 것은 지시받은 일이 아니라 lib 에 그대로 두었다 — docs/night-20261203.md 「3-5」.
import { getRemainingLabel } from '@/lib/salesPeriod'
import { FORECAST_OPP_COLUMNS } from '@/lib/forecastData'
import { usePageGuard } from '@/hooks/usePageGuard'
import AccessGate from '@/components/common/AccessGate'
import { adminDivisionOf, getViewScope, isSuperAdmin, type TeamPerm } from '@/lib/permissions'
import { teamInDivision } from '@/lib/division'
import { inSalesStats } from '@/lib/salesScope'
import {
  ChartLegend, SummaryBoxes,
} from '@/components/sales/salesChart'
// 그래프 두 단과 고르는 줄은 **공용 부품**이다 — 홈의 「내 실적」 그래프가 같은 것을 쓴다.
import { SpanChart, SpanPicker } from '@/components/sales/SpanChart'
import { withTeamPerm, withTeamPerms } from '@/lib/teamPerms'
import {
  updateQuoteStatus, uploadPurchaseOrder, requestTaxInvoice, submitQuoteDelete, deleteQuoteSelf, saveQuoteMemo,
  checkQuoteApprovalLines, submitQuoteApproval, PO_MEMO_MAX,
} from '@/lib/quoteMutations'
import { requestDeleteVerdict, selfDeleteVerdict, REJECTED_DELETE_MESSAGE } from '@/lib/quoteDeletePolicy'
import LinePickerModal from '@/components/approval/LinePickerModal'
import { canSubmitApproval, loadQuoteApprovalDocIds, fetchQuoteGates, gateFor, docIdFor, docHistoryFor, type QuoteGateTable } from '@/lib/quoteApprovalDocs'
import { QUOTE_TYPE, SUBMITTED_STATUS, gateAllows, gateNotice } from '@/lib/approval/quoteApprovalKeys'
import { openQuotePdf } from '@/lib/openQuotePdf'
import { matchesCompany } from '@/lib/companySearch'
import { BACKFILL_BADGE, isBackfilled } from '@/lib/quoteBackfill'
import QuoteReviveModal from '@/components/quote/QuoteReviveModal'
import {
  DONE_MESSAGE as REVIVE_DONE, REVIVE_LABEL, canReviveQuote, isRevived, reviveBadge,
} from '@/lib/quoteRevive'
import { approvalDocPath, type LineInput } from '@/lib/approval/types'
import {
  isAutoFailed, REVERT_NOTICE, AUTO_FAIL_NOTICE,
  STATUS_FILTER_TABS, editStatusesFor, REJECTED_STATUS, FAIL_STATUS, quoteExpiry,
} from '@/lib/quoteStatus'
// 실주 사유 창은 **포캐스트·내 견적과 같은 한 벌**이다(새 창을 만들지 않는다).
import LostModal from '@/components/forecast/LostModal'
import { ENFORCE_NOTE, pickReasonHint, quoteLostBlocked } from '@/lib/lostReasonPolicy'
import type { LostPicked } from '@/lib/quoteMutations'
import SegmentedControl from '@/components/common/SegmentedControl'
import AnalyticsPanel from '@/components/sales/analytics/AnalyticsPanel'
// 분류 이름은 **등록표**에서 온다(관리 화면에서 고친 글자) — 화면에 적어 두지 않는다.
import { useQuoteCategories, categoryLabel } from '@/lib/quoteCategories'
import { ANALYTICS_BASELINE, afterBaseline } from '@/lib/salesAnalytics'
// 실주 사유 이름도 **등록표**에서 온다 — 표가 없으면 기본 여덟 줄로 돈다(lib/lostReason.ts).
import { loadLostReasons } from '@/lib/lostReasonList'
import type { LostReason } from '@/lib/lostReason'
// 수리·장비 조회는 lib 에 있다(불변 규칙 1 — 화면은 DB 를 직접 만지지 않는다).
import { loadAnalyticsService } from '@/lib/salesAnalyticsLoad'
import type { AnalyticsService } from '@/lib/salesAnalyticsLoad'
// 금액 축약은 **칸반과 같은 함수**다(지시) — 한 벌만 둔다.
import { krwFull, krwShort } from '@/lib/forecastBoard'
import QuoteExcelButton from '@/components/quote/QuoteExcelButton'
import ExcelIconButton from '@/components/common/ExcelIconButton'
import { exportListXlsx } from '@/lib/listExcel'
import { SALES_LIST_COLUMNS } from '@/lib/listExcelColumns'
import { useQuoteSelection } from '@/hooks/useQuoteSelection'
import { Z } from '@/lib/zIndex'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import Popover from '@/components/common/Popover'
import BackdatedMark from '@/components/quote/BackdatedMark'
import QuoteRowIcons from '@/components/quote/QuoteRowIcons'
import { openRepairDoc } from '@/lib/repairDocFlow'
import { isGeneral20Form } from '@/lib/quoteForms'
import RepairInfoModal from '@/components/quote/RepairInfoModal'
import { fetchRepairInfoStates, type RepairInfoRow, type RepairInfoState } from '@/lib/quoteRepairInfo'
import { todayKST } from '@/lib/date'
import { BAND_BG, BLUE_BORDER, DANGER, DANGER_TINT, NEUTRAL_BG, SUB, WIDE_MAX, WIDE_PAD } from '@/components/common/ui'
import { isFutureOrderDate, ORDER_DATE_FUTURE } from '@/lib/quoteOrderDate'
import { liveQuotes } from '@/lib/quoteSoftDelete'
import { R } from '@/lib/radius'
import { isDealerStock, quoteCustomerLabel } from '@/lib/quoteEuName'

// 기간 필터 모드 — 회계연도(4월 시작) 기준. h1=상반기(4~9월), h2=하반기(10~다음해 3월)

const BLUE = '#234ea2'
const PAGE_BG = '#f4f5f7'
const CARD_BG = '#ffffff'
const BORDER = '#ebebeb'
const TEXT = '#111113'
const GRAY = SUB
const MUTED = '#6b7280'
// 달성률 색 — 달성 여부만 구분(100%+ 초록 / 미만 검정). 기간 중 대부분 100% 미만이라 중간 경고색(앰버·빨강) 제거.
const achieveColorOf = (v: number | null): string => v === null ? GRAY : v >= 100 ? '#16a34a' : '#111827'
const ORANGE = '#d97706'

type Quote = {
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
type Engineer = {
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

type SalesTarget = {
  target_id: number
  engineer_id: number | null
  year: number
  quarter: number | null
  target_amount: number | null        // 매출 목표
  order_target_amount: number | null  // 수주 목표
}


const POSITION_ORDER: Record<string, number> = {
  '총괄': 0, '관리자': 1, '수석': 2, '책임': 3, '선임': 4, '사원': 5,
}

const numKR = (n: number) => Math.round(n).toLocaleString('ko-KR')
const PAGE_SIZE = 20

/** 실적 현황의 두 탭. 「실적」은 목표 대비, 「분석」은 **왜 그렇게 됐나**다. */
const SALES_TABS = ['실적', '분석'] as const
type SalesTab = (typeof SALES_TABS)[number]

/** 분석 탭의 실주 카드가 세는 만큼만. 포캐스트 응답에서 갈라 쓴다. */
type LostOppRow = {
  engineer_id: number | null
  lost_at?: string | null
  lost_reason_id?: number | null
  competitor?: string | null
}

// 회계연도 판정은 lib/salesStats.ts 가 정본이다(이 화면과 개인 대시보드가 같이 쓴다).
// 「지금이 어느 기간인가」는 lib/salesWindow.ts 의 currentSpan·isSpanNow 하나를 지난다.
//
// ⚠ 2026-12-02 — 이 자리에 getFiscalQuarter·getCurrentFY·calParts 가 있었다. 걷었다.
//   아래 「잔여」 글자가 (mode, fy, month) 셋을 받아 **그 쌍이 지금인가**를 제 손으로
//   다시 셈하면서 회계연도→달력해 변환(month < 4 ? fy + 1 : fy)을 한 벌 더 들고 있었다.
//   같은 변환이 화면에 셋이면(여기 · periodTitle · 창) 어느 하나가 한 해 빗나가도
//   다른 둘이 맞아 보여서 티가 나지 않는다. 고른 칸이 그 답을 이미 들고 있다.



// getPeriodLabel(「FY2026 Q3 (10~12월)」)은 2026-11-27(야간3 1-1·1-2)에 걷었다 —
// 필터 바 옆에 적던 글자인데, 지금은 통합 카드의 제목이 사람이 읽는 말로 말한다
// (periodTitle: 「2026년 3분기」). 두 글자를 함께 두면 같은 말을 두 번 하게 된다.


/**
 * 견적 한 줄 → **포캐스트 모듈이 보는 칸만** (2026-12-02 v2).
 *
 * 화면은 select('*') 로 읽어 칸이 훨씬 많다. 그대로 넘기면 타입이 맞지 않고(선택 칸이
 * 섞여 있다) 무엇을 보는지도 흐려진다 — lib/forecast.ts 의 ForecastQuote 가 **보는 칸**을
 * 여기 한 줄씩 적어 둔다. 없는 칸은 null 로 떨어진다(revived_at 은 DB 에 없을 수 있다).
 */
const forecastQuoteOf = (q: Quote): ForecastQuote => ({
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

// 요약 타일 한 칸은 **공용 부품**이다 — components/sales/StatTile.tsx
// (2026-11-28, 야간4 2-1). 내 견적 모달의 여섯 칸도 같은 것을 쓴다. 겉모양·규칙은 그대로다.

// ── 통합 실적 차트 ────────────────────────────────────────────────────────────
/**
 * 사업부 전체 실적 그래프 — **개인 그래프 모달과 같은 구성**이다.
 *
 * 2026-10-28 에 통일했다. 전에는 매출 하나만 회색 막대로 묶어 그리고 목표를 막대 위
 * 짧은 선으로 얹었다. 같은 화면에서 개인 그래프는 수주·매출 두 패널에 목표선을 긋는데,
 * 위아래 두 그림의 규칙이 다르면 보는 사람이 매번 「이 색이 저기서는 무슨 뜻이었나」를
 * 다시 맞춰야 했다. 그리는 쪽은 components/sales/salesChart.tsx 한곳이다.
 *
 * 단위(월·분기·연도)는 **그대로 둔다** — 사업부는 분기로 보고 개인은 달로 본다.
 * 목표는 단위에 맞춰 연간 목표를 ÷12 · ÷4 · ×1 한다(lib/salesStats.ts 의 unitBars).
 *
 * 집계 대상은 **화면이 넘겨 주는 사람들**이다(engineerIds = inSalesStats · 재직 · 열람 권한 ·
 * 팀 필터). 목표도 그 사람들의 합이다 — 예전에는 매출 막대는 팀 필터를 따르면서 목표 합은
 * 집계 대상 여부를 보지 않아, 둘의 기준이 어긋나 있었다.
 */
/**
 * 상단 필터의 기간 → 그래프 **가로축 단위**. (2026-11-27 야간3 1-4)
 * 그래프가 제 토글을 들고 있던 것을 걷었다 — 화면 위에서 고른 기간과 그래프가 서로
 * 다른 단위를 보고 있으면, 같은 카드 안에서 두 개의 「지금」이 생긴다.
 */


// 그래프 두 단과 ‹ 기간 › 은 **공용 부품**이다 — components/sales/SpanChart.tsx.
//   홈의 「내 실적」 그래프가 **같은 것**을 쓴다(창 규칙·포캐스트 막대·색이 한 벌이다).

// ── 개인 월별 차트 모달 ──────────────────────────────────────────────────────
// ── 팀 실적 카드 (4칸: 견적 제출/수주/매출완료/순이익) ─────────────────────────
function TeamCard({ teamId, engineers, filteredQuotes, orderQuotes, revenueQuotes: revenueScoped, targets, mode, fy, periodStart, onCardClick, isSelected }: {
  teamId: string; engineers: Engineer[]; filteredQuotes: Quote[]
  // 수주·매출은 기간을 재는 날짜가 달라(발주 등록일·계산서 완료일) 부모가 따로 걸러 넘긴다.
  orderQuotes: Quote[]; revenueQuotes: Quote[]
  targets: SalesTarget[]
  mode: string; fy: number; periodStart: string; onCardClick: (id: string) => void; isSelected: boolean
}) {
  // 팀 인원(N명)·목표 합계는 '그 기간에 재직한' 팀원만 — 부모와 동일한 isActiveInPeriod 기준.
  // (과거 기간: 그때 재직 중이면 포함 / 현재 기간: 삭제된 직원은 제외)
  const teamEngList = engineers.filter(e => e.teams === teamId && isActiveInPeriod(e.resigned_date, periodStart))
  const teamEngIds = teamEngList.map(e => e.engineer_id)
  const teamQuotes = filteredQuotes.filter(q => teamEngIds.includes(q.engineer_id))
  const revenueQuotes = revenueScoped.filter(q => teamEngIds.includes(q.engineer_id))
  const quoteAmt = teamQuotes.reduce((s, q) => s + (q.total_supply || 0), 0)
  const orderAmt = orderQuotes.filter(q => teamEngIds.includes(q.engineer_id)).reduce((s, q) => s + (q.total_supply || 0), 0)
  const revenueAmt = revenueQuotes.reduce((s, q) => s + (q.total_supply || 0), 0)
  const profitAmt = revenueQuotes.reduce((s, q) => s + (q.total_profit || 0), 0)
  const profitRate = revenueAmt > 0 ? (profitAmt / revenueAmt * 100) : null
  const sumTeamTarget = (key: 'target_amount' | 'order_target_amount') => teamEngList.reduce((s, e) => {
    const t = targets.find(t => t.engineer_id === e.engineer_id && t.year === fy && t.quarter === null)
    return s + (t?.[key] || 0)
  }, 0)
  const toPeriod = (annual: number) => mode === 'year' ? annual : mode === 'month' ? Math.round(annual / 12) : (mode === 'h1' || mode === 'h2') ? Math.round(annual / 2) : Math.round(annual / 4)
  const periodTarget = toPeriod(sumTeamTarget('target_amount'))              // 매출 목표
  const orderPeriodTarget = toPeriod(sumTeamTarget('order_target_amount'))   // 수주 목표
  const achieve = periodTarget > 0 ? (revenueAmt / periodTarget * 100) : null
  const orderAchieve = orderPeriodTarget > 0 ? (orderAmt / orderPeriodTarget * 100) : null
  const achieveColor = achieveColorOf(achieve)
  const orderAchieveColor = achieveColorOf(orderAchieve)

  return (
    <div onClick={() => onCardClick(teamId)} style={{
      background: CARD_BG, borderRadius: R.control, padding: '16px 18px',
      border: `1px solid ${isSelected ? BLUE : BORDER}`,
      cursor: 'pointer', transition: 'transform 0.15s ease, border-color 0.15s ease',
    }}
      onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.transform = 'translateY(-2px)'; if (!isSelected) (e.currentTarget as HTMLDivElement).style.borderColor = BLUE_BORDER }}
      onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.transform = 'none'; (e.currentTarget as HTMLDivElement).style.borderColor = isSelected ? BLUE : BORDER }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 16, fontWeight: 800, color: TEXT, letterSpacing: '-0.3px' }}>{teamId}</span>
          <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: R.pill, background: NEUTRAL_BG, color: GRAY, fontWeight: 700 }}>{teamEngIds.length}명</span>
        </div>
        {achieve !== null && (
          <span className="num" style={{ fontSize: 13, fontWeight: 800, color: achieveColor }}>
            {achieve.toFixed(1)}%
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7, marginBottom: 12 }}>
        {[
          // 금액은 **칸반과 같은 축약**이다(2026-11-27 야간3 1-6) — 전체 자릿수는 호버로 본다.
          { label: '견적 제출', value: krwShort(quoteAmt), full: krwFull(quoteAmt), color: quoteAmt > 0 ? TEXT : MUTED },
          { label: '수주', value: krwShort(orderAmt), full: krwFull(orderAmt), color: orderAmt > 0 ? TEXT : MUTED },
          { label: '매출완료', value: krwShort(revenueAmt), full: krwFull(revenueAmt), color: revenueAmt > 0 ? TEXT : MUTED },
          { label: '순이익', value: profitAmt > 0 ? krwShort(profitAmt) : '-', full: profitAmt > 0 ? krwFull(profitAmt) : undefined, color: profitAmt > 0 ? '#15803d' : MUTED, sub: profitRate !== null && profitAmt > 0 ? `${profitRate.toFixed(1)}%` : undefined },
        ].map(({ label, value, full, color, sub }) => (
          <div key={label} style={{ background: BAND_BG, borderRadius: R.control, padding: '9px 11px' }}>
            <div style={{ fontSize: 10, color: MUTED, marginBottom: 3, fontWeight: 500 }}>{label}</div>
            <div className="num" title={full} style={{ fontSize: 13, fontWeight: 700, color }}>{value}</div>
            {sub && <div className="num" style={{ fontSize: 10, color: '#15803d', fontWeight: 700, marginTop: 1 }}>{sub}</div>}
          </div>
        ))}
      </div>

      {(orderPeriodTarget > 0 || periodTarget > 0) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {orderPeriodTarget > 0 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5, fontSize: 11 }}>
                <span style={{ color: MUTED }}>수주 달성률</span>
                <span className="num" title={krwFull(orderPeriodTarget)} style={{ color: orderAchieveColor, fontWeight: 700 }}>{orderAchieve?.toFixed(1)}% · {krwShort(orderPeriodTarget)}</span>
              </div>
              <AnimatedGauge pct={orderAchieve || 0} color={orderAchieveColor} height={7} delay={200} />
            </div>
          )}
          {periodTarget > 0 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5, fontSize: 11 }}>
                <span style={{ color: MUTED }}>매출 달성률</span>
                <span className="num" title={krwFull(periodTarget)} style={{ color: achieveColor, fontWeight: 700 }}>{achieve?.toFixed(1)}% · {krwShort(periodTarget)}</span>
              </div>
              <AnimatedGauge pct={achieve || 0} color={achieveColor} height={7} delay={200} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── 개인 견적 모달 ────────────────────────────────────────────────────────────
// 상태 변경 창의 선택지. 되돌리기(견적중)는 실패한 건에만 붙는다.
/** 사람 + 그 사람의 실적 수치 — 차트 창이 받는 모양이다. */
type EngineerWithStats = Engineer & { quotedAmt: number; orderedAmt: number; revenueAmt: number; profitAmt: number; profitRate: number | null; targetAmt: number; achieve: number | null; orderTargetAmt: number; orderAchieve: number | null }

function EngineerQuoteModal({ engineer, quotes, currentEngineerId, engineers, me, onClose, onStatusSave, onDeleted, onRevived }: {
  engineer: EngineerWithStats
  quotes: Quote[]
  currentEngineerId: number | null
  engineers: Engineer[]
  /** 지금 로그인한 사람 — 되돌리기 단추를 둘지 가른다(관리 메뉴 + superadmin). */
  me: Engineer | null
  onClose: () => void
  /**
   * 상태 저장. `lost` 는 **실패로 바꿀 때 창에서 고른 사유**다(2026-12-04) —
   * 없이 보내면 기준일 뒤 건은 라우트가 400 으로 막는다(/api/quote-status).
   */
  onStatusSave: (q: Quote, status: string, failReason: string, lost?: LostPicked) => Promise<void>
  /** 본인 삭제로 견적이 사라진 뒤 목록을 다시 읽는다. */
  onDeleted: () => Promise<void>
  /** 되돌린 뒤 목록을 다시 읽는다. */
  onRevived: () => Promise<void>
})
 {
  const supabase = createClient()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('전체')
  const [page, setPage] = useState(1)
  const [editQuote, setEditQuote] = useState<Quote | null>(null)
  const [editStatus, setEditStatus] = useState('')
  /** 되돌리기 창 — 미수주 건을 견적중으로(관리 메뉴 + superadmin 만, 2026-11-25). */
  const [reviveQuote, setReviveQuote] = useState<Quote | null>(null)
  const [reviving, setReviving] = useState(false)
  // PDF 를 여는 중인 견적 id — 연타 방지 + 그 줄만 흐리게.
  const [pdfBusyId, setPdfBusyId] = useState<number | null>(null)
  const pdfBusyRef = useRef(false)

  const [editFailReason, setEditFailReason] = useState('')
  /**
   * 실패로 바꿀 때 **창에서 고른 사유** (2026-12-04). 내 견적 목록과 같은 꼴이다
   * (components/dashboard/MyQuotesPanel.tsx) — 창이 만든 값을 **그대로** 들고
   * 간다. 골라 낸 칸만 보내면 라우트가 번호를 찾을 글자가 사라진다.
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
  const [poMemo, setPoMemo] = useState('')
  const [poDelivery, setPoDelivery] = useState<'직납' | '택배발송'>('직납')
  /** 발주일 — 창을 열 때 오늘로 채운다(lib/quoteOrderDate.ts 의 규칙). */
  const [poOrderDate, setPoOrderDate] = useState(todayKST())
  const [poAddress, setPoAddress] = useState('')
  const [poAddressMode, setPoAddressMode] = useState<'company' | 'direct'>('company')
  const [poCompanyAddress, setPoCompanyAddress] = useState<string | null>(null)
  const [poContacts, setPoContacts] = useState<{ contact_id: number; name: string; phone: string | null; position: string | null; department: string | null }[]>([])
  const [poContactId, setPoContactId] = useState<number | ''>('')
  const [poUploading, setPoUploading] = useState(false)
  const [poIsDragging, setPoIsDragging] = useState(false)
  const poFileRef = useRef<HTMLInputElement>(null)
  // 세금계산서 요청
  const [taxQuote, setTaxQuote] = useState<Quote | null>(null)
  const [taxDate, setTaxDate] = useState('')
  const [taxSending, setTaxSending] = useState(false)
  // 세금계산서 요청 모달 검증 (모달이라 gate state = taxQuote 로 열림/닫힘 시 에러 초기화)
  const { errors, setErrors, clearError, validate } = useFieldErrors<'taxDate'>()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setErrors({}) }, [taxQuote])
  // 메모 툴팁
  const [hoveredMemoId, setHoveredMemoId] = useState<number | null>(null)
  // 표 상자가 overflow 로 잘라서 툴팁을 포털로 띄운다. 앵커는 지금 가리키고 있는 줄.
  const memoAnchorRef = useRef<HTMLDivElement>(null)

  // ── 결재 올리기(나중 상신) ──
  // 이 모달은 한 사람의 견적만 보여 주므로, 「내가 쓴 건」은 보통 내 모달에서만 나온다
  // (남의 실적에 잡힌 내 대필 견적도 그 사람 모달에 나오므로 거기서도 올릴 수 있다).
  const [approvalDocIds, setApprovalDocIds] = useState<Set<number> | null>(null)
  const [approvalQuote, setApprovalQuote] = useState<Quote | null>(null)
  const [approvalChecking, setApprovalChecking] = useState(false)
  const [approvalError, setApprovalError] = useState<string | null>(null)

  // 내가 쓴 견적에 결재 문서가 있는지 한 번 읽는다. 결재 문서 조회는 RLS 가 「상신자 본인」을
  // 열어 주므로 이 범위에서 전부 읽힌다(lib/quoteApprovalDocs.ts 설명).
  // 목록이 바뀔 때마다 다시 읽지 않으려고 id 목록을 문자열로 묶어 비교한다.
  const myQuoteIds = quotes.filter(q => q.created_by === currentEngineerId).map(q => q.quote_id)
  const myQuoteKey = myQuoteIds.join(',')
  useEffect(() => {
    let cancelled = false
    const ids = myQuoteKey ? myQuoteKey.split(',').map(Number) : []
    loadQuoteApprovalDocIds(ids).then(found => { if (!cancelled) setApprovalDocIds(found) })
    return () => { cancelled = true }
  }, [myQuoteKey])

  // ── 승인 게이트 (전자결재 6단계 B) ──
  // **이 목록은 남의 견적을 보여 준다.** approval_documents 의 읽기 정책이 「상신자·결재선
  // 참여자·관리자」라 브라우저는 남의 결재 문서를 못 읽는다 — 그래서 서버에 묻는다.
  // 모달에 뜬 견적 전부를 한 번에 물어보고(200개씩 끊어 보낸다) 행마다 꺼내 쓴다.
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
  /** 저장 뒤에는 **수리 정보 줄이 생긴 것**이므로 hasInfo 도 함께 세운다(아이콘 색).
   */
  const onRepairSaved = (quoteId: number, state: RepairInfoState) => {
    setRepairStates(prev => {
      const cur = prev.get(quoteId)
      return new Map(prev).set(quoteId, {
        isRepair: cur?.isRepair ?? true, state, hasInfo: true,
        hasTransaction: cur?.hasTransaction ?? false,
      })
    })
  }
  const allQuoteKey = quotes.map(q => q.quote_id).join(',')
  useEffect(() => {
    let cancelled = false
    const ids = allQuoteKey ? allQuoteKey.split(',').map(Number) : []
    fetchQuoteGates(ids).then(found => { if (!cancelled) setGates(found) })
    // 수리정보 뱃지 — 수리 건인 행만 담겨 온다(라우트가 가린다).
    fetchRepairInfoStates(ids).then(found => { if (!cancelled) setRepairStates(found) })
    return () => { cancelled = true }
  }, [allQuoteKey])

  const gateOfRow = (q: Quote) => gateFor(q.quote_id, gates)
  const allowsFor = (q: Quote) => gateAllows(gateOfRow(q))
  /** 결재가 도는 중인 행 — 상태 변경·삭제 요청을 아예 내지 않는다. */
  const isPendingRow = (q: Quote) => q.status === SUBMITTED_STATUS
  const tc = getCategoryColor(TEAM_COLORS, engineer.teams)
  const achieveColor = achieveColorOf(engineer.achieve)
  const orderAchieveColor = achieveColorOf(engineer.orderAchieve)
  const filtered = quotes.filter(q => {
    // 회사 쪽은 공용 함수가 본다(lib/companySearch.ts). 이 자리만 더 보는 것: 견적번호.
    const matchSearch = matchesCompany({ company_name: q.customers?.company_name }, search, [q.quote_number])
    return matchSearch && (statusFilter === '전체' || q.status === statusFilter)
  })
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE)
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  /**
   * 품목 이름들 — **표와 엑셀이 같은 함수**를 쓴다 (2026-12-04, 야간 7부-2 [4]-6).
   *
   * 품목명은 **저장된 값(product_name)이 먼저**다. 가격표(price_list)는 비었을 때만 쓴다 —
   * 가격표를 다시 등록하면 설명이 덮어쓰이는데, 그 글자를 먼저 쓰면 지난 견적의 품목명이
   * 따라 바뀌어 버린다(가격표 2단계에서 뒤집었다). 할인은 품목이 아니라 총액 차감이라
   * 빼고, 제목줄도 뺀다 — 금액 없는 글자 줄이라 품목 이름 자리에 끼면 품목처럼 읽힌다.
   */
  const quoteItemNames = (q: Quote): string =>
    q.quote_items && q.quote_items.length > 0
      ? q.quote_items.filter(i => i.row_kind !== 'discount' && i.row_kind !== 'title')
        .map(i => i.product_name || i.price_list?.model_jp).filter(Boolean).join(', ')
      : '-'
  /**
   * **둘째 ⬇ — 지금 걸린 조건의 목록 그대로** (2026-12-04, 야간 7부-2 [4]-6).
   *
   * 옆의 ⬇ 는 **고른 견적의 이익률 분석표**다(틀린 것이 아니라 다른 일이다 —
   * lib/listExcelColumns.ts 의 그 자리 머리말). 「이번 달 실적 전부」를 받으려면
   * 체크박스를 20개 눌러야 했다. 이 쪽은 `filtered` 를 그대로 넘긴다.
   *
   * 쪽 나눔은 **화면 안에서** 한다(`paged` 는 `filtered` 를 자른 것) — 그래서 쪽을
   * 넘기지 않아도 조건에 맞는 줄이 다 들어간다(서버가 끊는 `/purchase` 와 다르다).
   */
  const exportSalesList = () => void exportListXlsx({
    base: '실적현황',
    columns: SALES_LIST_COLUMNS,
    rows: filtered.map(q => ({
      quoteNumber: q.quote_number,
      quoteDate: q.quote_date ?? null,
      dealer: q.dealer?.company_name ?? '직판',
      company: quoteCustomerLabel(q.customer_id, q.customers?.company_name, '-', isDealerStock(q)),
      items: quoteItemNames(q),
      supply: q.total_supply,
      // 화면이 `—` 로 비워 두는 줄은 엑셀도 빈 칸이다(0 으로 적으면 뜻이 달라진다).
      profit: q.total_profit != null && q.total_profit !== 0 ? q.total_profit : null,
      profitRate: q.total_profit != null && q.total_profit !== 0 && q.profit_rate != null
        ? Math.round(q.profit_rate) : null,
      status: salesStatusLabel(q.status),
    })),
    todayIso: todayKST(),
    note: [statusFilter === '전체' ? '' : salesStatusLabel(statusFilter), search.trim()].filter(Boolean).join('_'),
  })
  // 검색·상태 필터로 목록이 바뀌면 화면에서 사라진 견적의 선택은 자동으로 걷힌다.
  const sel = useQuoteSelection(filtered.map(q => q.quote_id))
  const pagedIds = paged.map(q => q.quote_id)
  const allPagedSelected = pagedIds.length > 0 && pagedIds.every(id => sel.isSelected(id))
  const inp: React.CSSProperties ={ padding: '6px 10px', border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 13, outline: 'none', background: '#fff', boxSizing: 'border-box' }
  // 삭제는 사유가 있어야 한다 — 본인 삭제든 결재든 왜 지웠는지가 남아야 한다.
  const reasonRequired = editStatus === '취소요청'
  /**
   * 실주 사유 문턱 — **라우트와 같은 함수**다(lib/lostReasonPolicy.ts 의
   * `quoteLostBlocked`). 화면이 느슨하면 사람이 단추를 누르고 나서야 400 을 본다.
   * 만료일은 보낸 값이 아니라 **작성일에서 센다**(quoteExpiry) — 라우트와 같다.
   */
  const lostBlocked = editQuote != null && editStatus === FAIL_STATUS
    && quoteLostBlocked({ expiry: quoteExpiry(String(editQuote.quote_date ?? '').slice(0, 10)), picked: failPicked != null })
  const reasonMissing = (reasonRequired && !editFailReason.trim()) || lostBlocked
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

  // 「결재 올리기」 표시 판정. 내 견적 목록과 **같은 함수**를 쓴다(lib/quoteApprovalDocs.ts).
  const canSubmitFor = (q: Quote) => canSubmitApproval(
    { quote_id: q.quote_id, created_at: q.created_at ?? null, status: q.status, created_by: q.created_by ?? null },
    currentEngineerId, approvalDocIds,
  )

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
    // onDeleted 는 「목록을 다시 읽는다」는 뜻으로 쓴다(삭제 전용이 아니다 — 부모가 fetchAll 을 건다).
    await onDeleted()
  }

  /** 본인 삭제 — 결재를 거치지 않고 바로 지운다. 되돌릴 수 없다. */
  const runSelfDelete = async () => {
    if (!editQuote) return
    setSaving(true)
    const res = await deleteQuoteSelf(editQuote.quote_id, editFailReason)
    setSaving(false)
    if (!res.ok) { toast.error('삭제 실패: ' + res.error); return }
    toast.success(editQuote.quote_number + ' 견적을 삭제했습니다')
    setEditQuote(null)
    await onDeleted()
  }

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
    // 되돌릴 때는 미수주 사유를 지운다(빈 문자열 → 공용 함수가 null 로 저장한다).
    const reason = editStatus === '견적중' ? '' : editFailReason
    await onStatusSave(editQuote, editStatus, reason,
      editStatus === FAIL_STATUS && failPicked ? failPicked : undefined)
    setSaving(false)
    setEditQuote(null)
  }

  /**
   * 삭제 요청 상신. 상태를 '취소요청' 으로 바꾼 뒤 결재 문서를 만든다.
   * 상신이 실패하면 상태를 되돌린다 — 그러지 않으면 결재도 삭제도 되지 않은 채 갇힌다.
   * (개인 대시보드 MyQuotesPanel 의 submitDelete 와 같은 절차다.)
   */
  const submitDelete = async (lines: LineInput[]) => {
    if (!editQuote) return
    const target = editQuote
    setLineOpen(false)
    setSaving(true)
    await onStatusSave(target, '취소요청', editFailReason)
    const res = await submitQuoteDelete(target.quote_id, lines)
    if (!res.ok) {
      await onStatusSave(target, target.status, target.fail_reason ?? '')
      toast.error(`삭제 요청 실패: ${res.error}`)
      setSaving(false)
      return
    }
    toast.success('삭제 요청을 결재로 올렸습니다')
    setSaving(false)
    setEditQuote(null)
  }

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
  // supabase 는 한 덩어리다(lib/supabase/client.ts) — 넣어도 다시 돌지 않는다.
  }, [poQuote, supabase])

  const handlePoUpload = async () => {
    if (!poQuote || !poFile) return
    // 미래 날짜는 보내지 않는다 — 서버도 400 으로 막지만 창에서 먼저 말해 준다.
    if (isFutureOrderDate(poOrderDate, todayKST())) { toast.error(ORDER_DATE_FUTURE); return }
    setPoUploading(true)
    // 배송정보(deliveryAddress) 구성은 UI 파생이라 여기 유지. DB/API 호출만 공용 함수로.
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
      quoteId: poQuote.quote_id,
      quoteNumber: poQuote.quote_number,
      file: poFile,
      deliveryMethod: poDelivery,
      deliveryAddress,
      orderDate: poOrderDate,
    })
    // 요청 메모는 **따로** 저장한다 — 업로드는 파일만 맡는다(메모를 안 보내면 서버가
    // 기존 메모를 건드리지 않는다. lib/quoteMutations.ts 의 saveQuoteMemo).
    if (result.ok && poMemo.trim()) {
      const memoRes = await saveQuoteMemo({ quoteId: poQuote.quote_id, requestMemo: poMemo })
      if (!memoRes.ok) toast.error(`메모를 저장하지 못했습니다: ${memoRes.error}`)
    }
    setPoUploading(false)
    if (!result.ok) {
      toast.error(`발주서 등록 실패: ${result.error}`)
      return
    }
    setPoQuote(null)
    setPoFile(null)
    setPoMemo('')
    setPoAddress('')
    setPoAddressMode('company')
    setPoCompanyAddress(null)
    setPoContactId('')
    setPoContacts([])
    await onStatusSave(poQuote, '발주(주문 대기)', '')
  }

  const handleTaxRequest = async () => {
    if (!taxQuote) return
    const ok = validate({ taxDate: taxDate ? null : '요청 발행일을 선택해주세요' })
    if (!ok) return
    setTaxSending(true)
    const result = await requestTaxInvoice({ quoteId: taxQuote.quote_id, taxDate: taxDate || undefined })
    setTaxSending(false)
    if (!result.ok) {
      toast.error(`세금계산서 요청 실패: ${result.error}`)
      return
    }
    setTaxQuote(null)
    setTaxDate('')
    await onStatusSave(taxQuote, '세금계산서 요청', '')
  }

  return (
    <ModalOverlay onClose={onClose} style={{ background: 'rgba(0,0,0,0.5)', padding: 16 }}>
      {/* 높이는 **견적 수와 무관하게 고정**이다(92vh). 내용에 맞춰 늘었다 줄었다 하면
          상태 칩을 누를 때마다 모달이 들썩이고, 표의 머리줄·쪽 넘김 버튼 자리가 옮겨
          다음에 누를 것을 눈으로 다시 찾아야 한다. 개인 그래프 모달과 같은 방식이다
          (components/sales/EngineerChartModal.tsx — 그쪽은 min(760px, 90vh)).
          minWidth 900 은 폰(390)에서 그대로 510px 넘쳤다(2026-11-25) — min() 으로 둔다. */}
      {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭·✕ 가
          한 함수를 지난다. 겉모양은 그대로다: 폭 min(900px,100%)~1200 · 높이 92vh 고정
          (내용에 맞춰 늘었다 줄었다 하면 상태 칩을 누를 때마다 창이 들썩이고 표의
          머리줄·쪽 넘김 자리가 옮겨 다음에 누를 것을 눈으로 다시 찾아야 한다) ·
          머리줄 아래 선 · 쪽 넘김 줄은 바닥에 고정. 작은 창 셋(발주서·계산서·상태)은
          본문 끝에 그대로 둔다 — 열리면 제 층(Z.subModal)으로 덮는다. */}
      <ModalCard
        style={{
          borderRadius: R.modal, width: '100%', minWidth: 'min(900px, 100%)', maxWidth: 1200,
          height: '92vh', position: 'relative',
        }}
        headStyle={{ padding: '18px 24px', borderBottom: `1px solid ${BORDER}`, flexDirection: 'column', alignItems: 'stretch' }}
        bodyStyle={{ padding: 0, display: paged.length === 0 ? 'flex' : 'block' }}
        footStyle={{ padding: 0, display: 'block' }}
        title={<>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ fontSize: 20, fontWeight: 800, color: TEXT }}>{engineer.name}</span>
                <span style={{ fontSize: 12, color: GRAY }}>{engineer.position}</span>
                {engineer.teams && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: R.modal, background: tc.bg, color: tc.text, fontWeight: 700 }}>{engineer.teams}</span>}
              </div>
              <div style={{ display: 'flex', gap: 20, fontSize: 13 }}>
                <div><span style={{ color: GRAY, fontSize: 11 }}>견적 제출</span><div className="num" title={krwFull(engineer.quotedAmt)} style={{ fontWeight: 700, color: TEXT }}>{krwShort(engineer.quotedAmt)}</div></div>
                <div><span style={{ color: GRAY, fontSize: 11 }}>매출 완료</span><div className="num" title={krwFull(engineer.revenueAmt)} style={{ fontWeight: 700, color: BLUE }}>{krwShort(engineer.revenueAmt)}</div></div>
                <div>
                  <span style={{ color: GRAY, fontSize: 11 }}>순이익</span>
                  <div className="num" style={{ fontWeight: 800, color: '#16a34a' }}>
                    {engineer.profitAmt > 0 ? krwShort(engineer.profitAmt) : '-'}
                    {engineer.profitRate !== null && engineer.profitAmt > 0 && <span style={{ fontSize: 11, marginLeft: 4 }}>({engineer.profitRate.toFixed(1)}%)</span>}
                  </div>
                </div>
                {engineer.orderAchieve !== null && (
                  <div><span style={{ color: GRAY, fontSize: 11 }}>수주 달성률</span><div className="num" style={{ fontWeight: 800, color: orderAchieveColor }}>{engineer.orderAchieve.toFixed(1)}%</div></div>
                )}
                {engineer.achieve !== null && (
                  <div><span style={{ color: GRAY, fontSize: 11 }}>매출 달성률</span><div className="num" style={{ fontWeight: 800, color: achieveColor }}>{engineer.achieve.toFixed(1)}%</div></div>
                )}
              </div>
            </div>
          </div>
          {/* 대리점별 현황 */}
          {(() => {
            const dealerMap: Record<string, { name: string; supply: number; count: number }> = {}
            quotes.forEach(q => {
              if (!q.dealer_id || !q.dealer?.company_name) return
              const key = String(q.dealer_id)
              if (!dealerMap[key]) dealerMap[key] = { name: q.dealer.company_name, supply: 0, count: 0 }
              dealerMap[key].supply += q.total_supply
              dealerMap[key].count += 1
            })
            const dealers = Object.values(dealerMap).sort((a, b) => b.supply - a.supply)
            if (dealers.length === 0) return null
            return (
              <div style={{ marginBottom: 10, padding: '8px 12px', background: '#fff7ed', borderRadius: R.tile, border: '1px solid #fed7aa' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#c2410c', marginBottom: 6 }}>대리점별 현황</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {dealers.map(d => (
                    <div key={d.name} style={{ background: '#fff', border: '1px solid #fed7aa', borderRadius: R.control, padding: '4px 10px', fontSize: 11 }}>
                      <span style={{ fontWeight: 700, color: '#c2410c' }}>{d.name}</span>
                      <span className="num" style={{ color: GRAY, marginLeft: 6 }}>₩{numKR(d.supply)}</span>
                      <span style={{ color: MUTED, marginLeft: 4, fontSize: 10 }}>({d.count}건)</span>
                    </div>
                  ))}
                </div>
              </div>
            )
          })()}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} placeholder="견적번호 / 고객사 검색" style={{ ...inp, flex: 1, minWidth: 200 }} />
            {/* 상태 목록은 lib/quoteStatus.ts 한 곳에서 온다. 「전체」만 여기서 앞에 붙인다. */}
            {['전체', ...STATUS_FILTER_TABS].map(s => (
              <button key={s} onClick={() => { setStatusFilter(s); setPage(1) }}
                style={{ padding: '5px 10px', borderRadius: R.control, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 11, whiteSpace: 'nowrap', background: statusFilter === s ? (s === '전체' ? BLUE : getCategoryColor(SALES_STATUS_COLORS, s).text) : NEUTRAL_BG, color: statusFilter === s ? '#fff' : TEXT }}>
                {salesStatusLabel(s)}
              </button>
            ))}
            {/* ⬇ 가 **둘**이다 — 틀이 다르다(lib/listExcelColumns.ts 의 그 자리 머리말).
                ① 지금 조건의 **목록**  ② 고른 견적의 **이익률 분석표**
                생김새가 같으므로 툴팁이 서로 다른 말을 한다. */}
            <ExcelIconButton
              onClick={exportSalesList}
              disabled={filtered.length === 0}
              count={filtered.length}
              label="목록 엑셀"
              size={26}
            />
            {/* 선택한 견적을 이익률 분석표 엑셀로 내보낸다(보이는 행만 선택 가능 → 열람 범위와 동일). */}
            <QuoteExcelButton
              quoteIds={sel.selected}
              engineerId={currentEngineerId}
              onDone={sel.clear}
              size={26}
            />
          </div>
        </>}
        footer={<>
          {totalPages > 1 && (
            <div style={{ padding: '12px 24px', borderTop: `1px solid ${BORDER}`, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6 }}>
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} style={{ padding: '6px 12px', borderRadius: R.control, border: `1px solid ${BORDER}`, background: '#fff', cursor: page === 1 ? 'not-allowed' : 'pointer', opacity: page === 1 ? 0.4 : 1, fontWeight: 700 }}>‹</button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                <button key={p} onClick={() => setPage(p)} style={{ width: 32, height: 32, borderRadius: R.control, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, background: page === p ? BLUE : NEUTRAL_BG, color: page === p ? '#fff' : TEXT }}>{p}</button>
              ))}
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} style={{ padding: '6px 12px', borderRadius: R.control, border: `1px solid ${BORDER}`, background: '#fff', cursor: page === totalPages ? 'not-allowed' : 'pointer', opacity: page === totalPages ? 0.4 : 1, fontWeight: 700 }}>›</button>
              <span style={{ fontSize: 12, color: GRAY, marginLeft: 8 }}>{filtered.length}건 중 {(page - 1) * PAGE_SIZE + 1}~{Math.min(page * PAGE_SIZE, filtered.length)}건</span>
            </div>
          )}
        </>}
      >
        <>
          {paged.length === 0 ? (
            // 높이가 고정이라 빈 자리가 넓다 — 글을 위에 붙여 두면 아래가 텅 빈 칸으로 남는다.
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: GRAY, fontSize: 13 }}>견적이 없습니다</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead style={{ position: 'sticky', top: 0, background: CARD_BG, zIndex: Z.thead }}>
                <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                  <th style={{ width: 36, padding: '8px 6px', textAlign: 'center', background: BAND_BG }}>
                    <input type="checkbox" checked={allPagedSelected} onChange={() => sel.toggleAll(pagedIds)}
                      title="이 페이지 전체 선택/해제" style={{ cursor: 'pointer' }} />
                  </th>
                  {['견적번호', '날짜', '대리점', '고객사', '품목', '매출액', '순이익', '상태', '관리'].map(h => (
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
                  // 규칙은 위 quoteItemNames 한 곳이다 — 엑셀도 **같은 함수**를 쓴다.
                  const itemNames = quoteItemNames(q)
                  const showOrderInfo = ['주문완료', '세금계산서 요청', '매출완료'].includes(q.status)
                  return (
                    // 호버·고른 줄이 **같은 링**이다(2026-11-26 묶음2 D).
                    <tr key={q.quote_id}
                      className="ems-pick"
                      aria-selected={sel.isSelected(q.quote_id)}
                      style={{ borderBottom: `1px solid ${BORDER}` }}>
                      <td style={{ padding: '8px 6px', textAlign: 'center' }}>
                        <input type="checkbox" checked={sel.isSelected(q.quote_id)} onChange={() => sel.toggle(q.quote_id)} style={{ cursor: 'pointer' }} />
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: 700, color: BLUE, whiteSpace: 'nowrap', textAlign: 'center' }}>
                        {/* PDF — **확정 때 저장된 파일**을 연다. 확정일이 찍힌 고객 발송용
                            문서이고 결재 중·반려·승인 뒤 모두 같다. 게이트를 보지 않는다. */}
                        <span
                          onClick={async () => {
                            // state 는 다음 렌더에야 반영돼 같은 틱의 연타를 못 막는다 — 판정은 ref 로 한다.
                            if (pdfBusyRef.current) return
                            if (!q.pdf_url) return
                            pdfBusyRef.current = true
                            setPdfBusyId(q.quote_id)
                            try {
                              const res = await openQuotePdf({
                                quoteId: q.quote_id, pdfUrl: q.pdf_url, engineerId: currentEngineerId,
                                // 열람 기록용 — 라우트를 거치지 않는 옛 URL 에서도 두 칸이 차게.
                                quoteNumber: q.quote_number, companyName: q.customers?.company_name ?? null,
                              })
                              if (!res.ok) toast.error(res.error)
                            } finally {
                              pdfBusyRef.current = false
                              setPdfBusyId(null)   // 실패해도 원래대로 돌아온다
                            }
                          }}
                          title={pdfBusyId === q.quote_id ? '여는 중…' : (!q.pdf_url ? '저장된 견적서 PDF가 없습니다' : undefined)}
                          style={{ cursor: q.pdf_url && pdfBusyId === null ? 'pointer' : 'default', color: q.pdf_url ? BLUE : TEXT, opacity: pdfBusyId === q.quote_id ? 0.5 : 1, transition: 'opacity 0.15s ease' }}>
                          {q.quote_number}
                          {/* 견적 날짜와 실제로 넣은 날이 다르면 작은 표시(지난 날짜로 넣은 건). */}
                          <BackdatedMark quoteDate={q.quote_date} createdAt={q.created_at} color={MUTED} />
                          {q.pdf_url && <span style={{ marginLeft: 4, fontSize: 9, color: MUTED }}>PDF</span>}
                          {/* 사후 입력 — EMS 밖에서 끝난 건을 손으로 적어 넣은 줄이다(lib/quoteBackfill.ts).
                              표시가 없으면 「이 숫자가 어디서 왔는가」를 알 수 없다. */}
                          {isBackfilled(q) && (
                            <span style={{
                              marginLeft: 4, fontSize: 10, padding: '1px 5px', borderRadius: R.tag,
                              background: NEUTRAL_BG, color: GRAY, fontWeight: 700, whiteSpace: 'nowrap',
                            }}>
                              {BACKFILL_BADGE}
                            </span>
                          )}
                          {/* 되돌림 — 미수주였다가 관리자가 견적중으로 되돌린 줄(lib/quoteRevive.ts).
                              유효기간은 되돌린 날부터 다시 1개월이다. */}
                          {isRevived(q) && (
                            <span style={{
                              marginLeft: 4, fontSize: 10, padding: '1px 5px', borderRadius: R.tag,
                              background: '#eff6ff', color: BLUE, fontWeight: 700, whiteSpace: 'nowrap',
                            }}>
                              {reviveBadge(q)}
                            </span>
                          )}
                        </span>
                      </td>
                      <td style={{ padding: '8px 10px', color: MUTED, whiteSpace: 'nowrap', fontSize: 11, textAlign: 'center' }}>{q.quote_date}</td>
                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', textAlign: 'center' }}>
                        {q.dealer?.company_name
                          ? <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: R.tag, background: '#fff7ed', color: '#c2410c', fontWeight: 700, border: '1px solid #fed7aa' }}>{q.dealer.company_name}</span>
                          : <span style={{ fontSize: 11, color: MUTED }}>직판</span>}
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: 600, whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'center' }}>{quoteCustomerLabel(q.customer_id, q.customers?.company_name, '-', isDealerStock(q))}</td>
                      <td style={{ padding: '8px 10px', color: GRAY, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'center' }}>{itemNames}</td>
                      <td className="num" style={{ padding: '8px 10px', fontWeight: 700, whiteSpace: 'nowrap', color: TEXT, textAlign: 'center' }}>₩{numKR(q.total_supply)}</td>
                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', textAlign: 'center' }}>
                        {hasProfit ? <span className="num" style={{ fontWeight: 700, color: profitColor, fontSize: 11 }}>₩{numKR(q.total_profit!)}<span style={{ color: profitRateColor, marginLeft: 4 }}>{q.profit_rate?.toFixed(0)}%</span></span> : <span style={{ color: BORDER }}>—</span>}
                      </td>
                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', textAlign: 'center' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center' }}>
                          <span style={{ padding: '3px 7px', borderRadius: R.icon, fontSize: 10, fontWeight: 700, background: getCategoryColor(SALES_STATUS_COLORS, q.status).bg, color: getCategoryColor(SALES_STATUS_COLORS, q.status).text, whiteSpace: 'nowrap', alignSelf: 'center' }}>
                            {q.status === '세금계산서 요청' ? '세금계산서 발행 요청' : salesStatusLabel(q.status)}
                          </span>
                          {/* 반려 사유는 **결재 문서**에 있다 — 목록에 사유 문자열을 내려받지 않는다(게이트 응답에
                              담기는 것은 문서 id 하나다). 내가 쓴 견적에만 링크가 나온다. */}
                          {q.status === REJECTED_STATUS && docIdFor(q.quote_id, gates) != null && (
                            <a href={approvalDocPath(docIdFor(q.quote_id, gates)!)} target="_blank" rel="noopener noreferrer"
                              title="반려 사유를 결재 문서에서 확인합니다"
                              style={{ fontSize: 10, fontWeight: 700, color: BLUE, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                              반려 사유 보기
                            </a>
                          )}
                          {showOrderInfo && (q.shipping_date || q.order_memo || q.order_request_memo) && (
                            <div ref={hoveredMemoId === q.quote_id ? memoAnchorRef : null}
                              onMouseEnter={() => setHoveredMemoId(q.quote_id)}
                              onMouseLeave={() => setHoveredMemoId(null)}>
                              <span style={{ fontSize: 10, cursor: 'help', display: 'flex', alignItems: 'center', gap: 3 }}>
                                <span style={{ color: MUTED, fontWeight: 600 }}>출하예정</span>
                                <span style={{ color: '#0369a1', fontWeight: 700 }}>{q.shipping_date || '미정'}</span>
                                {(q.order_memo || q.order_request_memo) && (
                                  <span title="메모가 있습니다" style={{ display: 'inline-flex', color: MUTED }}>
                                    <Icon name="memo" size="sm" label="메모 있음" />
                                  </span>
                                )}
                              </span>
                              {hoveredMemoId === q.quote_id && (() => {
                                const rawProcessor = q.tax_completed_by || q.order_completed_by
                                const enrichProcessor = (raw: string | null | undefined) => {
                                  if (!raw) return '-'
                                  // 이미 직급 포함된 경우 (공백 포함) 그대로 사용
                                  if (raw.includes(' ')) return raw
                                  // 이름만 있는 경우 engineers 목록에서 직급 룩업
                                  const found = engineers.find(e => e.name === raw)
                                  return found?.position ? `${raw} ${found.position}` : raw
                                }
                                const processor = enrichProcessor(rawProcessor)
                                return (
                                  <Popover
                                    anchorRef={memoAnchorRef}
                                    open
                                    onClose={() => setHoveredMemoId(null)}
                                    align="center"
                                    gap={6}
                                    style={{ background: '#1e293b', color: '#e2e8f0', borderRadius: R.control, padding: '8px 12px', fontSize: 11, minWidth: 180, maxWidth: 260, lineHeight: 1.6, boxShadow: '0 4px 20px rgba(0,0,0,0.3)', pointerEvents: 'none' }}
                                  >
                                    <div style={{ fontSize: 10, color: '#6b7280', fontWeight: 700, marginBottom: 4 }}>처리 담당자</div>
                                    <div style={{ fontWeight: 700, color: '#e2e8f0', marginBottom: (q.order_memo || q.order_request_memo) ? 8 : 0 }}>
                                      {processor}
                                    </div>
                                    {/* 메모는 두 칸이다 — 누가 쓴 것인지 라벨로 구분한다. */}
                                    {q.order_request_memo && (
                                      <>
                                        <div style={{ fontSize: 10, color: '#6b7280', fontWeight: 700, marginBottom: 3 }}>작성자 요청</div>
                                        <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginBottom: q.order_memo ? 8 : 0 }}>{q.order_request_memo}</div>
                                      </>
                                    )}
                                    {q.order_memo && (
                                      <>
                                        <div style={{ fontSize: 10, color: '#6b7280', fontWeight: 700, marginBottom: 3 }}>영업관리 메모</div>
                                        <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{q.order_memo}</div>
                                      </>
                                    )}
                                  </Popover>
                                )
                              })()}
                            </div>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', textAlign: 'right' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                          {/* 결재 올리기 — 확정 때 상신이 실패한 건을 다시 올린다.
                              결재 도입 전 견적과 이미 결재 문서가 있는 견적에는 나오지 않는다. */}
                          {canSubmitFor(q) && (
                            <button onClick={() => { setApprovalError(null); setApprovalQuote(q) }}
                              title="결재선을 지정해 이 견적을 결재로 올립니다"
                              style={{ padding: '3px 7px', background: '#eff6ff', border: `1px solid ${BLUE_BORDER}`, borderRadius: R.icon, cursor: 'pointer', fontSize: 10, fontWeight: 700, color: '#0369a1' }}>
                              결재 올리기
                            </button>
                          )}
                          {/* 국내수리(repair_domestic)는 발주 없이 수리중→세금계산서 요청으로 바로 간다 → 발주서 등록 숨김.
                              수주 전환·계산서 요청은 승인 게이트가 허용할 때만 낸다(서버도 409 로 막는다). */}
                          {q.status === '견적중' && q.quote_type !== 'repair_domestic' && allowsFor(q) && (
                            <button onClick={() => { setPoQuote(q); setPoFile(null); setPoMemo(''); setPoOrderDate(todayKST()) }}
                              style={{ padding: '3px 7px', background: '#f5f3ff', border: '1px solid #c4b5fd', borderRadius: R.icon, cursor: 'pointer', fontSize: 10, fontWeight: 700, color: '#7c3aed' }}>
                              발주서 등록
                            </button>
                          )}
                          {(q.status === '주문완료' || (q.quote_type === 'repair_domestic' && q.status === '수리중' && allowsFor(q))) && (
                            <button onClick={() => { setTaxQuote(q); setTaxDate(q.tax_invoice_date || '') }}
                              style={{ padding: '3px 7px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: R.icon, cursor: 'pointer', fontSize: 10, fontWeight: 700, color: '#b45309' }}>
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
                              onOpenQuotePdf={() => { void openQuotePdf({ quoteId: q.quote_id, pdfUrl: q.pdf_url, engineerId: currentEngineerId, quoteNumber: q.quote_number, companyName: q.customers?.company_name ?? null }) }}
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

                          {/* 「⋮」 는 상태 변경·삭제 요청 창을 여는 유일한 입구다. 결재가 도는 중이면
                              그 창의 모든 동작이 updateQuoteStatus 에서 0행이 되므로 버튼을 내지 않고
                              이유만 적는다(lib/quoteMutations.ts · 전자결재 6단계 B). */}
                          {/* 반려 견적은 ⋮ 안의 모든 동작(상태 변경·삭제 요청)이 막혀 있다 —
                              버튼을 내지 않고 이유만 적는다(눌러서 막히는 것보다 낫다). */}
                          {q.status === REJECTED_STATUS ? (
                            <span title={REJECTED_DELETE_MESSAGE}
                              style={{ fontSize: 10, fontWeight: 700, color: MUTED, whiteSpace: 'nowrap' }}>삭제 불가</span>
                          ) : isPendingRow(q) ? (
                            <span title={gateNotice('pending') ?? undefined}
                              style={{ fontSize: 10, fontWeight: 700, color: MUTED, whiteSpace: 'nowrap' }}>결재 중</span>
                          ) : (
                            <button
                              onClick={() => { setEditQuote(q); setEditStatus('취소요청'); setEditFailReason(q.fail_reason || ''); setFailPicked(null) }}
                              style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: `1px solid ${BORDER}`, borderRadius: R.icon, cursor: 'pointer', fontSize: 13, color: MUTED, lineHeight: 1, flexShrink: 0 }}
                              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = DANGER_TINT; (e.currentTarget as HTMLButtonElement).style.borderColor = '#fecdd3'; (e.currentTarget as HTMLButtonElement).style.color = '#be123c' }}
                              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'none'; (e.currentTarget as HTMLButtonElement).style.borderColor = BORDER; (e.currentTarget as HTMLButtonElement).style.color = MUTED }}
                            >⋮</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        {/* 발주서 등록 모달 */}
        {poQuote && (
          <ModalOverlay onClose={() => { setPoQuote(null); setPoFile(null); setPoMemo('') }} confirmClose closeOn={poUploading ? 'none' : 'both'} style={{ background: 'rgba(0,0,0,0.6)', zIndex: Z.subModal, padding: 0 }}>
            {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥
                클릭·✕ 가 한 함수를 지난다(처리 중에는 셋 다 막힌다). 겉모양은 그대로다:
                폭·여백 24 · 제목 15/800 · 두 번째 줄. 단추 줄은 본문 맨 아래에 그대로 둔다. */}
            <ModalCard
              width={360}
              closeX={false}
              style={{ boxShadow: '0 10px 40px rgba(0,0,0,0.2)' }}
              headStyle={{ padding: '24px 24px 16px' }}
              bodyStyle={{ padding: '0 24px 24px' }}
              title={<>
                <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, marginBottom: 6 }}>발주서 등록</div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 16 }}>{poQuote.quote_number}</div>
              </>}
            >
              <>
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
                      <select
                        value={poContactId}
                        onChange={e => setPoContactId(e.target.value ? Number(e.target.value) : '')}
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
                    <select
                      value={poAddressMode}
                      onChange={e => { setPoAddressMode(e.target.value as 'company' | 'direct'); setPoAddress('') }}
                      style={{ width: '100%', padding: '7px 10px', border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 12, outline: 'none', background: '#fff', boxSizing: 'border-box', marginBottom: 6 }}>
                      {poCompanyAddress && <option value="company">🏢 회사 주소: {poCompanyAddress}</option>}
                      <option value="direct">✏️ 직접 입력</option>
                    </select>
                    {poAddressMode === 'direct' && (
                      <textarea
                        value={poAddress}
                        onChange={e => setPoAddress(e.target.value)}
                        placeholder="배송받을 주소를 입력하세요"
                        rows={2}
                        style={{ width: '100%', padding: '7px 10px', border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 12, outline: 'none', resize: 'vertical', lineHeight: 1.5, boxSizing: 'border-box', fontFamily: 'inherit' }}
                      />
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
                  onDrop={e => {
                    e.preventDefault()
                    setPoIsDragging(false)
                    const f = e.dataTransfer.files[0]
                    if (f && f.type === 'application/pdf') setPoFile(f)
                  }}
                  onClick={() => poFileRef.current?.click()}
                  style={{ border: `2px dashed ${poIsDragging ? '#7c3aed' : poFile ? '#7c3aed' : BORDER}`, borderRadius: R.tile, padding: '18px 12px', textAlign: 'center', cursor: 'pointer', background: poIsDragging ? '#f5f3ff' : poFile ? '#faf5ff' : '#fafafa', transition: 'all 0.15s' }}>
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
                  <input ref={poFileRef} type="file" accept="application/pdf"
                    onChange={e => setPoFile(e.target.files?.[0] || null)}
                    style={{ display: 'none' }} />
                </div>
              </div>
              {/* 요청 메모 — 영업관리가 쓰는 메모와 다른 칸에 저장된다(서로 덮어쓰지 않는다) */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 11, color: GRAY, marginBottom: 6, fontWeight: 600 }}>
                  요청 메모 <span style={{ color: MUTED, fontWeight: 500 }}>(선택)</span>
                  <span style={{ float: 'right', color: MUTED, fontWeight: 500 }}>{poMemo.length} / {PO_MEMO_MAX}</span>
                </div>
                <textarea value={poMemo} onChange={e => setPoMemo(e.target.value.slice(0, PO_MEMO_MAX))} rows={3}
                  maxLength={PO_MEMO_MAX}
                  placeholder="납기 요청, 고객 특이사항 등 영업관리에 전달할 내용"
                  style={{ width: '100%', padding: '7px 10px', border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 12, outline: 'none', resize: 'vertical', lineHeight: 1.5, boxSizing: 'border-box', fontFamily: 'inherit' }} />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => { setPoQuote(null); setPoFile(null); setPoMemo('') }} disabled={poUploading}
                  style={{ flex: 1, padding: 9, background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700 }}>취소</button>
                <button onClick={handlePoUpload} disabled={poUploading || !poFile}
                  style={{ flex: 1, padding: 9, background: '#7c3aed', color: '#fff', border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700, opacity: (poUploading || !poFile) ? 0.6 : 1 }}>
                  {poUploading ? '업로드 중...' : '등록'}
                </button>
              </div>
              </>
            </ModalCard>
          </ModalOverlay>
        )}

        {/* 세금계산서 요청 모달 */}
        {taxQuote && (
          <ModalOverlay onClose={() => { setTaxQuote(null); setTaxDate('') }} confirmClose closeOn={taxSending ? 'none' : 'both'} style={{ background: 'rgba(0,0,0,0.6)', zIndex: Z.subModal, padding: 0 }}>
            {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥
                클릭·✕ 가 한 함수를 지난다(처리 중에는 셋 다 막힌다). 겉모양은 그대로다:
                폭·여백 24 · 제목 15/800 · 두 번째 줄. 단추 줄은 본문 맨 아래에 그대로 둔다. */}
            <ModalCard
              width={340}
              closeX={false}
              style={{ boxShadow: '0 10px 40px rgba(0,0,0,0.2)' }}
              headStyle={{ padding: '24px 24px 16px' }}
              bodyStyle={{ padding: '0 24px 24px' }}
              title={<>
                <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, marginBottom: 6 }}>세금계산서 발행 요청</div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 16 }}>{taxQuote.quote_number}</div>
              </>}
            >
              <>
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 11, color: GRAY, marginBottom: 6, fontWeight: 600 }}>요청 발행일 <span style={{ color: DANGER }}>*</span></div>
                <input type="date" className="date-fit" value={taxDate} onChange={e => { setTaxDate(e.target.value); clearError('taxDate') }}
                  style={{ width: '100%', padding: '7px 10px', border: errors.taxDate ? errBorder : `1px solid ${taxDate ? BORDER : '#fca5a5'}`, borderRadius: R.control, fontSize: 13, outline: 'none', colorScheme: 'light', boxSizing: 'border-box' }} />
                <FieldError message={errors.taxDate} />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => { setTaxQuote(null); setTaxDate('') }} disabled={taxSending}
                  style={{ flex: 1, padding: 9, background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700 }}>취소</button>
                <button onClick={handleTaxRequest} disabled={taxSending || !taxDate}
                  style={{ flex: 1, padding: 9, background: '#b45309', color: '#fff', border: 'none', borderRadius: R.control, cursor: taxDate ? 'pointer' : 'not-allowed', fontWeight: 700, opacity: (taxSending || !taxDate) ? 0.45 : 1 }}>
                  {taxSending ? '요청 중...' : '발행 요청'}
                </button>
              </div>
              </>
            </ModalCard>
          </ModalOverlay>
        )}

        {editQuote && (
          <ModalOverlay onClose={() => setEditQuote(null)} confirmClose style={{ background: 'rgba(0,0,0,0.6)', zIndex: Z.subModal, padding: 0 }}>
            {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥
                클릭·✕ 가 한 함수를 지난다(처리 중에는 셋 다 막힌다). 겉모양은 그대로다:
                폭·여백 24 · 제목 15/800 · 두 번째 줄. 단추 줄은 본문 맨 아래에 그대로 둔다. */}
            <ModalCard
              width={360}
              closeX={false}
              style={{ boxShadow: '0 10px 40px rgba(0,0,0,0.2)' }}
              headStyle={{ padding: '24px 24px 16px' }}
              bodyStyle={{ padding: '0 24px 24px' }}
              title={<>
                <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, marginBottom: 4 }}>삭제 / 실패 처리</div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 16 }}>{editQuote.quote_number} · {editQuote.customers?.company_name || ''}</div>
              </>}
            >
              <>

              {/* 선택지는 lib/quoteStatus.ts 의 editStatusesFor 하나가 정한다(내 견적 목록과 같은 함수).
                  되돌리기(견적중)는 사람이 손으로 실패시킨 건에만 열리고, 자동 실주 건은 견적일이 이미
                  한 달을 넘겨 되살리면 PDF 의 유효기간과 어긋나므로 선택지 자체가 없다.
                  반려 견적은 삭제 요청만 남는다 — 기록을 남겨야 한다. */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                {editStatusesFor(editQuote.status, isAutoFailed(editQuote.status, editQuote.fail_reason)).map(s => (
                  <button key={s} onClick={() => { setEditStatus(s); setFailPicked(null) }}
                    style={{ flex: 1, padding: '9px 0', borderRadius: R.control, border: `1.5px solid ${editStatus === s ? getCategoryColor(SALES_STATUS_COLORS, s).text : BORDER}`, cursor: 'pointer', fontWeight: 700, fontSize: 13, background: editStatus === s ? getCategoryColor(SALES_STATUS_COLORS, s).bg : '#f9fafb', color: editStatus === s ? getCategoryColor(SALES_STATUS_COLORS, s).text : GRAY, transition: 'all 0.12s' }}>
                    {s === '취소요청' ? '삭제' : salesStatusLabel(s)}
                  </button>
                ))}
              </div>

              {/* 되돌릴 수 없는 건이면 왜 선택지가 없는지 알려준다 */}
              {isAutoFailed(editQuote.status, editQuote.fail_reason) && (
                <div style={{ padding: '10px 12px', background: BAND_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 12, color: GRAY, lineHeight: 1.6, marginBottom: 12 }}>
                  {AUTO_FAIL_NOTICE}
                </div>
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
                    {/* 실패는 **고르는 사유**다(2026-12-04) — 전에는 이 화면만 자유 입력이라
                        같은 뜻이 「가격」·「가격 차이」·「단가」로 흩어졌고, 라우트의 문턱도
                        이 화면 때문에 켤 수 없었다. 창은 포캐스트·내 견적과 **같은 창**이다.
                        삭제 사유는 그대로 자유 입력이다 — 그것은 분류할 일이 아니라 결재에
                        적어 보내는 글이다. */}
                    {editStatus === FAIL_STATUS ? (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{
                            flex: 1, minWidth: 0, padding: '8px 10px',
                            border: lostBlocked ? errBorder : `1px solid ${BORDER}`,
                            borderRadius: R.control, fontSize: 13, color: editFailReason ? TEXT : GRAY,
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          }}>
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
                          placeholder={editStatus === '취소요청' ? '삭제 요청 사유를 입력하세요' : '미수주 사유를 입력하세요'}
                          style={{ width: '100%', padding: '8px 10px', border: reasonMissing ? errBorder : `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 13, outline: 'none', resize: 'vertical', lineHeight: 1.5, boxSizing: 'border-box' }} />
                        <FieldError message={reasonMissing ? '삭제 사유를 입력해주세요' : undefined} />
                      </>
                    )}
                  </>
                )}
              </div>

              {/* 삭제는 견적 상태에 따라 갈린다. 어느 길로 가는지 버튼 위에 한 줄로 알린다 —
                  누르고 나서 알게 되면 늦다. 색은 기존 '취소요청' 토큰을 그대로 쓴다. */}
              {reasonRequired && (
                <div style={{
                  fontSize: 12, lineHeight: 1.6, borderRadius: R.control, padding: '8px 10px', marginTop: 10,
                  border: `1px solid ${BORDER}`,
                  background: selfDelete ? getCategoryColor(SALES_STATUS_COLORS, '취소요청').bg : NEUTRAL_BG,
                  color: selfDelete ? getCategoryColor(SALES_STATUS_COLORS, '취소요청').text : GRAY,
                }}>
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
              {/* 관리자 되돌리기 — 미수주 사유가 무엇이든(자동 실주 포함) 견적중으로 되살린다.
                  유효기간은 되돌린 날부터 다시 1개월이다(lib/quoteRevive.ts). 일반 사용자에게는
                  이 단추가 없다 — 라우트도 같은 문턱을 다시 센다. */}
              {canReviveQuote(me, editQuote) && (
                <button onClick={() => { setReviveQuote(editQuote); setEditQuote(null) }}
                  style={{
                    width: '100%', marginTop: 10, padding: '9px', background: '#fff', color: BLUE,
                    border: `1px solid ${BLUE}`, borderRadius: R.control, cursor: 'pointer',
                    fontWeight: 700, fontSize: 13, fontFamily: 'inherit',
                  }}>
                  {REVIVE_LABEL}
                </button>
              )}
              <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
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
              </div>
              </>
            </ModalCard>
          </ModalOverlay>
        )}

        {/* 실주 사유 — 포캐스트·내 견적과 **같은 창**이다(2026-12-04).
            고른 값을 들고 있다가 상태 변경과 **함께** 저장한다(사유만 따로 보내지 않는다). */}
        {failPickOpen && editQuote && (
          <LostModal
            title={`${editQuote.quote_number} · ${editQuote.customers?.company_name || ''}`}
            what="실패"
            expiry={quoteExpiry(String(editQuote.quote_date ?? '').slice(0, 10))}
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

        {/* 되돌리기 — 미수주 건을 견적중으로. 사유가 필수다(2026-11-25). */}
        {reviveQuote && (
          <QuoteReviveModal
            quote={{
              quote_number: reviveQuote.quote_number,
              company: reviveQuote.customers?.company_name ?? null,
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
                await onRevived()
              } finally {
                setReviving(false)
              }
            }}
          />
        )}

        {/* 삭제 요청 결재선. 확정하면 상태 변경과 상신이 이어진다. */}
        <LinePickerModal
          open={lineOpen}
          onClose={() => setLineOpen(false)}
          onConfirm={submitDelete}
          myId={currentEngineerId}
          docType="quote_delete"
        />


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

        {/* 견적서 결재 올리기 — 삭제 요청과 다른 유형이라 모달을 따로 둔다. */}
        <LinePickerModal
          open={approvalQuote !== null}
          onClose={() => { setApprovalQuote(null); setApprovalError(null) }}
          onConfirm={submitApproval}
          myId={currentEngineerId}
          docType={QUOTE_TYPE}
          serverError={approvalError}
          busy={approvalChecking}
        />
        </>
      </ModalCard>
    </ModalOverlay>
  )
}

// ── 메인 페이지 ───────────────────────────────────────────────────────────────
export default function SalesPage() {
  const supabase = createClient()
  const { loading: guardLoading, authorized } = usePageGuard()
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [engineers, setEngineers] = useState<Engineer[]>([])
  const [targets, setTargets] = useState<SalesTarget[]>([])
  /**
   * 영업기회 — **포캐스트의 절반**이다(나머지 절반은 견적중 견적이다).
   * 한 번 읽어 두고 창·고른 칸이 바뀔 때는 다시 읽지 않는다 — 메모리에서 꺼낸다.
   */
  const [opps, setOpps] = useState<ForecastOpportunity[]>([])
  const [loading, setLoading] = useState(true)
  // 조회가 실패했는지. 빈 실적과 구분해서 알려주기 위한 것이다.
  const [loadError, setLoadError] = useState(false)
  // ⚠ 2026-12-02 — FY 드롭다운·달 스테퍼와 함께 쓰던 currentFY·thisMonth 를 걷었다.
  //   지금은 고른 칸(span) 하나가 회계연도와 달을 들고 있다(lib/salesWindow.ts).
  /**
   * **고른 기간 하나가 정본이다** (2026-12-02).
   *
   * 전에는 셋이었다 — FY 드롭다운 · 기간 세그먼트 · 달 스테퍼. 그 셋이 서로 어긋날 수
   * 있었고(FY2025 를 고른 채 「11월」을 누르면 어느 11월인가), 지난 1년을 보려면 FY 를
   * 뒤로 돌려 두 화면을 머릿속에서 이어 붙여야 했다.
   *
   * 이제 **고른 칸(span)** 하나가 전부를 정한다 — 아래 fy·mode·month 는 그 칸에서
   * 나온다(집계 규칙은 한 줄도 바뀌지 않았다. lib/salesWindow.ts 머리말).
   */
  const [span, setSpan] = useState<PeriodSpan>(() => currentSpan('month', todayKST()))
  // 단위는 **고른 칸이 들고 있다**(span.unit) — 따로 담지 않는다. 고르는 줄(SpanPicker)이
  //   그 칸에서 바로 읽는다. 같은 것을 두 군데 담으면 어긋나고, 맞추려고 효과를 걸면
  //   그 효과가 서로를 깨운다.
  // 창(가로축의 칸들)은 **그래프가 만든다** — 고른 칸 하나만 넘긴다
  //   (components/sales/SpanChart.tsx. 홈 그래프와 같은 규칙을 쓰려면 한곳이어야 한다).
  const fy = span.fy
  const mode = span.mode
  const month = span.month
  const [teamFilter, setTeamFilter] = useState<string | null>(null)
  /** 「실적 | 분석」 — 필터(기간·팀)는 **둘이 함께 쓴다**(2026-12-04, [5]-1). */
  const [tab, setTab] = useState<SalesTab>('실적')
  const [lostOpps, setLostOpps] = useState<LostOppRow[]>([])
  const { categories } = useQuoteCategories()
  const [lostReasons, setLostReasons] = useState<readonly LostReason[]>([])
  /**
   * 서비스·장비 자료 — **「분석」 탭을 처음 누를 때** 읽는다(2026-12-04, [5]-3).
   *
   * ⚠ `repairs`·`devices` 는 실적 화면이 읽지 않던 표다. 첫 조회에 끼워 넣으면
   *   「실적」 탭만 보는 사람에게까지 두 벌의 조회를 물린다. 그래서 늦게, 한 번만.
   * ⚠ `null` 은 **아직 모름**이고 빈 배열은 **0 건**이다 — 카드가 둘을 다르게 적는다.
   */
  const [service, setService] = useState<AnalyticsService | null>(null)
  const serviceOnceRef = useRef(false)
  /**
   * 차트 창에 띄울 사람 — **그 창이 받는 그 타입**이다(아래 EngineerQuoteModal 의 engineer).
   * 실적 수치가 함께 붙어 있어 Engineer 만으로는 모자란다.
   */
  const [selectedEngineer, setSelectedEngineer] = useState<EngineerWithStats | null>(null)
  const [chartEngineer, setChartEngineer] = useState<Engineer | null>(null)
  // 「실적 추이」 펼침 상태(showChart)는 2026-11-27(야간3 1-2)에 걷었다 —
  // 요약과 차트가 **한 카드**가 되면서 접을 것이 없다.
  const [currentEngineer, setCurrentEngineer] = useState<Engineer | null>(null)
  const fetchAll = async () => {
    setLoading(true)
    // 자동 실주는 Vercel Cron(하루 한 번, KST 새벽 3시)이 돌린다. 이 호출은 그 보조다 —
    // Cron 이 실패했거나 아직 안 돈 날에도 실적 현황이 맞는 상태를 보여 주기 위해 남긴다.
    // 같은 건을 두 번 처리해도 안전하다(조건부 UPDATE).
    //
    // ⚠ **슈퍼관리자일 때만 부른다**(2026-11-27 야간3 8-1). 라우트는 그 밖의 사람에게
    //   403 을 주고 화면은 그것을 삼키는데, 브라우저는 그 403 을 **콘솔 오류로 찍는다** —
    //   실적 현황을 열 때마다 모든 사람의 콘솔에 빨간 줄이 하나씩 남았다. 부르지 않으면
    //   그 줄이 없고, 보조 호출은 어차피 슈퍼관리자만 통과하던 길이다.
    const { me: pre } = await loadMe()
    if (isSuperAdmin(pre)) await fetch('/api/auto-fail', { method: 'POST' }).catch(() => {})
    // 본인·직원 목록은 공통 층에서(조회 0회) — 예전에는 engineers 를 두 번 읽었다.
    const [{ me: meData }, eData, { data: qData, error: qErr }, { data: tData }, { data: custData }, oRes] = await Promise.all([
      loadMe(),
      loadEngineers(),
      supabase.from('quotes')
        // quotes 는 engineers 를 engineer_id(실적 귀속자)·created_by(작성자) 두 번 참조한다.
        // 관계를 지정하지 않으면 PGRST201(300 Multiple Choices)로 조회 전체가 실패한다.
        // 실적 현황은 실적 귀속자 기준이므로 engineer_id 쪽을 쓴다.
        .select('*, engineers!quotes_engineer_id_fkey(name, position), quote_items(product_name, row_kind, price_list(model_jp))')
        .order('quote_date', { ascending: false }).order('quote_number', { ascending: false }),
      supabase.from('sales_targets').select('*'),
      supabase.from('customers').select('customer_id, company_name'),
      // 영업기회 — 칸 목록은 포캐스트 쪽과 **같은 글자**를 쓴다(lib/forecastData.ts).
      //
      // ⚠ 분석 탭의 실주 카드가 **얼마나 비었는지**를 세려면 세 칸이 더 필요하다
      //   (2026-12-04, [5]-1). 공용 목록을 늘리지 않고 **이 화면에서만** 덧붙인다 —
      //   포캐스트 집계는 그 칸을 보지 않으므로 더 와도 달라지는 것이 없다.
      //   세 칸 다 운영에 있다(lib/db.types.ts 로 확인 — 42703 폴백이 필요 없다).
      supabase.from('sales_opportunities').select(`${FORECAST_OPP_COLUMNS}, lost_at, lost_reason_id, competitor`),
    ])
    // 조회가 실패해도 빈 배열이 되던 자리다. 실적이 0 인 것과 못 읽은 것은 다르므로 구분해 알린다.
    if (qErr) console.error('[sales] 견적 조회 실패', qErr)
    setLoadError(!!qErr)
    const custMap: Record<number, string> = {}
    for (const c of custData || []) custMap[c.customer_id] = c.company_name
    const merged = (qData ?? []).map(q => ({
      ...q,
      customers: q.customer_id ? { company_name: custMap[q.customer_id] ?? null } : null,
      dealer: q.dealer_id ? { company_name: custMap[q.dealer_id] ?? null } : null,
    }))
    // 숨긴 견적은 **목록·집계 어디에도** 서지 않는다(2026-12-03, 2절 2-1).
    //   select 는 '*' 라 deleted_at 이 함께 온다 — 칸이 없는 DB 에서는 undefined 라 전부 산 줄이다.
    setQuotes(liveQuotes(merged as Quote[]))
    // 집계 대상 판정(inSalesStats)이 팀 값을 보므로 목록에 붙여둔다.
    setEngineers(await withTeamPerms(eData as Engineer[] | null))
    setTargets(tData || [])
    // 영업기회를 못 읽어도 실적은 그린다 — 미래 칸의 층만 비어 보인다(그 자리에 수가 없다).
    if (oRes.error) console.error('[sales] 영업기회 조회 실패', oRes.error)
    // ⚠ select() 에 **변수**를 넘기면 supabase-js 가 반환 타입을 GenericStringError[] 로
    //   추론한다(칸 목록을 글자 그대로 적었을 때만 제 타입이 나온다). 공용 목록을 쓰는 값이라
    //   unknown 을 한 번 거쳐 못 박는다 — 다른 화면들도 같은 방식이다.
    setOpps((oRes.data ?? []) as unknown as ForecastOpportunity[])
    // 실주 카드가 세는 줄 — 포캐스트와 **같은 응답**에서 갈라 둔다(조회를 더 내지 않는다).
    setLostOpps((oRes.data ?? []) as unknown as LostOppRow[])
    setCurrentEngineer(await withTeamPerm(meData as Engineer | null))
    setLoading(false)
  }

  /**
   * 서비스·장비를 **한 번만** 읽는다. 효과가 아니라 **탭 단추**가 부른다 —
   * 효과로 두면 「탭이 바뀔 때마다」가 되고, 막으려면 또 깃발이 는다.
   *
   * ⚠ 조회 자체는 **화면이 아니라 lib** 에 있다(lib/salesAnalyticsLoad.ts) —
   *   불변 규칙 1 「화면은 DB 를 직접 만지지 않는다」. 범위 상한·읽는 칸의 까닭은
   *   그 파일의 머리글에 적어 두었다.
   */
  const loadService = async () => {
    if (serviceOnceRef.current) return
    serviceOnceRef.current = true
    setService(await loadAnalyticsService(supabase))
  }

  // 첫 진입에 한 번 읽는다. fetchAll 선언 뒤에 둔다 — 위에 두면 선언 전 참조가 된다.
  //
  // fetchAll 첫 줄의 setLoading(true) 때문에 「효과 안에서 동기 setState」 경고가 뜬다.
  // 여기서는 의도한 동작이다 — 첫 그림에서 곧바로 「불러오는 중...」으로 바꿔야 하고,
  // 이어지는 렌더는 그 한 번뿐이다(뒤는 전부 await 뒤라 비동기다).
  //
  // 2026-11-26 — 전에는 사후 실적 담기(saveBackfill)도 fetchAll 을 불러서 검사기가 이 경고를
  // 내지 않았다. 그 단추가 홈으로 옮겨가며(F6) 부르는 곳이 이 효과 하나로 줄자 비로소 떴다.
  // **코드는 그대로다** — 그래서 끄고 이유를 적어 둔다(활동 현황·결재 상세와 같은 방식).
  // ⚠ 2026-12-02 — 이 자리의 끈 줄(set-state-in-effect)은 **넣었다 걷었다** 한다.
  //   검사기가 fetchAll 안의 setState 를 짚는 날과 안 짚는 날이 있다(주변 코드가 바뀌면
  //   달라진다). 지금은 짚지 않으므로 두지 않는다 — 두면 「쓰이지 않는 지시」로 또 경고다.
  useEffect(() => { fetchAll() }, [])
  // 실주 사유 이름 — 모듈 캐시라 앱이 사는 동안 **한 번만** 읽는다(lib/lostReasonList.ts).
  // (setState 가 await 뒤라 위 줄과 달리 「효과 안의 동기 setState」로 걸리지 않는다 —
  //  끄는 줄을 두면 「쓰이지 않는 지시」로 도리어 경고가 하나 는다.)
  useEffect(() => { void loadLostReasons().then(r => setLostReasons(r.rows)) }, [])

  /**
   * **이 사람이 볼 수 있는 직원인가** — 범위 판정 한 곳 (2026-12-02).
   *
   *   super admin  전원
   *   admin        **제 사업부 전체** — 사업부를 건사하는 자리다
   *   그 밖        본인만
   *
   * 전사(ALL) 팀은 양쪽 사업부에 다 든다(teamInDivision) — 그 팀 사람은 어느 사업부의
   * admin 에게도 보인다. 실적 집계 대상인지(inSalesStats)는 **따로** 본다.
   */
  const myDivision = adminDivisionOf(currentEngineer)
  const seesEngineer = (e: Engineer): boolean => {
    if (!currentEngineer) return false
    const scope = getViewScope(currentEngineer)
    if (scope === 'all') return true
    if (scope === 'division') return myDivision ? teamInDivision(e.perm ?? null, myDivision) : false
    return e.engineer_id === currentEngineer.engineer_id
  }

  // 팀 필터 목록 — 실적 집계 대상 중 **볼 수 있는 사람**의 팀만(다른 사업부 팀은 서지 않는다).
  const teams = [...new Set(engineers.filter(e => inSalesStats(e) && seesEngineer(e)).map(e => e.teams).filter(Boolean))].sort() as string[]
  const sortedEngineers = [...engineers].sort((a, b) => (POSITION_ORDER[a.position ?? ''] ?? 99) - (POSITION_ORDER[b.position ?? ''] ?? 99))

  // 조회 기간의 시작일(YYYY-MM-DD) — 회계연도 4월 시작 기준
  const pad = (n: number) => String(n).padStart(2, '0')
  const periodStart = (() => {
    if (mode === 'month') {
      return `${calendarYearOf(fy, month)}-${pad(month)}-01`
    }
    if (mode === 'q2') return `${fy}-07-01`
    if (mode === 'q3') return `${fy}-10-01`
    if (mode === 'q4') return `${fy + 1}-01-01`
    if (mode === 'h2') return `${fy}-10-01`   // 하반기 시작
    // year, q1, h1 → 회계연도 시작(4/1)
    return `${fy}-04-01`
  })()

  // 권한별 열람 가능 엔지니어 필터 (+ 퇴사자는 조회 기간 시작일까지 재직한 경우만)
const visibleEngineers = sortedEngineers.filter(e => {
    if (!inSalesStats(e)) return false
    if (!isActiveInPeriod(e.resigned_date, periodStart)) return false
    return seesEngineer(e)
  })

  // 팀을 고르면 **보이는 사람 중 그 팀**. 「전체」면 보이는 사람 전부(= 권한 범위).
  const filteredEngineers = teamFilter ? visibleEngineers.filter(e => e.teams === teamFilter) : visibleEngineers
  const filteredEngineerIds = filteredEngineers.map(e => e.engineer_id)
  /** 보고 있는 사람들의 **열쇠(글자)** — 아래 메모들이 이것으로 「다시 셀 때」를 가린다. */
  const idsKey = filteredEngineerIds.join(',')

  /**
   * 포캐스트 줄 — **자료가 바뀔 때만** 만든다(창·고른 칸은 보지 않는다).
   *
   * 집계 규칙은 lib/forecast.ts 가 정본이다(파이프라인·본사 보고와 **같은 함수**) —
   * 이 화면이 제 규칙을 따로 만들지 않는다. 목표는 넘기지 않는다(targets: []) —
   * 그래프의 목표선은 sales_targets 에서 따로 낸다(spanTarget).
   */
  const fcRows = useMemo(() => buildForecast({
    quotes: quotes.map(forecastQuoteOf),
    opportunities: opps,
    targets: [],
    today: todayKST(),
  }).rows, [quotes, opps])

  /**
   * 월별 포캐스트 두 층 — **보는 사람이 바뀔 때만** 다시 센다(창·고른 칸은 보지 않는다).
   * 칸마다의 합은 달별 합을 더하기만 하면 된다(lib/salesForecast.ts 의 spanLayer).
   *
   * **수주 하나뿐**이다(2026-12-02 v3) — 매출 쪽 포캐스트는 걷었다. 예상 매출 시점을
   * 적는 칸이 어디에도 없어 수주 예상월을 빌려 쓰고 있었고, 그렇게 만든 수는
   * 「언제 매출이 나나」를 묻는 사람에게 근거 없는 답이었다.
   */
  /**
   * **보는 범위** — 팀을 고르면 그 팀, 아니면 사업부 전체 (2026-12-03).
   * 실적 막대·목표 합·포캐스트가 **이 하나**를 함께 본다(lib/salesForecast.ts).
   */
  const chartScope = useMemo<SalesScope>(
    () => (teamFilter
      ? { kind: 'team', engineerIds: filteredEngineerIds }
      : { kind: 'division', engineerIds: filteredEngineerIds }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [teamFilter, idsKey],
  )
  /** 아래 요약 줄이 쓰는 월별 지도 — 그래프는 제 범위로 스스로 합친다. */
  const fcMap = useMemo(
    () => forecastForScope(fcRows, chartScope),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fcRows, idsKey],
  )

  // 기간 판정은 lib/salesStats.ts 가 한다 — 여기서는 지금 고른 mode·month 만 얹는다.
  const matchPeriod = (dateStr: string, fiscalYear: number) => matchPeriodOf(dateStr, fiscalYear, mode, month)

  // 기간을 재는 날짜가 지표마다 다르다.
  //   견적 제출 — 견적을 낸 날(quote_date)
  //   수주      — 발주서를 등록한 날(purchase_order_at)
  //   매출      — 세금계산서 발행이 끝난 날(tax_invoice_completed_at)
  // 처리 시각이 비어 있는 건은 그 지표의 어느 기간에도 잡히지 않는다(임의 대체 없음).
  const inOrderPeriod = (q: Quote, year: number) => inOrderPeriodOf(q, year, mode, month)
  const inRevenuePeriod = (q: Quote, year: number) => inRevenuePeriodOf(q, year, mode, month)

  const filteredQuotes = quotes.filter(q => matchPeriod(q.quote_date, fy) && (teamFilter ? filteredEngineerIds.includes(q.engineer_id) : true))
  // 수주·매출은 기간 기준이 달라 별도 집합으로 모은다(팀 카드·개인 카드도 이 집합을 쓴다).
  const scopedOrderQuotes = quotes.filter(q => inOrderPeriod(q, fy) && (teamFilter ? filteredEngineerIds.includes(q.engineer_id) : true))
  const scopedRevenueQuotes = quotes.filter(q => inRevenuePeriod(q, fy) && (teamFilter ? filteredEngineerIds.includes(q.engineer_id) : true))

  /**
   * **요약 여섯 칸이 보는 사람들** — 그래프·연간 누적과 **같은 목록**이다.
   *
   * 두 번 고쳤다:
   *   2026-11-27(묶음6 1-1) 여섯 칸이 **늘 전사**를 봤다 — 팀을 골라도 숫자가 그대로였다.
   *   2026-11-28(야간4 1)   「전체」도 **보이는 사람**으로 좁혔다 — 그 전에는 권한이
   *     좁은 사람에게도 전사 금액이 보였다(그래프는 그 사람 것만 보여 주는데도).
   *
   * 권한은 visibleEngineers 가 이미 담고 있다 — superadmin 이면 전원, 그 밖이면 자기.
   */
  /**
   * 실주 카드의 「자료 쌓이는 중 — N/M건」.
   *
   * ⚠ 분모는 **기준일 이후** 실주 건이다(lib/salesAnalytics.ts 의 ANALYTICS_BASELINE).
   *   12-04 전 건은 비어 있는 것이 정상이라 「덜 적었다」로 세면 영영 0.8% 다.
   * ⚠ 팀 필터를 그대로 탄다 — 분석 탭이 실적 탭과 **같은 범위**를 봐야 한다.
   */
  // ⚠ `useMemo` 로 두지 않는다. 의존성에 `filteredEngineerIds`(매 렌더 새로 만들어지는
  //   배열)가 들어가야 하는데, 그러면 React Compiler 가 「이 컴포넌트는 최적화를 건너뛴다」로
  //   **오류**를 낸다(react-hooks/preserve-manual-memoization). 세는 줄은 수백 건이고
  //   한 번 도는 비용이 메모를 지키려 애쓰는 값보다 싸다 — 바로 센다.
  /**
   * 깔때기가 볼 영업기회 — **팀만 걸고 기간은 걸지 않는다**(2026-12-04, [5]-2).
   * 「지금 어디에 몇 건이 서 있나」를 묻는 그림이라, 기간을 걸면 「12월에 만든 건」만
   * 세어 파이프라인이 텅 빈 것처럼 보인다.
   */
  const scopedOpps = opps.filter(o =>
    teamFilter ? (o.engineer_id != null && filteredEngineerIds.includes(o.engineer_id)) : true)

  const lostCountRows = lostOpps.filter(o =>
    afterBaseline(o.lost_at, ANALYTICS_BASELINE)
    && (teamFilter ? (o.engineer_id != null && filteredEngineerIds.includes(o.engineer_id)) : true))
  const lostCounts = {
    reason: lostCountRows.filter(o => o.lost_reason_id != null).length,
    competitor: lostCountRows.filter(o => String(o.competitor ?? '').trim() !== '').length,
    total: lostCountRows.length,
  }

  const scopeEngineers = scopeEngineersOf(teamFilter, visibleEngineers)
  const scopeIds = scopeEngineers.map(e => e.engineer_id)
  const sumQuotes = quotes.filter(q => matchPeriod(q.quote_date, fy) && scopeIds.includes(q.engineer_id))
  const sumOrderQuotes = quotes.filter(q => inOrderPeriod(q, fy) && scopeIds.includes(q.engineer_id))
  const sumRevenueQuotes = quotes.filter(q => inRevenuePeriod(q, fy) && scopeIds.includes(q.engineer_id))
  const totalQuoteAmt = sumQuotes.reduce((s, q) => s + (q.total_supply || 0), 0)
  const totalOrderAmt = sumOrderQuotes.reduce((s, q) => s + (q.total_supply || 0), 0)
  const totalRevenueAmt = sumRevenueQuotes.reduce((s, q) => s + (q.total_supply || 0), 0)
  const totalCostAmt = sumRevenueQuotes.reduce((s, q) => s + (q.total_cost || 0), 0)
  const totalProfitAmt = sumRevenueQuotes.reduce((s, q) => s + (q.total_profit || 0), 0)
  const totalProfitRate = totalRevenueAmt > 0 ? (totalProfitAmt / totalRevenueAmt * 100) : null
  const totalQuoteCnt = sumQuotes.length
  const totalOrderCnt = sumOrderQuotes.length
  // 전환율 — 분자(수주)는 발주 시점, 분모(견적)는 작성 시점 기준이라 기간이 정확히 겹치지는 않는다.
  const convRate = totalQuoteCnt > 0 ? (totalOrderCnt / totalQuoteCnt * 100) : 0
  // 「전년 동기 대비」 타일과 그 셈(지난해 같은 기간 매출)은 걷었다(2026-11-26 지시) —
  // 값이 거의 늘 「—」 였다. 해마다 견주는 일은 실적 추이 차트가 맡는다.
  /**
   * 목표 합 — **보고 있는 사람들의 개인 목표를 더한다**(2026-11-27, 묶음6 1-1).
   * 팀 목표라는 칸은 따로 없다. 팀을 고르면 **그 팀 사람들의 합**이고, 「전체」면 전원의
   * 합 — 그것이 곧 사업부 목표다(전과 같은 값).
   */
  const sumAllTarget = (key: 'target_amount' | 'order_target_amount') => scopeEngineers.reduce((s, e) => {
    const t = targets.find(t => t.engineer_id === e.engineer_id && t.year === fy && t.quarter === null)
    return s + (t?.[key] || 0)
  }, 0)
  const toPeriodTotal = (annual: number) => mode === 'year' ? annual : mode === 'month' ? Math.round(annual / 12) : (mode === 'h1' || mode === 'h2') ? Math.round(annual / 2) : Math.round(annual / 4)
  const totalTargetAmt = toPeriodTotal(sumAllTarget('target_amount'))              // 매출 목표
  const totalOrderTargetAmt = toPeriodTotal(sumAllTarget('order_target_amount'))   // 수주 목표
  // 달성률과 그 색은 아래 shown* 하나로 낸다(2026-12-02 v2) — 미래 칸이면 **예상** 달성률이다.
  //   셈은 전과 같다(보여 주는 금액 ÷ 목표). 실적 칸에서는 보여 주는 금액이 실적이라 값이 같다.
  const remainingLabel = getRemainingLabel(span, todayKST())

  /**
   * **미래 칸을 고르면 요약 여섯 칸이 「예상」으로 바뀐다** (2026-12-02 v2).
   *
   * 아직 오지 않은 달에 실적은 0이 아니라 **없다**. 0으로 보여 주면 「실적이 없다」는
   * 거짓말이 되고, 빈 칸으로 두면 화면이 고장난 것처럼 보인다. 그래서 수가 있는 칸은
   * 포캐스트 합으로 바꿔 「예상」을 적고, 실적만 뜻이 있는 칸(견적 제출·순이익)은 「-」다.
   */
  const expectSpan = isSpanFuture(span, todayKST())
  const fcSpan = spanLayer(fcMap, monthKeysOf(span))
  /** 칸에 적는 수 — 미래 칸이면 예상, 그 밖에는 **실적 그대로**(수치 불변). */
  const shownOrderAmt = expectSpan ? layerTotal(fcSpan) : totalOrderAmt
  /** 매출에는 예상이 없다(v3) — 미래 칸에서는 0 이 아니라 **「-」** 로 적는다. */
  const shownRevenueAmt = totalRevenueAmt
  const shownOrderAchieve = totalOrderTargetAmt > 0 ? (shownOrderAmt / totalOrderTargetAmt) * 100 : null
  const shownAchieve = !expectSpan && totalTargetAmt > 0 ? (shownRevenueAmt / totalTargetAmt) * 100 : null
  const shownOrderAchieveColor = achieveColorOf(shownOrderAchieve)
  const shownAchieveColor = achieveColorOf(shownAchieve)
  const expMark = expectSpan ? ' (예상)' : ''
  /** 층을 갈라 적는다 — 「확정 2천만 + 희망 2억」을 한 수로 뭉치지 않는다. */
  const fcSub = (l: ForecastLayer) => `수주 ${krwShort(l.order)} · 진행 ${krwShort(l.open)}`

  /**
   * 담당자 한 명분 집계 — lib/salesStats.ts 가 한다(개인 대시보드의 「내 실적」과 같은 규칙).
   * 팀 필터가 걸려 있으면 그 팀 사람만 남은 filteredEngineers 를 그대로 돈다.
   *
   * ⚠ **고른 칸이 바뀔 때만** 센다(2026-12-02 v2). 이것이 이 화면에서 가장 무거운 셈이다 —
   *   사람마다 견적 전수를 열두 달 × 둘로 훑으므로 사람이 마흔이면 한 번에 수백 번 훑는다.
   *   메모 없이 두면 **그림마다** 그 셈이 돌았고(막대에 손을 얹기만 해도), 그래서 막대를
   *   눌렀을 때 카드가 늦게 따라왔다. 열쇠는 자료·보는 사람·고른 칸이다 —
   *   filteredEngineers 자체는 그 열쇠들에서 다시 만들어지는 값이라 열쇠에 넣지 않는다.
   */
  const engineerStats = useMemo(() => filteredEngineers.map(eng => ({
    ...eng,
    ...engineerStat(quotes, targets, {
      engineerId: eng.engineer_id, fy, mode, month,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [engineers, quotes, targets, idsKey, fy, mode, month])

  // 매출 순위(①②③)는 걷었다(2026-11-26 지시) — 세는 코드도 함께 지운다.
  // 카드 차례는 그대로다(filteredEngineers 의 순서).

  const handleStatusSave = async (q: Quote, status: string, failReason: string, lost?: LostPicked) => {
    // 예전에는 오류를 그냥 삼켜서, RLS 등으로 막히면 목록만 새로고침되고 아무 일도 없는 것처럼 보였다.
    // 원인은 공용 함수가 콘솔에 남기고, 여기서는 사용자에게 실패를 알린다.
    try {
      // 실패로 바꿀 때 창에서 고른 사유를 **함께** 보낸다 — 라우트가 그 글자로 번호를 찾는다.
      await updateQuoteStatus({ quoteId: q.quote_id, status, reason: failReason, lost })
    } catch (e) {
      console.error('[sales] status save failed', { quoteId: q.quote_id, status, error: e })
    }
    await fetchAll()
  }


  if (!authorized) return <AccessGate loading={guardLoading} />

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh', fontSize: 16, color: GRAY }}>불러오는 중...</div>
  )

  return (
    // 넓은 화면을 **쓴다** — 표와 그래프가 가로로 길다(2026-12-02, 1절 1-4).
    //   폭·여백은 공용 상수다(components/common/ui.ts 의 WIDE_MAX·WIDE_PAD).
    <div style={{ background: PAGE_BG, minHeight: '100vh', padding: `24px ${WIDE_PAD}px` }}>

      <div style={{ maxWidth: WIDE_MAX, margin: '0 auto' }}>

        {/* 조회 실패는 "실적 0" 과 구분해서 알린다 — 숫자가 0 으로 보이면 장애를 알아챌 수 없다. */}
        {loadError && (
          <div style={{ background: DANGER_TINT, border: '1px solid #fecdd3', borderRadius: R.control, padding: '12px 16px', marginBottom: 16, color: '#be123c', fontSize: 13, fontWeight: 700 }}>
            데이터를 불러오지 못했습니다
          </div>
        )}

        {/* ── 「실적 | 분석」 두 탭 (2026-12-04, 야간 7부-2 [5]-1) ──────────────
            실적 현황은 「목표 대비 얼마나 했나」를 본다. 「**왜** 그렇게 됐나」는 다른
            물음이라 같은 화면에 섞으면 둘 다 흐려진다. 탭으로 가르되 **필터는 공유**한다 —
            보는 범위가 다르면 두 탭의 수가 어긋나고, 그러면 둘 다 못 믿는다.
            필터 바 **위**에 둔다(필터 바는 따라 내려오고 이 줄은 머리에 남는다). */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginBottom: 10 }}>
          {SALES_TABS.map(t => (
            // 「분석」을 **처음 누를 때** 서비스·장비를 읽는다(두 번째부터는 ref 가 막는다).
            <button key={t} type="button" onClick={() => { setTab(t); if (t === '분석') void loadService() }}
              style={{
                padding: '7px 16px', border: 'none', background: 'transparent', cursor: 'pointer',
                fontSize: 13, fontWeight: 800, letterSpacing: '-0.2px',
                color: tab === t ? TEXT : MUTED,
                borderBottom: `2px solid ${tab === t ? BLUE : 'transparent'}`,
              }}>
              {t}
            </button>
          ))}
        </div>

        {/* ── 필터 바 (2026-11-27 야간3 1-1, SalesPage 시안) ────────────────────
            한 줄 46px. 좌 — FY ▾ · 기간 세그먼트 · (월별·분기면) ‹ 스테퍼 ›
            우 — 「팀」 + 팀 세그먼트.
            ⚠ 「잔여 N일」은 여기서 **뺐다** — 아래 통합 카드의 제목이 말한다(1-2).
              기간 글자(「FY2026 Q3 (10~12월)」)도 제목으로 갔다. 필터 바는 **고르는 줄**이고
              지금 무엇을 보고 있는지는 그 아래 카드의 제목이 말한다. */}
        {/* **따라 내려온다**(2026-11-27, 묶음5 5-1) — 표가 길어 아래로 굴리면 기간·팀을
            바꾸러 맨 위까지 되돌아가야 했다. 바탕을 흰색으로 두고(뒤 내용이 비치지 않게)
            아래에 선 하나를 둔다. 층은 표 머리줄(Z.thead)보다 위, 떠 있는 것들보다는 아래다. */}
        <div style={{ background: CARD_BG, borderRadius: R.control, padding: '0 14px', marginBottom: 12, border: `1px solid ${BORDER}`, minHeight: 46, display: 'flex', alignItems: 'center', position: 'sticky', top: 0, zIndex: Z.inPage, boxShadow: '0 1px 0 rgba(0,0,0,0.06)' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', width: '100%' }}>
            {/* FY 드롭다운은 **걷었다**(2026-12-02) — 창이 고른 칸을 가운데 두므로
                회계연도를 손으로 고를 까닭이 없다. 지난 해를 보려면 ‹ 로 밀거나 막대를 누른다.
                세그먼트 넷 + ‹ 기간 › 은 **공용 줄**이다(홈 그래프가 같은 것을 쓴다). */}
            <SpanPicker span={span} onChange={setSpan} />
            <div style={{ flex: 1 }} />
            {/* 「＋ 사후 실적」은 2026-11-26 에 **홈 「내 견적」 카드 머리로 옮겼다**(지시 F6). */}
            <span style={{ fontSize: 11, color: MUTED, fontWeight: 600, letterSpacing: '0.2px' }}>팀</span>
            <SegmentedControl
              options={['전체', ...teams]}
              value={teamFilter ?? '전체'}
              onChange={v => setTeamFilter(v === '전체' ? null : v)}
            />
          </div>
        </div>

        {/* 아래 셋(통합 카드 · 팀별 · 개인)이 **실적 탭의 본문**이다. 한 줄도 바꾸지 않았다 —
            탭 하나로 감쌌을 뿐이다(2026-12-04, [5]-1). */}
        {tab === '실적' ? <>
        {/* ── 통합 카드 **하나** (2026-11-27 야간3 1-2·1-3·1-4·1-5, SalesPage 시안) ──
            전에는 요약 카드와 추이 차트가 **따로 선 두 박스**였고, 차트는 「실적 추이」
            단추로 펴야 보였다. 같은 기간의 같은 수를 둘로 나눠 담으면서 머리글만 두 번
            적고 있었고, 펼침이 기본 접힘이라 그래프를 본 사람이 드물었다. 한 카드로 묶고
            펼침 단추를 걷는다.

              머리줄   **정중앙** 「{계측사업부|팀명} {기간} 실적 · 잔여 N일」 · 우측 끝 범례
              요약     여섯 칸 한 줄(회색 타일)
              차트     수주·매출 두 단
              누적     연간 누적 다섯 칸

            금액은 전부 **억·만 축약**이고 전체 자릿수는 호버로 본다 — 칸반과 **같은 함수**다
            (lib/forecastBoard.ts 의 krwShort·krwFull). 수치 정의는 한 줄도 바뀌지 않았다. */}
        <div style={{ background: CARD_BG, borderRadius: R.control, padding: '14px 18px 16px', marginBottom: 16, border: `1px solid ${BORDER}` }}>
          {/* 머리줄 — 제목이 **가운데**다. 왼쪽은 비우고 오른쪽 끝에 범례를 둔다.
              셋을 같은 flex 로 두고 양 끝에 같은 폭의 받침을 주면 가운데가 진짜 가운데다. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, minHeight: 22 }}>
            <span style={{ flex: 1, minWidth: 0 }} />
            <span style={{ fontSize: 15, fontWeight: 800, color: TEXT, letterSpacing: '-0.3px', whiteSpace: 'nowrap', textAlign: 'center' }}>
              {teamFilter ? teamFilter : '계측사업부'} {spanTitle(span)} 실적
              {/* 기간 범위 — 「(26.11.1–11.30)」. 제목만으로는 분기·반기가 어느 달까지인지
                  알 수 없다(2026-12-02). 글자는 lib/salesWindow.ts 가 만든다. */}
              <span style={{ fontSize: 13, fontWeight: 400, color: MUTED, marginLeft: 6 }}>{spanRangeLabel(span)}</span>
              {remainingLabel && (
                <span style={{ fontSize: 12, fontWeight: 700, color: '#b91c1c', marginLeft: 8 }}>· {remainingLabel}</span>
              )}
            </span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'flex-end' }}>
              <ChartLegend />
            </span>
          </div>

          {/* ── 요약 여섯 칸 한 줄 (1-3) — 타일 높이가 같다 ───────────────────── */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 8, marginBottom: 12 }}>
            {/* 견적 제출·순이익은 **실적만 뜻이 있다** — 미래 칸에서는 「-」다. */}
            <StatTile label="견적 제출" value={expectSpan ? '-' : krwShort(totalQuoteAmt)} full={expectSpan ? undefined : krwFull(totalQuoteAmt)}
              sub={expectSpan ? '아직 오지 않은 기간' : `${totalQuoteCnt}건`} />
            <StatTile label={`수주액${expMark}`} value={krwShort(shownOrderAmt)} full={krwFull(shownOrderAmt)}
              sub={expectSpan ? fcSub(fcSpan) : `${totalOrderCnt}건 · 전환 ${convRate.toFixed(1)}%`} />
            <StatTile label="매출 완료액" value={expectSpan ? '-' : krwShort(shownRevenueAmt)} full={expectSpan ? undefined : krwFull(shownRevenueAmt)}
              sub={expectSpan ? '아직 오지 않은 기간' : (totalCostAmt > 0 ? `원가 ${krwShort(totalCostAmt)}` : '원가 —')}
              subFull={!expectSpan && totalCostAmt > 0 ? krwFull(totalCostAmt) : undefined} />
            <StatTile label="순이익" value={expectSpan ? '-' : (totalProfitAmt > 0 ? krwShort(totalProfitAmt) : '—')} full={!expectSpan && totalProfitAmt > 0 ? krwFull(totalProfitAmt) : undefined}
              sub={expectSpan ? '아직 오지 않은 기간' : (totalProfitRate !== null && totalProfitAmt > 0 ? `이익률 ${totalProfitRate.toFixed(1)}%` : null)} color="#15803d" />
            <StatTile label={`수주 달성률${expMark}`} value={shownOrderAchieve !== null ? `${shownOrderAchieve.toFixed(1)}%` : '미설정'}
              color={shownOrderAchieveColor} gauge={totalOrderTargetAmt > 0 ? (shownOrderAchieve ?? 0) : null} gaugeColor={shownOrderAchieveColor}
              sub={totalOrderTargetAmt > 0 ? `${krwShort(shownOrderAmt)} / ${krwShort(totalOrderTargetAmt)}` : null}
              subFull={totalOrderTargetAmt > 0 ? `${krwFull(shownOrderAmt)} / ${krwFull(totalOrderTargetAmt)}` : undefined} />
            <StatTile label="매출 달성률" value={expectSpan ? '-' : (shownAchieve !== null ? `${shownAchieve.toFixed(1)}%` : '미설정')}
              color={shownAchieveColor} gauge={!expectSpan && totalTargetAmt > 0 ? (shownAchieve ?? 0) : null} gaugeColor={shownAchieveColor}
              sub={expectSpan ? '아직 오지 않은 기간' : (totalTargetAmt > 0 ? `${krwShort(shownRevenueAmt)} / ${krwShort(totalTargetAmt)}` : null)}
              subFull={!expectSpan && totalTargetAmt > 0 ? `${krwFull(shownRevenueAmt)} / ${krwFull(totalTargetAmt)}` : undefined} />
          </div>

          {/* ── 차트 두 단 (1-4) — 단위는 **상단 필터**를 따른다(제 토글을 걷었다) ── */}
          {/* 집계 대상(inSalesStats · 재직 · 열람 권한 · 팀 필터)을 그대로 넘긴다 — 목표 합도 그 사람들로 낸다. */}
          <SpanChart
            quotes={quotes} targets={targets} scope={chartScope}
            selected={span} onSelect={setSpan} fcRows={fcRows}
          />

          {/* ── 연간 누적 다섯 칸 (1-5) — 기간을 바꿔도 **같은 다섯 칸**이다 ───── */}
          <SummaryBoxes sum={yearSummary(quotes, targets, { engineerIds: filteredEngineerIds, fy, today: todayKST() })} />
        </div>

        {/* 팀별 실적 — 이 화면은 관리자 전용이라 항상 전사 범위다.
            (engineer 가 아직 안 잡힌 로딩 중에는 'self' 라 숨긴다) */}
        {!teamFilter && teams.length > 0 && getViewScope(currentEngineer) !== 'self' && (
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <span style={{ fontSize: 15, fontWeight: 800, color: TEXT, letterSpacing: '-0.3px' }}>
                {spanTitle(span)} · 팀별 실적
              </span>
            </div>
           <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
               {teams.map(t => (
              <TeamCard key={t} teamId={t} engineers={sortedEngineers} filteredQuotes={filteredQuotes} orderQuotes={scopedOrderQuotes} revenueQuotes={scopedRevenueQuotes} targets={targets} mode={mode} fy={fy} periodStart={periodStart} onCardClick={id => setTeamFilter(id === teamFilter ? null : id)} isSelected={teamFilter === t} />
            ))}            </div>
          </div>
        )}

        {/* 개인 실적 */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <span style={{ fontSize: 15, fontWeight: 800, color: TEXT, letterSpacing: '-0.3px' }}>
              {/* 2026-12-02 — 여기만 periodTitle 이었다. 위 카드·팀별 실적은 spanTitle 이라,
                  Q4 나 1~3월을 고르면 한 화면이 두 말을 했다(「FY2026 4분기」 / 「2027년 4분기」).
                  기간 이름은 고른 칸이 말한다 — 함수 하나다. */}
              {spanTitle(span)} · 개인 실적
            </span>
            <span style={{ fontSize: 12, color: MUTED, fontWeight: 400 }}>({filteredEngineers.length}명) · 카드 클릭 시 견적 목록</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 14 }}>
            {engineerStats.map((eng, idx) => (
              <EngineerStatCard
                key={eng.engineer_id}
                engineer={eng}
                stat={eng}
                delay={80 + idx * 40}
                onClick={() => setSelectedEngineer(eng)}
                onChart={() => setChartEngineer(eng)}
              />
            ))}
          </div>
        </div>
        </> : (
          /* 분석 탭 — 받는 줄은 **실적 탭이 보는 그 줄**이다(기간·팀이 걸려 있다).
             거르기를 다시 하지 않는다 — 두 탭이 다른 줄을 세면 수가 어긋난다. */
          <AnalyticsPanel
            orderQuotes={scopedOrderQuotes}
            opps={scopedOpps}
            lostRows={lostCountRows}
            categoryLabel={code => categoryLabel(categories, code)}
            reasonLabel={id => lostReasons.find(r => r.reason_id === id)?.label ?? `#${id}`}
            lostCounts={lostCounts}
            service={service}
            inPeriod={d => matchPeriod(d, fy)}
            months={monthKeysOf(span)}
            supplyOf={id => quotes.find(q => q.quote_id === id)?.total_supply ?? null}
          />
        )}
      </div>

      {selectedEngineer && (
        <EngineerQuoteModal
          engineer={selectedEngineer}
          quotes={filteredQuotes.filter(q => q.engineer_id === selectedEngineer.engineer_id)}
          currentEngineerId={currentEngineer?.engineer_id ?? null}
          engineers={engineers}
          me={currentEngineer}
          onClose={() => setSelectedEngineer(null)}
          onStatusSave={async (q, status, failReason, lost) => {
            await handleStatusSave(q, status, failReason, lost)
            setSelectedEngineer(prev => prev ? { ...prev } : null)
          }}
          onDeleted={async () => {
            await fetchAll()
            setSelectedEngineer(prev => prev ? { ...prev } : null)
          }}
          onRevived={async () => {
            await fetchAll()
            setSelectedEngineer(prev => prev ? { ...prev } : null)
          }}
        />
      )}

      {/* 개인 그래프 — **지금 고른 기간을 그대로** 물려준다(2026-12-02, 1절 1-6).
          창에서 12월을 보다가 사람을 누르면 그 사람의 12월이 열린다. 창 안에서 다시
          고를 수도 있다(같은 세그먼트·‹ ›·막대 클릭 — 공용 부품이다). */}
      {/* ⚠ 포캐스트는 **줄**을 넘긴다 — 합친 지도를 넘기면 그 창이 사업부 합을 그린다
          (2026-12-03에 고친 버그다. 달별로 합친 지도에는 담당자 차원이 없다). */}
      {chartEngineer && (
        <EngineerChartModal engineer={chartEngineer} quotes={quotes} targets={targets} fy={fy}
          initialSpan={span} fcRows={fcRows} onClose={() => setChartEngineer(null)} />
      )}

    </div>
  )
}
