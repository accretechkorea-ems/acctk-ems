/**
 * 로그아웃 **사유**와 그 기록 — 순수 모듈 (2026-12-03).
 *
 * ── 왜 끊는 코드와 갈라 두나 ───────────────────────────────────────────────
 *   끊는 일(lib/session/logout.ts)은 브라우저 전용이다(`'use client'` · 캐시를 버리고
 *   쿠키를 지운다). 그런데 **사유 글자와 로그인 주소**는 세 군데가 함께 쓴다 —
 *   브라우저·미들웨어(Edge)·로그인 화면. 미들웨어는 브라우저 모듈을 가져올 수 없다.
 *
 *   그래서 **이름과 판정만** 여기 둔다. import 가 없고 모듈을 읽는 것만으로는
 *   아무 일도 하지 않는다(window 는 함수 안에서만 만진다).
 */

/**
 * 끊는 까닭 — **이 일곱뿐이다.**
 *
 *   idle            무활동 한도를 넘었다(그 사람이 쉬었다).
 *   refresh_invalid 토큰을 갱신할 수 없다 — refresh token 이 **정말** 무효다.
 *   user            사람이 눌렀다(사이드바·비밀번호 화면의 로그아웃).
 *   remote_signed_out 다른 창에서 끊겼다(같은 브라우저의 다른 탭).
 *   forced_password 비밀번호를 먼저 바꿔야 하는데 그 화면에서 나가려 했다.
 *   resigned        퇴사 처리된 계정이다.
 *   no_session      세션이 아예 없다(토큰이 없거나 무효다).
 *
 * ⚠ **망 오류·5xx·429 는 사유가 아니다.** 못 물어본 것을 「없는 사람」으로 보면
 *   쓰던 사람이 튕긴다 — 그 판정은 하지 않는다(아래 isTransientAuthError).
 */
export const LOGOUT_REASONS = [
  'idle', 'refresh_invalid', 'user', 'remote_signed_out', 'forced_password',
  'resigned', 'no_session',
] as const
export type LogoutReason = (typeof LOGOUT_REASONS)[number]

/** 세션이 아예 없어 보낼 때의 사유 값 — 미들웨어가 쓴다. */
export const NO_SESSION_REASON: LogoutReason = 'no_session'

/**
 * 사람에게 보여 줄 한 마디 — 로그인 화면 아래의 작은 글씨.
 *
 * 색은 토큰이 정한다(lib/textTokens.ts 의 TEXT_DISABLED). 글자는 여기 둔다 —
 * 사유 목록과 **같은 자리**에 있어야 하나를 더할 때 다른 하나를 잊지 않는다.
 */
export const LOGOUT_REASON_TEXT: Readonly<Record<LogoutReason, string>> = {
  idle: '활동이 없어 자동 로그아웃되었습니다',
  refresh_invalid: '로그인 정보가 만료되어 다시 로그인이 필요합니다',
  user: '로그아웃했습니다',
  remote_signed_out: '다른 창에서 로그아웃되었습니다',
  forced_password: '비밀번호를 바꿔야 계속 쓸 수 있습니다',
  resigned: '퇴사 처리된 계정입니다',
  no_session: '로그인이 필요합니다',
}

/** 저장 안 한 일이 있었을 때 덧붙이는 한 마디. */
export const HELD_WORK_NOTE = '하던 작업은 저장되지 않았습니다'

/** 로그인 화면. 사유는 ?reason= 으로 붙는다. */
export const LOGIN_PATH = '/login'

/** 그 사유로 갈 로그인 주소. */
export function loginPathFor(reason: LogoutReason): string {
  return `${LOGIN_PATH}?reason=${reason}`
}

/** 그 글자가 사유인가 — 주소·저장소에서 읽은 값을 믿지 않는다. */
export function isLogoutReason(v: unknown): v is LogoutReason {
  return typeof v === 'string' && (LOGOUT_REASONS as readonly string[]).includes(v)
}

/**
 * **못 물어본 것인가** — 망·서버 쪽 일시적 실패인가 (2026-12-03).
 *
 * ── 왜 가려야 하나 ────────────────────────────────────────────────────────
 *   supabase-js 는 망이 끊겨도 **예외를 던지지 않는다.** `{ user: null, error }` 를
 *   돌려준다. 미들웨어가 그 error 를 버리고 `user === null` 만 보던 동안, 와이파이가
 *   한 번 끊기거나 Auth 가 한 번 500 을 주면 **멀쩡한 세션이 /login 으로** 보내졌다.
 *   「쓰고 있는데 튕긴다」의 한 몫이 거기다.
 *
 * ── 무엇으로 가르나 ──────────────────────────────────────────────────────
 *   · supabase-js 가 붙이는 이름 — `AuthRetryableFetchError`(망·5xx·429).
 *   · 상태 코드 0(요청이 아예 못 나갔다) · 408 · 429 · 5xx.
 *   · 글자 — fetch 실패·시간 초과·망.
 *   그 밖(400·401·403, `invalid_grant`, `Invalid Refresh Token`)은 **정말 없는 사람**이다.
 *
 * 모르면 **false** 다(= 없는 사람으로 본다). 여기서 참을 너무 넓히면 **정말 끝난 세션이**
 * 계속 들어오게 된다 — 그쪽이 더 나쁘다.
 */
