/**
 * 홈 「내 분석」 카드의 **네 숫자** (2026-12-04, [6]).
 *
 * 수주율 · 실주 사유 1위 · 평균 영업 기간 · 진행 중 금액.
 *
 * ── 어디서 오나 ────────────────────────────────────────────────────────────
 *   셋은 홈이 **이미 싣고 있는 줄**로 센다(`hooks/dashboard/useDashboardCards.ts`) —
 *   견적(수주율·평균 영업 기간)과 영업기회(진행 중 금액). 넷째(실주 사유)만 줄이 따로다.
 *   홈은 자료 요청이 가장 많은 화면이라(2026-12-04 실측 18건), **없는 줄을 새로
 *   만들지 않는 것**이 이 모듈의 첫 규칙이다.
 *
 * ── 셈은 여기서만 ──────────────────────────────────────────────────────────
 *   카드는 그리기만 한다. 「수주로 보는 상태」는 `lib/quoteStatus.ts` 의
 *   `isOrdered`·`FAIL_STATUS` 한 곳에서 온다 — 홈이 제 손으로 상태 글자를 적으면
 *   실적 화면과 수가 어긋난다.
 *
 * ⚠ **실주 사유는 한동안 비어 있다.** 사유를 받기 시작한 날이
 *   `ANALYTICS_BASELINE`(2026-12-04)이라, 그 전 실주에는 사유가 없다. 「없음」이
 *   아니라 **「모으는 중」**이라고 말해야 한다 — 숫자가 0 인 것과 아직 안 적힌 것은
 *   전혀 다른 일이다(lib/salesAnalytics.ts 의 같은 판단과 한 벌이다).
 */

import { FAIL_STATUS, isOrdered } from './quoteStatus'

/** 수주율·평균 영업 기간이 보는 칸만. 홈이 이미 이 칸들을 싣는다. */
export type HomeAnalyticsQuote = {
  status?: string | null
  quote_date?: string | null
  purchase_order_at?: string | null
}

/** 진행 중 금액이 보는 칸만. */
export type HomeAnalyticsOpp = {
  stage?: string | null
  expected_amount?: number | null
  closed_at?: string | null
}

/** 실주 한 건 — 사유 번호만 본다(건수로 센다). */
export type HomeAnalyticsLost = {
  lost_reason_id?: number | null
}

// ── ① 수주율 ───────────────────────────────────────────────────────────────
/**
 * **수주 / (수주 + 미수주)** — 건수로 센다.
 *
 * ⚠ 금액으로 세지 않는다. 큰 건 하나가 수주율을 끌어올리면 「따는 편인가」라는
 *   물음에 답하지 못한다 — 그 물음은 **몇 번 중 몇 번**이다.
 * ⚠ 아직 결정이 없는 건(견적중 등)은 **분모에 넣지 않는다.** 넣으면 견적을 많이
 *   써 둔 사람의 수주율이 그 사실만으로 낮아진다.
 */
export function winRate(rows: readonly HomeAnalyticsQuote[]): {
  won: number; lost: number; decided: number; rate: number | null
} {
  const won = rows.filter(q => isOrdered(q.status)).length
  const lost = rows.filter(q => q.status === FAIL_STATUS).length
  const decided = won + lost
  // 결정된 건이 없으면 **비율이 없다** — 0% 로 적으면 「다 졌다」로 읽힌다.
  return { won, lost, decided, rate: decided === 0 ? null : (won / decided) * 100 }
}

// ── ② 실주 사유 1위 ────────────────────────────────────────────────────────
/**
 * 가장 자주 적힌 실주 사유 — **건수**로 센다.
 *
 * 사유가 적힌 건만 센다. `filled` 가 0 이면 1위가 없다 —
 * 카드는 그때 **「모으는 중」**이라고 적어야 한다(머리글의 ⚠).
 * 같은 건수면 **사유 번호 차례**로 — 새로고침마다 1위가 바뀌면 읽는 사람이 헷갈린다.
 */
export function topLostReason(rows: readonly HomeAnalyticsLost[]): {
  reasonId: number | null; count: number; filled: number; total: number
} {
  const filledRows = rows.filter(r => r.lost_reason_id != null)
  const tally = new Map<number, number>()
  for (const r of filledRows) {
    const id = Number(r.lost_reason_id)
    tally.set(id, (tally.get(id) ?? 0) + 1)
  }
  let top: { id: number; n: number } | null = null
  for (const [id, n] of [...tally].sort((a, b) => a[0] - b[0])) {
    if (!top || n > top.n) top = { id, n }
  }
  return {
    reasonId: top?.id ?? null,
    count: top?.n ?? 0,
    filled: filledRows.length,
    total: rows.length,
  }
}

// ── ③ 평균 영업 기간 ───────────────────────────────────────────────────────
/**
 * **견적을 낸 날 → 발주서가 들어온 날**, 그 사이 날수의 평균.
 *
 * ⚠ 수주한 건만 센다. 아직 결정이 없는 건을 넣으면 「오래 걸린다」가 아니라
 *   「아직 안 끝났다」를 재게 된다.
 * ⚠ 두 날짜가 **둘 다 있는** 건만 센다. 과거 자료에는 `purchase_order_at` 이
 *   비어 있는 수주 건이 있다(발주서 등록 전에 상태만 옮긴 건).
 * ⚠ 날수가 음수인 건은 **버린다** — 발주일이 견적일보다 앞인 자료는 손으로 고친
 *   자리이고, 평균을 끌어내린다.
 */
export function avgSalesDays(rows: readonly HomeAnalyticsQuote[]): {
  days: number | null; counted: number; wonTotal: number
} {
  const wonRows = rows.filter(q => isOrdered(q.status))
  const spans: number[] = []
  for (const q of wonRows) {
    const from = q.quote_date
    const to = q.purchase_order_at
    if (!from || !to) continue
    const a = Date.parse(`${String(from).slice(0, 10)}T00:00:00Z`)
    const b = Date.parse(`${String(to).slice(0, 10)}T00:00:00Z`)
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue
    const d = Math.round((b - a) / 86400000)
    if (d < 0) continue
    spans.push(d)
  }
  return {
    days: spans.length === 0 ? null : Math.round(spans.reduce((s, d) => s + d, 0) / spans.length),
    counted: spans.length,
    wonTotal: wonRows.length,
  }
}

// ── ④ 진행 중 금액 ─────────────────────────────────────────────────────────
/**
 * 아직 **닫히지 않은** 영업기회의 예상 금액 합.
 *
 * ⚠ `closed_at` 이 있으면 끝난 건이다 — 이겼든 졌든 「진행 중」이 아니다.
 * ⚠ 기간을 걸지 않는다. 「지금 얼마가 서 있나」를 묻는 숫자라, 기간을 걸면
 *   이번 달에 만든 건만 세어 텅 빈 것처럼 보인다
 *   (분석 탭의 깔때기와 **같은 판단**이다 — lib/salesAnalytics.ts 의 openOpps).
 */
export function openAmount(rows: readonly HomeAnalyticsOpp[]): { amount: number; count: number } {
  const open = rows.filter(o => !o.closed_at)
  return {
    amount: open.reduce((s, o) => s + (o.expected_amount ?? 0), 0),
    count: open.length,
  }
}
