/**
 * 활동 기록 **Composer** 가 쓰는 규칙 — 화면을 모르는 순수 함수만 (2026-11-30).
 *
 * ── 왜 따로 두나 ───────────────────────────────────────────────────────────
 *   「자주 쓰는 종류 셋」과 「이 날짜는 예정인가」는 **화면에서 보기 어려운 규칙**이다.
 *   컴포넌트 안에 두면 하네스가 그것을 보려고 창을 통째로 그려야 하고, 그러면 무엇이
 *   틀렸는지 알 수 없다. 여기 두면 값을 넣어 보고 답을 견줄 수 있다.
 */

/**
 * 포캐스트 Composer 의 **종류 여섯** (2026-12-02).
 *
 * 전에는 「전화 · 방문 미팅 · 메모」 셋이었고, DB 목록(activity_types)에는 「리드 등록」과
 * 「A/S」가 섞여 있었다 — 둘 다 **이 창에서 적을 일이 아니다**(리드는 접수 화면이,
 * A/S 는 서비스 기록이 맡는다). 대신 포캐스트에서 실제로 적는 두 단계
 * 「견적제출 · 협상」을 넣는다.
 *
 * 정본은 `public.activity_types` 표다(lib/activityTypes.ts) — 그 표를 맞추는 초안이
 * db/activity_types_forecast_20261202.sql 이다. 여기 적은 여섯은 **표가 아직 그대로일
 * 때 쓰는 기본값**이고, 표가 맞춰지면 그쪽이 이긴다.
 */
export const COMPOSER_DEFAULT_TYPES = ['전화상담', '방문미팅', '사양검토', '견적제출', '협상', '경쟁입찰'] as const

/** 이 창에서 **빼는** 종류 — 적을 자리가 따로 있다. */
export const COMPOSER_EXCLUDED_TYPES = ['리드 등록', 'A/S'] as const

/**
 * 고를 수 있는 종류 — DB 목록에서 **빼는 것을 빼고**, 비면 기본 여섯으로 떨어진다.
 * 이름이 띄어쓰기만 다른 것은 같은 것으로 본다(아래 typeKey).
 */
export function composerTypes(fromDb: readonly string[]): string[] {
  const drop = new Set(COMPOSER_EXCLUDED_TYPES.map(typeKey))
  const kept: string[] = []
  const seen = new Set<string>()
  for (const t of fromDb) {
    const k = typeKey(t)
    if (!k || drop.has(k) || seen.has(k)) continue
    seen.add(k)
    kept.push(String(t).trim())
  }
  // 기본 여섯 가운데 목록에 없는 것은 **뒤에 보탠다** — 표를 맞추기 전에도 고를 수 있게.
  for (const d of COMPOSER_DEFAULT_TYPES) {
    if (seen.has(typeKey(d))) continue
    seen.add(typeKey(d))
    kept.push(d)
  }
  return kept
}

/**
 * 종류 이름의 **열쇠** — 공백을 턴다(2026-12-02).
 *
 * 「방문 미팅」과 「방문미팅」이 자료에 둘 다 있어, 자주 쓰는 칩이 **같은 종류를 둘로**
 * 세고 있었다. 띄어쓰기만 다른 것은 같은 것으로 묶는다. 보여 주는 글자는 **먼저 만난
 * 쪽**을 그대로 쓴다 — 우리가 이름을 고쳐 적지 않는다(자료를 고치는 일은 따로다).
 */
export const typeKey = (v: unknown): string => String(v ?? '').replace(/\s+/g, '').trim()

/** 오늘까지의 날짜 — 그대로 활동이 된다. */
export const COMPOSER_HINT = '적으면 활동 이력에 남습니다 · Ctrl+Enter'
/** 앞날 — 할 일로 올라간다. */
export const COMPOSER_PLAN_HINT = '타임라인 「예정」에 올라가고, 체크하면 활동이 됩니다'

/**
 * 내용 칸의 안내 글 — **날짜가 무엇을 가르는지**를 그 자리에서 말한다(2026-12-02).
 * 전에는 「무엇을 했는지 / 무엇을 할지」였다. 날짜 하나로 활동과 할 일이 갈리는데,
 * 그 규칙을 사람이 외우고 있어야 했다.
 */
export const COMPOSER_PLACEHOLDER =
  '무엇을 했는지 / 할지 적으세요 — 날짜가 오늘 이후면 할 일로, 오늘이나 지난 날짜면 활동으로 기록됩니다'

/** 접힘 줄의 글자. ✎ 는 두지 않는다(2026-12-02) — 글자가 이미 그 뜻이다. */
export const COMPOSER_COLLAPSED_LABEL = '기록 추가…'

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

  /**
   * 셈은 **공백을 턴 열쇠**로 묶는다(2026-12-02) — 「방문 미팅」과 「방문미팅」이 자료에
   * 둘 다 있어 같은 종류가 칩 둘로 섰다. 보여 주는 글자는 **먼저 만난 쪽**이다.
   */
  const count = new Map<string, number>()
  const last = new Map<string, string>()
  const label = new Map<string, string>()
  for (const r of pool) {
    const raw = String(r.activity_type).trim()
    const k = typeKey(raw)
    if (!k) continue
    if (!label.has(k)) label.set(k, raw)
    count.set(k, (count.get(k) ?? 0) + 1)
    const d = String(r.activity_date ?? '')
    if (d > (last.get(k) ?? '')) last.set(k, d)
  }

  const ranked = [...count.keys()].sort((a, b) => {
    const c = (count.get(b) ?? 0) - (count.get(a) ?? 0)
    if (c !== 0) return c
    return (last.get(b) ?? '').localeCompare(last.get(a) ?? '')
  }).slice(0, limit).map(k => label.get(k) ?? k)

  const have = new Set(ranked.map(typeKey))
  for (const f of fallback) {
    if (ranked.length >= limit) break
    if (have.has(typeKey(f))) continue
    have.add(typeKey(f))
    ranked.push(f)
  }
  return ranked.slice(0, limit)
}

/**
 * 띄어쓰기만 다른 **같은 이름 묶음** — 자료를 고치지 않고 **알려 주기만** 한다.
 * 돌려주는 것은 열쇠당 실제로 쓰인 이름들이다(둘 이상인 것만).
 */
export function spacingDuplicates(rows: readonly ComposerActivityRow[]): Record<string, string[]> {
  const seen = new Map<string, Set<string>>()
  for (const r of rows) {
    const raw = String(r.activity_type ?? '').trim()
    const k = typeKey(raw)
    if (!k) continue
    const set = seen.get(k) ?? new Set<string>()
    set.add(raw)
    seen.set(k, set)
  }
  const out: Record<string, string[]> = {}
  for (const [k, set] of seen) {
    if (set.size > 1) out[k] = [...set].sort()
  }
  return out
}
