'use client'

/**
 * 홈 「내 분석」 카드 — 네 칸, 누르면 **초대형 모달**로 분석 구역 (2026-12-04, [6]).
 *
 * 수주율 · 실주 사유 1위 · 평균 영업 기간 · 진행 중 금액.
 *
 * ── 셈은 여기서 하지 않는다 ────────────────────────────────────────────────
 *   네 숫자는 `lib/homeAnalytics.ts` 가 센다. 이 파일은 **그린다 + 「없다」를 말한다.**
 *   그 둘을 가르는 것이 이 카드의 거의 전부다 —
 *   함수가 `null` 을 주면 숫자 대신 **까닭**을 적어야 한다(0% · 0일 · 「없음」이 아니다).
 *
 * ── 모달은 **누를 때** 싣는다 ──────────────────────────────────────────────
 *   분석 구역(`AnalyticsPanel`)은 견적·영업기회·실주·수리·장비를 함께 본다. 그것을
 *   홈 첫 로딩에 얹으면 홈이 더 느려진다 — 홈은 이미 자료 요청이 가장 많은 화면이다
 *   (2026-12-04 실측 18건, 3-8). 그래서 **모달을 열 때** 나머지를 싣는다.
 *   카드의 네 숫자는 홈이 **이미 싣는 줄**로 센다 — 새 조회가 없다.
 *
 * ── 범위는 **본인 하나** ───────────────────────────────────────────────────
 *   홈의 카드이므로 `scope` 는 본인이다. 넘겨받는 줄이 이미 본인 것뿐이다
 *   (`useDashboardCards` 가 `engineer_id` 로 걸러 읽는다) — 여기서 다시 걸지 않는다.
 */

import { useState } from 'react'
import DashCard from './DashCard'
import StatTile from '@/components/sales/StatTile'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import AnalyticsPanel from '@/components/sales/analytics/AnalyticsPanel'
import { krwFull, krwShort } from '@/lib/forecastBoard'
// 색은 토큰이다 — 직접 hex 를 적으면 규칙 3(arch-check)이 막는다.
import { BLUE } from '@/components/common/ui'
import { TEXT_NOTE, TEXT_VALUE } from '@/lib/textTokens'
import { avgSalesDays, openAmount, topLostReason, winRate } from '@/lib/homeAnalytics'
import { ANALYTICS_BASELINE, afterBaseline } from '@/lib/salesAnalytics'
import type { CardOpportunity, CardQuote } from '@/lib/homeCards'
import type { Slot } from '@/hooks/dashboard/useDashboardCards'
import { useHomeAnalyticsData } from '@/hooks/dashboard/useHomeAnalyticsData'


/** 값이 없을 때 칸에 적는 글자 — **네 칸이 같은 글자**를 쓴다(「—」 하나로 통일). */
const NONE = '—'

