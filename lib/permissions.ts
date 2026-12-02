// 권한 규칙 단일 소스(single source of truth).
// 메뉴 노출 · 페이지 진입 · 데이터 범위 판정을 이 모듈 한 곳에서 관리한다.
//
// 팀 이름은 이 파일에 없다. 판정 자료는 team_permissions(팀 × 메뉴 키)이며,
// 로더(lib/teamPerms.ts · lib/teamPermsServer.ts)가 소속 팀이 켜 둔 메뉴 키 집합을
// engineer.perm.menus 에 붙여준다. 새 팀이 생기면 유지보수 화면에서 메뉴만 켜면 된다.
//
// 영역 단위 함수(canViewCustomers 등)는 시그니처를 그대로 두고, 속만
// lib/menuPerms.ts 의 파생 규칙(DERIVED_PERMS)으로 메뉴 집합에서 답을 만든다.
//
// ※ menuPerms.ts 와 서로를 import 한다(순환). 양쪽 다 상대를 함수 안에서만 부르고
//   모듈 최상위에서는 쓰지 않으므로 초기화 순서에 영향받지 않는다.
import { deriveArea, MENU_BY_KEY, MENU_PERMS, menuDivision, type PermArea } from './menuPerms'
import type { Division } from './division'
// ⚠ 값으로 들여온다(고리) — division.ts 도 이 파일을 부른다. 양쪽 다 **함수 안에서만**
//   쓰고 모듈 최상위에서는 부르지 않으므로 초기화 순서에 영향받지 않는다
//   (menuPerms.ts 와 같은 방식이다. 두 파일 다 최상위는 값 선언뿐이다).
import { teamDivisionOrNull } from './division'

// engineers.permission_level 의 값. 'manager'(팀장)는 폐지했다.
// 남아 있는 옛 데이터를 만나도 member 와 똑같이 취급되어 깨지지 않는다.
export type PermissionLevel = 'superadmin' | 'member'

/**
 * 소속 팀이 켜 둔 메뉴 키 집합. team_permissions 에서 그 팀의 행들을 모은 것이며,
 * 키는 lib/menuPerms.ts 의 MENU_PERMS[].key 와 같다.
 */
export type TeamPerm = {
  menus: Set<string>
  /** 팀의 사업부(teams.division). 값이 없으면 로더가 '계측'으로 채운다. 화면 표시용 — 권한 판정에는 쓰지 않는다. */
  division: Division
  /**
   * 실적 집계 대상 팀인가(teams.in_sales_stats).
   * **권한과 무관한 값**이다 — 메뉴를 켜고 끄는 것이 집계 대상을 바꾸지 않는다.
   * 판정은 lib/salesScope.ts 의 inSalesStats 하나를 지난다.
   */
  inSalesStats: boolean
  /**
   * 사업부 전환 가능(teams.can_switch_division, 2026-11-23).
   * 이 팀 사람은 사이드바에서 계측/반도체를 고르고, **어느 사업부에 있든 관리·실적 메뉴를 본다**.
   * 예전에는 사람에게 붙어 있었다(engineers.can_switch_division) — 켜 줄 화면이 없어 SQL 로만 넣었고
   * 그래서 두 사람만 가진 채 굳어 있었다. 판정은 lib/division.ts 의 canSwitchDivision 하나를 지난다.
   */
  canSwitchDivision: boolean
  /**
   * teams.division 의 **원본 값** — `MEA`·`SEM`·`ALL` 또는 옛 이름(`계측`·`반도체`).
   * division 은 그것을 사업부로 접은 값이라 ALL 이 사라진다. 전사 판정은 이 값을 본다.
   */
  divisionRaw?: string | null
}

