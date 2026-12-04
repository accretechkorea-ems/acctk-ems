'use client'

/**
 * 포캐스트 **등록 창 V2** — 1100px 두 칸 (2026-11-30).
 *
 * 시안: docs/design/opp-create.html · opp-create.png
 *   그 쪽의 **크기·간격·글자 크기**를 그대로 가져왔다(칸 높이 34 · 묶음 사이 8 ·
 *   라벨과 칸 사이 4 · 두 칸 사이 24 · 섹션 머리에 가는 선). **색은 가져오지 않는다** —
 *   시안의 hex 는 모양 확인용이고, 코드는 components/common/ui.ts 의 토큰과
 *   lib/textTokens.ts 의 글자 토큰만 쓴다(.claude/rules/design-system.md).
 *
 * ── 왜 다시 짰나 ──────────────────────────────────────────────────────────
 *   옛 창(components/customer/modals/OpportunityModal.tsx)은 520px 한 칸이었다. 거기서
 *   할 수 있는 일은 **이미 있는 사업장 하나를 골라 제목을 적는 것**뿐이었다. 그런데
 *   실제로 포캐스트가 열리는 순간은 대개 그렇지 않다:
 *
 *     · 회사가 아직 저장소에 없다 — 먼저 고객사 화면에 가서 회사를 만들고 돌아와야 했다.
 *     · 대리점을 거친 건인지 직판인지가 **어디에도 남지 않았다**(리드에만 글자로 있었다).
 *     · 고객이 무엇을 달라고 했는지(요청 내용)를 적을 칸이 없어 메모에 섞여 들어갔다.
 *     · 고객 담당자가 둘 이상인 건이 흔한데 칸이 없었다.
 *
 *   이 창은 그 넷을 **한 자리**에서 받는다. 왼쪽은 「누구의 건인가」(업체·사업장·출처·
 *   담당자), 오른쪽은 「무슨 건인가」(제목·단계·금액·마감·종류·요청 내용·메모)다.
 *
 * ── 저장은 한 번 ─────────────────────────────────────────────────────────
 *   새 회사까지 함께 만들면 쓰기가 셋이다. 셋을 화면에서 차례로 쏘면 둘째가 실패할 때
 *   **빈 회사만 남는다**. 그래서 저장은 lib/opportunityCreate.ts 한 자리를 지난다 —
 *   RPC 가 있으면 한 트랜잭션, 없으면 차례로 쓰고 실패 시 앞서 만든 것을 지운다.
 *
 * ── 고치는 일은 이 창이 하지 않는다 ───────────────────────────────────────
 *   만든 뒤의 수정·단계 이동·실주·삭제는 전부 **상세 모달**이다
 *   (components/forecast/DealDetailModal.tsx). 이 창은 **만들기만** 한다.
 */

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { BUSINESSES } from '@/lib/timelineBusiness'
import { guessBusiness } from '@/lib/forecastBusiness'
import { EMPTY_MASTER, loadEquipmentMaster, type EquipmentMaster } from '@/lib/equipmentMaster'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import SearchSelect, { CompanyOption } from '@/components/common/SearchSelect'
import AddressField from '@/components/customer/modals/AddressField'
import { useToast } from '@/components/common/Toast'
import { createClient } from '@/lib/supabase/client'
// 담당자 담기는 라우트가 한다 — 칸 한 벌(contactPatch)도 lib 한 곳이다(2절 ③).
import { customerChange } from '@/lib/customerChange'
import { contactPatch } from '@/lib/contactForm'
import { useParents } from '@/components/home/list/useParents'
import { useAgencies } from '@/lib/customerAgency'
import { matchesCompanyPick } from '@/lib/companySearch'
import { sameCompanyName } from '@/lib/companyNameKey'
import { logCustomerEvent } from '@/lib/customerEventLog'
import { recordStageChange } from '@/lib/opportunityStageHistory'
import { krwShort } from '@/lib/forecastBoard'
import { STAGES, monthToDate } from '@/components/customer/opportunity'
import { formatMoneyShort } from '@/lib/formatMoneyShort'
import { numKR } from '@/components/customer/constants'
import { isCurrentlyEmployed } from '@/lib/engineers'
import { todayKST } from '@/lib/date'
import { R } from '@/lib/radius'
import { BLUE, BLUE_BORDER, BLUE_TINT, BAND_BG, BORDER, CARD_BG, DANGER, MUTED, NEUTRAL_BG, SUB, TEXT } from '@/components/common/ui'
import { LABEL_WEIGHT, TEXT_LABEL } from '@/lib/textTokens'
import {
  BUSINESS_HINT, blockedReason, createOpportunity,
  type NewCompanyInput, type NewContactInput, type OpportunityCreateInput, type SourceKind,
} from '@/lib/opportunityCreate'
import type { Customer, Engineer } from '@/components/customer/types'

/**
 * 경고 띠의 색 — **토큰을 부른다**(app/globals.css 의 `--color-warning-*`). 새 값을
 * 만들지 않았다. 그 값을 손으로 적으면 직접 표기를 세는 하네스가 막는다
 * (scripts/color-token-check.js) — 토큰이 이미 있는 자리는 토큰으로 부른다.
 */
const WARN_BG = 'var(--color-warning-tint)'
const WARN_BORDER = 'var(--color-warning-border)'
const WARN_TEXT = 'var(--color-warning)'

// ── 시안에서 가져온 값 (docs/design/opp-create.html) ────────────────────────
/** 창 폭 (시안 .modal). */
const MODAL_W = 1100
/** 왼쪽 칸 (시안 .body 의 grid-template-columns: 440px 1fr). */
const LEFT_W = 440
/** 두 칸 사이 (시안 .body 의 gap: 0 24px — 가로만 벌린다). */
const COL_GAP = 24
/** 칸 높이 (시안 .in). 새 회사 패널 안은 한 단 낮다(.in.sm). */
const FIELD_H = 34
const FIELD_SM_H = 30
/** 묶음 사이 (시안 .colL/.colR 의 gap). */
const BLOCK_GAP = 8

