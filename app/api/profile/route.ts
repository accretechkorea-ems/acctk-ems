/**
 * 내 프로필 저장 — `engineers` 내 행 하나 (2026-12-04, 낮 5부).
 *
 *   POST /api/profile
 *   { name, initials, tel, profile_image_url, home_address, home_lat, home_lng }
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   내 정보 화면이 `engineers` 를 **브라우저에서 직접** 고치고 있었다
 *   (`app/account/page.tsx` 한 자리). 그 표는 **이름·이니셜·권한·퇴사일**이 사는
 *   자리다. 막는 것은 RLS 하나뿐이고, 고칠 대상(`engineer_id`)도 화면이 들고 있던
 *   값이었다. 콘솔을 열 수 있는 사람에게는 「내 행만」이 약속에 불과했다.
 *
 * ── 무엇이 달라지나 ───────────────────────────────────────────────────────
 *   **대상이 세션에서 나온다.** 이 라우트는 `engineer_id` 를 **몸통에서 받지
 *   않는다** — `loadCaller` 가 쿠키로 알아낸 `caller.engineer_id` 로만 쓴다.
 *   보낼 수 없으니 남의 행을 고칠 길이 없다(권한을 보는 것이 아니라 **길이 없다**).
 *
 *   ⚠ 그래서 이 라우트는 **권한 칸을 쓰지 않는다**. `permission_level`·`role`·
 *     `resigned_date`·`teams`·`position`·`email`·`office` 는 여기서 손대지 않는다 —
 *     그것은 관리자 화면의 일이고 `/api/update-engineer`(superadmin)가 한다.
 *     쓰는 칸은 `lib/profileWrite.ts` 의 일곱으로 **고정**이다.
 *
 * ── 바뀌지 않는 것 ────────────────────────────────────────────────────────
 *   · 글자. 이니셜 겹침은 `INITIALS_TAKEN_MESSAGE` 그대로다(`lib/initials.ts`).
 *   · 순서. 사진 올리기(Storage)와 주소→좌표(지오코딩)는 **화면에 남는다**.
 *     화면은 이니셜을 **먼저** 본 뒤 사진을 올린다 — 그 순서를 바꾸면 이니셜이
 *     겹쳤을 때 버킷에 고아 사진이 남는다.
 *   · 이니셜 겹침 판정도 그대로 `isInitialsTaken` 이다. 다만 여기서는 service role
 *     이라 **RLS 가 가린 행까지** 본다 — 화면의 앞선 검사보다 **더 맞다**.
 *
 * ⚠ 이 표의 쓰기 GRANT 는 아직 회수하지 않는다 — 회수는 **옮긴 표가 다 모인 뒤**다.
 */

import { NextRequest, NextResponse } from 'next/server'
import { loadCaller } from '@/lib/apiCaller'
import { dbMessage } from '@/lib/apiError'
import { INITIALS_TAKEN_MESSAGE, isInitialsTaken, isInitialsUniqueViolation, normalizeInitials } from '@/lib/initials'
import { PROFILE_INITIALS_TAKEN, PROFILE_NAME_REQUIRED, profilePatch } from '@/lib/profileWrite'

const TAG = 'profile'

const bad = (message: string, code: string, status = 400) =>
  NextResponse.json({ error: message, code }, { status })

export async function POST(req: NextRequest) {
  // 로그인·재직 확인 + service role 클라이언트를 한 줄로(lib/apiCaller.ts).
  // 메뉴 권한은 보지 않는다 — **내 행**을 고치는 일이라 재직자면 된다.
  const { error: authErr, caller, sb } = await loadCaller({ kind: 'login' }, { tag: TAG, method: 'POST' })
  if (authErr) return authErr

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return bad('보낸 값이 없습니다', PROFILE_NAME_REQUIRED)

  const shaped = profilePatch(body as Record<string, unknown>)
  if ('code' in shaped) return bad('이름을 입력해 주세요', shaped.code)
  const { patch } = shaped

  // ── 이니셜 겹침 — 쓰기 **전에** 본다 ────────────────────────────────────
  // 빈 값은 판정 대상이 아니다(`isInitialsTaken` 이 그렇게 본다).
  if (patch.initials) {
    const { data: peers, error: peerErr } = await sb
      .from('engineers')
      .select('engineer_id, initials, resigned_date')
      .eq('initials', normalizeInitials(patch.initials))
    // 조회가 실패하면 **막는다**. 겹침을 못 봤는데 쓰면 23505 로 터지거나 더 나쁘다.
    if (peerErr) {
      console.error(`[${TAG}] 이니셜 조회 실패`, peerErr)
      return NextResponse.json({ error: dbMessage(peerErr, TAG), code: peerErr.code ?? '' }, { status: 400 })
    }
    if (isInitialsTaken(peers, patch.initials, caller.engineer_id)) {
      return bad(INITIALS_TAKEN_MESSAGE, PROFILE_INITIALS_TAKEN, 409)
    }
  }

  // ── 쓰기 — **내 행 하나** ───────────────────────────────────────────────
  // ⚠ 대상은 세션이 정한다. 몸통의 engineer_id 는 읽지도 않는다.
  const { error } = await sb.from('engineers').update(patch).eq('engineer_id', caller.engineer_id)

  if (error) {
    console.error(`[${TAG}] 프로필 저장 실패`, error)
    // 둘이 같은 순간에 같은 이니셜을 저장하면 조회를 지나고도 23505 가 난다.
    // 그때도 사람이 읽는 글자는 하나다.
    if (isInitialsUniqueViolation(error)) {
      return bad(INITIALS_TAKEN_MESSAGE, PROFILE_INITIALS_TAKEN, 409)
    }
    return NextResponse.json({ error: dbMessage(error, TAG), code: error.code ?? '' }, { status: 400 })
  }

  return NextResponse.json({ ok: true })
}
