/**
 * **「지금 백업」** — 관리 화면이 누를 길 (2026-12-03, 보안 2-4).
 *
 * ── 무엇을 하나 ───────────────────────────────────────────────────────────
 *   GitHub Actions 의 `backup` 흐름을 **손으로** 한 번 돌린다
 *   (`.github/workflows/backup.yml` 의 `workflow_dispatch`).
 *   평소에는 매일 03:00 KST 에 저절로 돈다 — 이 길은 「지금 받아 두고 싶다」일 때다
 *   (큰 SQL 을 돌리기 전, 사람을 많이 지우기 전).
 *
 * ── 누가 ──────────────────────────────────────────────────────────────────
 *   **super_admin 뿐.** 백업을 돌리는 일은 돈이 들지 않지만, 아무나 누르면 Actions 가
 *   줄을 서고 DB 에 pg_dump 가 겹친다. 그리고 「언제 받았나」는 운영 기록이다.
 *
 * ── ⚠ 단추는 아직 없다 ───────────────────────────────────────────────────
 *   관리 화면에 붙이는 일은 **관리 리뉴얼 때** 한다(지시). 지금은 길만 둔다 —
 *   `curl` 로도 부를 수 있고, 리뉴얼 때 단추가 이 길을 쓴다.
 *
 * ── 돌기 전에 넣어야 하는 것 ──────────────────────────────────────────────
 *   `GITHUB_DISPATCH_TOKEN`  — fine-grained PAT, 이 저장소에 **Actions: write** 하나만.
 *   `GITHUB_REPO`            — `accretechkorea-ems/acctk-ems` (없으면 이 값을 쓴다)
 *
 *   토큰이 없으면 **503 으로 무엇이 없는지 말한다** — 조용히 「돌렸다」고 하지 않는다.
 */

import { NextResponse } from 'next/server'
import { loadCaller } from '@/lib/apiCaller'
import { isSuperAdminGate } from "@/lib/roles"

const TAG = 'admin-backup'

/** 어느 저장소의 어느 흐름을 돌리나. */
const DEFAULT_REPO = 'accretechkorea-ems/acctk-ems'
const WORKFLOW = 'backup.yml'

/** 토큰이 없을 때 화면에 그대로 뜨는 말. */
export const NO_TOKEN_MESSAGE =
  '백업을 돌릴 토큰이 없습니다 — GITHUB_DISPATCH_TOKEN 을 먼저 넣어 주세요(docs/restore.md)'

export async function POST(req: Request) {
  const { error: authErr, caller } = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (authErr) return authErr
  // 화면이 단추를 숨기는 것으로 끝내지 않는다 — 여기서 다시 본다.
  if (!isSuperAdminGate(caller)) {
    return NextResponse.json({ error: '백업은 최고관리자만 돌릴 수 있습니다' }, { status: 403 })
  }

  const token = process.env.GITHUB_DISPATCH_TOKEN
  if (!token) {
    console.warn(`[${TAG}] 토큰이 없다`)
    return NextResponse.json({ error: NO_TOKEN_MESSAGE }, { status: 503 })
  }
  const repo = process.env.GITHUB_REPO || DEFAULT_REPO

  const body = await req.json().catch(() => null) as { reason?: unknown } | null
  const reason = String(body?.reason ?? '').trim().slice(0, 120)
    || `관리 화면에서 손으로 (${caller.email})`

  let res: Response
  try {
    res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ ref: 'master', inputs: { reason } }),
    })
  } catch (e) {
    console.error(`[${TAG}] GitHub 에 닿지 못했다`, e instanceof Error ? e.message : e)
    return NextResponse.json({ error: '지금 백업을 돌릴 수 없습니다 — 잠시 뒤에 다시' }, { status: 502 })
  }

  // GitHub 은 성공에 **204 No Content** 를 준다(본문이 없다).
  if (res.status !== 204) {
    const text = await res.text().catch(() => '')
    console.error(`[${TAG}] 돌리지 못했다`, { status: res.status, body: text.slice(0, 200) })
    const hint = res.status === 404
      ? '흐름이나 저장소를 찾지 못했습니다 — 토큰 권한(Actions: write)을 확인해 주세요'
      : '백업을 돌리지 못했습니다'
    return NextResponse.json({ error: hint }, { status: 502 })
  }

  console.log(`[${TAG}] 돌렸다`, { by: caller.email, reason })
  return NextResponse.json({
    ok: true,
    // 받은 것을 보러 갈 자리 — 단추가 이 주소를 새 창으로 연다.
    actionsUrl: `https://github.com/${repo}/actions/workflows/${WORKFLOW}`,
  })
}
