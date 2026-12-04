/**
 * 영업 활동(`sales_activities`)을 **고치고 지우는 권한 한 곳** (2026-12-04, Kevin 결정).
 *
 * ── 규칙 ──────────────────────────────────────────────────────────────────
 *
 *     **내 글**(engineer_id = 나) ‖ **role 이 admin · super_admin**
 *
 *   고치기와 지우기가 **같은 규칙**이다. 화면은 그 밖이면 단추를 내지 않고,
 *   라우트는 같은 판정으로 **403** 을 준다(화면만 가리면 콘솔로 지나간다).
 *
 * ── 전에는 어땠나 — 셋이 서로 달랐다 ──────────────────────────────────────
 *
 *     고치기(화면·라우트)  내 글 ‖ **슈퍼관리자**        ← 가장 좁았다
 *     지우기(화면·라우트)  내 글 ‖ **관리 메뉴 권한**    ← 메뉴로 판정했다
 *
 *   그래서 **지울 수는 있는데 고칠 수는 없는** 사람이 있었다(관리 메뉴가 열린 admin).
 *   지우는 쪽이 더 센 일인데 더 넓었다 — 거꾸로다. 그리고 「관리 메뉴가 열렸나」는
 *   역할이 아니라 **팀 설정**에서 오는 값이라, 팀 설정을 건드리면 남의 활동을 지울
 *   권한이 조용히 따라 움직였다. 이제 **역할 하나**로 가른다.
 *
 * ── 누가 얻고 누가 잃나 — 2026-12-04 실측(재직 90명) ─────────────────────
 *
 *     얻는다  role 이 admin 인 **3명** — 지울 수는 있었는데 고칠 수는 없었다.
 *     잃는다  일반인데 팀의 「관리」 메뉴가 열려 **남의 활동을 지울 수 있던 7명**
 *             (임원 2 · 경영지원 5). 자기 글은 그대로 지운다.
 *
 *   ⚠ **판단 필요** — 잃는 7명 중 임원 2명이 있다. 「임원은 남의 활동도 지운다」가
 *     필요하면 그 사람들의 `role` 을 admin 으로 올리는 것이 길이다(메뉴로 권한을
 *     주는 길로 되돌리지 않는다 — 그러면 다시 조용히 움직인다).
 *
 * ── 왜 `isAdminRole` 인가 ─────────────────────────────────────────────────
 *   `role` 칸이 있으면 그것을 보고, 비었으면 옛 깃발(`permission_level`)로 떨어진다
 *   (lib/permissions.ts 의 `rawRole` — 깃발이 `superadmin`·`admin` 이면 admin 으로 본다).
 *   그래서 role 칸을 다 채우기 전에도 **지금 권한을 가진 사람이 잃지 않는다**.
 *
 * ⚠ **내 번호를 모르면 내 글도 못 고친다**(fail-closed). engineer 줄이 없는 계정이
 *   남의 글을 「주인 없는 줄」로 집어 가면 안 된다 — 주인이 비어 있는 줄도 같다.
 *
 * 순수 함수다 — 화면도 DB 도 모른다(scripts/activity-perm-check.js 가 그대로 돌린다).
 */

import { isAdminRole, type RoleUser } from './roles'

/** 판정에 쓰는 「그 줄」 — 주인 번호만 본다. */
export type ActivityRow = { engineer_id?: number | null } | null | undefined

/** 판정에 쓰는 「나」 — 역할 칸과 옛 깃발을 함께 받는다(둘 다 `RoleUser` 가 안다). */
export type ActivityMe = (RoleUser & { engineer_id?: number | null }) | null | undefined

/** 그 줄을 **고치거나 지울 수 있나**. 고치기·지우기가 같은 답을 쓴다. */
export function canEditActivity(row: ActivityRow, me: ActivityMe): boolean {
  if (!me) return false
  if (isAdminRole(me)) return true
  const mine = me.engineer_id ?? null
  if (mine == null || !row) return false
  return row.engineer_id != null && row.engineer_id === mine
}

/** 막혔을 때 하는 말 — 화면도 라우트도 이 글자를 쓴다. */
export const ACTIVITY_NO_EDIT = '내가 쓴 기록이거나 관리자여야 고칠 수 있습니다'
export const ACTIVITY_NO_DELETE = '내가 쓴 기록이거나 관리자여야 지울 수 있습니다'
