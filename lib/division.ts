// 사업부(계측/반도체) — 사이드바가 어느 사업부의 메뉴를 보여 줄지 정하는 값.
//
// 사업부는 직원이 아니라 팀에 붙는다(teams.division, 값은 '계측'·'반도체', 기본 '계측').
// 직원은 팀을 고르면 사업부가 따라온다. 판정 자료는 팀 로더(lib/teamPerms.ts)가 TeamPerm.division 으로 붙인다.
//
// 이 값은 **화면 표시용**이다. 데이터 격리는 지금처럼 메뉴 권한과 RLS(has_team_perm·has_menu_perm)가 한다 —
// 사업부를 바꿔도 볼 수 있는 데이터는 달라지지 않고, 사이드바에 섞여 보이던 메뉴만 갈린다.
//
// 현재 사업부(사이드바가 정한다)
//   · 슈퍼관리자와 전환 가능 팀(teams.can_switch_division) 사람 — 사이드바에서 고른 값
//     (계정별로 이 브라우저에 저장). 고른 적이 없으면 본인 팀의 사업부.
//   · 그 밖의 모든 사람 — 본인 팀의 사업부로 고정. 전환 버튼이 없다.
// 메뉴의 사업부는 lib/menuPerms.ts 의 menuDivision 이 정한다. 공통 메뉴는 건의사항뿐이다.
// 로그인 직후 첫 화면은 사업부의 시작 화면(DIVISION_HOME)이다(app/login/page.tsx).
//
// 값은 한글 그대로 둔다 — 결재 문서의 사업부 칸(approval_documents.division default '계측')과 같다.

import { canViewMenu, isSuperAdmin, rawRole, type EngineerLike } from './permissions'

export type Division = '계측' | '반도체'

/**
 * 판정에 쓰는 직원 값 — 소속 팀의 권한(perm)만 본다.
 * 2026-11-23 전에는 engineers.can_switch_division 을 함께 읽어 넘겼다. 그 칸은 더 이상 읽지 않는다.
 */
export type DivisionUser = EngineerLike

/**
 * 사업부를 자유롭게 바꿀 수 있는가 — **판정은 여기 하나다.**
 *
 *   ① **슈퍼관리자는 늘 바꿀 수 있다** — 팀과 무관하다.
 *   ② 그 밖에는 소속 팀이 전환 가능 팀일 때만(teams.can_switch_division).
 *
 * ── 왜 ①이 생겼나 (2026-11-23) ──────────────────────────────────────────
 * 처음에는 팀만 보게 했다. 그랬더니 전사를 봐야 하는 슈퍼관리자가 **전환되는 팀으로
 * 옮겨 앉아야** 했고, 등록자 표시가 그 팀 이름으로 남았다(명함의 「권재원 · 임원」).
 * 보던 범위를 팀 이동으로 흉내 내게 만든 것이 잘못이라, 등급을 판정에 넣는다.
 * 팀 체크(②)는 그대로다 — 슈퍼관리자가 아닌 사람에게 전사 보기를 주는 길이다.
 *
 * 등급 판정은 **isSuperAdmin 하나**를 쓴다(lib/permissions.ts). 이름을 코드에 적지 않는다.
 *
 * 둘 다 아닌 사람은 본인 팀의 사업부로 고정된다: 고르기 버튼이 없고, 저장된 선택값을
 * 읽지 않고, 주소로 들어와도 사업부가 바뀌지 않는다.
 *
 * ※ 바뀌는 것은 **보는 범위**다. 볼 수 있는 자료는 종전처럼 메뉴 권한과 RLS 가 정한다.
 */
export function canSwitchDivision(u?: DivisionUser | null): boolean {
  // 등급은 **역할이 먼저**다(2026-12-02) — 옛 깃발은 그 칸이 비었을 때만 본다(rawRole).
  if (rawRole(u) === 'super_admin' || isSuperAdmin(u)) return true
  // **전사 팀**이면 바꿀 수 있다(2026-12-02) — 사업부 칸 하나가 말한다.
  if (isAllDivision(u?.perm?.divisionRaw)) return true
  // 옛 깃발은 **다리**다 — ALL 을 다 채우기 전까지만 본다(칸은 지우지 않았다).
  return u?.perm?.canSwitchDivision === true
}

