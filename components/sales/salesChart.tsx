'use client'

// 실적 그래프의 **공용 조각** — 개인 그래프 모달과 사업부 전체 그래프가 같은 코드를 쓴다.
//
// 왜 공용인가 — 두 그래프가 같은 숫자를 다르게 그리고 있었다. 개인 쪽은 수주·매출을 패널
// 두 장으로 나눠 월 목표선을 긋고, 사업부 쪽은 매출 하나만 회색 막대로 묶어 그렸다.
// 같은 화면에서 위아래로 보는 두 그림의 규칙이 다르면, 보는 사람이 매번 「이 색이 저기서는
// 무슨 뜻이었나」를 다시 맞춰야 한다. 그래서 그리는 쪽을 한곳으로 모았다(2026-10-28).
//
// ── 패널 두 장 ──────────────────────────────────────────────────────────────
//   위가 「수주」, 아래가 「매출」이다. 각각 평범한 세로 막대그래프 한 장 — 가로축은 칸
//   (달·분기·연도), 막대는 실적, 목표는 **주황 가로선** 하나다.
//
//   **Y축은 두 패널이 같다.** 눈금이 다르면 위아래 막대 높이를 눈으로 비교할 수 없어,
//   수주는 났는데 매출이 안 따라온 칸을 찾자는 목적이 사라진다. 그래서 축 최대값은
//   부르는 쪽이 한 번 구해 두 패널에 같이 넘긴다(axisMaxOf).
//
// ── 줄 하나하나가 패널 높이를 깎는다 ───────────────────────────────────────
//   1366×768 노트북에서 스크롤 없이 두 패널 + 지표 줄이 들어가야 한다. 그래서 패널 이름은
//   제목 줄을 따로 두지 않고 Y축 **왼쪽 여백**(비어 있던 자리)에 가로로 적고, 그 아래
//   목표 금액을 적는다 — 목표선 끝에 또 적으면 같은 수가 둘이다.
//
//   그림은 SVG 다. 차트 라이브러리를 들이지 않는다 — 막대와 선 몇 개뿐이라 의존성을
//   하나 더 지고 갈 이유가 없다.
//
// 숫자는 전부 lib/salesStats.ts 가 만든다(여기서 다시 더하지 않는다).

import { useEffect, useState } from 'react'
import type { UnitBar, YearSummary } from '@/lib/salesStats'
import { layerTotal, type ForecastLayer } from '@/lib/salesForecast'
import { CHART_COLORS } from '@/lib/categoryColors'
import { R } from '@/lib/radius'
import { krwShort } from '@/lib/forecastBoard'
import { formatMoneyShort } from '@/lib/formatMoneyShort'
import { BAND_BG, BLUE, BLUE_HOVER, CARD_BG, SUB } from '@/components/common/ui'

export const CHART_BLUE = BLUE
export const CHART_GREEN = '#16a34a'
/** 목표선 — 실적 현황이 쓰던 주황 그대로다. */
export const CHART_ORANGE = '#d97706'
const BORDER = '#ebebeb'
const TEXT = '#111113'
const GRAY = SUB
const MUTED = '#6b7280'
/**
 * 고른 칸의 **진한 막대** (2026-11-27 야간3 1-4).
 * 새 색을 만들지 않는다 — 액센트의 hover 색(디자인 표의 「액센트 hover」)과, 그 초록의
 * 같은 단만큼 진한 쪽이다. 세로 띠(NOW_BAND)는 그 날 걷었다 — 기간을 고르는 화면에서
 * 그 띠는 「지금」인지 「고른 것」인지 말해 주지 않았다.
 */
export const CHART_BLUE_DARK = BLUE_HOVER
export const CHART_GREEN_DARK = '#15803d'

/**
 * 포캐스트의 색 — **보라**다 (2026-12-02 v3).
 *
 * v2 에서는 실적과 같은 색의 옅은 쪽을 실적 **위에** 쌓았다. 겹쳐 놓으니 「이 막대가
 * 어디까지 실적인가」를 눈이 매번 다시 재야 했다. v3 은 **옆에 따로** 세운다 —
 * 그러려면 실적과 **다른 색**이어야 한다(옆에 선 같은 색 두 막대는 한 덩이로 읽힌다).
 *
 * 새 값을 만들지 않았다 — 차트 팔레트에 이미 있는 보라다
 * (lib/categoryColors.ts 의 CHART_COLORS.violet, 활동 현황 dot·포캐스트 단계 칩과 같은 값).
 * 파랑(수주)·초록(매출)·주황(목표) 어느 것과도 겹치지 않는다.
 */
