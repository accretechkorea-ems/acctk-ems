/**
 * 활동 이력의 **사업(20 · 80) 판정 한 곳** (2026-12-02).
 *
 * ── 왜 필요한가 ──────────────────────────────────────────────────────────
 *   한 사업장에 20(계측)과 80(반도체) 일이 함께 쌓인다. 둘을 가려 볼 수 없으면
 *   「이 공장에 80 쪽으로 무슨 일이 있었나」를 눈으로 훑어야 한다.
 *
 * ── 어떻게 가리나 ────────────────────────────────────────────────────────
 *   ① **견적** — 견적의 종류가 말해 준다(`quotes.form_kind`).
 *        general20 → 20 · equip80 · parts80 → 80
 *      2026-12-02 읽기 확인: 그 칸의 값은 general20·equip80·parts80·null 넷이다.
 *   ② **서비스·수리·의뢰·포캐스트·리드** — **연결 장비의 계열**이다.
 *      장비 이름을 80 마스터(equipment_lineups·equipment_models)에 맞춰 본다 —
 *      걸리면 그 계열의 line(지금은 전부 '80'), 걸리지 않으면 20 이다.
 *      ⚠ 마스터에는 **80 장비만** 있다(2026-12-02 읽기 확인: 계열 18개가 모두 line='80').
 *        그래서 「마스터에 없으면 20」이 지금의 사실이다. 20 계열이 마스터에 들어오면
 *        그 계열의 line 이 '20' 으로 와서 이 함수는 그대로 맞는다.
 *   ③ **어느 쪽도 아닌 줄**(사건·변경·메모) — **둘 다**에 보인다. 사업을 모르는 줄을
 *      한쪽으로 접으면 다른 쪽을 보는 사람에게서 사라진다.
 *
 * 순수 모듈이다 — 조회도 화면도 모른다(하네스가 그대로 돌린다).
 */

import type { EquipmentMaster } from './equipmentMaster'

/** 사업 둘. 화면·필터·판정이 같은 값을 쓴다. */
export const BUSINESSES = ['20', '80'] as const
export type Business = (typeof BUSINESSES)[number]

/** 필터 칩·드롭다운에 적는 글자. */
export const BUSINESS_LABEL: Readonly<Record<Business, string>> = {
  '20': '20',
  '80': '80',
}

/** 견적 종류(quotes.form_kind) → 사업. 모르는 값·빈 값은 null(둘 다에 보인다). */
export function businessOfFormKind(formKind: unknown): Business | null {
  const v = String(formKind ?? '').trim()
  if (v === 'general20') return '20'
  if (v === 'equip80' || v === 'parts80') return '80'
  return null
}

/** 글자를 견주기 좋게 — 공백·하이픈·대소문자를 턴다. 「SURFCOM NEX-030」 = 「surfcomnex030」. */
const key = (v: unknown): string => String(v ?? '').toLowerCase().replace(/[\s\-_+]/g, '')

/**
 * 장비 이름 → 사업.
 *
 * 마스터의 **계열 이름**이나 **모델 이름**으로 시작하면 그 계열의 line 이다.
 * 가장 긴 이름부터 본다 — 「SURFCOM」과 「SURFCOM NEX」가 둘 다 걸리면 긴 쪽이 맞다.
 * 아무 계열에도 걸리지 않으면 **20** 이다(마스터는 80 장비만 담는다).
 * 이름이 비었으면 null — 장비를 모르는 줄은 둘 다에 보인다.
 */
export function businessOfDeviceName(name: unknown, master: EquipmentMaster): Business | null {
  const k = key(name)
  if (!k) return null
  let best: { len: number; line: string } | null = null
  for (const lu of master.lineups) {
    for (const cand of [lu.name, ...lu.models.map(m => m.name)]) {
      const ck = key(cand)
      if (!ck || !k.includes(ck)) continue
      if (!best || ck.length > best.len) best = { len: ck.length, line: lu.line }
    }
  }
  if (!best) return master.empty ? null : '20'
  return best.line === '20' ? '20' : '80'
}

/** 거르는 데 쓰는 한 줄 — 화면의 Item 이 이 꼴을 만족한다. */
export type BusinessRow = {
  /** 그 줄의 사업. null 이면 **둘 다**에 보인다. */
  business?: Business | null
}

/**
 * 그 줄이 고른 사업에 드는가.
 *
 * 사업을 모르는 줄(null)은 **늘 든다** — 사건·변경·메모처럼 한쪽 일이 아닌 줄이다.
 * 고른 것이 둘 다면 아무것도 걸리지 않는다.
 */
export function inBusiness(row: BusinessRow, picked: readonly string[]): boolean {
  if (picked.length >= BUSINESSES.length) return true
  if (row.business == null) return true
  return picked.includes(row.business)
}

/**
 * 사업별 건수 — 모달의 체크 옆에 붙는다.
 * 사업을 모르는 줄은 **둘 다에 센다** — 그 줄은 어느 쪽을 골라도 보이기 때문이다.
 */
export function countByBusiness(rows: readonly BusinessRow[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const b of BUSINESSES) out[b] = 0
  for (const r of rows) {
    if (r.business == null) { for (const b of BUSINESSES) out[b] += 1; continue }
    out[r.business] = (out[r.business] ?? 0) + 1
  }
  return out
}

/** 사업으로 좁혔는가 — 둘 다 고른 상태는 좁힌 것이 아니다. */
export function narrowsBusiness(picked: readonly string[]): boolean {
  return picked.length < BUSINESSES.length
}
