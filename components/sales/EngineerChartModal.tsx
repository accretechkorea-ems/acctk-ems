'use client'

// 담당자 한 명의 실적 그래프 모달 — 실적 현황과 개인 대시보드(홈)가 같이 쓴다.
//
// 그리는 일은 전부 components/sales/SpanChart.tsx 가 한다(실적 현황의 사업부 그래프와
// **같은 부품**이다 — 창 규칙 13·7·5·FY12 · 현재 정중앙 · 포캐스트 막대 · 색 · 고른 칸
// 강조 · 막대 클릭). 이 파일에 남은 것은 모달 껍데기와 「누구의 어느 기간인가」뿐이다.
//
// 2026-12-02 — 전에는 **FY 열두 달 고정**이었다. 홈에서 그래프를 열면 기간을 바꿀 길이
//   없어, 「이번 달 내 수주가 어떻게 되고 있나」를 보려면 실적 현황으로 건너가야 했다.
//   이제 같은 세그먼트(연간·반기·분기·월별)와 ‹ › 가 여기에도 있고, 미래 칸에는
//   **내 담당 포캐스트**가 선다.
//
// 숫자는 전부 lib/salesStats.ts 가 만든다 — 그래프와 아래 요약이 같은 함수를 본다.
// 수주는 발주일, 매출은 세금계산서 완료일, 월 목표는 연간 목표 ÷ 12 다.
//
// 1366×768 에서 스크롤 없이: 머리 71 + 본문 여백 26 + 패널 220×2 + 지표 70 + 간격 10 = 617 ≤ 90vh(691).

import { TEAM_COLORS, getCategoryColor } from '@/lib/categoryColors'
import { todayKST } from '@/lib/date'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import { useState } from 'react'
import { yearSummary, type StatQuote, type StatTarget } from '@/lib/salesStats'
import {
  ChartLegend, SummaryBoxes, numKR,
} from '@/components/sales/salesChart'
import { SpanChart, SpanPicker } from '@/components/sales/SpanChart'
import { currentSpan, spanRangeLabel, spanTarget, spanTitle, type PeriodSpan } from '@/lib/salesWindow'
import type { ForecastRow } from '@/lib/forecast'
import { R } from '@/lib/radius'
import { SUB } from '@/components/common/ui'

const CARD_BG = '#ffffff'
const BORDER = '#ebebeb'
const TEXT = '#111113'
const GRAY = SUB
const MUTED = '#6b7280'

/** 포캐스트를 주지 않은 화면의 빈 지도 — 새 Map 을 매 그림마다 만들지 않는다. */
/** 포캐스트 줄을 주지 않으면 미래 칸이 빈다(실적 막대는 그대로 선다). */
const EMPTY_FC: readonly ForecastRow[] = []

export type ChartEngineer = { engineer_id: number; name: string | null; position: string | null; teams: string | null }