const labelStyle: CSSProperties = {
  fontSize: 12, fontWeight: LABEL_WEIGHT, color: TEXT_LABEL, display: 'block', marginBottom: 4,
}
/** 꼭 적어야 하는 칸의 별표 (시안 .f label i). */
const reqStyle: CSSProperties = { color: DANGER, fontStyle: 'normal', marginLeft: 2 }
const fieldStyle: CSSProperties = {
  width: '100%', height: FIELD_H, padding: '0 10px', border: `1px solid ${BORDER}`,
  borderRadius: R.control, boxSizing: 'border-box', color: TEXT, background: CARD_BG,
  outline: 'none', fontSize: 13, fontFamily: 'inherit', colorScheme: 'light',
}
const smallField: CSSProperties = { ...fieldStyle, height: FIELD_SM_H, fontSize: 12 }
/** 여러 줄 (시안 .in.ta — 높이 64). */
const areaStyle: CSSProperties = {
  ...fieldStyle, height: 64, padding: '7px 10px', resize: 'vertical', lineHeight: 1.6,
}
const lockedStyle: CSSProperties = { ...fieldStyle, background: NEUTRAL_BG, color: SUB, display: 'flex', alignItems: 'center' }
/** 두 칸 나란히 (시안 .g2 — 세로 10 · 가로 14). */
const g2: CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 14px' }
const hintStyle: CSSProperties = { marginTop: 4, fontSize: 11, color: MUTED, lineHeight: 1.6, display: 'block' }
const linkStyle: CSSProperties = {
  color: BLUE, fontWeight: LABEL_WEIGHT, fontSize: 12, background: 'none', border: 'none',
  padding: 0, cursor: 'pointer', fontFamily: 'inherit',
}
const footBtn = (primary: boolean): CSSProperties => ({
  height: FIELD_H, padding: '0 14px', borderRadius: R.control, fontSize: 13, fontWeight: LABEL_WEIGHT,
  fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap',
  border: `1px solid ${primary ? BLUE : BORDER}`, background: primary ? BLUE : CARD_BG,
  color: primary ? CARD_BG : TEXT,
})

/** 그 자리에서 적는 담당자 한 줄의 빈 값. */
const EMPTY_CONTACT: NewContactInput = { name: '', position: '', department: '', mobile: '' }
const EMPTY_COMPANY: NewCompanyInput = {
  companyName: '', nameEn: '', isAgency: false, phone: '',
  siteName: '', sitePhone: '', siteAddress: '',
}

/** 사업장 담당자 · 대리점 담당자 한 줄. */
type ContactRow = {
  contact_id: number
  name: string | null
  position: string | null
  department: string | null
  mobile: string | null
}

/** 칸 이름. 꼭 적어야 하면 빨간 별표가 붙는다(시안 .f label i). */
function Lb({ req, children }: { req?: boolean; children: ReactNode }) {
  return <label style={labelStyle}>{children}{req && <i style={reqStyle}>*</i>}</label>
}

/** 구역 머리 — 글자 뒤로 가는 선이 끝까지 간다(시안 .sec). */
function Sec({ children }: { children: ReactNode }) {
  return (
    <div style={{ fontSize: 12, fontWeight: 700, color: MUTED, display: 'flex', alignItems: 'center', gap: 10, marginTop: 2 }}>
      {children}
      <span aria-hidden style={{ flex: 1, height: 1, background: BORDER }} />
    </div>
  )
}

