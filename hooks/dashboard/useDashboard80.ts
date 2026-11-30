'use client'

// 80 대시보드의 데이터.
// 화면 전체를 한 번에 읽지 않고, 위젯이 쓰는 범위만 좁혀서 각각 조회한다.
//   · 이번 달 지표 — 기간·상태를 쿼리에서 걸러 건수는 count(head)로만 받는다
//   · 영업기회   — 진행 중인 것만. 담당자 이름은 임베딩으로 함께 받아 추가 조회를 만들지 않는다
//   · 활동       — 정체 판정에 쓰는 날짜 두 컬럼만. 모달에 보여줄 내용은 열 때 그 기회 것만 따로 읽는다
// 홀딩은 기존 useHoldingList 를 그대로 쓴다(같은 데이터를 두 번 읽지 않기 위해).

import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useToast } from '@/components/common/Toast'
import { isClosed } from '@/components/customer/opportunity'
import { deviceLabel, elapsedDays, isHoldingDeviceDisposed } from '@/components/customer/holding'
import { INSTALL_SERVICE_TYPE, prepSummary, type PrepSummary } from '@/lib/installPrep'
import { countedVisitEnd } from '@/lib/serviceVisit'
import { todayKST, daysBetween, nowKSTParts, nowHmKST } from '@/lib/date'
import { SERVICE_TYPES } from '@/components/activity/ActivityCard'
import { loadActivityTypes } from '@/lib/activityTypes'
import { PENDING_STATUS, quoteExpiry } from '@/lib/quoteStatus'
import { expiryBase } from '@/lib/quoteRevive'
import type { Holding, InstallPrep, SalesActivity, SalesOpportunity } from '@/components/customer/types'

export const STALE_DAYS = 30

// 마감 임박의 급함을 경과일수와 같은 축에 놓기 위한 기준(일).
// 오늘 마감이면 DUE_SCALE, 30일 남았으면 0, 지난 건은 DUE_SCALE 을 넘는다.
const DUE_SCALE = 30

export type MonthStats = {
  quoteCount: number      // 이번 달 작성된 견적
  wonCount: number        // 이번 달 발주서가 등록된 건(= 수주)
  revenue: number         // 이번 달 매출완료된 건의 공급가 합
}

/** 이번 달 활동 — 총 건수와 유형별 건수. 유형 목록은 입력 화면이 쓰는 상수를 그대로 따른다. */
export type ActivityStats = {
  total: number
  byType: { type: string; count: number }[]
}

/** 유효기간이 다가오는 견적 한 줄. */
export type ExpiringQuote = {
  quoteId: number
  quoteNumber: string
  quoteDate: string
  companyName: string
  expiry: string      // 만료일 YYYY-MM-DD
  daysLeft: number    // 음수면 이미 지난 것
}

// 견적 유효기간이 걸리는 상태 — 고객 회신을 기다리는 "견적중" 뿐이다.
// 발주 이후(발주(주문 대기)·주문완료·세금계산서 요청·매출완료)는 이미 물건이 움직였고,
// 수주는 고객이 받아들인 뒤, 수리중은 국내수리가 진행 중, 실패·취소요청·보류는 멈춘 건이라
// 어느 쪽도 "1개월 안에 답을 받아야 하는" 상태가 아니다.
// 만료 판정은 lib/quoteStatus.ts 의 quoteExpiry 를 쓴다 — 자동 실주·홈 목록과 같은 기준이다.
const EXPIRY_TARGET_STATUS = PENDING_STATUS
/** 유효기간 줄이 읽는 칸. 되돌린 날(revived_at)은 **칸이 있을 때만** 덧붙인다. */
const EXPIRY_COLUMNS = 'quote_id, quote_number, quote_date, customers!quotes_customer_id_fkey(company_name)'

/** 다가오는 일정 한 칸 — 오늘 이후의 방문 예정. */
export type UpcomingVisit = {
  serviceId: number
  visitDate: string      // YYYY-MM-DD
  company: string
  device: string         // 장비명(없으면 장비 미지정)
  serviceType: string    // 서비스 유형(없으면 유형 미정)
  owner: string          // 담당자(visitor 스냅샷)
  daysLeft: number       // 오늘로부터 남은 날 (0 이상 — 0 이면 오늘 방문)
  /** 신규설치 예정 건의 설치 준비 상태. 그 밖의 유형에는 없다. */
  prep?: PrepSummary
}

