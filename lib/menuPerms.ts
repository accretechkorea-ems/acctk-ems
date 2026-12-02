// 메뉴 단위 권한 목록 — 사이드바·팀 관리 화면·페이지 가드·API 가드가 모두 이 파일만 본다.
//
// 판정 자료는 team_permissions(팀 × 메뉴 키)다. 로더(lib/teamPerms.ts ·
// lib/teamPermsServer.ts)가 팀별 키 집합을 읽어 engineer.perm.menus 에 붙여주고,
// 이 파일이
//   · 메뉴가 무엇이고 어디에 놓이는지
//   · 각 메뉴가 어떤 데이터 영역을 요구하는지
//   · 기존 판정 함수(canViewXxx)가 그 집합에서 어떻게 답을 만드는지(DERIVED_PERMS)
// 를 한곳에 모은다.
//
// 데이터 영역(data)은 RLS 가 실제로 묻는 세 가지(has_team_perm 의 인자)뿐이다.
// 「그 영역을 요구하는 메뉴가 하나라도 켜져 있으면 true」로 teams.can_view_* 를 채우면
// RLS 정책은 한 글자도 바꾸지 않아도 된다 — DERIVED_PERMS 가 그 규칙이다.
//
// ※ permissions.ts 와 서로를 import 한다(순환). 양쪽 다 상대를 함수 안에서만 부르고
//   모듈 최상위에서는 쓰지 않으므로 초기화 순서에 영향받지 않는다.
import { canViewAll, canViewMenu, type EngineerLike } from './permissions'
import type { Division } from './division'

/** RLS 가 요구하는 데이터 영역. has_team_perm(perm) 의 인자와 같은 값이다. */
export type DataArea = 'customers' | 'quote' | 'sales_mgmt'

/** 사이드바 묶음. 순서는 MENU_GROUPS 가 정한다. */
export type MenuGroup = '주 메뉴' | '대시보드' | '고객' | '영업' | '주문' | '전사' | '하단' | '관리'

export type MenuPerm = {
  /** 권한 키. team_permissions.perm_key 가 될 값이다. */
  key: string
  label: string
  group: MenuGroup
  path: string
  /** 사이드바 아이콘 키. 실제 SVG 는 사이드바가 들고 있다(이 파일은 .ts 라 JSX 를 두지 않는다). */
  icon: string
  /** 묶음 안에서의 순서. */
  order: number
  /** 이 메뉴가 요구하는 데이터 영역. 3단계에서 RLS 키를 파생하는 데 쓴다. */
  data: DataArea[]
  /** 권한 없이 로그인 전원에게 열린 메뉴. 팀 관리 화면에서 체크 대상이 아니다. */
  public?: true
  /**
   * 다른 메뉴의 권한을 그대로 따르는 메뉴. 판정에 이 키를 대신 쓴다.
   * 한 기능을 두 화면이 나눠 갖는 동안(이관 중)에만 쓰고, 팀 관리 화면의 체크 대상에서도 빠진다.
   */
  permKey?: string
  /**
   * 메뉴는 로그인 전원에게 보이지만 권한 키는 따로 살아 있는 메뉴.
   * public 과 다르다 — public 은 canViewMenu 가 무조건 통과시키므로 그 키로는 아무것도 잠글 수 없다.
   * 결재가 이 경우다: 화면은 전원이 쓰고, approvals 권한은 「전체 결재 조회」를 잠그는 데만 남는다.
   * 그래서 팀 관리 화면의 체크 대상에는 그대로 남는다(permKey 와 다른 점).
   */
  menuPublic?: true
  /**
   * **사이드바에 내지 않는 메뉴.** 화면·라우트·표는 그대로 살아 있고 경로로 직접 들어갈 수 있다.
   *
   * 쓰는 때 — 만들어 두었지만 운영에서 쓰지 않는 기능. 지우는 것은 되돌리기 어렵고(화면 1,499줄·
   * 라우트 2개·표 3개) 자료도 남아 있으므로, 먼저 입구만 막아 두고 한참 지나 아무도 찾지 않으면
   * 지운다. 팀 관리 화면의 권한 체크 목록에서도 빠진다(CHECKABLE_MENUS).
   *
   * ⚠ 숨기면 **권한 행이 조용히 사라질 수 있다.** 팀 관리 화면은 저장할 때 체크된 키만 다시
   *   넣으므로, 체크 목록에서 빠진 키는 그 팀을 한 번 저장하면 team_permissions 에서 없어진다.
   *   그러면 경로로 직접 들어가는 길까지 막힌다. 그래서 숨기는 메뉴에는 **permKey** 를 함께
   *   달아 살아 있는 다른 키로 판정하게 한다(아래 inventory 가 그 예다).
   */
  hidden?: true
  /**
   * 이 메뉴가 속한 사업부(lib/division.ts). 사이드바는 현재 사업부의 메뉴와 공통 메뉴만 보여 준다.
   * 비워 두면 계측이다(menuDivision) — 반도체 메뉴와 공통 메뉴에만 적는다.
   * 권한 판정(public·menuPublic)과는 따로 논다: 홈·알림·전자결재는 로그인 전원에게 열려 있지만 사업부로는 계측이다.
   */
  division?: MenuDivision
}

