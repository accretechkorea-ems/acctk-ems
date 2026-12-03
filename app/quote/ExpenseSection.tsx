'use client'

import { FieldError } from '@/components/common/fieldErrors'
import MoneyInput from '@/components/common/MoneyInput'
import type { ExpensePreset, ExpenseRow, QuoteRow } from './types'
import { numKR } from './format'
import { inp } from './styles'
import { R } from '@/lib/radius'
import { BLUE, BORDER, DANGER, FAINT, MUTED, NEUTRAL_BG, PAGE_BG, SUB, TEXT } from '@/components/common/ui'

/**
 * 일수는 반일(0.5) 단위까지 받는다. 0.5 단위로 맞춰 두면 DB 의 CHECK(days * 2 = floor(days * 2))와
 * 어긋나 저장이 실패하는 일이 없다. 빈 칸·문자·음수는 0 으로 본다(단가·인원과 같은 방식).
 */
const parseDays = (v: string): number => {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round(n * 2) / 2
}

// 서비스비 행의 원가 내역. 화면 전용이며 PDF 로는 나가지 않는다.
export type ExpenseSectionProps = {
  row: QuoteRow
  expensePresets: ExpensePreset[]
  presetError: boolean
  errors: { expenses?: string }
  invalidExpenseIds: Set<string>
  totalExpense: number
  addExpense: () => void
  removeExpense: (expenseId: string) => void
  updateExpense: (expenseId: string, patch: Partial<ExpenseRow>) => void
  selectExpensePreset: (expenseId: string, itemName: string) => void
}

export default function ExpenseSection({
  row, expensePresets, presetError, errors, invalidExpenseIds, totalExpense,
  addExpense, removeExpense, updateExpense, selectExpensePreset,
}: ExpenseSectionProps) {
  // 부대비용 내역 — 서비스비 행의 원가. 한 단계 들여써서 소속을 드러낸다.
  return (
    <div style={{ marginTop: 12, marginLeft: 44, padding: '12px 14px', background: PAGE_BG, border: `1px solid ${BORDER}`, borderRadius: R.control }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: TEXT }}>부대비용 내역</span>
        <span style={{ fontSize: 11, fontWeight: 600, color: DANGER }}>내부 관리용 · PDF에는 표시되지 않습니다</span>
      </div>

      {presetError && (
        <FieldError message="단가 정보를 불러오지 못했습니다" style={{ marginTop: 0, marginBottom: 10 }} />
      )}

      {row.expenses.map(exp => (
        <div key={exp.id} style={{ background: '#fff', borderRadius: R.control, padding: '10px 12px', marginBottom: 8, border: `1px solid ${BORDER}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <select
              className="q-input"
              value={exp.item_name}
              onChange={e => selectExpensePreset(exp.id, e.target.value)}
              style={{ ...inp, flex: 1, minWidth: 0, cursor: 'pointer' }}
            >
              <option value="" disabled hidden>항목 선택</option>
              {expensePresets.map(p => (
                <option key={p.item_name} value={p.item_name}>{p.item_name}</option>
              ))}
            </select>
            <button onClick={() => removeExpense(exp.id)}
              title="삭제"
              style={{ width: 24, height: 24, padding: 0, background: 'none', border: 'none', cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'color 0.15s ease' }}
              onMouseEnter={e => (e.currentTarget.style.color = DANGER)}
              onMouseLeave={e => (e.currentTarget.style.color = FAINT)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 4 }}>
            <div style={{ fontSize: 11, color: MUTED, textAlign: 'center' }}>단가</div>
            <div style={{ fontSize: 11, color: MUTED, textAlign: 'center' }}>인원</div>
            <div style={{ fontSize: 11, color: MUTED, textAlign: 'center' }}>일수</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
            {/* 단가만 쉼표를 넣는다 — 인원·일수는 한두 자리라 넣을 것이 없다.
                값은 순수 숫자로 올라간다(components/common/MoneyInput.tsx). */}
            <MoneyInput
              className="q-input"
              value={exp.unit_price}
              onChange={v => updateExpense(exp.id, { unit_price: v ?? 0 })}
              placeholder="0"
              style={{ ...inp, width: '100%', minWidth: 0, textAlign: 'center' }}
            />
            <input className="q-input" type="number" value={exp.headcount || ''}
              onChange={e => updateExpense(exp.id, { headcount: parseInt(e.target.value) || 0 })}
              placeholder="0" style={{ ...inp, width: '100%', minWidth: 0, textAlign: 'center' }} />
            <input className="q-input" type="number" step="0.5" min="0" value={exp.days || ''}
              onChange={e => updateExpense(exp.id, { days: parseDays(e.target.value) })}
              placeholder="0" style={{ ...inp, width: '100%', minWidth: 0, textAlign: 'center' }} />
          </div>

          <div style={{ marginTop: 8, fontSize: 12, color: SUB }}>
            금액 <b>₩{numKR(exp.amount)}</b>
          </div>
          {errors.expenses && invalidExpenseIds.has(exp.id) && (
            <FieldError message={errors.expenses} />
          )}
        </div>
      ))}

      <button
        onClick={addExpense}
        disabled={presetError}
        style={{ width: '100%', padding: '9px', background: '#fff', color: presetError ? FAINT : BLUE, border: `1px solid ${BORDER}`, borderRadius: R.icon, fontWeight: 700, fontSize: 12, cursor: presetError ? 'not-allowed' : 'pointer', transition: 'background 0.15s ease' }}
        onMouseEnter={e => { if (!presetError) (e.currentTarget as HTMLButtonElement).style.background = NEUTRAL_BG }}
        onMouseLeave={e => { if (!presetError) (e.currentTarget as HTMLButtonElement).style.background = '#fff' }}
      >
        + 부대비용 추가
      </button>

      <div style={{ marginTop: 10, paddingTop: 8, borderTop: `1px solid ${BORDER}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
          <span style={{ fontSize: 12, color: SUB }}>원가 합계</span>
          <span className="num" style={{ fontSize: 12, color: TEXT, fontWeight: 600 }}>₩{numKR(totalExpense)}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
          <span style={{ fontSize: 12, color: SUB }}>이익</span>
          <span className="num" style={{ fontSize: 12, color: row.profit >= 0 ? '#16a34a' : DANGER, fontWeight: 600 }}>₩{numKR(row.profit)}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
          <span style={{ fontSize: 12, color: SUB }}>이익률</span>
          <span className="num" style={{ fontSize: 12, color: row.profit_rate >= 40 ? '#16a34a' : DANGER, fontWeight: 600 }}>{row.profit_rate.toFixed(1)}%</span>
        </div>
      </div>
    </div>
  )
}
