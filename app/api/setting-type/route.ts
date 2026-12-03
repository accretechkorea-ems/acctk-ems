/**
 * 설정의 **분류표 두 개** 쓰기 한 곳 (2026-12-04, 2부 2절 ④).
 *
 *   `quote_categories`  견적 분류       — 자리 4곳 (lib/quoteCategories.ts)
 *   `activity_types`    영업활동 종류   — 자리 6곳 (lib/activityTypes.ts)
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   두 표의 더하기·이름 바꾸기·활성 전환·순서 바꾸기·지우기가 **브라우저에 있었다**.
 *   막는 것은 RLS 정책(`public.is_superadmin()`) 하나였고, 그 정책이 UPDATE 를 막을
 *   때는 **오류가 아니라 0행**으로 끝난다. 그래서 두 lib 이 똑같은 군더더기를 안고
 *   있었다 — 「0행이면 권한 문제로 알린다」. 쓰기가 서버로 오면 **쓰기 전에** 보고
 *   거절할 수 있다. 0행은 그때부터 정말로 「그 줄이 없다」는 뜻이다.
 *
 * ── 누가 ──────────────────────────────────────────────────────────────────
 *   **super admin 만**(`loadCaller({ kind: 'superadmin' })` → lib/roles.ts 의
 *   `isSuperAdminGate`).
 *
 *   ⚠ **넓어지지도 좁아지지도 않는지 확인한 방법.** RLS 가 부르는
 *     `public.is_superadmin()` 은 이 저장소의 `db/*.sql` 에 **없다**(DB 안에만 있다).
 *     그래서 그 함수와 맞춰 볼 수 없었다 — 대신 **단추를 내주는 쪽**과 맞췄다.
 *     관리 화면은 `isSuperRole(currentEngineer)` 로 `canEdit` 을 정한다
 *     (app/admin/page.tsx:1176 · 2318 · 2326). 그 판정은 `isSuperAdminGate` 보다
 *     **좁다**(옛 깃발 `permission_level='superadmin'` 만 있는 사람을 admin 으로 접는다).
 *     즉 **지금 단추를 누를 수 있는 사람은 전원 이 문을 지난다** — 좁아지지 않는다.
 *     넓어지는 쪽도 지금과 같다: 옛 깃발만 있는 사람은 화면에 단추가 없지만
 *     RLS 는 통과시켰고, 이 문도 통과시킨다.
 *
 * ── 표 이름은 **브라우저에서 받지 않는다** ────────────────────────────────
 *   service role 로 쓴다 — RLS 가 없다. `body.table` 을 그대로 `.from()` 에 넣으면
 *   아무 표나 고치는 길이 열린다. 브라우저가 보내는 것은 `kind` 라는 **낱말 둘 중
 *   하나**이고, 표 이름은 `lib/settingTypeWrite.ts` 의 허용 목록에만 있다.
 *
 * ── 글자는 **부르는 쪽이** 만든다 ─────────────────────────────────────────
 *   두 lib 이 이미 「이미 있는 코드입니다」·「활동 기록이 쓰고 있는 종류입니다」 같은
 *   제 문구를 갖고 있다. 라우트가 제 말로 바꿔 보내면 **화면 글자가 바뀐다**. 그래서
 *   오류 **낱말(code)** 을 함께 실어 보내고, 글자는 lib 이 고른다. 모르는 낱말일 때만
 *   라우트가 만든 안전한 한 문장을 쓴다(lib/apiError.ts — DB 가 한 말을 그대로
 *   보여 주지 않는다).
 *
 * ⚠ 이 두 표의 쓰기 GRANT 는 아직 `db/browser_write_revoke_20261204.sql` 에 넣지
 *   않는다 — 넣는 것은 **옮긴 표가 다 모인 뒤**다(1부 2절 ① 의 약속).
 */

