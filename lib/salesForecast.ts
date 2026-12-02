/**
 * 실적 그래프의 **미래 칸** — 아직 실적이 없는 달에 포캐스트를 쌓는다 (2026-12-02 v2).
 *
 * ── 왜 이 파일이 있나 ─────────────────────────────────────────────────────
 *   창이 고른 칸을 가운데 두고 좌우로 펼쳐지면서(lib/salesWindow.ts) 오른쪽 절반이
 *   **아직 오지 않은 달**이 됐다. 그 자리에 실적은 없다 — 0이 아니라 **없다**. 비워 두면
 *   그래프가 반쪽만 쓰는 그림이 되고, 0으로 그리면 「실적이 없다」는 거짓말이 된다.
 *   그래서 그 자리는 **앞으로 들어올 것**으로 채운다.
 *
 * ── 두 층 ─────────────────────────────────────────────────────────────────
 *   아래 **수주 층**(진한) — 거의 확정된 것. 위 **진행 층**(연한) — 아직 겨루는 것.
 *   층을 둘로 가르는 까닭은, 둘을 한 덩이로 그리면 「3억이 들어온다」가 사실은
 *   「확정 2천만 + 희망 2억 8천」일 수 있어서다.
 *
 *   ┌────────┬──────────────────────────────┬──────────────────────────────┐
 *   │        │ 수주 그래프                  │ 매출 그래프                  │
 *   ├────────┼──────────────────────────────┼──────────────────────────────┤
 *   │ 실적   │ 발주 등록된 건(견적)         │ 세금계산서 완료된 건         │
 *   │ 수주층 │ **영업기회 「수주」 단계**    │ 수주확정인데 **매출 미완료** │
 *   │ 진행층 │ 포캐스트 · 지연              │ 포캐스트 · 지연              │
 *   └────────┴──────────────────────────────┴──────────────────────────────┘
 *
 *   ⚠ **같은 건을 두 번 세지 않는다.** 수주 그래프의 실적은 이미 「발주 등록된 견적」이라,
 *     거기에 견적 쪽 수주확정을 또 얹으면 그 건이 두 번 선다. 그래서 수주 그래프의
 *     수주 층은 **영업기회만** 본다(그 표의 「수주」 단계는 견적이 아직 없는 건이다).
 *     매출 그래프는 반대다 — 실적이 「매출완료」뿐이라, 수주했지만 매출이 아직인 건은
 *     어디에도 없다. 그 건들이 매출 그래프의 수주 층이다(서로소다).
 *
 * ── 달을 무엇으로 잡나 ───────────────────────────────────────────────────
 *   lib/forecast.ts 가 정한 **예상월**을 그대로 쓴다(영업기회는 expected_close 의 달,
 *   견적은 유효기간이 끝나는 달, 수주확정은 발주월). 이 파일은 달을 새로 정하지 않는다.
 *
 *   한 자리만 손댄다 — **매출 그래프의 수주 층**은 달을 `max(그 달, 이번 달)` 로 민다.
 *   발주는 지난달에 났어도 매출은 아직 나지 않았으니, 그 금액을 지난 칸에 놓으면
 *   「지난 칸은 실적만」 규칙에 걸려 **아무 데도 서지 않는다**(돈이 사라진다).
 *   가장 이른 가능한 달, 곧 이번 달에 놓는다 — 그래서 현재 칸의 수주 층은 「수주 잔량」이다.
 *
 * 순수 모듈이다 — 조회도 화면도 모른다(하네스가 그대로 돌린다).
 */

import type { ForecastRow } from './forecast'

/** 한 달(또는 한 칸)의 포캐스트 두 층. */
export type ForecastLayer = {
  /** 아래 층 — 수주 단계(진한 색). */
  order: number
  /** 위 층 — 그 외 진행 단계(연한 색). */
  open: number
}

/** 막대 하나가 들고 가는 두 패널의 층. 패널마다 세는 규칙이 다르다(위 표). */
export type BarForecast = {
  order: ForecastLayer
  sales: ForecastLayer
}

/** 어느 그래프의 층인가. */
export type ForecastKind = 'order' | 'sales'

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
 * @param rows   lib/forecast.ts 의 buildForecast 가 만든 줄들
 * @param kind   'order' 는 수주 그래프, 'sales' 는 매출 그래프(위 표의 두 열)
 * @param today  'YYYY-MM-DD'(한국) — 매출 수주층의 달을 미는 기준이다
 */
export function forecastByMonth(
  rows: readonly ForecastRow[],
  opts: { kind: ForecastKind; engineerIds: readonly number[]; today: string },
): Map<string, ForecastLayer> {
  const { kind, today } = opts
  const ids = new Set(opts.engineerIds)
  const thisMonth = String(today).slice(0, 7)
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

    if (r.status === '수주확정') {
      if (kind === 'order') {
        // 견적 쪽 수주확정은 **실적**이다(발주월 막대) — 두 번 세지 않는다.
        if (r.source !== 'opportunity') continue
        add(r.month, 'order', r.amount)
      } else {
        // 매출 그래프 — 이미 매출이 난 건은 실적이다.
        if (r.rawStatus === '매출완료') continue
        add(r.month > thisMonth ? r.month : thisMonth, 'order', r.amount)
      }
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

/** 두 패널의 층을 한 번에 — 막대가 그대로 들고 간다. */
export function spanForecast(
  maps: { order: Map<string, ForecastLayer>; sales: Map<string, ForecastLayer> },
  monthKeys: readonly string[],
): BarForecast {
  return {
    order: spanLayer(maps.order, monthKeys),
    sales: spanLayer(maps.sales, monthKeys),
  }
}
