// 계정 문턱 한 벌 — **퇴사자 차단**과 **비밀번호 최소 길이** (2026-11-23).
//
// 왜 모으는가
//   · 퇴사 차단이 지금까지 **서버 라우트에만** 있었다(lib/apiCaller.ts). 화면은 그대로 열리고,
//     로그인도 그대로 됐다. 「퇴사 처리」를 눌러도 그 사람은 어제처럼 들어와 목록을 읽었다
//     (읽기는 RLS 가 재직 여부를 보지 않는다). 막는 자리가 넷이라 글자와 판정을 한곳에 둔다.
//       ① 로그인      app/login/page.tsx     — 들어오는 문
//       ② 세션 갱신   lib/appData/me.ts      — 이미 열려 있는 화면(다음 조회에서 끊긴다)
//       ③ 화면 이동   middleware.ts          — 이미 열려 있는 탭(다음 이동에서 /login)
//       ④ 서버 라우트 lib/apiCaller.ts       — 쓰기·읽기 모두 401
//   · 비밀번호 최소 길이가 **생성 8 / 변경 6** 으로 갈려 있었다(docs/maintenance-audit-20261123.md G8).
//     짧은 쪽이 사실상의 기준이 되므로 **둘 다 8** 로 맞추고 숫자를 여기 하나만 둔다.
//
// 순수 모듈이다(import 가 없다) — 미들웨어(Edge)·서버 라우트·브라우저가 함께 읽는다.
// 하네스(scripts/account-guard-check.js)가 키 없이 같은 함수를 시험한다.

/** 퇴사자에게 보이는 한 마디. 로그인 화면·API 응답이 같은 글자를 쓴다. */
export const RESIGNED_MESSAGE = '퇴사 처리된 계정입니다'

/** 퇴사로 끊긴 뒤 돌아가는 로그인 주소의 까닭 값(?reason=). */
export const RESIGNED_REASON = 'resigned'

/**
 * 관리자가 비밀번호를 초기화해 준 사람이 **반드시 지나는** 화면 (2026-11-26).
 * 미들웨어가 그 사람을 어느 화면에서든 이리로 보내고, 새 비밀번호를 저장하면 표식이 꺼진다.
 * 한 글자를 두 곳에 적지 않도록 여기 둔다(middleware.ts · 그 화면 · 하네스가 함께 쓴다).
 */
export const CHANGE_PASSWORD_PATH = '/account/change-password'

/**
 * 새 비밀번호를 정한 뒤 **표식을 끄는** 라우트 (2026-12-02).
 *
 * engineers 는 열 단위로 권한을 주는 표라 화면에서는 그 칸을 고칠 수 없다(42501).
 * service role 로 끄고, 그 응답을 받은 뒤에야 다음 화면으로 옮긴다.
 */
export const CLEAR_FLAG_PATH = '/api/account/password-changed'

/**
 * 비밀번호를 **아직 안 바꾼** 사람에게 돌려주는 한 마디 (2026-12-03).
 * 라우트(403)·미들웨어·화면이 같은 글자를 쓴다.
 */
export const MUST_CHANGE_MESSAGE = '비밀번호를 먼저 바꿔 주세요'

/**
 * 깃발이 켜진 사람이 지날 수 있는 **페이지** — 둘뿐이다 (2026-12-03).
 *   · 비밀번호 변경 화면
 *   · 로그인 화면 — **로그아웃할 길**이다. 끊고 나가는 것은 늘 열려 있어야 한다
 *     (그 화면은 로그인 안 한 사람에게도 열린 공개 경로다).
 */
export const MUST_CHANGE_PAGES = [CHANGE_PASSWORD_PATH, '/login'] as const

export function isAllowedWhileMustChange(pathname: string): boolean {
  return (MUST_CHANGE_PAGES as readonly string[]).includes(pathname)
}

/**
 * 초기 비밀번호를 **어느 환경변수에서 읽나** (2026-12-03).
 *
 * ⚠ 값은 **코드에도 커밋에도 로그에도 적지 않는다.** 이름만 둔다. 서버에서만 읽고
 *   (브라우저 번들에 들어가지 않게 NEXT_PUBLIC_ 접두사를 쓰지 않는다), 비교 결과
 *   참·거짓만 바깥으로 나간다.
 */
export const INITIAL_PASSWORD_ENV = 'INITIAL_PASSWORD'

/** 초기 비밀번호를 그대로 다시 쓰려 할 때. */
export const SAME_AS_INITIAL_MESSAGE = '초기 비밀번호와 다른 값으로 정해 주세요.'

/** 비밀번호 최소 길이 — 만들 때도 바꿀 때도 같다. */
export const PASSWORD_MIN = 8

/** 길이가 모자랄 때의 문구. 화면 셋이 같은 말을 쓴다. */
export const PASSWORD_SHORT_MESSAGE = `비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다.`

