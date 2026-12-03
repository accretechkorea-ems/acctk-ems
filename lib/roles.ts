/**
 * 직원 **역할 세 단계** (2026-12-01, db/teams_division_roles_20261201.sql).
 *
 * ── 왜 셋인가 ─────────────────────────────────────────────────────────────
 *   지금까지는 둘뿐이었다 — 보통 사람과 `superadmin`. 그런데 실제로 필요한 자리가
 *   가운데 하나 더 있다: **제 사업부의 팀과 직원을 건사하는 사람**(계측 관리자 ·
 *   PSG 관리자). 그 사람에게 전사 권한을 주면 남의 사업부 자료까지 열리고, 아무것도
 *   주지 않으면 사람이 들어올 때마다 Kevin 을 부른다.
 *
 *     member       제 팀 메뉴만 본다.
 *     admin        **제 사업부**의 팀·직원을 보고 고친다. **역할은 못 바꾼다.**
 *     super_admin  전부. 역할도 바꾼다.
 *
 * ── 역할을 바꾸는 일만 따로 막는 까닭 ────────────────────────────────────
 *   역할은 **권한의 권한**이다. admin 이 제 역할을 올릴 수 있으면 세 단계가 한 단계가 된다.
 *
 * ── 옛 칸과의 사이 ───────────────────────────────────────────────────────
 *   `engineers.role` 이 아직 없을 수 있다(42703). 그때는 옛 `permission_level` 로 읽는다 —
 *   'superadmin' 이던 사람은 **admin** 으로 본다(super_admin 둘은 SQL 이 이름으로 짚는다).
 *   그러면 적용 전에도 화면이 돌고, 아무도 권한을 더 얻지 않는다.
 *
 * 순수 함수만 둔다 — 조회도 화면도 모른다(하네스가 그대로 돌린다).
 */

import type { Division } from './division'
import { ALL_DIVISION, DIVISIONS, isAllDivision, toDivision } from './division'
import type { DivisionTabKey } from './division'
import { adminDivisionOf, rawRole } from './permissions'
import { NEUTRAL_BG } from '@/components/common/ui'

export type Role = 'member' | 'admin' | 'super_admin'

export const ROLES: readonly Role[] = ['member', 'admin', 'super_admin']

/** super admin 은 **최소 둘**이다 — 한 사람이 쉬어도 역할을 돌려줄 사람이 남아야 한다. */
export const MIN_SUPER_ADMINS = 2

/** 마지막 한 사람을 내리려 할 때의 말. 표(트리거)와 라우트와 화면이 **같은 글자**를 쓴다. */
export const MIN_SUPER_ADMIN_MESSAGE = 'super admin은 최소 2명이어야 합니다'

/** 판정에 쓰는 직원 값. */
export type RoleUser = {
  engineer_id?: number | null
  role?: string | null
  /** 옛 칸 — role 이 아직 없을 때만 본다. */
  permission_level?: string | null
  /** 소속 팀의 사업부. 없으면 계측으로 본다. */
  perm?: { division?: Division | null } | null
  teams?: string | null
}

/**
 * 그 사람의 역할 — **칸이 없으면 옛 값으로** 떨어진다.
 * 'superadmin' 은 admin 으로 본다(super_admin 은 SQL 이 둘만 짚는다).
 */
export function roleOf(u: RoleUser | null | undefined): Role {
  // 판정은 lib/permissions.ts 한 곳이다 — 메뉴 가드와 **같은 답**이어야 한다.
  return rawRole(u as Parameters<typeof rawRole>[0])
}

export const isSuperRole = (u: RoleUser | null | undefined): boolean => roleOf(u) === 'super_admin'
export const isAdminRole = (u: RoleUser | null | undefined): boolean => roleOf(u) !== 'member'

/**
 * 그 사람이 건사하는 사업부. super_admin 은 전사라 null 이다.
 *
 * 판정은 lib/permissions.ts 의 adminDivisionOf **하나**를 지난다(2026-12-02) —
 * 메뉴가 열리는 범위와 직원 표가 보이는 범위가 어긋나면 안 된다. 전에는 여기서
 * toDivision 으로 접었는데, 그러면 **전사(ALL) 팀과 모르는 값이 계측으로** 보였다
 * (전사 팀에는 admin 을 두지 않으므로 그 길은 닫혀 있어야 한다).
 */
export function adminDivision(u: RoleUser | null | undefined): Division | null {
  return adminDivisionOf(u as Parameters<typeof adminDivisionOf>[0])
}

/**
 * 그 사업부의 팀·직원을 **볼 수 있나**.
 *   super_admin 전부 · admin 제 사업부만 · member 아무것도.
 */
export function canSeeDivision(u: RoleUser | null | undefined, division: Division): boolean {
  const role = roleOf(u)
  if (role === 'super_admin') return true
  if (role === 'admin') return adminDivision(u) === division
  return false
}

/** 그 직원을 **고칠 수 있나**(이름·팀·상태 따위). 역할은 아래 따로 묻는다. */
export function canEditEngineer(u: RoleUser | null | undefined, target: { division?: unknown }): boolean {
  return canSeeDivision(u, toDivision(target.division))
}

/** **역할을 바꿀 수 있나** — super_admin 만. */
export function canEditRole(u: RoleUser | null | undefined): boolean {
  return roleOf(u) === 'super_admin'
}

/**
 * 그 사람의 역할을 지금 바꿀 수 있나 — 바꿀 수 없으면 **까닭**을 돌려준다.
 *
 *   · super_admin 이 아니면 아예 못 바꾼다.
 *   · super_admin 이 딱 둘뿐일 때 그 둘 중 하나를 내리는 것은 막는다 —
 *     한 사람만 남으면 그 사람이 쉬는 동안 역할을 돌려줄 사람이 없다.
 */
