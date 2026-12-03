/**
 * 포캐스트 **등록** — 저장 한 번에 회사 → 사업장 → 포캐스트 (2026-11-30).
 *
 * 시안: docs/design/opp-create.html
 *
 * ── 왜 한 자리인가 ──────────────────────────────────────────────────────────
 *   새 회사로 포캐스트를 열면 쓰기가 **셋**이다(회사·사업장·포캐스트). 화면에서 셋을
 *   차례로 쏘면 둘째가 실패했을 때 **회사만 덩그러니 남는다** — 아무도 모르는 빈 회사가
 *   목록에 끼어든다. 그래서 둘 중 하나로 간다:
 *
 *     ① RPC `create_opportunity_full` — **한 트랜잭션**. 하나라도 실패하면 전부 되돌아간다.
 *     ② 그 함수가 아직 없으면(42883 · PGRST202) **차례로 쓰고, 실패하면 앞서 만든 것을 지운다**.
 *
 *   ②는 되돌리는 일 자체가 실패할 수 있다 — 그래서 ①이 기본이고 ②는 적용 전의 다리다
 *   (db/opportunity_create_rpc_20261130.sql).
 *
 * ── 칸이 아직 없을 때 ───────────────────────────────────────────────────────
 *   출처·요청 내용·대리점 칸(request_note · source_kind · partner_id · partner_contact_id)이
 *   없으면 42703 이다. 그때는 **그 칸들만 빼고 다시 쓴다** — 포캐스트는 그대로 만들어지고
 *   그 값들만 비어 있다. 한 줄도 못 담는 것보다 낫다.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
// 담당자 담기는 **라우트**가 한다(2026-12-04 2절 ③). 칸 한 벌도 lib 한 곳이다.
import { customerChange } from '@/lib/customerChange'
import { contactPatch } from '@/lib/contactForm'

/** 그 함수가 아직 없다. */
export const rpcMissing = (e: { code?: string | null; message?: string | null } | null | undefined): boolean =>
  e?.code === '42883' || e?.code === 'PGRST202'
  || (typeof e?.message === 'string' && e.message.includes('create_opportunity_full'))

/** 그 칸이 아직 없다. */
export const columnMissing = (e: { code?: string | null } | null | undefined): boolean =>
  e?.code === '42703' || e?.code === 'PGRST204'

/** 출처 — 직판인가 대리점인가. */
export type SourceKind = 'direct' | 'partner'

/**
 * 창에서 **그 자리에서 적은** 고객 담당자. 사업장이 아직 없을 수도 있으므로
 * (새 회사와 함께 만드는 길) 저장이 끝난 **뒤에** 담는다 — 그때는 사업장 id 가 있다.
 */
export type NewContactInput = {
  name: string
  position: string
  department: string
  mobile: string
}

export type NewCompanyInput = {
  companyName: string
  nameEn: string
  /** 회사로 만드나 대리점으로 만드나. */
  isAgency: boolean
  phone: string
  /** **하나는 꼭 필요하다** — 회사만 있고 사업장이 없는 줄을 만들지 않는다. */
  siteName: string
  sitePhone: string
  siteAddress: string
}

export type OpportunityCreateInput = {
  /** 기존 회사면 그 id. 새로 만들면 null 이고 아래 newCompany 가 온다. */
  companyId: number | null
  /** 기존 사업장이면 그 id. 새로 만들면 null. */
  siteId: number | null
  newCompany?: NewCompanyInput | null
  /** 새 회사에 붙일 사업장 이름 — 기존 회사에 사업장만 더할 때도 쓴다. */
  newSiteName?: string
  newSitePhone?: string
  newSiteAddress?: string

  title: string
  stage: string
  engineerId: number | null
  /** 숫자만. 비면 null. */
  expectedAmount: number | null
  /** 'YYYY-MM-DD'(그 달 1일). 비면 null. */
  expectedClose: string | null
  kind: string
  /**
   * 사업 — '20' · '80' 둘 중 하나, 모르면 null(2026-12-02).
   * 칸이 아직 없으면(42703) **그 칸만 빼고** 담는다 — 포캐스트는 그대로 만들어진다.
   */
  business?: '20' | '80' | null
  requestNote: string
  memo: string

  sourceKind: SourceKind
  partnerId: number | null
  partnerContactId: number | null
  /** 고객 담당자 여럿 — 이미 있는 줄. */
  contactIds: readonly number[]
  /** 창에서 그 자리에서 적은 담당자 — 저장이 끝난 뒤 사업장에 붙인다. */
  newContacts?: readonly NewContactInput[]

  createdBy: number | null
}

