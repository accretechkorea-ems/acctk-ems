// 새 비밀번호를 정했다 — **강제 변경 표식을 끈다** (2026-12-02).
//
// ── 왜 라우트인가 ──────────────────────────────────────────────────────────
//   전에는 화면이 제 손으로 껐다(`supabase.from('engineers').update(...)`). 그런데
//   `engineers` 는 **열 단위로 권한을 주는 표**다(db/devices_status_grant.sql 의 머리말,
//   db/APPLIED.md 2026-10-28). `must_change_password` 를 더할 때
//   `grant update (must_change_password) ... to authenticated` 를 함께 돌리지 않았으므로,
//   로그인 사용자의 조회는 **42501(permission denied)** 로 거절된다. 화면은 그 실패를
//   로그로만 남기고 /dashboard 로 옮겼고, 표식이 그대로라 미들웨어가 다시 비밀번호
//   화면으로 돌려보냈다 — 같은 주소라 화면이 그대로 서서 「이동 중…」에 멈췄다.
//
//   그래서 끄는 일을 **service role** 로 옮긴다. 열 권한을 더 주지 않아도 되고
//   (브라우저에 쓰기 권한을 넓히는 것보다 좁다), Kevin 이 돌릴 SQL 도 늘지 않는다.
//
// ── 누가 부를 수 있나 ─────────────────────────────────────────────────────
//   **본인뿐이다.** 로그인한 사람의 행만 끈다(engineer_id 를 몸통에서 받지 않는다 —
//   받으면 남의 표식을 끄는 길이 열린다).
//
// ── 칸이 아직 없으면 ──────────────────────────────────────────────────────
//   42703 이면 끌 것이 없다. 그때는 미들웨어도 떠밀지 않으므로 짝이 맞는다 —
//   `{ ok: true, cleared: false }` 로 **성공**으로 돌려준다(화면은 그대로 홈으로 간다).

import { loadCaller } from '@/lib/apiCaller'
import { NextResponse } from 'next/server'

const TAG = 'account/password-changed'

/** 칸·표가 아직 없다는 뜻인가 — 그때는 끌 것이 없다. */
const schemaMissing = (code?: string): boolean =>
  code === '42703' || code === 'PGRST204' || code === 'PGRST205' || code === '42P01'

export async function POST() {
  const { error: authErr, caller, sb } = await loadCaller({ kind: 'login' }, { tag: TAG, method: 'POST' })
  if (authErr) return authErr

  const { error } = await sb
    .from('engineers')
    .update({ must_change_password: false })
    .eq('engineer_id', caller.engineer_id)

  if (error) {
    if (schemaMissing(error.code)) {
      return NextResponse.json({ ok: true, cleared: false })
    }
    // 못 껐다는 것을 **화면에 알린다** — 조용히 지나가면 사람이 갇힌다.
    console.error(`[${TAG}] 강제 변경 표식을 끄지 못했다`, { engineerId: caller.engineer_id, code: error.code })
    return NextResponse.json({ error: '표식을 끄지 못했습니다' }, { status: 500 })
  }

  console.log(`[${TAG}] 강제 변경 표식을 껐다`, { engineerId: caller.engineer_id })
  return NextResponse.json({ ok: true, cleared: true })
}
