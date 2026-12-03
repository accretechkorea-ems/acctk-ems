'use client'

// 실적 그래프의 **공용 한 벌** — 창의 칸들을 막대로 세우고(SpanChart), 단위·기간을
// 고르는 줄(SpanPicker)을 함께 둔다. 실적 현황(app/sales/page.tsx)과 홈의 「내 실적」
// 그래프(components/sales/EngineerChartModal.tsx)가 **같은 것**을 쓴다.
//
// 2026-12-02 — 두 화면이 같은 그림을 각자 그리고 있으면 규칙이 갈라진다(창 길이·포캐스트
//   층·색·고른 칸 강조). 그려 본 적 없는 쪽이 조용히 옛 규칙으로 남는다. 그래서 한곳에 둔다.
//
// 숫자는 전부 lib/salesStats.ts 가 만들고(실적), 포캐스트 두 층은 lib/salesForecast.ts 가,
// 창은 lib/salesWindow.ts 가 만든다. 이 파일은 **그리는 일**만 한다.

import React, { useMemo } from 'react'
import SegmentedControl from '@/components/common/SegmentedControl'
import { ChartPanel, axisMaxOf } from '@/components/sales/salesChart'
import { unitBars, type StatQuote, type StatTarget } from '@/lib/salesStats'
import {
  forecastForScope, scopeEngineerIds, scopeKey, spanLayer,
  type SalesScope,
} from '@/lib/salesForecast'
import type { ForecastRow } from '@/lib/forecast'
import {
  UNIT_LABEL, WINDOW_UNITS, currentSpan, isSpanClosed, isSpanFuture, monthKeysOf,
  shiftSpan, spanTarget, spanTitle, spanWindow,
  type PeriodSpan, type WindowUnit,
} from '@/lib/salesWindow'
import { todayKST } from '@/lib/date'
import { R } from '@/lib/radius'
import { BORDER, CARD_BG, SUB as GRAY, TEXT } from '@/components/common/ui'

// 색은 **공용 토큰**에서 받는다 — 값을 적지 않는다(scripts/color-token-check.js).
/**
 * **‹ 11월 ›** 스테퍼 — 한 칸씩 앞뒤로 (2026-11-27 야간3 1-1).
 * 드롭다운이던 자리다. 목록을 펴고 고르는 두 손길이 한 손길이 된다.
 */
/**
 * ‹ 기간 › — 한 칸씩 앞뒤로. **양쪽 다 끝이 없다**(2026-12-02 v2).
 *
 * 하루 동안 nextDisabled 가 있었다 — 「아직 오지 않은 기간은 고를 것이 없다」는 뜻이었다.
 * 미래 칸에 포캐스트가 서게 되면서 고를 것이 생겼으므로 걷었다. 뒤로도 앞으로도 끝이 없다
 * (자료가 없는 칸은 빈 칸으로 선다 — 그것도 답이다).
 */
export function Stepper({ label, onPrev, onNext }: {
  label: string; onPrev: () => void; onNext: () => void
}) {
  const btn: React.CSSProperties = {
    width: 26, height: 26, padding: 0, borderRadius: R.icon, border: `1px solid ${BORDER}`,
    background: CARD_BG, color: GRAY, fontSize: 12, fontWeight: 700, cursor: 'pointer',
    fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  }
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
      <button type="button" onClick={onPrev} title="이전" aria-label="이전" style={btn}>‹</button>
      <span style={{ minWidth: 52, textAlign: 'center', fontSize: 13, fontWeight: 700, color: TEXT, whiteSpace: 'nowrap' }}>{label}</span>
      <button type="button" onClick={onNext} title="다음" aria-label="다음" style={btn}>›</button>
    </div>
  )
}

/**
 * **단위 · 기간 고르는 줄** — 세그먼트 넷(연간·반기·분기·월별) + ‹ 고른 칸 ›.
 *
 * 담는 것은 **고른 칸 하나**다(단위는 그 칸에서 읽는다) — 같은 것을 두 군데 담으면
 * 어긋나고, 맞추려고 효과를 걸면 그 효과가 서로를 깨운다.
 */
export function SpanPicker({ span, onChange }: { span: PeriodSpan; onChange: (s: PeriodSpan) => void }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <SegmentedControl
        options={WINDOW_UNITS.map(u => ({ label: UNIT_LABEL[u], value: u }))}
        value={span.unit}
        // 단위를 바꾸면 **그 단위의 지금**으로 간다 — 창의 가운데다.
        onChange={v => onChange(currentSpan(v as WindowUnit, todayKST()))}
      />
      <Stepper
        label={spanTitle(span)}
        onPrev={() => onChange(shiftSpan(span, -1))}
        onNext={() => onChange(shiftSpan(span, 1))}
      />
    </div>
  )
}

