/**
 * 영업 활동(`sales_activities`) **쓰기 한 곳** (2026-12-04, 보안 2-1 ③).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   이 표의 담기·고치기가 **브라우저에 있었다** — 세 자리다.
 *     · components/home/list/CompanyPane.tsx (담기 · 고치기)
 *     · hooks/pipeline/useDealDetail.ts      (담기 — 포캐스트 상세의 한 줄 적기)
 *   지우기만 2026-11-30 에 라우트로 갔다(app/api/activity-delete). 그래서 **지우는
 *   일은 서버가 판정하는데 고치는 일은 화면이 판정하는** 어정쩡한 상태였다 —
 *   콘솔에서 같은 토큰으로 남의 활동을 고칠 수 있었다.
 *
 * ── 누가 ──────────────────────────────────────────────────────────────────
 *   담기  로그인한 직원. 활동의 주인(`engineer_id`)은 **나**이거나, 화면이 고른
 *         사람이다(포캐스트 상세의 담당 드롭다운, 2026-12-02). 보낸 번호를 믿지
 *         않고 **그 사람이 재직 중인지** 다시 본다 — 퇴사자에게 붙이면 그 줄은
 *         아무의 목록에도 뜨지 않고 조용히 사라진다.
 *   고치기 **내가 쓴 줄**이거나 **슈퍼관리자**. 화면의 `canEditActivity` 와 같은
 *         규칙이고(components/home/list/CompanyPane.tsx), 화면이 보낸 주인이 아니라
 *         **그 줄을 다시 읽어** 판정한다.
 *   ⚠ 지우기(activity-delete)는 「내 글 ‖ **관리 메뉴**」다 — 고치기보다 넓다.
 *     넓은 쪽으로 맞추지 않았다. 지금 화면이 내는 단추가 이 규칙이고,
 *     **넓히는 것은 기능 변경**이라 이 밤에 할 일이 아니다.
 *
 * ── 자국 ──────────────────────────────────────────────────────────────────
 *   **고칠 때만** `admin_events` 한 줄(`activity_edited`)이다. 바뀌기 전의 글이
 *   어디에도 남지 않기 때문이다(지우기와 같은 까닭).
 *   ⚠ **담을 때는 적지 않는다.** 담긴 줄 자체가 기록이고, 사건을 또 적으면
 *     활동 이력에 같은 일이 두 번 선다 — lib/customerEvents.ts 의 머리말이
 *     경계하는 바로 그 일이다(「영업 활동 통계가 부푼다」).
 *   기록이 실패해도 **일을 되돌리지 않는다**.
 *
 * ⚠ 이 표의 쓰기 정책은 아직 `db/browser_write_revoke_20261204.sql` 에 넣지 않는다 —
 *   넣는 것은 **옮긴 표가 다 모인 뒤**다(1부 2절 ① 의 약속).
 */

import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadCaller } from '@/lib/apiCaller'
import { dbMessage } from '@/lib/apiError'
import { isSuperAdminGate } from '@/lib/roles'
import { writeAdminEvent } from '@/lib/adminEvents'
// 판정·다듬기는 **공용 함수**다 — 하네스가 같은 것을 돌린다.
import { ACTIVITY_NOT_MINE, activityPatch, asActivityId, canWriteActivity } from '@/lib/activityWrite'

const TAG = 'activity'
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status })
const fail = (err: unknown, status = 500) =>
  NextResponse.json({ error: dbMessage(err as never, TAG) }, { status })

/** 그 사람이 **일하는 사람인가**(포캐스트 라우트와 같은 판정이다). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function liveEngineer(sb: SupabaseClient<any, any, any>, id: number): Promise<boolean> {
  const { data, error } = await sb
    .from('engineers').select('engineer_id, left_at, resigned_date')
    .eq('engineer_id', id).maybeSingle()
  if (error || !data) return false
  return data.left_at == null && data.resigned_date == null
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const action = String(body?.action ?? '')
  if (action !== 'create' && action !== 'update') return bad('무엇을 할지 알 수 없습니다')

  const auth = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (auth.error) return auth.error
  const { caller, sb } = auth

  // 공통으로 보는 값 — 담기·고치기가 **같은 검사**를 지난다(lib/activityWrite.ts).
  const made = activityPatch(body)
  if ('error' in made) return bad(made.error)
  const patch = made.patch

  if (action === 'create') {
    const customerId = asActivityId(body?.customerId)
    if (!customerId) return bad('사업장을 고르세요')
    // 활동의 주인 — 비면 나다. 보낸 번호는 **다시 확인한다**.
    const ownerId = asActivityId(body?.engineerId) ?? caller.engineer_id
    if (!ownerId) return bad('사용자 정보를 불러오지 못했습니다')
    if (ownerId !== caller.engineer_id && !(await liveEngineer(sb, ownerId))) {
      return bad('그 담당자에게는 붙일 수 없습니다')
    }
    const { data, error } = await sb
      .from('sales_activities')
      .insert({ customer_id: customerId, engineer_id: ownerId, ...patch })
      .select('activity_id')
      .maybeSingle()
    if (error) return fail(error)
    return NextResponse.json({ ok: true, activityId: data?.activity_id ?? null })
  }

  // ── 고치기 ───────────────────────────────────────────────────────────────
  const activityId = asActivityId(body?.activityId)
  if (!activityId) return bad('기록을 찾지 못했습니다')

  // 화면이 보낸 주인을 믿지 않는다 — **그 줄을 다시 읽어** 판정한다.
  const { data: row, error: readErr } = await sb
    .from('sales_activities')
    .select('activity_id, customer_id, engineer_id, activity_date, activity_type, content')
    .eq('activity_id', activityId)
    .maybeSingle()
  if (readErr) return fail(readErr)
  if (!row) return bad('기록을 찾지 못했습니다', 404)

  const mine = row.engineer_id != null && row.engineer_id === caller.engineer_id
  const may = canWriteActivity(
    { me: caller.engineer_id, superAdmin: isSuperAdminGate(caller) }, row,
  )
  if (!may) return bad(ACTIVITY_NOT_MINE, 403)

  const { error } = await sb
    .from('sales_activities')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('activity_id', activityId)
  if (error) return fail(error)

  /**
   * 자국 — 바뀌기 **전**의 글이 여기에만 남는다. 남의 글을 고쳤는지가 핵심이라
   * `by_author` 를 함께 적는다(지우기 라우트와 같은 모양).
   */
  const logged = await writeAdminEvent(sb, {
    actorId: caller.engineer_id,
    action: 'activity_edited',
    targetType: 'activity',
    targetId: String(activityId),
    detail: {
      customer_id: row.customer_id,
      author_engineer_id: row.engineer_id,
      by_author: mine,
      before: { activity_date: row.activity_date, activity_type: row.activity_type, content: row.content },
      after: { activity_date: patch.activity_date, activity_type: patch.activity_type, content: patch.content },
    },
  })
  return NextResponse.json({ ok: true, logged })
}
