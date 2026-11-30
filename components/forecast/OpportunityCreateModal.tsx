'use client'

/**
 * 포캐스트 **등록 창 V2** — 1100px 두 칸 (2026-11-30).
 *
 * 시안: docs/design/opp-create.html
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

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import SearchSelect, { CompanyOption } from '@/components/common/SearchSelect'
import AddressField from '@/components/customer/modals/AddressField'
import { useToast } from '@/components/common/Toast'
import { createClient } from '@/lib/supabase/client'
import { useParents } from '@/components/home/list/useParents'
import { useAgencies } from '@/lib/customerAgency'
import { matchesCompanyPick } from '@/lib/companySearch'
import { sameCompanyName } from '@/lib/companyNameKey'
import { logCustomerEvent } from '@/lib/customerEventLog'
import { recordStageChange } from '@/lib/opportunityStageHistory'
import { krwShort } from '@/lib/forecastBoard'
import { STAGES, compactKRW, monthToDate } from '@/components/customer/opportunity'
import { numKR } from '@/components/customer/constants'
import { isCurrentlyEmployed } from '@/lib/engineers'
import { todayKST } from '@/lib/date'
import { R } from '@/lib/radius'
import { BLUE, BORDER, CARD_BG, DANGER, MUTED, NEUTRAL_BG, SUB, TEXT, btnGhost, btnPrimary } from '@/components/common/ui'
import { LABEL_WEIGHT, TEXT_LABEL } from '@/lib/textTokens'
import {
  blockedReason, createOpportunity,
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

/** 왼쪽 칸의 폭. 오른쪽은 남는 만큼이다. */
const LEFT_W = 440
const MODAL_W = 1100