/**
 * 예정 건의 설치 준비 상태를 한 번에 읽는다(service_id 목록 하나로).
 * 실패해도 대시보드는 그대로 뜬다 — 요약 줄만 빠진다.
 */
async function loadInstallPrep(serviceIds: number[]): Promise<Map<number, InstallPrep[]>> {
  const map = new Map<number, InstallPrep[]>()
  if (serviceIds.length === 0) return map
  try {
    const res = await fetch(`/api/install-prep?serviceIds=${serviceIds.join(',')}`)
    const json = await res.json().catch(() => null)
    if (!res.ok) { console.error('[dashboard80] install prep failed', json); return map }
    for (const row of (json?.items ?? []) as InstallPrep[]) {
      const list = map.get(row.service_id) ?? []
      list.push(row)
      map.set(row.service_id, list)
    }
  } catch (e) {
    console.error('[dashboard80] install prep failed', e)
  }
  return map
}

export type UrgentKind = '홀딩' | '정체' | '마감'

/** '지금 챙길 것' 한 줄. 세 종류를 한 목록에 섞기 위한 공통 모양. */
export type UrgentItem = {
  kind: UrgentKind
  key: string
  company: string
  title: string           // 장비명 또는 기회 제목
  /** 제목 옆 뱃지 — 홀딩이 **폐기된 장비**를 가리킬 때 「폐기」. 그 밖에는 비운다. */
  titleBadge?: string
  owner: string           // 담당자
  status: string          // '45일째' / '32일 무활동' / '이번 달 마감'
  score: number           // 클수록 급하다(아래 주석 참조)
  holding?: Holding
  opportunity?: SalesOpportunity
}

const pad = (n: number) => String(n).padStart(2, '0')
// 오늘 날짜·날짜 차이는 lib/date.ts 의 todayKST · daysBetween 을 쓴다(화면·서버 공용, 한국 기준).
// 그 달의 시작일과 다음 달 시작일 ('YYYY-MM-DD'). 범위는 [start, end) 로 쓴다.
// 연·월(1~12)을 받는다 — Date 를 받으면 브라우저 시간대에 끌려간다.
function monthRange(y: number, m: number) {
  const start = `${y}-${pad(m)}-01`
  const n = new Date(Date.UTC(y, m, 1))
  const end = `${n.getUTCFullYear()}-${pad(n.getUTCMonth() + 1)}-01`
  return { start, end }
}

const emptyStats = (): MonthStats => ({ quoteCount: 0, wonCount: 0, revenue: 0 })
const emptyActivity = (types: readonly string[]): ActivityStats => ({
  total: 0, byType: types.map(type => ({ type, count: 0 })),
})


/**
 * 홀딩 · 정체 기회 · 마감 임박을 한 목록으로 합친다(순수 함수).
 *
 * 급한 순 기준 — 세 종류의 시간 축이 달라서 "얼마나 방치/초과됐는가(일)"로 환산해 한 줄에 세운다.
 *   · 홀딩   : 시작일로부터 경과일수          (45일째 → 45)
 *   · 정체   : 마지막 활동일로부터 경과일수    (32일 무활동 → 32)
 *   · 마감   : DUE_SCALE - 남은 일수          (오늘 마감 → 30, D-3 → 27, 5일 지남 → 35)
 * 값이 같으면 홀딩 → 마감 → 정체 순으로 둔다(손이 더 많이 가는 것부터).
 */