// 판정 함수에 넘기는 최소 형태. 실제 engineer 객체(추가 필드 다수)를 그대로 넘길 수 있도록 느슨하게 둔다.
// teams 는 표시·매칭용 이름이며 권한 판정에는 쓰지 않는다.
export type EngineerLike = {
  permission_level?: PermissionLevel | string | null
  /**
   * 역할 — member · admin · super_admin(engineers.role).
   *
   * **이것이 먼저다.** 옛 permission_level 은 이 칸이 비었을 때만 본다(rawRole).
   * 화면이 사람을 꾸려 넘길 때 이 칸을 빠뜨리면 super admin 이 「관리자」로 보인다.
   */
  role?: string | null
  teams?: string | null
  perm?: TeamPerm | null
}

/**
 * superadmin 여부. "superadmin 은 팀과 무관하게 전부 통과" 원칙이
 * 이 헬퍼 한 곳에서만 관리되도록, 아래 모든 접근 함수가 이것을 먼저 확인한다.
 */
export function isSuperAdmin(engineer?: EngineerLike | null): boolean {
  return engineer?.permission_level === 'superadmin'
}

// 영역 하나를 보는 공통 판정. engineer 미확정(로딩)이면 잠근다.
// 답은 **열린 메뉴 집합**에서 파생 규칙으로 만든다(effectiveMenus) — 소속 팀이 켜 둔 것에
// admin 의 제 사업부 메뉴가 더해진 집합이다. 메뉴만 열고 영역을 안 열면 사이드바에는
// 보이는데 들어가면 막히는 화면이 된다(가드가 영역을 묻는다).
function hasPerm(engineer: EngineerLike | null | undefined, area: PermArea): boolean {
  if (!engineer) return false
  if (isSuperAdmin(engineer)) return true
  if (rawRole(engineer) === 'super_admin') return true
  return deriveArea(effectiveMenus(engineer), area)
}

/**
 * 메뉴 하나를 볼 수 있는가 — canViewMenu(engineer, 'quote') 형태.
 * 사이드바가 이것으로 항목을 거르고, 페이지·API 가드도 5단계에서 이 함수로 옮겨온다.
 * 공개 메뉴(홈·알림·건의사항)는 로그인만 확인하고, 목록에 없는 키는 거부한다.
 */
/**
 * 그 사람의 **역할** — db/teams_division_roles_20261201.sql 의 engineers.role.
 *
 * ⚠ 판정의 뿌리라 **여기** 둔다. lib/roles.ts 가 이것을 불러 쓴다 — 거꾸로 두면
 *   permissions → roles → division → permissions 로 돌아 버린다.
 * 칸이 아직 없으면 옛 permission_level 로 떨어진다(superadmin 이던 사람은 admin).
 */
export function rawRole(engineer: EngineerLike | null | undefined): 'member' | 'admin' | 'super_admin' {
  const raw = String((engineer as { role?: unknown } | null | undefined)?.role ?? '').trim()
  if (raw === 'super_admin' || raw === 'admin' || raw === 'member') return raw
  const old = String(engineer?.permission_level ?? '').trim()
  if (old === 'superadmin' || old === 'admin') return 'admin'
  return 'member'
}

/**
 * **admin 이 건사하는 사업부** — 소속 팀의 사업부다 (2026-12-02).
 *
 * 판정의 뿌리이고, 이 파일의 메뉴·범위 판정과 lib/roles.ts 의 직원 관리 판정이
 * **같은 답**을 쓰도록 여기 하나만 둔다.
 *
 *   admin 이 아니면        null (member·super_admin — super_admin 은 전사라 한쪽이 아니다)
 *   전사(ALL) 팀이면      null — 그 팀에는 admin 을 두지 않는다(lib/roles.ts 의 ADMIN_NOT_FOR_ALL)
 *   팀 권한을 못 읽었으면 null — 모르는 것은 모르는 채로 둔다(계측으로 접지 않는다)
 */
export function adminDivisionOf(engineer: EngineerLike | null | undefined): Division | null {
  if (rawRole(engineer) !== 'admin') return null
  return teamDivisionOrNull(engineer)
}

