'use client'

/**
 * 포캐스트 **상세 모달** — 한 건의 모든 것이 여기 있다 (2026-11-30, 캔버스 DealDetail).
 *
 * ── 무엇을 대신하나 ─────────────────────────────────────────────────────────
 *   「포캐스트 수정」 창(components/customer/modals/OpportunityModal.tsx)을 **대체**한다.
 *   그 창이 하던 일(업체·제목·단계·담당·금액·마감 고치기, 삭제)은 전부 여기 있고,
 *   여기에만 있던 것이 더해진다 — 단계 바 · 연결 견적 · 할 일 · 메모 · 합친 타임라인.
 *   **「＋ 포캐스트」 생성 창은 그대로다** — 그 창은 아직 없는 건을 만드는 자리라
 *   「이 건의 흐름」이 있을 수 없다.
 *
 * ── 왜 저장 버튼이 없나 ─────────────────────────────────────────────────────
 *   값을 누르면 그 자리가 입력칸이 되고, 포커스가 빠지거나 Enter 를 누르면 저장된다.
 *   한 칸을 고치려고 창 전체를 「수정 모드」로 바꾸고 저장을 누르던 일이 사라진다.
 *   Esc 는 그 칸만 **되돌린다**(창을 닫지 않는다).
 *
 * ── 세 칸 ───────────────────────────────────────────────────────────────────
 *   머리   회사(점선 링크) » 사업장 · 제목 ·········· 금액(억·만) ✕
 *   단계 바 상담 → 사양검토 → 견적제출 → 협상 → 수주   (누르면 그 단계로 옮긴다)
 *   좌 380 제목·금액·마감·담당·종류(그 자리 편집) / 만든 날·만든 사람(읽기)
 *          + 연결 견적 · 할 일 · 메모 카드 셋
 *   우     활동 한 줄 적기 + 단추 셋 / 합친 타임라인(내부 스크롤)
 *   푸터   왼쪽 삭제·실주·수주  오른쪽 닫기
 *
 * ⚠ 수주·실주는 **푸터 버튼으로만** 한다. 단계 바에 두면 되돌릴 수 없는 일이 한 번의
 *   클릭이 된다 — 실주는 사유를 받아야 하고(LostModal), 수주는 확인을 한 번 받는다.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import CompanyLink from '@/components/customer/CompanyLink'
import TaskAddButton from '@/components/task/TaskAddButton'
import { BLUE, BLUE_BORDER, BLUE_TINT, BORDER, CARD_BG, DANGER, FAINT, MUTED, NEUTRAL_BG, TEXT } from '@/components/common/ui'
import { TEXT_LABEL, TEXT_NOTE, LABEL_WEIGHT } from '@/lib/textTokens'
import { R } from '@/lib/radius'
import { dateToMonth } from '@/components/customer/opportunity'
import { krwFull, krwShort } from '@/lib/forecastBoard'
import { salesStatusLabel } from '@/lib/categoryColors'
import { parentNameOf } from '@/lib/customerLabel'
import { buildDealTimeline, TIMELINE_DOT, type DealTimelineRow } from '@/lib/dealTimeline'
import type { StageHistoryRow } from '@/lib/opportunityStageHistory'
import type { Engineer, SalesActivity, SalesOpportunity } from '@/components/customer/types'
import type { TaskRow } from '@/lib/tasks'

/**
 * 색은 **여기서 적지 않는다** — 전부 공용 토큰이다(components/common/ui.ts).
 *   흐린 글자 MUTED · 더 흐린 글자 FAINT · 빨강 DANGER(삭제·지난 기한) ·
 *   누르면 고쳐진다는 점선 BLUE_BORDER · 지난 단계의 연파랑 BLUE_TINT.
 */

/** 단계 바에 서는 **진행 단계**. 수주·실주는 푸터 버튼이라 여기 없다 — 수주는 끝점이라 둔다. */
export const BAR_STAGES = ['상담', '사양검토', '견적제출', '협상', '수주'] as const

