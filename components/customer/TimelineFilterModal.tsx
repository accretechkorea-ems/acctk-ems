'use client'

/**
 * 활동 이력 **필터 모달** — 종류·사업장·기간을 겹쳐 고른다.
 *
 * 왜 모달인가: 머리줄에 세그먼트(종류 하나)와 칩 줄(사업장)을 함께 두니, 사업장이
 * 여섯 곳을 넘으면 줄이 옆으로 밀리고 종류는 둘 이상 고를 수 없었다. 고르는 일은
 * 여기서 하고, 머리줄에는 **걸린 것만** 칩으로 남긴다.
 *
 * 고른 것은 **「적용」을 눌러야** 반영된다 — 체크를 하나 누를 때마다 뒤 목록이
 * 다시 그려지면 긴 목록에서 손이 머문다. 대신 아래에 「조건 일치 N건」을 실시간으로
 * 보여 주어, 적용 전에 몇 건이 남는지 알 수 있게 한다.
 *
 * 규칙은 lib/timelineFilter.ts 가 정본이다(전부 고름 = 좁히지 않음).
 */

import { useMemo, useState } from 'react'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import { R } from '@/lib/radius'
import type { TimelineFilter, TimelineKind } from '@/lib/timelineFilter'
import { BUSINESSES, BUSINESS_LABEL } from '@/lib/timelineBusiness'
import { LABEL_WEIGHT, TEXT_LABEL } from '@/lib/textTokens'
import { BLUE_TINT, CARD_BG } from '@/components/common/ui'

const BORDER = '#ebebeb'
const TEXT = '#111827'
const SUB = '#4b5563'
const MUTED = '#6b7280'
const BLUE = '#234ea2'

type Props = {
  value: TimelineFilter
  available: { kinds: TimelineKind[]; siteIds: number[] }
  kindCounts: Record<string, number>
  siteCounts: Map<number, number>
  /** 사업별 건수 — 없으면 0으로 적는다(2026-12-02). */
  businessCounts?: Record<string, number>
  siteName: (id: number) => string
  /** 고른 상태로 몇 건이 남는가 — 부르는 쪽이 같은 규칙으로 센다. */
  matchCount: (next: TimelineFilter) => number
  onApply: (next: TimelineFilter) => void
  onClose: () => void
}

const labelStyle = { fontSize: 12, fontWeight: LABEL_WEIGHT, color: TEXT_LABEL, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 } as const

const linkStyle = { border: 'none', background: 'none', padding: 0, fontSize: 12, fontWeight: 500, color: BLUE, cursor: 'pointer', fontFamily: 'inherit' } as const

const inputStyle = {
  height: 34, border: `1px solid ${BORDER}`, borderRadius: R.control, padding: '0 10px',
  fontSize: 13, color: TEXT, background: CARD_BG, width: '100%', boxSizing: 'border-box' as const,
  fontFamily: 'inherit',
}

/** 체크 칩 하나 — 네모 체크 + 이름 + 건수. 켜지면 테두리·바탕이 액센트로 바뀐다. */
function Check({ on, name, count, onToggle }: { on: boolean; name: string; count: number; onToggle: () => void }) {
  return (
    <label style={{
      display: 'inline-flex', alignItems: 'center', gap: 8, height: 34, padding: '0 11px',
      border: `1px solid ${on ? BLUE : BORDER}`, borderRadius: R.control,
      background: on ? BLUE_TINT : CARD_BG, color: on ? BLUE : TEXT,
      fontSize: 13, fontWeight: on ? 700 : 500, cursor: 'pointer', minWidth: 0,
    }}>
      <input type="checkbox" checked={on} onChange={onToggle} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
      <span className="num" style={{ fontSize: 11, color: on ? BLUE : MUTED }}>{count}</span>
    </label>
  )
}