export default function EngineerChartModal({ engineer, quotes, targets, fy, fcRows, initialSpan, onClose }: {
  engineer: ChartEngineer
  quotes: StatQuote[]
  targets: StatTarget[]
  /** 아래 **연간 누적** 다섯 칸이 보는 회계연도. 고른 기간과 별개다. */
  fy: number
  /**
   * 내 담당 **포캐스트 월별 두 층**(lib/salesForecast.ts). 주지 않으면 미래 칸이 빈다 —
   * 영업기회를 읽지 않는 화면도 이 모달을 쓸 수 있어야 한다.
   */
  /**
   * 포캐스트 **줄**(합치기 전) — 이 창이 **본인 범위로** 합친다 (2026-12-03).
   *
   * ⚠ 전에는 실적 현황이 만든 **사업부 전체 지도**(fcMap)를 그대로 받았다. 그래서
   *   영업기회가 0건인 사람의 창에도 사업부 합이 그려졌다(조진행 — 12월 12.6억).
   *   줄을 받으면 그 일이 일어날 수 없다 — 범위는 아래 scope 하나뿐이다.
   */
  fcRows?: readonly ForecastRow[]
  /**
   * 열 때의 **기간** — 부르는 화면이 보고 있던 그 칸이다 (2026-12-02, 1절 1-6).
   *
   * 실적 현황에서 12월을 보다가 사람을 누르면 그 사람의 12월이 열린다. 전에는 늘
   * 이번 달로 돌아가서, 「방금 보던 그 달」을 창 안에서 다시 찾아가야 했다.
   * 주지 않으면 월별·이번 달이다(홈에서 여는 길).
   */
  initialSpan?: PeriodSpan
  onClose: () => void
}) {
  const today = todayKST()
  /**
   * 고른 기간 — 물려받은 칸이 있으면 그것, 없으면 **월별·이번 달**이다.
   * 연 **뒤**에는 창 안에서 따로 고른다 — 그래서 처음 값으로만 받는다
   * (부모가 기간을 바꿔도 열린 창은 따라가지 않는다).
   */
  const [span, setSpan] = useState<PeriodSpan>(() => initialSpan ?? currentSpan('month', today))

  const sum = yearSummary(quotes, targets, { engineerId: engineer.engineer_id, fy, today })
  const tc = getCategoryColor(TEAM_COLORS, engineer.teams)
  /** 고른 기간의 목표 — 월 목표(연간 ÷ 12)를 그 칸의 달 수만큼 더한다. 그래프의 점선과 같은 값이다. */
  const spanTargetOf = (field: 'orderTarget' | 'salesTarget') =>
    spanTarget(span, () => Math.round((sum[field] || 0) / 12))

  return (
    <ModalOverlay onClose={onClose} style={{ background: 'rgba(0,0,0,0.5)' }}>
      {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭·✕ 가 한
          함수를 지난다. **겉모양은 그대로** 둔다: 폭·높이·머리줄 아래 선·여백을 그대로 넘긴다
          (1366×768 노트북에서 스크롤이 생기지 않는 높이다 — 90vh = 691 > 쌓인 617). */}
      <ModalCard
        style={{
          background: CARD_BG, borderRadius: R.modal,
          width: 'min(1400px, 94vw)', maxWidth: 'min(1400px, 94vw)', height: 'min(760px, 90vh)',
          boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
        }}
        headStyle={{ padding: '14px 20px', borderBottom: `1px solid ${BORDER}`, alignItems: 'center', gap: 16 }}
        bodyStyle={{ padding: '12px 20px 14px' }}
        title={
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: 18, fontWeight: 800, color: TEXT }}>{engineer.name}</span>
              <span style={{ fontSize: 12, color: GRAY }}>{engineer.position}</span>
              {engineer.teams && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: R.modal, background: tc.bg, color: tc.text, fontWeight: 700 }}>{engineer.teams}</span>}
            </div>
            {/* 머리는 **고른 기간**을 말한다(2026-12-02) — 목표도 그 기간 몫이다.
                전에는 「FY2026 월별 실적 · 연간 목표 …」 하나였는데, 기간을 고를 수 있게
                되면서 그 줄만 늘 한 해를 말하면 위아래가 다른 말을 한다. */}
            <div className="num" style={{ fontSize: 12, color: GRAY, whiteSpace: 'nowrap' }}>
              {spanTitle(span)} 실적
              <span style={{ color: MUTED, fontWeight: 400 }}> {spanRangeLabel(span)}</span>
              <span style={{ color: MUTED }}> · </span>
              목표 수주 {spanTargetOf('orderTarget') > 0 ? `₩${numKR(spanTargetOf('orderTarget'))}` : '미설정'}
              <span style={{ color: MUTED }}> · </span>
              매출 {spanTargetOf('salesTarget') > 0 ? `₩${numKR(spanTargetOf('salesTarget'))}` : '미설정'}
            </div>
          </div>
        }
        // 범례 — 본문에 두면 그만큼 패널이 낮아진다. 여기는 늘 보이는 자리다.
        // 고르는 줄(세그먼트 넷 + ‹ 기간 ›)과 범례 — 실적 현황과 **같은 부품**이다.
        titleExtra={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, marginRight: 6, flexShrink: 0 }}>
          <SpanPicker span={span} onChange={setSpan} />
          <ChartLegend />
        </span>}
      >
        {/* 창·막대·포캐스트·색 — 실적 현황과 **한 부품**이다(components/sales/SpanChart.tsx). */}
        {/* 범위는 **본인 하나**다 — 실적 막대와 포캐스트가 그 하나를 함께 본다. */}
        <SpanChart
          quotes={quotes} targets={targets}
          scope={{ kind: 'engineer', engineerId: engineer.engineer_id }}
          selected={span} onSelect={setSpan} fcRows={fcRows ?? EMPTY_FC}
        />
        {/* 아래 다섯 칸은 **연간 누적**이다 — 기간을 바꿔도 그대로다(실적 현황과 같다). */}
        <SummaryBoxes sum={sum} />
      </ModalCard>
    </ModalOverlay>
  )
}
