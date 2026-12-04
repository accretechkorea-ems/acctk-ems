/**
 * 알림 읽음 처리 — `notifications.is_read` (2026-12-04, 낮 5부).
 *
 *   POST /api/notification-read   { id: 12 }     그 한 건
 *   POST /api/notification-read   { all: true }  내 안 읽은 것 전부
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   읽음 처리가 **브라우저에서** 그 표를 고치고 있었다. 한 건은 `id` 하나로,
 *   모두 읽음은 화면이 들고 있던 `engineerId` 로 고쳤다 — 막는 것은 RLS 하나였다.
 *   남의 알림을 읽음으로 바꾸는 것은 **그 사람이 못 본 알림을 묻는** 일이다.
 *
 * ── 무엇이 달라지나 ───────────────────────────────────────────────────────
 *   누구의 알림인지를 **세션이 정한다**. `engineer_id` 는 몸통에서 받지 않는다.
 *     · 한 건  — 먼저 그 줄의 주인을 보고(`isOwner`), 내 것이 아니면 **403**.
 *     · 전부   — `.eq('engineer_id', caller.engineer_id)` 로만 쓴다.
 *   한 건 쪽도 `.eq('engineer_id', caller.engineer_id)` 를 **함께** 건다 —
 *   조회와 쓰기 사이에 주인이 바뀌는 일은 없지만, 쓰기 자체가 좁은 쪽이 낫다.
 *
 * ── 바뀌지 않는 것 ────────────────────────────────────────────────────────
 *   · 화면은 실패해도 **조용하다**(종전처럼 콘솔에만 남기고 목록을 그대로 둔다).
 *   · 이미 읽은 건은 화면이 먼저 걸러서 요청조차 하지 않는다 — 그대로다.
 *   · 받아 둔 목록을 그 자리에서 고쳐 배지가 바로 줄어드는 것도 그대로다.
 *
 * ⚠ 이 표의 쓰기 GRANT 는 아직 회수하지 않는다 — 회수는 옮긴 표가 다 모인 뒤다.
 */

import { NextRequest, NextResponse } from 'next/server'
import { isOwner, loadCaller } from '@/lib/apiCaller'
import { dbMessage } from '@/lib/apiError'
import {
  NOTIFICATION_BAD_REQUEST, NOTIFICATION_NOT_MINE, NOTIFICATION_NOT_MINE_MESSAGE,
  notificationReadRequest,
} from '@/lib/notificationRead'

const TAG = 'notification-read'

const bad = (message: string, code: string, status = 400) =>
  NextResponse.json({ error: message, code }, { status })

export async function POST(req: NextRequest) {
  // 로그인·재직 확인 + service role 클라이언트를 한 줄로(lib/apiCaller.ts).
  // 메뉴 권한은 보지 않는다 — **내 알림**을 읽음으로 바꾸는 일이다.
  const { error: authErr, caller, sb } = await loadCaller({ kind: 'login' }, { tag: TAG, method: 'POST' })
  if (authErr) return authErr

  const body = await req.json().catch(() => null)
  const want = notificationReadRequest(body)
  if ('code' in want) return bad('보낸 값이 올바르지 않습니다', NOTIFICATION_BAD_REQUEST)

  // ── 전부 ────────────────────────────────────────────────────────────────
  if (want.kind === 'all') {
    const { error } = await sb.from('notifications')
      .update({ is_read: true })
      .eq('engineer_id', caller.engineer_id)
      .eq('is_read', false)
    if (error) {
      console.error(`[${TAG}] 모두 읽음 실패`, error)
      return NextResponse.json({ error: dbMessage(error, TAG), code: error.code ?? '' }, { status: 400 })
    }
    return NextResponse.json({ ok: true })
  }

  // ── 한 건 — 주인을 먼저 본다 ────────────────────────────────────────────
  const { data: row, error: findErr } = await sb
    .from('notifications')
    .select('id, engineer_id')
    .eq('id', want.id)
    .maybeSingle()
  if (findErr) {
    console.error(`[${TAG}] 알림 조회 실패`, findErr)
    return NextResponse.json({ error: dbMessage(findErr, TAG), code: findErr.code ?? '' }, { status: 400 })
  }
  // 없는 건과 남의 건을 **같은 말**로 돌려준다 — 번호를 넣어 보며 남의 알림이
  // 있는지 알아내는 길을 열지 않는다.
  if (!row || !isOwner(row, caller)) {
    return bad(NOTIFICATION_NOT_MINE_MESSAGE, NOTIFICATION_NOT_MINE, 403)
  }

  const { error } = await sb.from('notifications')
    .update({ is_read: true })
    .eq('id', want.id)
    .eq('engineer_id', caller.engineer_id)
  if (error) {
    console.error(`[${TAG}] 읽음 처리 실패`, error)
    return NextResponse.json({ error: dbMessage(error, TAG), code: error.code ?? '' }, { status: 400 })
  }
  return NextResponse.json({ ok: true })
}
