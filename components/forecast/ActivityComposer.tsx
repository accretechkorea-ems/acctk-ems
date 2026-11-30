'use client'

/**
 * 활동 기록 **Composer** — 타임라인 맨 위 한 상자 (2026-11-30).
 *
 * ── 무엇을 대신하나 ───────────────────────────────────────────────────────
 *   상세 모달 우측 머리에 있던 **한 줄 입력줄**(종류 드롭다운 · 내용 · 날짜 · ＋기록 ·
 *   견적 쓰기)을 대신한다. 그 줄은 늘 펼쳐져 있으면서도 한 줄짜리라, 길게 적을 수 없고
 *   (입력칸 한 칸) 안 적을 때도 자리를 다 차지했다. 그리고 「견적 쓰기」가 기록 단추
 *   **바로 옆**에 있어, 한 줄 적으려다 견적 창이 열리는 일이 있었다.
 *
 * ── 두 모습 ───────────────────────────────────────────────────────────────
 *   접힘  한 줄 — 「기록 추가…」 + 오른쪽에 **자주 쓰는 종류 셋**. 줄을 누르면 펼쳐지고,
 *         칩을 누르면 **그 종류로** 펼쳐진다(두 번 누를 일을 한 번으로).
 *   펼침  파란 테두리 한 겹 — 종류 칩 줄 → 내용(자동 포커스) → 날짜·담당·안내·취소·기록.
 *
 * ── 날짜 하나로 갈린다 ────────────────────────────────────────────────────
 *   오늘까지면 **활동**(sales_activities), 앞날이면 **예정**(tasks)이다. 그 갈림을
 *   사람이 외우게 하지 않는다 — 날짜가 앞날이 되는 **순간** 칸이 주황이 되고 단추 이름이
 *   「예정으로 저장」으로 바뀐다. 저장 길 자체는 그대로다(onSubmit 한 자리).
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { BLUE, BORDER, CARD_BG, FAINT, MUTED, NEUTRAL_BG, TEXT } from '@/components/common/ui'
import { LABEL_WEIGHT, TEXT_LABEL } from '@/lib/textTokens'
import { CHART_COLORS } from '@/lib/categoryColors'
import { R } from '@/lib/radius'
import { COMPOSER_HINT, COMPOSER_PLAN_HINT, isPlanDate } from '@/lib/activityComposer'

/** 「예정」의 색 — 타임라인의 할 일 점과 **같은 값**이다(CHART_COLORS.amber). */
export const PLAN_COLOR = CHART_COLORS.amber

/** 칩 줄에 한 번에 세우는 종류 수. 그보다 많으면 「종류 더 ▾」로 접는다. */
export const TYPE_CHIP_LIMIT = 5

const boxBase: CSSProperties = {
  borderRadius: R.tile, background: CARD_BG, boxSizing: 'border-box',
}
const chip = (on: boolean): CSSProperties => ({
  height: 26, padding: '0 10px', borderRadius: R.pill, fontSize: 12, fontWeight: LABEL_WEIGHT,
  border: `1px solid ${on ? BLUE : BORDER}`, background: on ? BLUE : CARD_BG,
  color: on ? CARD_BG : TEXT_LABEL, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
})
const field: CSSProperties = {
  height: 30, border: `1px solid ${BORDER}`, borderRadius: R.control, padding: '0 8px',
  fontSize: 12, fontFamily: 'inherit', color: TEXT, background: CARD_BG, outline: 'none',
  boxSizing: 'border-box', colorScheme: 'light',
}
const btn = (kind: 'ghost' | 'primary' | 'plan'): CSSProperties => ({
  height: 30, padding: '0 12px', borderRadius: R.control, fontSize: 12, fontWeight: LABEL_WEIGHT,
  fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap',
  border: `1px solid ${kind === 'ghost' ? BORDER : kind === 'plan' ? PLAN_COLOR : BLUE}`,
  background: kind === 'ghost' ? CARD_BG : kind === 'plan' ? PLAN_COLOR : BLUE,
  color: kind === 'ghost' ? TEXT : CARD_BG,
})

type Props = {
  /** 고를 수 있는 종류 전부(activity_types). */
  types: readonly string[]
  /** 접힘 줄 오른쪽의 셋 — lib/activityComposer.ts 의 frequentActivityTypes 가 고른다. */
  frequentTypes: readonly string[]
  /** 오늘('YYYY-MM-DD') — 이보다 뒤면 예정이다. */
  today: string
  /** 「담당 ○○○」에 적을 글자. 비면 그 칸을 세우지 않는다. */
  meLabel?: string
  canEdit: boolean
  /** 적고 나서 참이면 접고 비운다. 거짓이면 적은 것을 그대로 둔다(다시 누를 수 있게). */
  onSubmit: (type: string, content: string, date: string) => Promise<boolean>
}