export const CHART_FORECAST = CHART_COLORS.violet

/**
 * 진행 층(위)의 **옅기** — 0.8 (2026-12-02 v4, 1절 1-2).
 *
 * 0.35 였다. 너무 옅어 흰 바탕에서 거의 사라졌다 — 「저기 뭔가 있나」 하고 들여다봐야
 * 보이는 막대는 없는 것과 같다. 두 층을 가르는 일은 **빗금**이 하고(아래 패널의 pattern),
 * 옅기는 「덜 확실하다」를 한 단만 말한다. 수주 층(아래)은 옅기 1 에 빗금 없음이다.
 */
export const FC_OPEN_OPACITY = 0.8

/**
 * ⚠ **PAST_OPACITY 는 걷었다** (2026-12-02 v4, 1절 1-1).
 *
 * 하루 동안 지난 칸의 실적 막대를 한 단 옅게 칠했다(0.55). 눈이 가는 자리를 하나로
 * 두려던 것인데, 실적 막대는 **다 같은 실적**이다 — 지난 달 7.5억과 이번 달 7.5억이
 * 다른 색으로 서면 「무슨 차이가 있나」를 먼저 묻게 된다. 과거·현재 같은 원색으로 두고,
 * 현재 칸은 **배경 띠와 라벨 밑줄**로만 가리킨다(그 둘은 막대의 뜻을 바꾸지 않는다).
 */

export const numKR = (n: number) => Math.round(n).toLocaleString('ko-KR')
/**
 * ⚠ 여기 있던 `numM` 은 지웠다(2026-12-04) — 「₩7.5억 / ₩8천만 / ₩8백만」이었다.
 *   같은 차트 안에서 **목표는 krwShort, 막대는 numM** 이라 한 화면이 두 글자를 썼고,
 *   「천만」·「백만」 자리 때문에 8,000만과 8천만이 다른 수처럼 보였다.
 *   축·막대 라벨은 이제 `formatMoneyShort` 하나다(lib/formatMoneyShort.ts).
 */

/**
 * 달성률 색 — **달성 여부만** 구분한다(100%+ 초록 / 미만 검정 / 목표 없음 회색).
 * 빨강은 쓰지 않는다: 미달이 잘못이 아니고, 빨강이 섞이면 화면이 경고판처럼 보인다.
 */
export const achieveColorOf = (v: number | null): string =>
  v === null ? GRAY : v >= 100 ? CHART_GREEN : '#111827'

// ── 그림 치수 ───────────────────────────────────────────────────────────────
// 뷰박스로 그린다. 본문이 1180 보다 넓으면 그림은 1180 그대로 가운데 놓인다.
const W = 1180
const H = 220              // 패널 하나의 높이. 두 장 + 지표 줄이 760 안에 들어가는 값이다.
const PAD_L = 150          // 가로 제목(수주/매출 + 목표) + 눈금 라벨 자리
const PAD_R = 14
const PAD_T = 20           // 막대 위 금액 자리
const PAD_B = 34           // 칸 이름(+ 둘째 줄) + 달성률 자리
const PLOT_W = W - PAD_L - PAD_R
const PLOT_H = H - PAD_T - PAD_B
const BASE_Y = PAD_T + PLOT_H     // 막대가 서는 바닥
/**
 * 바닥 아래 **라벨 한 줄**의 높이 — 과녁이 거기까지 내려간다(2026-12-02).
 * PAD_B(34) 보다 작게 둔다: 둘째 줄(연도)까지 덮으면 과녁이 뷰박스 끝에 닿는다.
 */
const LABEL_ROW = 24

/**
 * 눈금 간격을 사람이 읽기 좋은 수로 — 1·2·2.5·5·10 × 10ⁿ.
 *
 * ⚠ **1원보다 잘게 나누지 않는다**(2026-12-04). 실적이 하나도 없는 사업부에서는
 *   축 최대가 1 까지 내려가는데, 그때 간격이 0.25 가 되어 눈금 둘(0.5·1)이 **같은
 *   글자**로 섰다(반올림해 둘 다 「1」). 돈은 원보다 잘게 쪼개지지 않는다.
 */
function niceStep(raw: number): number {
  if (!(raw > 0)) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(raw)))
  const f = raw / exp
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return Math.max(1, nice * exp)
}