/** 「메모·종류 칸이 아직 없다」 — db/opportunity_memo_20261130.sql 적용 전. */
export const MEMO_SCHEMA_MESSAGE = '메모·종류 칸이 아직 없습니다 — db/opportunity_memo_20261130.sql 을 먼저 적용해주세요'

const labelStyle: CSSProperties = { fontSize: 12, fontWeight: LABEL_WEIGHT, color: TEXT_LABEL, marginBottom: 3 }
const cardStyle: CSSProperties = {
  background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.card, padding: '12px 14px',
}
const inputStyle: CSSProperties = {
  width: '100%', padding: '6px 8px', border: `1px solid ${BLUE}`, borderRadius: R.icon,
  boxSizing: 'border-box', color: TEXT, background: CARD_BG, outline: 'none', fontSize: 14, fontFamily: 'inherit',
}
/** 값 칸(평소 모습) — 누르면 입력칸이 된다는 것을 **밑줄 점선**으로 알린다. */
const valueStyle = (editable: boolean): CSSProperties => ({
  fontSize: 14, color: TEXT, minHeight: 22, padding: '2px 0', cursor: editable ? 'text' : 'default',
  borderBottom: editable ? `1px dotted ${BLUE_BORDER}` : '1px solid transparent',
  wordBreak: 'break-word',
})

/**
 * 라벨 + 값 한 줄 — 누르면 그 자리가 입력칸이 된다.
 *
 * ⚠ **렌더 안에서 만들지 않는다.** 함수 안에 두면 렌더마다 다른 컴포넌트가 되어 React 가
 *   통째로 다시 그리고, 고치던 입력칸이 포커스를 잃는다(eslint react-hooks/static-components).
 */
function EditRow({ label, text, editing, canEdit, onStart, children }: {
  label: string
  /** 평소에 보이는 글자. 빈 값이면 「—」. */
  text: string
  /** 지금 이 줄을 고치고 있나. */
  editing: boolean
  canEdit: boolean
  onStart: () => void
  children?: ReactNode
}) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={labelStyle}>{label}</div>
      {editing
        ? children
        : (
          <div
            role={canEdit ? 'button' : undefined}
            tabIndex={canEdit ? 0 : undefined}
            onClick={onStart}
            onKeyDown={e => { if (canEdit && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onStart() } }}
            title={canEdit ? '눌러서 고칩니다' : '담당자만 고칠 수 있습니다'}
            style={valueStyle(canEdit)}
          >
            {text || <span style={{ color: FAINT }}>—</span>}
          </div>
        )}
    </div>
  )
}

export type DealField = 'title' | 'expected_amount' | 'expected_close' | 'engineer_id' | 'kind' | 'memo'

type Props = {
  deal: SalesOpportunity | null
  /** 이 건에 걸린 활동(opportunity_id 로 이미 걸러 온다). */
  activities: readonly SalesActivity[]
  /** 이 건의 단계 이력. 표가 없으면 빈 배열 — 타임라인에 단계 줄만 없다. */
  stages: readonly StageHistoryRow[]
  /** 이 건에 걸린 할 일(ref_type 'forecast'). */
  tasks: readonly TaskRow[]
  engineers: readonly Engineer[]
  /** 이미 쓰인 「종류」 값 — 자유 입력의 제안으로 띄운다. */
  kindSuggestions?: readonly string[]
  canEdit: boolean
  busy?: boolean
  /** 메모·종류 칸이 DB 에 있나. 없으면 그 둘만 읽기 전용이 된다. */
  hasMemoColumn?: boolean

  onClose: () => void
  /** 칸 하나를 저장한다. 되돌릴지 판단하려고 성공 여부를 돌려받는다. */
  onPatch: (field: DealField, value: string | number | null) => Promise<boolean>
  onChangeStage: (next: string) => void
  onWin: () => void
  onLost: () => void
  /**
   * 매출 없이 끝난 건을 **그냥 닫는다**(단계는 그대로, closed_at 만 찍는다).
   * 칸반 카드의 「종료」가 여기로 옮겨 왔다(2026-11-30) — 지시의 셋에는 없었지만
   * 기능을 없앨 까닭이 없다. 쓸 수 있을 때만(수주 단계·아직 안 닫힘) 넘어온다.
   */
  onCloseDeal?: () => void
  onDelete: () => void
  /** 활동 한 줄 담기. */
  onAddActivity: (type: string, content: string) => Promise<boolean>
  onWriteQuote: () => void
  /** 견적 줄을 눌렀을 때 — 내 견적의 그 건으로 간다. */
  onOpenQuote: (quoteId: number, quoteNumber: string) => void
  /** 할 일을 담은 뒤 다시 읽게 알린다. */
  onTasksChanged: () => void
  /** 할 일 체크. */
  onToggleTask: (taskId: number, done: boolean) => Promise<boolean>
  /** 회사 화면으로 — 주지 않으면 머리의 회사명이 그냥 글자다. */
  onOpenCompany?: () => void
  /** 활동 종류 목록(activity_types). 비면 「방문 미팅」 하나로 선다. */
  activityTypes?: readonly string[]
}

