/**
 * **속도 제한** — 한 사람(또는 한 주소)이 짧은 사이에 너무 많이 두드리는 것을 막는다.
 *
 * ── 왜 생겼나 (2026-12-02, 8절 보안 조사) ────────────────────────────────
 *   `/api/lead` 는 **인증이 없는 공개 라우트**다(대리점 리드 접수 폼). 방어선이 허니팟과
 *   값 재검증뿐이라, 그 주소를 아는 사람은 바깥에서 몇 줄짜리 반복문으로
 *     ① 리드 표에 쓰레기 줄을 무한정 쌓고
 *     ② **우리 메일 계정으로** 제가 적은 주소에 「리드 접수 확인」 메일을 계속 보낼 수 있다
 *        (수신 주소가 폼의 입력값이다 — 스팸 발판이 되고 발신 평판이 깎인다)
 *   저장·발송 비용이 들고, 사람이 알아채기 전에 메일 계정이 먼저 막힌다.
 *
 * ── 무엇을 막고 무엇을 못 막나 ───────────────────────────────────────────
 *   **메모리**에 센다. 서버리스에서는 인스턴스마다 제 카운터를 갖고, 인스턴스는 식었다
 *   깨어난다 — 그래서 이것은 **벽이 아니라 과속방지턱**이다. 손으로 한 번씩 두드리는
 *   일과 한 대에서 쏟아붓는 일은 막고, 여러 곳에서 나눠 때리는 일은 못 막는다.
 *   진짜 벽은 앞단(Vercel WAF·Cloudflare)이나 DB 카운터다 — 그 둘은 설정·표가 필요해
 *   오늘 밤에 하지 않았다(docs/security-redteam-20261203.md 의 로드맵).
 *
 *   **새 패키지를 들이지 않는다.** 서른 줄짜리 창 하나면 된다.
 *
 * 순수 모듈이다(시각만 밖에서 받는다) — 하네스가 그대로 돌린다.
 */

/** 한 묶음의 셈 — 열쇠마다 「창이 열린 시각 · 그 창에서 센 수」. */
export type RateBucket = Map<string, { from: number; hits: number }>

export type RateRule = {
  /** 창 하나에서 받아 주는 횟수. */
  limit: number
  /** 창의 길이(ms). */
  windowMs: number
}

export type RateVerdict =
  | { ok: true; remaining: number }
  /** 몇 초 뒤에 다시 오라고 말해 줄 수 있다(Retry-After). */
  | { ok: false; retryAfter: number }

/** 묶음 하나 만들기 — 라우트 모듈에 하나씩 둔다(모듈은 인스턴스가 살아 있는 동안 남는다). */
export const newBucket = (): RateBucket => new Map()

/**
 * 한 번 두드린 것을 센다. **센 뒤에 판정**한다 — 넘친 요청도 창을 늘리지 않는다
 * (넘칠 때마다 창이 뒤로 밀리면, 계속 두드리는 쪽이 영영 풀리지 않는다).
 *
 * @param now 지금(ms). 밖에서 받는다 — 하네스가 시간을 옮겨 가며 돌린다.
 */
export function hit(bucket: RateBucket, key: string, rule: RateRule, now: number): RateVerdict {
  const k = String(key || '-')
  const cur = bucket.get(k)
  if (!cur || now - cur.from >= rule.windowMs) {
    bucket.set(k, { from: now, hits: 1 })
    return { ok: true, remaining: Math.max(0, rule.limit - 1) }
  }
  cur.hits += 1
  if (cur.hits > rule.limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((cur.from + rule.windowMs - now) / 1000)) }
  }
  return { ok: true, remaining: Math.max(0, rule.limit - cur.hits) }
}

/**
 * 오래된 열쇠를 버린다 — 메모리가 끝없이 늘지 않게. 셀 때마다 한 번씩 부른다.
 * (열쇠가 적으면 공짜다. 많아지면 그때가 바로 치워야 할 때다.)
 */
export function sweep(bucket: RateBucket, rule: RateRule, now: number, max = 5000): void {
  if (bucket.size < max) return
  for (const [k, v] of bucket) if (now - v.from >= rule.windowMs) bucket.delete(k)
}

/**
 * 요청에서 **부르는 쪽의 주소**를 뽑는다.
 *
 * Vercel 뒤에서는 `x-forwarded-for` 의 **첫 번째**가 그 주소다(뒤는 거쳐 온 프록시들).
 * 머리글은 꾸며 보낼 수 있다 — 그래서 이 값은 **신원이 아니라 셈의 열쇠**로만 쓴다.
 * 없으면 `unknown` 하나로 모인다(그 경우 모두가 한 창을 나눠 쓴다 — 느슨한 쪽이 아니라
 * 빡빡한 쪽으로 틀리는 편이 낫다).
 */
export function callerIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for') ?? ''
  const first = fwd.split(',')[0]?.trim()
  return first || req.headers.get('x-real-ip')?.trim() || 'unknown'
}