/**
 * 소속 팀의 사업부 — **모르면 null** 이다 (2026-12-02).
 *
 * ── 왜 null 이 필요한가 ───────────────────────────────────────────────
 *   전에는 모르는 값을 계측으로 접었다(`?? '계측'`). 그래서 팀 권한을 아직 못 읽은
 *   사람과 **전사(ALL) 팀** 사람이 전부 계측으로 보였고, 반도체 팀 직원이 첫 로그인에
 *   「계측사업부」를 보는 일이 났다. 모르는 것은 **모르는 채로** 돌려주고, 글자와 메뉴는
 *   그때 아무것도 세우지 않는다 — 계측이 섞이는 쪽보다 비어 있는 쪽이 낫다.
 *
 *   값은 teams.division 원본(divisionRaw)으로 읽는다. perm.division 은 toDivision 으로
 *   이미 접힌 값이라 ALL 과 계측을 가릴 수 없다.
 */
export function teamDivisionOrNull(u?: DivisionUser | null): Division | null {
  const perm = u?.perm
  if (!perm) return null
  const raw = perm.divisionRaw
  if (raw != null && String(raw).trim() !== '') {
    // 전사는 **한쪽이 아니다** — 고른 값으로 정한다(divisionViewOf).
    if (isAllDivision(raw)) return null
    const code = divisionOfCode(String(raw).trim().toUpperCase())
    if (code) return code
    return isDivision(String(raw).trim()) ? (String(raw).trim() as Division) : null
  }
  // 원본 칸이 없는 DB(옛 열 목록) — 팀 로더가 접어 둔 값이라도 쓴다.
  return perm.division ?? null
}

/**
 * 본인 팀의 사업부. 모르면 계측으로 접는다.
 *
 * ⚠ **판정에는 쓰지 마라** — 모르는 사람이 계측으로 보인다. 사이드바 글자·메뉴는
 *   divisionViewOf 를, 「반도체 팀인가」는 teamDivisionOrNull 을 쓴다. 이 함수는
 *   값이 하나 꼭 있어야 하는 자리(기본값 채우기)에만 남겨 둔다.
 */
export function teamDivisionOf(u?: DivisionUser | null): Division {
  return teamDivisionOrNull(u) ?? '계측'
}

/**
 * 접촉 보고서가 **어느 사업부의 것인가** — 글자를 여기 한 곳에만 적는다(2026-12-02).
 * 전에는 판정하는 자리마다 `=== '반도체'` 를 적었다.
 */
export const SEMI_DIVISION: Division = '반도체'

/** 접촉 보고서의 메뉴 권한 키(lib/menuPerms.ts). */
export const SEMI_CONTACT_KEY = 'contact_semi'

/**
 * 접촉 보고서(화면 /contact/semi, 라우트 /api/semi-contact/*)를 쓸 수 있는가. 화면 가드와 서버가 함께 쓴다.
 *   (a) 본인 팀의 사업부가 반도체이고 contact_semi 메뉴 권한이 있다(superadmin 은 메뉴 권한이 늘 통과한다), 또는
 *   (b) 사업부를 바꿀 수 있다(canSwitchDivision) — **슈퍼관리자**이거나 전환 가능 팀 소속이다.
 *
 * 2026-11-23 에 (b) 에 슈퍼관리자가 들어오면서, 계측 팀에 앉은 슈퍼관리자도 열린다.
 * 전사를 봐야 하는 자리라 막을 까닭이 없다(메뉴 권한은 어차피 늘 통과한다).
 */
export function canAccessSemiContact(u?: DivisionUser | null): boolean {
  if (!u) return false
  if (canSwitchDivision(u)) return true
  // 글자를 여기 적지 않는다 — 접촉 보고서가 어느 사업부의 것인지는 SEMI_DIVISION 한 곳이다.
  return teamDivisionOrNull(u) === SEMI_DIVISION && canViewMenu(u, SEMI_CONTACT_KEY)
}

/** 고르는 순서. */
export const DIVISIONS: readonly Division[] = ['계측', '반도체']

/** 사이드바 브랜드 아래에 보이는 이름. */
export const DIVISION_LABEL: Readonly<Record<Division, string>> = {
  '계측': '계측사업부',
  '반도체': '반도체사업부',
}

/** 사업부의 시작 화면. superadmin 이 사업부를 바꿨을 때, 반도체 직원이 로그인했을 때 옮겨 간다. */
export const DIVISION_HOME: Readonly<Record<Division, string>> = {
  '계측': '/dashboard',
  '반도체': '/contact/semi',
}

// ── teams 조회의 열 목록 ──────────────────────────────────────────────
// can_switch_division 은 2026-11-23 에 생긴 칸이다. **아직 없는 DB 가 있다** —
// 없는 칸을 select 에 적으면 PostgREST 가 42703 으로 **조회 전체를 거절한다**. 그러면
// 팀 권한 맵이 비고, 모든 직원의 메뉴가 사라진다(superadmin 만 멀쩡해 보여 더 위험하다).
// 그래서 두 벌을 두고, 거절당하면 옛 열 목록으로 한 번 더 읽는다(그 경우 전환은 전원 false).
// db/team_division_switch_20261123.sql 을 적용하면 첫 번째가 그대로 통과한다.

