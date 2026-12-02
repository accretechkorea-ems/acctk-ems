'use client'

// 개인 대시보드의 작은 카드들 — 포캐스트 · 알림 · 결재 대기.
// 「내 견적」은 파일이 따로 있다(큰 모달이 붙어 있어 길다).
//
// 카드는 **자기 자료만** 본다. 숫자 규칙은 lib/homeCards.ts, 조회는 useDashboardCards 가 맡고
// 여기서는 그리기만 한다 — 그래야 한 카드가 실패해도 다른 카드가 멀쩡히 뜬다.
//
// 알림·결재 둘만 예외다. 사이드바 배지가 **같은 자료**를 쓰므로 조회를 앱 당 한 벌로 모았고
// (lib/appData/notifications.ts·approvalInbox.ts), 두 카드는 그 스토어를 직접 본다.

import { useMemo, useState } from 'react'
import DashCard from './DashCard'
import { CountList, CountTotal, type CountRow } from '@/components/common/CountList'
import EngineerStatCard, { type StatCardEngineer } from '@/components/sales/EngineerStatCard'
import EngineerChartModal from '@/components/sales/EngineerChartModal'
import { engineerStat, type StatQuote, type StatTarget } from '@/lib/salesStats'
import { countByKey, stageBars, type CardOpportunity } from '@/lib/homeCards'
// 포캐스트 막대 — 집계 규칙은 파이프라인·실적 현황과 **같은 함수**다(새로 만들지 않는다).
import { buildForecast, type ForecastOpportunity, type ForecastQuote } from '@/lib/forecast'
import { forecastByMonth } from '@/lib/salesForecast'
import { todayKST } from '@/lib/date'
import type { CardQuote } from '@/lib/homeCards'
import { DOC_TYPE_DOT_COLORS, NOTI_GROUP_DOT_COLORS, STAGE_DOT_COLORS, dotColorOf } from '@/lib/categoryColors'
import { DOC_TYPE_KEYS, docTypeOf } from '@/lib/approval/docTypes'
import { NOTI_GROUPS, notiGroupOf } from '@/lib/notificationGroups'
import { useNotificationStore } from '@/lib/appData/notifications'
import { useApprovalInbox } from '@/lib/appData/approvalInbox'
import type { Slot } from '@/hooks/dashboard/useDashboardCards'

const TEXT = '#111827'

// ── 내 실적 ─────────────────────────────────────────────────────────────────

/**
 * 홈의 견적·영업기회 줄 → **포캐스트 모듈이 보는 칸만**.
 *
 * 홈은 카드 넷에 필요한 칸만 읽는다(조회를 가볍게 두려고). 포캐스트 줄을 만들 때
 * 없는 칸은 null 로 떨어뜨린다 — 그 칸들은 달·층 판정에 쓰이지 않는다
 * (분류·대리점·PDF 는 포캐스트 화면의 표가 쓰는 값이다).
 */
const homeForecastQuote = (q: StatQuote & Partial<CardQuote>): ForecastQuote => ({
  quote_id: Number(q.quote_id ?? 0),
  quote_number: null,
  status: q.status ?? null,
  quote_date: q.quote_date ?? null,
  purchase_order_at: q.purchase_order_at ?? null,
  fail_reason: q.fail_reason ?? null,
  total_supply: q.total_supply ?? null,
  category: null,
  form_kind: null,
  engineer_id: q.engineer_id ?? null,
  customer_id: null,
  dealer_id: null,
  opportunity_id: q.opportunity_id ?? null,
  created_at: null,
  pdf_url: null,
})

const homeForecastOpp = (o: CardOpportunity): ForecastOpportunity => ({
  opportunity_id: o.opportunity_id,
  stage: o.stage,
  expected_close: o.expected_close ?? null,
  expected_amount: o.expected_amount,
  engineer_id: o.engineer_id,
  customer_id: null,
  closed_at: o.closed_at,
  created_at: o.created_at,
  updated_at: null,
})

