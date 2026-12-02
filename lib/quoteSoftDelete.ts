/**
 * 견적 **숨기기**(소프트 삭제) — 한 곳에 모은 규칙 (2026-12-03, 2절).
 *
 * ── 왜 ───────────────────────────────────────────────────────────────────
 *   견적만 **행을 지웠다**(hard delete). 고객사·사업장·담당자·장비는 전부 숨기기인데
 *   (deleted_at) 견적은 사라졌고, 자식(품목·경비)이 CASCADE 로 함께 사라져 되돌릴 길이
 *   없었다. 지워지는 것이 금액·품목·고객·담당자라 「왜 11월 수주가 줄었나」에 답할
 *   자료 자체가 없어진다.
 *
 * ── 칸이 아직 없을 수 있다 ───────────────────────────────────────────────
 *   `db/quotes_soft_delete_20261203.sql` 은 Kevin 이 적용한다. 그 전에는
 *   `deleted_at` 이 **없으므로**
 *     · 쓰기 — 숨기기가 42703 으로 떨어진다 → 종전처럼 **행을 지운다**(오늘과 같다).
 *     · 읽기 — 그 칸을 **이름으로 부르면 조회 전체가 400** 이 된다. 그래서 거르는 일은
 *       두 갈래다: 칸을 부르지 않고 **받은 줄에서** 거르거나(isLiveQuote),
 *       부르되 **42703 이면 한 번 더** 조회한다(liveQuotes).
 *   적용 뒤에는 두 갈래 다 저절로 제 길로 간다 — 코드를 다시 고치지 않는다.
 *
 * 순수 모듈이다(조회는 받아서 돌린다) — 하네스가 그대로 돌린다.
 */

/** 숨김 표식 칸. 이름을 글자로 적는 자리는 여기 하나다. */
export const DELETED_AT = 'deleted_at'

/** 「그런 칸 없다」인가 — 42703(undefined_column) · PGRST204(스키마 캐시). */
export function isMissingDeletedAt(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false
  const code = String(error.code ?? '')
  if (code === '42703' || code === 'PGRST204') return true
  return new RegExp(DELETED_AT).test(String(error.message ?? ''))
}

/** 받은 줄이 **살아 있는가**. 칸이 없는 DB 에서는 undefined 라 늘 참이다(오늘과 같다). */
export function isLiveQuote(row: { deleted_at?: string | null } | null | undefined): boolean {
  return !!row && !row.deleted_at
}

/** 목록에서 숨긴 줄을 걷는다. */
export function liveQuotes<T extends { deleted_at?: string | null }>(rows: readonly T[] | null | undefined): T[] {
  return (rows ?? []).filter(isLiveQuote)
}

/** 숨긴 줄만 — 복구 목록이 쓴다. */
export function deletedQuotes<T extends { deleted_at?: string | null }>(rows: readonly T[] | null | undefined): T[] {
  return (rows ?? []).filter(r => !!r?.deleted_at)
}

/**
 * 조회 결과의 **최소 모양**. supabase-js 의 결과를 그대로 받으려고 느슨하게 둔다 —
 * message 는 있다고 본다(부르는 쪽이 그 글자를 쓴다).
 */
export type QueryResult<T> = {
  data: T | null
  error: { code?: string | null; message: string } | null
  /** 전체 건수 — count 를 함께 물은 조회가 돌려준다(쪽나누기). */
  count?: number | null
}

/**
 * **칸을 부르는 조회**를 안전하게 — 한 번 걸러 보고, 칸이 없으면 거르지 않고 다시 한 번.
 *
 * ```ts
 * const { data, error } = await withLiveFilter(live =>
 *   live ? base.is('deleted_at', null) : base)
 * ```
 * 두 번째 판은 숨긴 줄도 함께 온다 — 칸이 없는 DB 에는 숨긴 줄이 **없으므로** 같은 결과다.
 */
export async function withLiveFilter<T>(
  run: (live: boolean) => PromiseLike<QueryResult<T>>,
): Promise<QueryResult<T>> {
  const first = await run(true)
  if (first.error && isMissingDeletedAt(first.error)) return run(false)
  return first
}

/**
 * 숨길 때 적는 값. 칸이 없으면 부르는 쪽이 42703 을 보고 종전 길(행 지우기)로 간다.
 * `delete_reason` 은 삭제 요청이 이미 쓰던 칸이라 **덮어쓰지 않는다**(비어 있을 때만 적는다).
 */
export function hidePatch(opts: { at: string; by?: number | null; reason?: string | null }) {
  return {
    deleted_at: opts.at,
    deleted_by: opts.by ?? null,
    ...(opts.reason ? { delete_reason: opts.reason } : null),
  }
}

/** 되돌릴 때 적는 값 — 세 칸을 전부 비운다. */
export const restorePatch = () => ({ deleted_at: null, deleted_by: null })
