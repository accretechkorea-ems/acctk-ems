// 새 비밀번호를 **서버가 정한다** — 그리고 강제 변경 표식을 끈다 (2026-12-03).
//
// ── 왜 라우트가 비밀번호까지 바꾸나 (2026-12-03에 바뀐 것) ─────────────────
//   종전에는 화면이 `supabase.auth.updateUser({ password })` 로 바꾸고, 이 라우트는
//   **표식만** 껐다. 그 모양에는 구멍이 둘 있었다 —
//     ① 「초기 비밀번호와 같으면 거절」을 **브라우저에서** 할 수가 없다. 초기값은 서버
//        환경변수라 브라우저가 알면 안 되고, 알게 하면 그 값이 번들에 실린다.
//     ② 이 라우트를 **그냥 부르면** 표식이 꺼졌다. 비밀번호를 바꾸지 않고도 꺼졌다 —
//        임시 비밀번호로 들어온 사람이 주소만 알면 문턱을 그대로 지나갔다.
//   그래서 **한 걸음으로 묶는다**: 규칙을 통과한 비밀번호만 service role 로 세우고,
//   세운 **그 자리에서** 표식을 끈다. 둘을 갈라 놓을 틈이 없다.
//
// ── 비밀번호 값을 다루는 규칙 ──────────────────────────────────────────────
//   · 로그에 **절대 적지 않는다**(길이도 적지 않는다 — 아래 로그 줄을 보라).
//   · 응답에 담지 않는다. 사건 기록(admin_events)에도 담지 않는다.
//   · 초기값은 환경변수에서만 읽는다(lib/accountRules.ts 의 INITIAL_PASSWORD_ENV).
//     비교 결과 **참·거짓만** 바깥으로 나간다.
//
// ── 누가 부를 수 있나 ─────────────────────────────────────────────────────
//   **본인뿐이다.** 로그인한 사람의 계정만 바꾼다(engineer_id 를 몸통에서 받지 않는다 —
//   받으면 남의 비밀번호를 바꾸는 길이 열린다).
//   ⚠ 이 라우트만 `allowMustChange: true` 다 — 깃발이 켜진 사람이 지나야 하는 유일한 길이다.
//
// ── 칸이 아직 없으면 ──────────────────────────────────────────────────────
//   42703 이면 끌 표식이 없다. 비밀번호는 이미 바뀌었으므로 `cleared: false` 로
//   **성공**으로 돌려준다(그때는 미들웨어도 떠밀지 않아 짝이 맞는다).

import { loadCaller } from '@/lib/apiCaller'
import {
  INITIAL_PASSWORD_ENV, PASSWORD_SHORT_MESSAGE, SAME_AS_INITIAL_MESSAGE,
  SAME_AS_CURRENT_MESSAGE, isSameAsCurrent,
  isPasswordLongEnough, isSameAsInitial,
} from '@/lib/accountRules'
import { writeAdminEvent } from '@/lib/adminEvents'
import { NextResponse } from 'next/server'

const TAG = 'account/password-changed'

/** 칸·표가 아직 없다는 뜻인가 — 그때는 끌 것이 없다. */
const schemaMissing = (code?: string): boolean =>
  code === '42703' || code === 'PGRST204' || code === 'PGRST205' || code === '42P01'