export default function TimelineFilterModal({ value, available, kindCounts, siteCounts, businessCounts, siteName, matchCount, onApply, onClose }: Props) {
  const [draft, setDraft] = useState<TimelineFilter>(value)
  const match = useMemo(() => matchCount(draft), [draft, matchCount])

  const toggleKind = (k: TimelineKind) => setDraft(d => ({
    ...d,
    kinds: d.kinds.includes(k) ? d.kinds.filter(v => v !== k) : [...d.kinds, k],
  }))
  const toggleSite = (id: number) => setDraft(d => ({
    ...d,
    siteIds: d.siteIds.includes(id) ? d.siteIds.filter(v => v !== id) : [...d.siteIds, id],
  }))
  /**
   * 사업(20 · 80) — **기본은 둘 다**다(2026-12-02). 둘 다면 아무것도 걸리지 않는다.
   * 어느 사업인지 모르는 줄(사건·변경·메모)은 무엇을 골라도 보인다.
   */
  const toggleBusiness = (b: string) => setDraft(d => {
    const had = (d.businesses ?? []).includes(b)
    const next = had ? (d.businesses ?? []).filter(v => v !== b) : [...(d.businesses ?? []), b]
    return { ...d, businesses: next }
  })

  return (
    <ModalOverlay onClose={onClose}>
      {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭·✕ 가
          한 함수를 지난다. 겉모양은 그대로다: 폭 520 · 최대 높이 92vh · 제목 17/800 ·
          바닥줄 위 선. 보조 기술에 알리던 세 칸(role·aria)도 그대로 넘긴다.
          ✕ 는 두지 않는다 — 길은 [취소]·Esc·바깥 클릭 셋이고 옛 창과 같다. */}
      <ModalCard
        width={520}
        closeX={false}
        role="dialog" ariaModal ariaLabel="활동 이력 필터"
        style={{ maxHeight: '92vh', border: `1px solid ${BORDER}` }}
        headStyle={{ padding: '18px 22px 0', alignItems: 'center', gap: 10 }}
        bodyStyle={{ padding: '16px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}
        footStyle={{ padding: '14px 22px 18px', borderTop: `1px solid ${BORDER}`, justifyContent: 'flex-start' }}
        title={<h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: TEXT, letterSpacing: '-0.3px' }}>활동 이력 필터</h2>}
        footer={<>
          <button type="button" onClick={() => setDraft({ kinds: [...available.kinds], siteIds: [...available.siteIds], businesses: [...BUSINESSES], from: '', to: '' })}
            style={{ border: 'none', background: 'none', padding: 0, fontSize: 13, fontWeight: 600, color: SUB, cursor: 'pointer', fontFamily: 'inherit' }}>
            초기화
          </button>
          <span style={{ flex: 1, fontSize: 12, color: SUB }}>조건 일치 <b className="num" style={{ color: TEXT, fontWeight: 700 }}>{match}</b>건</span>
          <button type="button" onClick={onClose}
            style={{ height: 36, padding: '0 14px', background: CARD_BG, color: SUB, borderRadius: R.control, border: `1px solid ${BORDER}`, cursor: 'pointer', fontWeight: 600, fontSize: 13, fontFamily: 'inherit' }}>
            취소
          </button>
          <button type="button" onClick={() => onApply(draft)}
            style={{ height: 36, padding: '0 16px', background: BLUE, color: CARD_BG, borderRadius: R.control, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, fontFamily: 'inherit' }}>
            적용
          </button>
        </>}
      >
        <>
          {/* 종류 */}
          <div>
            <div style={labelStyle}>
              종류
              <button type="button" style={linkStyle} onClick={() => setDraft(d => ({ ...d, kinds: [...available.kinds] }))}>전체 선택</button>
              <button type="button" style={linkStyle} onClick={() => setDraft(d => ({ ...d, kinds: [] }))}>해제</button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {available.kinds.map(k => (
                <Check key={k} on={draft.kinds.includes(k)} name={k} count={kindCounts[k] ?? 0} onToggle={() => toggleKind(k)} />
              ))}
            </div>
          </div>

          {/* 사업 — 20(계측)·80(반도체). 한 사업장에 둘이 함께 쌓인다(2026-12-02).
              판정은 lib/timelineBusiness.ts 한 곳이다: 견적은 견적 종류(form_kind),
              서비스·수리·의뢰·포캐스트·리드는 연결 장비의 계열, 어느 쪽도 아닌 줄
              (사건·변경·메모)은 **둘 다**에 보인다. */}
          <div>
            <div style={labelStyle}>
              사업
              <button type="button" style={linkStyle} onClick={() => setDraft(d => ({ ...d, businesses: [...BUSINESSES] }))}>전체 선택</button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {BUSINESSES.map(b => (
                <Check key={b} on={(draft.businesses ?? []).includes(b)} name={BUSINESS_LABEL[b]}
                  count={businessCounts?.[b] ?? 0} onToggle={() => toggleBusiness(b)} />
              ))}
            </div>
          </div>

          {/* 사업장 — 회사 전체 모드에서만 자리가 있다. */}
          {available.siteIds.length > 1 && (
            <div>
              <div style={labelStyle}>
                사업장
                <button type="button" style={linkStyle} onClick={() => setDraft(d => ({ ...d, siteIds: [...available.siteIds] }))}>전체 선택</button>
                <button type="button" style={linkStyle} onClick={() => setDraft(d => ({ ...d, siteIds: [] }))}>해제</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {available.siteIds.map(id => (
                  <Check key={id} on={draft.siteIds.includes(id)} name={siteName(id) || `사업장 ${id}`}
                    count={siteCounts.get(id) ?? 0} onToggle={() => toggleSite(id)} />
                ))}
              </div>
            </div>
          )}

          {/* 기간 */}
          <div>
            <div style={labelStyle}>
              기간
              {(draft.from || draft.to) && (
                <button type="button" style={linkStyle} onClick={() => setDraft(d => ({ ...d, from: '', to: '' }))}>지우기</button>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <input type="date" aria-label="시작일" value={draft.from} max={draft.to || undefined}
                onChange={e => setDraft(d => ({ ...d, from: e.target.value }))} style={inputStyle} />
              <input type="date" aria-label="종료일" value={draft.to} min={draft.from || undefined}
                onChange={e => setDraft(d => ({ ...d, to: e.target.value }))} style={inputStyle} />
            </div>
          </div>
        </>
      </ModalCard>
    </ModalOverlay>
  )
}
