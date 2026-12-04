/**
 * 영업 활동 쓰기의 **다듬기 한 곳** (2026-12-04, 보안 2-1 ③).
 *
 * 라우트(app/api/activity/route.ts)와 하네스(scripts/activity-write-check.js)가
 * **같은 함수**를 쓴다. 규칙을 글로만 두면 두 곳이 조용히 갈라진다 —
 * lib/opportunityWrite.ts 가 포캐스트에서 쓰는 것과 같은 꼴이다.
 *
 * ⚠ **누가 고치고 지울 수 있나는 여기 없다** — `lib/activityPerm.ts` 로 옮겼다
 *   (2026-12-04, Kevin 결정). 전에는 고치기가 「내 글 ‖ 슈퍼관리자」, 지우기가
 *   「내 글 ‖ 관리 메뉴」로 **서로 달라서**, 지울 수는 있는데 고칠 수는 없는 사람이
 *   있었다. 이제 둘 다 「내 글 ‖ **admin 이상**」 하나이고, 화면과 라우트 둘이
 *   **같은 함수**(`canEditActivity`)를 부른다. 옛 이름으로 부르던 자리가 조용히
 *   남지 않게 `canWriteActivity` 는 **지웠다**(이름을 남기면 옛 규칙이 산다).
 *
 * 여기 있는 것은 **순수 함수뿐**이다(DB·화면을 모른다).
 */

// 판정은 한 곳이다 — 이 파일을 부르던 자리가 그대로 받을 수 있게 다시 내보낸다.
export { ACTIVITY_NO_DELETE, ACTIVITY_NO_EDIT, canEditActivity } from './activityPerm'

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