// ── Y축 최대값 ──────────────────────────────────────────────────────────────
//
// **목표가 축을 정한다.** 이 그래프를 보는 목적은 「목표에 얼마나 왔나」이고, 목표선이 늘 같은
// 자리(축의 2/3)에 있으면 칸을 옮겨 봐도 눈이 기준을 다시 찾지 않는다.
//
// 가장 큰 막대로 축을 잡던 종전 규칙의 문제 — 한 칸이 유별나게 크면(큰 장비 한 대가 들어간 달)
// 나머지 열한 칸이 바닥에 깔려 목표선과 붙어 버린다. 그 칸들의 달성 여부가 **안 보인다.**
// 그래서 축을 목표에 묶고, 넘친 칸은 잘렸다는 표시를 달아 둔다(BreakBands·라벨의 ▲).

/** 목표에서 축을 잡을 때의 배수 — 목표선이 축의 2/3 자리에 온다. */
export const AXIS_TARGET_FACTOR = 1.5
/** 목표가 없을 때의 배수 — 가장 큰 막대 위에 금액이 들어갈 여유다(종전 규칙 그대로). */
export const AXIS_BAR_FACTOR = 1.15

export type AxisPlan = {
  /** 두 패널이 함께 쓰는 Y축 최대값. */
  max: number
  /** 목표에서 잡았나 — 거짓이면 가장 큰 막대에서 잡았다(목표 미설정). */
  fromTarget: boolean
}

/**
 * 축 계획 — **그 단위 목표 × 1.5.** 칸마다 목표가 다르면(연도별) 가장 큰 목표를 쓴다.
 *
 * 목표는 수주·매출 두 가지인데 **두 패널이 축을 함께 쓰므로** 둘 중 큰 쪽으로 잡는다.
 * 목표가 하나도 없으면(미설정) 종전처럼 가장 큰 막대의 1.15배다 — 그때는 축을 묶을 기준이 없다.
 */
export function axisPlanOf(bars: readonly UnitBar[]): AxisPlan {
  const target = Math.max(0, ...bars.map(b => Math.max(b.orderTarget, b.salesTarget)))
  if (target > 0) return { max: target * AXIS_TARGET_FACTOR, fromTarget: true }
  const raw = Math.max(1, ...bars.map(b => Math.max(b.orderedAmt, b.revenueAmt)))
  return { max: raw * AXIS_BAR_FACTOR, fromTarget: false }
}

/** 부르는 쪽이 쓰는 이름은 그대로다 — 축 최대값 하나만 필요한 자리가 많다. */
export const axisMaxOf = (bars: readonly UnitBar[]): number => axisPlanOf(bars).max

export type BarShape = {
  /** 축 높이에 대한 비율 — **1 을 넘지 않는다**(넘친 막대는 축 끝까지만 그린다). */
  ratio: number
  /** 축을 넘겼나 — 끊김 띠와 라벨의 ▲ 가 이것을 본다. */
  over: boolean
}

/**
 * 막대 하나의 모양 — 비율과 「넘쳤나」.
 *
 * 축을 넘긴 막대를 **축 끝까지** 그리는 이유는, 그리지 않거나 축을 늘리면 둘 다 거짓말이 되기
 * 때문이다(안 그리면 실적이 없는 칸처럼 보이고, 늘리면 다른 칸이 깔린다). 끝까지 그린 뒤
 * 「여기서 끊겼다」를 표시하고 금액은 라벨에 그대로 적는다 — 정확한 값은 글자가 말한다.
 */
export function barShapeOf(value: number, axisMax: number): BarShape {
  if (!(axisMax > 0) || !(value > 0)) return { ratio: 0, over: false }
  return { ratio: Math.min(1, value / axisMax), over: value > axisMax }
}

/**
 * 막대 하나 — 바닥에서 자라 오른다(종전 BarAnimate 와 같은 방식·같은 곡선이다).
 * div 가 아니라 SVG 사각형이라는 점만 다르다.
 */
function BarAnimate({ x, height, width, color }: {
  x: number; height: number; width: number; color: string
}) {
  const [h, setH] = useState(0)
  useEffect(() => { const t = setTimeout(() => setH(height), 100); return () => clearTimeout(t) }, [height])
  // 손길은 **과녁**이 받는다(ChartPanel) — 막대가 받으면 막대를 정확히 누른 사람만
  // 기간이 바뀌고, 칸의 빈 자리를 누른 사람은 아무 일도 없었다. 그래서 받지 않는다.
  return (
    <rect
      x={x} y={BASE_Y - h} width={width} height={h} rx={3} fill={color}
      style={{
        transition: 'height 0.8s cubic-bezier(0.4,0,0.2,1), y 0.8s cubic-bezier(0.4,0,0.2,1)',
        pointerEvents: 'none',
      }}
    />
  )
}