/**
 * **관리 묶음** — 사업부를 타지 않는다(관리 · 실적 현황).
 *
 * 두 메뉴에는 사업부 표가 없어 기본값인 계측으로 읽힌다(menuDivision). 그대로 두면
 * 반도체 사업부의 admin 이 **제 실적 현황을 못 보는** 일이 난다 — 회사 하나를 건사하는
 * 자리라 사업부를 타지 않는 것이 맞다(사이드바도 전환 가능 팀에 같은 예외를 둔다).
 * 그 안에서 **무엇이 보이는가**는 따로 좁혀진다 — 직원 표는 제 사업부만이다.
 */
const ADMIN_GROUP_KEYS: readonly string[] = ['admin', 'sales']

/**
 * 그 사업부의 admin 에게 열리는 **메뉴 키 집합** — 사업부마다 한 번만 만들어 둔다.
 *
 * 공통 메뉴 · 그 사업부 메뉴 · 관리 묶음이다. 키는 두 가지를 다 담는다(key 와 permKey) —
 * 사이드바는 permKey 로 묻고(재고관리 → purchase), 영역 파생(DERIVED_PERMS)은 key 로 센다.
 *
 * ⚠ 늦게 만든다(lazy) — MENU_PERMS 는 고리 건너편(menuPerms.ts)에 있어서, 이 파일이
 *   읽히는 순간에는 아직 비어 있을 수 있다. 처음 **부를 때**는 이미 다 차 있다.
 */
const ADMIN_MENU_CACHE = new Map<Division, Set<string>>()
function adminMenuKeys(mine: Division): Set<string> {
  const hit = ADMIN_MENU_CACHE.get(mine)
  if (hit) return hit
  const keys = new Set<string>(ADMIN_GROUP_KEYS)
  for (const m of MENU_PERMS) {
    const d = menuDivision(m)
    if (d !== '공통' && d !== mine) continue
    keys.add(m.key)
    if (m.permKey) keys.add(m.permKey)
  }
  ADMIN_MENU_CACHE.set(mine, keys)
  return keys
}

/**
 * 그 사람에게 **열린 메뉴 키 집합** — 판정의 바탕 하나다 (2026-12-02).
 *
 * member 는 소속 팀이 켜 둔 것 그대로이고, admin 은 거기에 **제 사업부 메뉴 전부**가
 * 더해진다. 더하기만 한다 — 팀이 켜 준 것을 빼지 않는다.
 */
export function effectiveMenus(engineer: EngineerLike | null | undefined): Set<string> {
  const base = engineer?.perm?.menus ?? new Set<string>()
  const mine = adminDivisionOf(engineer)
  if (!mine) return base
  const out = new Set(base)
  for (const k of adminMenuKeys(mine)) out.add(k)
  return out
}

/**
 * 그 메뉴를 볼 수 있나.
 *
 * ── 역할이 먼저다 (2026-12-02) ──────────────────────────────────────
 *   super_admin  전부.
 *   admin        **제 사업부 메뉴 전부** + 관리 묶음. **팀 체크와 무관하다** —
 *                사업부를 건사하라고 준 역할인데 팀 체크가 그 손을 묶고 있었다
 *                (제 사업부 화면을 보려고 제 팀 체크를 켜 달라고 부탁해야 했다).
 *                **다른 사업부 메뉴는 한 칸도 열리지 않는다.**
 *   member       지금 규칙 그대로 — 소속 팀이 켜 둔 메뉴만.
 *   공개 메뉴(홈·알림·건의사항 …)는 로그인만 확인한다.
 *
 * 라우트도 이 함수를 지난다(lib/apiCaller.ts 의 kind:'menu') — 화면과 서버가 같은 답이다.
 */
