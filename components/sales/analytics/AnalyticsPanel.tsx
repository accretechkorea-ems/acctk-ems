'use client'

/**
 * **분석 탭 — 한 장짜리 본문** (2026-12-04, 야간 7부-2 [5]-1).
 *
 * ── 받는 것 ────────────────────────────────────────────────────────────────
 *   `orderQuotes` — **화면이 이미 거른 수주 건**이다(기간·팀이 걸려 있다).
 *   거르기를 여기서 다시 하지 않는다. 실적 탭과 **같은 줄**을 봐야 두 탭의 수가
 *   어긋나지 않는다 — 어긋나면 둘 다 못 믿는다.
 *
 * ── ⚠ 판단 필요 — 매출 날짜 ───────────────────────────────────────────────
 *   지시는 「매출 = order_completed_at」이었는데, 실적 탭은 지금
 *   `tax_invoice_completed_at` 로 센다(lib/salesStats.ts 의 inRevenuePeriod).
 *   한 화면의 두 탭이 다른 날짜로 세면 **같은 기간에 다른 매출**이 뜬다. 그래서
 *   이 절에서는 **실적 탭과 같은 함수**를 쓰고, 어느 쪽이 옳은지는 보고서에
 *   「판단 필요」로 올린다. 바꿀 때는 **한 함수만** 고치면 두 탭이 함께 따라온다.
 *
 * ── 구역 점프 ──────────────────────────────────────────────────────────────
 *   다섯 묶음을 탭으로 또 나누면 「어디에 뭐가 있더라」가 된다. 한 장으로 늘어놓고
 *   위에 **점프 링크 한 줄**을 둔다. 링크는 `scrollIntoView` 로 움직인다 — 주소에
 *   `#구역` 을 남기지 않는다(뒤로 가기가 탭 사이를 오가게 되면 더 헷갈린다).
 */

import { useMemo, useRef } from 'react'
import {
  ANALYTICS_SECTIONS, ANALYTICS_CARDS, cardsOf, collectingNote,
  byCategory, byForm, byChannel, byCustomer, paretoOf,
  profitByCategory, profitBuckets, lowProfitRows,
  funnelOf, lostByReason, lostByCompetitor, lostBlankRate,
  repairsDone, repairRevenue, repairsByType, repairsByMonth, devicesInstalled,
  type AnalyticsQuote, type AnalyticsOpp, type AnalyticsLost, type SectionId,
  type AnalyticsRepair, type AnalyticsDevice,
} from '@/lib/salesAnalytics'
import AnalyticsCard from './AnalyticsCard'
import RankBars, { type RankRow } from './RankBars'
import { krwShort } from '@/lib/forecastBoard'
import { isGeneral20Form } from '@/lib/quoteForms'
import { BORDER, CARD_BG, MUTED, SUB, TEXT } from '@/components/common/ui'
import { R } from '@/lib/radius'
import { Z } from '@/lib/zIndex'

/** 카드 격자 — 넓은 화면은 셋, 좁으면 하나로 접힌다(`auto-fill` 이 알아서 센다). */
const GRID: React.CSSProperties = {
  display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12,
}

