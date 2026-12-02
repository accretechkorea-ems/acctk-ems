'use client'

/**
 * 포캐스트 **상세 모달 V2** — 한 건의 모든 것이 여기 있다 (2026-11-30).
 *
 * 시안: docs/design/deal-detail.png · docs/design/deal-detail.html
 *   그 쪽의 **크기·간격·글자 크기**를 그대로 가져왔다. **색은 가져오지 않는다** —
 *   시안의 hex 는 모양 확인용이고, 코드는 lib/textTokens.ts 의 글자 토큰과
 *   CHART_COLORS 만 쓴다(.claude/rules/design-system.md 「표에 없는 hex 신규 생성 금지」).
 *
 * ── 무엇을 대신하나 ─────────────────────────────────────────────────────────
 *   「포캐스트 수정」 창을 **대체**한다. 「＋ 포캐스트」 **생성 창은 그대로**다 —
 *   아직 없는 건에는 「이 건의 흐름」이 있을 수 없다.
 *
 * ── 세 칸 ───────────────────────────────────────────────────────────────────
 *   머리    회사(점선 링크) » 사업장 · 제목(눌러서 고침) ········ 금액 ✕
 *   단계 줄  배경 없이 **글자만**. 가로를 다섯으로 나눠 가운데 맞춤.
 *           지금은 파랑 15px 굵게, 나머지 회색 12px, 지난 단계는 날짜를 10px 로.
 *           칸 사이의 ››› 는 좌→우로 빛이 흐른다(app/globals.css 의 .deal-arr).
 *   좌 420  기본 정보(2열) → 출처 → 고객 담당자 → 연결 견적 → 메모.
 *           **스크롤이 없다** — 메모 카드가 남는 높이를 먹는다.
 *   우      Composer 한 상자(접힘 한 줄 / 펼침) + 「예정」·「기록」 두 구역.
 *           **구르는 것은 타임라인뿐**이다.
 *           2026-11-30 — 늘 펼쳐져 있던 **한 줄 입력줄을 걷었다**. 한 줄짜리라 길게
 *           적을 수 없었고, 안 적을 때도 자리를 다 차지했다. 「견적 쓰기」가 기록 단추
 *           바로 옆이라 잘못 눌리기도 했다 — 그 단추는 **연결 견적 카드에만** 남는다.
 *   푸터    삭제·실주·수주 / 닫기
 *
 * ── 왜 저장 버튼이 없나 ─────────────────────────────────────────────────────
 *   값을 누르면 그 자리가 입력칸이 되고, 포커스가 빠지거나 Enter 를 누르면 저장된다.
 *   Esc 는 그 칸만 **되돌린다**(창을 닫지 않는다).
 *
 * ⚠ 수주·실주는 **푸터로만** 한다. 단계 줄에 두면 되돌릴 수 없는 일이 한 번의 클릭이
 *   된다 — 실주는 사유를 받고(LostModal), 수주는 확인을 한 번 받는다.
 */

import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import CompanyLink from '@/components/customer/CompanyLink'
import ActivityComposer from '@/components/forecast/ActivityComposer'
import { BLUE, BORDER, CARD_BG, DANGER, FAINT, MUTED, NEUTRAL_BG, TEXT } from '@/components/common/ui'
import { TEXT_LABEL, TEXT_NOTE, LABEL_WEIGHT } from '@/lib/textTokens'
import { R } from '@/lib/radius'
import { dateToMonth } from '@/components/customer/opportunity'
import { krwFull, krwShort } from '@/lib/forecastBoard'
import { salesStatusLabel } from '@/lib/categoryColors'
import { parentNameOf } from '@/lib/customerLabel'
import { buildDealTimeline, TIMELINE_DOT, type DealTimelineRow } from '@/lib/dealTimeline'
import { COMPOSER_DEFAULT_TYPES, composerTypes } from '@/lib/activityComposer'
import { BUSINESSES } from '@/lib/timelineBusiness'
import { planIsLate, sortPlans, type DealPlan } from '@/lib/dealPlan'
import type { StageHistoryRow } from '@/lib/opportunityStageHistory'
import type { Engineer, SalesActivity, SalesOpportunity } from '@/components/customer/types'

/** 단계 줄에 서는 **진행 단계**. 실주는 푸터 버튼이라 여기 없다 — 수주는 끝점이라 둔다. */
export const BAR_STAGES = ['상담', '사양검토', '견적제출', '협상', '수주'] as const

/** 「메모·종류 칸이 아직 없다」 — db/opportunity_memo_20261130.sql 적용 전. */
export const MEMO_SCHEMA_MESSAGE = '메모·종류 칸이 아직 없습니다 — db/opportunity_memo_20261130.sql 을 먼저 적용해주세요'

/**
 * 날짜 하나로 갈리는 규칙을 그 자리에서 말하던 한 줄.
 *
 * 2026-11-30 — **Composer 안으로 옮겼다**(lib/activityComposer.ts 의 COMPOSER_HINT ·
 * COMPOSER_PLAN_HINT). 늘 같은 글을 띄우는 대신, 날짜가 앞날이 되는 **그때만** 예정
 * 이야기를 한다. 이 이름은 밖에서 쓰던 곳이 있어 그 두 줄을 가리키는 자리로 남긴다.
 */
export { COMPOSER_HINT as COMPOSE_HINT, COMPOSER_PLAN_HINT } from '@/lib/activityComposer'

// ── 시안에서 가져온 값 ──────────────────────────────────────────────────────
/** 모달 — min(1400px, 96vw) × 92vh (시안 .modal). */
export const DEAL_MODAL_WIDTH = 1400
/** 좌 칸 (시안 .body 의 grid-template-columns: 380px 1fr). */
export const DEAL_LEFT_WIDTH = 380