export function buildUrgentItems(args: {
  holdings: Holding[]
  opportunities: SalesOpportunity[]
  lastActivityByOpp: Map<number, string>
  today?: string
}): UrgentItem[] {
  const { holdings, opportunities, lastActivityByOpp } = args
  const today = args.today ?? todayKST()
  // 이번 달 말일 — 한국 기준. (UTC 자정으로 잡아 말일 숫자만 뽑는다)
  const monthEnd = (() => {
    const { y, m } = nowKSTParts()
    const last = new Date(Date.UTC(y, m, 0))
    return `${y}-${pad(m)}-${pad(last.getUTCDate())}`
  })()

  const items: UrgentItem[] = []

  for (const h of holdings) {
    if (h.resolved_at) continue
    const days = elapsedDays(h)
    items.push({
      kind: '홀딩',
      key: `holding-${h.holding_id}`,
      company: h.customers?.company_name ?? '-',
      title: deviceLabel(h),
      // 폐기된 장비를 가리키는 홀딩도 그대로 센다 — 장비를 뺐어도 홀딩은 아직 안 풀렸다.
      titleBadge: isHoldingDeviceDisposed(h) ? '폐기' : undefined,
      owner: h.engineers?.name ?? '-',
      status: `${days}일째`,
      score: days,
      holding: h,
    })
  }

  for (const o of opportunities) {
    if (isClosed(o)) continue
    const company = o.customers?.company_name ?? '-'
    const owner = o.engineers?.name ?? '-'

    // 정체 — 마지막 활동(없으면 등록일)로부터 STALE_DAYS 이상
    const base = lastActivityByOpp.get(o.opportunity_id) ?? o.created_at.slice(0, 10)
    const idle = daysBetween(base, today)
    if (idle >= STALE_DAYS) {
      items.push({
        kind: '정체', key: `stale-${o.opportunity_id}`, company, title: o.title, owner,
        status: `${idle}일 무활동`, score: idle, opportunity: o,
      })
    }

    // 마감 임박 — expected_close 가 이번 달 말일 이내(지난 것 포함)
    if (o.expected_close && o.expected_close <= monthEnd) {
      const left = daysBetween(today, o.expected_close)
      items.push({
        kind: '마감', key: `due-${o.opportunity_id}`, company, title: o.title, owner,
        status: left < 0 ? `마감 ${-left}일 지남` : left === 0 ? '오늘 마감' : `마감 ${left}일 남음`,
        score: DUE_SCALE - left, opportunity: o,
      })
    }
  }

  const kindRank: Record<UrgentKind, number> = { '홀딩': 0, '마감': 1, '정체': 2 }
  return items.sort((a, b) =>
    b.score - a.score || kindRank[a.kind] - kindRank[b.kind] || a.key.localeCompare(b.key)
  )
}

