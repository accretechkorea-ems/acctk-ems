/**
 * 명함 한 줄의 **등록자와 사업부** — 서버가 정한다 (2026-12-03).
 *
 * ── 왜 이 파일이 생겼나 ──────────────────────────────────────────────────
 *   400쪽 묶음에서 **4건만** 등록자가 비고 사업부가 계측으로 들어갔다. 주인은
 *   PSG(반도체)였다. 까닭은 담는 길이 **둘**이었다는 것이다 —
 *
 *     · `/api/cards/ocr-bulk` — `snapshotOf(caller, division)` 로 네 칸을 다 적었다.
 *     · `/api/cards/import` 의 `create_draft` — 「사람 있음으로 바꾸기」·「합침 풀기」로
 *       올라온 면을 세우는 길이다. 여기는 `engineer_id` **하나만** 적었다.
 *       나머지는 DB 기본값이 됐다 — `division` 은 `'계측'`, `input_method` 는
 *       `'manual'`, `registered_name`·`registered_team`·`registered_div` 는 null.
 *       `registrarLabel` 은 이름이 비면 `'-'` 를 돌려준다. 그래서 「등록자가 비었다」.
 *
 *   한 칸을 두 곳에서 적으면 **반드시 어긋난다.** 이제 담는 길도 승인하는 길도
 *   이 파일 하나를 지나간다.
 *
 * ── 사업부를 정하는 순서 ─────────────────────────────────────────────────
 *   ① **주인의 팀 사업부** (owner_engineer_id → engineers.teams → teams.division)
 *   ② 주인을 모르면 **담은 사람의 팀 사업부**
 *   ③ 그 팀이 **전사(ALL)** 이거나 팀이 없으면 — 화면이 고른 사업부를 받는다
 *   ④ 셋 다 없으면 **400**. 조용히 `'계측'` 으로 떨어지지 않는다.
 *
 *   ③ 이 있는 까닭: 전사 팀(임원·경영지원)과 슈퍼관리자는 두 사업부를 **오간다.**
 *   그 사람의 「팀 사업부」는 한쪽이 아니므로(toDivision 이 ALL 을 계측으로 접는다)
 *   그때는 화면에서 고른 값만이 뜻을 갖는다. 한쪽 사업부 사람은 애초에 제 사업부밖에
 *   고를 수 없으므로(/cards 의 사업부 필터가 그렇다) ① 과 ③ 이 어긋나지 않는다.
 *
 * ── 등록자 ───────────────────────────────────────────────────────────────
 *   늘 **부른 사람**이다. 화면이 보낸 값은 보지 않는다. `engineer_id` 가 없는 호출자는
 *   명함을 담을 수 없다(400) — 등록자가 빈 줄을 만드는 길을 없앤다.
 *
 * ※ 열쇠 없이 돈다 — 팀을 읽는 일은 `TeamDivisionReader` 로 **받는다**(순수 함수로
 *   시험할 수 있다. scripts/card-registrar-check.js).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { isDivision, toDivision, isAllDivision, type Division } from '@/lib/division'
import { snapshotOf, type RegistrarSnapshot } from '@/lib/businessCard'

/** 400 으로 돌려주는 말 둘. 화면이 그대로 띄운다. */
export const NO_REGISTRAR = '등록자를 알 수 없습니다 — 다시 로그인해 주세요'
export const NO_DIVISION = '사업부를 알 수 없습니다 — 팀을 먼저 지정해 주세요'

/**
 * 그 사람 팀의 사업부 **원본 글자**를 읽어 온다(없으면 null).
 * 'MEA'·'SEM'·'계측'·'반도체'·'ALL' 중 하나가 온다 — 접는 일은 아래가 한다.
 */
export type TeamDivisionReader = (engineerId: number) => Promise<string | null>

/**
 * 한 사람의 **사업부 하나**. 전사(ALL)·팀 없음·못 읽음은 **null** 이다.
 *
 * ⚠ `toDivision` 을 그냥 쓰면 안 된다 — 그 함수는 모르는 값을 **계측으로 접는다**.
 *   여기서 접으면 전사 팀 사람이 담는 모든 명함이 계측이 된다(그게 이번 버그다).
 */
