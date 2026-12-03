'use client'

/**
 * **가로 막대 순위** — 분석 카드 속을 채우는 한 가지 모양 (2026-12-04, 야간 7부-2 [5]-1).
 *
 * ── 왜 도넛이 아니라 막대인가 ───────────────────────────────────────────────
 *   조각 넓이는 눈으로 견주기 어렵다(두 조각이 비슷하면 어느 쪽이 큰지 모른다).
 *   같은 바닥에서 뻗는 가로 막대는 길이를 바로 견준다. 이름이 길어도 왼쪽에 눕힐
 *   자리가 있고, 수가 늘어도 아래로 이어진다.
 *
 * ⚠ **새 색을 만들지 않는다.** 한 카드 안에서 조각을 색으로 가르지도 않는다 —
 *   순위는 길이가 말하고, 색은 한 가지(`CHART_COLORS.blue`)다. 색을 여섯 개 돌리면
 *   「파란 것이 무슨 뜻이지」를 묻게 된다.
 */

import { CHART_COLORS } from '@/lib/categoryColors'
import { BAND_BG, MUTED, SUB, TEXT } from '@/components/common/ui'
import { R } from '@/lib/radius'

export type RankRow = {
  key: string
  label: string
  /** 막대 길이를 정하는 값. */
  value: number
  /** 오른쪽에 적을 글자(금액 축약·백분율 등) — 부르는 쪽이 만든다. */
  text: string
  /** 「3건」처럼 덧붙일 작은 글자. */
  sub?: string
}

export default function RankBars({ rows, emptyText = '그 기간에 해당하는 건이 없습니다' }: {
  rows: readonly RankRow[]
  emptyText?: string
}) {
  if (rows.length === 0) {
    return <div style={{ fontSize: 11, color: MUTED, textAlign: 'center', padding: '18px 0' }}>{emptyText}</div>
  }
  // ⚠ 가장 큰 값으로 나눈다. 0 으로 나누지 않게 1 을 바닥으로 둔다(전부 0 이면 전부 빈 칸).
  const max = Math.max(1, ...rows.map(r => Math.abs(r.value)))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {rows.map(r => (
        <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            width: 86, flexShrink: 0, fontSize: 11, color: SUB, fontWeight: 600,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }} title={r.label}>{r.label}</span>
          <div style={{ flex: 1, height: 10, background: BAND_BG, borderRadius: R.tag, overflow: 'hidden' }}>
            <div style={{
              width: `${Math.round((Math.abs(r.value) / max) * 100)}%`, height: '100%',
              background: CHART_COLORS.blue, borderRadius: R.tag,
            }} />
          </div>
          <span className="num" style={{ fontSize: 11, fontWeight: 700, color: TEXT, whiteSpace: 'nowrap', minWidth: 54, textAlign: 'right' }}>
            {r.text}
          </span>
          {r.sub && <span style={{ fontSize: 10, color: MUTED, whiteSpace: 'nowrap', minWidth: 26, textAlign: 'right' }}>{r.sub}</span>}
        </div>
      ))}
    </div>
  )
}