export const TEAM_PERM_COLUMNS = 'id, name, division, in_sales_stats, can_switch_division'
export const TEAM_PERM_COLUMNS_LEGACY = 'id, name, division, in_sales_stats'

/** 그 오류가 「전환 칸이 아직 없다」인가. */
export function isMissingSwitchColumn(err?: { code?: string | null; message?: string | null } | null): boolean {
  if (!err) return false
  if (err.code === '42703' || err.code === 'PGRST204') return true
  return typeof err.message === 'string' && err.message.includes('can_switch_division')
}

/** 사업부 값인지. */
export function isDivision(v: unknown): v is Division {
  return v === '계측' || v === '반도체'
}

// ── 코드와 이름 (2026-12-01) ──────────────────────────────────────────
/**
 * 사업부의 **코드** — db/teams_division_roles_20261201.sql 이 teams.division 을 이 값으로
 * 옮긴다. 부서 이름은 바뀌지만(반도체는 사내에서 PSG 로 부른다) 코드는 그대로 둔다.
 *
 * ⚠ 옮기는 동안에는 **두 벌이 섞여 있다** — 아직 안 채운 팀은 '계측'·'반도체' 글자다.
 *   toDivision 이 둘 다 읽으므로 적용 전·중·후 모두 화면이 그대로 돈다.
 */
/**
 * 팀이 가질 수 있는 값 셋.
 *
 *   MEA 계측 · SEM 반도체 · **ALL 전사**
 *
 * ALL 은 사업부가 아니라 **둘 다**라는 뜻이다(임원·경영지원처럼 양쪽을 보는 팀).
 * 2026-12-02 에 'PSG' 를 'SEM' 으로 바꿨다 — PSG 는 **팀 이름**으로도 쓰고 있어
 * 사업부 코드와 겹쳤다(팀 PSG 는 그대로 둔다).
 */
export type DivisionCode = 'MEA' | 'SEM'
export const ALL_DIVISION = 'ALL'

export const DIVISION_CODE: Readonly<Record<Division, DivisionCode>> = {
  '계측': 'MEA',
  '반도체': 'SEM',
}

/** 코드 → 사업부. ALL 과 모르는 값은 null 이다(ALL 은 한쪽이 아니다). */
export function divisionOfCode(code: unknown): Division | null {
  if (code === 'MEA') return '계측'
  if (code === 'SEM') return '반도체'
  return null
}

/**
 * **전사 팀인가** — 두 사업부 메뉴를 다 보고, 사이드바에서 둘을 오간다.
 *
 * 전에는 teams.can_switch_division 이라는 **따로 있는 깃발**이 그 일을 했다. 그런데
 * 「어느 사업부인가」와 「둘 다 보는가」가 다른 칸에 있으면 둘이 어긋난다(계측이라고
 * 적힌 팀이 반도체 메뉴를 보고 있었다). 이제 **사업부 칸 하나**가 말한다.
 *
 * ⚠ 그 깃발은 **지우지 않았다**. db/teams_division_roles_20261201.sql 이 ALL 을 채우기
 *   전까지는 깃발이 다리 노릇을 한다(아래 isAllTeam 이 둘 다 본다).
 */
export function isAllDivision(v: unknown): boolean {
  return String(v ?? '').trim().toUpperCase() === ALL_DIVISION
}

/**
 * DB·저장값을 사업부로 읽는다 — **코드와 이름을 둘 다** 받는다.
 * 비었거나 모르는 값이면 '계측'(teams.division 의 기본값과 같다).
 */
export function toDivision(v: unknown): Division {
  if (isDivision(v)) return v
  const raw = String(v ?? '').trim().toUpperCase()
  return divisionOfCode(raw) ?? '계측'
}

/** 화면 탭에 적는 글자 — 코드를 함께 보여 줘야 SQL 과 이어진다. */
export const DIVISION_TAB: Readonly<Record<Division, string>> = {
  '계측': '계측(MEA)',
  '반도체': '반도체(SEM)',
}

/** 전사 탭의 글자. */
export const ALL_TAB = '전사'