/** 메뉴의 사업부. 공통 메뉴는 어느 사업부에서나 보인다(지금은 건의사항 하나). */
export type MenuDivision = Division | '공통'

/**
 * 묶음 정의.
 *   title    — null 이면 제목 없이 항목만 그린다.
 *   placement— main: 스크롤되는 가운데 영역 / bottom: 프로필 위에 붙는 영역
 */
export const MENU_GROUPS: {
  group: MenuGroup
  /** 접힘 상태를 저장할 때 쓰는 이름. 저장값이라 한글을 쓰지 않는다. */
  key: string
  /** 사이드바에 보이는 제목. null 이면 제목 없이 항목만 둔다 — 접을 제목도 없다. */
  title: string | null
  placement: 'main' | 'bottom'
}[] = [
  { group: '주 메뉴', key: 'main', title: null, placement: 'main' },
  { group: '대시보드', key: 'dashboard', title: '대시보드', placement: 'main' },
  { group: '고객', key: 'customer', title: '고객', placement: 'main' },
  { group: '영업', key: 'sales', title: '영업', placement: 'main' },
  { group: '주문', key: 'order', title: '주문', placement: 'main' },
  // 전사 — **사업부를 타지 않는** 메뉴(2026-11-23). 계측에 있든 반도체에 있든 보인다.
  { group: '전사', key: 'company', title: '전사', placement: 'main' },
  { group: '하단', key: 'bottom', title: null, placement: 'bottom' },
  { group: '관리', key: 'admin', title: '관리', placement: 'bottom' },
]

// ── 사이드바 묶음 접힘 저장 ─────────────────────────────────────────
// 계정별로 저장한다 — 같은 컴퓨터를 여러 사람이 쓰는 현장이 있다.
// 읽기·쓰기 모두 try/catch(비공개 모드·저장소 차단). 실패하면 기본값(모두 펼침)으로 두고
// 접기 자체는 그대로 동작한다 — 사이드바 접힘·결재 함 묶음과 같은 규칙이다.

const MENU_GROUP_KEYS = MENU_GROUPS.map(g => g.key)

export const menuGroupsStorageKey = (engineerId: number): string => `sidebar:menugroups:${engineerId}`

/** 접혀 있는 묶음 이름들. 저장된 적이 없거나 값이 깨졌으면 빈 목록(모두 펼침). */
export function readCollapsedMenuGroups(engineerId: number): string[] {
  try {
    const raw = localStorage.getItem(menuGroupsStorageKey(engineerId))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    // 모르는 이름은 버린다 — 메뉴 구성이 바뀌어도 옛 값에 걸려 이상하게 접히지 않는다.
    return parsed.filter((k): k is string => typeof k === 'string' && MENU_GROUP_KEYS.includes(k))
  } catch {
    return []
  }
}