/**
 * 축을 넘긴 막대의 **끊김 표시** — 막대 윗부분을 흰 사선 띠 두 줄로 끊는다.
 *
 * 왜 필요한가 — 축이 목표에 묶여 있어 크게 넘긴 칸은 모두 축 끝에서 잘린다. 잘린 막대를
 * 그대로 두면 서로 다른 값이 **같은 높이로 보인다.** 사선 띠는 「이 막대는 여기서 끝난 것이
 * 아니다」를 그림만으로 알린다(금액은 라벨에 그대로 적혀 있다).
 *
 * 띠는 막대가 다 자란 뒤에 나타난다 — 자라는 동안 띠만 허공에 떠 있으면 흠집처럼 보인다.
 */
function BreakBands({ x, width, top }: { x: number; width: number; top: number }) {
  const [shown, setShown] = useState(false)
  useEffect(() => { const t = setTimeout(() => setShown(true), 700); return () => clearTimeout(t) }, [])
  return (
    <g style={{ opacity: shown ? 1 : 0, transition: 'opacity 0.3s ease', pointerEvents: 'none' }}>
      {/* 두 줄 — 한 줄은 그림의 흠으로 보이고, 셋이면 막대 색이 끊겨 짧아 보인다. */}
      {[0, 7].map(dy => (
        <line
          key={dy} x1={x} y1={top + 14 + dy} x2={x + width} y2={top + 6 + dy}
          stroke={CARD_BG} strokeWidth={3}
        />
      ))}
    </g>
  )
}

export type ChartKind = 'order' | 'sales'

/**
 * 패널 한 장 — 가로 제목 + 막대 + 목표선. 칸 수는 bars 길이가 정한다(열두 달·네 분기·세 해).
 *
 * kind 가 그리는 값을 고른다 — 'order' 는 수주(파랑), 'sales' 는 매출(초록). 두 패널이
 * 같은 자료(UnitBar[])를 받아 제 칸만 꺼내 쓰므로, 한쪽만 다른 집계를 보는 일이 없다.
 */
/** 막대 한 칸 — 실적(UnitBar)에 **포캐스트 두 층**과 「아직 오지 않았나」가 붙는다. */
export type ChartBar = UnitBar & {
  /**
   * 그 칸의 포캐스트 두 층(lib/salesForecast.ts) — **수주 그래프만** 쓴다.
   * 없으면(지난 칸·매출 패널) 포캐스트 막대를 세우지 않는다.
   */
  fc?: ForecastLayer
  /** 아직 오지 않은 칸인가 — 실적이 **없다**(0이 아니다). */
  future?: boolean
}