export function useDashboard80() {
  const supabase = createClient()
  const toast = useToast()

  const [thisMonth, setThisMonth] = useState<MonthStats>(emptyStats)
  const [lastMonth, setLastMonth] = useState<MonthStats>(emptyStats)
  const [opportunities, setOpportunities] = useState<SalesOpportunity[]>([])
  const [lastActivityByOpp, setLastActivityByOpp] = useState<Map<number, string>>(new Map())
  const [oppActivities, setOppActivities] = useState<SalesActivity[]>([])
  // 영업 종류는 표가 정본이라 처음에는 빈 목록이다(조회가 끝나면 채워진다 — lib/activityTypes.ts).
  const [salesActivity, setSalesActivity] = useState<ActivityStats>(() => emptyActivity([]))
  const [serviceActivity, setServiceActivity] = useState<ActivityStats>(() => emptyActivity(SERVICE_TYPES))
  const [expiringQuotes, setExpiringQuotes] = useState<ExpiringQuote[]>([])
  const [upcomingVisits, setUpcomingVisits] = useState<UpcomingVisit[]>([])
  const [loading, setLoading] = useState(true)
  const alive = useRef(true)

  // 한 달 치 지표. 건수는 head+count 라 행을 받아오지 않는다.
  const loadMonth = async (range: { start: string; end: string }): Promise<MonthStats> => {
    const [quoteRes, wonRes, revenueRes] = await Promise.all([
      // 작성 기준
      supabase.from('quotes').select('quote_id', { count: 'exact', head: true })
        .gte('quote_date', range.start).lt('quote_date', range.end),
      // 수주 기준 — 발주서가 등록된 시점(견적중 → 발주(주문 대기))
      supabase.from('quotes').select('quote_id', { count: 'exact', head: true })
        .gte('purchase_order_at', range.start).lt('purchase_order_at', range.end),
      // 매출 기준 — 세금계산서 발행이 끝난 시점(→ 매출완료)
      supabase.from('quotes').select('total_supply')
        .eq('status', '매출완료')
        .gte('tax_invoice_completed_at', range.start).lt('tax_invoice_completed_at', range.end),
    ])
    const err = quoteRes.error || wonRes.error || revenueRes.error
    if (err) { console.error('[dashboard80] month stats failed', err); throw err }
    return {
      quoteCount: quoteRes.count ?? 0,
      wonCount: wonRes.count ?? 0,
      revenue: (revenueRes.data ?? []).reduce((s, q) => s + (q.total_supply ?? 0), 0),
    }
  }

  // 이번 달 활동 — 유형 컬럼만 읽어 화면에서 센다(집계 함수를 새로 만들지 않는다).
  // 유형 목록은 입력 화면이 쓰는 상수를 그대로 쓰므로 0건인 유형도 자리를 지킨다.
  const countByType = (rows: { type: string | null }[], types: readonly string[]): ActivityStats => {
    const m = new Map<string, number>()
    for (const r of rows) if (r.type) m.set(r.type, (m.get(r.type) ?? 0) + 1)
    return {
      total: rows.length,
      byType: types.map(type => ({ type, count: m.get(type) ?? 0 })),
    }
  }

  // 반환값 = 조회 성공 여부(모달 저장 후 성공 안내를 띄울지 판단하는 데 쓴다).
  const load = async (): Promise<boolean> => {
    setLoading(true)
    // 이번 달·지난달 모두 한국 기준.
    const { y: nowY, m: nowM } = nowKSTParts()
    const prev = new Date(Date.UTC(nowY, nowM - 2, 1))
    try {
      const range = monthRange(nowY, nowM)
      const upcomingFrom = todayKST()
      const [cur, before, oppRes, salesRes, serviceRes, expiryRes, upcomingRes] = await Promise.all([
        loadMonth(range),
        loadMonth(monthRange(prev.getUTCFullYear(), prev.getUTCMonth() + 1)),
        // 진행 중인 기회만 (종료·실주 제외). 담당자 이름과 **묶인 활동의 날짜**를 함께 받는다 —
        // 정체 판정(마지막 활동일)에 쓴다. 예전에는 기회를 받은 **뒤에** 그 id 로 활동을 다시
        // 읽어, 이 화면의 유일한 직렬 조회였다(사슬 한 단 + 요청 하나).
        // ⚠ engineers 임베드에 **FK 이름을 박는다**(2026-11-30).
        //   sales_opportunities 에 created_by 가 생기면서 engineers 로 가는 길이 둘이 됐고
        //   (engineer_id = 담당 · created_by = 만든 사람), 그냥 engineers(…) 로 쓰면
        //   PostgREST 가 PGRST201 로 **조회 전체를 거절**한다 — 화면이 통째로 빈다.
        //   만든 사람이 필요하면 creator:engineers!sales_opportunities_created_by_fkey(…) 로 따로 받는다.
        supabase.from('sales_opportunities')
          // ⚠ customers 임베드에도 **FK 이름을 박는다**(2026-11-30, 두 번째).
          //   db/opportunity_create_rpc_20261130.sql 이 partner_id → customers 를 더하면서
          //   sales_opportunities → customers 길이 **둘**이 됐다(customer_id = 사업장 ·
          //   partner_id = 대리점). 그냥 customers(…) 로 쓰면 PGRST201 로 조회 전체가
          //   거절된다. 대리점 쪽이 필요하면 partner:customers!sales_opportunities_partner_id_fkey(…).
          .select('*, customers!sales_opportunities_customer_id_fkey(company_name), engineers!sales_opportunities_engineer_id_fkey(name, position), sales_activities(activity_date)')
          .is('closed_at', null).neq('stage', '실주'),
        // 이번 달 영업 활동 — 유형만
        supabase.from('sales_activities').select('activity_type')
          .gte('activity_date', range.start).lt('activity_date', range.end),
        // 이번 달 C/S 활동 — 유형만.
        // 방문 예정으로 미리 써 둔 기록은 빼고 센다(오늘까지) — 신규 설치 준비 때문에
        // 예정 등록이 늘면서, 상한이 없으면 이달 건수가 부풀어 오른다.
        supabase.from('service_history').select('service_type')
          .gte('visit_date', range.start).lt('visit_date', range.end)
          .lte('visit_date', countedVisitEnd(range.end)),
        // 유효기간이 걸리는 견적(견적중)만. 업체명은 두 FK 를 구분해 임베딩한다.
        supabase.from('quotes')
          .select(`${EXPIRY_COLUMNS}, revived_at`)
          .eq('status', EXPIRY_TARGET_STATUS),
        // 다가오는 일정 — 오늘 것부터. gte 라서 당일 방문도 남는다
        // (레포트를 미리 쓰는 이유가 잊지 않으려는 것인데, 정작 당일에 목록에서 사라졌었다).
        // 지난 날짜는 그대로 빠지고, 기간 상한은 두지 않는다 —
        // 예정 건은 몇 건뿐이라 전부 받아 헤더 건수까지 정확히 낸다.
        supabase.from('service_history')
          .select('service_id, visit_date, start_time, service_type, visitor, customers(company_name), devices(device_name, device_name2)')
          .gte('visit_date', upcomingFrom)
          .order('visit_date').order('service_id'),
      ])
      if (!alive.current) return false
      if (oppRes.error) {
        console.error('[dashboard80] opportunities failed', oppRes.error)
        toast.error(`포캐스트를 불러오지 못했습니다 (${oppRes.error.code || oppRes.error.message})`)
      }
      const opps = (oppRes.data as SalesOpportunity[]) ?? []

      // 정체 판정용 — 위 조회가 함께 받아 온 활동 날짜에서 **가장 늦은 것**을 고른다.
      type WithActs = SalesOpportunity & { sales_activities?: { activity_date: string | null }[] | null }
      const map = new Map<number, string>()
      for (const o of opps as WithActs[]) {
        for (const a of o.sales_activities ?? []) {
          if (!a.activity_date) continue
          const prevDate = map.get(o.opportunity_id)
          if (!prevDate || a.activity_date > prevDate) map.set(o.opportunity_id, a.activity_date)
        }
      }
      if (!alive.current) return false

      if (salesRes.error) console.error('[dashboard80] sales activity failed', salesRes.error)
      if (serviceRes.error) console.error('[dashboard80] service activity failed', serviceRes.error)
      // 사람이 고르는 종류만 기본 줄로 세운다(system 인 「리드 등록」은 자료가 있을 때만 붙는다).
      const salesLabels = (await loadActivityTypes()).filter(t => !t.is_system).map(t => t.label)
      if (!alive.current) return false
      setSalesActivity(countByType(
        ((salesRes.data ?? []) as { activity_type: string | null }[]).map(r => ({ type: r.activity_type })),
        salesLabels,
      ))
      setServiceActivity(countByType(
        ((serviceRes.data ?? []) as { service_type: string | null }[]).map(r => ({ type: r.service_type })),
        SERVICE_TYPES,
      ))

      /**
       * 되돌리기 칸(revived_at)이 아직 없는 DB 가 있다 — 그때는 **빼고 한 번 더** 읽는다
       * (db/quote_revive_20261125.sql 전). 칸이 있으면 D-day 를 되돌린 날부터 센다.
       */
      // 두 조회가 **칸 수가 달라** 모양이 갈린다 — 아래에서 QuoteRow 로 한 번 읽는다.
      let expiryRows: unknown = expiryRes.data
      if (expiryRes.error && (expiryRes.error.code === '42703' || expiryRes.error.code === 'PGRST204')) {
        const again = await supabase.from('quotes')
          .select(EXPIRY_COLUMNS).eq('status', EXPIRY_TARGET_STATUS)
        expiryRows = again.data
        if (again.error) console.error('[dashboard80] expiring quotes failed', again.error)
      } else if (expiryRes.error) {
        console.error('[dashboard80] expiring quotes failed', expiryRes.error)
      }
      const today = todayKST()
      type QuoteRow = {
        quote_id: number; quote_number: string; quote_date: string | null
        revived_at?: string | null
        customers: { company_name: string | null } | null
      }
      setExpiringQuotes(
        ((expiryRows ?? []) as unknown as QuoteRow[])
          .filter(q => !!q.quote_date)
          .map(q => {
            // 기준일 = coalesce(revived_at, quote_date) — 되돌린 건은 그 날부터 1개월이다.
            const expiry = quoteExpiry(expiryBase(q) as string)
            return {
              quoteId: q.quote_id,
              quoteNumber: q.quote_number,
              quoteDate: q.quote_date as string,
              companyName: q.customers?.company_name ?? '-',
              expiry,
              daysLeft: daysBetween(today, expiry),
            }
          })
          .sort((a, b) => a.daysLeft - b.daysLeft || a.quoteId - b.quoteId),
      )

      if (upcomingRes.error) console.error('[dashboard80] upcoming visits failed', upcomingRes.error)
      type VisitRow = {
        service_id: number; visit_date: string | null; start_time: string | null; service_type: string | null; visitor: string | null
        customers: { company_name: string | null } | null
        devices: { device_name: string | null; device_name2: string | null } | null
      }
      // 오늘 건은 시작시각이 아직 안 지난 것만 남긴다 — 오후에 끝낸 일이 '다가오는 일정' 에
      // 남아 있으면 이상하고, 반대로 오늘 오후 예정 건은 아침에 보여야 한다.
      //   · 내일 이후는 시각과 무관하게 전부(쿼리가 어제 이전은 이미 걸렀다).
      //   · start_time 이 비어 있는 오늘 건은 남긴다 — 시각을 몰라 거를 근거가 없고,
      //     '잊지 않으려고 미리 쓴 건' 을 감추는 쪽이 더 손해다(2026-07 이전 기록에만 있다).
      const nowHm = nowHmKST()
      const upcoming = ((upcomingRes.data ?? []) as unknown as VisitRow[])
        .filter(v => !!v.visit_date)
        .filter(v => v.visit_date !== upcomingFrom || !v.start_time || String(v.start_time).slice(0, 5) > nowHm)
        .map(v => ({
          serviceId: v.service_id,
          visitDate: v.visit_date as string,
          company: v.customers?.company_name ?? '-',
          // 장비 두 컬럼을 공백으로 잇는다(홀딩의 deviceLabel 과 같은 규칙).
          device: [v.devices?.device_name, v.devices?.device_name2].filter(Boolean).join(' ') || '장비 미지정',
          serviceType: v.service_type?.trim() || '유형 미정',
          owner: v.visitor?.trim() || '담당자 미정',
          daysLeft: daysBetween(upcomingFrom, v.visit_date as string),
        }))

      // 설치 준비 요약 — 신규설치 예정 건에만 붙는다. 없는 항목은 미확인으로 센다.
      const prepMap = await loadInstallPrep(upcoming.filter(v => v.serviceType === INSTALL_SERVICE_TYPE).map(v => v.serviceId))
      if (!alive.current) return false
      setUpcomingVisits(
        upcoming.map(v => (v.serviceType === INSTALL_SERVICE_TYPE
          ? { ...v, prep: prepSummary(prepMap.get(v.serviceId) ?? []) }
          : v)),
      )

      setThisMonth(cur)
      setLastMonth(before)
      setOpportunities(opps)
      setLastActivityByOpp(map)
      return true
    } catch {
      if (alive.current) toast.error('대시보드를 불러오지 못했습니다')
      return false
    } finally {
      if (alive.current) setLoading(false)
    }
  }

  /**
   * 영업기회 모달을 열 때 그 기회의 활동만 읽는다.
   * 목록에서는 정체 판정에 날짜만 필요해 내용을 받지 않으므로, 모달을 열 때 한 번 더 좁게 읽는다.
   */
  const loadOppActivities = async (opportunityId: number) => {
    setOppActivities([])
    const { data, error } = await supabase
      .from('sales_activities')
      .select('*')
      .eq('opportunity_id', opportunityId)
      .order('activity_date', { ascending: false })
    if (error) { console.error('[dashboard80] opp activities failed', error); return }
    if (alive.current) setOppActivities((data as SalesActivity[]) ?? [])
  }

  useEffect(() => {
    alive.current = true
    load()
    return () => { alive.current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** 담당자별 진행 중 기회 건수 — 많은 순. 금액은 내지 않는다(개인 실적 비교는 실적 현황의 몫). */
  const ownerCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const o of opportunities) {
      if (isClosed(o)) continue
      const name = o.engineers?.name ?? '미지정'
      m.set(name, (m.get(name) ?? 0) + 1)
    }
    return [...m.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }, [opportunities])

  return {
    thisMonth, lastMonth, opportunities, lastActivityByOpp,
    ownerCounts, oppActivities, loadOppActivities, loading, reload: load,
    salesActivity, serviceActivity, expiringQuotes, upcomingVisits,
  }
}
