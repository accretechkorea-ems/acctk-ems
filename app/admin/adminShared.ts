// 관리 화면의 **공용 조각** — 색·타입·열 폭·작은 함수 (2026-12-04, 낮 6부에 옮겼다).
//
//   app/admin/page.tsx 는 3,068줄이었다. 그 가운데 **화면 함수 밖**에 있던 이 조각들을
//   옆으로 옮긴다. 이름과 몸은 그대로다 — 자리만 바뀐다.
//
//   ⚠ 화면 함수(AdminPageInner) 안은 **건드리지 않았다**. 거기 있는 모달 열다섯 개는
//     각자 수십 개의 상태를 쥐고 있어서, 떼어 내려면 props 를 그만큼 넘겨야 한다.
//     그것은 「모양이 바뀔 수 없다」고 말할 수 있는 크기의 일이 아니다 —
//     docs/day-20261204.md 의 「판단 필요」에 적어 두었다.

import { createClient } from '@/lib/supabase/client'
import { checkableGroups } from '@/lib/menuPerms'
import { scopeChoiceOf, type SalesScopeChoice } from '@/lib/salesScope'
import { SKELETON, SUB } from '@/components/common/ui'

// ⚠ 색 가운데 **값이 hex 인 것은 옮기지 않았다**(BLUE·PAGE_BG·CARD_BG·TEXT·DANGER).
//   옮기면 「직접 hex 가 있는 파일」이 하나 늘고, 그 수는 **늘릴 수 없는 기준선**이다
//   (arch 규칙 3 — 파일 수로 센다). 토큰을 가리키는 둘만 여기 있다.
export const BORDER = SKELETON
export const GRAY = SUB

export type Engineer = {
  engineer_id: number
  name: string
  position: string | null
  teams: string | null
  email: string | null
  initials: string | null
  /** 역할 — member · admin · super_admin. 칸이 없으면 오지 않는다. */
  role?: string | null
  permission_level: string
  resigned_date: string | null
  office: string | null
  /** 실적 집계 개인 설정(null = 소속 팀 설정을 따른다). 판정은 lib/salesScope.ts. */
  in_sales_stats: boolean | null
}

/** 소속회사 한 줄 — 목록에 필요한 것만. childCount 는 살아있는 사업장 수다. */

export type SalesTarget = {
  target_id: number
  engineer_id: number | null
  year: number
  quarter: number | null
  target_amount: number | null        // 매출 목표
  order_target_amount: number | null  // 수주 목표
}

export type Team = {
  id: number
  name: string
  is_special: boolean
  display_order: number
  /** 팀의 사업부(teams.division). 비면 계측이다 — 권한 체크 목록을 이 값으로 거른다. */
  division: string | null
  /** 실적·활동 집계에 넣는 팀인가(판정은 lib/salesScope.ts). 개인 값으로 덮을 수 있다. */
  in_sales_stats: boolean
  /**
   * 사업부 전환 가능(teams.can_switch_division, 2026-11-23). 이 팀 사람은 사이드바에서
   * 계측/반도체를 고르고 어느 사업부에 있든 관리·실적 메뉴를 본다.
   * 칸을 아직 넣지 않은 DB 에서는 undefined 로 온다 — 저장할 때 503 이 그 사실을 알려 준다.
   */
  can_switch_division?: boolean | null
}

// 팀 관리 표의 열 폭 — 팀 이름(남는 폭) · 권한 개수 · 묶음별 요약(남는 폭) · 버튼 두 개.
// 메뉴 권한은 14개라 칸으로 나열하면 표가 넘친다. 표에는 요약만 두고 상세는 편집 모달에서 본다.
// 팀 관리 표의 열 — 팀명 · 사업부 · 인원 · 집계 · 보이는 메뉴 칩 · 버튼(2026-12-01).
export const TEAM_GRID = 'minmax(110px, 1fr) 84px 60px 48px minmax(220px, 2fr) 120px'