export function writeCollapsedMenuGroups(engineerId: number, keys: string[]): void {
  try {
    localStorage.setItem(menuGroupsStorageKey(engineerId), JSON.stringify(keys))
  } catch {
    /* 저장 못 해도 접기는 동작한다 */
  }
}

export const MENU_PERMS: MenuPerm[] = [
  // ── 주 메뉴 — 홈·알림·결재는 전원 공개 ──
  // 2026-12-02 — 셋을 **공통**으로 적었다. 적지 않으면 menuDivision 이 계측으로 떨어뜨려,
  //   반도체 팀 사람의 사이드바에서 홈·알림·전자결재가 **사라졌다**(계측 메뉴로 읽혀서).
  //   회사 하나를 쓰는 자리라 사업부를 타지 않는다 — 명함·건의사항과 같다.
  { key: 'home', label: '홈', group: '주 메뉴', path: '/dashboard', icon: 'home', order: 10, data: [], public: true, division: '공통' },
  { key: 'notifications', label: '알림', group: '주 메뉴', path: '/notifications', icon: 'bell', order: 20, data: [], public: true, division: '공통' },
  // 결재는 전원 공개다(4단계). 쇼룸 사용 신청을 전 직원이 올리고 자기 차례를 처리해야 하므로,
  // 화면 진입을 팀 권한으로 잠글 수 없다. approvals 권한은 남지만 쓰임이 하나로 좁아졌다 —
  // 결재함의 「전체」 탭(남의 문서까지 보는 권한)뿐이다. 내 결재·내 상신·참조는 권한과 무관하다.
  // 보이는 이름만 「전자결재」다. key·path 는 그대로 둔다 — 저장된 권한 행(team_permissions.perm_key)과
  // 주소가 그 값이라, 이름 때문에 바꾸면 기존 권한이 전부 끊긴다.
  { key: 'approvals', label: '전자결재', group: '주 메뉴', path: '/approval', icon: 'approval', order: 30, data: ['customers', 'quote'], menuPublic: true, division: '공통' },
  // 옛 통합 요청함(/requests)은 **8단계에서 화면·라우트까지 지웠다** — 쇼룸 신청(4단계)과
  // 견적 삭제 요청(5단계)이 모두 결재로 옮겨져 새로 들어올 건이 없다. 옛 주소는 next.config 의
  // redirects 가 /approval 로 보낸다(옛 알림·즐겨찾기가 404 가 되지 않게).
  // 이 표에는 'requests' 키가 남아 있지 않다. team_permissions 에 옛 행이 남아 있어도 무해하다 —
  // MENU_BY_KEY 에 없는 키는 canViewMenu 가 false 로 떨어뜨리고 DERIVED_PERMS 에도 걸리지 않으며,
  // 팀 관리 화면이 그 팀을 한 번 저장하면 조용히 사라진다(저장은 체크된 키만 다시 넣는다).

  // ── 대시보드 ──
  { key: 'repair_dashboard', label: '20 대시보드', group: '대시보드', path: '/repair/dashboard', icon: 'grid', order: 10, data: ['customers'] },
  // 80 대시보드 — **2026-11-26 숨김**(지시 F5). 홈이 「내 오늘」로 바뀌며 여기서 보던
  // 만료 임박 견적·멈춘 딜·활동을 홈이 **내 기준으로** 보여 준다. /dashboard/80 은 홈으로
  // 보낸다(app/dashboard/80/page.tsx — 화면 코드는 Dashboard80Body 로 그대로 남아 있다).
  // 키는 **지우지 않는다** — 홀딩 현황(/holdings)의 판정이 이 키를 쓰고(PARENT_MENU),
  // team_permissions 에 저장된 행도 이 값이다. 20 대시보드는 그대로다.
  { key: 'dashboard_80', label: '80 대시보드', group: '대시보드', path: '/dashboard/80', icon: 'gauge', order: 20, data: ['customers', 'quote'], hidden: true },
  { key: 'activity', label: '활동 현황', group: '대시보드', path: '/activity', icon: 'activity', order: 30, data: ['customers'] },

  // ── 고객 ──
  { key: 'customers', label: '고객사', group: '고객', path: '/', icon: 'building', order: 10, data: ['customers'] },
  { key: 'repair', label: '20 수리', group: '고객', path: '/repair', icon: 'wrench', order: 20, data: ['customers'] },
  { key: 'showroom', label: '쇼룸', group: '고객', path: '/showroom', icon: 'monitor', order: 30, data: ['customers'] },
  { key: 'inquiries', label: '의뢰서', group: '고객', path: '/inquiries', icon: 'fileText', order: 40, data: ['customers'] },

  // ── 영업 ──
  { key: 'leads', label: '리드', group: '영업', path: '/leads', icon: 'userPlus', order: 10, data: [] },
  // 이름은 2026-10-21 에 「파이프라인」에서 바뀌었다. **키·경로·권한 플래그는 그대로다** —
  // 팀 권한(team_permissions)에 저장된 값이 키라서, 키를 바꾸면 팀마다 다시 켜 줘야 한다.
  { key: 'pipeline', label: '포캐스트', group: '영업', path: '/pipeline', icon: 'kanban', order: 20, data: ['customers'] },
  { key: 'quote', label: '견적서', group: '영업', path: '/quote', icon: 'fileText', order: 30, data: ['quote'] },
  // 반도체사업부 고객 접촉 보고. data 는 비워 둔다 — 아래 DERIVED_PERMS 에도 넣지 않는다.
  // 이 메뉴만 켠 팀(반도체)은 teams.can_view_* 가 모두 false 로 남아야 계측 데이터가 열리지 않는다.
  // semi_* 표의 RLS 는 teams 컬럼이 아니라 team_permissions 를 직접 보는 has_menu_perm('contact_semi') 로 판정한다
  // (menu_perm_function.sql · semi_contact_schema.sql).
  { key: 'contact_semi', label: '접촉 보고서', group: '영업', path: '/contact/semi', icon: 'clipboard', order: 40, data: [], division: '반도체' },

  // ── 주문 ──
  { key: 'purchase', label: '발주', group: '주문', path: '/purchase', icon: 'package', order: 10, data: ['quote', 'sales_mgmt'] },
  // 재고 — **2026-10-23 숨김.** 운영에서 쓰지 않는다(요청 6건·로그 52건 — docs/audit-2026-10.md A3).
  // 코드·표·라우트는 그대로 두고 사이드바와 권한 체크 목록에서만 뺀다. /inventory 로 직접
  // 들어가는 길은 살아 있다 — 판정은 발주(purchase) 권한을 따른다(permKey). 두 키를 가진 팀이
  // 지금 똑같아서(임원·영업관리) 들어갈 수 있는 사람이 바뀌지 않는다. 삭제는 보류(D32).
  { key: 'inventory', label: '재고', group: '주문', path: '/inventory', icon: 'archive', order: 20, data: ['sales_mgmt'], hidden: true, permKey: 'purchase' },

  // ── 하단 — 전원 공개 ──
  // ── 전사 — 사업부 공통 ──
  // 명함은 계측·반도체가 같이 본다. 사업부로 거르는 것은 **명함의 사업부 칸**이지
  // 메뉴가 아니다(lib/businessCard.ts 의 visibleDivisions).
  // 2026-12-02 — **전원 공개**로 두었다(public). 명함첩은 이제 제 명함만 보이므로
  //   (lib/businessCardBulk.ts 의 canSeeCard) 메뉴를 팀 체크로 잠글 까닭이 없다 —
  //   체크된 것이 하나도 없는 팀 사람도 제 인맥은 담고 본다.
  { key: 'business_cards', label: '명함', group: '전사', path: '/cards', icon: 'userPlus', order: 10, data: [], division: '공통', public: true },

  { key: 'suggestions', label: '건의사항', group: '하단', path: '/suggestions', icon: 'message', order: 10, data: [], public: true, division: '공통' },

  // ── 관리 ──
  { key: 'sales', label: '실적 현황', group: '관리', path: '/sales', icon: 'barChart', order: 10, data: ['quote'] },
  { key: 'admin', label: '관리', group: '관리', path: '/admin', icon: 'sliders', order: 20, data: ['customers', 'quote', 'sales_mgmt'] },
]

