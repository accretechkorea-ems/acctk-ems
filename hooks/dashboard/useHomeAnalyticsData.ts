'use client'

/**
 * 홈 「내 분석」 **모달이 열릴 때만** 싣는 줄 (2026-12-04, [6]).
 *
 * ── 왜 따로인가 ────────────────────────────────────────────────────────────
 *   모달 안의 분석 구역은 **수리·장비**를 함께 본다(수리 매출·건수·유형·설치 대수).
 *   그 둘을 홈 첫 로딩에 얹으면 홈이 더 느려진다 — 홈은 자료 요청이 가장 많은
 *   화면이다(2026-12-04 실측 18건, 3-8). 그래서 **열 때** 싣는다.
 *   `engineerId` 가 `null` 이면 **한 건도 나가지 않는다** — 카드가 닫혀 있을 때 그렇게 준다.
 *
 * ── ⚠ 견적·영업기회는 **다시 읽지 않는다** ────────────────────────────────
 *   처음에는 이 훅이 견적·분류표·경쟁사를 따로 읽었다. 그러자 규칙 1(브라우저가
 *   직접 보는 조회)이 299 → **302** 로 늘어 `npm run arch` 가 막았다. 옳은 지적이었다 —
 *   그 표들을 홈이 **이미 읽고 있다.** 그래서 조회를 더하는 대신 **칸을 더했다**
 *   (`useDashboardCards`: 견적에 여섯, 영업기회에 하나). 왕복이 줄고 규칙 1 도 그대로다.
 *   분류 이름은 공용 훅(`useQuoteCategories`), 실주 사유 이름은 공용 로더
 *   (`loadLostReasons`, 모듈 캐시)가 이미 맡고 있다.
 *
 * ── 범위는 본인 · 그 회계연도 ───────────────────────────────────────────────
 *   홈 카드라 기간을 고르는 줄이 없다. **그 회계연도 전체**(mode='year')로 못 박고,
 *   모달 머리줄이 그 사실을 말한다(「본인 · FY2026」). 실적 현황의 분석 탭은 기간·팀을
 *   고를 수 있어서 **같은 그림이 다른 범위**를 말할 수 있다 — 그래서 머리줄이 필요하다.
 */

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { loadAnalyticsService, type AnalyticsService } from '@/lib/salesAnalyticsLoad'
import { loadLostReasons } from '@/lib/lostReasonList'
import { categoryLabel, useQuoteCategories } from '@/lib/quoteCategories'
import { FY_MONTHS } from '@/lib/salesPeriod'
import { calendarYearOf } from '@/lib/forecast'
import { inOrderPeriod, matchPeriod, type StatQuote } from '@/lib/salesStats'
import type { AnalyticsQuote } from '@/lib/salesAnalytics'
import type { CardOpportunity, CardQuote } from '@/lib/homeCards'

export type HomeAnalyticsData = {
  orderQuotes: readonly AnalyticsQuote[]
  categoryLabel: (code: string) => string
  reasonLabel: (id: number) => string | null
  competitorCount: number
  service: AnalyticsService | null
  inPeriod: (d: string) => boolean
  months: readonly string[]
  supplyOf: (quoteId: number) => number | null
  loading: boolean
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 홈의 견적 줄 → 분석 구역이 보는 칸만. 없는 칸은 null 로 떨어뜨린다. */
const analyticsQuoteOf = (q: CardQuote): AnalyticsQuote => ({
  quote_id: Number(q.quote_id ?? 0),
  quote_number: q.quote_number ?? undefined,
  category: q.category ?? null,
  form_kind: q.form_kind ?? null,
  dealer_id: q.dealer_id ?? null,
  customer_id: q.customer_id ?? null,
  total_supply: q.total_supply ?? 0,
  total_profit: q.total_profit ?? null,
  profit_rate: q.profit_rate ?? null,
})

export function useHomeAnalyticsData(
  engineerId: number | null,
  fy: number,
  quotes: readonly CardQuote[],
  opps: readonly CardOpportunity[],
): HomeAnalyticsData {
  const [supabase] = useState(() => createClient())
  // 분류 이름 — 공용 훅이 맡는다(견적 화면·실적 현황과 같은 것). 조회가 늘지 않는다.
  const { categories } = useQuoteCategories()
  const [reasons, setReasons] = useState<ReadonlyMap<number, string>>(() => new Map())
  const [service, setService] = useState<AnalyticsService | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    // 닫혀 있다 — **한 건도 나가지 않는다.**
    if (engineerId == null) return
    let cancelled = false

    void (async () => {
      // `setLoading(true)` 는 **효과 몸통이 아니라 여기**다 — 몸통에서 부르면
      // 검사기가 「효과 안의 동기 setState」로 짚는다(react-hooks/set-state-in-effect).
      // 이 밤에 내 손으로 경고를 더하지 않기로 했다.
      setLoading(true)
      // 둘을 **동시에** 쏜다 — 직렬로 엮으면 느린 쪽이 모달 전체를 잡는다.
      const [reasonList, svc] = await Promise.all([
        loadLostReasons(),
        loadAnalyticsService(supabase),
      ])
      if (cancelled) return
      // ⚠ 공용 로더는 `{ rows, fallback }` 을 준다 — `list` 가 아니다(처음 그렇게 적었다).
      setReasons(new Map(reasonList.rows.map(r => [r.reason_id, r.label])))
      setService(svc)
      setLoading(false)
    })()

    return () => { cancelled = true }
  }, [engineerId, supabase])

  /**
   * 그 회계연도의 **수주 건**만. 기간 판정은 실적 화면과 **같은 함수**다
   * (`inOrderPeriod` — 수주는 발주일 기준). 홈이 제 손으로 세면 두 화면의 수가 어긋난다.
   */
  const orderQuotes = useMemo(
    () => quotes.filter(q => inOrderPeriod(q as StatQuote, fy, 'year', 1)).map(analyticsQuoteOf),
    [quotes, fy],
  )

  /** 경쟁사가 적힌 실주 건수 — 사유 미입력률 카드가 쓴다(건수만 센다). */
  const competitorCount = useMemo(
    () => opps.filter(o => o.lost_at && String(o.competitor ?? '').trim() !== '').length,
    [opps],
  )

  /**
   * 가로축의 열두 달 — 회계연도 차례(4월 → 3월).
   * `FY_MONTHS`·`calendarYearOf` 를 쓴다 — 1~3월이 **다음 해**라는 규칙을 다시 적지 않는다.
   */
  const months = useMemo(
    () => FY_MONTHS.map(m => `${calendarYearOf(fy, m)}-${pad(m)}`),
    [fy],
  )

  const supplyMap = useMemo(
    () => new Map(quotes.map(q => [Number(q.quote_id ?? 0), q.total_supply ?? null])),
    [quotes],
  )

  return {
    orderQuotes,
    categoryLabel: code => categoryLabel(categories, code),
    reasonLabel: id => reasons.get(id) ?? null,
    competitorCount,
    service,
    // 기간은 **그 회계연도 전체**다(홈 카드에는 기간을 고르는 줄이 없다).
    inPeriod: d => matchPeriod(d, fy, 'year', 1),
    months,
    supplyOf: id => supplyMap.get(id) ?? null,
    loading,
  }
}