/**
 * 본인 한 명분 실적 — **실적 현황의 개인 카드 그대로**다(부품을 함께 쓴다).
 *
 * 카드 껍데기(DashCard)를 두르지 않는다. 두르면 테두리 안에 테두리, 제목 아래 또 제목이
 * 들어가 카드가 두 겹이 됐다. 이 부품이 곧 격자 카드다 — 머리줄만 title 로 갈아 끼운다
 * (실적 현황은 이름·직급·팀, 홈은 「내 실적 · FY2026」). 껍데기는 **못 읽었을 때만** 쓴다.
 *
 * 다른 것은 누를 때뿐이다: 실적 현황은 견적 목록으로 가지만, 홈은 카드 어디를 눌러도
 * **월별 매출 그래프**가 바로 열린다(견적 목록은 옆의 「내 견적」 카드가 맡는다).
 *
 * 카드는 **회계연도 전체**를 본다 — 홈에서 먼저 보고 싶은 것은 올해 성적이다.
 * 눌러서 여는 그래프에서는 기간을 고를 수 있다(2026-12-02) — 실적 현황과 **같은 부품**이라
 * 세그먼트 넷·‹ ›·막대 클릭·창 규칙·포캐스트 막대가 한 벌이다.
 */
export function MyStatCard({ engineer, quotes, targets, opportunities, fy, loading, error }: {
  engineer: StatCardEngineer
  quotes: StatQuote[]
  targets: StatTarget[]
  /**
   * 내 영업기회 — 그래프 **미래 칸의 포캐스트 막대**를 만든다(2026-12-02).
   * 주지 않으면 미래 칸이 빈다(카드 숫자는 영향을 받지 않는다).
   */
  opportunities?: CardOpportunity[]
  fy: number
  loading: boolean
  error: boolean
}) {
  const [chartOpen, setChartOpen] = useState(false)
  /**
   * 내 담당 **포캐스트 월별 두 층** — 집계 규칙은 lib/forecast.ts(파이프라인·실적 현황과
   * 같은 함수)이고, 층을 가르는 규칙은 lib/salesForecast.ts 다. 여기서 새로 만들지 않는다.
   * 창을 만지는 동안 다시 세지 않도록 자료가 바뀔 때만 만든다.
   */
  const fcMap = useMemo(() => forecastByMonth(buildForecast({
    quotes: quotes.map(homeForecastQuote),
    opportunities: (opportunities ?? []).map(homeForecastOpp),
    targets: [],
    today: todayKST(),
  }).rows, { engineerIds: [engineer.engineer_id] }), [quotes, opportunities, engineer.engineer_id])
  const stat = engineerStat(quotes, targets, { engineerId: engineer.engineer_id, fy, mode: 'year', month: 1 })
  // 숫자를 못 읽었을 때만 껍데기를 쓴다 — 0 원과 「못 읽었다」는 전혀 다른 일이다.
  if (loading || error) return <DashCard title={`내 실적 · FY${fy}`} loading={loading} error={error}>{null}</DashCard>
  return (
    <>
      <EngineerStatCard
        engineer={engineer}
        stat={stat}
        // 내 카드라 이름은 군더더기다. 자리에 카드 제목을 넣는다(오른쪽 달성률 % 는 그대로).
        title={<span style={{ fontSize: 14, fontWeight: 700, color: TEXT }}>내 실적 · FY{fy}</span>}
        compact
        delay={80}
        onClick={() => setChartOpen(true)}
      />
      {chartOpen && (
        <EngineerChartModal
          engineer={engineer}
          quotes={quotes}
          targets={targets}
          fy={fy}
          fcMap={fcMap}
          onClose={() => setChartOpen(false)}
        />
      )}
    </>
  )
}

// ── 포캐스트 ────────────────────────────────────────────────────────────────

/**
 * 내 포캐스트를 **단계별 건수**로. 줄·카드 모두 포캐스트 화면으로 간다.
 *
 * 금액 막대는 뺐다 — 다섯 카드가 같은 틀(점·이름·건수·합계)을 쓰기로 했고, 금액은
 * 포캐스트 화면과 엑셀이 제대로 보여 준다. 카드에서 알고 싶은 것은 「몇 건이 떠 있는가」다.
 */
