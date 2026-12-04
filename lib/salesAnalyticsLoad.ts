/**
 * **분석 탭이 읽는 두 표** — 수리·장비 (2026-12-04, 야간 7부-2 [5]-3).
 *
 * ── 왜 화면이 아니라 여기인가 ───────────────────────────────────────────────
 *   불변 규칙 1(docs/ARCHITECTURE.md)은 「화면·컴포넌트·훅이 DB 를 직접 만지지
 *   않는다」다. 조회를 app/sales/page.tsx 안에 적으면 그 수가 둘 늘고,
 *   scripts/arch-check.js 가 막는다 — 막히는 쪽이 맞다. 자료를 읽는 자리는
 *   lib 이고, 클라이언트는 **받아서** 쓴다(lib/customerLastTouch.ts 와 같은 꼴).
 *
 * ── 언제 부르나 ─────────────────────────────────────────────────────────────
 *   「분석」 탭을 **처음 누를 때** 한 번이다. 실적 화면의 첫 조회에 끼워 넣으면
 *   실적만 보는 사람에게까지 두 벌의 조회를 물린다.
 *
 * ⚠ `range(0, …)` — PostgREST 의 기본 상한은 1,000줄이다. 범위를 적지 않으면
 *   표가 그보다 크면 **조용히 덜 센다**(lib/customerLastTouch.ts 가 같은 표를
 *   같은 방식으로 읽는다). 줄어드는 쪽으로 틀리므로 상한을 넉넉히 둔다.
 * ⚠ 읽는 칸은 **세는 데 필요한 것만**이다(select '*' 가 아니다).
 */
import type { SupabaseClient } from '@supabase/supabase-js'

import type { AnalyticsDevice, AnalyticsRepair } from '@/lib/salesAnalytics'

export type AnalyticsService = {
  repairs: AnalyticsRepair[]
  devices: AnalyticsDevice[]
}

export async function loadAnalyticsService(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: SupabaseClient<any, any, any>,
): Promise<AnalyticsService> {
  const [rRes, dRes] = await Promise.all([
    sb.from('repairs')
      .select('repair_id, item_type, received_date, repair_done_at, quote_id').range(0, 5000),
    sb.from('devices')
      // 2026-12-04 — 납입 시점은 **install_at** 으로 묻는다. 옛 install_date 는 text 이고
      // 꼴이 셋 섞여 있어(달만 1,101줄) 기간과 견줄 수가 없었다 — db/devices_install_at_20261204.sql
      // 이관이 끝났으므로 **폴백을 두지 않는다**(폴백을 두면 두 기준이 섞인다).
      .select('device_id, install_at, category, deleted_at, disposed_at').range(0, 9999),
  ])
  if (rRes.error) console.error('[분석] 수리 조회 실패', rRes.error)
  if (dRes.error) console.error('[분석] 장비 조회 실패', dRes.error)
  // 한쪽이 실패해도 다른 쪽은 그린다 — 둘 다 빈 묶음이면 카드가 「0 건」을 적는다.
  return {
    repairs: (rRes.data ?? []) as unknown as AnalyticsRepair[],
    devices: (dRes.data ?? []) as unknown as AnalyticsDevice[],
  }
}