export default function ActivityComposer({ types, frequentTypes, today, meLabel, canEdit, onSubmit }: Props) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState('')
  const [text, setText] = useState('')
  const [date, setDate] = useState('')
  const [allTypes, setAllTypes] = useState(false)
  const [busy, setBusy] = useState(false)
  const areaRef = useRef<HTMLTextAreaElement | null>(null)

  // 펼치면 **바로 적을 수 있어야 한다** — 한 번 더 누르게 하지 않는다.
  useEffect(() => { if (open) areaRef.current?.focus() }, [open])

  if (!canEdit) return null

  const pickedType = type || frequentTypes[0] || types[0] || ''
  const day = date || today
  const planned = isPlanDate(day, today)
  const shown = allTypes ? types : types.slice(0, TYPE_CHIP_LIMIT)

  const expand = (t?: string) => { if (t) setType(t); setOpen(true) }
  const reset = () => { setOpen(false); setText(''); setDate(''); setAllTypes(false) }

  const submit = async () => {
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    const done = await onSubmit(pickedType, body, day)
    setBusy(false)
    if (done) reset()
  }

  // ── 접힘 ────────────────────────────────────────────────────────────────
  if (!open) {
    return (
      <div
        data-composer="접힘"
        role="button"
        tabIndex={0}
        onClick={() => expand()}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); expand() } }}
        style={{
          ...boxBase, border: `1px solid ${BORDER}`, padding: '7px 10px',
          display: 'flex', alignItems: 'center', gap: 8, cursor: 'text',
        }}>
        <span style={{ fontSize: 12, color: MUTED }}>✎ 기록 추가…</span>
        {/* 자주 쓰는 셋 — 누르면 그 종류로 펼친다. */}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexShrink: 0 }}>
          {frequentTypes.map(t => (
            <button key={t} type="button" data-quick={t}
              onClick={e => { e.stopPropagation(); expand(t) }}
              style={{ ...chip(false), height: 24, background: NEUTRAL_BG, border: 'none', color: TEXT_LABEL }}>
              {t}
            </button>
          ))}
        </span>
      </div>
    )
  }

  // ── 펼침 ────────────────────────────────────────────────────────────────
  return (
    <div data-composer="펼침" style={{ ...boxBase, border: `1px solid ${BLUE}`, padding: 10, display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {shown.map(t => (
          <button key={t} type="button" onClick={() => setType(t)} style={chip(t === pickedType)}>{t}</button>
        ))}
        {!allTypes && types.length > TYPE_CHIP_LIMIT && (
          <button type="button" onClick={() => setAllTypes(true)}
            style={{ ...chip(false), border: 'none', color: BLUE }}>종류 더 ▾</button>
        )}
      </div>

      <textarea
        ref={areaRef}
        value={text}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          // Esc 는 **이 상자만** 접는다 — 창까지 닫히면 적던 것이 날아간다.
          if (e.key === 'Escape') { e.stopPropagation(); reset(); return }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit() }
        }}
        rows={3}
        placeholder="무엇을 했는지 / 무엇을 할지"
        style={{
          width: '100%', border: `1px solid ${BORDER}`, borderRadius: R.control, padding: '7px 9px',
          fontSize: 12, lineHeight: 1.6, color: TEXT, background: CARD_BG, outline: 'none',
          fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box',
        }} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <input type="date" value={day} onChange={e => setDate(e.target.value)}
          style={{ ...field, width: 132, flex: 'none', borderColor: planned ? PLAN_COLOR : BORDER, color: planned ? PLAN_COLOR : TEXT }} />
        {/* 앞날이면 그 자리에서 알린다 — 저장하고 나서 「어디 갔지」 하지 않게. */}
        {planned && <span style={{ fontSize: 11, fontWeight: LABEL_WEIGHT, color: PLAN_COLOR }}>예정</span>}
        {meLabel && <span style={{ fontSize: 11, color: MUTED }}>{`담당 ${meLabel}`}</span>}
        <span style={{ fontSize: 11, color: planned ? PLAN_COLOR : FAINT, minWidth: 0 }}>
          {planned ? COMPOSER_PLAN_HINT : COMPOSER_HINT}
        </span>
        <button type="button" onClick={reset} style={{ ...btn('ghost'), marginLeft: 'auto' }}>취소</button>
        <button type="button" onClick={() => void submit()} disabled={busy || !text.trim()}
          style={{ ...btn(planned ? 'plan' : 'primary'), opacity: busy || !text.trim() ? 0.5 : 1 }}>
          {planned ? '예정으로 저장' : '기록'}
        </button>
      </div>
    </div>
  )
}
