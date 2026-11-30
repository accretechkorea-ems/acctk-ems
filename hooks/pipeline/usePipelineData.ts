'use client'

// 파이프라인 화면의 데이터 조회. 전체 영업기회와 기회에 묶인 활동을 함께 읽는다.
// 활동은 기회 모달의 「연결된 활동」 목록에 쓴다(칸반 카드의 방치 판정은 2026-10-28 에 걷었다).

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { loadMe } from '@/lib/appData/me'
import { loadEngineers } from '@/lib/appData/engineers'
import { useToast } from '@/components/common/Toast'

import { NOT_AGENCY_ONLY } from '@/lib/customerAgency'
import { CUSTOMER_NAME_SELECT } from '@/lib/customerLabel'
import type { Customer, Engineer, SalesActivity, SalesOpportunity } from '@/components/customer/types'

export function usePipelineData() {
  const supabase = createClient()
  const toast = useToast()

  const [opportunities, setOpportunities] = useState<SalesOpportunity[]>([])
  const [activities, setActivities] = useState<SalesActivity[]>([])
  const [engineers, setEngineers] = useState<Engineer[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [me, setMe] = useState<{ engineer_id: number | null; role: string | null }>({ engineer_id: null, role: null })

  // 반환값 = 조회 성공 여부. 저장 후 성공 안내를 띄울지 판단하는 데 쓴다.
  const reload = async (): Promise<boolean> => {
    setLoading(true)
    const [oppRes, actRes, engRes, custRes] = await Promise.all([
      // 카드 1행이 「회사 » 사업장」이라(2026-11-26 묶음2 C3) 회사명(부모 줄)과 사업장명을
      // 함께 읽는다 — 조회 수는 그대로다(내장 조인 한 줄이 늘었을 뿐이다).
      supabase.from('sales_opportunities')
      // ⚠ engineers 임베드에 **FK 이름을 박는다**(2026-11-30).
      //   sales_opportunities 에 created_by 가 생기면서 engineers 로 가는 길이 둘이 됐고
      //   (engineer_id = 담당 · created_by = 만든 사람), 그냥 engineers(…) 로 쓰면
      //   PostgREST 가 PGRST201 로 **조회 전체를 거절**한다 — 화면이 통째로 빈다.
      //   만든 사람이 필요하면 creator:engineers!sales_opportunities_created_by_fkey(…) 로 따로 받는다.
      // ⚠ customers 임베드에도 **FK 이름을 박는다**(2026-11-30, 두 번째).
      //   db/opportunity_create_rpc_20261130.sql 이 partner_id → customers 를 더하면서
      //   sales_opportunities → customers 길이 **둘**이 됐다(customer_id = 사업장 ·
      //   partner_id = 대리점). 그냥 customers(…) 로 쓰면 PGRST201 로 조회 전체가
      //   거절된다. 대리점 쪽이 필요하면 partner:customers!sales_opportunities_partner_id_fkey(…).
        .select(`*, engineers!sales_opportunities_engineer_id_fkey(name, position), customers!sales_opportunities_customer_id_fkey(parent_customer_id, ${CUSTOMER_NAME_SELECT}), quotes(quote_id, quote_number, quote_date, total_supply, status, pdf_url)`)
        .order('created_at', { ascending: false }),
      // 기회에 묶인 활동만 있으면 된다
      supabase.from('sales_activities')
        .select('*')
        .not('opportunity_id', 'is', null)
        .order('activity_date', { ascending: false }),
      loadEngineers(),
      // 신규 등록 시 업체를 고르기 위한 목록 (숨김 처리된 업체는 제외)
      // 대리점 전용 줄은 영업기회의 대상이 아니다(lib/customerAgency.ts).
      // agency 텍스트는 읽지 않는다 — 이 목록은 이름·주소만 쓴다.
      // parent_customer_id·site_name 도 읽는다 — 업체 검색이 **영문명**(회사 줄에 있다)과
      // 사업장명으로도 걸려야 한다(lib/companySearch.ts, 2026-11-23).
      supabase.from('customers').select('customer_id, company_name, site_name, parent_customer_id, address, status')
        .is('deleted_at', null).eq('is_parent', false).or(NOT_AGENCY_ONLY).order('company_name'),
    ])
    setLoading(false)

    if (oppRes.error) {
      console.error('[pipeline] load opportunities failed', oppRes.error)
      toast.error(`포캐스트를 불러오지 못했습니다 (${oppRes.error.code || oppRes.error.message})`)
      return false
    }
    if (actRes.error) console.error('[pipeline] load activities failed', actRes.error)

    setOpportunities((oppRes.data as SalesOpportunity[]) ?? [])
    setActivities((actRes.data as SalesActivity[]) ?? [])
    setEngineers((engRes as unknown as Engineer[]) ?? [])
    if (custRes.error) console.error('[pipeline] load customers failed', custRes.error)
    setCustomers((custRes.data as Customer[]) ?? [])

    // 본인은 공통 층에서(조회 0회). 목록에서 다시 찾지 않는다.
    const { me: self } = await loadMe()
    if (self) setMe({ engineer_id: self.engineer_id, role: self.permission_level ?? null })
    return true
  }

  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 기회별 마지막 활동일(lastActivityByOpp)은 2026-10-28 에 걷었다 — 칸반 카드의
  // 「N일째 활동 없음」 줄이 없어져 쓰는 곳이 사라졌다. activities 자체는 그대로 둔다
  // (포캐스트 모달이 활동 이력을 그린다). 80 대시보드는 같은 계산을 제 훅에 들고 있다
  // (hooks/dashboard/useDashboard80.ts) — 그쪽은 그대로다.
  return { opportunities, activities, engineers, customers, loading, me, reload }
}
