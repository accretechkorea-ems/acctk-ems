/**
 * 명함 **중복 판정의 범위** — 같은 주인 안에서만 (2026-12-03).
 *
 * ── 왜 ───────────────────────────────────────────────────────────────────
 *   전에는 중복을 보려고 `business_cards` 를 **범위 없이** 읽었다 —
 *
 *     .from('business_cards').select('card_id, name, mobile, email')
 *     .is('deleted_at', null)            ← 조건이 이것뿐
 *     .eq('status', 'active')
 *
 *   그래서 **누가 올렸든** 같은 사람이면 「중복」이 되어 등록에서 빠졌다. 그런데
 *   명함첩은 **사람별 인맥 기록**이고(lib/businessCardBulk.ts 의 canSeeCard —
 *   「명함은 주인의 것이다」), 같은 전시회에서 둘이 같은 사람의 명함을 받는 일은
 *   흔하다. 남이 가졌다는 까닭으로 내 인맥에서 빠지면 그 기록은 틀린 것이다.
 *
 * ── 그래서 ───────────────────────────────────────────────────────────────
 *   비교 범위는 **그 묶음의 명함 주인**이다. 주인은 `owner_engineer_id` 이고,
 *   비어 있으면 담은 사람(`engineer_id`)이다 — `ownerIdOf` 와 같은 규칙이다.
 *
 *   ⚠ **같은 묶음 안의 같은 명함**은 여기서 보지 않는다. 그쪽은 ocr-bulk 의
 *     `batchDrafts`(status=draft + 그 묶음 + 담은 사람)가 보고, 결과는 중복이
 *     아니라 **합침**이다 — 한 사람이 한 줄로 선다. 그 범위는 전부터 좁았다.
 *
 * ── 칸이 아직 없는 DB ────────────────────────────────────────────────────
 *   `owner_engineer_id` 는 db/cards_owner_20261201.sql 이 만든다. 그 전에는
 *   주인 칸이 없으므로 **담은 사람**으로만 좁힌다(42703 폴백). 적용 전에도 돈다.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { samePerson } from '@/lib/businessCardBulk'
import { ownerColumnMissing } from '@/lib/businessCard'

/** 중복을 보는 데 필요한 칸만 — 「언제 등록됐나」까지 읽는다(화면이 날짜를 적는다). */
export const DUP_COLUMNS = 'card_id, name, mobile, email, registered_at, engineer_id, owner_engineer_id'
/** 주인 칸이 없는 DB 에서 읽는 칸. */
export const DUP_COLUMNS_BASE = 'card_id, name, mobile, email, registered_at, engineer_id'

/** 중복 판정이 보는 한 줄. */
export type DupCard = {
  card_id: number
  name: string | null
  mobile: string | null
  email: string | null
  registered_at: string | null
}

/** 같은 사람을 찾았으면 그 줄 — 열쇠는 samePerson(휴대폰 → 이메일)이다. */
export function findDup(
  list: readonly DupCard[],
  row: { mobile?: string | null; email?: string | null },
): DupCard | null {
  return list.find(c => samePerson(c, row)) ?? null
}

/**
 * **그 주인의 명함첩**(등록된 줄)을 읽는다.
 *
 * `owner_engineer_id = 주인` 또는 (주인 칸이 비어 있고 `engineer_id = 주인`) —
 * `ownerIdOf` 와 같은 규칙을 SQL 로 적은 것이다. 주인 번호가 없으면 **빈 목록**을
 * 돌려준다(아무것도 중복이 아니다 — 모르는 범위를 전체로 넓히지 않는다).
 */
export async function ownerCards(
  sb: SupabaseClient,
  ownerId: number | null | undefined,
  opts: { activeOnly?: boolean } = {},
): Promise<DupCard[]> {
  const owner = Number(ownerId ?? 0)
  if (!Number.isInteger(owner) || owner <= 0) return []

  const pick = (cols: string, withOwner: boolean) => {
    let q = sb.from('business_cards').select(cols).is('deleted_at', null)
    if (opts.activeOnly) q = q.eq('status', 'active')
    return withOwner
      ? q.or(`owner_engineer_id.eq.${owner},and(owner_engineer_id.is.null,engineer_id.eq.${owner})`)
      : q.eq('engineer_id', owner)
  }

  let { data, error } = await pick(DUP_COLUMNS, true)
  // 주인 칸이 아직 없는 DB — 담은 사람으로만 좁힌다(적용 전에도 돈다).
  if (error && ownerColumnMissing(error)) {
    ;({ data, error } = await pick(DUP_COLUMNS_BASE, false))
  }
  if (error) {
    // 「status 칸이 없다」면 부르는 쪽이 따로 다룬다 — 여기서는 빈 목록이 아니라 던진다.
    throw error
  }
  return (data ?? []).map(r => {
    const row = r as unknown as Partial<DupCard>
    return {
      card_id: Number(row.card_id ?? 0),
      name: row.name ?? null,
      mobile: row.mobile ?? null,
      email: row.email ?? null,
      registered_at: row.registered_at ?? null,
    }
  })
}