import { NextRequest, NextResponse } from 'next/server'
import { loadCaller } from '@/lib/apiCaller'
import { dbMessage } from '@/lib/apiError'
import {
  SETTING_NOT_FOUND, SETTING_SYSTEM_LOCKED, settingRequest,
} from '@/lib/settingTypeWrite'

const TAG = 'setting-type'

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status })
/** DB 오류 — 글자와 **낱말**을 함께 보낸다(글자는 부르는 쪽이 고른다). */
const fail = (err: { code?: string | null; message?: string | null }, status = 400) =>
  NextResponse.json({ error: dbMessage(err, TAG), code: err?.code ?? '' }, { status })
const missing = (noun: string) =>
  NextResponse.json({ error: `${noun}를 찾지 못했습니다`, code: SETTING_NOT_FOUND }, { status: 404 })

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as Record<string, unknown>

  const made = settingRequest(body)
  if ('error' in made) return bad(made.error)
  const { spec, action, code, patch, order } = made

  const auth = await loadCaller({ kind: 'superadmin' }, { tag: TAG, req, method: 'POST' })
  if (auth.error) return auth.error
  const { sb } = auth

  // ── 더하기 ───────────────────────────────────────────────────────────────
  if (action === 'add') {
    const { error } = await sb.from(spec.table).insert(patch)
    if (error) return fail(error)
    return NextResponse.json({ ok: true })
  }

  // ── 지우기 — 자동으로 남는 종류는 지울 수 없다 ──────────────────────────
  /**
   * `is_system` 줄은 사람이 고르는 종류가 아니다(「리드 등록」 — 리드 전환이 자동으로
   * 남긴다). 화면은 그 줄에 지우기 단추를 내주지 않고(`canDeleteActivityType`),
   * 쓰는 활동이 있으면 FK 도 막는다(23503). **서버가 마지막 문턱이다** — 화면이
   * 내주지 않는 길을 서버가 열어 두지 않는다.
   */
  if (action === 'delete') {
    const { data: row, error: readErr } = await sb
      .from(spec.table).select('code, is_system').eq(spec.key, code).maybeSingle()
    if (readErr) return fail(readErr)
    if (!row) return missing(spec.noun)
    if ((row as { is_system?: boolean | null }).is_system) {
      return NextResponse.json(
        { error: '자동으로 남는 종류는 지울 수 없습니다', code: SETTING_SYSTEM_LOCKED },
        { status: 403 },
      )
    }
    const { data, error } = await sb.from(spec.table).delete().eq(spec.key, code).select('code')
    if (error) return fail(error)
    if (!data || data.length === 0) return missing(spec.noun)
    return NextResponse.json({ ok: true })
  }

  // ── 순서 바꾸기 ──────────────────────────────────────────────────────────
  /**
   * 어느 줄을 몇 번으로 할지는 **부르는 쪽이 셈한다**(목록을 들고 있는 쪽이다 —
   * 두 lib 의 `move…` 가 그 순수 셈을 그대로 갖고 있다). 라우트는 **값이 달라진 줄만**
   * 받아 하나씩 쓴다. 한 트랜잭션이 아니다 — 여덟 줄짜리 관리 표라 중간에 실패해도
   * 다시 누르면 정리된다(종전과 같다. 그 사실을 화면이 알린다).
   */
  if (action === 'reorder') {
    for (const row of order) {
      const { data, error } = await sb
        .from(spec.table).update({ sort_order: row.sort_order })
        .eq(spec.key, row.code).select('code')
      if (error) return fail(error)
      if (!data || data.length === 0) return missing(spec.noun)
    }
    return NextResponse.json({ ok: true })
  }

  // ── 이름 바꾸기 · 활성 전환 · 비방문 전환 ────────────────────────────────
  const { data, error } = await sb
    .from(spec.table).update(patch).eq(spec.key, code).select('code')
  if (error) return fail(error)
  if (!data || data.length === 0) return missing(spec.noun)
  return NextResponse.json({ ok: true })
}