/** 판정에 쓰는 최소 모양 — engineers 한 행을 그대로 넘길 수 있게 느슨하게 둔다. */
export type ResignedLike = { resigned_date?: string | null } | null | undefined

/**
 * 퇴사 처리된 계정인가 — **날짜가 들어 있으면 끝이다**(미래 날짜도 퇴사로 본다).
 *
 * 미래 날짜를 봐주지 않는 이유: 퇴사일을 미리 적어 두는 쓰임이 지금 없고, 「오늘 이후면
 * 아직 재직」으로 두면 그 판정이 네 자리에서 각각 시계를 봐야 한다. 미리 적는 쓰임이
 * 생기면 그때 이 함수 하나만 고친다.
 */
export function isResigned(row: ResignedLike): boolean {
  return !!(row?.resigned_date ?? null)
}

/** 비밀번호가 쓸 수 있는 길이인가. 앞뒤 공백은 지우지 않는다(비밀번호의 공백도 글자다). */
export function isPasswordLongEnough(value: string | null | undefined): boolean {
  return (value ?? '').length >= PASSWORD_MIN
}

/** 판정에 쓰는 최소 모양 — engineers 한 행을 그대로 넘긴다. */
export type MustChangeLike = { must_change_password?: boolean | null } | null | undefined

/**
 * **비밀번호를 먼저 바꿔야 하는 계정인가** (2026-12-03).
 *
 * 참일 때만 막는다 — 칸이 아직 없거나(undefined) 못 읽었으면 **막지 않는다**. 판정
 * 자료를 못 읽었다고 멀쩡한 사람을 비밀번호 화면에 가두지 않는다(퇴사 판정과 같은
 * 쪽으로 기울인다). 쓰기는 어차피 그 사람이 비밀번호를 바꿔야 풀린다.
 */
export function mustChangePassword(row: MustChangeLike): boolean {
  return row?.must_change_password === true
}

/**
 * 새 비밀번호가 **초기 비밀번호와 같은가** (2026-12-03).
 *
 * 순수 함수다 — 환경변수는 부르는 쪽(서버)이 읽어 넘긴다. 그래서 하네스가 값 없이
 * 이 규칙을 그대로 시험할 수 있고, 이 파일에는 어떤 값도 적히지 않는다.
 *
 * ⚠ 초기값이 **비어 있으면 거짓**이다(막지 않는다). 환경변수를 넣지 않은 서버에서
 *   빈 글자와 견주어 아무 비밀번호나 거절하면 **아무도 못 바꾼다** — 그쪽이 더 나쁘다.
 *   앞뒤 공백은 턴 뒤에 견준다(사람이 복사해 붙이는 값이다).
 */
export function isSameAsInitial(
  value: string | null | undefined,
  initial: string | null | undefined,
): boolean {
  const want = (initial ?? '').trim()
  if (want === '') return false
  return (value ?? '').trim() === want
}

/**
 * ── **지금 쓰는 비밀번호와 같은가** (2026-12-03, 잔챙이 5-1) ────────────────
 *
 * ── 왜 필요한가 ────────────────────────────────────────────────────────────
 *   강제 변경 화면은 길이(8자)와 「초기 비밀번호와 다른가」만 보았다. 그래서
 *   **지금 쓰는 그 비밀번호를 그대로 다시 넣어도 통과**했다 — 바꾸라고 해 놓고
 *   안 바꿔도 되는 길을 열어 둔 셈이다.
 *
 * ── 어떻게 가리나 ──────────────────────────────────────────────────────────
 *   해시를 볼 수는 없다. 대신 **그 비밀번호로 로그인해 본다** — 통과하면 그것이
 *   지금 쓰는 값이다. 받은 토큰은 쓰지 않고 버린다(세션을 심지 않는다).
 *
 *   ⚠ 서버에서 Supabase 를 **직접** 부른다 — 우리 `/api/login` 문턱을 지나지 않는다
 *     (비밀번호를 바꾸려는 사람이 제 문턱에 걸리면 안 된다).
 *   ⚠ 못 물어보면(망 오류 등) **막지 않는다.** 바꾸는 일이 먼저다 — 같은 값으로
 *     바꾸는 것은 불편이지만, 못 바꾸는 것은 갇히는 것이다.
 */
export const SAME_AS_CURRENT_MESSAGE = '지금 쓰는 비밀번호와 다른 값으로 정해 주세요.'

export async function isSameAsCurrent(input: {
  email: string
  password: string
  supabaseUrl: string | undefined
  anonKey: string | undefined
}): Promise<boolean> {
  const { email, password, supabaseUrl, anonKey } = input
  if (!email || !password || !supabaseUrl || !anonKey) return false
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    // 200 이면 **그 비밀번호가 지금 값**이다. 토큰은 쓰지 않는다.
    return res.ok
  } catch {
    // 못 물어봤다 — 막지 않는다(위 ⚠).
    return false
  }
}
