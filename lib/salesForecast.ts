/**
 * 실적 그래프의 **포캐스트 막대** — 아직 나지 않은 수주를 따로 세운다 (2026-12-02 v3).
 *
 * ── 왜 이 파일이 있나 ─────────────────────────────────────────────────────
 *   창이 고른 칸을 가운데 두고 좌우로 펼쳐지면서(lib/salesWindow.ts) 오른쪽 절반이
 *   **아직 오지 않은 달**이 됐다. 그 자리에 실적은 없다 — 0이 아니라 **없다**. 비워 두면
 *   그래프가 반쪽만 쓰는 그림이 되고, 0으로 그리면 「실적이 없다」는 거짓말이 된다.
 *   그래서 그 자리는 **앞으로 들어올 것**으로 채운다.
 *
 * ── 수주 그래프만이다 (v3) ────────────────────────────────────────────────
 *   v2 에서는 매출 그래프에도 층을 얹었다. 걷었다 — 매출의 예상 시점을 적는 칸이
 *   **어디에도 없어서** 수주 예상월을 빌려 쓰고 있었고(발주는 났는데 매출이 아직인 건은
 *   달을 이번 달로 밀기까지 했다), 그렇게 만든 수는 「언제 매출이 날 것인가」를 묻는
 *   사람에게 **근거 없는 답**이었다. 매출 그래프는 실적만 그린다.
 *
 * ── 두 층 ─────────────────────────────────────────────────────────────────
 *   아래 **수주 층**(진한 보라) — 거의 확정된 것. 위 **진행 층**(연한 빗금) — 아직 겨루는 것.
 *   층을 둘로 가르는 까닭은, 둘을 한 덩이로 그리면 「3억이 들어온다」가 사실은
 *   「확정 2천만 + 희망 2억 8천」일 수 있어서다.
 *
 *     수주 층   수주 단계인데 **아직 발주서가 없는** 건(= 아직 실적 막대에 서지 않았다)
 *     진행 층   포캐스트 · 지연(견적중 견적 + 진행 단계 영업기회)
 *     안 든다   실주 · 구매취소 · **끝난 영업기회** · **발주서가 있는 견적**
 *
 *   ⚠ **같은 건을 두 번 세지 않는다**는 것이 이 함수의 전부다 (2026-12-02).
 *     포캐스트는 실적 **옆에** 선다(위에 쌓지 않는다) — 그래서 한 건이 양쪽에 서면
 *     그 달이 **두 번** 세어진 그림이 된다. 실적 막대에 서는 조건은 하나다:
 *     「수주류 상태 + purchase_order_at 있음」(lib/salesStats.ts 의 inOrderPeriod).
 *     그래서 **발주서가 있는 견적은 어느 층에도 들지 않는다** — 상태를 보지 않는다.
 *
 *     영업기회 쪽은 **끝난 것**을 뺀다(closed_at 이 있거나 수주·실주 단계). 수주로 끝난
 *     건의 돈은 견적으로 옮겨 가 실적이 되고, 실주로 끝난 돈은 오지 않는다. 둘 다
 *     포캐스트가 아니다. 견적이 가리키는 영업기회는 lib/forecast.ts 가 이미 뺀다
 *     (quotes.opportunity_id — 그 건은 견적이 대표한다).
 *
 * ── 달을 무엇으로 잡나 ───────────────────────────────────────────────────
 *   lib/forecast.ts 가 정한 **예상월**을 그대로 쓴다(영업기회는 expected_close 의 달,
 *   견적은 유효기간이 끝나는 달). 이 파일은 달을 새로 정하지 않는다 — v2 에 하나 있던
 *   「이번 달로 밀기」는 매출 층과 함께 걷었다.
 *
 * 순수 모듈이다 — 조회도 화면도 모른다(하네스가 그대로 돌린다).
 */

import type { ForecastRow } from './forecast'

/** 포캐스트 막대 하나의 두 층. */
export type ForecastLayer = {
  /** 아래 층 — 수주 단계(진한 보라). */
  order: number
  /** 위 층 — 그 외 진행 단계(연한 빗금). */
  open: number
}

export const emptyLayer = (): ForecastLayer => ({ order: 0, open: 0 })

/** 두 층을 더한 값 — 막대 한 칸의 총 높이이고, 요약 칸의 「예상」 금액이다. */
export const layerTotal = (l: ForecastLayer): number => l.order + l.open

/** 진행 중으로 보는 상태 — 아직 겨루는 건이다(실주·구매취소는 들지 않는다). */
const OPEN_STATUS = new Set(['포캐스트', '포캐스트(80)', '포캐스트(40)', '지연'])

/**
 * 월별 포캐스트 두 층 — **한 번 훑어 전부 만든다**.
 *
 * 창·고른 칸이 바뀌어도 이것을 다시 만들지 않는다(화면이 메모리에 쥐고 칸별로 꺼내 쓴다).
 * 담당자 범위(engineerIds)만 바뀔 때 다시 만든다 — 그것이 보는 사람이 바뀌는 일이다.
 *
 * @param rows lib/forecast.ts 의 buildForecast 가 만든 줄들
 */
