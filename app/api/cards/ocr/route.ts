// 명함 **한 장**을 읽는다 — Claude 비전 (2026-11-23, PDF 2026-11-24).
//
// ── 왜 있나 ──────────────────────────────────────────────────────────────
//   2026-11-23 까지는 브라우저에서 돌리는 공개 OCR 패키지가 읽었다. 내가 그린 또렷한
//   샘플에서는 10/10 이었지만 **실제 사진 4장에서는 쓸 수 없는 수준**이었다. 모델로 바꿨다.
//
// ── 무엇을 받나 ──────────────────────────────────────────────────────────
//   사진(jpg·png·webp·gif) 또는 **한 페이지짜리 PDF**. 스캐너가 페이지당 명함 하나로
//   만들어 주므로, 브라우저가 페이지를 떼어 한 장씩 보낸다(2026-11-24).
//   읽는 규칙은 lib/cardOcrServer.ts 하나다 — 여러 장 라우트와 같은 길을 쓴다.
//
// ── 사진은 남기지 않는다 ─────────────────────────────────────────────────
//   메모리에서 base64 로 바꿔 모델에 넘기고 버린다. 디스크에도, Storage 에도,
//   로그에도 적지 않는다. 남기는 것은 **토큰 수**뿐이다.
//
// ── 누가 ─────────────────────────────────────────────────────────────────
//   로그인한 직원이면 된다. 명함 등록과 같은 문턱이다.
//
// ── 열쇠가 없을 때 ───────────────────────────────────────────────────────
//   500 으로 떨어뜨리지 않는다. `{ ok:false, reason:'no_key' }` 로 조용히 알려 주고,
//   화면이 「OCR 설정이 안 되어 있습니다 — 관리자에게 문의」를 띄운 뒤 직접 입력으로 간다.

import { NextResponse } from 'next/server'
import { loadCaller } from '@/lib/apiCaller'
import { filledCount, readCard, type ReadFail } from '@/lib/cardOcrServer'
import { hit, newBucket, sweep, type RateRule } from '@/lib/rateLimit'

const TAG = 'cards-ocr'

// ── 비용 턱 (2026-12-02, 5절 — 보안 중-3) ───────────────────────────────
// 모델을 부르는 길은 **돈이 나간다**. 로그인한 사람(또는 훔친 세션)이 반복문으로
// 부르면 요금이 그대로 나가고, 아무도 보고 있지 않으면 한참 뒤에야 안다.
// 사람마다 한 시간에 120번 — 한 장씩 읽는 길이라 넉넉하다(사람이 손으로 올리는 속도의 몇 배다).
// ⚠ 메모리로 센다(lib/rateLimit.ts) — 인스턴스마다 제 카운터다. 벽이 아니라 과속방지턱.
const PER_HOUR: RateRule = { limit: 120, windowMs: 60 * 60 * 1000 }
const bucket = newBucket()

/** 까닭마다 알맞은 응답 번호 — 열쇠 없음만 200 으로 조용히 알린다. */
const STATUS: Record<ReadFail, number> = {
  no_key: 200, no_file: 400, too_big: 413, bad_type: 415, parse: 200, api: 502,
  // 429 — **기다렸다 다시**다(실패가 아니다). 화면이 Retry-After 를 보고 다시 보낸다.
  rate: 429,
}

export async function POST(req: Request) {
  const { error: authErr, caller } = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (authErr) return authErr

  const now = Date.now()
  sweep(bucket, PER_HOUR, now)
  const quota = hit(bucket, String(caller.engineer_id ?? caller.email), PER_HOUR, now)
  if (!quota.ok) {
    console.warn(`[${TAG}] 비용 턱`, { by: caller.email, retryAfter: quota.retryAfter })
    return NextResponse.json(
      { ok: false, reason: 'too_many' as const },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfter) } },
    )
  }

  const key = process.env.ANTHROPIC_API_KEY
  if (!key) {
    console.error(`[${TAG}] ANTHROPIC_API_KEY 가 없다 — 읽기를 건너뛴다`)
    return NextResponse.json({ ok: false, reason: 'no_key' as const })
  }

  const form = await req.formData().catch(() => null)
  const got = await readCard(form?.get('image'), key)
  if (!got.ok) {
    // 429 면 **얼마나 기다릴지**도 함께 — 화면이 그 값을 그대로 따른다(2026-12-03).
    const after = got.reason === 'rate' ? got.retryAfterSec ?? null : null
    return NextResponse.json(
      { ok: false, reason: got.reason, ...(after ? { retryAfter: after } : {}) },
      { status: STATUS[got.reason], ...(after ? { headers: { 'Retry-After': String(after) } } : {}) },
    )
  }
  // 남기는 것은 토큰 수와 채운 칸 수뿐이다 — 파일도, 읽은 값도 적지 않는다.
  console.log(`[${TAG}] read`, { ...got.usage, filled: filledCount(got.fields) })
  return NextResponse.json({ ok: true, fields: got.fields, usage: got.usage })
}