export type CreateResult =
  | { ok: true; opportunityId: number; customerId: number | null; via: 'rpc' | 'steps' }
  | { ok: false; error: string }

/** 무엇을 적어야 저장할 수 있나 — 화면과 서버가 같은 말을 쓴다. */
export function blockedReason(f: OpportunityCreateInput, duplicate: boolean): string | null {
  if (!f.title.trim()) return '제목을 적어주세요'
  if (f.companyId == null && !f.newCompany) return '업체를 고르거나 새로 추가해주세요'
  if (f.newCompany) {
    if (!f.newCompany.companyName.trim()) return '회사명을 적어주세요'
    // 회사만 만들고 사업장을 비우면 그 회사는 어디에도 서지 못한다.
    if (!f.newCompany.siteName.trim()) return '사업장을 하나는 적어주세요'
    if (duplicate) return '같은 이름의 회사가 있습니다 — 그 회사를 고르거나 이름을 바꿔주세요'
  } else if (f.siteId == null && !(f.newSiteName ?? '').trim()) {
    return '사업장을 고르거나 추가해주세요'
  }
  if (f.sourceKind === 'partner' && f.partnerId == null) return '대리점을 골라주세요'
  return null
}

/** 포캐스트 한 줄의 칸 — 칸이 없을 때 뺄 것들을 따로 둔다. */
const baseRow = (f: OpportunityCreateInput, siteId: number) => ({
  customer_id: siteId,
  engineer_id: f.engineerId,
  title: f.title.trim(),
  stage: f.stage || '상담',
  expected_amount: f.expectedAmount,
  expected_close: f.expectedClose,
  kind: f.kind.trim() || null,
  memo: f.memo.trim() || null,
  created_by: f.createdBy,
})
/** 그 SQL 이 더하는 칸들 — 없으면 이 넷만 뺀다. */
const extraRow = (f: OpportunityCreateInput) => ({
  request_note: f.requestNote.trim() || null,
  source_kind: f.sourceKind,
  partner_id: f.sourceKind === 'partner' ? f.partnerId : null,
  partner_contact_id: f.sourceKind === 'partner' ? f.partnerContactId : null,
})
/**
 * 사업 칸 — **따로 둔다**(2026-12-02, db/opportunity_business_20261202.sql).
 * 위 넷과 적용 시점이 달라 한 묶음으로 두면 그 넷까지 함께 빠진다.
 */
const businessRow = (f: OpportunityCreateInput) => (
  f.business ? { business: f.business } : {}
)

/**
 * 만든다. **RPC 가 있으면 그것으로, 없으면 차례로.**
 *
 * 어느 길로 갔는지(`via`)를 돌려준다 — 보고와 하네스가 그 값을 본다.
 */
