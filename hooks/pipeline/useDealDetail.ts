'use client'

/**
 * 포캐스트 **상세 모달이 쓰는 것들** — 여는 일과 그 건에만 필요한 조회·쓰기 (2026-11-30).
 *
 * 왜 훅인가 — 모달 하나가 여섯 곳을 더 읽는다(단계 이력 · 예정 · 활동 종류 · 메모 칸
 * 유무 · 출처 리드 · 고객 담당자). 그 여섯을 화면 파일에 풀어 두면 `app/pipeline/page.tsx`
 * 가 또 길어지고, 같은 모달을 다른 화면에서 열 때 그 조회를 다시 적게 된다.
 * **여는 쪽은 open(o) 하나만** 안다.
 *
 * 읽기는 브라우저에서 바로 한다(이 저장소의 읽기 규칙 그대로). **할 일 쓰기만** 라우트를
 * 지난다(/api/task) — 그 표는 처음부터 그렇게 만들었다.
 */

import { useCallback, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useToast } from '@/components/common/Toast'
import { fetchStageHistories, type StageHistoryRow } from '@/lib/opportunityStageHistory'
import { logCustomerEvent } from '@/lib/customerEventLog'
import { useActivityTypes, activityTypeLabels } from '@/lib/activityTypes'
import { todayKST } from '@/lib/date'
import { isPlanDate, planToActivity, type DealPlan } from '@/lib/dealPlan'
import type { DealContact, DealField, DealLead } from '@/components/forecast/DealDetailModal'
import type { SalesOpportunity } from '@/components/customer/types'

/** 그 칸이 아직 없다(42703 / PGRST204). */
const columnMissing = (e: { code?: string | null } | null | undefined): boolean =>
  e?.code === '42703' || e?.code === 'PGRST204'

/** 메모·종류를 담는 칸 — 둘이 같은 SQL 로 생기므로 하나로 센다. */
const SCHEMA_FIELDS: readonly DealField[] = ['memo', 'kind']

