import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isPublicPath, isPublicAsset } from '@/lib/publicPaths'
import {
  CHANGE_PASSWORD_PATH, RESIGNED_REASON, isAllowedWhileMustChange, isResigned, mustChangePassword,
} from '@/lib/accountRules'
import { NO_SESSION_REASON, isTransientAuthError } from '@/lib/session/reasons'

/**
 * 누구인지 못 물어봤을 때 **쉬었다 한 번 더** 묻는 사이(ms).
 * 화면 전환에서 사람이 느끼지 못하는 길이다. 하네스가 이 값을 본다.
 */
export const AUTH_RETRY_MS = 250

/**
 * ⚠⚠ **다른 곳으로 보낼 때는 반드시 이 함수로 보낸다** (2026-12-03).
 *
 * ── 무엇이 잘못돼 있었나 ──────────────────────────────────────────────
 *   `getUser()` 는 access token 이 만료돼 있으면 **그 자리에서 갱신한다.** 새 토큰은
 *   위 `setAll` 이 `supabaseResponse` 에 심는다. 그런데 보내는 자리들은 전부
 *   `NextResponse.redirect(url)` 로 **새 응답을 만들어** 돌려줬다 — 갱신된 쿠키가
 *   그 응답에 실리지 않는다.
 *
 *   Supabase 는 refresh token 을 **쓸 때마다 바꾼다**(회전). 새 쿠키를 못 받은
 *   브라우저는 **이미 써 버린 옛 토큰**을 들고 있다가 다음 갱신에서 거절당한다
 *   (`Invalid Refresh Token: Already Used`) — 그러면 **세션이 그 자리에서 죽는다.**
 *   「쓰고 있는데 갑자기 로그인 화면」의 조용한 원인이 이것이다.
 *
 *   2026-12-03 에 비밀번호 강제 변경을 넣어 이 길이 **상시화**됐다: 깃발이 켜진
 *   사람은 화면을 옮길 때마다 여기를 지난다. 그 redirect 가 쿠키를 버리면 그 사람은
 *   한 시간마다 세션을 잃는다.
 *
 * 그래서 갈 곳을 만들 때 **지금까지 심어 둔 쿠키를 옮겨 싣는다.**
 */
