'use client'

/**
 * 설정 분류표 쓰기를 **라우트에 보내는 한 줄** (2026-12-04, 2부 2절 ④).
 *
 * `lib/quoteCategories.ts` 와 `lib/activityTypes.ts` 가 함께 쓴다 — 두 파일에 같은
 * `fetch` 를 열 벌 적지 않으려고 여기 하나를 둔다.
 *
 * ── 글자를 **여기서 만들지 않는다** ───────────────────────────────────────
 *   두 lib 이 제 문구를 갖고 있다(`typeErrorMessage` · `categoryErrorMessage`). 그
 *   문구가 화면에 뜨던 글자라, 라우트가 제 말로 바꿔 보내면 **화면 글자가 바뀐다**.
 *   그래서 이 함수는 **낱말(code)과 안전한 한 문장**을 그대로 돌려주고, 부르는 쪽이
 *   제 매핑에 넣는다 — `typeErrorMessage({ code, message })` 꼴이다.
 *   아는 낱말이면 lib 의 글자가 이기고, 모르면 라우트의 문장이 쓰인다.
 *
 * ── 문을 **낱말로** 바꿔 준다 ─────────────────────────────────────────────
 *   `loadCaller` 가 막으면 몸통이 `{ error: 'Unauthorized' | 'Forbidden' }` 다
 *   (라우트 46곳·72곳이 그 글자라 바꿀 수 없다). 그 영어가 화면에 뜨면 안 되므로
 *   **낱말이 비어 있는 401·403 은 `42501` 로 바꿔** 보낸다 — 그러면 두 lib 의 제
 *   권한 문구(「…는 슈퍼관리자만 바꿀 수 있습니다」)가 그대로 뜬다.
 */

export type SettingPostResult =
  | { ok: true }
  | { ok: false; code: string; message: string }

/** 연결이 끊겼을 때. DB 가 거절한 것과 **다른 일**이라 글자가 다르다. */
const OFFLINE = '저장하지 못했습니다 — 연결을 확인해주세요'

export async function postSettingType(
  body: Record<string, unknown>,
): Promise<SettingPostResult> {
  const res = await fetch('/api/setting-type', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null)
  if (!res) return { ok: false, code: '', message: OFFLINE }

  const json = await res.json().catch(() => null) as { error?: string; code?: string } | null
  if (res.ok) return { ok: true }

  const code = String(json?.code ?? '')
  // 문(401·403)에 막힌 것은 **권한 문제**다 — 영어 글자를 화면에 내지 않는다.
  const asPermission = code === '' && (res.status === 401 || res.status === 403)
  return {
    ok: false,
    code: asPermission ? '42501' : code,
    message: json?.error ?? '저장하지 못했습니다',
  }
}
