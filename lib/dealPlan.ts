/**
 * 포캐스트의 **예정** — 아직 오지 않은 일 한 줄 (2026-11-30).
 *
 * ── 왜 한 줄로 적나 ─────────────────────────────────────────────────────────
 *   상세 모달의 입력줄은 하나다:  [종류 ▾] [내용] [날짜] [＋ 기록]
 *   그 **날짜 하나**로 갈린다 —
 *     오늘 이후 → 예정(`tasks` 한 줄, ref_type 'forecast')
 *     오늘·이전 → 활동(`sales_activities` 한 줄)
 *   적는 사람은 「할 일인가 활동인가」를 고르지 않는다. 날짜를 적으면 그것이 답이다.
 *
 *   예정을 체크하면 **같은 종류·내용으로 오늘 활동**이 생기고 그 할 일이 끝난다.
 *   「하기로 한 일」이 「한 일」로 넘어가는 길이 한 번의 체크다.
 *
 * 순수 함수다 — DB 도 브라우저도 모른다.
 */

/** 예정 한 줄(화면이 읽는 모양). `tasks` 의 줄에서 쓰는 칸만 적는다. */
export type DealPlan = {
  task_id: number
  title: string
  due_date: string | null
  done_at: string | null
  engineer_id?: number | null
  created_by?: number | null
  /**
   * 무슨 일인가 — 방문 미팅·전화 … (`db/tasks_kind_20261130.sql` 의 activity_type).
   * **그 칸이 아직 없으면 undefined** 다. 그때는 종류 없이 「예정」으로만 선다.
   */
  activity_type?: string | null
  memo?: string | null
}

/** 날짜 하나로 갈린다 — 오늘 **이후**면 예정이다. */
export const isPlanDate = (date: string, today: string): boolean => date > today

/** 기한이 지났나 — 지난 예정은 날짜를 빨갛게 적고 「· 지남」을 붙인다. */
export const planIsLate = (p: Pick<DealPlan, 'due_date' | 'done_at'>, today: string): boolean =>
  !p.done_at && !!p.due_date && p.due_date < today

/**
 * 예정을 체크했을 때 **남길 활동**.
 *
 * 날짜는 **오늘**이다 — 기한이 아니라. 「12-03 에 하기로 했는데 12-05 에 했다」가
 * 사실이고, 기한을 적으면 하지 않은 날에 한 것으로 남는다.
 */
export function planToActivity(p: DealPlan, today: string, fallbackType: string): {
  activity_date: string
  activity_type: string
  content: string
} {
  return {
    activity_date: today,
    activity_type: (p.activity_type ?? '').trim() || fallbackType,
    content: p.title,
  }
}

/** 예정만, 기한이 이른 것부터. 기한이 없는 줄은 뒤에 선다. */
export function sortPlans(plans: readonly DealPlan[]): DealPlan[] {
  return [...plans].filter(p => !p.done_at).sort((a, b) => {
    const x = a.due_date ?? '9999-12-31'
    const y = b.due_date ?? '9999-12-31'
    return x === y ? a.task_id - b.task_id : x.localeCompare(y)
  })
}