export function ChartPanel({ kind, bars, axisMax, unitLabel, headTarget, selectedKey, onPick }: {
  kind: ChartKind
  bars: readonly ChartBar[]
  axisMax: number
  /**
   * 제목 아래 목표 줄의 머리말 — **고른 칸의 이름**이다(「12월 목표」·「3분기 목표」·
   * 「상반기 목표」·「FY2026 목표」, 2026-12-02 v4 · 1절 1-3).
   */
  unitLabel: string
  /**
   * 그 줄에 적는 **금액** — 고른 칸의 목표다(팀 필터가 걸려 있으면 그 팀의 합).
   *
   * 전에는 막대들의 목표가 모두 같을 때만 금액을 적고, 다르면 **「칸마다 다름」**이라고
   * 적었다. 창이 회계연도를 넘어 다니게 되면서 그 말이 거의 늘 떴다 — 묻지도 않은
   * 말이고, 정작 알고 싶은 「지금 고른 기간의 목표」는 어디에도 없었다.
   */
  headTarget: number
  /**
   * 화면 위에서 **고른 칸**의 key (2026-11-27 야간3 1-4).
   *
   * 주지 않으면 종전처럼 **오늘이 든 칸**(isNow)을 고른 칸으로 본다 — 개인 그래프
   * 모달이 그 길이다. 고른 칸은 **막대를 진하게 + 라벨 아래 2px 파란 밑줄**로 알린다.
   * 전에는 막대 뒤에 연한 세로 띠를 깔았는데, 기간을 고르는 화면에서는 그 띠가
   * 「지금」인지 「고른 것」인지 말해 주지 않아 둘이 다를 때 읽히지 않았다.
   */
  selectedKey?: string | null
  /**
   * **막대를 누르면 그 기간을 고른다** (2026-12-02).
   *
   * 주지 않으면 누를 수 없다(개인 그래프 모달이 그 길이다). 과녁은 막대 폭이 아니라
   * **그 칸 전체**다 — 1%짜리 막대는 몇 px 라 손이 닿지 않는다.
   */
  onPick?: (key: string) => void
}) {
  const isOrder = kind === 'order'
  const title = isOrder ? '수주' : '매출'
  const color = isOrder ? CHART_BLUE : CHART_GREEN
  const valueOf = (b: ChartBar) => (isOrder ? b.orderedAmt : b.revenueAmt)
  const targetOf = (b: ChartBar) => (isOrder ? b.orderTarget : b.salesTarget)
  const achieveOf = (b: ChartBar) => (isOrder ? b.orderAchieve : b.salesAchieve)
  /**
   * 그 칸의 포캐스트 층 — **수주 그래프만** 받는다 (2026-12-02 v3).
   * 매출 그래프는 실적만 그린다(예상 매출 시점을 적는 칸이 없다).
   */
  const fcOf = (b: ChartBar) => (isOrder ? b.fc : undefined)
  /** 빗금·현재 칸 띠는 패널마다 제 것을 갖는다 — svg 두 장이 같은 id 를 쓰면 하나가 묻힌다. */
  const hatchId = `fcHatch-${kind}`
  const bandId = `nowBand-${kind}`

  const slot = PLOT_W / Math.max(1, bars.length)
  /**
   * 막대 폭 — **칸 폭의 30%**, 많아야 36px (2026-12-02 v4, 1절 1-5).
   *
   * 52%·40px 이었다. 창이 열세 칸으로 늘면서 막대가 서로 붙어 한 덩이로 보였다.
   * 30% 면 막대 하나와 빈자리 둘이라 칸의 경계가 눈에 잡히고, 두 막대가 나란히
   * 서는 현재 칸(실적 + 포캐스트)도 30+4+30 = 64% 로 칸 안에 넉넉히 든다.
   * **두 막대는 같은 폭**이다 — 폭이 다르면 높이가 같아도 다르게 읽힌다.
   */
  const barW = Math.min(36, slot * 0.30)
  /** 두 막대 사이 — 시안 A안의 4px. */
  const PAIR_GAP = 4
  const y = (v: number) => PAD_T + PLOT_H * (1 - v / axisMax)
  const step = niceStep(axisMax / 4)
  const ticks: number[] = []
  for (let v = 0; v <= axisMax + 1; v += step) ticks.push(v)

  // 목표가 칸마다 같으면(달·분기) 가로선 **한 줄**로 긋고, 다르면 칸별로 긋는다.
  //   금액은 그와 상관없이 **고른 칸의 목표**를 적는다(headTarget, 1-3).
  const targets = bars.map(targetOf)
  const sameTarget = targets.length > 0 && targets.every(t => t === targets[0])
  const commonTarget = sameTarget ? targets[0] : 0

  /** 그 칸이 **고른 칸**인가 — 주지 않았으면 오늘이 든 칸이다. */
  const isPicked = (b: ChartBar) => (selectedKey === undefined ? b.isNow : b.key === selectedKey)
  /** 값 하나의 높이 — 축을 넘으면 축 끝에서 멈춘다. */
  const hOf = (v: number) => (axisMax > 0 ? PLOT_H * Math.min(1, v / axisMax) : 0)
  /** 고른 칸의 막대 — 같은 색의 **진한 쪽**. 새 색을 만들지 않는다. */
  const pickedColor = isOrder ? CHART_BLUE_DARK : CHART_GREEN_DARK

  return (
    <svg
      width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block' }}
      role="img" aria-label={`${title} 막대그래프`}
    >
      <defs>
        {/* 진행 층의 **빗금** — 45° 로 눕힌 보라 선. 옅기만으로 갈라 두면 모니터·인쇄에서
            두 층이 붙어 보이고, 색을 못 가리는 사람에게는 아예 한 덩이다. */}
        <pattern id={hatchId} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={8} height={8} fill={CHART_FORECAST} fillOpacity={FC_OPEN_OPACITY * 0.5} />
          <line x1={0} y1={0} x2={0} y2={8} stroke={CHART_FORECAST} strokeOpacity={FC_OPEN_OPACITY + 0.25} strokeWidth={4} />
        </pattern>
        {/* 현재 칸의 **옅은 띠** — 액센트 6% 에서 거의 투명으로 내려간다(새 색이 아니다). */}
        <linearGradient id={bandId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={CHART_BLUE} stopOpacity={0.06} />
          <stop offset="100%" stopColor={CHART_BLUE} stopOpacity={0.01} />
        </linearGradient>
      </defs>
      {/* 패널 이름 — Y축 바깥 여백, 그래프 세로 중앙. 제목 줄 하나를 아끼려고 이 자리다. */}
      <text x={2} y={PAD_T + PLOT_H / 2 - 2} fontSize={14} fontWeight={800} fill={TEXT} letterSpacing="-0.3">{title}</text>
      {/* 목표 금액은 **축약**한다(2026-11-27, 묶음5 5-2) — 「₩768,916,667」 은 열한 글자라
          차트 왼쪽 여백을 넘고, 사람이 자릿수를 세어야 읽힌다. 「7억 6,892만」이면 한눈에
          든다. 전체 자릿수는 **올려 두면** 보인다(칸반·실적 타일과 같은 규칙·같은 함수). */}
      <text x={2} y={PAD_T + PLOT_H / 2 + 13} className="num" fontSize={10} fontWeight={600} fill={MUTED}>
        {headTarget > 0 && <title>{`${unitLabel} ₩${numKR(headTarget)}`}</title>}
        {`${unitLabel} ${headTarget > 0 ? krwShort(headTarget) : '미설정'}`}
      </text>

      {/* 눈금선 — 가장 연한 선으로 깔고 왼쪽에 값을 적는다. */}
      {ticks.map(v => (
        <g key={v}>
          <line x1={PAD_L} x2={W - PAD_R} y1={y(v)} y2={y(v)} stroke={v === 0 ? '#d1d5db' : BORDER} strokeWidth={1} />
          <text x={PAD_L - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill={MUTED}>{formatMoneyShort(v)}</text>
        </g>
      ))}

      {bars.map((b, i) => {
        const v = valueOf(b)
        // **0 인 칸은 아무것도 그리지 않는다** — 막대도, 금액도, 달성률도. 높이 0 짜리
        // 막대를 그리면 바닥에 짧은 선 조각으로 남아 실적이 있는 것처럼 보였다.
        const has = v > 0
        const cx = PAD_L + slot * i + slot / 2
        // 축을 넘긴 칸은 비율이 1 에서 멈춘다(barShapeOf) — 축 끝까지 그리고 끊김을 표시한다.
        const shape = barShapeOf(v, axisMax)
        // 아주 작은 값도 「선」이 아니라 막대로 읽히게 최소 높이를 준다.
        const barH = has ? Math.max(3, PLOT_H * shape.ratio) : 0
        const ach = achieveOf(b)
        const t = targetOf(b)
        /**
         * 포캐스트 막대 — **실적 옆에 따로** 선다 (2026-12-02 v3).
         *   지난 칸   실적만(화면이 fc 를 주지 않는다)
         *   현재 칸   실적(파랑) · 포캐스트(보라) 두 막대 나란히
         *   미래 칸   포캐스트만 — 가운데 선다
         */
        const fc = fcOf(b)
        const fcTotal = fc ? layerTotal(fc) : 0
        const hasFc = fcTotal > 0
        const fcShape = barShapeOf(fcTotal, axisMax)
        const fcH = hasFc ? Math.max(3, PLOT_H * fcShape.ratio) : 0
        // 아래 수주 층은 제 비율만큼, 위 진행 층은 **남은 높이**다 — 축에서 잘려도
        // 두 층의 합이 막대 높이와 어긋나지 않는다.
        const fcLow = fc ? Math.min(hOf(fc.order), fcH) : 0
        const fcHigh = Math.max(0, fcH - fcLow)
        // 둘이 함께 서면 폭을 좁히고 사이를 띄운다. 혼자 서면 제자리(가운데)다.
        const paired = has && hasFc
        const w = barW
        const actX = paired ? cx - PAIR_GAP / 2 - w : cx - w / 2
        const fcX = paired ? cx + PAIR_GAP / 2 : cx - w / 2
        return (
          <g key={b.key}>
            {/* 과녁 — 칸 전체. 투명한 사각형을 **맨 아래** 깔아 작은 막대도 누르게 한다.

                ⚠ **그래프 안에서만** 받는다(2026-12-02). 자리는 뷰박스 좌표고
                (x·y·width·height), 아래 끝은 PAD_T + PLOT_H + LABEL_ROW = 라벨 한 줄까지다
                — H(220) 안이다. 화면에 깔리는 판(position fixed·absolute)은 **쓰지 않는다**:
                그런 판은 한 번 어긋나면 그래프 밖의 단추·사이드바까지 덮어 버린다.
                위에 그려지는 것들(막대·금액·라벨·끊김 띠)은 손길을 받지 않는다
                (pointerEvents: none) — 그래서 칸 어디를 눌러도 같은 칸이 고른다. */}
            {onPick && (
              <rect
                x={cx - slot / 2} y={PAD_T} width={slot} height={PLOT_H + LABEL_ROW}
                fill="transparent" style={{ cursor: 'pointer' }}
                onClick={() => onPick(b.key)}
              >
                <title>{b.label}</title>
              </rect>
            )}
            {/* 현재 칸 — **옅은 띠**를 뒤에 깐다(2026-12-02 v3 · 시안 A안). 막대보다 먼저
                그려야 뒤에 선다. 고른 칸의 강조는 종전대로 막대 색과 라벨 밑줄이다. */}
            {b.isNow && (
              <rect x={cx - slot / 2 + 4} y={PAD_T} width={Math.max(0, slot - 8)} height={PLOT_H}
                rx={6} fill={`url(#${bandId})`} style={{ pointerEvents: 'none' }} />
            )}
            {/* 실적 막대 — 고른 칸(또는 오늘이 든 칸)만 **진한 쪽**이다. 과거·현재 모두 원색이고,
                현재 칸은 뒤의 띠와 라벨 밑줄이 가리킨다(2026-12-02 v4, 1절 1-1). */}
            {has && (
              <>
                <BarAnimate x={actX} height={barH} width={w} color={isPicked(b) ? pickedColor : color} />
                {/* 넘친 칸 — 축 끝에서 끊겼음을 띠로, 금액 뒤의 ▲ 로 알린다. */}
                {shape.over && <BreakBands x={actX} width={w} top={BASE_Y - barH} />}
                <text x={actX + w / 2} y={BASE_Y - barH - 6} textAnchor="middle" fontSize={11} fontWeight={700} fill={color} style={{ pointerEvents: 'none' }}>
                  {formatMoneyShort(v)}{shape.over ? ' ▲' : ''}
                </text>
              </>
            )}
            {/* ── 포캐스트 막대 — **실적 옆에 따로** (2026-12-02 v3) ──────────────
                한 막대 안에서 아래가 「수주 단계」(진한 보라), 위가 「그 외 진행」(빗금).
                v2 에서는 실적 **위에** 쌓았는데, 겹쳐 놓으니 「어디까지가 실적인가」를
                눈이 매번 다시 재야 했다. 옆에 세우면 두 수가 서로를 가리지 않는다.
                금액은 **합**을 한 줄로 적는다 — 층마다 적으면 미래 칸이 글자로 덮인다. */}
            {hasFc && (
              <g style={{ pointerEvents: 'none' }}>
                {fcLow > 0 && (
                  <rect x={fcX} y={BASE_Y - fcLow} width={w} height={fcLow}
                    rx={fcHigh > 0 ? 0 : 3} fill={CHART_FORECAST} />
                )}
                {fcHigh > 0 && (
                  <rect x={fcX} y={BASE_Y - fcH} width={w} height={fcHigh}
                    rx={3} fill={`url(#${hatchId})`} />
                )}
                {fcShape.over && <BreakBands x={fcX} width={w} top={BASE_Y - fcH} />}
                <text x={fcX + w / 2} y={BASE_Y - fcH - 6} textAnchor="middle" fontSize={11} fontWeight={700} fill={CHART_FORECAST}>
                  {formatMoneyShort(fcTotal)}{fcShape.over ? ' ▲' : ''}
                </text>
              </g>
            )}
            {/* 칸마다 목표가 다를 때(연도별) — 그 칸 폭만큼만 선을 긋는다. */}
            {!sameTarget && t > 0 && t <= axisMax && (
              <line
                x1={cx - slot / 2 + 6} x2={cx + slot / 2 - 6} y1={y(t)} y2={y(t)}
                stroke={CHART_ORANGE} strokeWidth={2} strokeDasharray="6 4"
              />
            )}
            <text x={cx} y={BASE_Y + 15} textAnchor="middle" fontSize={12} fontWeight={700} fill={isPicked(b) ? CHART_BLUE : TEXT} style={{ pointerEvents: 'none' }}>
              {b.label}{has && ach !== null ? ` ${ach.toFixed(0)}%` : ''}
            </text>
            {/* 고른 칸 — 라벨 아래 2px 파란 밑줄 하나. 배경 띠도 테두리도 없다. */}
            {isPicked(b) && (
              <rect x={cx - 18} y={BASE_Y + 19} width={36} height={2} fill={CHART_BLUE} rx={1} />
            )}
            {b.sub && (
              <text x={cx} y={BASE_Y + 26} textAnchor="middle" fontSize={10} fill={MUTED}>{b.sub}</text>
            )}
            {/* 달성률은 2026-11-27(1-4)에 **라벨과 한 줄**로 합쳤다 — 「11월 22%」.
                줄이 셋이던 것이 둘이 되어 카드가 그만큼 낮아진다. */}
          </g>
        )
      })}

      {/* 목표 — 주황 가로선 하나. 금액은 왼쪽 제목 아래에 있다(선 끝에 또 적지 않는다). */}
      {sameTarget && commonTarget > 0 && commonTarget <= axisMax && (
        <line x1={PAD_L} x2={W - PAD_R} y1={y(commonTarget)} y2={y(commonTarget)} stroke={CHART_ORANGE} strokeWidth={2} strokeDasharray="6 4" />
      )}
    </svg>
  )
}

/** 범례 한 조각 — 막대는 네모, 목표는 선. */
export function Legend({ color, label, line, fade }: {
  color: string; label: string; line?: boolean
  /** 옅기 — 포캐스트 층의 조각이 그 층과 같은 옅기로 선다(FC_*_OPACITY). */
  fade?: number
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
      {line
        ? <div style={{ width: 16, height: 2, background: color, borderRadius: 1 /* 2px 선의 끝 — 토큰 밖 예외 */ }} />
        : <div style={{ width: 11, height: 11, borderRadius: R.tag, background: color, opacity: fade ?? 1 }} />}
      {label}
    </div>
  )
}

/**
 * 범례 다섯 조각 — 두 그래프가 같은 글자를 쓴다 (2026-12-02 v2).
 *
 * 포캐스트는 **수주 그래프에만** 선다(v3) — 매출의 예상 시점을 적는 칸이 어디에도
 * 없어서다. 그래서 범례의 보라 둘도 수주 쪽 이야기다.
 */
export function ChartLegend() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 11, color: GRAY }}>
      <Legend color={CHART_BLUE} label="수주액" />
      <Legend color={CHART_GREEN} label="매출액" />
      <Legend color={CHART_FORECAST} label="포캐스트 · 수주 단계" />
      <Legend color={CHART_FORECAST} label="포캐스트 · 진행" fade={FC_OPEN_OPACITY} />
      <Legend color={CHART_ORANGE} label="목표" line />
    </div>
  )
}