/**
 * 메뉴에 없는 화면이 어느 메뉴에 딸렸는지. 페이지 가드를 메뉴 키로 바꾸는 3단계 이후에 쓴다.
 * 'public' 은 로그인만 되어 있으면 열리는 화면이다.
 */
export const PARENT_MENU: Record<string, string> = {
  '/customer/[id]': 'customers',
  '/inquiries/[id]': 'inquiries',
  // 접촉 보고서 Project 상세·작성 — 목록과 같은 메뉴 권한. 가드는 contact_semi 를 canAccessSemiContact 로 판정한다.
  '/contact/semi/[projectId]': 'contact_semi',
  '/contact/semi/[projectId]/write': 'contact_semi',
  // 명함 여러 장 등록의 **검토 화면** — 목록과 같은 메뉴 권한이다(2026-11-25).
  '/cards/import': 'business_cards',
  '/holdings': 'dashboard_80',
  '/account': 'public',
  // 결재 문서 전용 화면 — 결재 화면 자체가 전원 공개이므로(approvals 의 menuPublic) 같은 자격이다.
  // 그 문서를 볼 수 있는지는 /api/approval/doc 이 canViewApprovalDocument 로 따로 판정한다.
  '/approval/doc/[id]': 'public',
  // 화면 진단(2026-11-26) — 실기기에서 재는 수를 보여 주기만 한다(읽기 전용).
  // **메뉴에는 두지 않는다**(MENU_PERMS 에 없다) — 주소를 아는 사람만 연다.
  '/debug/viewport': 'public',
}