export default function AnalyticsPanel({
  orderQuotes, opps, lostRows, categoryLabel, reasonLabel, lostCounts, service, inPeriod, months, supplyOf,
  stickyTop = 50,
}: {
  /** 화면이 이미 거른 **수주** 건(기간·팀). */
  orderQuotes: readonly AnalyticsQuote[]
  /**
   * 영업기회 — **기간을 걸지 않는다**(2026-12-04, [5]-2). 깔때기는 「지금 어디에
   * 몇 건이 서 있나」를 묻는 그림이라, 기간을 걸면 「12월에 만든 건」만 세어
   * 파이프라인이 텅 빈 것처럼 보인다. 팀 필터는 그대로 탄다.
   */
  opps: readonly AnalyticsOpp[]
  /** 기준일 이후 실주 건(팀 필터가 걸려 있다). */
  lostRows: readonly AnalyticsLost[]
  /** 분류 코드 → 이름. 등록표(quote_categories)에서 온다. */
  categoryLabel: (code: string) => string
  /** 실주 사유 id → 이름. 등록표(lost_reasons)에서 온다. */
  reasonLabel: (id: number) => string
  /** 실주 카드가 적을 수 — 「채워진 건 / 기준일 이후 전체」. */
  lostCounts: { reason: number; competitor: number; total: number }
  /**
   * 서비스·장비 — **「분석」 탭을 처음 눌렀을 때** 화면이 읽어 넘긴다(2026-12-04, [5]-3).
   * 아직 안 읽었으면 `null` 이다 — 그때는 카드가 「불러오는 중」을 적는다.
   * 빈 배열과 `null` 은 다르다: 앞은 **0 건**, 뒤는 **아직 모름**이다.
   */
  service: { repairs: readonly AnalyticsRepair[]; devices: readonly AnalyticsDevice[] } | null
  /** 그 기간인가 — **실적 탭과 같은 함수**를 그대로 받는다(여기서 날짜를 가르지 않는다). */
  inPeriod: (d: string) => boolean
  /** 기간에 든 달들 「YYYY-MM」 — 건수가 0 인 달도 자리를 남기려고 받는다. */
  months: readonly string[]
  /** 견적 금액 — 수리 매출이 이어진 견적에서 값을 가져온다. */
  supplyOf: (quoteId: number) => number | null
  /**
   * 구역 점프 줄이 **따라 내려올 때 멈추는 높이**(px). 기본 50 (2026-12-04, [6]).
   *
   * 실적 현황에서는 위에 탭 줄이 있어 50 이 맞는다. **모달 안에서는 0** 이다 —
   * 모달은 제 머리줄이 따로 있고 본문만 구르므로, 50 을 그대로 쓰면 머리줄 아래에
   * **빈 띠**가 생긴다(실제로 그렇게 떴다). 기본값을 그대로 두어 실적 현황의 모양은
   * 한 픽셀도 바뀌지 않는다 — 부르는 쪽이 다를 때만 넘긴다.
   */
  stickyTop?: number
}) {
  const refs = useRef<Record<string, HTMLDivElement | null>>({})

  const mix = useMemo(() => {
    const cat = byCategory(orderQuotes, categoryLabel)
    const form = byForm(orderQuotes, isGeneral20Form)
    const channel = byChannel(orderQuotes)
    const customer = byCustomer(orderQuotes)
    return { cat, form, channel, customer, pareto: paretoOf(customer) }
  }, [orderQuotes, categoryLabel])

  const profit = useMemo(() => ({
    byCat: profitByCategory(orderQuotes, categoryLabel),
    buckets: profitBuckets(orderQuotes),
    low: lowProfitRows(orderQuotes),
  }), [orderQuotes, categoryLabel])

  const lost = useMemo(() => ({
    funnel: funnelOf(opps),
    reason: lostByReason(lostRows, reasonLabel),
    competitor: lostByCompetitor(lostRows),
    blank: lostBlankRate(lostRows),
  }), [opps, lostRows, reasonLabel])

  const svc = useMemo(() => {
    if (!service) return null
    const done = repairsDone(service.repairs, inPeriod)
    return {
      done,
      revenue: repairRevenue(done, supplyOf),
      byType: repairsByType(done),
      byMonth: repairsByMonth(done, months),
      install: devicesInstalled(service.devices, inPeriod),
    }
  }, [service, inPeriod, months, supplyOf])

  const asRows = (slices: readonly { key: string; label: string; value: number; count: number }[], limit = 6): RankRow[] =>
    slices.slice(0, limit).map(s => ({ key: s.key, label: s.label, value: s.value, text: krwShort(s.value), sub: `${s.count}건` }))

  const jump = (id: SectionId) => refs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const body: Record<string, React.ReactNode> = {
    'mix-category': <RankBars rows={asRows(mix.cat)} />,
    'mix-form': <RankBars rows={asRows(mix.form)} />,
    'mix-channel': <RankBars rows={asRows(mix.channel)} />,
    'mix-customer': <RankBars rows={asRows(mix.customer, 10)} />,
    'mix-pareto': <ParetoBody {...mix.pareto} />,
    'profit-category': (
      <RankBars rows={profit.byCat.slice(0, 6).map(s => ({
        key: s.key, label: s.label, value: s.rate ?? 0,
        text: s.rate == null ? '—' : `${s.rate}%`, sub: `${s.count}건`,
      }))} emptyText="원가가 적힌 건이 없습니다" />
    ),
    'profit-spread': (
      <RankBars rows={profit.buckets.map(s => ({ key: s.key, label: s.label, value: s.value, text: `${s.value}건` }))}
        emptyText="원가가 적힌 건이 없습니다" />
    ),
    'profit-low': <LowProfitBody rows={profit.low} />,
    // ⚠ 깔때기는 **값 큰 차례로 세우지 않는다** — 단계 차례가 곧 그림의 뜻이다.
    'pipe-funnel': (
      <RankBars rows={lost.funnel.map(s => ({ key: s.key, label: s.label, value: s.count, text: `${s.count}건`, sub: s.value > 0 ? krwShort(s.value) : undefined }))}
        emptyText="열려 있는 영업기회가 없습니다" />
    ),
    // ⚠ 실주 사유·경쟁사는 **적힌 줄이 있을 때만** 속을 넘긴다. 한 줄도 없으면
    //   카드가 「자료 쌓이는 중」을 적는다(AnalyticsCard 의 draws).
    'lost-reason': lostCounts.reason > 0
      ? <RankBars rows={lost.reason.map(s => ({ key: s.key, label: s.label, value: s.count, text: `${s.count}건` }))} />
      : undefined,
    'lost-competitor': lostCounts.competitor > 0
      ? <RankBars rows={lost.competitor.map(s => ({ key: s.key, label: s.label, value: s.count, text: `${s.count}건` }))} />
      : undefined,
    // ⚠ 이 카드만은 **0 건이어도 뜻이 있다** — 「아직 아무도 안 적었다」가 곧 답이다.
    'lost-blank': <BlankRateBody {...lost.blank} />,
    // ⚠ 아직 안 읽었으면 **「불러오는 중」**이다 — 0 을 그리면 「수리가 없다」로 읽힌다.
    'svc-revenue': svc ? <RepairRevenueBody {...svc.revenue} /> : <LoadingBody />,
    'svc-count': svc
      ? <RankBars rows={svc.byMonth.map(s => ({ key: s.key, label: s.label, value: s.count, text: `${s.count}건` }))}
          emptyText="그 기간에 고친 건이 없습니다" />
      : <LoadingBody />,
    'svc-type': svc
      ? <RankBars rows={svc.byType.slice(0, 6).map(s => ({ key: s.key, label: s.label, value: s.count, text: `${s.count}건` }))}
          emptyText="그 기간에 고친 건이 없습니다" />
      : <LoadingBody />,
    'svc-install': svc ? <InstallBody {...svc.install} /> : <LoadingBody />,
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* 구역 점프 — 필터 바 아래에 **따라 내려온다**(카드가 길어 아래로 굴리므로). */}
      <div style={{
        background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.control,
        padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap',
        position: 'sticky', top: stickyTop, zIndex: Z.inPage,
      }}>
        <span style={{ fontSize: 11, color: MUTED, fontWeight: 600, marginRight: 2 }}>구역</span>
        {ANALYTICS_SECTIONS.map(s => (
          <button key={s.id} type="button" onClick={() => jump(s.id)}
            title={s.hint}
            style={{
              padding: '4px 10px', borderRadius: R.pill, border: `1px solid ${BORDER}`,
              background: CARD_BG, color: SUB, fontSize: 11, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
            }}>
            {s.title}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        {/* 몇 장이 실제로 그려지는지 숨기지 않는다 — 빈 카드가 많다는 것 자체가 할 일 목록이다. */}
        <span style={{ fontSize: 11, color: MUTED }}>
          {ANALYTICS_CARDS.filter(c => c.status === 'ready').length} / {ANALYTICS_CARDS.length}장 그려짐
        </span>
      </div>

      {ANALYTICS_SECTIONS.map(s => (
        <div key={s.id} ref={el => { refs.current[s.id] = el }} style={{ scrollMarginTop: 100 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
            <span style={{ fontSize: 15, fontWeight: 800, color: TEXT, letterSpacing: '-0.3px' }}>{s.title}</span>
            <span style={{ fontSize: 11, color: MUTED }}>{s.hint}</span>
          </div>
          <div style={GRID}>
            {cardsOf(s.id).map(c => (
              <AnalyticsCard key={c.id} spec={c} note={noteFor(c.id, lostCounts)}>
                {body[c.id]}
              </AnalyticsCard>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** 실주 세 카드가 적을 글 — 분모는 **기준일 이후** 실주 건이다(그 전은 비어 있는 게 정상). */
function noteFor(cardId: string, c: { reason: number; competitor: number; total: number }): string | undefined {
  if (cardId === 'lost-reason' || cardId === 'lost-blank') return collectingNote(c.reason, c.total)
  if (cardId === 'lost-competitor') return collectingNote(c.competitor, c.total)
  return undefined
}

/**
 * 사유 **미입력** — 큰 수는 「안 적힌 비율」이다(카드 제목이 그 말이다).
 *
 * ⚠ 적힌 비율(`rate`)을 그대로 크게 띄우면 **뜻이 뒤집힌다** — 「사유 미입력」 카드에
 *   0% 가 떠 있으면 「미입력이 0%」, 곧 다 적혔다는 말로 읽힌다. 실제로는 그 반대였다.
 * ⚠ 실주가 **0 건일 때는 비율을 쓰지 않는다.** 0/0 은 0% 가 아니라 **잴 것이 없는** 것이고,
 *   0% 로 적으면 그 또한 「다 적혔다」로 읽힌다.
 */
function LoadingBody() {
  return <div style={{ fontSize: 11, color: MUTED, textAlign: 'center', padding: '18px 0' }}>불러오는 중…</div>
}

/**
 * 수리 매출 — ⚠ **견적이 안 붙은 건은 0 이 아니라 「모름」**이다. 0 으로 더하면
 *   「공짜로 고쳤다」가 되고 매출이 조용히 줄어든다. 그 건수를 함께 적는다.
 */
function RepairRevenueBody({ amount, withQuote, noQuote }: { amount: number; withQuote: number; noQuote: number }) {
  if (withQuote === 0 && noQuote === 0) {
    return <div style={{ fontSize: 11, color: MUTED, textAlign: 'center', padding: '18px 0' }}>그 기간에 고친 건이 없습니다</div>
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
      <span className="num" style={{ fontSize: 28, fontWeight: 800, color: TEXT, letterSpacing: '-0.5px' }}>{krwShort(amount)}</span>
      <span style={{ fontSize: 11, color: SUB, textAlign: 'center', lineHeight: 1.6 }}>
        견적이 이어진 {withQuote}건의 합입니다
        {noQuote > 0 && <><br />견적이 없는 {noQuote}건은 금액을 모릅니다</>}
      </span>
    </div>
  )
}

function InstallBody({ total, noDate, byCategory }: { total: number; noDate: number; byCategory: readonly { key: string; label: string; count: number }[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
      <span className="num" style={{ fontSize: 28, fontWeight: 800, color: TEXT, letterSpacing: '-0.5px' }}>{total}대</span>
      <span style={{ fontSize: 11, color: SUB, textAlign: 'center', lineHeight: 1.6 }}>
        {byCategory.length > 0
          ? byCategory.slice(0, 3).map(c => `${c.label} ${c.count}`).join(' · ')
          : '그 기간에 설치한 장비가 없습니다'}
        {/* ⚠ 설치일이 빈 줄은 기간을 물을 수 없어 뺐다 — 조용히 빼면 합이 안 맞는 까닭을 모른다. */}
        {noDate > 0 && <><br />설치일이 빈 {noDate}대는 세지 않았습니다</>}
      </span>
    </div>
  )
}

function BlankRateBody({ filled, total, rate }: { filled: number; total: number; rate: number }) {
  if (total === 0) {
    return (
      <div style={{ fontSize: 11, color: MUTED, textAlign: 'center', padding: '18px 0', lineHeight: 1.6 }}>
        기준일 이후 실주가 아직 없습니다
        <br />— 잴 것이 없습니다
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
      <span className="num" style={{ fontSize: 28, fontWeight: 800, color: TEXT, letterSpacing: '-0.5px' }}>{100 - rate}%</span>
      <span style={{ fontSize: 11, color: SUB, textAlign: 'center', lineHeight: 1.6 }}>
        기준일 이후 실주 {total}건 중 {total - filled}건에 사유가 비어 있습니다
      </span>
    </div>
  )
}

function ParetoBody({ topCount, total, share, topValue, allValue }: {
  topCount: number; total: number; share: number; topValue: number; allValue: number
}) {
  if (total === 0) {
    return <div style={{ fontSize: 11, color: MUTED, textAlign: 'center', padding: '18px 0' }}>그 기간에 수주한 고객이 없습니다</div>
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
      <span className="num" style={{ fontSize: 28, fontWeight: 800, color: TEXT, letterSpacing: '-0.5px' }}>{share}%</span>
      <span style={{ fontSize: 11, color: SUB, textAlign: 'center', lineHeight: 1.6 }}>
        상위 {topCount}곳(전체 {total}곳의 20%)이 {krwShort(topValue)} —
        <br />전체 {krwShort(allValue)} 중
      </span>
    </div>
  )
}

function LowProfitBody({ rows }: { rows: readonly { quoteId: number; quoteNumber: string; company: string; supply: number; rate: number }[] }) {
  if (rows.length === 0) {
    return <div style={{ fontSize: 11, color: MUTED, textAlign: 'center', padding: '18px 0' }}>이익률 10% 아래인 건이 없습니다</div>
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      {rows.map(r => (
        <div key={r.quoteId} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
          <span style={{ width: 92, flexShrink: 0, color: SUB, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.company}>{r.company}</span>
          <span style={{ flex: 1, color: MUTED, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.quoteNumber}</span>
          <span className="num" style={{ color: TEXT, fontWeight: 700, whiteSpace: 'nowrap' }}>{krwShort(r.supply)}</span>
          <span className="num" style={{ color: MUTED, minWidth: 38, textAlign: 'right', whiteSpace: 'nowrap' }}>{r.rate}%</span>
        </div>
      ))}
    </div>
  )
}