/** 칩으로 보여 줄 메뉴 수 — 그보다 많으면 「+N」으로 접는다. */
export const TEAM_CHIP_MAX = 5
// 사무실 표 — 코드·이름·주소(남는 폭)·좌표·순서·사용·버튼.
export const OFFICE_GRID = '90px 80px minmax(160px, 1fr) 170px 48px 48px 150px'

/**
 * 묶음별로 켜진 개수(예: 고객 3 · 영업 2).
 *
 * 2026-12-01 — 팀 표는 이제 **메뉴 이름 칩**을 보여 준다(숫자만으로는 무엇이 열렸는지
 * 모른다). 이 요약은 그 자리에서 빠졌지만, 다른 곳에서 쓸 수 있게 남겨 둔다.
 */
export const permSummary = (keys: Set<string>): string =>
  checkableGroups()
    .map(g => ({ title: g.title, n: g.items.filter(i => keys.has(i.key)).length }))
    .filter(g => g.n > 0)
    .map(g => `${g.title} ${g.n}`)
    .join(' · ')

// 견적서 서비스비의 부대비용 표준 항목·단가. 견적서는 저장 시점 단가를 복사해 쓰므로
// 여기서 값을 바꿔도 과거 견적의 금액은 변하지 않는다.
export type ExpensePreset = {
  preset_id: number
  item_name: string
  unit_price: number
  display_order: number
  is_active: boolean
}

export const numKR = (n: number) => Math.round(n).toLocaleString('ko-KR')

export const POSITION_ORDER: Record<string, number> = {
  '총괄': 0, '관리자': 1, '수석': 2, '책임': 3, '선임': 4, '사원': 5,
}

/**
 * 직원 목록이 읽는 칸. **역할(role)은 따로 붙인다** — 그 칸이 없는 DB 에서는 42703 으로
 * 조회 전체가 거절되므로, 길게 한 번 읽어 보고 안 되면 짧은 것으로 내려간다.
 */
export const ENGINEER_BASE = 'engineer_id, name, position, teams, email, initials, permission_level, resigned_date, office, in_sales_stats'
export const ENGINEER_COLUMNS = ENGINEER_BASE + ', role'

/**
 * 직원 목록을 읽는다 — **두 자리에서 똑같이** 쓴다. 역할 칸이 없는 DB 에서는 42703
 * 으로 조회 전체가 거절되므로 짧은 목록으로 한 번 더 내려간다. 열 목록을 글자가 아닌
 * 변수로 주면 supabase-js 가 줄의 꼴을 잃어버리므로(GenericStringError) 여기서 한 번만
 * 꼴을 되찾아 준다.
 */
export async function readEngineers(db: ReturnType<typeof createClient>): Promise<Engineer[]> {
  const read = (cols: string) => db.from('engineers').select(cols).order('engineer_id')
  let { data, error } = await read(ENGINEER_COLUMNS)
  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    ;({ data, error } = await read(ENGINEER_BASE))
  }
  return (data ?? []) as unknown as Engineer[]
}
export const POSITIONS = ['사장', '총괄', '수석', '책임', '선임', '사원']

/**
 * 직원 등록 폼의 **시작값** — 폼을 열 때 넣는 값이자 「적은 것이 있는가」의 기준이다
 * (ModalOverlay 의 dirty. 한곳에서 만들지 않으면 둘이 갈려 「바뀐 게 없는데 묻는다」가 생긴다).
 */
export const emptyAddForm = () => ({
  name: '', position: '사원', teams: '', email: '', initials: '', password: '', office: '',
  scope: 'team' as SalesScopeChoice,
})

/** 직원 수정 폼의 시작값 — 고른 직원의 지금 값이다(없으면 빈 값). 같은 이유로 한곳에 둔다. */
export const editFormOf = (e: Engineer | null) => ({
  name: e?.name ?? '',
  position: e?.position || (e ? '사원' : ''),
  teams: e?.teams || '',
  email: e?.email || '',
  initials: e?.initials || '',
  permission_level: e?.permission_level || 'member',
  office: e?.office || '',
  scope: e ? scopeChoiceOf(e.in_sales_stats) : ('team' as SalesScopeChoice),
})