/**
 * 좌 칸 2열의 **키 글자**. 시안은 흐림(MUTED)인데 여기서는 TEXT_LABEL 을 쓴다 —
 * 디자인 표가 「칸 이름」을 그 값으로 못 박고 있고(.claude/rules/design-system.md),
 * scripts/text-color-check.js 가 라벨 뭉치에 흐림을 쓰는 것을 막는다. 읽고 나서
 * 값을 고르는 글자라 대비가 더 필요하다.
 */
const labelStyle: CSSProperties = { fontSize: 12, color: TEXT_LABEL }
const cardStyle: CSSProperties = {
  border: `1px solid ${BORDER}`, borderRadius: R.tile, padding: '8px 12px',
  display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0,
}
const cardHead: CSSProperties = {
  margin: 0, fontSize: 12, color: MUTED, fontWeight: LABEL_WEIGHT, display: 'flex', alignItems: 'center',
}
const countChip: CSSProperties = {
  marginLeft: 6, fontSize: 11, background: NEUTRAL_BG, padding: '1px 6px', borderRadius: R.pill, color: TEXT_LABEL,
}
const headAction: CSSProperties = {
  marginLeft: 'auto', color: BLUE, fontWeight: LABEL_WEIGHT, fontSize: 12,
  background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit',
}
/**
 * 카드 한 줄 — **값 글자는 진한 것**(TEXT)이다(2026-11-30). 보조 글자로 눕히면 카드 넷이
 * 전부 흐려져 「읽을 것」과 「거드는 말」이 갈리지 않는다. 라벨만 TEXT_LABEL 이다.
 */
const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: TEXT, minWidth: 0 }
const linkStyle: CSSProperties = {
  color: BLUE, fontWeight: LABEL_WEIGHT, background: 'none', border: 'none', padding: 0,
  cursor: 'pointer', fontFamily: 'inherit', fontSize: 12,
}
const inputStyle: CSSProperties = {
  width: '100%', padding: '3px 6px', border: `1px solid ${BLUE}`, borderRadius: R.icon,
  boxSizing: 'border-box', color: TEXT, background: CARD_BG, outline: 'none', fontSize: 13, fontFamily: 'inherit',
}
/**
 * 머리줄 제목 칸 — 시안 .head .t .ti 그대로: 14px · 보통 굵기 · 보조 글자색 ·
 * 여백 2/6. 테두리는 투명이고 **호버 때만** 뜬다(.deal-kv).
 */
const TITLE_CELL: CSSProperties = { fontSize: 14, fontWeight: 400, color: TEXT_NOTE, padding: '2px 6px' }

/** 값 칸(평소) — 누르면 고쳐진다는 것은 **테두리가 뜨는 것**으로 알린다(시안 .kv .v:hover). */
const valueStyle = (editable: boolean): CSSProperties => ({
  fontSize: 13, color: TEXT, padding: '3px 6px', borderRadius: R.icon,
  border: '1px solid transparent', cursor: editable ? 'text' : 'default',
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0,
})
// 한 줄 입력줄이 쓰던 두 모양(composeField · composeBtn)은 **걷었다**(2026-11-30) —
// 그 줄을 Composer 한 상자가 대신한다(components/forecast/ActivityComposer.tsx).
/**
 * 「수주」의 글자색 — 디자인 표의 **활성 초록**이다. 값을 적지 않고 토큰을 부른다
 * (app/globals.css 의 --color-success — scripts/color-token-check.js 가 그 값을 센다).
 */
const WIN = 'var(--color-success)'
const footBtn = (color: string): CSSProperties => ({
  height: 34, padding: '0 14px', borderRadius: R.control, border: `1px solid ${BORDER}`,
  background: CARD_BG, fontSize: 13, fontWeight: LABEL_WEIGHT, color,
  cursor: 'pointer', fontFamily: 'inherit',
})
const sectionHead: CSSProperties = {
  fontSize: 11, color: MUTED, fontWeight: LABEL_WEIGHT, padding: '6px 0 2px', borderBottom: `1px solid ${BORDER}`,
}
const evRow: CSSProperties = {
  display: 'grid', gridTemplateColumns: '18px 1fr', gap: 10, padding: '7px 0', borderTop: `1px solid ${BORDER}`,
}

export type DealField = 'title' | 'expected_amount' | 'expected_close' | 'engineer_id' | 'kind' | 'memo' | 'business'

/** 「출처 · 리드」 카드가 읽는 것 — 리드 한 줄에서 쓰는 칸만 적는다. */
export type DealLead = {
  lead_id: number
  lead_no: string | null
  created_at: string | null
  partner_company: string | null
  partner_name: string | null
  partner_contact: string | null
  request_note: string | null
  /** 이름으로 찾아낸 대리점 줄. 없으면 글자만 선다. */
  agency_customer_id?: number | null
}

/** 「고객 담당자」 카드가 읽는 것. */
export type DealContact = {
  contact_id: number
  name: string | null
  position: string | null
  department: string | null
  mobile: string | null
  phone: string | null
}