export function roleChangeBlocked(input: {
  me: RoleUser | null | undefined
  /** 바꾸려는 사람의 지금 역할. */
  current: Role
  next: Role
  /** 지금 super_admin 이 몇 명인가. */
  superCount: number
}): string | null {
  if (!canEditRole(input.me)) return '역할은 super admin 만 바꿀 수 있습니다'
  if (input.current === input.next) return null
  if (input.current === 'super_admin' && input.superCount <= MIN_SUPER_ADMINS) {
    return MIN_SUPER_ADMIN_MESSAGE
  }
  return null
}

/**
 * 역할 칩에 적는 글자 — admin 은 **어느 사업부의** 관리자인지까지 적는다.
 *
 * 2026-12-02 — 사업부를 모르면 **계측이라고 적지 않는다**(전에는 `?? '계측'` 였다).
 * 모르는 것을 한쪽으로 접으면 화면이 거짓을 말한다 — 그냥 「관리자」로 둔다.
 */
export function roleLabel(role: Role, division?: Division | null): string {
  if (role === 'super_admin') return 'super admin'
  if (role === 'admin') return division ? `${division} 관리자` : '관리자'
  return 'member'
}

/**
 * 역할 칩의 색 — 디자인 표의 값만 쓴다.
 *   super admin 파랑 · 관리자 노랑 · member 회색
 */
// 값은 **토큰을 부른다** — 손으로 적으면 직접 표기를 세는 하네스가 막는다
// (scripts/color-token-check.js). 노랑만 토큰이 따로 없어 경고 토큰을 쓴다.
export const ROLE_CHIP: Readonly<Record<Role, { bg: string; fg: string }>> = {
  super_admin: { bg: 'var(--color-brand-tint)', fg: 'var(--color-brand)' },
  admin: { bg: 'var(--color-warning-tint)', fg: 'var(--color-warning)' },
  // 중립 배경은 CSS 토큰이 따로 없다(디자인 표의 값이다) — 그 하나만 손으로 적는다.
  member: { bg: NEUTRAL_BG, fg: 'var(--color-text-secondary)' },
}

// ── 전사 팀 (2026-12-02) ──────────────────────────────────────────────────
/**
 * **전사 팀에는 관리자를 두지 않는다.**
 *
 * admin 은 「제 사업부를 건사하는 사람」이다. 두 사업부를 다 보는 팀에 그 역할을 주면
 * 「제 사업부」가 없어 범위가 통째로 열린다 — 그것은 super admin 이다.
 */
export const ADMIN_NOT_FOR_ALL = '전사 팀에는 관리자를 둘 수 없습니다'

/**
 * **라우트의 관리자 문** — `loadCaller({ kind: 'superadmin' })` 가 이것을 본다 (2026-12-02).
 *
 * ── 왜 따로 있나 ───────────────────────────────────────────────────────
 *   그 문은 `isSuperAdmin`(옛 `permission_level` 만 보는 깃발)이 지키고 있었다. 역할 칸이
 *   생긴 뒤로는 깃발이 비어도 super admin 일 수 있어서, **role 만 있는 사람이 라우트에서
 *   막혔다**(화면은 열리는데 저장이 403 이 되는 모양이다).
 *
 *   그런데 `roleOf` 를 그대로 쓸 수는 없다 — 그쪽은 옛 깃발 `superadmin` 을 **admin 으로**
 *   접는다(아무도 권한을 더 얻지 않는 쪽으로 기운 규칙이다). 그 규칙을 라우트 문에 그대로
 *   쓰면 **지금 들어오는 사람들이 전부 막힌다**(role 칸을 채우기 전이다).
 *
 *   그래서 이 문만 「**role 이 있으면 role 로, 없으면 옛 깃발로**」다 —
 *     role = super_admin        → 통과
 *     role = admin · member     → 막는다 (깃발이 superadmin 이어도)
 *     role 이 비었고 깃발 superadmin → 통과 (칸을 채우기 전의 다리)
 *
 *   role 칸이 다 채워지면 이 함수는 role 만 보게 된다 — 깃발 줄은 그때 걷는다.
 */
export function isSuperAdminGate(u: RoleUser | null | undefined): boolean {
  if (!u) return false
  const raw = String((u as { role?: unknown }).role ?? '').trim()
  if (raw) return raw === 'super_admin'
  return String(u.permission_level ?? '').trim() === 'superadmin'
}

/**
 * 사업부 탭 — **전체 · 전사 · 계측(MEA) · 반도체(SEM)** 넷, 이 순서(2026-12-02).
 *
 * super admin 에게는 넷 다, admin 에게는 **전체(제 사업부만)와 제 사업부** 둘만 선다.
 * 깃발이 아니라 role 로 가른다 — 역할 칸이 생긴 뒤로는 깃발이 비어도 super admin 일
 * 수 있다(roleOf → rawRole).
 */
export function divisionTabsFor(
  u: RoleUser | null | undefined,
  division?: Division | null,
): DivisionTabKey[] {
  if (roleOf(u) === 'super_admin') return [null, ALL_DIVISION, ...DIVISIONS]
  if (roleOf(u) === 'admin' && division) return [null, division]
  return [null, ...DIVISIONS]
}

/** 그 팀(사업부 원본 값)에 admin 을 둘 수 있나. super_admin 은 팀을 가리지 않는다. */
export function adminAllowedFor(divisionRaw: unknown): boolean {
  return !isAllDivision(divisionRaw)
}