export default function MyAnalyticsCard({ quotes, opportunities, engineerId, fy }: {
  quotes: Slot<CardQuote[]>
  opportunities: Slot<CardOpportunity[]>
  engineerId: number
  fy: number
}) {
  const [open, setOpen] = useState(false)
  // 모달을 **열 때만** 싣는다. 닫아 두면 조회가 한 건도 나가지 않는다.
  const rows = quotes.data
  const opps = opportunities.data
  // 수리·장비만 **열 때** 싣는다. 견적·영업기회는 홈이 이미 읽은 줄을 **넘겨서** 쓴다 —
  // 다시 읽으면 브라우저가 직접 보는 조회(규칙 1)가 늘어난다.
  const extra = useHomeAnalyticsData(open ? engineerId : null, fy, rows, opps)
  /**
   * 실주 줄 — 영업기회 중 **실주한 것**이고, 사유를 받기 시작한 날 뒤의 것만 센다.
   * ⚠ `afterBaseline` 을 거는 까닭: 그 전 실주에는 사유 칸이 없었다. 함께 세면
   *   「사유 미입력률」이 영영 높아 보이고, 1위 사유도 몇 건 안 되는 표본으로 뽑힌다
   *   (실적 현황의 분석 탭과 **같은 판단**이다).
   */
  const lostRows = opps.filter(o => o.lost_at && afterBaseline(o.lost_at, ANALYTICS_BASELINE))

  const win = winRate(rows)
  const lost = topLostReason(lostRows)
  const cycle = avgSalesDays(rows)
  const openAmt = openAmount(opps)

  const reasonName = lost.reasonId == null
    ? null
    : (extra.reasonLabel(lost.reasonId) ?? `#${lost.reasonId}`)

  return (
    <>
      <DashCard
        title="내 분석"
        onClick={() => setOpen(true)}
        loading={quotes.loading || opportunities.loading}
        error={quotes.error || opportunities.error}
        errorMessage={quotes.message ?? opportunities.message}
      >
        {/* 네 칸 — 2×2. 카드 폭이 좁아도 칸이 뭉개지지 않는다. */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {/* ① 수주율 — 결정된 건이 없으면 **0% 가 아니라 「—」**다. */}
          <StatTile
            label="수주율"
            value={win.rate == null ? NONE : `${win.rate.toFixed(0)}%`}
            sub={win.rate == null ? '결정된 건이 없습니다' : `수주 ${win.won} / 결정 ${win.decided}건`}
            color={BLUE}
          />
          {/* ② 실주 사유 1위 — 아직 안 적혔으면 **「모으는 중」**이다(「없음」이 아니다). */}
          <StatTile
            label="실주 사유 1위"
            value={reasonName ?? NONE}
            sub={lost.filled === 0
              ? (lost.total === 0 ? `${ANALYTICS_BASELINE} 이후 실주 없음` : `실주 ${lost.total}건 · 사유 모으는 중`)
              : `${lost.count}건 · 적힌 건 ${lost.filled}/${lost.total}`}
          />
          {/* ③ 평균 영업 기간 — 센 건수를 함께 적는다(수주 건수와 다를 수 있다). */}
          <StatTile
            label="평균 영업 기간"
            value={cycle.days == null ? NONE : `${cycle.days}일`}
            sub={cycle.days == null
              ? '발주일이 적힌 수주 건이 없습니다'
              : `수주 ${cycle.wonTotal}건 중 ${cycle.counted}건으로 셈`}
          />
          {/* ④ 진행 중 금액 — 기간을 걸지 않는다(지금 서 있는 것 전부). */}
          <StatTile
            label="진행 중 금액"
            value={openAmt.count === 0 ? NONE : krwShort(openAmt.amount)}
            full={openAmt.count === 0 ? undefined : krwFull(openAmt.amount)}
            sub={openAmt.count === 0 ? '진행 중인 영업기회가 없습니다' : `${openAmt.count}건`}
            color={BLUE}
          />
        </div>
      </DashCard>

      {open && (
        <ModalOverlay onClose={() => setOpen(false)} style={{ background: 'rgba(0,0,0,0.5)' }}>
          {/* 크기는 **개인 실적 모달과 같다**(components/sales/EngineerChartModal.tsx) —
              같은 자리에서 열리는 두 창이 크기가 다르면 화면이 들썩인다. */}
          <ModalCard
            onClose={() => setOpen(false)}
            style={{
              width: 'min(1400px, 94vw)', maxWidth: 'min(1400px, 94vw)', height: 'min(760px, 90vh)',
            }}
            bodyStyle={{ padding: '12px 20px 14px', overflowY: 'auto' }}
            title={
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: TEXT_VALUE }}>내 분석</div>
                {/* 머리줄이 **범위**를 말한다 — 「본인 · FY2026」. 실적 현황의 분석 탭은
                    팀·사업부까지 볼 수 있어서, 같은 그림이 다른 범위를 말할 수 있다. */}
                <div className="num" style={{ fontSize: 12, color: TEXT_NOTE }}>
                  본인 · FY{fy}
                </div>
              </div>
            }
          >
            {/* 구역·카드·그리는 규칙은 실적 현황의 분석 탭과 **한 부품**이다
                (components/sales/analytics/AnalyticsPanel.tsx) — 새로 만들지 않는다. */}
            <AnalyticsPanel
              orderQuotes={extra.orderQuotes}
              opps={opps}
              lostRows={lostRows}
              categoryLabel={extra.categoryLabel}
              reasonLabel={id => extra.reasonLabel(id) ?? `#${id}`}
              lostCounts={{ reason: lost.filled, competitor: extra.competitorCount, total: lost.total }}
              service={extra.service}
              inPeriod={extra.inPeriod}
              months={extra.months}
              supplyOf={extra.supplyOf}
              // 모달에는 위에 탭 줄이 없다 — 50 을 그대로 쓰면 머리줄 아래 **빈 띠**가 생긴다.
              stickyTop={0}
            />
          </ModalCard>
        </ModalOverlay>
      )}
    </>
  )
}