export function forecastByMonth(
  rows: readonly ForecastRow[],
  opts: { engineerIds: readonly number[] },
): Map<string, ForecastLayer> {
  const ids = new Set(opts.engineerIds)
  const out = new Map<string, ForecastLayer>()
  const add = (month: string, key: keyof ForecastLayer, amount: number) => {
    if (!month || !(amount > 0)) return
    const cur = out.get(month) ?? emptyLayer()
    cur[key] += amount
    out.set(month, cur)
  }

  for (const r of rows) {
    // 화면이 보고 있는 사람들만. 담당자가 비어 있는 줄은 어느 사람의 것도 아니라 뺀다.
    if (r.engineerId == null || !ids.has(r.engineerId)) continue

    // ① **끝난 영업기회**는 포캐스트가 아니다 — 수주로 갔거나(실적) 사라졌다(실주).
    if (r.closedAt) continue
    if (r.source === 'opportunity' && r.status === '수주확정') continue

    // ② **발주서가 있는 견적**은 이미 실적 막대에 서 있다. 상태를 묻지 않는다 —
    //    그 칸 하나가 「이 돈은 저쪽에서 세어졌다」는 뜻이다.
    if (r.orderedAt) continue

    if (r.status === '수주확정') {
      // 수주 단계인데 아직 발주서가 없는 건 — 거의 확정이지만 아직 실적이 아니다.
      add(r.month, 'order', r.amount)
      continue
    }
    if (OPEN_STATUS.has(r.status)) add(r.month, 'open', r.amount)
    // 실주·구매취소는 어느 층에도 들지 않는다.
  }
  return out
}

/** 그 칸(여러 달)의 층 합 — 달별 합을 더하기만 한다. */
export function spanLayer(
  byMonth: Map<string, ForecastLayer>,
  monthKeys: readonly string[],
): ForecastLayer {
  const out = emptyLayer()
  for (const m of monthKeys) {
    const l = byMonth.get(m)
    if (!l) continue
    out.order += l.order
    out.open += l.open
  }
  return out
}

// ── 보는 범위 — 실적과 포캐스트가 **같은 함수**를 부른다 (2026-12-03) ────
/**
 * ⚠ **왜 이 함수가 생겼나** — 개인 실적 모달에 **사업부 전체 포캐스트**가 그려졌다.
 *
 *   조진행(영업기회 0건)의 모달에 12월 12.6억·2월 1.8억·3월 8천만이 섰다. 실적(수주·
 *   매출) 막대는 개인 값으로 맞게 나왔다 — 그 둘이 **다른 길로** 범위를 받았기 때문이다:
 *
 *     실적   SpanChart 의 `engineerIds` 로 걸러 센다 → 모달은 [본인] 하나를 넘겼다
 *     포캐스트 화면이 **미리 합쳐 둔 fcMap** 을 받는다 → 모달은 실적 현황이 만든
 *            **사업부 전체 지도**를 그대로 받았다(app/sales/page.tsx)
 *
 *   달별로 이미 합쳐 둔 지도에는 **담당자 차원이 없다.** 그래서 받는 쪽이 아무리
 *   한 사람을 보고 있어도 그 지도를 거를 길이 없었다.
 *
 * ── 그래서 고친 방향 ──────────────────────────────────────────────────────
 *   SpanChart 가 **합치기 전의 줄(ForecastRow)** 을 받아 **제 engineerIds 로** 직접
 *   합친다. 실적 막대와 포캐스트가 **한 값**을 보므로 어긋날 자리가 없다.
 *   범위를 글자로 적는 일(개인/팀/사업부)은 아래 한 함수가 한다.
 */
export type SalesScope =
  /** 한 사람 — 개인 실적 모달·홈 개인 그래프. */
  | { kind: 'engineer'; engineerId: number }
  /** 고른 팀 사람들 — 실적 현황의 팀 필터. */
  | { kind: 'team'; engineerIds: readonly number[] }
  /** 사업부 전체 — 실적 현황의 기본(집계 대상자 전원). */
  | { kind: 'division'; engineerIds: readonly number[] }

/**
 * 그 범위가 보는 **담당자 번호들** — 실적 막대와 포캐스트가 이것을 함께 쓴다.
 *
 * 개인은 **본인 하나뿐**이다. 팀·사업부는 화면이 이미 걸러 둔 목록을 그대로 쓴다
 * (누가 그 팀인지, 누가 집계 대상인지는 lib/salesScope.ts·화면이 정한다).
 */
export function scopeEngineerIds(scope: SalesScope): number[] {
  if (scope.kind === 'engineer') return [scope.engineerId]
  return [...scope.engineerIds]
}

/** 그 사람이 범위 안인가 — 담당자가 비어 있는 줄은 **어느 범위에도** 들지 않는다. */
export function inScope(scope: SalesScope, engineerId: number | null | undefined): boolean {
  if (engineerId == null) return false
  return scopeEngineerIds(scope).includes(engineerId)
}

/**
 * 그 범위의 **월별 포캐스트 두 층** — forecastByMonth 에 범위를 얹은 한 겹.
 * 부르는 자리가 범위를 글자로 적게 되어, 「미리 합친 지도를 받아 쓰는」 길이 사라진다.
 */
export function forecastForScope(
  rows: readonly ForecastRow[],
  scope: SalesScope,
): Map<string, ForecastLayer> {
  return forecastByMonth(rows, { engineerIds: scopeEngineerIds(scope) })
}

/** 범위를 메모 열쇠로 쓸 글자 — 배열의 정체가 바뀌어도 내용이 같으면 같은 글자다. */
export function scopeKey(scope: SalesScope): string {
  return `${scope.kind}:${scopeEngineerIds(scope).join(',')}`
}