/** 둘 중 하나 고르기 (시안 .seg) — 직판/대리점 · 회사/대리점. */
function Seg({ value, options, onChange, small, disabled }: {
  value: string
  options: readonly { key: string; label: string }[]
  onChange: (key: string) => void
  small?: boolean
  disabled?: boolean
}) {
  return (
    <div style={{
      display: 'inline-flex', border: `1px solid ${BORDER}`, borderRadius: R.control,
      overflow: 'hidden', height: small ? FIELD_SM_H : FIELD_H,
    }}>
      {options.map(o => {
        const on = o.key === value
        return (
          <button key={o.key} type="button" disabled={disabled} onClick={() => onChange(o.key)}
            style={{
              padding: '0 14px', border: 'none', fontSize: 12, fontFamily: 'inherit',
              fontWeight: on ? LABEL_WEIGHT : 400, background: on ? BLUE : CARD_BG,
              color: on ? CARD_BG : SUB, cursor: disabled ? 'default' : 'pointer',
            }}>
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** 고른 것 한 줄 — 오른쪽 ✕ 로 지운다(시안 .in .ar). */
function PickedField({ children, onClear }: { children: ReactNode; onClear?: () => void }) {
  return (
    <div style={{ ...fieldStyle, display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{children}</span>
      {onClear && (
        <button type="button" onClick={onClear} aria-label="지우기" title="지우기"
          style={{ marginLeft: 'auto', border: 'none', background: 'none', cursor: 'pointer', color: MUTED, fontSize: 11, padding: 0, fontFamily: 'inherit' }}>
          ✕
        </button>
      )}
    </div>
  )
}

/**
 * 리드에서 넘어온 건 — 적혀 있으면 그 칸들을 **채우고 잠근다**.
 *
 * 리드는 이미 「어느 대리점이 무엇을 물어 왔는가」를 들고 있다. 그 글자를 사람이 다시
 * 옮겨 적게 하면 틀린다(대리점 이름이 갈리고, 요청 내용이 줄어든다). 그래서 넘어온
 * 값은 읽기만 하는 칸으로 둔다 — 고칠 일이 있으면 리드 쪽을 고친다.
 */
export type LeadPrefill = {
  leadNo: string | null
  /** 리드가 이미 사업장까지 짚고 있으면 그 id(그러면 업체·사업장 칸이 잠긴다). */
  siteId: number | null
  siteLabel: string | null
  partnerId: number | null
  partnerLabel: string | null
  requestNote: string
  title: string
}

type Props = {
  isOpen: boolean
  /** 사업장 줄 — 파이프라인이 이미 읽어 둔 목록을 그대로 쓴다(조회가 늘지 않는다). */
  sites: Customer[]
  engineers: Engineer[]
  currentUserEngineerId: number | null
  /** superadmin 이면 담당 영업을 고를 수 있다. */
  canPickEngineer: boolean
  /** 종류 칸의 제안 — 이미 쓰인 값만 보여 준다(값 목록을 못 박지 않는다). */
  kindSuggestions?: string[]
  fromLead?: LeadPrefill | null
  onClose: () => void
  /** 만들어졌다. 부르는 쪽이 목록을 다시 읽고 창을 닫는다. */
  onSaved: (opportunityId: number) => void
}

export default function OpportunityCreateModal({
  isOpen, sites, engineers, currentUserEngineerId, canPickEngineer, kindSuggestions,
  fromLead, onClose, onSaved,
}: Props) {
  const supabase = useMemo(() => createClient(), [])
  const toast = useToast()
  const parents = useParents(isOpen)
  const agencies = useAgencies()

  // ── 왼쪽 ────────────────────────────────────────────────────────────────
  const [companyId, setCompanyId] = useState<number | null>(null)
  const [companyQuery, setCompanyQuery] = useState('')
  /** 새 회사를 **같은 창에서** 펼쳤을 때의 값. null 이면 펼치지 않았다. */
  const [newCo, setNewCo] = useState<NewCompanyInput | null>(null)
  const [siteId, setSiteId] = useState<number | null>(null)
  const [siteQuery, setSiteQuery] = useState('')
  /** 이미 있는 회사에 **사업장만** 더할 때. */
  const [newSite, setNewSite] = useState<{ name: string; phone: string; address: string } | null>(null)
  const [sourceKind, setSourceKind] = useState<SourceKind>('direct')
  const [partnerId, setPartnerId] = useState<number | null>(null)
  const [partnerQuery, setPartnerQuery] = useState('')
  const [partnerContactId, setPartnerContactId] = useState<number | null>(null)
  const [partnerContactQuery, setPartnerContactQuery] = useState('')
  const [partnerContacts, setPartnerContacts] = useState<ContactRow[]>([])
  const [partnerDraft, setPartnerDraft] = useState<NewContactInput | null>(null)
  const [siteContacts, setSiteContacts] = useState<ContactRow[]>([])
  const [contactIds, setContactIds] = useState<number[]>([])
  const [contactQuery, setContactQuery] = useState('')
  /** 그 자리에서 적은 담당자 — 저장이 끝난 뒤 사업장에 붙는다. */
  const [newContacts, setNewContacts] = useState<NewContactInput[]>([])
  const [contactDraft, setContactDraft] = useState<NewContactInput | null>(null)

  // ── 오른쪽 ──────────────────────────────────────────────────────────────
  const [title, setTitle] = useState('')
  const [stage, setStage] = useState('상담')
  const [engineerId, setEngineerId] = useState<number | null>(null)
  const [amount, setAmount] = useState('')
  const [closeMonth, setCloseMonth] = useState('')
  const [kind, setKind] = useState('')
  const [requestNote, setRequestNote] = useState('')

  /**
   * 사업 — 사람이 고르지 않았으면 **품목 이름으로 짐작해** 채운다(2026-12-02).
   * 한 번 손대면(businessTouched) 더 짐작하지 않는다 — 고른 것을 되돌리지 않는다.
   */
  const [business, setBusiness] = useState('')
  const [businessTouched, setBusinessTouched] = useState(false)
  const [bizMaster, setBizMaster] = useState<EquipmentMaster>(EMPTY_MASTER)
  useEffect(() => { void loadEquipmentMaster().then(setBizMaster) }, [])
  useEffect(() => {
    if (businessTouched) return
    // 품목·제목·요청 내용 — 센 것부터. 걸리는 것이 없으면 비운 채로 둔다.
    const guess = guessBusiness({ names: [kind, title, requestNote] }, bizMaster)
    setBusiness(guess ?? '')
  }, [kind, title, requestNote, bizMaster, businessTouched])
  const [memo, setMemo] = useState('')

  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // 열 때마다 **처음 값으로** 되돌린다 — 리드에서 왔으면 그 값으로.
  useEffect(() => {
    if (!isOpen) return
    setCompanyId(null); setCompanyQuery(''); setNewCo(null)
    setSiteId(fromLead?.siteId ?? null); setSiteQuery(''); setNewSite(null)
    setSourceKind(fromLead?.partnerId != null ? 'partner' : 'direct')
    setPartnerId(fromLead?.partnerId ?? null); setPartnerQuery('')
    setPartnerContactId(null); setPartnerContactQuery(''); setPartnerContacts([]); setPartnerDraft(null)
    setSiteContacts([]); setContactIds([]); setContactQuery(''); setNewContacts([]); setContactDraft(null)
    setTitle(fromLead?.title ?? ''); setStage('상담')
    setEngineerId(currentUserEngineerId)
    setAmount(''); setCloseMonth(''); setKind('')
    setRequestNote(fromLead?.requestNote ?? ''); setMemo('')
    setBusy(false); setErr(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, fromLead])

  // 사업장이 정해지면 그 사업장의 담당자를 읽는다(고를 후보다).
  useEffect(() => {
    if (!isOpen || siteId == null) { setSiteContacts([]); return }
    let cancelled = false
    void (async () => {
      const { data } = await supabase.from('contacts')
        .select('contact_id, name, position, department, mobile')
        .eq('customer_id', siteId).is('deleted_at', null).order('contact_id')
      if (!cancelled) setSiteContacts((data ?? []) as ContactRow[])
    })()
    return () => { cancelled = true }
  }, [isOpen, siteId, supabase])

  // 대리점이 정해지면 그 대리점의 담당자를 읽는다.
  useEffect(() => {
    if (!isOpen || partnerId == null) { setPartnerContacts([]); return }
    let cancelled = false
    void (async () => {
      const { data } = await supabase.from('contacts')
        .select('contact_id, name, position, department, mobile')
        .eq('customer_id', partnerId).is('deleted_at', null).order('contact_id')
      if (!cancelled) setPartnerContacts((data ?? []) as ContactRow[])
    })()
    return () => { cancelled = true }
  }, [isOpen, partnerId, supabase])

  if (!isOpen) return null

  const leadLocked = !!fromLead
  const siteLocked = leadLocked && fromLead?.siteId != null

  const company = parents.find(p => p.customer_id === companyId) ?? null
  const companyMatches = companyQuery.trim()
    ? parents.filter(p => matchesCompanyPick(p, companyQuery)).slice(0, 8)
    : []
  /** 그 회사의 사업장만. 회사를 고르기 전에는 비어 있다. */
  const companySites = companyId != null ? sites.filter(s => s.parent_customer_id === companyId) : []
  const siteMatches = siteQuery.trim()
    ? companySites.filter(s => matchesCompanyPick(s, siteQuery)).slice(0, 8)
    : companySites.slice(0, 8)
  const site = sites.find(s => s.customer_id === siteId) ?? null
  const partner = agencies.find(a => a.customer_id === partnerId) ?? null
  const partnerMatches = partnerQuery.trim()
    ? agencies.filter(a => matchesCompanyPick(a, partnerQuery)).slice(0, 8)
    : agencies.slice(0, 8)
  const partnerContact = partnerContacts.find(c => c.contact_id === partnerContactId) ?? null
  const contactMatches = siteContacts
    .filter(c => !contactIds.includes(c.contact_id))
    .filter(c => !contactQuery.trim() || (c.name ?? '').includes(contactQuery.trim()))
    .slice(0, 8)

  /**
   * **같은 이름이 이미 있나** — 새 회사를 적을 때만 본다.
   *
   * 글자 그대로 견주지 않는다(「(주)하나무역」 ↔ 「하나무역」). lib/companyNameKey.ts 의
   * 묶는 열쇠로 본다. 같은 이름이 있으면 **저장을 막고** 그 회사를 고를 길을 낸다 —
   * 같은 회사가 두 줄로 갈리는 일(하나무역)이 여기서 시작되기 때문이다.
   */
  const dupCompany = newCo && newCo.companyName.trim()
    ? parents.find(p => sameCompanyName(p.company_name, newCo.companyName)) ?? null
    : null
  const dupAgency = newCo && newCo.companyName.trim()
    ? agencies.find(a => sameCompanyName(a.company_name, newCo.companyName)) ?? null
    : null
  const dup = dupCompany ?? dupAgency

  const amountNum = Number(amount.replace(/[^\d]/g, ''))
  const todayStr = todayKST()
  const pickableEngineers = engineers.filter(e => isCurrentlyEmployed(e.resigned_date, todayStr))

  const input = (): OpportunityCreateInput => ({
    companyId: newCo ? null : companyId,
    siteId: newCo || newSite ? null : siteId,
    newCompany: newCo,
    newSiteName: newSite?.name ?? '',
    newSitePhone: newSite?.phone ?? '',
    newSiteAddress: newSite?.address ?? '',
    title, stage, engineerId: engineerId ?? currentUserEngineerId,
    expectedAmount: amountNum > 0 ? amountNum : null,
    expectedClose: monthToDate(closeMonth),
    kind,
    business: business === '20' || business === '80' ? business : null,
    requestNote, memo,
    sourceKind, partnerId, partnerContactId,
    contactIds, newContacts,
    createdBy: currentUserEngineerId,
  })

  /** 이미 있는 회사에 사업장만 더하는 길에서는 그 회사 id 가 함께 가야 한다. */
  const buildInput = (): OpportunityCreateInput => {
    const base = input()
    if (!newCo && newSite) return { ...base, companyId }
    return base
  }

  const blocked = blockedReason(buildInput(), !!dup)
  /**
   * ── **사업을 안 고르면 한 줄 알린다 — 막지는 않는다** (2026-12-03) ───────
   *
   *   `sales_opportunities.business` 가 **38건 전부 null** 이었다
   *   (docs/analytics-data-20261203.md). 그 칸은 사업(20/80)별 분석의 밑값이다.
   *
   *   ⚠ **막지 않는다.** 품목 이름으로 짐작해 채우는 자리라(guessBusiness) 짐작이
   *     안 된 건까지 저장을 막으면, 사람이 아무거나 골라 통계를 더 망친다.
   *     사유 강제(lib/lostReasonPolicy.ts)와 다른 판단인 까닭 — 사업은 **나중에
   *     고칠 수 있고**(상세 모달의 EditCell), 실주 사유는 그때가 지나면 기억이 없다.
   */
  const bizWarning = business.trim() === '' ? BUSINESS_HINT : null

  /** 대리점 담당자는 **대리점 줄에 바로** 만든다 — 그 줄은 이미 있다. */
  const addPartnerContact = async () => {
    if (!partnerDraft || !partnerDraft.name.trim() || partnerId == null) return
    // 담기는 **라우트 한 곳**이다(/api/customer-change 의 contact-add, 2026-12-04 2절 ③).
    // 라우트는 만든 번호만 돌려준다 — 화면에 세울 줄은 적은 값으로 그 자리에서 만든다.
    const patch = contactPatch({
      name: partnerDraft.name, position: partnerDraft.position,
      department: partnerDraft.department, mobile: partnerDraft.mobile,
    })
    const r = await customerChange({ action: 'contact-add', customerId: partnerId, patch })
    if (!r.ok) { toast.error(r.error || '담당자를 만들지 못했습니다'); return }
    const madeId = Number((r.data as { contact_id?: number }).contact_id)
    if (!Number.isInteger(madeId)) { toast.error('담당자를 만들지 못했습니다'); return }
    const row: ContactRow = {
      contact_id: madeId,
      name: String(patch.name ?? ''),
      position: patch.position,
      department: patch.department,
      mobile: patch.mobile,
    }
    setPartnerContacts(prev => [...prev, row])
    setPartnerContactId(row.contact_id)
    setPartnerDraft(null)
  }

  const save = async () => {
    if (blocked) { setErr(blocked); return }
    setBusy(true)
    const res = await createOpportunity(supabase, buildInput())
    setBusy(false)
    if (!res.ok) { setErr(res.error); toast.error(res.error); return }
    // 사건 한 줄 — **요청 내용까지** 담는다(2026-11-30). 활동 이력에서 「무엇을 달라고
    // 한 건인가」가 그 줄만 보고도 읽혀야 한다.
    if (res.customerId != null) {
      void logCustomerEvent({
        customerId: res.customerId,
        type: 'forecast_created',
        payload: {
          title: title.trim(),
          amount_text: amountNum > 0 ? krwShort(amountNum) : null,
          stage,
          request_note: requestNote.trim() || null,
          source_kind: sourceKind,
        },
      })
      // 첫 단계 이력 — 옮긴 때와 같은 자리에 남는다(사건은 주지 않는다. 위 한 줄과 겹친다).
      void recordStageChange(supabase, {
        opportunityId: res.opportunityId, fromStage: null, toStage: stage,
        changedBy: currentUserEngineerId, customerId: res.customerId,
      })
    }
    toast.success('포캐스트가 등록되었습니다')
    onSaved(res.opportunityId)
  }

  const dirty = !!(companyId || newCo || title.trim() || requestNote.trim() || memo.trim())

  return (
    <ModalOverlay onClose={onClose} confirmClose dirty={dirty}>
      <ModalCard
        width={MODAL_W}
        title="포캐스트 등록"
        subtitle={fromLead?.leadNo ? `리드 ${fromLead.leadNo} 에서 넘어온 건입니다 — 대리점·요청 내용은 리드의 값입니다` : undefined}
        headStyle={{ padding: '14px 20px 10px', alignItems: 'center' }}
        bodyStyle={{ padding: 0, overflow: 'hidden' }}
        footStyle={{ padding: '12px 20px', borderTop: `1px solid ${BORDER}` }}
        footer={{
          left: err
            ? <span style={{ fontSize: 12, color: DANGER }}>{err}</span>
            : bizWarning
              ? <span style={{ fontSize: 12, color: MUTED }}>{bizWarning}</span>
              : <span />,
          right: (
            <>
              <button type="button" onClick={onClose} style={footBtn(false)}>취소</button>
              <button type="button" onClick={() => void save()} disabled={busy} style={{ ...footBtn(true), opacity: busy ? 0.6 : 1 }}>
                {busy ? '저장 중…' : '저장'}
              </button>
            </>
          ),
        }}
      >
        {/* 두 칸 — 왼쪽은 「누구의 건인가」, 오른쪽은 「무슨 건인가」. 가는 선 하나로 가른다. */}
        <div style={{
          display: 'grid', gridTemplateColumns: `${LEFT_W}px 1fr`, gap: `0 ${COL_GAP}px`,
          padding: '4px 20px 12px', height: '100%', minHeight: 0, boxSizing: 'border-box',
        }}>

          {/* ── 왼쪽 ──────────────────────────────────────────────────── */}
          <div style={{
            borderRight: `1px solid ${BORDER}`, paddingRight: COL_GAP, minWidth: 0,
            display: 'flex', flexDirection: 'column', gap: BLOCK_GAP,
            // 새 회사·대리점을 함께 펼치면 왼쪽만 길어진다 — 그때만 이 칸 안에서 구른다.
            overflowY: 'auto',
          }}>
            {/* 업체 */}
            <div>
              <Lb req>업체</Lb>
              {siteLocked ? (
                <div style={lockedStyle}>{fromLead?.siteLabel ?? '-'}</div>
              ) : newCo ? (
                <PickedField onClear={() => { setNewCo(null); setCompanyQuery('') }}>
                  {newCo.companyName || '새 회사'}
                  <span style={{
                    marginLeft: 6, fontSize: 11, fontWeight: LABEL_WEIGHT, color: BLUE,
                    background: BLUE_TINT, borderRadius: R.pill, padding: '1px 8px',
                  }}>새 회사</span>
                </PickedField>
              ) : company ? (
                <PickedField onClear={() => { setCompanyId(null); setSiteId(null); setNewSite(null); setCompanyQuery('') }}>
                  {company.company_name}
                  {company.name_en && <span style={{ marginLeft: 6, fontSize: 12, color: MUTED }}>{company.name_en}</span>}
                </PickedField>
              ) : (
                <SearchSelect
                  items={companyMatches}
                  itemKey={p => p.customer_id}
                  renderItem={p => <CompanyOption name={p.company_name} nameEn={p.name_en} sub={p.industry ?? ''} />}
                  onSelect={p => { setCompanyId(p.customer_id); setSiteId(null); setErr(null) }}
                  query={companyQuery}
                  onQueryChange={q => { setCompanyQuery(q); setErr(null) }}
                  placeholder="회사명 · 영문명으로 찾기"
                  inputStyle={fieldStyle}
                  emptyText="일치하는 회사 없음"
                  extras={companyQuery.trim() ? [{
                    key: 'new',
                    where: 'bottom',
                    node: <span style={{ fontSize: 13, color: BLUE, fontWeight: LABEL_WEIGHT }}>{`+ "${companyQuery.trim()}" 회사로 추가`}</span>,
                    onSelect: () => setNewCo({ ...EMPTY_COMPANY, companyName: companyQuery.trim() }),
                  }] : undefined}
                />
              )}
            </div>

            {/* 새 회사 — 같은 창 안에서 회사 + 사업장(필수)을 받는다. */}
            {newCo && (
              <NewCompanyPanel co={newCo} onChange={setNewCo} onCancel={() => setNewCo(null)}
                /* 곁에 적는 한 마디는 **그 줄이 들고 있는 것**이다 — 회사 줄에는 주소가
                   없어(사업장 줄에 있다) 업종을 적고, 대리점 줄은 주소를 적는다. */
                dup={dup ? {
                  id: dup.customer_id,
                  name: dup.company_name,
                  where: dupCompany ? '회사' : '대리점',
                  sub: (dupCompany ? dupCompany.industry : dupAgency?.address) ?? '',
                } : null}
                onPickDup={id => { setNewCo(null); setCompanyId(id); setSiteId(null) }} />
            )}

            {/* 사업장 — 그 회사의 것만 고른다. 새 회사를 펼쳤으면 그 안에서 받는다. */}
            {!newCo && !siteLocked && (
              <div>
                <Lb req>사업장</Lb>
                {companyId == null ? (
                  <div style={{ ...lockedStyle, color: MUTED }}>회사를 먼저 고르세요</div>
                ) : newSite ? (
                  <div style={{ display: 'grid', gap: BLOCK_GAP }}>
                    <input value={newSite.name} placeholder="사업장명 (예: 아산 2공장)" style={fieldStyle}
                      onChange={e => setNewSite({ ...newSite, name: e.target.value })} />
                    <input value={newSite.phone} placeholder="대표 전화" style={fieldStyle}
                      onChange={e => setNewSite({ ...newSite, phone: e.target.value })} />
                    <AddressField value={newSite.address} onChange={v => setNewSite({ ...newSite, address: v })}
                      inputStyle={fieldStyle} errorBorder={`1px solid ${DANGER}`} />
                    <button type="button" onClick={() => setNewSite(null)} style={{ ...linkStyle, justifySelf: 'start' }}>
                      이미 있는 사업장 고르기
                    </button>
                  </div>
                ) : site ? (
                  <PickedField onClear={() => { setSiteId(null); setSiteQuery('') }}>
                    {site.site_name || site.company_name}
                  </PickedField>
                ) : (
                  <>
                    <SearchSelect
                      items={siteMatches}
                      itemKey={s => s.customer_id}
                      renderItem={s => <CompanyOption name={s.site_name || s.company_name || '-'} nameEn={null} sub={s.address ?? '주소 없음'} />}
                      onSelect={s => { setSiteId(s.customer_id); setErr(null) }}
                      query={siteQuery}
                      onQueryChange={setSiteQuery}
                      placeholder="사업장 찾기"
                      inputStyle={fieldStyle}
                      openWhenEmpty
                      emptyText="등록된 사업장이 없습니다"
                      extras={[{
                        key: 'new-site',
                        where: 'bottom',
                        node: <span style={{ fontSize: 13, color: BLUE, fontWeight: LABEL_WEIGHT }}>+ 사업장 추가</span>,
                        onSelect: () => setNewSite({ name: siteQuery.trim(), phone: '', address: '' }),
                      }]}
                    />
                    <span style={hintStyle}>없으면 목록 맨 아래 「+ 사업장 추가」</span>
                  </>
                )}
              </div>
            )}

            {/* ── 출처 ── */}
            <Sec>출처</Sec>
            <div>
              <Lb>경로</Lb>
              <Seg value={sourceKind} disabled={leadLocked}
                options={[{ key: 'direct', label: '직판' }, { key: 'partner', label: '대리점' }]}
                onChange={k => {
                  setSourceKind(k as SourceKind)
                  if (k === 'direct') { setPartnerId(null); setPartnerContactId(null) }
                }} />
            </div>
            {sourceKind === 'partner' && (
              <div style={g2}>
                <div>
                  <Lb req>대리점</Lb>
                  {leadLocked ? (
                    <div style={lockedStyle}>{fromLead?.partnerLabel ?? partner?.company_name ?? '-'}</div>
                  ) : partner ? (
                    <PickedField onClear={() => { setPartnerId(null); setPartnerContactId(null); setPartnerQuery('') }}>
                      {partner.company_name}
                    </PickedField>
                  ) : (
                    <SearchSelect
                      items={partnerMatches}
                      itemKey={a => a.customer_id}
                      renderItem={a => <CompanyOption name={a.company_name} nameEn={a.name_en} sub={a.address ?? ''} />}
                      onSelect={a => { setPartnerId(a.customer_id); setPartnerContactId(null); setErr(null) }}
                      query={partnerQuery}
                      onQueryChange={setPartnerQuery}
                      placeholder="대리점 찾기"
                      inputStyle={fieldStyle}
                      openWhenEmpty
                      emptyText="맞는 대리점이 없습니다"
                    />
                  )}
                </div>
                <div>
                  <Lb>대리점 담당자</Lb>
                  {partnerId == null ? (
                    <div style={{ ...lockedStyle, color: MUTED }}>대리점을 먼저 고르세요</div>
                  ) : partnerContact ? (
                    <PickedField onClear={() => setPartnerContactId(null)}>
                      {`${partnerContact.name ?? ''} ${partnerContact.position ?? ''}`.trim()}
                    </PickedField>
                  ) : (
                    <SearchSelect
                      items={partnerContacts.filter(c => !partnerContactQuery.trim() || (c.name ?? '').includes(partnerContactQuery.trim())).slice(0, 8)}
                      itemKey={c => c.contact_id}
                      renderItem={c => <CompanyOption name={`${c.name ?? ''} ${c.position ?? ''}`.trim()} nameEn={null} sub={c.mobile ?? c.department ?? ''} />}
                      onSelect={c => setPartnerContactId(c.contact_id)}
                      query={partnerContactQuery}
                      onQueryChange={setPartnerContactQuery}
                      placeholder="이름 검색…"
                      inputStyle={fieldStyle}
                      openWhenEmpty
                      emptyText="등록된 담당자가 없습니다"
                      extras={[{
                        key: 'new-pc',
                        where: 'bottom',
                        node: <span style={{ fontSize: 13, color: BLUE, fontWeight: LABEL_WEIGHT }}>+ 담당자 추가</span>,
                        onSelect: () => setPartnerDraft({ ...EMPTY_CONTACT, name: partnerContactQuery.trim() }),
                      }]}
                    />
                  )}
                </div>
              </div>
            )}
            {sourceKind === 'partner' && partnerDraft && (
              <div style={{ display: 'grid', gap: 6 }}>
                <ContactDraftRow draft={partnerDraft} onChange={setPartnerDraft} />
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => void addPartnerContact()}
                    style={{ ...footBtn(true), height: FIELD_SM_H, fontSize: 12 }}>담기</button>
                  <button type="button" onClick={() => setPartnerDraft(null)}
                    style={{ ...footBtn(false), height: FIELD_SM_H, fontSize: 12 }}>취소</button>
                </div>
              </div>
            )}

            {/* ── 고객 ── */}
            <Sec>고객</Sec>
            <div>
              <Lb>고객 담당자</Lb>
              {/* 칩과 검색칸이 **한 상자 안**에 있다(시안) — 고른 사람과 더 고르는 자리가 한 덩이다. */}
              <div style={{
                ...fieldStyle, height: 'auto', minHeight: FIELD_H, padding: '4px 10px',
                display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6,
              }}>
                {contactIds.map(id => {
                  const c = siteContacts.find(x => x.contact_id === id)
                  return (
                    <span key={id} style={chipStyle}>
                      {`${c?.name ?? id} ${c?.position ?? ''}`.trim()}
                      <button type="button" onClick={() => setContactIds(prev => prev.filter(x => x !== id))}
                        aria-label="빼기" style={chipXStyle}>✕</button>
                    </span>
                  )
                })}
                {newContacts.map((c, i) => (
                  <span key={`new-${i}`} style={chipStyle}>
                    {`${c.name} ${c.position}`.trim()}
                    <button type="button" onClick={() => setNewContacts(prev => prev.filter((_, j) => j !== i))}
                      aria-label="빼기" style={chipXStyle}>✕</button>
                  </span>
                ))}
                <span style={{ flex: 1, minWidth: 110 }}>
                  <SearchSelect
                    items={contactMatches}
                    itemKey={c => c.contact_id}
                    renderItem={c => <CompanyOption name={`${c.name ?? ''} ${c.position ?? ''}`.trim()} nameEn={null} sub={c.department ?? c.mobile ?? ''} />}
                    onSelect={c => setContactIds(prev => [...prev, c.contact_id])}
                    query={contactQuery}
                    onQueryChange={setContactQuery}
                    placeholder={siteId == null && !newCo ? '사업장을 먼저 고르세요' : '이름 검색…'}
                    inputStyle={{ ...fieldStyle, height: 24, border: 'none', padding: 0, fontSize: 12 }}
                    openWhenEmpty
                    emptyText={newCo ? '새 회사라 담당자가 없습니다' : siteId == null ? '사업장을 먼저 고르세요' : '등록된 담당자가 없습니다'}
                  />
                </span>
              </div>
              {contactDraft ? (
                <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
                  <ContactDraftRow draft={contactDraft} onChange={setContactDraft} />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button"
                      onClick={() => {
                        if (!contactDraft.name.trim()) return
                        setNewContacts(prev => [...prev, contactDraft])
                        setContactDraft(null); setContactQuery('')
                      }}
                      style={{ ...footBtn(true), height: FIELD_SM_H, fontSize: 12 }}>담기</button>
                    <button type="button" onClick={() => setContactDraft(null)}
                      style={{ ...footBtn(false), height: FIELD_SM_H, fontSize: 12 }}>취소</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setContactDraft({ ...EMPTY_CONTACT, name: contactQuery.trim() })}
                  style={{ ...linkStyle, marginTop: 4 }}>+ 담당자 추가</button>
              )}
              {/* 새 회사와 함께 만드는 길에서도 적을 수 있다 — 사업장이 만들어진 **뒤에** 붙는다. */}
              <span style={hintStyle}>적어 둔 담당자는 저장할 때 사업장에 함께 만들어집니다</span>
            </div>
          </div>

          {/* ── 오른쪽 ────────────────────────────────────────────────── */}
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: BLOCK_GAP, overflowY: 'auto' }}>
            <div>
              <Lb req>제목</Lb>
              <input value={title} onChange={e => { setTitle(e.target.value); setErr(null) }}
                placeholder="예: A동 라인 증설" style={fieldStyle} />
            </div>

            <div style={g2}>
              <div>
                <Lb>단계</Lb>
                <select value={stage} onChange={e => setStage(e.target.value)} style={fieldStyle}>
                  {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <Lb>담당 영업</Lb>
                <select value={engineerId ?? ''} disabled={!canPickEngineer}
                  onChange={e => setEngineerId(e.target.value ? Number(e.target.value) : null)}
                  style={{ ...fieldStyle, background: canPickEngineer ? CARD_BG : NEUTRAL_BG }}>
                  {pickableEngineers.map(e => (
                    <option key={e.engineer_id} value={e.engineer_id}>{`${e.name} ${e.position ?? ''}`.trim()}</option>
                  ))}
                </select>
              </div>
              <div>
                <Lb>예상 금액</Lb>
                {/* 억·만 환산은 **칸 안 오른쪽**에 선다(시안) — 아래 한 줄로 내리면 두 칸의
                    높이가 어긋나고, 0 을 하나 더 적었는지 보려면 눈이 아래로 내려가야 한다. */}
                <div style={{ position: 'relative' }}>
                  <input value={amountNum > 0 ? numKR(amountNum) : amount} inputMode="numeric"
                    onChange={e => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="숫자만" style={{ ...fieldStyle, paddingRight: 96 }} />
                  {amountNum > 0 && (
                    <span style={{
                      position: 'absolute', right: 10, top: 0, height: FIELD_H, display: 'flex',
                      alignItems: 'center', fontSize: 12, color: SUB, pointerEvents: 'none',
                    }}>{formatMoneyShort(amountNum)}</span>
                  )}
                </div>
              </div>
              <div>
                <Lb>예상 마감</Lb>
                <input type="month" value={closeMonth} onChange={e => setCloseMonth(e.target.value)} style={fieldStyle} />
              </div>
            </div>

            {/* 사업 — 20(계측) · 80(반도체). 비워 두면 활동 이력 필터에서 **둘 다**에
                보인다(2026-12-02). 품목 이름이 80 마스터에 걸리면 **미리 골라 둔다** —
                사람이 바꾸면 그 값이 남는다(lib/forecastBusiness.ts 의 guessBusiness). */}
            <div>
              <Lb>사업</Lb>
              <select value={business} onChange={e => { setBusinessTouched(true); setBusiness(e.target.value) }}
                style={fieldStyle}>
                <option value="">(비움)</option>
                {BUSINESSES.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
              <span style={hintStyle}>비우면 20·80 어느 쪽을 봐도 보인다</span>
            </div>

            <div>
              <Lb>종류</Lb>
              <input value={kind} onChange={e => setKind(e.target.value)} list="opp-create-kind"
                placeholder="예: 장비 · 교체 · 증설" style={fieldStyle} />
              {/* 값 목록을 못 박지 않았다 — 이미 쓰인 값만 제안한다. */}
              <datalist id="opp-create-kind">
                {[...new Set(kindSuggestions ?? [])].filter(Boolean).map(k => <option key={k} value={k} />)}
              </datalist>
              <span style={hintStyle}>자유 입력 · 이미 쓰인 값 제안</span>
            </div>

            <div>
              <Lb>요청 내용</Lb>
              <textarea value={requestNote} readOnly={leadLocked}
                onChange={e => setRequestNote(e.target.value)}
                placeholder="고객이 원하는 것 — 장비·수량·범위·시기·예산 (리드 접수의 요청 내용과 같은 칸)"
                style={leadLocked ? { ...areaStyle, background: NEUTRAL_BG, color: SUB } : areaStyle} />
            </div>

            <div>
              <Lb>메모</Lb>
              <textarea value={memo} onChange={e => setMemo(e.target.value)}
                placeholder="내부 메모(선택)" style={{ ...areaStyle, height: 48 }} />
            </div>
          </div>
        </div>
      </ModalCard>
    </ModalOverlay>
  )
}

/** 고른 담당자 칩 (시안 .chip). */
const chipStyle: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px',
  background: BLUE_TINT, color: BLUE, borderRadius: R.pill, fontSize: 12, fontWeight: LABEL_WEIGHT,
}
const chipXStyle: CSSProperties = {
  border: 'none', background: 'transparent', cursor: 'pointer', color: BLUE_BORDER,
  fontSize: 11, lineHeight: 1, padding: 0, fontFamily: 'inherit',
}

/** 담당자 한 줄 — 이름 · 직급 · 부서 · 휴대폰(시안 1fr 1fr 1fr 1.3fr). 두 자리가 함께 쓴다. */
function ContactDraftRow({ draft, onChange }: { draft: NewContactInput; onChange: (next: NewContactInput) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1.3fr', gap: 6 }}>
      <input value={draft.name} placeholder="이름" style={smallField}
        onChange={e => onChange({ ...draft, name: e.target.value })} />
      <input value={draft.position} placeholder="직급" style={smallField}
        onChange={e => onChange({ ...draft, position: e.target.value })} />
      <input value={draft.department} placeholder="부서" style={smallField}
        onChange={e => onChange({ ...draft, department: e.target.value })} />
      <input value={draft.mobile} placeholder="휴대폰" style={smallField}
        onChange={e => onChange({ ...draft, mobile: e.target.value })} />
    </div>
  )
}

/**
 * 새 회사를 **같은 창에서** 받는 칸 (시안 .new — 연파랑 테두리 · 연회색 바탕).
 *
 * 검색해서 없으면 고객사 화면으로 건너갔다 돌아오는 것이 전부였다 — 그 사이 적어 둔
 * 제목·금액이 날아갔다. 여기서 받으면 저장 한 번에 회사·사업장·포캐스트가 함께 선다.
 *
 * 사업장은 **필수**다. 회사만 만들면 어디에도 서지 못하는 줄이 하나 생긴다.
 */
function NewCompanyPanel({
  co, onChange, onCancel, dup, onPickDup,
}: {
  co: NewCompanyInput
  onChange: (next: NewCompanyInput) => void
  onCancel: () => void
  dup: { id: number; name: string; where: string; sub: string } | null
  onPickDup: (id: number) => void
}) {
  return (
    <div style={{
      border: `1px solid ${BLUE_BORDER}`, background: BAND_BG, borderRadius: R.tile,
      padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: BLOCK_GAP,
    }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: BLUE, display: 'flex', alignItems: 'center', gap: 8 }}>
        새 회사 추가
        <button type="button" onClick={onCancel}
          style={{ marginLeft: 'auto', border: 'none', background: 'none', cursor: 'pointer', color: MUTED, fontSize: 12, fontFamily: 'inherit', padding: 0 }}>
          접기 ✕
        </button>
      </div>

      {/* 같은 이름이 있으면 **먼저 보여 주고 저장을 막는다**(시안 .warn). */}
      {dup && (
        <div style={{
          background: WARN_BG, border: `1px solid ${WARN_BORDER}`, borderRadius: R.control,
          padding: '6px 10px', fontSize: 12, color: WARN_TEXT, lineHeight: 1.6,
        }}>
          {`같은 이름의 ${dup.where}가 있습니다: `}
          <b>{dup.name}</b>
          {dup.sub ? ` · ${dup.sub}` : ''}
          {dup.where === '회사' && (
            <button type="button" onClick={() => onPickDup(dup.id)}
              style={{ ...linkStyle, marginLeft: 6, color: WARN_TEXT }}>이 회사 고르기 ›</button>
          )}
        </div>
      )}

      <div style={g2}>
        <div>
          <Lb req>회사명</Lb>
          <input value={co.companyName} placeholder="회사명" style={smallField}
            onChange={e => onChange({ ...co, companyName: e.target.value })} />
        </div>
        <div>
          <Lb>영문명</Lb>
          <input value={co.nameEn} placeholder="Daejin Precision" style={smallField}
            onChange={e => onChange({ ...co, nameEn: e.target.value })} />
        </div>
        <div>
          <Lb>구분</Lb>
          <Seg value={co.isAgency ? 'agency' : 'company'} small
            options={[{ key: 'company', label: '회사' }, { key: 'agency', label: '대리점' }]}
            onChange={k => onChange({ ...co, isAgency: k === 'agency' })} />
        </div>
        <div>
          <Lb>대표 전화</Lb>
          <input value={co.phone} placeholder="031-000-0000" style={smallField}
            onChange={e => onChange({ ...co, phone: e.target.value })} />
        </div>
      </div>

      {/* 사업장은 **하나는 꼭 필요**하다(시안 .new .sub). */}
      <div style={{ fontSize: 12, fontWeight: 700, color: TEXT_LABEL, marginTop: 2 }}>
        사업장<i style={reqStyle}>*</i>
        <span style={{ fontWeight: 400, color: MUTED, marginLeft: 6 }}>— 하나는 꼭 필요</span>
      </div>
      <div style={g2}>
        <div>
          <Lb req>사업장명</Lb>
          <input value={co.siteName} placeholder="본사" style={smallField}
            onChange={e => onChange({ ...co, siteName: e.target.value })} />
        </div>
        <div>
          <Lb>전화</Lb>
          <input value={co.sitePhone} placeholder="031-000-0000" style={smallField}
            onChange={e => onChange({ ...co, sitePhone: e.target.value })} />
        </div>
      </div>
      <AddressField value={co.siteAddress} onChange={v => onChange({ ...co, siteAddress: v })}
        inputStyle={smallField} errorBorder={`1px solid ${DANGER}`} />
      <span style={hintStyle}>저장하면 회사 → 사업장 → 포캐스트 순서로 함께 만듭니다</span>
    </div>
  )
}