export const MENU_BY_KEY: Record<string, MenuPerm> =
  Object.fromEntries(MENU_PERMS.map(m => [m.key, m]))

/** 로그인만 하면 열리는 화면임을 나타내는 값. 메뉴 키가 아니다. */
export const PUBLIC_MENU = 'public'

/** 경로 패턴([id] 같은 자리는 아무 값이나)과 실제 경로가 같은지. */
function matchesPattern(pattern: string, path: string): boolean {
  const a = pattern.split('/')
  const b = path.split('/')
  if (a.length !== b.length) return false
  return a.every((seg, i) => (seg.startsWith('[') && seg.endsWith(']') ? b[i].length > 0 : seg === b[i]))
}

/**
 * 경로가 어느 메뉴에 속하는가.
 *   메뉴 키   — 그 메뉴 권한이 있어야 들어간다
 *   PUBLIC_MENU — 로그인만 하면 된다(홈·알림·건의사항·본인 정보)
 *   null      — 목록에 없는 경로. 가드는 막는다(새 화면을 여기 등록해야 열린다).
 * 화면마다 키를 적지 않고 이 함수 하나로 찾게 해서, 경로와 권한이 어긋나지 않게 한다.
 */
export function menuKeyForPath(pathname: string): string | null {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
  const menu = MENU_PERMS.find(m => m.path === path)
  if (menu) return (menu.public || menu.menuPublic) ? PUBLIC_MENU : (menu.permKey ?? menu.key)
  for (const [pattern, key] of Object.entries(PARENT_MENU)) {
    if (matchesPattern(pattern, path)) return key
  }
  return null
}