/** 「2026-11-30」 → 「11/30」. 타임라인 날짜 칸. */
const shortDay = (d: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d)
  return m ? `${Number(m[2])}/${Number(m[3])}` : d
}

export default function DealDetailModal({
  deal, activities, stages, tasks, engineers, kindSuggestions, canEdit, busy, hasMemoColumn = true,
  onClose, onPatch, onChangeStage, onWin, onLost, onCloseDeal, onDelete,
  onAddActivity, onWriteQuote, onOpenQuote, onTasksChanged, onToggleTask, onOpenCompany,
  activityTypes,
}: Props) {
  /** 지금 고치고 있는 칸. null 이면 전부 읽기 모습이다. */
  const [editing, setEditing] = useState<DealField | null>(null)
  const [draft, setDraft] = useState('')
  const [actType, setActType] = useState('')
  const [actText, setActText] = useState('')
  const [actBusy, setActBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>(null)

  const types = activityTypes && activityTypes.length > 0 ? activityTypes : ['방문 미팅']
  /**
   * 고른 종류. **effect 로 기본값을 넣지 않는다** — 목록이 늦게 와도 고르기 전에는
   * 여기서 바로 떨어진다(기본은 「방문 미팅」, 목록에 없으면 첫째 값).
   * 다른 건을 열었을 때의 되돌림은 부모가 key 로 한다(app/pipeline/page.tsx) —
   * 창이 통째로 새로 서므로 고치던 칸·적던 글이 남을 수 없다.
   */
  const type = actType || (types.includes('방문 미팅') ? '방문 미팅' : types[0])

  useEffect(() => { if (editing) inputRef.current?.focus() }, [editing])

  const nameOf = useMemo(() => {
    const m = new Map(engineers.map(e => [e.engineer_id, (e.name ?? '').trim()]))
    return (id: number | null | undefined) => (id == null ? '' : m.get(id) ?? '')
  }, [engineers])

  const rows: DealTimelineRow[] = useMemo(() => {
    if (!deal) return []
    return buildDealTimeline({
      deal: {
        opportunity_id: deal.opportunity_id,
        title: deal.title,
        stage: deal.stage,
        created_at: deal.created_at,
        closed_at: deal.closed_at,
        lost_reason: deal.lost_reason,
        lost_note: deal.lost_note,
        competitor: deal.competitor ?? null,
        lost_at: deal.lost_at ?? null,
        engineer_id: deal.engineer_id,
      },
      activities,
      quotes: deal.quotes ?? [],
      stages,
      tasks,
      nameOf,
      amountText: krwShort,
    })
  }, [deal, activities, stages, tasks, nameOf])

  /**
   * 그 단계로 옮긴 날 — 단계 바가 지난 칸 밑에 작게 적는다.
   * ⚠ **이른 반환보다 위**에 있어야 한다 — 훅은 렌더마다 같은 차례로 불려야 한다
   *   (eslint react-hooks/rules-of-hooks). deal 이 없을 때도 이 셈은 돈다(stages 가 비어 있다).
   */
  const stageDay = useMemo(() => {
    const m = new Map<string, string>()
    for (const s of stages) {
      const to = String(s.to_stage ?? '').trim()
      if (to) m.set(to, String(s.changed_at ?? '').slice(0, 10))
    }
    return m
  }, [stages])

  if (!deal) return null

  // 부모 이름을 꺼내는 규칙은 **한 곳**이다(lib/customerLabel.ts) — 한 줄로 올 때도
  // 배열로 올 때도 있어, 여기서 또 가르지 않는다.
  const company = (parentNameOf(deal.customers?.parent) ?? '').trim()
  const site = (deal.customers?.site_name ?? '').trim()
  const fallbackName = (deal.customers?.company_name ?? '').trim()
  const headCompany = company || fallbackName || '-'
  const headSite = company ? site : (site && site !== fallbackName ? site : '')

  /** 진행 단계에서 지금이 몇 번째인가. 실주는 바에 없으므로 -1 이다. */
  const barIndex = BAR_STAGES.indexOf(deal.stage as (typeof BAR_STAGES)[number])

  // ── 그 자리 편집 ──────────────────────────────────────────────────────────
  const startEdit = (field: DealField, current: string) => {
    if (!canEdit) return
    if ((field === 'memo' || field === 'kind') && !hasMemoColumn) return
    setEditing(field)
    setDraft(current)
  }
  const commit = async (field: DealField) => {
    setEditing(null)
    const raw = draft.trim()
    let value: string | number | null = raw || null
    if (field === 'expected_amount') {
      const digits = raw.replace(/[^\d]/g, '')
      value = digits ? Number(digits) : null
    }
    if (field === 'engineer_id') value = raw ? Number(raw) : null
    await onPatch(field, value)
  }
  /** Enter 로 저장, Esc 로 **그 칸만** 되돌린다(창은 닫히지 않는다). */
  const keyDown = (field: DealField, multiline: boolean) => (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); setEditing(null); return }
    if (e.key === 'Enter' && (!multiline || (e.metaKey || e.ctrlKey))) {
      e.preventDefault()
      void commit(field)
    }
  }


  const quotes = deal.quotes ?? []
  const openTasks = tasks.filter(t => !t.done_at)
  const today = new Date().toISOString().slice(0, 10)

  const sendActivity = async () => {
    const text = actText.trim()
    if (!text || actBusy) return
    setActBusy(true)
    const ok = await onAddActivity(type, text)
    setActBusy(false)
    if (ok) setActText('')
  }

  return (
    <ModalOverlay onClose={onClose}>
      <ModalCard
        width={1040}
        ariaLabel={`${headCompany} · ${deal.title}`}
        bodyStyle={{ padding: 0 }}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0, flex: 1 }}>
              <CompanyLink name={headCompany} companyId={deal.customers?.parent_customer_id ?? null} onOpen={onOpenCompany} fontSize={17} />
              {headSite && (
                <>
                  <span aria-hidden style={{ fontSize: 14, color: MUTED, fontWeight: 700 }}>»</span>
                  <b style={{ fontSize: 17, fontWeight: 800, color: TEXT, letterSpacing: '-0.3px' }}>{headSite}</b>
                </>
              )}
              <span aria-hidden style={{ fontSize: 13, color: FAINT }}>·</span>
              <span style={{ fontSize: 14, color: TEXT_NOTE, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {deal.title}
              </span>
            </div>
            {/* 금액은 **억·만**으로 줄인다 — 전액은 올려놓으면 뜬다(카드와 같은 규칙). */}
            <span title={krwFull(deal.expected_amount)} style={{ fontSize: 17, fontWeight: 800, color: BLUE, whiteSpace: 'nowrap', letterSpacing: '-0.5px' }} className="num">
              {krwShort(deal.expected_amount)}
            </span>
          </div>
        }
        footer={<>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" onClick={onDelete} disabled={!canEdit || busy}
              style={{ padding: '9px 12px', background: 'none', color: canEdit ? DANGER : FAINT, border: 'none', cursor: canEdit ? 'pointer' : 'not-allowed', fontWeight: 700, fontSize: 13, fontFamily: 'inherit' }}>
              삭제
            </button>
            {/* 되돌릴 수 없는 둘 — 단계 바가 아니라 여기에만 둔다. */}
            <button type="button" onClick={onLost} disabled={!canEdit || busy}
              style={{ padding: '9px 14px', background: CARD_BG, color: canEdit ? TEXT_NOTE : FAINT, border: `1px solid ${BORDER}`, borderRadius: R.icon, cursor: canEdit ? 'pointer' : 'not-allowed', fontWeight: 700, fontSize: 13, fontFamily: 'inherit' }}>
              실주
            </button>
            {onCloseDeal && (
              <button type="button" onClick={onCloseDeal} disabled={!canEdit || busy}
                title="매출 없이 끝난 건을 닫습니다(단계는 그대로)"
                style={{ padding: '9px 14px', background: CARD_BG, color: canEdit ? TEXT_NOTE : FAINT, border: `1px solid ${BORDER}`, borderRadius: R.icon, cursor: canEdit ? 'pointer' : 'not-allowed', fontWeight: 700, fontSize: 13, fontFamily: 'inherit' }}>
                종료
              </button>
            )}
            <button type="button" onClick={onWin} disabled={!canEdit || busy}
              style={{ padding: '9px 14px', background: CARD_BG, color: canEdit ? TEXT_NOTE : FAINT, border: `1px solid ${BORDER}`, borderRadius: R.icon, cursor: canEdit ? 'pointer' : 'not-allowed', fontWeight: 700, fontSize: 13, fontFamily: 'inherit' }}>
              수주
            </button>
          </div>
          <button type="button" onClick={onClose}
            style={{ padding: '9px 18px', background: BLUE, color: CARD_BG, border: 'none', borderRadius: R.icon, cursor: 'pointer', fontWeight: 700, fontSize: 13, fontFamily: 'inherit' }}>
            닫기
          </button>
        </>}
        footStyle={{ justifyContent: 'space-between' }}
        onClose={onClose}
      >
        {/* ── 단계 바 ───────────────────────────────────────────────────── */}
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 4, padding: '12px 16px', borderBottom: `1px solid ${BORDER}` }}>
          {BAR_STAGES.map((s, i) => {
            const done = barIndex >= 0 && i < barIndex
            const now = deal.stage === s
            const day = stageDay.get(s)
            return (
              <button
                key={s}
                type="button"
                disabled={!canEdit || busy || now}
                onClick={() => onChangeStage(s)}
                title={canEdit ? `${s} 단계로 옮깁니다` : '담당자만 바꿀 수 있습니다'}
                style={{
                  flex: 1, minWidth: 0, padding: '7px 6px', borderRadius: R.icon, border: 'none',
                  background: now ? BLUE : done ? BLUE_TINT : NEUTRAL_BG,
                  color: now ? '#fff' : done ? BLUE : MUTED,
                  fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
                  cursor: !canEdit || now ? 'default' : 'pointer',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1,
                }}
              >
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s}</span>
                {/* 지난 단계는 **언제 지났는지**가 함께 보인다 — 흐름이 한 줄로 읽힌다. */}
                {day && (done || now) && (
                  <span style={{ fontSize: 10, fontWeight: 600, opacity: 0.85 }}>{shortDay(day)}</span>
                )}
              </button>
            )
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'stretch', minHeight: 440 }}>
          {/* ── 좌 380 ─────────────────────────────────────────────────── */}
          <div style={{ width: 380, flexShrink: 0, borderRight: `1px solid ${BORDER}`, padding: 16, overflowY: 'auto', maxHeight: '62vh' }}>
            <EditRow label="제목" text={deal.title} editing={editing === 'title'} canEdit={canEdit && (true)} onStart={() => startEdit('title', deal.title)}>
              <input ref={el => { inputRef.current = el }} value={draft} onChange={e => setDraft(e.target.value)}
                onBlur={() => void commit('title')} onKeyDown={keyDown('title', false)} style={inputStyle} />
            </EditRow>

            <EditRow label="예상 금액" text={deal.expected_amount != null ? String(deal.expected_amount) : ''} editing={editing === 'expected_amount'} canEdit={canEdit && (true)} onStart={() => startEdit('expected_amount', deal.expected_amount != null ? String(deal.expected_amount) : '')}>
              <input ref={el => { inputRef.current = el }} value={draft} inputMode="numeric"
                onChange={e => setDraft(e.target.value)} onBlur={() => void commit('expected_amount')}
                onKeyDown={keyDown('expected_amount', false)} style={inputStyle} />
            </EditRow>

            <EditRow label="예상 마감(월)" text={dateToMonth(deal.expected_close)} editing={editing === 'expected_close'} canEdit={canEdit && (true)} onStart={() => startEdit('expected_close', dateToMonth(deal.expected_close))}>
              <input ref={el => { inputRef.current = el }} type="month" value={draft}
                onChange={e => setDraft(e.target.value)} onBlur={() => void commit('expected_close')}
                onKeyDown={keyDown('expected_close', false)} style={{ ...inputStyle, colorScheme: 'light' }} />
            </EditRow>

            <EditRow label="담당 영업" text={deal.engineer_id != null ? String(deal.engineer_id) : ''} editing={editing === 'engineer_id'} canEdit={canEdit && (true)} onStart={() => startEdit('engineer_id', deal.engineer_id != null ? String(deal.engineer_id) : '')}>
              <select ref={el => { inputRef.current = el }} value={draft}
                onChange={e => { setDraft(e.target.value) }} onBlur={() => void commit('engineer_id')}
                onKeyDown={keyDown('engineer_id', false)} style={inputStyle}>
                <option value="">(없음)</option>
                {engineers.map(e => <option key={e.engineer_id} value={e.engineer_id}>{e.name}</option>)}
              </select>
            </EditRow>
            {/* 담당 영업의 **보이는 글자**는 번호가 아니라 이름이다 — Row 는 저장값을 들고,
                읽기 모습은 여기서 덮어 그린다. */}
            {editing !== 'engineer_id' && (
              <div style={{ marginTop: -36, marginBottom: 10, pointerEvents: 'none', ...valueStyle(false), borderBottom: 'none', background: CARD_BG }}>
                {nameOf(deal.engineer_id) || <span style={{ color: FAINT }}>—</span>}
              </div>
            )}

            <EditRow label="종류" text={(deal as { kind?: string | null }).kind ?? ''} editing={editing === 'kind'} canEdit={canEdit && (hasMemoColumn)} onStart={() => startEdit('kind', (deal as { kind?: string | null }).kind ?? '')}>
              <>
                <input ref={el => { inputRef.current = el }} value={draft} list="deal-kind-list"
                  onChange={e => setDraft(e.target.value)} onBlur={() => void commit('kind')}
                  onKeyDown={keyDown('kind', false)} style={inputStyle} />
                {/* 값 목록을 못 박지 않았다 — 이미 쓰인 값만 제안한다(db/opportunity_memo_20261130.sql). */}
                <datalist id="deal-kind-list">
                  {[...new Set(kindSuggestions ?? [])].filter(Boolean).map(k => <option key={k} value={k} />)}
                </datalist>
              </>
            </EditRow>

            <div style={{ display: 'flex', gap: 16, marginTop: 14, paddingTop: 12, borderTop: `1px solid ${BORDER}` }}>
              <div>
                <div style={labelStyle}>만든 날</div>
                <div style={{ fontSize: 13, color: TEXT_NOTE }}>{String(deal.created_at ?? '').slice(0, 10) || '—'}</div>
              </div>
              <div>
                <div style={labelStyle}>만든 사람</div>
                <div style={{ fontSize: 13, color: TEXT_NOTE }}>
                  {nameOf((deal as { created_by?: number | null }).created_by) || '—'}
                </div>
              </div>
            </div>

            {/* ── 연결 견적 ─────────────────────────────────────────────── */}
            <div style={{ ...cardStyle, marginTop: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 13, color: TEXT }}>연결 견적 {quotes.length > 0 && <span style={{ color: MUTED, fontWeight: 600 }}>{quotes.length}</span>}</b>
                <button type="button" onClick={onWriteQuote}
                  style={{ background: 'none', border: 'none', padding: 0, color: BLUE, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                  견적 쓰기 ›
                </button>
              </div>
              {quotes.length === 0
                ? <div style={{ fontSize: 12, color: FAINT }}>연결된 견적이 없습니다</div>
                : quotes.map(q => (
                  <button
                    key={q.quote_id}
                    type="button"
                    onClick={() => onOpenQuote(q.quote_id, q.quote_number ?? '')}
                    className="ems-row-hover"
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left',
                      padding: '6px 4px', background: 'none', border: 'none', borderRadius: R.icon,
                      cursor: 'pointer', fontFamily: 'inherit', minWidth: 0,
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 700, color: BLUE, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {q.quote_number ?? `#${q.quote_id}`}
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: TEXT_NOTE, background: NEUTRAL_BG, borderRadius: R.pill, padding: '1px 7px', flexShrink: 0, whiteSpace: 'nowrap' }}>
                      {salesStatusLabel(q.status ?? '')}
                    </span>
                    <span className="num" style={{ marginLeft: 'auto', fontSize: 12, color: TEXT_NOTE, flexShrink: 0 }}>
                      {krwShort(q.total_supply ?? null)}
                    </span>
                  </button>
                ))}
            </div>

            {/* ── 할 일 ────────────────────────────────────────────────── */}
            <div style={{ ...cardStyle, marginTop: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 13, color: TEXT }}>할 일 {openTasks.length > 0 && <span style={{ color: MUTED, fontWeight: 600 }}>{openTasks.length}</span>}</b>
                <TaskAddButton
                  preset={{ type: 'forecast', id: deal.opportunity_id, label: `${headCompany}${headSite ? ` » ${headSite}` : ''} » ${deal.title}` }}
                  kind="forecast"
                  label="＋ 할 일"
                  style={{ height: 'auto', padding: '1px 6px', border: 'none', background: 'none' }}
                  onSaved={onTasksChanged}
                />
              </div>
              {openTasks.length === 0
                ? <div style={{ fontSize: 12, color: FAINT }}>담아 둔 할 일이 없습니다</div>
                : openTasks.map(t => {
                  const late = !!t.due_date && t.due_date < today
                  return (
                    <label key={t.task_id} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '4px 0', cursor: 'pointer', minWidth: 0 }}>
                      <input type="checkbox" checked={!!t.done_at}
                        onChange={e => void onToggleTask(t.task_id, e.target.checked)}
                        style={{ width: 15, height: 15, flexShrink: 0, accentColor: BLUE }} />
                      <span style={{ fontSize: 12, color: TEXT, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
                      {t.due_date && (
                        <span className="num" style={{ marginLeft: 'auto', fontSize: 11, fontWeight: late ? 700 : 500, color: late ? DANGER : FAINT, flexShrink: 0 }}>
                          {shortDay(t.due_date)}
                        </span>
                      )}
                    </label>
                  )
                })}
            </div>

            {/* ── 메모 ─────────────────────────────────────────────────── */}
            <div style={{ ...cardStyle, marginTop: 10 }}>
              <div style={{ ...labelStyle, marginBottom: 6 }}>메모</div>
              {!hasMemoColumn
                ? <div style={{ fontSize: 12, color: FAINT, lineHeight: 1.6 }}>{MEMO_SCHEMA_MESSAGE}</div>
                : editing === 'memo'
                  ? (
                    <textarea
                      ref={el => { inputRef.current = el }}
                      value={draft}
                      onChange={e => setDraft(e.target.value)}
                      onBlur={() => void commit('memo')}
                      onKeyDown={keyDown('memo', true)}
                      rows={4}
                      placeholder="이 건에 대해 알아 둘 것 (Ctrl+Enter 로 저장)"
                      style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
                    />
                  )
                  : (
                    <div
                      role={canEdit ? 'button' : undefined}
                      tabIndex={canEdit ? 0 : undefined}
                      onClick={() => startEdit('memo', (deal as { memo?: string | null }).memo ?? '')}
                      onKeyDown={e => { if (canEdit && e.key === 'Enter') { e.preventDefault(); startEdit('memo', (deal as { memo?: string | null }).memo ?? '') } }}
                      style={{ ...valueStyle(canEdit), fontSize: 13, whiteSpace: 'pre-wrap', minHeight: 40 }}
                    >
                      {(deal as { memo?: string | null }).memo || <span style={{ color: FAINT }}>눌러서 적습니다</span>}
                    </div>
                  )}
            </div>
          </div>

          {/* ── 우 ─────────────────────────────────────────────────────── */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', padding: 16, gap: 10 }}>
            {/* 활동 한 줄 — Enter 로 담는다. 종류는 옆 드롭다운(activity_types). */}
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                value={actText}
                onChange={e => setActText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void sendActivity() } }}
                disabled={!canEdit || actBusy}
                placeholder="활동 기록 … Enter"
                style={{ ...inputStyle, border: `1px solid ${BORDER}`, flex: 1, minWidth: 0 }}
              />
              <select value={type} onChange={e => setActType(e.target.value)} disabled={!canEdit}
                style={{ ...inputStyle, border: `1px solid ${BORDER}`, width: 'auto', flexShrink: 0, fontSize: 13 }}>
                {types.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button type="button" onClick={() => void sendActivity()} disabled={!canEdit || actBusy || !actText.trim()}
                style={{ padding: '5px 10px', background: NEUTRAL_BG, color: TEXT_NOTE, border: 'none', borderRadius: R.icon, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                ＋ 활동
              </button>
              <button type="button" onClick={onWriteQuote}
                style={{ padding: '5px 10px', background: NEUTRAL_BG, color: TEXT_NOTE, border: 'none', borderRadius: R.icon, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                견적 쓰기
              </button>
              <TaskAddButton
                preset={{ type: 'forecast', id: deal.opportunity_id, label: `${headCompany}${headSite ? ` » ${headSite}` : ''} » ${deal.title}` }}
                kind="forecast"
                label="＋ 할 일"
                onSaved={onTasksChanged}
              />
            </div>

            {/* 타임라인 — 다섯 곳을 합쳐 최신이 위(lib/dealTimeline.ts). */}
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', maxHeight: '52vh', borderTop: `1px solid ${BORDER}`, paddingTop: 8 }}>
              {rows.length === 0
                ? <div style={{ fontSize: 12, color: FAINT, padding: '16px 2px' }}>아직 적힌 것이 없습니다</div>
                : rows.map(r => (
                  <div key={r.key} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 2px', borderBottom: `1px solid ${BORDER}`, minWidth: 0 }}>
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: TIMELINE_DOT[r.kind], flexShrink: 0, marginTop: 5 }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: TEXT_LABEL, flexShrink: 0 }}>{r.label}</span>
                        <span style={{ fontSize: 13, color: TEXT, fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</span>
                        {r.who && <span style={{ fontSize: 11, color: MUTED, flexShrink: 0 }}>{r.who}</span>}
                        <span className="num" style={{ marginLeft: 'auto', fontSize: 11, color: FAINT, flexShrink: 0 }}>{r.date}</span>
                      </div>
                      {r.body && (
                        <div style={{ fontSize: 12, color: TEXT_NOTE, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.body}</div>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </ModalCard>
    </ModalOverlay>
  )
}