export async function createOpportunity(
  sb: SupabaseClient,
  f: OpportunityCreateInput,
): Promise<CreateResult> {
  // ── ① 한 트랜잭션 ───────────────────────────────────────────────────────
  const { data: rpcId, error: rpcErr } = await sb.rpc('create_opportunity_full', {
    p_company_id: f.companyId,
    p_company_name: f.newCompany?.companyName.trim() ?? null,
    p_company_name_en: f.newCompany?.nameEn.trim() || null,
    p_is_agency: f.newCompany?.isAgency ?? false,
    p_company_phone: f.newCompany?.phone.trim() || null,
    p_site_id: f.siteId,
    p_site_name: (f.newCompany?.siteName ?? f.newSiteName ?? '').trim() || null,
    p_site_phone: (f.newCompany?.sitePhone ?? f.newSitePhone ?? '').trim() || null,
    p_site_address: (f.newCompany?.siteAddress ?? f.newSiteAddress ?? '').trim() || null,
    p_title: f.title.trim(),
    p_stage: f.stage || '상담',
    p_engineer_id: f.engineerId,
    p_expected_amount: f.expectedAmount,
    p_expected_close: f.expectedClose,
    p_kind: f.kind.trim() || null,
    p_request_note: f.requestNote.trim() || null,
    p_memo: f.memo.trim() || null,
    p_source_kind: f.sourceKind,
    p_partner_id: f.sourceKind === 'partner' ? f.partnerId : null,
    p_partner_contact_id: f.sourceKind === 'partner' ? f.partnerContactId : null,
    p_contact_ids: f.contactIds.length > 0 ? [...f.contactIds] : null,
    p_created_by: f.createdBy,
  })
  if (!rpcErr && rpcId != null) {
    const opportunityId = Number(rpcId)
    // 그 함수는 **이미 있는 담당자**를 이어 두었다(p_contact_ids). 남은 것은 그 자리에서
    // 적은 담당자다 — 사업장 id 를 알아야 만들 수 있으므로 만들어진 건에서 되읽는다.
    const siteId = f.siteId ?? await siteOf(sb, opportunityId)
    await attachNewContacts(sb, opportunityId, siteId, f.newContacts)
    return { ok: true, opportunityId, customerId: siteId, via: 'rpc' }
  }
  if (rpcErr && !rpcMissing(rpcErr)) return { ok: false, error: rpcErr.message || '포캐스트를 만들지 못했습니다' }

  // ── ② 차례로 — 실패하면 **앞서 만든 것을 지운다** ───────────────────────
  console.warn('[opportunityCreate] RPC 가 아직 없다 — 차례로 만든다 (db/opportunity_create_rpc_20261130.sql)')
  /** 이번에 만든 customers 줄. 실패하면 거꾸로 지운다. */
  const made: number[] = []
  const rollback = async () => {
    for (const id of [...made].reverse()) await sb.from('customers').delete().eq('customer_id', id)
  }
  const fail = async (msg: string): Promise<CreateResult> => {
    await rollback()
    return { ok: false, error: msg }
  }

  let companyId = f.companyId
  if (companyId == null && f.newCompany) {
    const { data, error } = await sb.from('customers').insert({
      company_name: f.newCompany.companyName.trim(),
      name_en: f.newCompany.nameEn.trim() || null,
      is_parent: true,
      is_agency: f.newCompany.isAgency,
      phone: f.newCompany.phone.trim() || null,
    }).select('customer_id').single()
    if (error || !data) return fail(error?.message || '회사를 만들지 못했습니다')
    companyId = Number(data.customer_id)
    made.push(companyId)
  }

  let siteId = f.siteId
  if (siteId == null) {
    const siteName = (f.newCompany?.siteName ?? f.newSiteName ?? '').trim()
    if (!siteName) return fail('사업장명이 없습니다')
    const companyName = (f.newCompany?.companyName ?? '').trim()
    const { data, error } = await sb.from('customers').insert({
      company_name: [companyName, siteName].filter(Boolean).join(' '),
      site_name: siteName,
      parent_customer_id: companyId,
      is_parent: false,
      is_agency: false,
      phone: (f.newCompany?.sitePhone ?? f.newSitePhone ?? '').trim() || null,
      address: (f.newCompany?.siteAddress ?? f.newSiteAddress ?? '').trim() || null,
    }).select('customer_id').single()
    if (error || !data) return fail(error?.message || '사업장을 만들지 못했습니다')
    siteId = Number(data.customer_id)
    made.push(siteId)
  }

  // 칸이 아직 없으면 **없는 칸만** 빼고 다시 쓴다 — 포캐스트 자체는 만들어진다.
  const put = (row: Record<string, unknown>) => sb.from('sales_opportunities')
    .insert(row).select('opportunity_id').single()
  let { data: opp, error: oppErr } = await put({ ...baseRow(f, siteId), ...extraRow(f), ...businessRow(f) })
  if (oppErr && columnMissing(oppErr)) {
    console.warn('[opportunityCreate] 사업 칸이 아직 없다 — 그 칸을 빼고 담는다')
    ;({ data: opp, error: oppErr } = await put({ ...baseRow(f, siteId), ...extraRow(f) }))
  }
  if (oppErr && columnMissing(oppErr)) {
    console.warn('[opportunityCreate] 출처·요청 내용 칸이 아직 없다 — 그 넷을 빼고 담는다')
    ;({ data: opp, error: oppErr } = await put(baseRow(f, siteId)))
  }
  if (oppErr || !opp) return fail(oppErr?.message || '포캐스트를 만들지 못했습니다')

  const opportunityId = Number(opp.opportunity_id)
  await linkContacts(sb, opportunityId, f.contactIds)
  await attachNewContacts(sb, opportunityId, siteId, f.newContacts)
  return { ok: true, opportunityId, customerId: siteId, via: 'steps' }
}