type Props = {
  deal: SalesOpportunity | null
  activities: readonly SalesActivity[]
  stages: readonly StageHistoryRow[]
  /** 이 건에 걸린 할 일 — 「예정」 구역이 쓴다. */
  plans: readonly DealPlan[]
  engineers: readonly Engineer[]
  /** 리드에서 온 건이면 그 리드. 직판이면 null. */
  lead?: DealLead | null
  contacts?: readonly DealContact[]
  kindSuggestions?: readonly string[]
  canEdit: boolean
  busy?: boolean
  /** 메모·종류 칸이 DB 에 있나. 없으면 그 둘만 읽기 전용이 된다. */
  hasMemoColumn?: boolean
  /**
   * 사업 칸이 DB 에 있는가(db/opportunity_business_20261202.sql).
   * 없으면 그 줄을 **아예 세우지 않는다** — 골라도 담기지 않는 칸을 보여 주지 않는다.
   */
  hasBusinessColumn?: boolean
  /** 오늘('YYYY-MM-DD') — 예정/활동을 가르고 지난 예정을 빨갛게 한다. */
  today: string
  activityTypes?: readonly string[]
  /**
   * Composer 접힘 줄의 **자주 쓰는 종류 셋**. 부모가 이 사람의 자국으로 고른다
   * (lib/activityComposer.ts 의 frequentActivityTypes). 그 셈을 창 안에서 하지 않는
   * 까닭: 이 창은 **한 건의 활동**만 받는데, 「자주 쓰는 것」은 그 사람의 **모든 건**을
   * 봐야 나온다.
   */
  frequentTypes?: readonly string[]
  /** 「담당 ○○○」에 적을 글자 — 지금 보고 있는 사람. 비면 그 칸을 세우지 않는다. */
  meLabel?: string
  /** 지금 보는 사람의 번호 — Composer 의 담당 드롭다운 기본값이다(2026-12-02). */
  meEngineerId?: number | null

  onClose: () => void
  onPatch: (field: DealField, value: string | number | null) => Promise<boolean>
  onChangeStage: (next: string) => void
  onWin: () => void
  onLost: () => void
  /** 매출 없이 끝난 건을 닫는다. 쓸 수 있을 때만 넘어온다(수주 단계·아직 안 닫힘). */
  onCloseDeal?: () => void
  onDelete: () => void
  /**
   * **닫은 건을 다시 연다** (2026-12-02). 주지 않으면 그 단추가 꺼진 채 선다.
   * 단계를 닫기 전으로 되돌리고 종료 사유를 비우고 사건 한 줄을 남긴다.
   */
  onReopen?: () => void
  /** 한 줄 적기 — 날짜가 오늘 이후면 예정(tasks), 아니면 활동(sales_activities). */
  onAddRecord: (type: string, content: string, date: string, engineerId: number | null) => Promise<boolean>
  /** 예정을 체크 — 같은 종류·내용으로 **오늘 활동**을 만들고 그 할 일을 끝낸다. */
  onCheckPlan: (plan: DealPlan) => Promise<boolean>
  onWriteQuote: () => void
  onOpenQuote: (quoteId: number, quoteNumber: string) => void
  onOpenLead?: (leadId: number) => void
  onOpenAgency?: (agencyCustomerId: number) => void
  onAddContact?: () => void
  onOpenCompany?: () => void
}

/**
 * 칸 사이 화살표의 **크기 칸** — 지금 단계에서 멀어질수록 작아진다(시안 .arr.l/.m/.s).
 *
 *   l  22px · 지금 단계의 **양옆** (i === now-1 또는 i === now). 여기에만 빛이 흐른다.
 *   m  17px · 그 바깥 한 칸
 *   s  13px · 그 나머지
 *
 * `now` 가 -1 이면(실주처럼 바에 없는 단계) 전부 작은 것으로 둔다 — 가리킬 곳이 없다.
 */
export function arrowTier(index: number, now: number): 's' | 'm' | 'l' {
  if (now < 0) return 's'
  const d = Math.min(Math.abs(index - now), Math.abs(index - (now - 1)))
  return d === 0 ? 'l' : d === 1 ? 'm' : 's'
}

/** 「2026-11-30」 → 「11/30」. 단계 줄의 날짜. */
const slashDay = (d: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  return m ? `${Number(m[2])}/${Number(m[3])}` : ''
}
/** 「2026-11-30」 → 「11-30」. 타임라인 오른쪽. */
const dashDay = (d: string): string => (/^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(5, 10) : d)

/**
 * 값 한 칸 — 누르면 그 자리가 입력칸이 된다.
 *
 * ⚠ **렌더 안에서 만들지 않는다.** 함수 안에 두면 렌더마다 다른 컴포넌트가 되어 React 가
 *   통째로 다시 그리고, 고치던 입력칸이 포커스를 잃는다(eslint react-hooks/static-components).
 */
/** 비어 있는 칸이 말하는 것 — 눌러서 채우라는 뜻이다. */
export const NEEDS_INPUT = '입력 필요'

function EditCell({ text, editing, canEdit, onStart, needsInput, style, children }: {
  /**
   * 평소에 **보이는 글자**. 고칠 때 입력칸에 넣는 값과 **다를 수 있다** —
   * 금액은 「1,234만」으로 보이고 고칠 때는 숫자만, 담당 영업은 이름으로 보이고 고칠 때는 번호다.
   */
  text: string
  editing: boolean
  canEdit: boolean
  onStart: () => void
  /**
   * 비었을 때 **「입력 필요」를 빨갛게** 세운다(2026-11-30). 금액·마감처럼 비어 있으면
   * 포캐스트가 집계에 들어가지 못하는 칸에 준다 — 「—」는 비었다는 것만 말하고
   * 채워야 한다는 것은 말하지 않는다.
   */
  needsInput?: boolean
  /**
   * 그 자리만의 글자 모양. 머리줄 제목이 쓴다 — **상자가 아니라 글자로 보여야** 한다
   * (시안 .ti: 14px · 보조 글자색 · 투명 테두리, 호버 때만 테두리가 뜬다).
   */
  style?: CSSProperties
  children?: ReactNode
}) {
  if (editing) return <>{children}</>
  return (
    <div
      role={canEdit ? 'button' : undefined}
      tabIndex={canEdit ? 0 : undefined}
      onClick={onStart}
      onKeyDown={e => { if (canEdit && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onStart() } }}
      title={canEdit ? '눌러서 고칩니다' : '담당자만 고칠 수 있습니다'}
      className={canEdit ? 'deal-kv' : undefined}
      style={{ ...valueStyle(canEdit), ...style }}
    >
      {text || (needsInput
        ? <span style={{ color: DANGER, fontWeight: LABEL_WEIGHT }}>{NEEDS_INPUT}</span>
        : <span style={{ color: FAINT }}>—</span>)}
    </div>
  )
}