/** 보조 지표 한 칸 — 높이 70px 로 눌러 담는다(스크롤을 만들지 않으려고). */
function Box({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div style={{ background: BAND_BG, borderRadius: R.control, padding: '8px 10px', border: `1px solid ${BORDER}`, minWidth: 0, height: 70, boxSizing: 'border-box', overflow: 'hidden' }}>
      <div style={{ fontSize: 10, color: GRAY, marginBottom: 3 }}>{label}</div>
      <div className="num" style={{ fontSize: 13, fontWeight: 800, color: color || TEXT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</div>
      {sub && <div className="num" style={{ fontSize: 10, color: MUTED, fontWeight: 600, marginTop: 3, lineHeight: '13px' }}>{sub}</div>}
    </div>
  )
}

/** 월평균 필요액 — 이미 넘겼으면 「달성」, 목표가 없거나 남은 달이 없으면 「-」. */
const needText = (v: number | 'done' | null) => (v === 'done' ? '달성' : v === null ? '-' : `₩${numKR(v)}`)

/**
 * 보조 지표 다섯 — 「지금 어디쯤인가」와 「앞으로 얼마씩 해야 하는가」.
 * 개인·사업부가 **같은 다섯 칸**을 본다(집계 범위만 다르다).
 */
export function SummaryBoxes({ sum }: { sum: YearSummary }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10, marginTop: 10 }}>
      <Box label="연간 누적 수주" value={`₩${numKR(sum.orderedAmt)}`} color={CHART_BLUE}
        sub={sum.orderAchieve === null ? '목표 미설정' : `달성률 ${sum.orderAchieve.toFixed(0)}% · 목표 ₩${numKR(sum.orderTarget)}`} />
      <Box label="연간 누적 매출" value={`₩${numKR(sum.revenueAmt)}`} color={CHART_GREEN}
        sub={sum.salesAchieve === null ? '목표 미설정' : `달성률 ${sum.salesAchieve.toFixed(0)}% · 목표 ₩${numKR(sum.salesTarget)}`} />
      <Box label="누적 순이익" value={sum.profitAmt > 0 ? `₩${numKR(sum.profitAmt)}` : '-'} color={CHART_GREEN}
        sub={sum.profitRate === null ? '매출 없음' : `이익률 ${sum.profitRate.toFixed(1)}%`} />
      <Box label="월평균 필요액" value={`수주 ${needText(sum.needOrder)}`}
        sub={`매출 ${needText(sum.needSales)} · 남은 ${sum.remaining}개월`} />
      <Box label="견적중 잔량" value={`₩${numKR(sum.pendingAmt)}`} sub={`${sum.pendingCnt}건`} />
    </div>
  )
}
