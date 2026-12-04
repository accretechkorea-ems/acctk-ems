'use client'

/**
 * **홈 만료 건 처리 창** (2026-12-03).
 *
 * ── 왜 홈을 덮는가 ────────────────────────────────────────────────────────
 *   `docs/analytics-data-20261203.md`: `quotes.lost_reason_id` 가 238건 중 **2건**,
 *   `competitor` 는 **0%** 다. 목록에 「사유 대기」를 한 줄 적어 두는 것으로는 아무도
 *   적지 않았다. 그래서 홈을 덮는다 — 아침에 한 번 지나가는 자리다.
 *
 *   **다른 화면은 그대로 쓴다.** 덮는 것은 홈 하나이고, 사이드바는 살아 있다
 *   (창 밖으로 나갈 길이 그것이다). 받는 건은 기준일(2026-12-04) 뒤에 만료·실주된
 *   것뿐이다(lib/lostReasonPolicy.ts).
 *
 * ── 닫히지 않는다 ────────────────────────────────────────────────────────
 *   `closeOn='none'` — Esc·바깥 클릭이 막힌다. ✕ 도 없다. **전부 처리하면** 닫힌다.
 *   사이드바로 다른 화면에 가는 길은 열려 있다(사이드바는 이 창보다 위 층이 아니라,
 *   창이 `Z.notice` 라 사이드바(`Z.sidebar`) **위에** 서지만 폭이 좁아 왼쪽이 보인다 —
 *   그래서 바탕을 덮는 색을 옅게 두고 사이드바 폭만큼 왼쪽을 비워 둔다).
 *
 * ── 한 줄에 두 길 ────────────────────────────────────────────────────────
 *   「실주」           사유 **필수** · 경쟁사·설명은 그 사유가 요구할 때만
 *   「진행 중 — 연장」 새 기한 **필수** + 연장 사유 **필수**
 *   저장하면 그 줄이 흐려지고 ✓ 가 선다. 하단에 「남은 N / M」.
 */

import { useMemo, useState } from 'react'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import { Z } from '@/lib/zIndex'
import { R } from '@/lib/radius'
import { BLUE, BORDER, CARD_BG, DANGER, MUTED, NEUTRAL_BG, SUB, TEXT } from '@/components/common/ui'
import { todayKST } from '@/lib/date'
import {
  EXTEND_LABEL, EXTEND_NOTE_PLACEHOLDER, GATE_NOTE, GATE_TITLE, KIND_LABEL, LOST_LABEL,
  allDone, canExtend, gateBlockedReason, gateKey, isDone, remainLabel,
  type GateAnswer, type GateRow,
} from '@/lib/homeLostGate'
import {
  emptyLostForm, needsCompetitor, needsNote, type LostForm, type LostReason,
} from '@/lib/lostReason'
import { ENFORCE_NOTE } from '@/lib/lostReasonPolicy'
import { formatMoneyShort } from '@/lib/formatMoneyShort'

/**
 * 금액 축약은 **lib/formatMoneyShort.ts 하나**다(2026-12-04). 여기 있던 지역 함수는
 * **늘 만 단위**였다 — 13억 3,000만 짜리 건이 「133,000만」으로 서서, 자릿수를
 * 세어야 규모가 읽혔다. 빈 값은 종전처럼 **빈 글자**다(이 줄은 금액이 없을 수 있다).
 */
const money = (n: number | null | undefined): string =>
  n == null ? '' : formatMoneyShort(n)

const field = (bad: boolean): React.CSSProperties => ({
  width: '100%', height: 32, padding: '0 9px', boxSizing: 'border-box',
  border: `1px solid ${bad ? DANGER : BORDER}`, borderRadius: R.icon,
  background: CARD_BG, fontSize: 12, color: TEXT, outline: 'none', fontFamily: 'inherit',
})
const btn = (kind: 'plain' | 'primary' = 'plain'): React.CSSProperties => ({
  height: 30, padding: '0 12px', borderRadius: R.control, cursor: 'pointer',
  border: `1px solid ${kind === 'primary' ? BLUE : BORDER}`,
  background: kind === 'primary' ? BLUE : CARD_BG,
  color: kind === 'primary' ? CARD_BG : TEXT,
  fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
})

/** 한 줄이 들고 있는 답. */
type Draft = { what: 'lost' | 'extend'; lost: LostForm; until: string; note: string }

const emptyDraft = (today: string): Draft => ({
  what: 'lost', lost: emptyLostForm(today), until: '', note: '',
})