function redirectKeepingCookies(
  request: NextRequest,
  carry: NextResponse,
  pathname: string,
  search: string = '',
): NextResponse {
  const url = request.nextUrl.clone()
  url.pathname = pathname
  url.search = search
  const res = NextResponse.redirect(url)
  // 갱신된 세션 쿠키를 그대로 옮긴다. 하나라도 빠지면 위 ⚠⚠ 가 일어난다.
  for (const c of carry.cookies.getAll()) res.cookies.set(c)
  return res
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  /**
   * 지금 누구인가 — **한 번 더 물어보고** 판정한다 (2026-11-27, 묶음5 8-2).
   *
   * ── 왜 ───────────────────────────────────────────────────────────────
   *   `getUser()` 는 Auth 서버에 묻는 **망 요청**이다. 그 한 번이 끊기거나 늦으면
   *   user 가 null 로 오고, 바로 아래 줄이 그 사람을 /login 으로 보낸다 —
   *   **토큰은 멀쩡한데 쓰던 중에 튕긴다.** 「사용 중에도 로그아웃된다」는 신고의
   *   가장 큰 몫이 여기다(화면을 옮길 때마다 이 요청이 한 번씩 나간다).
   *
   *   세션이 **정말** 끝났으면 두 번 물어도 null 이다. 한 번 더 묻는 값은 싸고,
   *   잘못 쫓아내는 값은 비싸다 — 하던 일을 잃는다.
   *
   * ⚠ 두 번째는 **곧바로** 묻지 않는다. 순간의 끊김이라면 조금 쉬어야 뜻이 있다.
   *   250ms 는 화면 전환에서 사람이 느끼지 못하는 길이다.
   */
  /**
   * ⚠ **못 물어본 것**과 **없는 사람**을 가린다 (2026-12-03).
   *
   * 종전에는 `const { data } = await getUser()` 로 **error 를 버렸다.** supabase-js 는
   * 망 오류·5xx 에 예외를 던지지 않고 `{ user: null, error }` 를 돌려준다 — 그래서
   * 와이파이가 한 번 끊기거나 Auth 가 한 번 500 을 주면 **멀쩡한 세션이 /login 으로**
   * 보내졌다. 「쓰고 있는데 튕긴다」의 한 몫이 여기다.
   *
   * 이제 셋으로 가른다 —
   *   user      들어왔다.
   *   none      세션이 **정말** 없다(토큰이 없거나 무효다) → 로그인으로.
   *   unknown   **못 물어봤다**(망·5xx·시간 초과) → **그대로 들여보낸다.**
   *             쓰기는 어차피 라우트가 다시 막는다(그쪽은 fail-closed 다).
   */
  type Ask = { kind: 'user'; user: NonNullable<Awaited<ReturnType<typeof supabase.auth.getUser>>['data']['user']> }
    | { kind: 'none' } | { kind: 'unknown' }
  const askUser = async (): Promise<Ask> => {
    try {
      const { data, error } = await supabase.auth.getUser()
      if (data.user) return { kind: 'user', user: data.user }
      // 오류가 **망 쪽**이면 못 물어본 것이다. 그 밖(토큰 무효·세션 없음)은 없는 사람이다.
      if (error && isTransientAuthError(error)) return { kind: 'unknown' }
      return { kind: 'none' }
    } catch {
      // 예외까지 왔다면 더 확실히 「못 물어봤다」다.
      return { kind: 'unknown' }
    }
  }
  let asked = await askUser()
  /**
   * 한 번 더 묻는다 — **못 물어봤을 때만**(2026-12-03에 좁혔다).
   * 종전에는 `user === null` 이면 다시 물었다. 세션이 정말 없는 사람에게도 250ms 를
   * 더 쓴 셈이다(로그인 화면으로 가는 길이 그만큼 느려졌다).
   */
  if (asked.kind === 'unknown') {
    await new Promise(r => setTimeout(r, AUTH_RETRY_MS))
    asked = await askUser()
  }
  const user = asked.kind === 'user' ? asked.user : null
  /**
   * **못 물어본 사람은 쫓아내지 않는다.** 망이 끊겼거나 Auth 가 아팠을 뿐이다 —
   * 토큰은 브라우저에 그대로 있고, 다음 이동에서 다시 물으면 들어온다.
   */
  const unknownWho = asked.kind === 'unknown'
  const { pathname } = request.nextUrl

  // API 라우트는 각 핸들러에서 인증 처리
  if (pathname.startsWith('/api/')) {
    return supabaseResponse
  }

  // 공개 경로(로그인 화면, 대리점 리드 등록 폼)와 그 화면이 쓰는 정적 파일은 미로그인도 그대로 연다.
  // 그 밖의 모든 경로는 종전대로 /login 으로 돌려보낸다.
  if (unknownWho && !isPublicPath(pathname) && !isPublicAsset(pathname)) {
    console.warn('[middleware] 누구인지 못 물어봤다 — 그대로 들여보낸다', { pathname })
    return supabaseResponse
  }

  if (!user && !isPublicPath(pathname) && !isPublicAsset(pathname)) {
    return redirectKeepingCookies(request, supabaseResponse, '/login', `?reason=${NO_SESSION_REASON}`)
  }

  if (user && pathname === '/login') {
    return redirectKeepingCookies(request, supabaseResponse, '/dashboard')
  }

  /**
   * 퇴사 처리된 계정은 **다음 화면 이동에서 끊긴다**(2026-11-23).
   *
   * 왜 여기인가 — 서버 라우트는 이미 막혀 있었지만(lib/apiCaller.ts) 화면은 그대로 열렸다.
   * 로그인한 채 켜 둔 탭이 있으면 퇴사 처리를 해도 그 사람은 어제처럼 목록을 읽는다.
   * 로그인 문(app/login)·세션 갱신(lib/appData/me.ts)과 함께 네 자리를 다 막는다.
   *
   * 비용 — **화면 이동 한 번에 조회 한 번**이 는다. /api 와 정적 파일은 위에서 이미 빠졌고,
   * 미로그인도 빠지므로 늘어나는 것은 로그인한 사람의 페이지 이동뿐이다. 자리를 줄이려면
   * 토큰 클레임에 재직 여부를 심어야 하는데, 그러려면 퇴사 처리가 토큰을 갱신해야 한다
   * (지금 구조에 없다) — 그 교환은 하지 않았다.
   *
   * 조회가 실패하면 **그대로 들여보낸다**. 판정 자료를 못 읽었다고 재직자를 쫓아내지 않는다
   * (쓰기는 어차피 라우트가 다시 막는다 — 그쪽은 fail-closed 다).
   */
  /**
   * 비밀번호를 **초기화당한 사람**은 새 비밀번호를 정할 때까지 다른 화면으로 못 간다
   * (2026-11-26, 지시 D4). 표식은 engineers.must_change_password 다.
   *
   * 같은 한 줄 조회에 얹는다 — 화면 이동마다 조회가 하나 더 늘지 않게 한다.
   * ⚠ 칸이 아직 없으면(42703, db/must_change_password_20261126.sql 미적용) **떠밀지 않는다**.
   *   그래서 칸을 빼고 한 번 더 묻는다 — 재직 판정까지 함께 잃으면 안 되기 때문이다.
   */
  if (user?.email) {
    const first = await supabase
      .from('engineers')
      .select('resigned_date, must_change_password')
      .eq('email', user.email)
      .maybeSingle()
    let data = first.data as { resigned_date?: string | null; must_change_password?: boolean } | null
    const error = first.error
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      // 표식 칸이 아직 없다 — 재직 판정만 받아 온다(떠밀기는 건너뛴다).
      ;({ data } = await supabase
        .from('engineers')
        .select('resigned_date')
        .eq('email', user.email)
        .maybeSingle())
    }
    if (isResigned(data)) {
      await supabase.auth.signOut()
      return redirectKeepingCookies(request, supabaseResponse, '/login', `?reason=${RESIGNED_REASON}`)
    }
    /**
     * 깃발이 켜져 있으면 **지날 수 있는 페이지가 둘뿐**이다 (2026-12-03) —
     * 비밀번호 변경 화면과 로그인 화면(= 로그아웃할 길). 판정과 목록은
     * lib/accountRules.ts 한 곳이다(라우트 문턱도 같은 함수를 쓴다).
     */
    if (mustChangePassword(data) && !isAllowedWhileMustChange(pathname)) {
      // ⚠ 이 길은 깃발이 켜진 사람의 **모든 화면 이동**에서 지난다 — 갱신된 쿠키를
      //   버리면 그 사람은 한 시간마다 세션을 잃는다(redirectKeepingCookies 머리말).
      return redirectKeepingCookies(request, supabaseResponse, CHANGE_PASSWORD_PATH)
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