/**
 * 실적 그래프 두 단 — **막대 = 창의 한 칸**이다 (2026-12-02).
 *
 * 창은 현재에서 왼쪽으로 뻗고(lib/salesWindow.ts), 막대를 누르면 그 칸이 선택된다.
 * 값은 **달마다** 내서 칸의 달들을 더한다 — 어느 단위로 보든 한 달의 수치는 같다.
 * 목표도 **그 칸의 달 목표를 더한다**(분기 3 · 반기 6 · 연간 12).
 */
export function SpanChart({ quotes, targets, scope, selected, onSelect, fcRows }: {
  quotes: StatQuote[]
  targets: StatTarget[]
  /**
   * **보는 범위** — 개인 한 명 · 고른 팀 · 사업부 전체 (2026-12-03).
   *
   * ⚠ 전에는 `engineerIds` 배열 하나였고, 포캐스트는 **그것과 따로** 미리 합친
   *   지도(fcMap)로 받았다. 그래서 개인 모달이 실적은 본인 값, 포캐스트는
   *   **사업부 전체 합**을 그렸다(조진행 — 영업기회 0건인데 12월 12.6억).
   *   이제 범위는 **하나**이고 실적·포캐스트가 그것을 함께 본다.
   */
  scope: SalesScope
  /**
   * 고른 칸 — **가로축의 창은 이 칸이 정한다**(lib/salesWindow.ts 의 spanWindow).
   * 창을 밖에서 받지 않는 까닭은, 부르는 화면이 둘이라 한쪽이 옛 규칙으로 남기 때문이다.
   */
  selected: PeriodSpan
  onSelect: (span: PeriodSpan) => void
  /**
   * 포캐스트 **줄**(합치기 전) — 이 부품이 **제 범위로** 합친다.
   *
   * ⚠ 전에는 합쳐 둔 `fcMap` 을 받았다. 달별로 이미 합친 지도에는 **담당자 차원이
   *   없어서**, 받는 쪽이 한 사람을 보고 있어도 거를 길이 없었다 — 그 한 줄이
   *   개인 모달에 사업부 전체 포캐스트를 그린 버그다. 줄을 받으면 그 일이
   *   **일어날 수 없다**(범위가 하나뿐이다).
   * 수주 하나뿐이다(v3) — 매출 그래프는 실적만 그린다.
   */
  fcRows: readonly ForecastRow[]
}) {
  const today = todayKST()
  /** 이 부품이 보는 담당자 — 실적 막대·목표 합·포캐스트가 **같은 값**을 쓴다. */
  const engineerIds = useMemo(() => scopeEngineerIds(scope), [scope])
  // 창 — 고른 칸이 정중앙이고 좌우가 같은 수다(연간은 그 해의 열두 달 고정).
  const spans = useMemo(() => spanWindow(selected), [selected])

  /** 그 회계연도의 **월 목표** — 연간 목표 ÷ 12(화면에 보이는 그 값이다). */
  const monthlyTarget = (field: 'order_target_amount' | 'target_amount') => (y: number) => {
    const sum = targets
      .filter(t => t.engineer_id != null && engineerIds.includes(t.engineer_id) && t.year === y && t.quarter === null)
      .reduce((s2, t) => s2 + (t[field] || 0), 0)
    return Math.round(sum / 12)
  }
  const orderMonthly = monthlyTarget('order_target_amount')
  const salesMonthly = monthlyTarget('target_amount')

  /**
   * 달 단위 값 — **창에 뜬 회계연도마다 한 번만** 센다 (2026-12-02 긴급).
   *
   * ── 무엇이 잘못돼 있었나 ─────────────────────────────────────────────
   *   칸마다 unitBars 를 불렀다. 월별 창은 열두 칸인데 그 열두 칸이 보는 회계연도는
   *   **둘**뿐이라, 같은 셈을 열 번 더 했다. 한 번이 가벼운 셈이 아니다 —
   *   견적 전체를 열두 달 × 둘(수주·매출)로 훑는다. 그것을 열두 번 하면 화면이
   *   들어오는 순간 몇 초를 멈추고, 그동안 **단추도 사이드바도 눌리지 않는다**
   *   (자바스크립트 한 줄기가 그림과 손길을 같이 쥐고 있다).
   *
   * 열쇠는 **글자**다(spanKeys·idsKey) — 창 배열의 정체가 매 그림마다 바뀌어도
   * 내용이 같으면 다시 세지 않는다.
   */
  const spanKeys = spans.map(sp => sp.key).join('|')
  const idsKey = scopeKey(scope)
  /**
   * 월별 포캐스트 두 층 — **이 범위로** 합친다(자료·범위가 바뀔 때만 다시 센다).
   * 창·고른 칸은 보지 않는다 — 칸의 합은 달별 합을 더하기만 하면 된다(spanLayer).
   */
  const fcMap = useMemo(
    () => forecastForScope(fcRows, scope),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fcRows, idsKey],
  )
  const monthsByFy = useMemo(() => {
    const map = new Map<number, ReturnType<typeof unitBars>>()
    for (const sp of spans) {
      if (map.has(sp.fy)) continue
      map.set(sp.fy, unitBars(quotes, targets, { engineerIds, fy: sp.fy, unit: 'month', today }))
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spanKeys, quotes, targets, idsKey, today])

  const bars = useMemo(() => spans.map(sp => {
    // 그 칸의 달들을 모아 더한다 — 달 단위 값이 정본이다(어느 단위로 보든 같은 수다).
    const ms = monthsByFy.get(sp.fy) ?? []
    const mine = ms.filter(b => sp.months.some(x => b.key === `${x.y}-${x.m}`))
    const orderedAmt = mine.reduce((s2, b) => s2 + b.orderedAmt, 0)
    const revenueAmt = mine.reduce((s2, b) => s2 + b.revenueAmt, 0)
    const orderTarget = spanTarget(sp, orderMonthly)
    const salesTarget = spanTarget(sp, salesMonthly)
    return {
      key: sp.key,
      label: sp.label,
      sub: sp.sub,
      orderedAmt, revenueAmt,
      profitAmt: mine.reduce((s2, b) => s2 + b.profitAmt, 0),
      orderTarget, salesTarget,
      orderAchieve: orderTarget > 0 ? (orderedAmt / orderTarget) * 100 : null,
      salesAchieve: salesTarget > 0 ? (revenueAmt / salesTarget) * 100 : null,
      isNow: sp.key === currentSpan(sp.unit, today).key,
      /**
       * 포캐스트 층 — **끝나지 않은 칸에만** 얹는다 (2026-12-02 v2).
       *   지난 칸(끝난 칸) 실적만 — 지나간 달에 예상을 얹지 않는다.
       *   현재 칸       실적 막대 + 그 위에 두 층.
       *   미래 칸       실적이 없으니 바닥에서 두 층.
       */
      fc: isSpanClosed(sp, today) ? undefined : spanLayer(fcMap, monthKeysOf(sp)),
      future: isSpanFuture(sp, today),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [spanKeys, monthsByFy, targets, idsKey, today, fcMap])

  // Y축은 두 패널 공통(axisMaxOf) — 눈금이 다르면 위아래 막대를 눈으로 비교할 수 없다.
  const axisMax = axisMaxOf(bars)
  /**
   * 목표 줄은 **고른 칸**을 말한다 (2026-12-02 v4, 1절 1-3).
   *   「12월 목표 7억 2,558만」 · 「3분기 목표 …」 · 「상반기 목표 …」 · 「FY2026 목표 …」
   * 이름은 그 칸의 라벨이고(span.label), 금액은 그 칸의 목표다 — 팀 필터가 걸려 있으면
   * 그 팀 사람들의 합이다(engineerIds 를 화면이 이미 걸러 넘긴다).
   *
   * 전에는 막대들의 목표가 모두 같을 때만 금액을 적고 다르면 「칸마다 다름」이었다.
   * 창이 회계연도를 넘어 다니게 되면서 그 말이 거의 늘 떴다 — 묻지도 않은 말이고,
   * 정작 알고 싶은 「지금 고른 기간의 목표」는 어디에도 없었다.
   */
  const unitLabel = `${selected.label} 목표`
  const headOrder = spanTarget(selected, orderMonthly)
  const headSales = spanTarget(selected, salesMonthly)
  const pick = (key: string) => {
    const found = spans.find(sp => sp.key === key)
    if (found) onSelect(found)
  }

  /**
   * 고른 칸의 열쇠 — **연간은 주지 않는다**(2026-12-02 v2).
   * 연간 창의 칸은 달이고 고른 칸은 해라, 열쇠가 어느 막대와도 맞지 않는다. 주지 않으면
   * 패널이 **오늘이 든 칸**을 진하게 칠한다(ChartPanel 의 isPicked) — 그것이 「현재 칸 강조」다.
   */
  const pickedKey = selected.unit === 'year' ? undefined : selected.key

  return (
    <>
      <ChartPanel kind="order" bars={bars} axisMax={axisMax} unitLabel={unitLabel} headTarget={headOrder} selectedKey={pickedKey} onPick={pick} />
      <ChartPanel kind="sales" bars={bars} axisMax={axisMax} unitLabel={unitLabel} headTarget={headSales} selectedKey={pickedKey} onPick={pick} />
    </>
  )
}