/**
 * **사업부 글자를 만드는 한 곳** (2026-12-02).
 *
 * 사이드바 머리 · 상단 사용자 메뉴 · 홈 제목이 전부 이것을 부른다. 전에는 자리마다
 * `teamPerm?.division ?? '계측'` 과 `=== '반도체'` 를 적었고, 그래서 자리마다 답이 달랐다.
 *
 *   MEA 팀   → 「계측사업부」, 전환 없음. **저장값이 달라도 소속을 따른다.**
 *   SEM 팀   → 「반도체사업부」, 전환 없음. 첫 로그인부터 그렇다.
 *   ALL 팀   → 전환 스위치 + **마지막 고른 사업부**(고른 적이 없으면 계측).
 *   super_admin → 팀과 무관하게 전환 스위치(2026-11-23 의 결정을 그대로 둔다).
 *   아직 모름 → division null · 글자 빈 칸. **계측으로 접지 않는다** — 모르는 동안
 *                계측 메뉴가 섞여 보이는 것보다 아무것도 안 보이는 쪽이 낫다.
 */
export type DivisionView = {
  /** 지금 보고 있는 사업부. null 이면 아직 모른다(공통 메뉴만 세운다). */
  division: Division | null
  /** 머리에 적는 글자. 모르면 빈 글자다. */
  label: string
  /** 전환 스위치를 세우나. */
  canSwitch: boolean
}

export function divisionViewOf(
  u?: DivisionUser | null,
  /** 그 사람이 마지막으로 고른 사업부(계정별 저장값). 전환 권한이 없으면 읽지 않는다. */
  saved?: Division | null,
): DivisionView {
  const base = teamDivisionOrNull(u)
  if (!canSwitchDivision(u)) {
    // **소속이 정본이다** — 저장값이 소속과 달라도 소속을 따른다.
    return base
      ? { division: base, label: DIVISION_LABEL[base], canSwitch: false }
      : { division: null, label: '', canSwitch: false }
  }
  const d = saved ?? base ?? '계측'
  return { division: d, label: DIVISION_LABEL[d], canSwitch: true }
}

/**
 * 그 팀이 이 사업부에 드나 — **전사 팀은 양쪽에 든다**.
 * 팀 목록을 사업부로 거를 때 쓴다(`p.division === '반도체'` 를 적지 않는다).
 */
export function teamInDivision(
  team: { division?: Division | null; divisionRaw?: string | null } | null | undefined,
  d: Division,
): boolean {
  if (!team) return false
  if (isAllDivision(team.divisionRaw)) return true
  const raw = team.divisionRaw
  if (raw != null && String(raw).trim() !== '') {
    const code = divisionOfCode(String(raw).trim().toUpperCase())
    if (code) return code === d
    return String(raw).trim() === d
  }
  return team.division === d
}

/** 사업부 탭의 열쇠 — null 이면 전체(나머지 셋의 합). */
export type DivisionTabKey = Division | typeof ALL_DIVISION | null

/**
 * 탭 건수 — **전체는 나머지 셋의 합이다**(2026-12-02).
 *
 * 합이 맞으려면 바탕이 하나여야 한다. 탭으로 이미 거른 목록을 다시 세면 고른 탭만
 * 숫자가 남고, 전사 팀을 toDivision 으로 접으면 계측에 섞여 합이 틀어진다 — 열쇠를
 * 세는 쪽에서 받아 **그 열쇠로만** 센다.
 */
export function tabCounts<T>(
  items: readonly T[],
  keyOf: (item: T) => Division | typeof ALL_DIVISION,
): Map<DivisionTabKey, number> {
  const m = new Map<DivisionTabKey, number>()
  m.set(null, items.length)
  m.set(ALL_DIVISION, 0)
  for (const d of DIVISIONS) m.set(d, 0)
  for (const item of items) {
    const k = keyOf(item)
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  return m
}

// ── superadmin 의 선택값 저장 ─────────────────────────────────────────
// 계정별로 저장한다 — 같은 컴퓨터를 여러 사람이 쓰는 현장이 있다.
// 읽기·쓰기 모두 try/catch(비공개 모드·저장소 차단). 실패하면 저장값이 없는 것으로 보고
// 본인 팀의 사업부를 쓴다 — 사이드바 묶음 접힘(lib/menuPerms.ts)과 같은 규칙이다.

export const divisionStorageKey = (engineerId: number): string => `sidebar:division:${engineerId}`

/** 저장된 선택값. 저장된 적이 없거나 값이 깨졌으면 null. */
export function readSavedDivision(engineerId: number): Division | null {
  try {
    const raw = localStorage.getItem(divisionStorageKey(engineerId))
    return isDivision(raw) ? raw : null
  } catch {
    return null
  }
}

export function writeSavedDivision(engineerId: number, division: Division): void {
  try {
    localStorage.setItem(divisionStorageKey(engineerId), division)
  } catch {
    /* 저장 못 해도 이번 화면에서는 바뀐 사업부로 보인다 */
  }
}