export function canViewMenu(engineer: EngineerLike | null | undefined, key: string): boolean {
  if (!engineer) return false
  if (isSuperAdmin(engineer)) return true
  const role = rawRole(engineer)
  if (role === 'super_admin') return true
  const item = MENU_BY_KEY[key]
  if (role === 'admin') {
    const mine = adminDivisionOf(engineer)
    // 사업부를 모르는 admin(전사 팀·팀 권한 못 읽음)은 관리 묶음만 — 나머지는 팀 체크로 떨어진다.
    if (mine ? adminMenuKeys(mine).has(key) : ADMIN_GROUP_KEYS.includes(key)) return true
  }
  if (!item) return false
  if (item.public) return true      // 로그인 여부는 바로 위에서 이미 확인했다
  return engineer.perm?.menus.has(key) === true
}

/** 20·80 — 고객사 현황 · 고객사 상세 · 20 수리등록 */
export function canViewCustomers(e?: EngineerLike | null): boolean { return hasPerm(e, 'customers') }

/** 대시보드 — 20 대시보드 · 80 대시보드 · 활동 현황 */
export function canViewDashboard(e?: EngineerLike | null): boolean { return hasPerm(e, 'dashboard') }

/** 견적서 */
export function canViewQuote(e?: EngineerLike | null): boolean { return hasPerm(e, 'quote') }

/** 영업 현황(파이프라인) */
export function canViewPipeline(e?: EngineerLike | null): boolean { return hasPerm(e, 'pipeline') }

/** 영업관리 — 발주관리 · 재고관리 */
export function canViewSalesMgmt(e?: EngineerLike | null): boolean { return hasPerm(e, 'salesMgmt') }

/** 관리자 — 실적 현황 · 유지보수 */
export function canViewAdmin(e?: EngineerLike | null): boolean { return hasPerm(e, 'admin') }

/**
 * 리드 — 대리점이 등록한 리드를 다룰 수 있는 팀.
 * 이 권한만으로는 배정받은 건만 볼 수 있고, 전체 조회·배정·삭제는 superadmin 만 한다.
 */
export function canViewLeads(e?: EngineerLike | null): boolean { return hasPerm(e, 'leads') }

/**
 * 로그인만 하면 되는 화면(건의사항 · 본인 페이지).
 * engineer 미확정(로딩) 상태에서는 잠근다.
 */
export function canViewAll(e?: EngineerLike | null): boolean { return !!e }

/**
 * 데이터 열람 범위(진입 여부와 별개로 "어디까지 보이는가").
 *
 *   'all'       전사 전체 — super admin
 *   'division'  **제 사업부 전체** — admin (2026-12-02). 어느 사업부인지는 adminDivisionOf 가 말한다.
 *   'self'      본인 것만 — 그 밖 · 미확정(로딩 중)
 *
 * ⚠ **명함은 예외**다 — admin 도 제 명함만 본다(lib/businessCardBulk.ts 의 canSeeCard).
 *   명함은 받은 사람의 인맥이고 그 집계가 곧 실적이라 사업부로 넓히지 않는다.
 *   그래서 명함 화면·라우트는 이 함수를 쓰지 않는다.
 */
export function getViewScope(engineer?: EngineerLike | null): 'all' | 'division' | 'self' {
  if (!engineer) return 'self'   // 로딩 중(미확정)엔 본인 것만
  if (isSuperAdmin(engineer) || rawRole(engineer) === 'super_admin') return 'all'
  return adminDivisionOf(engineer) ? 'division' : 'self'
}

/**
 * 직원 계정 관리(등록/수정/퇴사/삭제 등) 권한. '팀장' 폐지로 superadmin 전용이 됐다.
 */
export function canManageEngineers(engineer?: EngineerLike | null): boolean {
  return isSuperAdmin(engineer)
}

// 실적·활동 집계 대상 판정은 **이 파일에 없다** — lib/salesScope.ts 의 inSalesStats 다.
// 예전에는 여기 isFieldEngineerTeam 이 메뉴 권한에서 파생해 판정했는데, 현장 팀에
// 「실적 현황」·「전자결재」 메뉴를 켜면 admin 영역이 켜진 것으로 파생되어 그 팀 전원이
// 집계에서 빠졌다. 지금은 teams.in_sales_stats · engineers.in_sales_stats 가 정본이고
// 메뉴와 무관하다.