export async function teamDivisionFor(
  read: TeamDivisionReader,
  engineerId: number | null | undefined,
): Promise<Division | null> {
  const id = Number(engineerId ?? 0)
  if (!Number.isInteger(id) || id <= 0) return null
  const raw = await read(id)
  if (raw == null || String(raw).trim() === '') return null
  // 전사는 **한쪽이 아니다** — 고른 값으로 정하게 null 을 돌려준다.
  if (isAllDivision(raw)) return null
  const folded = toDivision(raw)
  // 모르는 글자가 계측으로 접힌 것인지 가린다 — 접기 전 값이 사업부여야 한다.
  const s = String(raw).trim().toUpperCase()
  if (isDivision(String(raw).trim()) || s === 'MEA' || s === 'SEM') return folded
  return null
}

/** 담거나 승인할 때 적는 칸들. */
export type RegistrarFill = RegistrarSnapshot & {
  division: Division
  input_method?: string
}

export type FillResult = { error: string } | { fill: RegistrarFill }

/** 등록자·사업부를 정하는 한 자리. 담는 길과 승인하는 길이 **이것만** 쓴다. */
export async function registrarFill(
  read: TeamDivisionReader,
  caller: { engineer_id?: number | null; name?: string | null; teams?: string | null } | null | undefined,
  opts: {
    /** 명함 주인(있으면 사업부는 이 사람의 팀을 따른다). */
    ownerEngineerId?: number | null
    /** 화면이 고른 사업부 — **전사 팀일 때만** 쓰인다(위 ③). */
    clientDivision?: unknown
    /**
     * 이미 그 줄에 적혀 있는 사업부(승인할 때). 있으면 **그것을 따른다** —
     * 담을 때 정한 값을 승인이 덮어쓰면 사람이 고른 사업부가 사라진다.
     */
    rowDivision?: unknown
    /** 담은 방식. 승인할 때는 주지 않는다(그 줄의 값을 그대로 둔다). */
    inputMethod?: string
  } = {},
): Promise<FillResult> {
  const me = Number(caller?.engineer_id ?? 0)
  if (!Number.isInteger(me) || me <= 0) return { error: NO_REGISTRAR }

  const division = await pickDivision(read, me, opts)
  if (!division) return { error: NO_DIVISION }

  const fill: RegistrarFill = { ...snapshotOf(caller, division), division }
  if (opts.inputMethod) fill.input_method = opts.inputMethod
  return { fill }
}

/** 위 설명의 ①②③④ 를 그대로 적은 것. */
async function pickDivision(
  read: TeamDivisionReader,
  me: number,
  opts: { ownerEngineerId?: number | null; clientDivision?: unknown; rowDivision?: unknown },
): Promise<Division | null> {
  // 그 줄에 이미 적혀 있으면 그것이 먼저다(승인하는 길).
  if (isDivision(opts.rowDivision)) return opts.rowDivision
  const owner = Number(opts.ownerEngineerId ?? 0)
  const byOwner = owner > 0 && owner !== me ? await teamDivisionFor(read, owner) : null
  if (byOwner) return byOwner
  const byMe = await teamDivisionFor(read, me)
  if (byMe) return byMe
  // 전사 팀·팀 없음 — 화면이 고른 값만이 뜻을 갖는다.
  return isDivision(opts.clientDivision) ? opts.clientDivision : null
}

// ── DB 에서 읽는 쪽 ─────────────────────────────────────────────────────────

/**
 * 팀 사업부를 **두 번 물어** 읽는다 — engineers.teams(이름) → teams.division.
 * engineers 에 사업부 칸이 없기 때문이다(팀이 사업부를 들고 있다).
 *
 * 한 요청 안에서 **같은 사람은 한 번만** 묻는다(400건 승인에서 400번 묻지 않게).
 * 칸이 없거나 못 읽으면 null — 부르는 쪽이 400 으로 돌린다(조용히 계측이 되지 않는다).
 */
export function teamDivisionReader(sb: SupabaseClient): TeamDivisionReader {
  const seen = new Map<number, string | null>()
  return async (engineerId: number) => {
    if (seen.has(engineerId)) return seen.get(engineerId) ?? null
    const { data: who } = await sb.from('engineers').select('teams').eq('engineer_id', engineerId).maybeSingle()
    const team = String((who as { teams?: string | null } | null)?.teams ?? '').trim()
    if (!team) { seen.set(engineerId, null); return null }
    const { data: row } = await sb.from('teams').select('division').eq('name', team).maybeSingle()
    const raw = (row as { division?: string | null } | null)?.division ?? null
    seen.set(engineerId, raw)
    return raw
  }
}
