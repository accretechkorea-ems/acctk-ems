'use client'

/**
 * **분석 카드 한 장** — 제목 · 묻는 말 한 줄 · 속 (2026-12-04, 야간 7부-2 [5]-1).
 *
 * 카드 스물둘이 **같은 모양**이어야 눈이 표를 읽는다. 생김새는 여기 한 곳이다
 * (`components/common/ui.ts` 의 카드 규칙 그대로 — 테두리 1px · radius `R.card` ·
 * padding `14px 16px` · 그림자 없음).
 *
 * ⚠ **빈 카드를 지우지 않는다.** 숨기면 「우리는 그걸 안 본다」가 되고 영영 안 찬다.
 *   빈 까닭을 **두 가지로 갈라** 적는다 —
 *     · 자료 쌓이는 중 … 칸은 있는데 **사람이 아직 안 적었다**(할 일이 있다)
 *     · 아직 읽지 않는 자료 … **우리가 안 만들었다**(할 일이 우리 쪽이다)
 *   한 글자로 뭉개면 받는 사람이 무엇을 해야 할지 모른다.
 */

import type { ReactNode } from 'react'
import { BAND_BG, BORDER, CARD_BG, MUTED, SUB, TEXT } from '@/components/common/ui'
import { R } from '@/lib/radius'
import type { AnalyticsCard as CardSpec } from '@/lib/salesAnalytics'

export default function AnalyticsCard({ spec, note, children }: {
  spec: CardSpec
  /** `collecting` 카드가 적을 글 — lib 의 collectingNote 가 만든다. */
  note?: string
  children?: ReactNode
}) {
  /**
   * ⚠ `collecting` 은 **「아직 못 그린다」가 아니다**(2026-12-04, [5]-2). 한 줄이라도
   *   적히면 그 줄을 그려야 한다 — 안 그러면 처음 적은 사람이 「적어도 안 보이네」를
   *   보고 그만둔다. 속을 받았으면 그리고, 못 받았을 때만 「자료 쌓이는 중」이다.
   */
  const draws = spec.status === 'ready' || (spec.status === 'collecting' && children != null)
  return (
    <div style={{
      background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.card,
      padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, minHeight: 170,
    }}>
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: TEXT, letterSpacing: '-0.2px' }}>{spec.title}</div>
        {/* 제목만으로는 무엇을 세는지 모른다 — 묻는 말을 한 줄 둔다. */}
        <div style={{ fontSize: 11, color: MUTED, marginTop: 3, lineHeight: 1.5 }}>{spec.ask}</div>
      </div>
      {draws ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>{children}</div>
      ) : (
        <div style={{
          flex: 1, background: BAND_BG, borderRadius: R.tile, display: 'flex',
          flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '14px 10px',
        }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: SUB, textAlign: 'center' }}>
            {spec.status === 'collecting' ? (note ?? '자료 쌓이는 중') : '아직 읽지 않는 자료'}
          </span>
          <span style={{ fontSize: 11, color: MUTED, textAlign: 'center', lineHeight: 1.6 }}>
            {spec.status === 'collecting'
              ? '12-04 부터 실주 사유가 필수다 — 그 뒤 건부터 찬다'
              : (spec.needs ?? '')}
          </span>
        </div>
      )}
    </div>
  )
}
