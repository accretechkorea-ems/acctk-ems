/**
 * 포캐스트의 **사업(20 · 80) 짐작** (2026-12-02, db/opportunity_business_20261202.sql).
 *
 * ── 왜 짐작인가 ──────────────────────────────────────────────────────────
 *   포캐스트 줄에는 장비도 견적 종류도 없다 — 그래서 사업을 **칸으로** 들고 있어야 한다
 *   (sales_opportunities.business). 그 칸을 사람이 매번 고르게 하면 대부분 비어 있을
 *   것이므로, 걸려 있는 것에서 짐작해 **미리 채워** 둔다. 사람이 고치면 그 값이 남는다.
 *
 * ── 무엇을 보고 짐작하나 — 센 것부터 ────────────────────────────────────
 *   ① **연결 견적의 종류**(quotes.form_kind) — 가장 세다. 그 건으로 실제로 나간 서류다.
 *      둘이 섞여 있으면(20 견적과 80 견적이 한 건에) **짐작하지 않는다** — 반을 맞히는
 *      것보다 비워 두는 쪽이 낫다(비면 필터에서 둘 다에 보인다).
 *   ② **이름**(관심 라인업 · 리드 장비 · 품목) — 80 마스터에 걸리면 그 계열이다
 *      (lib/timelineBusiness.ts 의 businessOfDeviceName).
 *   짐작할 거리가 없으면 null — **비운다.**
 *
 * 순수 모듈이다 — 조회도 화면도 모른다(하네스가 그대로 돌린다).
 */

import type { EquipmentMaster } from './equipmentMaster'
import { businessOfDeviceName, businessOfFormKind, type Business } from './timelineBusiness'

export type GuessInput = {
  /** 그 건에 걸린 견적들의 종류(quotes.form_kind). */
  formKinds?: readonly (string | null | undefined)[]
  /** 관심 라인업·리드 장비·품목 이름 — 센 것부터 적는다. */
  names?: readonly (string | null | undefined)[]
}

/**
 * 짐작한 사업. 짐작할 거리가 없으면 null(비운다).
 *
 * 견적이 둘로 섞여 있으면 null 이다 — 「80 장비를 팔면서 20 교정을 함께 넣은」 건이
 * 실제로 있고, 그 건을 한쪽으로 접으면 다른 쪽에서 사라진다.
 */
export function guessBusiness(input: GuessInput, master: EquipmentMaster): Business | null {
  const fromQuotes = new Set<Business>()
  for (const k of input.formKinds ?? []) {
    const b = businessOfFormKind(k)
    if (b) fromQuotes.add(b)
  }
  if (fromQuotes.size === 1) return [...fromQuotes][0]
  if (fromQuotes.size > 1) return null

  for (const n of input.names ?? []) {
    const b = businessOfDeviceName(n, master)
    if (b) return b
  }
  return null
}

/** 그 칸이 아직 없다(db/opportunity_business_20261202.sql 적용 전). */
export const businessColumnMissing = (e: { code?: string | null } | null | undefined): boolean =>
  e?.code === '42703' || e?.code === 'PGRST204'

/** 화면이 받은 값을 사업으로 읽는다 — 둘 중 하나가 아니면 null. */
export function toBusiness(v: unknown): Business | null {
  const s = String(v ?? '').trim()
  return s === '20' || s === '80' ? s : null
}
