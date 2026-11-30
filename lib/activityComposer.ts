/**
 * 활동 기록 **Composer** 가 쓰는 규칙 — 화면을 모르는 순수 함수만 (2026-11-30).
 *
 * ── 왜 따로 두나 ───────────────────────────────────────────────────────────
 *   「자주 쓰는 종류 셋」과 「이 날짜는 예정인가」는 **화면에서 보기 어려운 규칙**이다.
 *   컴포넌트 안에 두면 하네스가 그것을 보려고 창을 통째로 그려야 하고, 그러면 무엇이
 *   틀렸는지 알 수 없다. 여기 두면 값을 넣어 보고 답을 견줄 수 있다.
 */

/** 아무 자국이 없을 때 보여 줄 셋. 이 회사에서 가장 흔한 세 가지다. */
export const COMPOSER_DEFAULT_TYPES = ['전화', '방문 미팅', '메모'] as const

/** 오늘까지의 날짜 — 그대로 활동이 된다. */
export const COMPOSER_HINT = '적으면 활동 이력에 남습니다 · Ctrl+Enter'
/** 앞날 — 할 일로 올라간다. */
export const COMPOSER_PLAN_HINT = '타임라인 「예정」에 올라가고, 체크하면 활동이 됩니다'

/**
 * 그 날짜는 **예정**인가 — 오늘보다 뒤면 예정이다.
 *
 * 글자끼리 견준다('YYYY-MM-DD' 는 사전순 = 시간순이다). Date 로 바꾸면 시간대가 끼어들어
 * 밤 11시에 적은 「오늘」이 내일이 되는 일이 생긴다.
 */
export function isPlanDate(date: string | null | undefined, today: string): boolean {
  const d = String(date ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && d > today
}

/** 셈에 쓰는 활동 한 줄 — 읽는 칸만 적는다. */
export type ComposerActivityRow = {
  activity_type?: string | null
  engineer_id?: number | null
  activity_date?: string | null
}

/**
 * **이 사람이 최근 가장 많이 쓴 종류** 셋.
 *
 *   ① 그 사람이 쓴 줄만 센다. 한 줄도 없으면 **전원의 줄**로 센다(새로 온 사람도
 *     빈 칩 셋을 보지 않는다).
 *   ② 횟수가 같으면 **최근에 쓴 것**이 앞이다.
 *   ③ 그래도 셋이 안 차면 기본 셋에서 **겹치지 않는 것**으로 채운다.
 *
 * 돌려주는 것은 늘 `limit` 개(자국이 하나도 없으면 기본 셋 그대로).
 */
export function frequentActivityTypes(
  rows: readonly ComposerActivityRow[],
  engineerId: number | null | undefined,
  limit = 3,
  fallback: readonly string[] = COMPOSER_DEFAULT_TYPES,
): string[] {
  const named = rows.filter(r => String(r.activity_type ?? '').trim())
  const mine = engineerId == null ? [] : named.filter(r => r.engineer_id === engineerId)
  const pool = mine.length > 0 ? mine : named

  const count = new Map<string, number>()
  const last = new Map<string, string>()
  for (const r of pool) {
    const t = String(r.activity_type).trim()
    count.set(t, (count.get(t) ?? 0) + 1)
    const d = String(r.activity_date ?? '')
    if (d > (last.get(t) ?? '')) last.set(t, d)
  }

  const ranked = [...count.keys()].sort((a, b) => {
    const c = (count.get(b) ?? 0) - (count.get(a) ?? 0)
    if (c !== 0) return c
    return (last.get(b) ?? '').localeCompare(last.get(a) ?? '')
  }).slice(0, limit)

  for (const f of fallback) {
    if (ranked.length >= limit) break
    if (!ranked.includes(f)) ranked.push(f)
  }
  return ranked.slice(0, limit)
}