export function useDealDetail({ engineerId, reload }: {
  engineerId: number | null
  /** 저장한 뒤 목록을 다시 읽는다(열린 모달의 값도 그 길로 새로 온다). */
  reload: () => Promise<boolean>
}) {
  const supabase = createClient()
  const toast = useToast()
  const types = useActivityTypes()

  /** 열린 건의 번호. null 이면 모달이 닫혀 있다. */
  const [openId, setOpenId] = useState<number | null>(null)
  const [stages, setStages] = useState<StageHistoryRow[]>([])
  const [plans, setPlans] = useState<DealPlan[]>([])
  const [lead, setLead] = useState<DealLead | null>(null)
  const [contacts, setContacts] = useState<DealContact[]>([])
  const [busy, setBusy] = useState(false)
  /**
   * 메모·종류 칸이 DB 에 있나. **모르는 동안은 있다고 본다** — 없다고 두면 칸이 있는
   * DB 에서도 처음 한 번은 읽기 전용으로 보인다. 저장이 42703 으로 떨어지면 그때 끈다.
   */
  const [hasMemoColumn, setHasMemoColumn] = useState(true)
  /**
   * 사업 칸이 있는가(db/opportunity_business_20261202.sql) — **모르면 있다고 본다**.
   * 한 번 42703 을 만나면 그 사실을 기억해 그 줄을 세우지 않는다.
   */
  const [hasBusinessColumn, setHasBusinessColumn] = useState(true)

  const loadPlans = useCallback(async (id: number) => {
    try {
      const res = await fetch('/api/task', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list', ref_type: 'forecast', ref_id: id }),
      })
      const json = await res.json().catch(() => ({}))
      // 표가 아직 없으면(503 schema) 빈 목록이다 — 「예정」 구역만 비고 나머지는 선다.
      setPlans(res.ok && Array.isArray(json?.rows) ? (json.rows as DealPlan[]) : [])
    } catch {
      setPlans([])
    }
  }, [])

  /**
   * 「출처」와 「고객 담당자」.
   *
   * 출처는 **리드 쪽이 포캐스트를 가리킨다**(`leads.converted_opportunity_id`) —
   * 포캐스트에는 리드를 가리키는 칸이 없다. 그래서 거꾸로 찾는다.
   * 대리점은 리드가 **이름(글자)** 으로만 들고 있어, 그 이름의 대리점 줄을 한 번 더 찾는다.
   * 못 찾으면 글자만 선다(링크가 없을 뿐 카드는 그대로다).
   */
  const loadAround = useCallback(async (opportunityId: number, customerId: number) => {
    const [{ data: leadRow }, { data: contactRows }] = await Promise.all([
      supabase.from('leads')
        .select('lead_id, lead_no, created_at, partner_company, partner_name, partner_contact, request_note')
        .eq('converted_opportunity_id', opportunityId)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase.from('contacts')
        .select('contact_id, name, position, department, mobile, phone')
        .eq('customer_id', customerId).is('deleted_at', null)
        .order('contact_id', { ascending: true }),
    ])
    setContacts((contactRows ?? []) as DealContact[])
    if (!leadRow) { setLead(null); return }
    const name = (leadRow.partner_company ?? '').trim()
    let agencyId: number | null = null
    if (name) {
      const { data: ag } = await supabase.from('customers')
        .select('customer_id').eq('is_agency', true).eq('company_name', name)
        .is('deleted_at', null).limit(1).maybeSingle()
      agencyId = ag?.customer_id != null ? Number(ag.customer_id) : null
    }
    setLead({ ...(leadRow as DealLead), agency_customer_id: agencyId })
  }, [supabase])

  const loadDetail = useCallback(async (o: SalesOpportunity) => {
    const [hist] = await Promise.all([
      fetchStageHistories(supabase, [o.opportunity_id]),
      loadPlans(o.opportunity_id),
      loadAround(o.opportunity_id, o.customer_id),
    ])
    setStages(hist.get(o.opportunity_id) ?? [])
  }, [supabase, loadPlans, loadAround])

  /**
   * 연다 — **읽는 일도 여기서 시작한다.**
   *
   * effect 로 「openId 가 바뀌면 읽는다」를 걸지 않는다. 그 꼴이면 상태를 바꾼 렌더가
   * 한 번 돌고 effect 가 또 상태를 바꿔 한 번 더 돈다(eslint set-state-in-effect).
   * 여는 것은 **사람이 누른 일**이라 그 자리에서 함께 하면 된다.
   */
  const open = (o: SalesOpportunity) => {
    setOpenId(o.opportunity_id)
    void loadDetail(o)
  }
  /** 닫으면 들고 있던 것도 버린다 — 다음에 열 건이 앞 건 것으로 한 번 깜빡이지 않게. */
  const close = () => { setOpenId(null); setStages([]); setPlans([]); setLead(null); setContacts([]) }

  /**
   * 칸 하나를 저장한다 — 창에 저장 버튼이 없으므로 **이것이 저장이다**.
   *
   * 메모·종류는 칸이 아직 없을 수 있다. 42703 을 만나면 **그 사실을 기억해**(hasMemoColumn)
   * 다음부터 그 둘을 읽기 전용으로 세우고, 사람에게는 무엇을 적용해야 하는지 알린다.
   */
  const patch = async (o: SalesOpportunity, field: DealField, value: string | number | null): Promise<boolean> => {
    setBusy(true)
    const body: Record<string, unknown> = { [field]: value, updated_at: new Date().toISOString() }
    const { error } = await supabase.from('sales_opportunities').update(body).eq('opportunity_id', o.opportunity_id)
    setBusy(false)
    if (error) {
      // 사업 칸이 아직 없다 — 그 줄을 접고 무엇을 적용해야 하는지 알린다(2026-12-02).
      if (columnMissing(error) && field === 'business') {
        setHasBusinessColumn(false)
        toast.error('사업 칸이 아직 없습니다 — db/opportunity_business_20261202.sql 을 먼저 적용해주세요')
        return false
      }
      if (columnMissing(error) && SCHEMA_FIELDS.includes(field)) {
        setHasMemoColumn(false)
        toast.error('메모·종류 칸이 아직 없습니다 — db/opportunity_memo_20261130.sql 을 먼저 적용해주세요')
        return false
      }
      console.error('[dealDetail] patch failed', { field, error })
      toast.error(error.message || '저장하지 못했습니다')
      return false
    }
    await reload()
    return true
  }

  /**
   * **닫은 건을 다시 연다** (2026-12-02).
   *
   * 종료·실주로 닫힌 건이 잘못 닫히는 일이 있다(실주 눌렀다가 되살아난 건, 수주로
   * 닫았는데 발주가 미뤄진 건). 전에는 되돌릴 길이 화면에 없어 Kevin 이 손으로 고쳤다.
   *
   * 되돌리는 것 셋 —
   *   ① 닫은 자국(closed_at · lost_at)을 비운다.
   *   ② **종료 사유**(lost_reason · lost_note · competitor)를 비운다 — 열린 건에
   *     사유가 남아 있으면 다음 사람이 「이건 실주인가」를 매번 되묻는다.
   *   ③ 단계를 **닫기 전으로** 되돌린다. 단계 이력의 마지막 옮김에서 from 을 읽고,
   *     이력이 없으면 「협상」으로 둔다(수주·실주 바로 앞 단계다).
   * 그리고 **사건 한 줄**을 남긴다 — 끝난 줄이 왜 되살아났는지 남아야 한다.
   *
   * 사유 칸이 아직 없는 DB 에서는(42703) 그 칸들을 빼고 한 번 더 쓴다.
   */
  const reopen = async (o: SalesOpportunity): Promise<boolean> => {
    setBusy(true)
    // 닫기 전 단계 — 마지막으로 **수주·실주로 옮긴** 줄의 from 이다.
    const closing = [...stages].reverse().find(s => ['수주', '실주'].includes(String(s.to_stage ?? '').trim()))
    const back = String(closing?.from_stage ?? '').trim() || '협상'
    const base = { closed_at: null, lost_at: null, stage: back, updated_at: new Date().toISOString() }
    const why = { lost_reason: null, lost_note: null, competitor: null }
    const put = (body: Record<string, unknown>) => supabase.from('sales_opportunities')
      .update(body).eq('opportunity_id', o.opportunity_id)
    let { error } = await put({ ...base, ...why })
    if (error && columnMissing(error)) {
      console.warn('[dealDetail] 종료 사유 칸이 아직 없다 — 그 칸들을 빼고 다시 연다')
      ;({ error } = await put(base))
    }
    setBusy(false)
    if (error) {
      console.error('[dealDetail] reopen failed', error)
      toast.error(error.message || '다시 열지 못했습니다')
      return false
    }
    // 자국 — 실패해도 다시 연 일은 되돌리지 않는다(기록이 일을 막지 않는다).
    void logCustomerEvent({
      customerId: Number(o.customer_id ?? 0),
      type: 'forecast_reopened',
      payload: { title: o.title ?? null, to_stage: back, reason: '닫은 건을 다시 열었습니다' },
    })
    await reload()
    return true
  }

  /** 활동 한 줄을 담는다. */
  /**
   * 활동 한 줄을 담는다.
   * `who` — Composer 의 담당 드롭다운이 고른 사람(2026-12-02). 비면 **나**다.
   */
  const addActivity = async (o: SalesOpportunity, activityType: string, content: string, when: string, who?: number | null): Promise<boolean> => {
    const mine = who ?? engineerId
    if (!mine) { toast.error('사용자 정보를 불러오는 중입니다'); return false }
    const { error } = await supabase.from('sales_activities').insert({
      opportunity_id: o.opportunity_id,
      customer_id: o.customer_id,
      engineer_id: mine,
      activity_date: when,
      activity_type: activityType,
      content: content.trim(),
    })
    if (error) {
      console.error('[dealDetail] add activity failed', error)
      toast.error(error.message || '활동을 담지 못했습니다')
      return false
    }
    return true
  }

  /**
   * 한 줄 적기 — **날짜 하나로 갈린다**(lib/dealPlan.ts).
   *   오늘 이후 → 예정(tasks)     오늘·이전 → 활동(sales_activities)
   *
   * 예정에는 종류를 함께 담는다. 그 칸이 아직 없으면 **종류만 빼고 다시 담는다** —
   * 적은 줄을 잃는 것보다 낫다(db/tasks_kind_20261130.sql).
   */
  const addRecord = async (o: SalesOpportunity, activityType: string, content: string, when: string, who?: number | null): Promise<boolean> => {
    const text = content.trim()
    if (!text) return false
    setBusy(true)
    try {
      if (!isPlanDate(when, todayKST())) {
        const ok = await addActivity(o, activityType, text, when, who)
        if (ok) await reload()
        return ok
      }
      const post = (body: Record<string, unknown>) => fetch('/api/task', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const base = {
        action: 'create', title: text, due_date: when,
        kind: 'forecast', ref_type: 'forecast', ref_id: o.opportunity_id,
        // 할 일도 **고른 담당**에게 붙는다(비면 나다).
        engineer_id: who ?? engineerId,
      }
      let res = await post({ ...base, activity_type: activityType })
      if (!res.ok) {
        // 칸이 아직 없으면 라우트가 걸러 내거나 DB 가 42703 을 돌려준다 — 둘 다 **종류만 빼고** 다시.
        console.warn('[dealDetail] 예정에 종류를 담지 못했다 — 종류를 빼고 다시 담는다')
        res = await post(base)
      }
      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        toast.error(json?.error ?? '예정을 담지 못했습니다')
        return false
      }
      await loadPlans(o.opportunity_id)
      return true
    } finally {
      setBusy(false)
    }
  }

  /**
   * 예정을 체크 — **한 번의 처리로 둘을 묶는다.**
   *   ① 같은 종류·내용으로 **오늘** 활동을 남기고
   *   ② 그 할 일을 끝낸다(기존 완료 처리 그대로).
   * 활동이 실패하면 할 일을 끝내지 않는다 — 「한 일」이 어디에도 없는 채로 사라지면 안 된다.
   */
  const checkPlan = async (o: SalesOpportunity, plan: DealPlan): Promise<boolean> => {
    setBusy(true)
    try {
      const today = todayKST()
      const fallback = activityTypeLabels(types)[0] ?? '방문 미팅'
      const a = planToActivity(plan, today, fallback)
      const ok = await addActivity(o, a.activity_type, a.content, a.activity_date)
      if (!ok) return false
      const res = await fetch('/api/task', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'done', task_id: plan.task_id, done: true }),
      })
      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        toast.error(json?.error ?? '할 일을 끝내지 못했습니다')
        return false
      }
      await loadPlans(o.opportunity_id)
      await reload()
      return true
    } finally {
      setBusy(false)
    }
  }

  return {
    openId, open, close,
    stages, plans, lead, contacts, busy, hasMemoColumn, hasBusinessColumn,
    activityTypes: activityTypeLabels(types),
    patch, addRecord, checkPlan, reopen,
    /** 담당자를 더한 뒤 그 카드만 다시 읽는다. */
    refreshAround: (opportunityId: number, customerId: number) => { void loadAround(opportunityId, customerId) },
  }
}