export async function POST(req: Request) {
  // 깃발이 켜진 사람이 **지나야 하는** 길이라 여기만 문턱을 연다(lib/apiCaller.ts).
  const { error: authErr, caller, sb } = await loadCaller(
    { kind: 'login' },
    { tag: TAG, method: 'POST', allowMustChange: true },
  )
  if (authErr) return authErr

  const body = await req.json().catch(() => ({}))
  const password = String((body as { password?: unknown }).password ?? '')

  // ── 규칙 둘 — 길이와 「초기값과 다른가」 ──
  if (!isPasswordLongEnough(password)) {
    return NextResponse.json({ error: PASSWORD_SHORT_MESSAGE }, { status: 400 })
  }
  if (isSameAsInitial(password, process.env[INITIAL_PASSWORD_ENV])) {
    // 값은 적지 않는다 — **같았다는 사실만** 남긴다.
    console.warn(`[${TAG}] 초기 비밀번호와 같아 거절했다`, { engineerId: caller.engineer_id })
    return NextResponse.json({ error: SAME_AS_INITIAL_MESSAGE }, { status: 400 })
  }
  /**
   * ── **지금 쓰는 값과 같아도 거절한다** (2026-12-03, 잔챙이 5-1) ──────────
   *
   *   전에는 길이와 초기값만 보았다 — 그래서 **지금 쓰는 그 비밀번호를 그대로
   *   다시 넣어도 통과**했다. 바꾸라고 해 놓고 안 바꿔도 되는 길이었다.
   *
   *   해시를 볼 수 없으므로 **그 값으로 로그인해 본다**(lib/accountRules.ts 의
   *   isSameAsCurrent). 통과하면 지금 값이다. 받은 토큰은 쓰지 않고 버린다.
   *   못 물어보면 막지 않는다 — 바꾸는 일이 먼저다.
   */
  const same = await isSameAsCurrent({
    email: caller.email,
    password,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  })
  if (same) {
    console.warn(`[${TAG}] 지금 쓰는 비밀번호와 같아 거절했다`, { engineerId: caller.engineer_id })
    return NextResponse.json({ error: SAME_AS_CURRENT_MESSAGE }, { status: 400 })
  }

  // ── 로그인 계정을 찾는다 — 이메일로 거른다(/api/admin/reset-password 와 같은 길) ──
  const { data: list, error: listErr } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (listErr) {
    console.error(`[${TAG}] 계정 목록을 읽지 못했다`, { engineerId: caller.engineer_id })
    return NextResponse.json({ error: '비밀번호를 바꾸지 못했습니다' }, { status: 500 })
  }
  const user = list.users.find(u => (u.email ?? '').toLowerCase() === caller.email.toLowerCase())
  if (!user) {
    console.error(`[${TAG}] 로그인 계정을 찾지 못했다`, { engineerId: caller.engineer_id })
    return NextResponse.json({ error: '로그인 계정을 찾지 못했습니다' }, { status: 404 })
  }

  // ── 세운다 ──
  const { error: setErr } = await sb.auth.admin.updateUserById(user.id, { password })
  if (setErr) {
    // ⚠ 까닭만 남긴다. Supabase 가 돌려주는 글자에 값이 섞일 일은 없지만, 그 글자를
    //   화면으로 그대로 흘리지도 않는다(지나친 설명은 공격자에게만 쓸모 있다).
    console.error(`[${TAG}] 비밀번호를 세우지 못했다`, { engineerId: caller.engineer_id, code: setErr.code })
    return NextResponse.json({ error: '비밀번호를 바꾸지 못했습니다' }, { status: 500 })
  }

  // ── 표식을 끈다 — 세운 **그 자리에서** ──
  let cleared = true
  const { error } = await sb
    .from('engineers')
    .update({ must_change_password: false })
    .eq('engineer_id', caller.engineer_id)
  if (error) {
    if (!schemaMissing(error.code)) {
      // 못 껐다는 것을 **화면에 알린다** — 조용히 지나가면 사람이 갇힌다.
      console.error(`[${TAG}] 강제 변경 표식을 끄지 못했다`, { engineerId: caller.engineer_id, code: error.code })
      return NextResponse.json({ error: '표식을 끄지 못했습니다' }, { status: 500 })
    }
    cleared = false
  }

  // ⚠ 값은 넣지 않는다. 누가·언제만 남긴다.
  console.log(`[${TAG}] 본인이 비밀번호를 바꿨다`, { engineerId: caller.engineer_id, cleared })
  await writeAdminEvent(sb, {
    actorId: caller.engineer_id, action: 'password_changed',
    targetType: 'engineer', targetId: caller.engineer_id,
    detail: { cleared },
  })

  return NextResponse.json({ ok: true, cleared })
}
