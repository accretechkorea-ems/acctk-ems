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
  type AnalyticsQuote, type SectionId,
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

export default function AnalyticsPanel({ orderQuotes, categoryLabel, lostCounts }: {
  /** 화면이 이미 거른 **수주** 건(기간·팀). */
  orderQuotes: readonly AnalyticsQuote[]
  /** 분류 코드 → 이름. 등록표(quote_categories)에서 온다. */
  categoryLabel: (code: string) => string
  /** 실주 카드가 적을 수 — 「채워진 건 / 기준일 이후 전체」. */
  lostCounts: { reason: number; competitor: number; total: number }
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
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* 구역 점프 — 필터 바 아래에 **따라 내려온다**(카드가 길어 아래로 굴리므로). */}
      <div style={{
        background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.control,
        padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap',
        position: 'sticky', top: 50, zIndex: Z.inPage,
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
