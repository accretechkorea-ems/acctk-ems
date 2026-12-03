/**
 * 영업 활동 쓰기의 **판정과 다듬기 한 곳** (2026-12-04, 보안 2-1 ③).
 *
 * 라우트(app/api/activity/route.ts)와 하네스(scripts/activity-write-check.js)가
 * **같은 함수**를 쓴다. 규칙을 글로만 두면 두 곳이 조용히 갈라진다 —
 * lib/opportunityWrite.ts 가 포캐스트에서 쓰는 것과 같은 꼴이다.
 *
 * 여기 있는 것은 **순수 함수뿐**이다(DB·화면을 모른다).
 */

/** 고칠 수 없을 때 하는 말 — 화면도 이 글자를 받는다. */
export const ACTIVITY_NOT_MINE = '내가 쓴 기록만 고칠 수 있습니다'

export type ActivityCaller = { me: number | null; superAdmin: boolean }

/**
 * **그 줄을 고칠 수 있나.**
 *
 * 내가 쓴 줄이거나 슈퍼관리자다 — 화면의 `canEditActivity` 와 같은 규칙이다
 * (components/home/list/CompanyPane.tsx).
 *
 * ⚠ 내 번호를 모르면(engineer 줄이 없는 계정) **아무것도 못 고친다**(fail-closed).
 *   주인이 비어 있는 줄도 마찬가지다 — 「모르는 사람 = 나」가 되면 안 된다.
 * ⚠ 지우기(app/api/activity-delete)는 「내 글 ‖ **관리 메뉴**」로 더 넓다.
 *   넓은 쪽으로 맞추지 않았다 — 지금 화면이 내는 단추가 이 규칙이고,
 *   넓히는 것은 **기능 변경**이다.
 */
export function canWriteActivity(
  caller: ActivityCaller,
  row: { engineer_id?: number | null } | null | undefined,
): boolean {
  if (caller.superAdmin) return true
  if (caller.me == null || !row) return false
  return row.engineer_id != null && row.engineer_id === caller.me
}

/** 라우트가 실제로 쓰는 칸 — 담기·고치기가 **같은 목록**을 쓴다. */
export type ActivityPatch = {
  opportunity_id: number | null
  activity_date: string
  activity_type: string
  contact_id: number | null
  content: string
}

export const asActivityId = (v: unknown): number | null => {
  const n = Number(v)
  return Number.isInteger(n) && n > 0 ? n : null
}

/** 날짜는 `YYYY-MM-DD` 만 받는다 — 시각이 붙으면 날짜별 셈이 어긋난다. */
const asDate = (v: unknown): string | null =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null

/**
 * 보낸 값을 **다듬는다**. 틀리면 사람의 말로 까닭을 돌려준다(400 용).
 *
 * ⚠ 빈 글은 받지 않는다. 전에는 화면이 `content.trim()` 만 하고 보냈으므로
 *   공백만 적은 줄이 담길 수 있었다 — 타임라인에 빈 줄로 선다.
 */
export function activityPatch(body: Record<string, unknown>):
  { error: string } | { patch: ActivityPatch } {
  const activity_date = asDate(body?.activityDate)
  if (!activity_date) return { error: '날짜를 고르세요' }
  const activity_type = String(body?.activityType ?? '').trim()
  if (!activity_type) return { error: '활동 종류를 고르세요' }
  const content = String(body?.content ?? '').trim()
  if (!content) return { error: '내용을 적으세요' }
  return {
    patch: {
      opportunity_id: asActivityId(body?.opportunityId),
      activity_date,
      activity_type,
      contact_id: asActivityId(body?.contactId),
      content,
    },
  }
}