export default function LostGateModal({ rows, reasons, onAnswer, onClosed }: {
  rows: readonly GateRow[]
  reasons: readonly LostReason[]
  /** 한 줄을 서버에 보낸다. 참이면 처리된 것으로 센다. */
  onAnswer: (row: GateRow, answer: GateAnswer) => Promise<boolean>
  /** 전부 처리됐다 — 부르는 쪽이 창을 치운다. */
  onClosed: () => void
}) {
  const today = useMemo(() => todayKST(), [])
  const [done, setDone] = useState<Set<string>>(new Set())
  const [drafts, setDrafts] = useState<Map<string, Draft>>(new Map())
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [error, setError] = useState<Map<string, string>>(new Map())

  const draftOf = (r: GateRow): Draft => drafts.get(gateKey(r)) ?? emptyDraft(today)
  const setDraft = (r: GateRow, next: Partial<Draft>) => {
    const k = gateKey(r)
    setDrafts(prev => new Map(prev).set(k, { ...(prev.get(k) ?? emptyDraft(today)), ...next }))
    setError(prev => { const m = new Map(prev); m.delete(k); return m })
  }

  const save = async (r: GateRow) => {
    const k = gateKey(r)
    if (busyKey) return
    const d = draftOf(r)
    const answer: GateAnswer = d.what === 'lost'
      ? { what: 'lost', lost: d.lost }
      : { what: 'extend', until: d.until, note: d.note }
    const blocked = gateBlockedReason(answer, reasons, today)
    if (blocked) { setError(prev => new Map(prev).set(k, blocked)); return }
    setBusyKey(k)
    try {
      const ok = await onAnswer(r, answer)
      if (!ok) { setError(prev => new Map(prev).set(k, '저장하지 못했습니다')); return }
      const next = new Set(done).add(k)
      setDone(next)
      if (allDone(next, rows)) onClosed()
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <ModalOverlay onClose={() => undefined} closeOn="none" style={{ zIndex: Z.notice }}>
      <ModalCard
        title={GATE_TITLE}
        subtitle={GATE_NOTE}
        width={760}
        closeX={false}
        footer={(
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
            <b style={{ fontSize: 13, color: TEXT }}>{remainLabel(done.size, rows.length)}</b>
            <span style={{ fontSize: 11, color: MUTED }}>{ENFORCE_NOTE}</span>
          </div>
        )}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.map(r => {
            const k = gateKey(r)
            const d = draftOf(r)
            const finished = isDone(done, r)
            const why = error.get(k)
            const label = d.lost.label
            return (
              <div key={k} style={{
                border: `1px solid ${BORDER}`, borderRadius: R.card, padding: '11px 12px',
                background: finished ? NEUTRAL_BG : CARD_BG,
                opacity: finished ? 0.55 : 1,
                transition: 'opacity 0.15s ease, background 0.15s ease',
              }}>
                {/* 머리 — 갈래·이름·금액·지난 날, 그리고 끝났으면 ✓ */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span style={{
                    fontSize: 11, fontWeight: 700, color: SUB, background: NEUTRAL_BG,
                    padding: '2px 8px', borderRadius: R.pill, whiteSpace: 'nowrap',
                  }}>{KIND_LABEL[r.kind]}</span>
                  <b style={{
                    fontSize: 13, color: TEXT, minWidth: 0,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>{r.title}</b>
                  {r.amount != null && (
                    <span className="num" style={{ fontSize: 12, color: SUB }}>{money(r.amount)}</span>
                  )}
                  <span style={{ fontSize: 11, color: MUTED }}>{r.expiry}</span>
                  <span style={{ flex: 1 }} />
                  {finished && (
                    <span style={{ fontSize: 12, fontWeight: 700, color: BLUE }} aria-label="처리됨">
                      <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor"
                        strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    </span>
                  )}
                </div>

                {!finished && (
                  <div style={{ marginTop: 9, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {/* 두 길 가운데 하나 */}
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" onClick={() => setDraft(r, { what: 'lost' })}
                        style={{
                          ...btn(d.what === 'lost' ? 'primary' : 'plain'),
                          height: 28, fontSize: 11,
                        }}>{LOST_LABEL}</button>
                      {canExtend(r.kind) && (
                        <button type="button" onClick={() => setDraft(r, { what: 'extend' })}
                          style={{
                            ...btn(d.what === 'extend' ? 'primary' : 'plain'),
                            height: 28, fontSize: 11,
                          }}>{EXTEND_LABEL}</button>
                      )}
                    </div>

                    {d.what === 'lost' ? (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 11, color: SUB, marginBottom: 3 }}>실주 사유 *</div>
                          <select value={label} style={field(!label)}
                            onChange={e => setDraft(r, { lost: { ...d.lost, label: e.target.value } })}>
                            <option value="">고르세요</option>
                            {reasons.map(x => <option key={x.label} value={x.label}>{x.label}</option>)}
                          </select>
                        </div>
                        <div>
                          <div style={{ fontSize: 11, color: SUB, marginBottom: 3 }}>실주일</div>
                          <input type="date" value={d.lost.lostAt} style={field(false)}
                            onChange={e => setDraft(r, { lost: { ...d.lost, lostAt: e.target.value } })} />
                        </div>
                        {needsCompetitor(reasons, label) && (
                          <div>
                            <div style={{ fontSize: 11, color: SUB, marginBottom: 3 }}>경쟁사 *</div>
                            <input value={d.lost.competitor} style={field(!d.lost.competitor.trim())}
                              onChange={e => setDraft(r, { lost: { ...d.lost, competitor: e.target.value } })} />
                          </div>
                        )}
                        {needsNote(reasons, label) && (
                          <div>
                            <div style={{ fontSize: 11, color: SUB, marginBottom: 3 }}>설명 *</div>
                            <input value={d.lost.note} style={field(!d.lost.note.trim())}
                              onChange={e => setDraft(r, { lost: { ...d.lost, note: e.target.value } })} />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 11, color: SUB, marginBottom: 3 }}>새 기한 *</div>
                          <input type="date" value={d.until} min={today} style={field(!d.until)}
                            onChange={e => setDraft(r, { until: e.target.value })} />
                        </div>
                        <div>
                          <div style={{ fontSize: 11, color: SUB, marginBottom: 3 }}>연장 사유 *</div>
                          <input value={d.note} placeholder={EXTEND_NOTE_PLACEHOLDER}
                            style={field(!d.note.trim())}
                            onChange={e => setDraft(r, { note: e.target.value })} />
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {why && <span style={{ fontSize: 11, color: DANGER }}>{why}</span>}
                      <span style={{ flex: 1 }} />
                      <button type="button" style={btn('primary')} disabled={busyKey === k}
                        onClick={() => void save(r)}>
                        {busyKey === k ? '저장 중…' : '저장'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </ModalCard>
    </ModalOverlay>
  )
}