const labelStyle: CSSProperties = {
  fontSize: 12, fontWeight: LABEL_WEIGHT, color: TEXT_LABEL, marginBottom: 4, display: 'block',
}
const fieldStyle: CSSProperties = {
  width: '100%', padding: '8px 11px', border: `1px solid ${BORDER}`, borderRadius: R.control,
  boxSizing: 'border-box', color: TEXT, background: CARD_BG, outline: 'none', fontSize: 13,
  fontFamily: 'inherit', colorScheme: 'light',
}
const areaStyle: CSSProperties = { ...fieldStyle, resize: 'vertical', lineHeight: 1.6 }
const lockedStyle: CSSProperties = { ...fieldStyle, background: NEUTRAL_BG, color: SUB }
/** 왼쪽 칸의 한 묶음 — 업체 · 사업장 · 출처 · 고객 담당자. */
const blockStyle: CSSProperties = { marginBottom: 14 }
const hintStyle: CSSProperties = { marginTop: 4, fontSize: 11, color: MUTED, lineHeight: 1.6 }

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
    kind, requestNote, memo,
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

  /** 대리점 담당자는 **대리점 줄에 바로** 만든다 — 그 줄은 이미 있다. */
  const addPartnerContact = async () => {
    if (!partnerDraft || !partnerDraft.name.trim() || partnerId == null) return
    const { data, error } = await supabase.from('contacts').insert({
      customer_id: partnerId,
      name: partnerDraft.name.trim(),
      position: partnerDraft.position.trim() || null,
      department: partnerDraft.department.trim() || null,
      mobile: partnerDraft.mobile.trim() || null,
    }).select('contact_id, name, position, department, mobile').maybeSingle()
    if (error || !data) { toast.error(error?.message || '담당자를 만들지 못했습니다'); return }
    const row = data as ContactRow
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
        bodyStyle={{ padding: 0, overflow: 'hidden' }}
        footer={{
          left: err ? <span style={{ fontSize: 12, color: DANGER }}>{err}</span> : <span />,
          right: (
            <>
              <button type="button" onClick={onClose} style={btnGhost()}>취소</button>
              <button type="button" onClick={() => void save()} disabled={busy} style={btnPrimary(busy)}>
                {busy ? '저장 중…' : '저장'}
              </button>
            </>
          ),
        }}
      >
        {/* 두 칸 — 왼쪽은 「누구의 건인가」, 오른쪽은 「무슨 건인가」. 구분선 하나로 가른다. */}
        <div style={{ display: 'grid', gridTemplateColumns: `${LEFT_W}px 1fr`, height: '100%', minHeight: 0 }}>

          {/* ── 왼쪽 ──────────────────────────────────────────────────── */}
          <div style={{
            borderRight: `1px solid ${BORDER}`, padding: '4px 20px 18px', minWidth: 0,
            // 새 회사·대리점을 함께 펼치면 왼쪽만 길어진다 — 그때만 이 칸 안에서 구른다.
            overflowY: 'auto',
          }}>
            {/* 업체 */}
            <div style={blockStyle}>
              <label style={labelStyle}>업체 *</label>
              {siteLocked ? (
                <div style={lockedStyle}>{fromLead?.siteLabel ?? '-'}</div>
              ) : newCo ? (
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
              ) : company ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ ...fieldStyle, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {company.company_name}
                  </div>
                  <button type="button" onClick={() => { setCompanyId(null); setSiteId(null); setNewSite(null); setCompanyQuery('') }}
                    style={{ ...btnGhost(), padding: '7px 10px', fontSize: 12 }}>변경</button>
                </div>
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
                  emptyText="맞는 회사가 없습니다"
                  extras={companyQuery.trim() ? [{
                    key: 'new',
                    where: 'bottom',
                    node: <span style={{ fontSize: 13, color: BLUE, fontWeight: 700 }}>{`+ "${companyQuery.trim()}" 회사로 추가`}</span>,
                    onSelect: () => setNewCo({ ...EMPTY_COMPANY, companyName: companyQuery.trim() }),
                  }] : undefined}
                />
              )}
            </div>

            {/* 사업장 — 그 회사의 것만 고른다. 새 회사를 펼쳤으면 그 안에서 받는다. */}
            {!newCo && !siteLocked && (
              <div style={blockStyle}>
                <label style={labelStyle}>사업장 *</label>
                {companyId == null ? (
                  <div style={{ ...lockedStyle, color: MUTED }}>회사를 먼저 고르세요</div>
                ) : newSite ? (
                  <div style={{ border: `1px solid ${BORDER}`, borderRadius: R.control, padding: 12, display: 'grid', gap: 8 }}>
                    <input value={newSite.name} placeholder="사업장명 (예: 아산 2공장)" style={fieldStyle}
                      onChange={e => setNewSite({ ...newSite, name: e.target.value })} />
                    <input value={newSite.phone} placeholder="대표 전화" style={fieldStyle}
                      onChange={e => setNewSite({ ...newSite, phone: e.target.value })} />
                    <AddressField value={newSite.address} onChange={v => setNewSite({ ...newSite, address: v })}
                      inputStyle={fieldStyle} errorBorder={`1px solid ${DANGER}`} />
                    <button type="button" onClick={() => setNewSite(null)}
                      style={{ ...btnGhost(), justifySelf: 'start', padding: '6px 10px', fontSize: 12 }}>이미 있는 사업장 고르기</button>
                  </div>
                ) : site ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ ...fieldStyle, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {site.site_name || site.company_name}
                    </div>
                    <button type="button" onClick={() => { setSiteId(null); setSiteQuery('') }}
                      style={{ ...btnGhost(), padding: '7px 10px', fontSize: 12 }}>변경</button>
                  </div>
                ) : (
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
                      node: <span style={{ fontSize: 13, color: BLUE, fontWeight: 700 }}>+ 사업장 추가</span>,
                      onSelect: () => setNewSite({ name: siteQuery.trim(), phone: '', address: '' }),
                    }]}
                  />
                )}
              </div>
            )}

            {/* 출처 — 직판인가 대리점인가. 비면 직판으로 읽는다. */}
            <div style={blockStyle}>
              <label style={labelStyle}>출처</label>
              <div style={{ display: 'flex', gap: 6, marginBottom: sourceKind === 'partner' ? 8 : 0 }}>
                {(['direct', 'partner'] as const).map(k => (
                  <button key={k} type="button" disabled={leadLocked}
                    onClick={() => { setSourceKind(k); if (k === 'direct') { setPartnerId(null); setPartnerContactId(null) } }}
                    style={{
                      flex: 1, padding: '7px 0', borderRadius: R.control, cursor: leadLocked ? 'default' : 'pointer',
                      border: `1px solid ${sourceKind === k ? BLUE : BORDER}`,
                      background: sourceKind === k ? BLUE : CARD_BG,
                      color: sourceKind === k ? CARD_BG : SUB,
                      fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
                    }}>
                    {k === 'direct' ? '직판' : '대리점'}
                  </button>
                ))}
              </div>
              {sourceKind === 'partner' && (
                <div style={{ display: 'grid', gap: 8 }}>
                  {leadLocked ? (
                    <div style={lockedStyle}>{fromLead?.partnerLabel ?? partner?.company_name ?? '-'}</div>
                  ) : partner ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ ...fieldStyle, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {partner.company_name}
                      </div>
                      <button type="button" onClick={() => { setPartnerId(null); setPartnerContactId(null); setPartnerQuery('') }}
                        style={{ ...btnGhost(), padding: '7px 10px', fontSize: 12 }}>변경</button>
                    </div>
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
                  {partnerId != null && (partnerDraft ? (
                    <div style={{ border: `1px solid ${BORDER}`, borderRadius: R.control, padding: 10, display: 'grid', gap: 6 }}>
                      <ContactDraftRow draft={partnerDraft} onChange={setPartnerDraft} />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" onClick={() => void addPartnerContact()} style={{ ...btnPrimary(), padding: '6px 12px', fontSize: 12 }}>담기</button>
                        <button type="button" onClick={() => setPartnerDraft(null)} style={{ ...btnGhost(), padding: '6px 12px', fontSize: 12 }}>취소</button>
                      </div>
                    </div>
                  ) : partnerContact ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ ...fieldStyle, flex: 1, minWidth: 0 }}>
                        {`${partnerContact.name ?? ''} ${partnerContact.position ?? ''}`.trim()}
                      </div>
                      <button type="button" onClick={() => setPartnerContactId(null)}
                        style={{ ...btnGhost(), padding: '7px 10px', fontSize: 12 }}>변경</button>
                    </div>
                  ) : (
                    <SearchSelect
                      items={partnerContacts.filter(c => !partnerContactQuery.trim() || (c.name ?? '').includes(partnerContactQuery.trim())).slice(0, 8)}
                      itemKey={c => c.contact_id}
                      renderItem={c => <CompanyOption name={`${c.name ?? ''} ${c.position ?? ''}`.trim()} nameEn={null} sub={c.mobile ?? c.department ?? ''} />}
                      onSelect={c => setPartnerContactId(c.contact_id)}
                      query={partnerContactQuery}
                      onQueryChange={setPartnerContactQuery}
                      placeholder="대리점 담당자"
                      inputStyle={fieldStyle}
                      openWhenEmpty
                      emptyText="등록된 담당자가 없습니다"
                      extras={[{
                        key: 'new-pc',
                        where: 'bottom',
                        node: <span style={{ fontSize: 13, color: BLUE, fontWeight: 700 }}>+ 담당자 추가</span>,
                        onSelect: () => setPartnerDraft({ ...EMPTY_CONTACT, name: partnerContactQuery.trim() }),
                      }]}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* 고객 담당자 — **여럿**이다(품질·구매가 함께 붙는다). 칩으로 쌓는다. */}
            <div style={blockStyle}>
              <label style={labelStyle}>고객 담당자</label>
              {(contactIds.length > 0 || newContacts.length > 0) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                  {contactIds.map(id => {
                    const c = siteContacts.find(x => x.contact_id === id)
                    return (
                      <span key={id} style={chipStyle}>
                        {`${c?.name ?? id} ${c?.position ?? ''}`.trim()}
                        <button type="button" onClick={() => setContactIds(prev => prev.filter(x => x !== id))}
                          aria-label="빼기" style={chipXStyle}>×</button>
                      </span>
                    )
                  })}
                  {newContacts.map((c, i) => (
                    <span key={`new-${i}`} style={chipStyle}>
                      {`${c.name} ${c.position}`.trim()}
                      <span style={{ fontSize: 10, color: MUTED }}>새로</span>
                      <button type="button" onClick={() => setNewContacts(prev => prev.filter((_, j) => j !== i))}
                        aria-label="빼기" style={chipXStyle}>×</button>
                    </span>
                  ))}
                </div>
              )}
              {contactDraft ? (
                <div style={{ border: `1px solid ${BORDER}`, borderRadius: R.control, padding: 10, display: 'grid', gap: 6 }}>
                  <ContactDraftRow draft={contactDraft} onChange={setContactDraft} />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button"
                      onClick={() => {
                        if (!contactDraft.name.trim()) return
                        setNewContacts(prev => [...prev, contactDraft])
                        setContactDraft(null); setContactQuery('')
                      }}
                      style={{ ...btnPrimary(), padding: '6px 12px', fontSize: 12 }}>담기</button>
                    <button type="button" onClick={() => setContactDraft(null)} style={{ ...btnGhost(), padding: '6px 12px', fontSize: 12 }}>취소</button>
                  </div>
                </div>
              ) : (
                <SearchSelect
                  items={contactMatches}
                  itemKey={c => c.contact_id}
                  renderItem={c => <CompanyOption name={`${c.name ?? ''} ${c.position ?? ''}`.trim()} nameEn={null} sub={c.department ?? c.mobile ?? ''} />}
                  onSelect={c => setContactIds(prev => [...prev, c.contact_id])}
                  query={contactQuery}
                  onQueryChange={setContactQuery}
                  placeholder="사업장 담당자 찾기"
                  inputStyle={fieldStyle}
                  openWhenEmpty
                  emptyText={siteId == null ? '사업장을 먼저 고르세요' : '등록된 담당자가 없습니다'}
                  extras={[{
                    key: 'new-c',
                    where: 'bottom',
                    node: <span style={{ fontSize: 13, color: BLUE, fontWeight: 700 }}>+ 담당자 추가</span>,
                    onSelect: () => setContactDraft({ ...EMPTY_CONTACT, name: contactQuery.trim() }),
                  }]}
                />
              )}
              {/* 새 회사와 함께 만드는 길에서도 적을 수 있다 — 사업장이 만들어진 **뒤에** 붙는다. */}
              <div style={hintStyle}>적어 둔 담당자는 저장할 때 사업장에 함께 만들어집니다</div>
            </div>
          </div>

          {/* ── 오른쪽 ────────────────────────────────────────────────── */}
          <div style={{ padding: '4px 22px 18px', minWidth: 0, overflowY: 'auto' }}>
            <div style={blockStyle}>
              <label style={labelStyle}>제목 *</label>
              <input value={title} onChange={e => { setTitle(e.target.value); setErr(null) }}
                placeholder="예: A동 라인 증설" style={fieldStyle} />
            </div>

            <div style={{ ...blockStyle, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={labelStyle}>단계</label>
                <select value={stage} onChange={e => setStage(e.target.value)} style={fieldStyle}>
                  {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label style={labelStyle}>담당 영업</label>
                <select value={engineerId ?? ''} disabled={!canPickEngineer}
                  onChange={e => setEngineerId(e.target.value ? Number(e.target.value) : null)}
                  style={{ ...fieldStyle, background: canPickEngineer ? CARD_BG : NEUTRAL_BG }}>
                  {pickableEngineers.map(e => (
                    <option key={e.engineer_id} value={e.engineer_id}>{`${e.name} ${e.position ?? ''}`.trim()}</option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ ...blockStyle, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={labelStyle}>예상 금액</label>
                {/* 적는 동안 **천 단위 콤마**로 보여 준다 — 0 을 하나 더 적은 것이 눈에 띄어야 한다. */}
                <input value={amountNum > 0 ? numKR(amountNum) : amount} inputMode="numeric"
                  onChange={e => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="예: 150,000,000" style={fieldStyle} />
                <div style={hintStyle}>{amountNum > 0 ? `₩${numKR(amountNum)} · ${compactKRW(amountNum)}` : '숫자만 적으면 억·만으로 환산해 보여 줍니다'}</div>
              </div>
              <div>
                <label style={labelStyle}>예상 마감</label>
                <input type="month" value={closeMonth} onChange={e => setCloseMonth(e.target.value)} style={fieldStyle} />
                <div style={hintStyle}>월 단위로 기록합니다</div>
              </div>
            </div>

            <div style={blockStyle}>
              <label style={labelStyle}>종류</label>
              <input value={kind} onChange={e => setKind(e.target.value)} list="opp-create-kind"
                placeholder="예: 신규 · 교체 · 증설" style={fieldStyle} />
              {/* 값 목록을 못 박지 않았다 — 이미 쓰인 값만 제안한다. */}
              <datalist id="opp-create-kind">
                {[...new Set(kindSuggestions ?? [])].filter(Boolean).map(k => <option key={k} value={k} />)}
              </datalist>
            </div>

            <div style={blockStyle}>
              <label style={labelStyle}>요청 내용</label>
              <textarea value={requestNote} rows={4} readOnly={leadLocked}
                onChange={e => setRequestNote(e.target.value)}
                placeholder="고객이 원하는 것 — 장비·수량·범위·시기·예산"
                style={leadLocked ? { ...areaStyle, background: NEUTRAL_BG, color: SUB } : areaStyle} />
            </div>

            <div style={blockStyle}>
              <label style={labelStyle}>메모</label>
              <textarea value={memo} rows={3} onChange={e => setMemo(e.target.value)}
                placeholder="우리끼리 보는 메모 — 경쟁 상황·결재 흐름 같은 것" style={areaStyle} />
            </div>
          </div>
        </div>
      </ModalCard>
    </ModalOverlay>
  )
}

const chipStyle: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 8px',
  background: NEUTRAL_BG, borderRadius: R.pill, fontSize: 12, color: TEXT,
}
const chipXStyle: CSSProperties = {
  border: 'none', background: 'transparent', cursor: 'pointer', color: MUTED,
  fontSize: 14, lineHeight: 1, padding: 0,
}

/** 담당자 한 줄 — 이름 · 직급 · 부서 · 휴대폰. 두 자리(고객·대리점)가 같은 모양을 쓴다. */
function ContactDraftRow({ draft, onChange }: { draft: NewContactInput; onChange: (next: NewContactInput) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
      <input value={draft.name} placeholder="이름" style={fieldStyle}
        onChange={e => onChange({ ...draft, name: e.target.value })} />
      <input value={draft.position} placeholder="직급" style={fieldStyle}
        onChange={e => onChange({ ...draft, position: e.target.value })} />
      <input value={draft.department} placeholder="부서" style={fieldStyle}
        onChange={e => onChange({ ...draft, department: e.target.value })} />
      <input value={draft.mobile} placeholder="휴대폰" style={fieldStyle}
        onChange={e => onChange({ ...draft, mobile: e.target.value })} />
    </div>
  )
}

/**
 * 새 회사를 **같은 창에서** 받는 칸 (B-3).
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
    <div style={{ border: `1px solid ${BORDER}`, borderRadius: R.control, padding: 12, display: 'grid', gap: 8 }}>
      {/* 같은 이름이 있으면 **먼저 보여 주고 저장을 막는다**. */}
      {dup && (
        <div style={{
          background: WARN_BG, border: `1px solid ${WARN_BORDER}`, borderRadius: R.icon,
          padding: '8px 10px', fontSize: 12, color: WARN_TEXT, lineHeight: 1.6,
        }}>
          {`같은 이름의 ${dup.where}가 있습니다: ${dup.name}${dup.sub ? ` · ${dup.sub}` : ''}`}
          {dup.where === '회사' && (
            <button type="button" onClick={() => onPickDup(dup.id)}
              style={{
                marginLeft: 6, border: 'none', background: 'transparent', cursor: 'pointer',
                color: WARN_TEXT, fontSize: 12, fontWeight: 700, fontFamily: 'inherit', padding: 0,
              }}>이 회사 고르기 ›</button>
          )}
        </div>
      )}
      <input value={co.companyName} placeholder="회사명 *" style={fieldStyle}
        onChange={e => onChange({ ...co, companyName: e.target.value })} />
      <input value={co.nameEn} placeholder="영문명" style={fieldStyle}
        onChange={e => onChange({ ...co, nameEn: e.target.value })} />
      <div style={{ display: 'flex', gap: 6 }}>
        {[false, true].map(agency => (
          <button key={String(agency)} type="button" onClick={() => onChange({ ...co, isAgency: agency })}
            style={{
              flex: 1, padding: '7px 0', borderRadius: R.control, cursor: 'pointer',
              border: `1px solid ${co.isAgency === agency ? BLUE : BORDER}`,
              background: co.isAgency === agency ? BLUE : CARD_BG,
              color: co.isAgency === agency ? CARD_BG : SUB,
              fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
            }}>
            {agency ? '대리점' : '회사'}
          </button>
        ))}
      </div>
      <input value={co.phone} placeholder="대표 전화" style={fieldStyle}
        onChange={e => onChange({ ...co, phone: e.target.value })} />
      <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 8, display: 'grid', gap: 8 }}>
        <span style={{ fontSize: 11, color: MUTED }}>사업장은 하나는 있어야 합니다</span>
        <input value={co.siteName} placeholder="사업장명 * (예: 본사)" style={fieldStyle}
          onChange={e => onChange({ ...co, siteName: e.target.value })} />
        <input value={co.sitePhone} placeholder="사업장 전화" style={fieldStyle}
          onChange={e => onChange({ ...co, sitePhone: e.target.value })} />
        <AddressField value={co.siteAddress} onChange={v => onChange({ ...co, siteAddress: v })}
          inputStyle={fieldStyle} errorBorder={`1px solid ${DANGER}`} />
      </div>
      <button type="button" onClick={onCancel}
        style={{ ...btnGhost(), justifySelf: 'start', padding: '6px 10px', fontSize: 12 }}>이미 있는 회사 고르기</button>
    </div>
  )
}