export function ForecastCard({ slot, onOpen }: { slot: Slot<CardOpportunity[]>; onOpen: () => void }) {
  const bars = stageBars(slot.data)
  const rows: CountRow[] = bars
    .filter(b => b.count > 0)
    .map(b => ({ key: b.stage, label: b.stage, count: b.count, color: dotColorOf(STAGE_DOT_COLORS, b.stage), onClick: onOpen }))
  return (
    <DashCard title="포캐스트" onClick={onOpen} loading={slot.loading} error={slot.error} errorMessage={slot.message}>
      <CountList rows={rows} emptyText="진행 중인 포캐스트가 없습니다" fitHeight />
      <CountTotal total={bars.reduce((s, b) => s + b.count, 0)} />
    </DashCard>
  )
}

// ── 알림 ────────────────────────────────────────────────────────────────────

/**
 * 안 읽은 알림을 **종류별 건수**로. 묶음은 알림 화면과 같은 규칙이다(lib/notificationGroups.ts).
 *
 * 예전에는 최근 다섯 건의 제목을 늘어놓았다. 제목은 카드 폭에서 거의 잘리고, 어차피 눌러
 * 알림 화면으로 가야 읽을 수 있었다 — 카드에서 알고 싶은 것은 「어떤 알림이 몇 건 밀렸는가」다.
 * 줄·카드 모두 알림 화면으로 간다.
 */
export function NotificationCard({ engineerId, onOpenAll }: {
  engineerId: number | null
  onOpenAll: () => void
}) {
  // 사이드바 배지와 **같은 스토어**다(조회는 둘이 합쳐 한 번).
  const { notifications, unreadCount, loading, error } = useNotificationStore(engineerId)
  const unread = notifications.filter(n => !n.is_read)
  const rows: CountRow[] = countByKey(unread, n => notiGroupOf(n.type ?? ''), NOTI_GROUPS)
    .map(c => ({ key: c.key, label: c.key, count: c.count, color: dotColorOf(NOTI_GROUP_DOT_COLORS, c.key), onClick: onOpenAll }))
  return (
    <DashCard title="알림" onClick={onOpenAll} loading={loading} error={!!error} errorMessage={error ?? undefined}>
      <CountList rows={rows} emptyText="읽지 않은 알림이 없습니다" fitHeight />
      <CountTotal total={unreadCount} />
    </DashCard>
  )
}

// ── 결재 대기 ───────────────────────────────────────────────────────────────

/**
 * 내가 결재할 문서를 **종류별 건수**로(견적서·쇼룸 사용 신청·견적 삭제 요청…).
 * 이름은 등록표의 label 을 그대로 쓴다(lib/approval/docTypes.ts) — 결재함과 같은 말이다.
 *
 * **0 건이어도 카드는 그대로 있는다.** 예전에는 부르는 쪽이 `data.length > 0` 일 때만 그려서,
 * 결재할 것이 없는 사람에게는 카드가 아예 없었다 — 그러면 「없다」와 「조회가 깨졌다」를
 * 구분할 수 없다. 못 읽었을 때는 그 이유(errorMessage)까지 카드에 적는다.
 *
 * 줄·카드 모두 결재함으로 간다(문서 하나로 바로 가는 길은 결재함이 더 잘 보여 준다).
 */
export function ApprovalCard({ engineerId, onOpenAll }: {
  engineerId: number | null
  onOpenAll: () => void
}) {
  // 사이드바 배지와 **같은 스토어**다 — /api/approval?box=inbox 가 한 화면에서 한 번만 돈다.
  const { docs, count, loading, error } = useApprovalInbox(engineerId)
  const rows: CountRow[] = countByKey(docs, d => d.doc_type ?? '기타', DOC_TYPE_KEYS)
    .map(c => ({
      key: c.key,
      label: docTypeOf(c.key)?.label ?? c.key,
      count: c.count,
      color: dotColorOf(DOC_TYPE_DOT_COLORS, c.key),
      onClick: onOpenAll,
    }))
  return (
    <DashCard title="결재 대기" onClick={onOpenAll} loading={loading} error={!!error} errorMessage={error ?? undefined}>
      <CountList rows={rows} emptyText="대기 중인 문서가 없습니다" fitHeight />
      <CountTotal total={count} />
    </DashCard>
  )
}
