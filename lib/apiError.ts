/**
 * **DB 가 한 말을 사람에게 그대로 보여 주지 않는다** (2026-12-02, 5절 — 보안 중-7).
 *
 * ── 무엇이 문제였나 ───────────────────────────────────────────────────────
 *   라우트 아홉 곳, 쉰 자리가 `NextResponse.json({ error: err.message })` 였다.
 *   그러면 브라우저에 이런 글자가 그대로 간다 —
 *     `duplicate key value violates unique constraint "quotes_quote_number_key"`
 *     `permission denied for table engineers`
 *     `column "left_at" of relation "engineers" does not exist`
 *   표 이름·칸 이름·제약 이름·권한 구조가 한 줄에 다 들어 있다. 그것만으로 뚫리지는
 *   않지만, 안을 들여다볼 사람에게 **지도를 쥐여 주는** 일이다. 그리고 그 글자는
 *   사람에게도 쓸모가 없다 — 「무엇을 어떻게 하라」가 없다.
 *
 * ── 어떻게 바꿨나 ─────────────────────────────────────────────────────────
 *   **까닭을 아는 코드**는 사람의 말로 바꾸고, 모르는 것은 한 문장으로 덮는다.
 *   자세한 내용은 **로그에만** 남긴다 — 그래서 이 함수는 글자를 만들면서 로그도 적는다.
 *   (부르는 자리가 쉰 곳이라, 자세한 내용을 잃지 않으면서 한 번에 고칠 길이 이것뿐이었다.
 *    순수하지 않은 것을 알고 둔다 — 하네스는 로그를 가로채 돌린다.)
 */

/** PostgREST·Postgres 가 돌려주는 오류의 모양(우리가 보는 칸만). */
export type DbErrorLike = {
  code?: string | null
  message?: string | null
  details?: string | null
  hint?: string | null
}

/** 아는 까닭 — 사람의 말로. 여기 없는 코드는 아래 기본 문장으로 덮는다. */
export const DB_MESSAGES: Readonly<Record<string, string>> = {
  '23505': '이미 같은 값이 있습니다',
  '23503': '연결된 자료가 있어 처리할 수 없습니다',
  '23514': '값이 규칙에 맞지 않습니다',
  '23502': '빠진 값이 있습니다',
  '22P02': '값의 모양이 올바르지 않습니다',
  '42501': '권한이 없습니다',
  // 칸·표가 아직 없는 DB — 「관리자에게」가 사람이 할 수 있는 유일한 다음 걸음이다.
  '42703': 'DB 적용이 필요합니다 — 관리자에게 알려 주세요',
  '42P01': 'DB 적용이 필요합니다 — 관리자에게 알려 주세요',
  PGRST204: 'DB 적용이 필요합니다 — 관리자에게 알려 주세요',
  PGRST205: 'DB 적용이 필요합니다 — 관리자에게 알려 주세요',
}

/** 아무것도 모를 때의 한 문장. */
export const DB_FALLBACK = '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요'

/**
 * 오류 → **사람에게 보여 줄 글자**. 자세한 것은 로그로 간다.
 *
 * @param err 조회·쓰기가 돌려준 오류
 * @param tag 로그 앞에 붙일 이름(라우트 이름). 없어도 된다.
 */
export function dbMessage(err: DbErrorLike | null | undefined, tag = 'db'): string {
  const code = String(err?.code ?? '')
  // 자세한 내용은 **여기에만** 남는다 — 응답으로 나가지 않는다.
  console.error(`[${tag}] DB 오류`, { code, message: err?.message, details: err?.details, hint: err?.hint })
  return DB_MESSAGES[code] ?? DB_FALLBACK
}