export default function DealDetailModal({
  deal, activities, stages, plans, engineers, lead, contacts, kindSuggestions,
  canEdit, busy, hasMemoColumn = true, hasBusinessColumn = false, today, activityTypes, frequentTypes, meLabel, meEngineerId,
  onClose, onPatch, onChangeStage, onWin, onLost, onCloseDeal, onDelete,
  onAddRecord, onCheckPlan, onWriteQuote, onOpenQuote, onOpenLead, onOpenAgency, onReopen,
  onAddContact, onOpenCompany,
}: Props) {
  const [editing, setEditing] = useState<DealField | null>(null)
  const [draft, setDraft] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
  // 적는 일의 상태는 **Composer 가 제 안에** 들고 있다(종류·내용·날짜·보내는 중).
  const inputRef = useRef<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>(null)

  /**
   * 고를 수 있는 종류 — DB 목록에서 **이 창에서 적을 일이 아닌 것을 빼고**, 비면
   * 기본 여섯으로 떨어진다(2026-12-02, lib/activityComposer.ts 의 composerTypes).
   */
  const types = composerTypes(activityTypes ?? [])
  /**
   * 접힘 줄의 칩 셋. 부모가 **이 사람의 자국**으로 골라 넘긴다(lib/activityComposer.ts).
   * 넘어오지 않으면 기본 셋이다 — 빈 자리를 보여 주지 않는다.
   */
  const quickTypes = frequentTypes && frequentTypes.length > 0 ? frequentTypes : [...COMPOSER_DEFAULT_TYPES]

  const nameOf = useMemo(() => {
    const m = new Map(engineers.map(e => [e.engineer_id, (e.name ?? '').trim()]))
    return (id: number | null | undefined) => (id == null ? '' : m.get(id) ?? '')
  }, [engineers])
  /**
   * 「박상욱 책임」 — 이름 뒤에 직급. 칸반 카드·끝난 건 표와 **같은 규칙**이다
   * (components/pipeline/OpportunityCard.tsx 의 ownerLabel). 직급이 없으면 이름만.
   */
  const ownerLabelOf = useMemo(() => {
    const m = new Map(engineers.map(e => [e.engineer_id, [(e.name ?? '').trim(), (e.position ?? '').trim()].filter(Boolean).join(' ')]))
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
      // 예정은 **위 구역**이 맡는다 — 기록 구역에 또 세우면 한 줄이 두 번 보인다.
      tasks: [],
      nameOf,
      amountText: krwShort,
    })
  }, [deal, activities, stages, nameOf])

  /**
   * 그 단계로 옮긴 날 — 단계 줄이 지난 칸 옆에 작게 적는다.
   * ⚠ **이른 반환보다 위**에 있어야 한다(훅은 렌더마다 같은 차례로 불린다).
   */
  const stageDay = useMemo(() => {
    const m = new Map<string, string>()
    for (const s of stages) {
      const to = String(s.to_stage ?? '').trim()
      if (to) m.set(to, String(s.changed_at ?? '').slice(0, 10))
    }
    return m
  }, [stages])

  const openPlans = useMemo(() => sortPlans(plans), [plans])

  if (!deal) return null

  const company = (parentNameOf(deal.customers?.parent) ?? '').trim()
  const site = (deal.customers?.site_name ?? '').trim()
  const fallbackName = (deal.customers?.company_name ?? '').trim()
  const headCompany = company || fallbackName || '-'
  const headSite = company ? site : (site && site !== fallbackName ? site : '')

  const barIndex = BAR_STAGES.indexOf(deal.stage as (typeof BAR_STAGES)[number])
  const quotes = deal.quotes ?? []

  // ── 그 자리 편집 ──────────────────────────────────────────────────────────
  const startEdit = (field: DealField, current: string) => {
    if (!canEdit) return
    if ((field === 'memo' || field === 'kind') && !hasMemoColumn) return
    setEditing(field)
    setDraft(current)
    // 다음 그림에서 입력칸이 선다 — 그때 포커스를 준다.
    setTimeout(() => inputRef.current?.focus(), 0)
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
  const keyDown = (field: DealField, multiline: boolean) => (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); setEditing(null); return }
    if (e.key === 'Enter' && (!multiline || (e.metaKey || e.ctrlKey))) {
      e.preventDefault()
      void commit(field)
    }
  }


  const memo = (deal as { memo?: string | null }).memo ?? ''
  /** 닫힌 건인가 — 닫은 자국이 있으면 그렇다. 푸터가 「다시 열기」 하나로 바뀐다. */
  const closed = String(deal.closed_at ?? '').trim() !== ''
  const kind = (deal as { kind?: string | null }).kind ?? ''
  /** 사업 — 칸이 없는 DB 에서는 빈 글자다(줄 자체가 서지 않는다). */
  const business = (deal as { business?: string | null }).business ?? ''
  const createdBy = nameOf((deal as { created_by?: number | null }).created_by)