export function isTransientAuthError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { name?: unknown; status?: unknown; code?: unknown; message?: unknown }
  const name = String(e.name ?? '')
  if (name === 'AuthRetryableFetchError') return true
  const status = Number(e.status)
  if (Number.isFinite(status)) {
    if (status === 0 || status === 408 || status === 429 || status >= 500) return true
    // 400·401·403 은 **판정이 끝난** 것이다 — 토큰이 무효다.
    if (status >= 400) return false
  }
  const text = `${String(e.code ?? '')} ${String(e.message ?? '')}`.toLowerCase()
  if (/already used|invalid refresh token|invalid_grant|refresh_token_not_found/.test(text)) return false
  return /failed to fetch|networkerror|network error|timeout|timed out|econnreset|socket hang up|fetch failed/
    .test(text)
}

/** 마지막 로그아웃을 적어 두는 자리(이 브라우저). 표에는 적지 않는다. */
export const LAST_LOGOUT_KEY = 'ems.lastLogout'

export type LastLogout = {
  reason: LogoutReason
  /** 적은 시각(ms). */
  at: number
  /** 끊길 때 보고 있던 화면. 「어디서 튕겼나」가 신고의 절반이다. */
  from: string
  /**
   * 끊길 때 **저장 안 한 일**을 잡고 있던 자리들(lib/session/pause.ts).
   * 비어 있지 않으면 로그인 화면이 「하던 작업은 저장되지 않았습니다」를 덧붙인다.
   */
  held?: string[]
}

/** 이 기록을 믿어 주는 시간 — 하루. 지난 것은 보여 주지 않는다(묵은 안내는 거짓말이 된다). */
export const LAST_LOGOUT_TTL_MS = 24 * 60 * 60 * 1000

/** 읽은 글자를 판정한다 — 순수 함수(하네스가 그대로 돌린다). */
export function parseLastLogout(raw: string, now: number): LastLogout | null {
  let json: unknown
  try { json = JSON.parse(raw) } catch { return null }
  if (!json || typeof json !== 'object') return null
  const row = json as Record<string, unknown>
  if (!isLogoutReason(row.reason)) return null
  const at = Number(row.at)
  if (!Number.isFinite(at) || at <= 0) return null
  if (now - at > LAST_LOGOUT_TTL_MS) return null
  const held = Array.isArray(row.held) ? row.held.map(String) : []
  return { reason: row.reason, at, from: String(row.from ?? ''), ...(held.length > 0 ? { held } : {}) }
}

/**
 * 떠나기 전에 적는다. 실패해도 로그아웃을 막지 않는다
 * (비공개 모드·막힌 저장소에서는 적히지 않는다. 그때는 안내만 없고 끊기는 그대로다).
 */
export function recordLogout(
  reason: LogoutReason,
  from: string,
  now: number = Date.now(),
  held: string[] = [],
): void {
  try {
    const row: LastLogout = { reason, at: now, from, ...(held.length > 0 ? { held } : {}) }
    window.localStorage.setItem(LAST_LOGOUT_KEY, JSON.stringify(row))
  } catch { /* 못 적어도 끊는다 */ }
}

/** 적어 둔 것을 읽는다. 모양이 틀렸거나 하루가 지났으면 null. */
export function readLastLogout(now: number = Date.now()): LastLogout | null {
  try {
    const raw = window.localStorage.getItem(LAST_LOGOUT_KEY)
    if (!raw) return null
    return parseLastLogout(raw, now)
  } catch {
    return null
  }
}

/** 보여 준 뒤에는 지운다 — 다음 로그인 화면에 같은 말이 또 서지 않게. */
export function clearLastLogout(): void {
  try { window.localStorage.removeItem(LAST_LOGOUT_KEY) } catch { /* 못 지워도 하루면 사라진다 */ }
}

/** 「자동 로그아웃됨 · 사유 · 시각」 — 로그인 화면 아래 한 줄. */
export function lastLogoutLabel(row: LastLogout): string {
  const t = new Date(row.at)
  const two = (n: number) => String(n).padStart(2, '0')
  const when = `${two(t.getMonth() + 1)}-${two(t.getDate())} ${two(t.getHours())}:${two(t.getMinutes())}`
  const parts = [LOGOUT_REASON_TEXT[row.reason], when]
  if (row.held && row.held.length > 0) parts.push(HELD_WORK_NOTE)
  return parts.join(' · ')
}

/**
 * 화면이 그대로 그릴 **글자 한 덩이** — 없으면 빈 글자.
 *
 * ⚠ `useSyncExternalStore` 가 쓴다. React 가 identity 로 견주므로 **같은 상태면 같은
 *   글자**를 돌려줘야 한다 — 그래서 객체가 아니라 글자를 돌려주고, 읽은 값을 외워 둔다
 *   (저장소를 매번 다시 읽어도 결과가 같으면 같은 글자다).
 */
let snapshotRaw: string | null = null
let snapshotText = ''
export function lastLogoutSnapshot(): string {
  let raw: string | null = null
  try { raw = window.localStorage.getItem(LAST_LOGOUT_KEY) } catch { raw = null }
  if (raw === snapshotRaw) return snapshotText
  snapshotRaw = raw
  const row = raw ? parseLastLogout(raw, Date.now()) : null
  snapshotText = row ? [lastLogoutLabel(row), row.from].filter(Boolean).join('\n') : ''
  return snapshotText
}
