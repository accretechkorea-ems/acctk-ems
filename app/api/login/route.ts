/**
 * 로그인 **앞에 선 문턱** — 무차별 대입을 늦춘다 (2026-12-03, 보안 2-2).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   `/login` 화면이 `supabase.auth.signInWithPassword` 를 **브라우저에서 바로** 불렀다.
 *   그 길에는 우리 코드가 없어서, 비밀번호를 몇 번 틀렸는지 **셀 자리가 아예 없었다**.
 *   그래서 라우트를 앞에 세우고 주소·계정마다 센다.
 *
 * ── ⚠ 이것이 막지 **못하는** 것 ───────────────────────────────────────────
 *   `NEXT_PUBLIC_SUPABASE_ANON_KEY` 는 **공개 값**이다. 공격자는 우리 화면을 건너뛰고
 *   `<supabase>/auth/v1/token?grant_type=password` 를 직접 두드릴 수 있다 — 그 길은
 *   우리 문턱을 지나지 않는다. **그쪽을 막는 것은 Supabase 쪽 설정**이다:
 *
 *     Supabase 대시보드 → Authentication → Rate Limits → 「Sign in / Sign up」
 *     (기본 30회/5분/IP. 더 낮춰 둔다)
 *
 *   그러니 이 라우트가 하는 일은 셋이다 —
 *     ① **우리 화면을 쓰는** 무차별 대입을 늦춘다(5회 틀리면 1분).
 *     ② 몇 번 틀렸는지를 **로그로 남긴다**(지금은 아무 기록도 없다).
 *     ③ 사람에게 「잠시 뒤에」를 말해 준다(지금은 그냥 또 틀렸다고만 한다).
 *   그 한계를 docs/security-redteam-20261203.md 와 docs/night-20261203.md 에 적어 둔다.
 *
 * ── 비밀번호를 어떻게 다루나 ──────────────────────────────────────────────
 *   받아서 Supabase 로 넘기고 **버린다**. 로그·메모리·응답 어디에도 남기지 않는다.
 *   로그에 적는 것은 주소 · 계정의 **앞 두 글자** · 남은 횟수뿐이다.
 *
 * ── 세션은 누가 심나 ──────────────────────────────────────────────────────
 *   이 라우트는 토큰을 **돌려주기만** 한다. 쿠키를 심는 일은 브라우저가
 *   `supabase.auth.setSession()` 으로 한다 — `@supabase/ssr` 의 쿠키 꼴을 그쪽이 안다.
 *   (서버에서 심으면 그 꼴을 두 곳에서 알아야 한다.)
 */

import { NextResponse } from 'next/server'
import { hit, sweep, callerIp, type RateRule } from '@/lib/rateLimit'
import { LOGIN_FAIL_MESSAGE, loginWaitMessage } from '@/lib/loginGate'

const TAG = 'login'

/**
 * ── 두 가지로 센다 ────────────────────────────────────────────────────────
 *   계정마다  5회 / **1분** — 한 사람의 비밀번호를 때리는 것
 *   주소마다 20회 / **1분** — 여러 계정을 돌려 때리는 것
 *
 * 왜 1분인가 — **잊은 사람을 길게 가두지 않으려고**다(지시 2-2: 5회 실패 시 1분).
 * 처음에 10분으로 재어 봤더니, 막힌 뒤에는 **맞는 비밀번호도 10분 동안 막혔다** —
 * 진짜로 잊었다가 떠올린 사람에게는 그것이 벌이다. 1분이면 사람은 기다릴 수 있고,
 * 대입하는 쪽은 분당 5회로 묶인다(초당 수십 번과는 전혀 다른 속도다).
 * 그리고 **맞으면 센 것을 지운다**(아래) — 바꾸고 돌아온 사람이 갇히지 않게.
 *
 * ⚠ 메모리로 센다(lib/rateLimit.ts) — 인스턴스마다 제 카운터다. **벽이 아니라
 *   과속방지턱**이고, 진짜 벽은 위에 적은 Supabase 설정이다.
 */