/**
 * **메뉴에 없는 화면의 앱바 제목** (2026-11-27, 묶음4 C).
 *
 * 폰 앱바의 제목은 지금 MENU_PERMS 에서 경로로 찾는다. 그래서 메뉴에 없는 화면
 * (사업장·회사·대리점 상세, 홀딩 현황, 내 정보…)에서는 **제목 칸이 비어 있었다** —
 * 폰에는 사이드바가 없으니 어느 화면인지 알 길이 사라진다.
 *
 * PARENT_MENU 와 **따로 두는 까닭**: 저쪽은 「누가 들어갈 수 있나」를 정하는 표이고
 * 이쪽은 「무엇이라고 적을까」를 정하는 표다. 홀딩 현황은 권한이 80 대시보드를 따르지만
 * 제목은 「홀딩 현황」이어야 한다 — 둘을 한 표로 묶으면 그런 자리에서 틀린 이름이 뜬다.
 *
 * 메뉴에 있는 화면은 여기 적지 않는다(이름이 두 곳에 생긴다).
 */
export const SCREEN_TITLES: Record<string, string> = {
  // 사업장·회사·대리점 상세가 한 주소를 쓴다 — 셋 다 「고객사」다(메뉴 이름과 같다).
  '/customer/[id]': '고객사',
  '/holdings': '홀딩 현황',
  '/account': '내 정보',
  '/account/change-password': '비밀번호 변경',
  '/debug/viewport': '화면 진단',
}

/**
 * 폰 앱바에 적을 이름. 메뉴에 있으면 메뉴 이름, 없으면 위 표, 그래도 없으면 null.
 * 경로의 [id] 자리는 아무 값이나 받는다.
 */
export function screenTitleOf(pathname: string): string | null {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
  const menu = MENU_PERMS.find(m => m.path === path)
  if (menu) return menu.label
  for (const [pattern, title] of Object.entries(SCREEN_TITLES)) {
    if (matchesPattern(pattern, path)) return title
  }
  return null
}

/** 기존 판정 함수가 묻는 영역 이름. TeamPerm 이 플래그였을 때의 키와 같다. */
export type PermArea = 'customers' | 'dashboard' | 'quote' | 'pipeline' | 'salesMgmt' | 'admin' | 'leads'

/**
 * 영역 파생 규칙 — 「이 메뉴 중 하나라도 켜져 있으면 그 영역을 본다」.
 *
 * 메뉴 권한만 저장하고 영역은 여기서 만든다. 그래서 teams.can_view_* 컬럼도,
 * 그 컬럼을 묻는 RLS 정책도 그대로 두고 판정 자료만 갈아끼울 수 있었다.
 * 규칙을 바꿀 일이 생기면 이 표 한 곳만 고친다.
 */
export const DERIVED_PERMS: Record<PermArea, readonly string[]> = {
  // 'inquiries' 가 여기 있어야 한다. 의뢰서만 켠 팀도 teams.can_view_customers 가 켜져
  // RLS(inquiries_select 의 has_team_perm('customers'))가 열린다 — 빠뜨리면 메뉴는 보이는데
  // 목록이 0건으로 나온다. has_team_perm 은 메뉴 키가 아니라 teams 컬럼만 보기 때문이다.
  customers: ['repair_dashboard', 'dashboard_80', 'activity', 'customers', 'repair', 'showroom', 'inquiries', 'pipeline', 'admin', 'approvals'],
  quote: ['dashboard_80', 'quote', 'purchase', 'sales', 'admin', 'approvals'],
  salesMgmt: ['purchase', 'inventory', 'admin'],
  dashboard: ['repair_dashboard', 'dashboard_80', 'activity'],
  pipeline: ['pipeline'],
  leads: ['leads'],
  // 'approvals' 를 **넣지 않는다**(2026-11-02 — D37 의심 1).
  //   전자결재는 menuPublic 이라 화면을 전원이 쓴다. 그래서 팀 관리 화면의 체크는 「전체 결재
  //   조회」를 잠그는 뜻만 남았는데, 그 체크 하나가 can_view_admin 까지 켜면 **실적 자료**가
  //   함께 열린다(RLS 가 그 칸을 본다). 결재 화면이 보여 주는 것은 견적·쇼룸 요약이라
  //   customers·quote 는 근거가 있지만 관리 영역은 근거가 없었다.
  //   (고친 날 기준 approvals 를 켠 팀은 「임원」 하나뿐이고 그 팀은 admin 메뉴도 켜 두어
  //    실제로 열람 범위가 바뀌는 팀은 없다 — 측정해 두었다.)
  admin: ['sales', 'admin'],
}