/** 만들어진 건의 사업장 — RPC 로 간 길에서 새 사업장 id 를 알아야 할 때만 쓴다. */
async function siteOf(sb: SupabaseClient, opportunityId: number): Promise<number | null> {
  const { data } = await sb.from('sales_opportunities')
    .select('customer_id').eq('opportunity_id', opportunityId).maybeSingle()
  const id = data?.customer_id
  return id != null ? Number(id) : null
}

/**
 * 담당자를 건에 **잇는다**. 이음표가 아직 없어도(42P01) 포캐스트는 이미 만들어졌다 —
 * 되돌리지 않고 로그만 남기고 넘어간다.
 */
async function linkContacts(sb: SupabaseClient, opportunityId: number, ids: readonly number[]): Promise<void> {
  if (ids.length === 0) return
  const { error } = await sb.from('opportunity_contacts')
    .insert(ids.map(contact_id => ({ opportunity_id: opportunityId, contact_id })))
  if (error) console.warn('[opportunityCreate] 고객 담당자를 잇지 못했다', error.code)
}

/** 그 자리에서 적은 담당자를 사업장에 만들고 건에 잇는다. */
async function attachNewContacts(
  sb: SupabaseClient,
  opportunityId: number,
  siteId: number | null,
  rows: readonly NewContactInput[] | undefined,
): Promise<void> {
  const fresh = (rows ?? []).filter(c => c.name.trim())
  if (fresh.length === 0 || siteId == null) return
  /**
   * 담기는 **라우트 한 곳**이다(/api/customer-change 의 contact-add, 2026-12-04 2절 ③).
   * 라우트는 한 번에 한 사람이라 사람 수만큼 부른다 — 그 자리에서 적는 사람은 보통
   * 한둘이다. 한 사람이 실패해도 **나머지는 잇는다**(포캐스트는 이미 만들어졌다).
   */
  const made: number[] = []
  for (const c of fresh) {
    const r = await customerChange({
      action: 'contact-add',
      customerId: siteId,
      patch: contactPatch({ name: c.name, position: c.position, department: c.department, mobile: c.mobile }),
    })
    if (!r.ok) { console.warn('[opportunityCreate] 담당자를 만들지 못했다', r.error); continue }
    const id = Number((r.data as { contact_id?: number }).contact_id)
    if (Number.isInteger(id)) made.push(id)
  }
  await linkContacts(sb, opportunityId, made)
}

/**
 * 사업을 고르지 않았을 때 **한 줄 알리는 말** — 막지는 않는다 (2026-12-03).
 *
 * `sales_opportunities.business` 가 **38건 전부 null** 이었다
 * (docs/analytics-data-20261203.md). 그 칸은 사업(20/80)별 분석의 밑값이다.
 * 품목 이름으로 짐작해 채우는 자리라(lib/forecastBusiness 의 guessBusiness) 짐작이
 * 안 된 건까지 저장을 막으면 사람이 아무거나 골라 통계를 더 망친다 — 그래서 안내만 한다.
 */
export const BUSINESS_HINT = '사업(20/80)을 고르지 않았습니다 — 분석에서 빠집니다'
