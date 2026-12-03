'use client'

/**
 * 로그아웃 — **한 길, 사유 필수** (2026-12-03).
 *
 * ── 왜 다시 모으나 ─────────────────────────────────────────────────────────
 *   2026-11-26 에 `lib/auth/logout.ts` 로 한 번 모았다. 그때 모은 것은 **끊는 방법**이고
 *   (망이 끊겨도 반드시 나간다), 이번에 모으는 것은 **끊는 까닭**이다.
 *
 *   「사용 중인데 경고도 없이 튕겼다」는 신고를 조사하다 막힌 자리가 거기였다 — 로그인
 *   화면에 돌아온 사람도, 로그를 보는 우리도 **어느 길로 끊겼는지 알 수 없었다.**
 *   /login 으로 보내는 자리가 여섯인데 사유를 붙이는 자리는 둘뿐이었다(idle · resigned).
 *   나머지 넷은 아무 말 없이 로그인 화면이었다.
 *
 * ── 지금 규칙 ──────────────────────────────────────────────────────────────
 *   ① **사유 없이 로그아웃할 수 없다.** 타입이 막는다(LogoutReason).
 *   ② 떠나기 전에 **무엇이·언제·어디서**를 남긴다(localStorage `ems.lastLogout`).
 *      로그인 화면이 그것을 작은 글씨로 보여 준다 — 사람이 신고할 수 있게.
 *   ③ 끊는 방법은 종전 그대로다(2026-11-26 의 세 가지를 그대로 들고 왔다):
 *      서버 토큰 거두기는 2.5초까지만 기다리고, 못 거둬도 **쿠키를 직접 지우고**,
 *      무슨 일이 있어도 `replace` 로 떠난다.
 *
 * ⚠ 이 파일 밖에서 `/login` 으로 보내지 마라. scripts/logout-check.js 가 센다.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { idleHolders } from '@/lib/session/pause'
import {
  loginPathFor, recordLogout, type LogoutReason,
} from '@/lib/session/reasons'
import { invalidateMe } from '@/lib/appData/me'
import { resetNotifications } from '@/lib/appData/notifications'
import { resetApprovalInbox } from '@/lib/appData/approvalInbox'


/**
 * 사유·기록·로그인 주소는 **순수 모듈**에 있다(lib/session/reasons.ts).
 * 미들웨어(Edge)도 같은 글자를 써야 해서 갈라 두었다 — 여기서 그대로 다시 내보낸다.
 */
export {
  LOGOUT_REASONS, LOGIN_PATH, LOGOUT_REASON_TEXT, HELD_WORK_NOTE, NO_SESSION_REASON,
  LAST_LOGOUT_KEY, LAST_LOGOUT_TTL_MS,
  clearLastLogout, isLogoutReason, isTransientAuthError, lastLogoutLabel, loginPathFor,
  parseLastLogout, readLastLogout, recordLogout,
} from '@/lib/session/reasons'
export type { LastLogout, LogoutReason } from '@/lib/session/reasons'

/** 종전 이름 — 2026-11-26 의 상수를 가리키던 자리들이 있다. */
export { LOGIN_PATH as LOGOUT_LOGIN_PATH } from '@/lib/session/reasons'
export const LOGOUT_TIMEOUT_MS = 2500

/** 약속한 시간 안에 안 끝나면 거부한다. 원래 요청은 그대로 가게 둔다(거둬지면 좋은 일이다). */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    p.then(v => { clearTimeout(t); resolve(v) }, e => { clearTimeout(t); reject(e) })
  })
}

/** 앱이 들고 있던 자료를 버린다. 하나가 실패해도 나머지는 버린다. */
function dropCaches(): void {
  for (const drop of [invalidateMe, resetNotifications, resetApprovalInbox]) {
    try { drop() } catch { /* 버리지 못해도 전체 새로고침이 버린다 */ }
  }
}

/**
 * **세션 쿠키·저장소를 이 기기에서 직접 지운다.** 망을 타지 않고, 기다릴 것이 없다.
 *
 * 왜 필요한가 — `supabase.auth.signOut()` 이 끝나지 않을 수 있다. 그 호출은 서버에 토큰을
 * 거두러 가는데, 그 요청이 멈춰 있으면 **auth 잠금**(supabase-js 가 인증 조작을 한 줄로
 * 세우는 자물쇠)이 풀리지 않아 **그 다음 signOut 도 함께 멈춘다**. 2026-11-26 측정에서
 * 로그아웃 요청을 막자 정확히 그 일이 났다 — 폴백으로 둔 `scope: 'local'` 까지 멈췄다.
 * 그래서 폴백은 SDK 를 거치지 않는다.
 *
 * ⚠ 쿠키를 **그냥 두고 떠나면 더 나쁘다**: /login 에 도착해도 미들웨어가 세션을 보고
 *   대시보드로 되돌려 보낸다(「눌렀더니 제자리」). 떠나기 전에 반드시 지운다.
 *
 * 이름 규칙 — @supabase/ssr 은 `sb-<프로젝트>-auth-token`(길면 `.0` `.1` 로 쪼갠다)에 담는다.
 * 어느 프로젝트인지 따지지 않고 **`sb-` 로 시작하고 `auth-token` 이 든 것 전부**를 지운다.
 */