/** 팀이 켜 둔 메뉴 집합에서 영역 하나를 판정한다(사람이 아니라 팀만 본다 — superadmin 예외 없음). */
export function deriveArea(menus: Set<string>, area: PermArea): boolean {
  return DERIVED_PERMS[area].some(key => menus.has(key))
}

/**
 * 영역 → teams 컬럼 이름. RLS 함수 has_team_perm() 이 읽는 컬럼이 이것들이라,
 * 메뉴 권한을 저장할 때 파생 규칙으로 계산해 함께 맞춰 줘야 데이터 접근이 어긋나지 않는다.
 */
export const TEAM_PERM_COLUMN: Record<PermArea, string> = {
  customers: 'can_view_customers',
  dashboard: 'can_view_dashboard',
  quote: 'can_view_quote',
  pipeline: 'can_view_pipeline',
  salesMgmt: 'can_view_sales_mgmt',
  admin: 'can_view_admin',
  leads: 'can_view_leads',
}

/** 켜 둔 메뉴 집합에서 teams.can_view_* 7개를 만든다. 저장 라우트가 이 값으로 UPDATE 한다. */
export function deriveTeamColumns(menus: Set<string>): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  for (const area of Object.keys(DERIVED_PERMS) as PermArea[]) {
    out[TEAM_PERM_COLUMN[area]] = deriveArea(menus, area)
  }
  return out
}

/**
 * 팀별로 켤 수 있는 메뉴 — 전원 공개 항목과 **permKey 를 따르는 메뉴**는 체크 대상이 아니다
 * (자기 키로 판정하지 않으므로 켜고 끌 것이 없다).
 *
 * 2026-11-26 — 전에는 `hidden` 도 함께 뺐다. 그러면 **숨긴 메뉴의 권한 행이 사라진다** —
 * 팀 관리 화면의 저장은 체크된 키만 다시 넣으므로, 목록에 없는 키는 그 팀을 한 번 저장하는
 * 순간 조용히 빠진다. 80 대시보드를 내릴 때(F5) 그 키로 판정하는 화면이 **홀딩 현황**
 * (/holdings — PARENT_MENU)이라, 함께 빼면 아무도 들어가지 못하게 된다.
 *
 * 그래서 두 깃발을 따로 둔다.
 *   hidden  — **사이드바에 내지 않는다**(경로로 들어가는 길과 권한은 그대로다).
 *   permKey — 권한을 **다른 키로** 판정한다(그래서 자기 줄이 체크 목록에 없다).
 * 재고(hidden + permKey purchase)는 permKey 때문에 여전히 빠진다.
 */
export const CHECKABLE_MENUS: MenuPerm[] = MENU_PERMS.filter(m => !m.public && !m.permKey)

