/**
 * 실주 사유를 **언제부터 강제하나** — 기준일 하나 (2026-12-03).
 *
 * ── 왜 기준일이 필요한가 ──────────────────────────────────────────────────
 *   `docs/analytics-data-20261203.md` 가 짚은 것: `quotes.lost_reason_id` 가
 *   **238건 중 2건(0.8%)**, `sales_opportunities.lost_reason_id` 가 38건 중 1건,
 *   `competitor` 는 **0%** 다. 실주 분석 탭 전체가 이 칸에 달려 있는데 거의 비어 있다.
 *
 *   그래서 사유를 **필수로** 바꾼다. 다만 **이미 만료된 옛 건까지 소급하면**
 *   사람이 수백 건을 한꺼번에 떠안고, 기억에 없는 건에 아무 사유나 고르게 된다 —
 *   그러면 통계는 더 나빠진다. 그 자리를 가르는 것이 이 기준일이다.
 *
 * ── 무엇이 강제 대상인가 ──────────────────────────────────────────────────
 *   ① **만료가 이 시각 이후**인 건 — 견적 유효기간·포캐스트 마감일이 기준일 이후다.
 *   ② **실주 처리를 이 시각 이후에** 하는 건 — 옛 건을 지금 실주로 바꾸면 그때도 받는다.
 *
 *   그 전에 만료된 건은 **건드리지 않는다.** 홈을 막지도 않고, 저장을 막지도 않는다.
 *   분석에서는 「사유 미입력(구)」로만 따로 센다(OLD_PENDING_LABEL).
 *
 * ── ⚠ 종전 방침을 **뒤집는다** ───────────────────────────────────────────
 *   `lib/lostReason.ts` 의 머리글은 「막지 않는다(지시 L3)」였다 — 막으면 아무 사유나
 *   골라 통계를 더 망친다는 까닭이었다. 2026-12-03 지시로 **막는 쪽**으로 바꾼다.
 *   대신 막는 범위를 기준일 뒤로 좁히고, 홈만 덮는다(다른 화면은 그대로 쓴다) —
 *   그 둘이 「아무 사유나 고르게 되는」 쪽을 누르는 장치다.
 *
 * ※ 순수 함수만 둔다. DB·화면을 모른다.
 */

/**
 * **기준일** — 2026-12-04 00:00 KST.
 *
 * 글자로 둔다(ISO + 오프셋). `Date` 로 만들면 서버의 지역 시간대가 끼어든다 —
 * 우리는 KST 한 곳만 본다(lib/date.ts 의 todayKST 와 같은 태도다).
 */
export const ENFORCE_FROM = '2026-12-04T00:00:00+09:00'

/** 같은 시각의 **날짜**(KST). 날짜 칸(expected_close·유효기간)과 견줄 때 쓴다. */
export const ENFORCE_FROM_DATE = '2026-12-04'

/** 분석에서 옛 건을 세는 이름 — 강제 대상이 아닌 미입력분이다. */
export const OLD_PENDING_LABEL = '사유 미입력(구)'

/** 사람에게 보여 주는 한 줄 — 왜 지금 막히는지. */
export const ENFORCE_NOTE =
  `${ENFORCE_FROM_DATE}부터 만료·실주되는 건은 사유를 적어야 합니다 (그 전 건은 해당 없습니다)`

/**
 * 그 **날짜**가 기준일 이후인가 — 'YYYY-MM-DD' 를 받는다.
 *
 * 견적 유효기간(`quoteExpiry`)·포캐스트 마감일(`expected_close`)이 이 꼴이다.
 * 기준일 **당일은 포함**이다(2026-12-04 에 만료되는 건은 강제 대상이다).
 * 날짜가 없거나 꼴이 틀리면 **false** — 모르는 건을 막지 않는다.
 */
export function enforcedDate(date: string | null | undefined): boolean {
  const d = String(date ?? '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false
  return d >= ENFORCE_FROM_DATE
}

/**
 * **지금** 실주 처리를 하는 것인가 — 그 시각이 기준일 이후인가.
 *
 * `at` 을 주지 않으면 지금이다. 라우트가 저장을 막을 때 쓴다(사람이 지금 누른 일이므로
 * 평소에는 늘 참이다 — 기준일 **전**에 돌려 보는 하네스를 위해 받는다).
 */
export function enforcedNow(at?: string | number | Date): boolean {
  const t = at == null ? Date.now() : new Date(at).getTime()
  if (!Number.isFinite(t)) return false
  return t >= new Date(ENFORCE_FROM).getTime()
}

/**
 * 그 건이 **강제 대상**인가 — 만료일이 기준일 이후이거나, 지금 실주로 바꾸는 중이다.
 *
 * @param expiry  그 건의 만료일('YYYY-MM-DD'). 견적은 유효기간, 포캐스트는 마감일.
 * @param now     지금(없으면 현재). 「지금 실주 처리」를 가리는 쪽이다.
 */
export function enforcedFor(
  input: { expiry?: string | null; changingNow?: boolean },
  now?: string | number | Date,
): boolean {
  if (input.changingNow && enforcedNow(now)) return true
  return enforcedDate(input.expiry)
}

/** 강제 대상인데 사유가 비었을 때 라우트가 돌려주는 말. 화면이 그대로 띄운다. */
export const REASON_REQUIRED = '실주 사유를 먼저 골라 주세요'

/**
 * 견적을 **실패로 바꾸는 창**이 저장을 막아야 하나 (2026-12-04).
 *
 * `/api/quote-status` 의 `ENFORCE_HERE` 와 **같은 조건**이다 — 화면이 느슨하면
 * 사람이 단추를 누르고 나서야 400 을 본다. 두 자리가 같은 함수를 부른다.
 *
 * ⚠ 기준일 **전** 견적은 사유 없이도 넘어간다(12-03 정책). 막는 것은 기준일 뒤
 *   만료되는 건, 그리고 「지금」 실주로 바꾸는 건이다.
 *
 * @param expiry 그 견적의 유효기간('YYYY-MM-DD', lib/quoteStatus.ts 의 quoteExpiry).
 * @param picked 창에서 사유를 골랐나.
 */
export function quoteLostBlocked(
  input: { expiry: string | null | undefined; picked: boolean },
  now?: string | number | Date,
): boolean {
  if (input.picked) return false
  return enforcedFor({ expiry: input.expiry ?? null, changingNow: true }, now)
}

/** 아직 사유를 고르지 않았을 때 창이 적어 두는 안내. 강제 여부로 글자가 갈린다. */
export const pickReasonHint = (blocked: boolean): string =>
  blocked ? '사유를 골라야 처리됩니다' : '사유를 고르세요 (비워 두어도 처리됩니다)'