/**
 * 직판 카드가 적을 사람 — 만든 사람 → 담당 영업 → (없으면 빈 글자).
 * 빈 글자면 카드가 「직판」만 적는다.
 */
  const sourcePerson = ownerLabelOf((deal as { created_by?: number | null }).created_by)
    || ownerLabelOf(deal.engineer_id)

  return (
    <ModalOverlay onClose={onClose}>
      <ModalCard
        width={DEAL_MODAL_WIDTH}
        ariaLabel={`${headCompany} · ${deal.title}`}
        bodyStyle={{ padding: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}
        style={{ width: `min(${DEAL_MODAL_WIDTH}px, 96vw)`, maxWidth: `min(${DEAL_MODAL_WIDTH}px, 96vw)`, height: '92vh' }}
        headStyle={{ padding: '12px 18px 10px' }}
        footStyle={{ justifyContent: 'space-between', padding: '10px 18px' }}
        onClose={onClose}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', minWidth: 0, flex: 1 }}>
              <CompanyLink name={headCompany} companyId={deal.customers?.parent_customer_id ?? null} onOpen={onOpenCompany} fontSize={17} tone="link" />
              {headSite && (
                <>
                  <span aria-hidden style={{ fontSize: 17, color: MUTED, fontWeight: 400, margin: '0 6px' }}>»</span>
                  <b style={{ fontSize: 17, fontWeight: 700, color: TEXT }}>{headSite}</b>
                </>
              )}
              {/**
                * 제목은 **머리줄에서** 고친다(시안 .head .t .ti) — 좌 칸에 제목 줄을 두지 않는다.
                *
                * 평소에는 **글자**다(2026-11-30). 늘 상자로 보이면 머리줄에 입력칸이 하나 박혀
                * 있는 꼴이라 회사 » 사업장과 한 줄로 읽히지 않는다. 누르면 그 자리가 칸이 되고,
                * 포커스가 빠지거나 Enter 면 저장, Esc 면 되돌린다(저장하지 않는다).
                */}
              <span style={{ marginLeft: 10, minWidth: 0, flex: 1 }}>
                <EditCell text={deal.title} editing={editing === 'title'} canEdit={canEdit}
                  style={TITLE_CELL}
                  onStart={() => startEdit('title', deal.title)}>
                  <input ref={el => { inputRef.current = el }} value={draft} onChange={e => setDraft(e.target.value)}
                    onBlur={() => void commit('title')} onKeyDown={keyDown('title', false)}
                    style={{ ...inputStyle, fontSize: 14 }} />
                </EditCell>
              </span>
            </div>
            <span title={krwFull(deal.expected_amount)} className="num"
              style={{ fontSize: 17, fontWeight: 700, color: BLUE, whiteSpace: 'nowrap', flexShrink: 0 }}>
              {krwShort(deal.expected_amount)}
            </span>
          </div>
        }
        /**
         * 푸터 (2026-12-02) —
         *   · 「닫기」를 걷었다. 닫는 길은 ✕ · Esc · 바깥 클릭 셋이고, 오른쪽 아래의 파란
         *     단추는 **저장**으로 읽혔다(이 창에는 저장 단추가 없다).
         *   · 좌·우 **구분선이 바닥까지** 내려온다 — 본문의 380 경계와 같은 자리다.
         *     단추는 그 좌 칸 안에서 **왼쪽 정렬**이다.
         *   · 「수주」는 **초록**이다(디자인 표의 활성색) — 되돌릴 수 없는 일 셋 가운데
         *     하나만 좋은 일이라, 삭제·실주(빨강)와 색으로 갈린다.
         *   · **닫힌 건**은 셋 대신 「다시 열기」 하나다. 끝난 건에 삭제·실주·수주를
         *     세워 두면 무엇을 눌러야 하는지 알 수 없다.
         */
        footer={
          <div style={{ display: 'grid', gridTemplateColumns: `${DEAL_LEFT_WIDTH}px 1fr`, width: '100%' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', borderRight: `1px solid ${BORDER}`, paddingRight: 12 }}>
              {closed
                ? (
                  <button type="button" onClick={onReopen} disabled={!canEdit || busy || !onReopen}
                    title="닫은 건을 다시 엽니다 — 단계를 되돌리고 종료 사유를 비웁니다"
                    style={footBtn(canEdit && onReopen ? TEXT : FAINT)}>다시 열기</button>
                ) : (<>
                  <button type="button" onClick={onDelete} disabled={!canEdit || busy} style={footBtn(canEdit ? DANGER : FAINT)}>삭제</button>
                  <button type="button" onClick={onLost} disabled={!canEdit || busy} style={footBtn(canEdit ? DANGER : FAINT)}>실주</button>
                  {/* 「수주」 — 지금까지 「종료」였던 단추와 **같은 자리**다(매출 없이 끝난 건을 닫는다).
                      노출 조건은 그대로이고 **이름만** 바뀌었다. 그 조건이 아닐 때는 단계를 수주로
                      옮기는 쪽(onWin)이 선다 — 둘 다 「이 건을 땄다」는 한 가지 뜻이다. */}
                  {onCloseDeal
                    ? <button type="button" onClick={onCloseDeal} disabled={!canEdit || busy}
                        title="매출 없이 끝난 건을 닫습니다(단계는 그대로)" style={footBtn(canEdit ? WIN : FAINT)}>수주</button>
                    : <button type="button" onClick={onWin} disabled={!canEdit || busy} style={footBtn(canEdit ? WIN : FAINT)}>수주</button>}
                </>)}
            </div>
            <div />
          </div>
        }
      >
        {/* ── 단계 줄 — 배경 없이 글자만, 가로를 다섯으로 ─────────────────── */}
        {/* 바 위 여백은 거의 없다(2026-11-30) — 머리줄 밑선에 붙어야 제목과 단계가 한 덩이로 읽힌다. */}
        <div className="deal-stages" style={{ padding: '2px 18px 3px', borderBottom: `1px solid ${BORDER}` }}>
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
                className={`deal-stg${now ? ' on' : ''}`}
                style={{ color: now ? BLUE : done ? MUTED : FAINT, cursor: !canEdit || now ? 'default' : 'pointer' }}
              >
                <span>{s}</span>
                {day && (done || now) && <span className="deal-stg-d" style={{ color: FAINT }}>{slashDay(day)}</span>}
                {/* 화살표는 **지금 단계에서 멀어질수록 작아진다**(시안 .arr.l/.m/.s).
                    지금 칸의 양옆 둘만 큰 것(.l)이고 거기에만 빛이 흐른다. */}
                {i < BAR_STAGES.length - 1 && (
                  <span aria-hidden className={`deal-arr ${arrowTier(i, barIndex)}`}><i>›</i><i>›</i><i>›</i></span>
                )}
              </button>
            )
          })}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: `${DEAL_LEFT_WIDTH}px 1fr`, flex: 1, minHeight: 0 }}>
          {/* ── 좌 420 — **구르지 않는다** ──────────────────────────────── */}
          <div style={{
            padding: '12px 18px', borderRight: `1px solid ${BORDER}`,
            display: 'flex', flexDirection: 'column', gap: 10, overflow: 'hidden', minHeight: 0,
          }}>
            {/* 기본 정보 — 2열(시안 .kv: 72px 1fr 72px 1fr) */}
            <div style={{ display: 'grid', gridTemplateColumns: '72px 1fr 72px 1fr', gap: '4px 8px', alignItems: 'center' }}>
              {/* 차례는 **만든 날 · 담당 → 금액 · 마감 → 종류**다(2026-11-30).
                  「누구의 언제 건인가」가 먼저 서고, 그 다음이 「얼마·언제까지」다. */}
              <span style={labelStyle}>만든 날</span>
              <span style={{ fontSize: 13, color: TEXT, padding: '3px 6px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {[String(deal.created_at ?? '').slice(0, 10), createdBy].filter(Boolean).join(' · ') || '—'}
              </span>

              <span style={labelStyle}>담당 영업</span>
              <EditCell text={ownerLabelOf(deal.engineer_id)} editing={editing === 'engineer_id'} canEdit={canEdit}
                onStart={() => startEdit('engineer_id', deal.engineer_id != null ? String(deal.engineer_id) : '')}>
                <select ref={el => { inputRef.current = el }} value={draft}
                  onChange={e => setDraft(e.target.value)} onBlur={() => void commit('engineer_id')}
                  onKeyDown={keyDown('engineer_id', false)} style={inputStyle}>
                  <option value="">(없음)</option>
                  {engineers.map(e => <option key={e.engineer_id} value={e.engineer_id}>{e.name}</option>)}
                </select>
              </EditCell>

              <span style={labelStyle}>예상 금액</span>
              <EditCell text={deal.expected_amount != null ? krwShort(deal.expected_amount) : ''} needsInput
                editing={editing === 'expected_amount'} canEdit={canEdit}
                onStart={() => startEdit('expected_amount', deal.expected_amount != null ? String(deal.expected_amount) : '')}>
                <input ref={el => { inputRef.current = el }} value={draft} inputMode="numeric"
                  onChange={e => setDraft(e.target.value)} onBlur={() => void commit('expected_amount')}
                  onKeyDown={keyDown('expected_amount', false)} style={inputStyle} />
              </EditCell>

              <span style={labelStyle}>예상 마감</span>
              <EditCell text={dateToMonth(deal.expected_close)} needsInput editing={editing === 'expected_close'} canEdit={canEdit}
                onStart={() => startEdit('expected_close', dateToMonth(deal.expected_close))}>
                <input ref={el => { inputRef.current = el }} type="month" value={draft}
                  onChange={e => setDraft(e.target.value)} onBlur={() => void commit('expected_close')}
                  onKeyDown={keyDown('expected_close', false)} style={{ ...inputStyle, colorScheme: 'light' }} />
              </EditCell>

              {/* 사업 — 20(계측) · 80(반도체). 포캐스트 줄에는 장비도 견적 종류도 없어
                  판정할 거리가 없다. 그래서 칸으로 들고 있는다(2026-12-02).
                  비워 두면 활동 이력 필터에서 **둘 다**에 보인다 — 모르는 건을 한쪽으로
                  접지 않는다. 칸이 아직 없는 DB 에서는 이 줄이 서지 않는다. */}
              {hasBusinessColumn && (<>
                <span style={labelStyle}>사업</span>
                <EditCell text={business} editing={editing === 'business'} canEdit={canEdit}
                  onStart={() => startEdit('business', business)}>
                  <select ref={el => { inputRef.current = el }} value={draft}
                    onChange={e => setDraft(e.target.value)} onBlur={() => void commit('business')}
                    onKeyDown={keyDown('business', false)} style={inputStyle}>
                    <option value="">(없음)</option>
                    {BUSINESSES.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </EditCell>
                <span />
                <span />
              </>)}

              <span style={labelStyle}>종류</span>
              {/* 종류는 **한 줄을 다 쓴다**(2026-11-30) — 「교체·증설(2호기)」처럼 길어질 수 있어
                  반 칸에 두면 말줄임으로 잘린다. 잘린 분류는 분류가 아니다. */}
              <div style={{ gridColumn: '2 / 5', minWidth: 0 }}>
                <EditCell text={kind} editing={editing === 'kind'} canEdit={canEdit && hasMemoColumn}
                  onStart={() => startEdit('kind', kind)}>
                  <>
                    <input ref={el => { inputRef.current = el }} value={draft} list="deal-kind-list"
                      onChange={e => setDraft(e.target.value)} onBlur={() => void commit('kind')}
                      onKeyDown={keyDown('kind', false)} style={inputStyle} />
                    {/* 값 목록을 못 박지 않았다 — 이미 쓰인 값만 제안한다. */}
                    <datalist id="deal-kind-list">
                      {[...new Set(kindSuggestions ?? [])].filter(Boolean).map(k => <option key={k} value={k} />)}
                    </datalist>
                  </>
                </EditCell>
              </div>
            </div>

            {/* ── 출처 ─────────────────────────────────────────────────── */}
            {lead
              ? (
                <div data-source="lead" style={{ ...cardStyle, background: 'var(--color-bg-subtle)' }}>
                  {/* 「출처 ·」를 걷었다(2026-11-30) — 카드가 거기 있는 것만으로 출처다.
                      제목이 짧을수록 그 아래 줄(리드 번호·접수일·대리점)이 먼저 읽힌다. */}
                  <h5 style={cardHead}>리드</h5>
                  <div style={rowStyle}>
                    <button type="button" style={linkStyle} onClick={() => onOpenLead?.(lead.lead_id)}>
                      {lead.lead_no ?? `#${lead.lead_id}`} ›
                    </button>
                    <span>접수 {String(lead.created_at ?? '').slice(0, 10) || '—'}</span>
                    {lead.partner_company && (
                      <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                        대리점{' '}
                        {lead.agency_customer_id != null
                          ? <button type="button" style={linkStyle} onClick={() => onOpenAgency?.(lead.agency_customer_id as number)}>{lead.partner_company} ›</button>
                          : <b style={{ color: TEXT }}>{lead.partner_company}</b>}
                      </span>
                    )}
                  </div>
                  {(lead.partner_name || lead.partner_contact) && (
                    <div style={rowStyle}>
                      {lead.partner_name && <span>대리점 담당 <b style={{ color: TEXT }}>{lead.partner_name}</b></span>}
                      {lead.partner_contact && (
                        <a href={`tel:${lead.partner_contact}`} className="card-link"
                          style={{ marginLeft: 'auto', color: BLUE, fontSize: 12, textDecoration: 'none', flexShrink: 0 }}>
                          {lead.partner_contact}
                        </a>
                      )}
                    </div>
                  )}
                  {lead.request_note && (
                    <>
                      <div style={{
                        fontSize: 12, color: TEXT_NOTE, background: CARD_BG, border: `1px solid ${BORDER}`,
                        borderRadius: R.icon, padding: '5px 8px', lineHeight: 1.5,
                        ...(noteOpen
                          ? { maxHeight: 120, overflowY: 'auto' }
                          : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }),
                      }}>
                        {lead.request_note}
                      </div>
                      <button type="button" onClick={() => setNoteOpen(v => !v)}
                        style={{ ...linkStyle, fontSize: 11, alignSelf: 'flex-start' }}>
                        {noteOpen ? '접기 ‹' : '전체 보기 ›'}
                      </button>
                    </>
                  )}
                </div>
              )
              : (
                <div data-source="direct" style={{ ...cardStyle, background: 'var(--color-bg-subtle)', gap: 0 }}>
                  {/**
                    * 직판은 한 줄이다 — 「직판 · {사람}」. 그 사람이 곧 출처다.
                    *
                    * 누구를 적나 (2026-11-30):
                    *   ① 만든 사람(created_by) — 그 칸이 있고 채워져 있을 때
                    *   ② 없으면 **담당 영업** — 직판은 담당이 열어 두는 것이 보통이다
                    *   ③ 둘 다 없으면 **「직판」만** 적는다
                    * ⚠ 「—」 는 쓰지 않는다 — 모른다는 말을 굳이 자리까지 차지하며 할 까닭이 없다.
                    */}
                  <h5 style={cardHead}>
                    직판
                    {sourcePerson && <span style={{ marginLeft: 6, fontWeight: 400, color: TEXT }}>{`· ${sourcePerson}`}</span>}
                  </h5>
                </div>
              )}

            {/* ── 고객 담당자 ──────────────────────────────────────────── */}
            <div style={cardStyle}>
              <h5 style={cardHead}>
                고객 담당자
                {(contacts?.length ?? 0) > 0 && <span style={countChip}>{contacts?.length}</span>}
                {onAddContact && <button type="button" style={headAction} onClick={onAddContact} title="담당자를 추가합니다">＋</button>}
              </h5>
              {(contacts?.length ?? 0) === 0
                ? <div style={{ fontSize: 12, color: FAINT }}>담당자가 없습니다</div>
                : (contacts ?? []).map(c => {
                  const tel = (c.mobile ?? '').trim() || (c.phone ?? '').trim()
                  return (
                    <div key={c.contact_id} style={rowStyle}>
                      <b style={{ color: TEXT, flexShrink: 0 }}>{c.name ?? '—'}</b>
                      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {[c.position, c.department].filter(Boolean).join(' · ')}
                      </span>
                      {tel && (
                        <a href={`tel:${tel}`} className="card-link"
                          style={{ marginLeft: 'auto', color: BLUE, fontSize: 12, textDecoration: 'none', flexShrink: 0 }}>
                          {tel}
                        </a>
                      )}
                    </div>
                  )
                })}
            </div>

            {/* ── 연결 견적 ────────────────────────────────────────────── */}
            <div style={cardStyle}>
              <h5 style={cardHead}>
                연결 견적
                {quotes.length > 0 && <span style={countChip}>{quotes.length}</span>}
                <button type="button" style={headAction} onClick={onWriteQuote}>견적 쓰기 ›</button>
              </h5>
              {quotes.length === 0
                ? <div style={{ fontSize: 12, color: FAINT }}>연결된 견적이 없습니다</div>
                : quotes.map(q => (
                  <div key={q.quote_id} style={rowStyle}>
                    <button type="button" onClick={() => onOpenQuote(q.quote_id, q.quote_number ?? '')}
                      style={{ ...linkStyle, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {q.quote_number ?? `#${q.quote_id}`}
                    </button>
                    <span style={{ fontSize: 11, fontWeight: LABEL_WEIGHT, color: TEXT_NOTE, background: NEUTRAL_BG, borderRadius: R.pill, padding: '1px 7px', flexShrink: 0, whiteSpace: 'nowrap' }}>
                      {salesStatusLabel(q.status ?? '')}
                    </span>
                    <span className="num" style={{ marginLeft: 'auto', fontWeight: LABEL_WEIGHT, color: TEXT, flexShrink: 0 }}>
                      {krwShort(q.total_supply ?? null)}
                    </span>
                  </div>
                ))}
            </div>

            {/* ── 메모 — **남는 높이를 먹는다**(좌 칸에 스크롤이 없는 까닭) ── */}
            <div style={{ ...cardStyle, flex: 1, minHeight: 0 }}>
              <h5 style={cardHead}>메모</h5>
              {!hasMemoColumn
                ? <div style={{ fontSize: 12, color: FAINT, lineHeight: 1.6 }}>{MEMO_SCHEMA_MESSAGE}</div>
                : editing === 'memo'
                  ? (
                    <textarea ref={el => { inputRef.current = el }} value={draft}
                      onChange={e => setDraft(e.target.value)} onBlur={() => void commit('memo')}
                      onKeyDown={keyDown('memo', true)}
                      placeholder="이 건에 대해 알아 둘 것 (Ctrl+Enter 로 저장)"
                      style={{ ...inputStyle, flex: 1, minHeight: 0, resize: 'none', lineHeight: 1.6, fontSize: 12 }} />
                  )
                  : (
                    <div
                      role={canEdit ? 'button' : undefined}
                      tabIndex={canEdit ? 0 : undefined}
                      onClick={() => startEdit('memo', memo)}
                      onKeyDown={e => { if (canEdit && e.key === 'Enter') { e.preventDefault(); startEdit('memo', memo) } }}
                      style={{ fontSize: 12, color: TEXT, lineHeight: 1.6, whiteSpace: 'pre-wrap', flex: 1, minHeight: 0, overflowY: 'auto', cursor: canEdit ? 'text' : 'default' }}
                    >
                      {memo || <span style={{ color: FAINT }}>눌러서 적습니다</span>}
                    </div>
                  )}
            </div>
          </div>

          {/* ── 우 — 입력줄 + 예정/기록 ─────────────────────────────────── */}
          <div style={{ padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 }}>
            {/* Composer — 타임라인 맨 위 한 상자. 접힘 한 줄 / 펼침.
                「견적 쓰기」는 여기 두지 않는다 — 연결 견적 카드 머리에만 있다. */}
            <ActivityComposer
              types={types}
              frequentTypes={quickTypes}
              today={today}
              meLabel={meLabel}
              engineers={engineers}
              defaultEngineerId={meEngineerId ?? null}
              canEdit={canEdit}
              onSubmit={onAddRecord}
            />

            <div style={{ display: 'flex', flexDirection: 'column', overflowY: 'auto', flex: 1, minHeight: 0 }}>
              {/* 예정 — 아직 오지 않은 일. 체크하면 그 자리에서 활동이 된다. */}
              {openPlans.length > 0 && (
                <>
                  <div style={sectionHead}>예정 {openPlans.length}</div>
                  {openPlans.map(p => {
                    const late = planIsLate(p, today)
                    return (
                      <div key={p.task_id} data-plan style={evRow}>
                        <input type="checkbox" checked={false} disabled={!canEdit}
                          onChange={() => void onCheckPlan(p)}
                          title="끝났으면 체크하세요 — 같은 내용으로 오늘 활동이 남습니다"
                          style={{ width: 14, height: 14, marginTop: 2, justifySelf: 'center', accentColor: TIMELINE_DOT.task }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 12, minWidth: 0 }}>
                            {p.activity_type && <span style={{ color: TIMELINE_DOT.task, fontWeight: LABEL_WEIGHT, flexShrink: 0 }}>{p.activity_type}</span>}
                            <b style={{ color: TEXT, fontWeight: LABEL_WEIGHT, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</b>
                            <span style={{ marginLeft: 'auto', fontSize: 11, whiteSpace: 'nowrap', color: late ? DANGER : MUTED, fontWeight: late ? LABEL_WEIGHT : 400 }}>
                              {dashDay(p.due_date ?? '')}{late ? ' · 지남' : ''}
                            </span>
                          </div>
                          {nameOf(p.created_by ?? p.engineer_id) && (
                            <div style={{ fontSize: 12, color: TEXT_NOTE, marginTop: 2 }}>{nameOf(p.created_by ?? p.engineer_id)}</div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </>
              )}

              <div style={{ ...sectionHead, marginTop: openPlans.length > 0 ? 6 : 0 }}>기록</div>
              {rows.length === 0
                ? <div style={{ fontSize: 12, color: FAINT, padding: '16px 2px' }}>아직 적힌 것이 없습니다</div>
                : rows.map(r => (
                  <div key={r.key} data-tl={r.kind} style={evRow}>
                    <span aria-hidden style={{ width: 10, height: 10, borderRadius: '50%', background: TIMELINE_DOT[r.kind], marginTop: 4, justifySelf: 'center' }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 12, minWidth: 0 }}>
                        {/* 2026-12-02 — 「생성」의 **글자는 본문색**이고 초록은 **점에만** 남는다.
                            11-30 에는 글자도 초록이었는데, 종류 칸에 색이 둘(파랑·초록)이 되어
                            「생성」이 다른 줄과 다른 종류의 것처럼 읽혔다. 흐름의 시작은 점이 말한다. */}
                        <span style={{ color: r.kind === 'life' ? TEXT : BLUE, fontWeight: LABEL_WEIGHT, flexShrink: 0 }}>{r.label}</span>
                        <b style={{ color: TEXT, fontWeight: LABEL_WEIGHT, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</b>
                        <span style={{ marginLeft: 'auto', color: MUTED, fontSize: 11, whiteSpace: 'nowrap' }}>{dashDay(r.date)}</span>
                      </div>
                      {/* 둘째 줄 — 내용은 왼쪽, **작성자는 오른쪽 날짜 아래**다
                          (2026-12-02). 활동 이력의 오른쪽 칸과 같은 자리·같은 글자다.
                          전에는 내용과 가운뎃점으로 이어 붙여 어느 쪽이 사람인지 읽히지
                          않았다. 작성자 칸은 lib/timelineAuthor.ts 의 표가 정한다. */}
                      {(r.body || r.who) && (
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 12, color: TEXT_NOTE, marginTop: 2, minWidth: 0 }}>
                          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.body}</span>
                          {r.who && <span style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}>{r.who}</span>}
                        </div>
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