/**
 * 체크 대상이 있는 묶음만, 묶음 순서대로. 팀 관리 화면이 이 순서로 그린다.
 *
 * division 을 주면 **그 사업부 메뉴와 공통 메뉴만** 남긴다(2026-11-23). 주지 않으면 전부다.
 *
 * 왜 거르는가 — 거르지 않으면 계측 팀의 권한을 고치는 화면에 반도체 전용 「접촉 보고서」가
 * 「영업」 묶음 안에 리드·포캐스트·견적서와 나란히 선다. 사업부 표시도 없어서, 실수로 켜 주면
 * 그 팀에 반도체 자료가 열린다(semi_* 의 RLS 는 teams 컬럼이 아니라 team_permissions 를
 * 직접 보는 has_menu_perm('contact_semi') 로 판정한다 — 아래 contact_semi 줄 주석).
 * 사이드바(visibleMenus)는 이미 같은 규칙으로 거르고 있었다 — 권한 화면만 빠져 있었다.
 */
/**
 * 체크할 수 있는 메뉴를 묶음별로.
 *
 * `skipCommon` 은 **전사 팀의 둘째 열**이 쓴다(2026-12-02) — 공통 메뉴(건의사항 따위)가
 * 두 열에 두 번 서면 같은 체크가 둘이 되어 어느 쪽을 눌렀는지 모른다.
 */
export function checkableGroups(division?: Division, skipCommon = false): { group: MenuGroup; title: string; items: MenuPerm[] }[] {
  return MENU_GROUPS
    .map(g => ({
      group: g.group,
      title: g.title ?? g.group,
      items: CHECKABLE_MENUS
        .filter(m => m.group === g.group)
        .filter(m => {
          if (!division) return true
          const d = menuDivision(m)
          if (d === '공통') return !skipCommon
          return d === division
        })
        .sort((a, b) => a.order - b.order),
    }))
    .filter(g => g.items.length > 0)
}

/**
 * 메뉴의 사업부. division 을 적었으면 그 값, 아니면 계측이다 — 반도체 메뉴가 생기기 전의 메뉴는
 * 전부 계측 것이라 하나하나 적지 않는다. 공통은 건의사항뿐이다(홈·알림·전자결재도 사업부로는 계측).
 */
export function menuDivision(m: MenuPerm): MenuDivision {
  return m.division ?? '계측'
}

/**
 * 경로가 속한 메뉴. 메뉴 경로와 정확히 같으면 그 메뉴(공개 메뉴 포함), 아니면 하위 화면이 딸린 메뉴
 * (PARENT_MENU). 어느 쪽도 아니면 null. 사이드바가 「이 화면은 어느 사업부인가」를 볼 때 쓴다 —
 * menuKeyForPath 는 공개 메뉴를 PUBLIC_MENU 로 바꿔 돌려주므로 홈(/dashboard)이 어느 메뉴인지 알 수 없다.
 */
export function menuForPath(pathname: string): MenuPerm | null {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
  const exact = MENU_PERMS.find(m => m.path === path)
  if (exact) return exact
  const key = menuKeyForPath(path)
  return key && key !== PUBLIC_MENU ? MENU_BY_KEY[key] ?? null : null
}

/**
 * 한 묶음에서 이 사람에게 보이는 항목. 순서(order)대로 돌려준다.
 * division 을 주면 그 사업부 메뉴와 공통 메뉴만 남긴다(사이드바가 현재 사업부를 넘긴다).
 * 주지 않으면 사업부로 거르지 않는다 — 권한만 본다(예전 동작).
 */
export function visibleMenus(group: MenuGroup, engineer?: EngineerLike | null, division?: Division): MenuPerm[] {
  return MENU_PERMS
    // 숨긴 메뉴는 누구에게도 내지 않는다 — 경로로 직접 들어가는 길만 남는다(MenuPerm.hidden).
    .filter(m => !m.hidden)
    .filter(m => m.group === group && (m.menuPublic ? canViewAll(engineer) : canViewMenu(engineer, m.permKey ?? m.key)))
    .filter(m => {
      if (!division) return true
      const d = menuDivision(m)
      return d === '공통' || d === division
    })
    .sort((a, b) => a.order - b.order)
}

/** 활성 표시 판정에 쓰는 전체 경로 목록(권한으로 거르기 전 기준). */
export const MENU_PATHS: string[] = MENU_PERMS.map(m => m.path)