const PER_EMAIL: RateRule = { limit: 5, windowMs: 60 * 1000 }
const PER_IP: RateRule = { limit: 20, windowMs: 60 * 1000 }
const emailBucket = new Map<string, { from: number; hits: number }>()
const ipBucket = new Map<string, { from: number; hits: number }>()

/** 계정 열쇠 — 소문자로 맞춘다(대문자로 바꿔 가며 때리는 것을 막는다). */
const emailKey = (v: unknown) => String(v ?? '').trim().toLowerCase()

/** 로그에 적는 계정 — **앞 두 글자만**. 누가 막혔는지 알아보되 주소는 남기지 않는다. */
const masked = (email: string) => (email ? `${email.slice(0, 2)}***` : '(빈 값)')

export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as { email?: unknown; password?: unknown } | null
  const email = emailKey(body?.email)
  const password = String(body?.password ?? '')
  const ip = callerIp(req)
  const now = Date.now()

  if (!email || !password) {
    return NextResponse.json({ error: LOGIN_FAIL_MESSAGE }, { status: 400 })
  }

  // ── 문턱 — 센 것이 넘었으면 **Supabase 를 부르지도 않는다** ──
  sweep(emailBucket, PER_EMAIL, now)
  sweep(ipBucket, PER_IP, now)
  const byEmail = hit(emailBucket, email, PER_EMAIL, now)
  const byIp = hit(ipBucket, ip, PER_IP, now)
  const blocked = !byEmail.ok ? byEmail : !byIp.ok ? byIp : null
  if (blocked) {
    const sec = Number(blocked.retryAfter ?? 60)
    console.warn(`[${TAG}] 문턱에 걸렸다`, { ip, email: masked(email), retryAfter: sec })
    return NextResponse.json(
      { error: loginWaitMessage(sec), retryAfter: sec },
      { status: 429, headers: { 'Retry-After': String(sec) } },
    )
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anon) {
    console.error(`[${TAG}] Supabase 설정이 없다`)
    return NextResponse.json({ error: '로그인 설정이 없습니다 — 관리자에게 알려 주세요' }, { status: 500 })
  }

  let res: Response
  try {
    res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anon, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
  } catch (e) {
    console.error(`[${TAG}] Supabase 에 닿지 못했다`, e instanceof Error ? e.message : e)
    return NextResponse.json({ error: '지금 로그인할 수 없습니다 — 잠시 뒤에 다시' }, { status: 502 })
  }

  if (!res.ok) {
    /**
     * 틀렸다 — **까닭을 자세히 말하지 않는다.** 「그 계정은 없다」와 「비밀번호가 틀렸다」를
     * 가려 주면 계정이 있는지 없는지를 알려 주는 일이 된다(계정 열거).
     */
    console.warn(`[${TAG}] 틀렸다`, {
      ip, email: masked(email), status: res.status,
      남은: `계정 ${byEmail.ok ? byEmail.remaining : 0}회 · 주소 ${byIp.ok ? byIp.remaining : 0}회`,
    })
    return NextResponse.json({ error: LOGIN_FAIL_MESSAGE }, { status: 401 })
  }

  /**
   * 맞았다 — **센 것을 지운다.** 비밀번호를 잊어 세 번 틀리고 바로 맞춘 사람이
   * 다음에 또 와서 두 번 만에 갇히면 안 된다.
   */
  emailBucket.delete(email)
  ipBucket.delete(ip)

  const session = await res.json().catch(() => null) as Record<string, unknown> | null
  if (!session?.access_token || !session?.refresh_token) {
    console.error(`[${TAG}] 토큰이 오지 않았다`)
    return NextResponse.json({ error: LOGIN_FAIL_MESSAGE }, { status: 401 })
  }
  console.log(`[${TAG}] 통과`, { ip, email: masked(email) })
  // 쿠키는 **브라우저가** 심는다(setSession) — 꼴을 아는 쪽이 하나여야 한다.
  return NextResponse.json({
    ok: true,
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  })
}
