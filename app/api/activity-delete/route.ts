// 영업 활동 **한 줄 지우기** (2026-11-30).
//
// ── 왜 라우트인가 ─────────────────────────────────────────────────────────
//   지금까지 영업 활동에는 **지우는 길이 없었다**(수정 창의 삭제가 `canDelete={false}`
//   로 꺼져 있었다). 지우는 일을 열면서 둘이 필요해졌다:
//     (가) 누가 지울 수 있나를 **서버가** 판정한다 — 화면이 보낸 값을 믿지 않는다.
//     (나) 지운 자국을 `admin_events` 에 남긴다. 그 표는 RLS 로 **service role 만** 쓴다
//          (db/admin_events_20261127.sql — 관리자도 못 고치는 기록이라야 기록으로 쓸 수 있다).
//
// ── 누가 지울 수 있나 ─────────────────────────────────────────────────────
//   **그 기록을 쓴 사람**(sales_activities.engineer_id = 나), 또는 **admin 이상**.
//   둘 다 아니면 403 이다. 퇴사자는 들어오지 못한다(lib/apiCaller.ts 가 401).
//   판정은 고치기와 **같은 함수**다 — lib/activityPerm.ts 의 canEditActivity.
//
//   ⚠ 2026-12-04 (Kevin 결정) — 전에는 `canViewMenu(caller, 'admin')` 이었다. 그것은
//     역할이 아니라 **팀 설정**(team_permissions)에서 오는 값이라, 팀의 메뉴를 건드리면
//     남의 활동을 지울 권한이 **조용히 따라 움직였다.** 그리고 고치기는 「내 글 ‖
//     슈퍼관리자」로 더 좁아서, **지울 수는 있는데 고칠 수는 없는** 사람이 있었다 —
//     지우는 쪽이 더 센 일인데 더 넓었으니 거꾸로였다. 이제 역할 하나로 가른다.
//
// ── 무엇을 건드리지 않나 ──────────────────────────────────────────────────
//   **연결된 포캐스트와 할 일은 그대로 둔다.** 활동 한 줄은 「그날 무슨 일을 했나」이고,
//   포캐스트는 그와 별개로 서 있는 건이다. 활동을 지웠다고 그 건이 없던 일이 되지 않는다.
//   (sales_activities.opportunity_id 는 이 줄에만 있는 칸이라 지우면 함께 사라진다 —
//    포캐스트 쪽에서 활동을 가리키는 칸은 없다.)
//
// ⚠ **되돌릴 수 없다.** 창이 지우기 전에 한 번 묻는다(화면 쪽 ConfirmDialog).

import { NextRequest, NextResponse } from 'next/server'
import { dbMessage } from '@/lib/apiError'
import { loadCaller } from '@/lib/apiCaller'
import { writeAdminEvent } from '@/lib/adminEvents'
// 판정은 고치기 라우트·화면과 **같은 함수**다.
import { ACTIVITY_NO_DELETE, canEditActivity } from '@/lib/activityPerm'

const TAG = 'activity-delete'
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const activityId = Number(body?.activityId)
  if (!Number.isInteger(activityId) || activityId <= 0) return bad('기록을 찾지 못했습니다')

  const auth = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (auth.error) return auth.error
  const caller = auth.caller
  const sb = auth.sb

  // 지우기 전에 **서버가 직접 읽는다** — 누구 글인지도, 무엇을 지웠는지도 여기서 정한다.
  const { data: row, error: readErr } = await sb
    .from('sales_activities')
    .select('activity_id, customer_id, engineer_id, opportunity_id, activity_date, activity_type, content')
    .eq('activity_id', activityId)
    .maybeSingle()
  if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
  if (!row) return bad('기록을 찾지 못했습니다', 404)

  const mine = row.engineer_id != null && row.engineer_id === caller.engineer_id
  if (!canEditActivity(row, caller)) return bad(ACTIVITY_NO_DELETE, 403)

  /**
   * 자국이 **먼저**다. 지워진 줄의 유일한 기록이라, 적지 못하면 그 사실을 알고 지운다
   * (표가 아직 없으면 writeAdminEvent 가 서버 로그 한 줄로 떨어뜨리고 'logged' 를 준다 —
   *  그때도 지우는 일 자체는 막지 않는다. db/admin_events_20261127.sql).
   */
  const logged = await writeAdminEvent(sb, {
    actorId: caller.engineer_id,
    action: 'activity_deleted',
    targetType: 'activity',
    targetId: String(activityId),
    detail: {
      customer_id: row.customer_id,
      // 지운 사람이 **남의 글**을 지웠는지가 이 기록의 핵심이다.
      author_engineer_id: row.engineer_id,
      by_author: mine,
      activity_date: row.activity_date,
      activity_type: row.activity_type,
      // 내용은 앞머리만 — 기록은 얕게 적는 것이 이 표의 규칙이다.
      content_head: String(row.content ?? '').trim().slice(0, 120) || null,
      // 포캐스트 연결은 **건드리지 않는다**. 어느 건에 붙어 있던 줄인지만 적어 둔다.
      opportunity_id: row.opportunity_id,
    },
  })

  const { error } = await sb.from('sales_activities').delete().eq('activity_id', activityId)
  if (error) {
    console.error(`[${TAG}] delete failed`, { activityId, error })
    return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })
  }

  console.log(`[${TAG}] deleted`, { activityId, by: caller.email, mine, logged })
  return NextResponse.json({ ok: true, logged })
}