function clearAuthStorage(): void {
  const mine = (k: string) => k.startsWith('sb-') && k.includes('auth-token')
  try {
    for (const raw of document.cookie.split(';')) {
      const name = raw.split('=')[0]?.trim()
      if (!name || !mine(name)) continue
      // 지우는 길은 「같은 이름으로 지난 날짜」다. 경로를 모르면 지워지지 않으므로
      // 쓰는 경로(/)와 지금 경로를 함께 친다.
      for (const p of ['/', window.location.pathname]) {
        document.cookie = `${name}=; Max-Age=0; path=${p}`
      }
    }
  } catch (e) {
    console.error('[logout] 쿠키를 지우지 못했다', e)
  }
  for (const store of [() => window.localStorage, () => window.sessionStorage]) {
    try {
      const s = store()
      for (const k of Object.keys(s)) if (mine(k)) s.removeItem(k)
    } catch { /* 비공개 모드·막힌 저장소 — 쿠키만으로도 세션은 끊긴다 */ }
  }
}

/**
 * 세션을 끊고 로그인 화면으로 간다. **돌아오지 않는다**(주소를 바꾸고 끝난다).
 *
 * @param supabase 브라우저 클라이언트
 * @param reason   **왜** 끊는가. 로그인 화면이 이 값으로 안내를 낸다.
 * @param opts.to  갈 곳을 따로 정할 때(기본은 사유가 붙은 로그인 주소).
 */
export async function logout(
  supabase: Pick<SupabaseClient, 'auth'>,
  reason: LogoutReason,
  opts: { to?: string } = {},
): Promise<void> {
  // **먼저** 적는다 — 아래에서 무슨 일이 나도 사유는 남는다.
  const from = (() => {
    try { return window.location.pathname + window.location.search } catch { return '' }
  })()
  // 저장 안 한 일을 잡고 있었다면 함께 적는다 — 로그인 화면이 그 사실을 알려 준다.
  const held = idleHolders()
  recordLogout(reason, from, Date.now(), held)
  console.warn('[logout] 세션을 끊는다', { reason, from, held })

  try {
    await withTimeout(supabase.auth.signOut(), LOGOUT_TIMEOUT_MS)
  } catch (e) {
    // 서버에서 못 거뒀다 — 끊긴 망이거나 이미 만료된 토큰이다. 그래도 로그아웃은 된다.
    // 여기서 **SDK 를 다시 부르지 않는다**: 멈춰 있는 요청이 auth 잠금을 쥐고 있어
    // 다음 호출도 함께 멈춘다(2026-11-26 재현). 쿠키는 아래에서 우리가 직접 지운다.
    console.warn('[logout] 서버에서 토큰을 거두지 못했다 — 이 기기에서 지우고 나간다', e)
  }
  // 거뒀든 못 거뒀든 **반드시** 지운다. signOut 이 성공했으면 지울 것이 남아 있지 않다.
  clearAuthStorage()
  dropCaches()
  // href 가 아니라 replace 다 — 방금 보던 보호 화면을 **뒤로 가기 자리에 남기지 않는다**.
  // 전체 새로고침이라 메모리에 남은 자료도 함께 사라진다(router.push 와 다른 점).
  window.location.replace(opts.to ?? loginPathFor(reason))
}

/**
 * **뒤로 가기로 되살아난 화면**을 막는다.
 *
 * 로그아웃 뒤 뒤로 가기를 누르면 브라우저가 보호 화면을 **되살려** 보여 줄 수 있다
 * (bfcache — 그림을 통째로 얼려 두었다가 그대로 되돌린다. 자바스크립트도 미들웨어도
 * 다시 돌지 않으므로 옛 화면이 그대로 보인다. iOS Safari 가 특히 적극적이다).
 * 되살아난 순간에만 세션을 다시 보고, 없으면 로그인 화면으로 보낸다.
 *
 * ⚠ **못 물어봤을 때는 그대로 둔다.** 망이 끊긴 것을 「세션 없음」으로 보면 쓰던 사람이
 *   튕긴다(이 파일 머리말의 ⚠와 같은 규칙이다).
 *
 * @returns 떼는 함수
 */
export function guardRestoredPage(
  supabase: Pick<SupabaseClient, 'auth'>,
  isPublic: () => boolean,
): () => void {
  const onPageShow = (e: PageTransitionEvent) => {
    // 되살아난 것이 아니면 평소대로 미들웨어가 이미 걸렀다.
    if (!e.persisted) return
    if (isPublic()) return
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) return
      if (!data.session) {
        recordLogout('no_session', window.location.pathname)
        window.location.replace(loginPathFor('no_session'))
      }
    }).catch(() => { /* 못 물어봤으면 그대로 둔다 — 쫓아내는 쪽이 더 나쁘다 */ })
  }
  window.addEventListener('pageshow', onPageShow)
  return () => window.removeEventListener('pageshow', onPageShow)
}
