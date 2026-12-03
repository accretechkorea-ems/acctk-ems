/**
 * 명함 **여러 장 등록**의 규칙 한 곳 (2026-11-24).
 *
 * 라우트(app/api/cards/ocr-bulk)·화면(components/cards/BulkImportModal)·하네스가
 * 같은 값을 본다. 숫자와 문구가 세 군데로 갈리지 않게 한다.
 *
 * 화면도 함께 쓰므로 **서버 전용 코드를 넣지 않는다**(모델 호출은 lib/cardOcrServer.ts).
 */

import { ownerIdOf } from './businessCard'
import { isSuperRole } from './roles'

/**
 * 한 요청에 보내는 파일 수.
 *
 * Vercel 함수의 제한 시간 때문이다. 한 장에 3~6초가 걸리므로 셋을 동시에 읽어도 한
 * 요청이 그 안에서 끝난다. 더 묶으면 한 요청이 통째로 죽으면서 그 안의 성공분까지
 * 잃는다 — 나눠 보내면 앞의 묶음은 이미 담긴 뒤다.
 */
export const MAX_PER_REQUEST = 3

/** 일괄로 담은 줄의 방식. db/business_cards_bulk_20261124.sql 이 CHECK 에 넣어 준다. */
export const BULK_METHOD = 'bulk'

/** 담지 못한 까닭. */
export type BulkReason =
  /** 읽힌 번호·메일이 이미 있는 명함과 같다. */
  | 'dup'
  /** 이름도 회사도 못 읽었다 — 빈 줄을 쌓지 않는다. */
  | 'empty'
  /** 앞 명함의 **뒷면**이었다 — 그 명함의 빈 칸을 채우고 넘어갔다. */
  | 'merged'
  /** 사람 이름이 없는 면(회사명만·로고만). 담지 않고 목록에 남긴다. */
  | 'no_person'
  /**
   * 붙일 앞면이 **바로 앞 쪽이 아니다**. 돌려 읽느라 차례가 밀린 면이 엉뚱한 명함에
   * 붙어 회사명을 바꿔 버린 일이 있어(2026-11-25 실측), 떨어진 면은 합치지 않는다.
   */
  | 'orphan_back'
  | 'no_key' | 'no_file' | 'too_big' | 'bad_type' | 'parse' | 'api'
  /**
   * **요청이 몰렸다** — 비용 턱에 걸려 429 를 받았다 (2026-12-03).
   *
   * ⚠ 라우트는 2026-12-02 부터 이 까닭을 돌려주고 있었는데 **타입에 없었다.**
   *   그래서 BULK_REASON_LABEL 에도 글자가 없어 화면이 '읽지 못함' 으로 뭉갰고,
   *   검토 화면의 상태 판정은 그 까닭을 몰라 **「승인」으로 떨어뜨렸다**(255쪽 실측).
   *   이제 **실패**로 세고, 「잠시 뒤 다시 읽기」를 말한다.
   */
  | 'rate'
  /** 한 요청에 보낸 면이 너무 많다(MAX_PER_REQUEST) — 화면이 그 수로 끊으므로 나지 않는다. */
  | 'too_many'
  /** 읽기는 됐는데 담다가 실패했다. */
  | 'save'
  /**
   * 표가 아직 'bulk' 를 받지 않는다(CHECK 제약, 23514).
   * db/business_cards_bulk_20261124.sql 을 돌리기 전에는 **한 장도 담기지 않는다** —
   * 그냥 「담는 중 오류」로 두면 무엇을 해야 하는지 알 수 없어 따로 뗀다.
   */
  | 'schema'
  /**
   * **등록자·사업부를 정하지 못했다** (2026-12-03). 팀이 없는 사람이거나 세션이 끊겼다.
   * 조용히 「계측」으로 떨어뜨리던 자리다 — 이제 담지 않고 말한다(lib/cardRegistrar.ts).
   */
  | 'registrar'

/** 적용해야 하는 파일 — 화면이 그대로 보여 준다. */
export const BULK_SQL_FILE = 'db/business_cards_bulk_20261124.sql'

/** 사람에게 보여 줄 까닭. */
export const BULK_REASON_LABEL: Record<BulkReason, string> = {
  dup: '이미 있는 명함',
  empty: '이름·회사를 못 읽음',
  merged: '앞 명함의 뒷면 — 합침',
  no_person: '사람 이름 없음',
  orphan_back: '앞면과 떨어진 뒷면',
  no_key: 'OCR 설정 없음',
  no_file: '파일을 받지 못함',
  too_big: '파일이 너무 큼',
  bad_type: '읽을 수 없는 형식',
  parse: '글자를 읽지 못함',
  api: '읽는 중 오류',
  rate: '요청이 몰렸습니다',
  too_many: '한 번에 너무 많이 보냈습니다',
  save: '담는 중 오류',
  schema: `표 손질이 먼저 필요합니다 — ${BULK_SQL_FILE}`,
  registrar: '등록자·사업부를 정하지 못했습니다',
}

/**
 * 한 장의 결과. index 는 **그 요청 안에서의 차례**(0‥2)다.
 *   · `card_id` — 담긴 명함, 또는 합쳐진/중복인 기존 명함
 *   · `merged_into` — 이 쪽이 **합쳐 들어간** 명함(뒷면일 때)
 *   · `usage` — 그 쪽 한 장의 토큰
 */
/**
 * 그 면이 **스스로** 읽은 값 (2026-11-30).
 *
 * 합침을 풀 때 되돌릴 원본이다. 서버가 뒷면을 앞 명함에 합치면 그 값은 앞 명함 줄로
 * 들어가 버려서, 화면에는 「어느 면에서 온 값인가」가 남지 않았다 — 그래서 분리가
 * 불가능했다. 이제 **면마다** 제 값을 함께 내려보낸다(저장소에는 적지 않는다).
 */
export type FaceFields = Record<string, string | null>

export type BulkLine =
  | { index: number; ok: true; card_id: number; usage?: { input: number; output: number }; page?: number; fields?: FaceFields }
  | {
    index: number; ok: false; reason: BulkReason
    card_id?: number; name?: string | null; merged_into?: number
    /**
     * **중복인 그 명함이 언제부터 있었나** (2026-12-03). 중복은 「같은 주인 안에서만」
     * 이므로, 화면은 「내 명함첩에 이미 있음 — ○○○(등록일)」을 적을 수 있다.
     */
    dup_at?: string | null
    /** 그 면이 스스로 읽은 값 — 합침을 푸는 데 쓴다. */
    fields?: FaceFields
    usage?: { input: number; output: number }
    /** 글자가 거꾸로 놓여 못 읽었다 — 화면이 이 쪽만 돌려 다시 보낸다. */
    upside_down?: boolean
    /** 전체에서 **몇 쪽**인가(0부터). 실패 목록에 쪽 번호를 적는다. */
    page?: number
  }

/** 라우트의 응답. `last_card_id` 는 다음 요청이 `prev_card_id` 로 보내 줄 값이다. */
export type BulkResponse =
  | {
    ok: true; lines: BulkLine[]
    usage: { input: number; output: number }
    last_card_id: number | null
    /** 그 명함이 몇 쪽이었나 — 다음 요청이 그대로 돌려보낸다. */
    last_page?: number | null
  }
  | { ok: false; reason: string; max?: number }

/** 진행 집계 — 화면이 한 줄로 보여 준다. */
export type BulkTally = {
  done: number; saved: number; dup: number; failed: number
  /** 앞 명함의 뒷면으로 **합친** 쪽. */
  merged: number
  /** 사람 이름이 없어 담지 않은 쪽. */
  noPerson: number
  /** 빈 면·무늬만 있는 쪽. */
  empty: number
  /** 거꾸로 들어가 다시 읽은 쪽(화면이 센다). */
  flipped: number
}

export const EMPTY_TALLY: BulkTally =
  { done: 0, saved: 0, dup: 0, failed: 0, merged: 0, noPerson: 0, empty: 0, flipped: 0 }

/** 한 묶음의 결과를 집계에 더한다. */
export function addLines(tally: BulkTally, lines: readonly BulkLine[]): BulkTally {
  const t = { ...tally }
  for (const l of lines) {
    t.done += 1
    if (l.ok) { t.saved += 1; continue }
    if (l.reason === 'dup') t.dup += 1
    else if (l.reason === 'merged') t.merged += 1
    else if (l.reason === 'no_person' || l.reason === 'orphan_back') t.noPerson += 1
    else if (l.reason === 'empty') t.empty += 1
    else t.failed += 1
  }
  return t
}

// ── 쪽을 어떻게 다룰지 가른다 ─────────────────────────────────────────────
//
// 실제 스캐너 PDF 35쪽에서 21건이 담겼는데 그중 5건이 쓰레기였다(2026-11-24).
//   · 로고·계좌번호·예금주만 있는 **뒷면**이 새 명함이 됐다(예금주를 사람 이름으로,
//     계좌번호를 전화로 읽었다).
//   · **영문면이 한글면보다 앞**에 오면 이름·회사가 로마자로 굳고, 뒤따르는 한글면은
//     중복으로 버려졌다.
//   · 사람 이름 없이 **회사명만** 있는 면이 이름 칸에 회사명을 넣고 담겼다.
// 아래 규칙은 그 셋을 막는다. 쪽을 **차례대로** 보며 직전 명함과 견준다.

/** 한글이 섞여 있나. */
export const hasHangul = (s: string | null | undefined) => /[가-힣]/.test(String(s ?? ''))

/**
 * **현지 문자**가 섞여 있나 (2026-11-25).
 * 한글만 보던 것을 한자·가나까지 넓혔다 — 일본 명함의 한자면이 로마자면과 합쳐질 때
 * 이름이 로마자로 남는 일이 있었다. 현지 문자가 본칸, 로마자가 영문 칸이다.
 *   · 한글 가-힣 · CJK 통합한자 一-鿿 · 히라가나 ぁ-ゟ · 가타카나 ゠-ヿ
 */
export const hasLocalScript = (s: string | null | undefined) =>
  /[가-힣㐀-鿿぀-ゟ゠-ヿ]/.test(String(s ?? ''))

/** 로마자만 있나(현지 문자가 없고 알파벳이 있다). */
export const isRomanOnly = (s: string | null | undefined) =>
  !hasLocalScript(s) && /[A-Za-z]/.test(String(s ?? ''))

/**
 * 견주기 전에 다듬는다 — 회사 표시(㈜·(주)·주식회사…)와 공백·기호를 턴다.
 * 「㈜가나정밀」과 「(주) 가나정밀」이 같은 것으로 보여야 한다.
 */
const norm = (s: string | null | undefined) =>
  String(s ?? '')
    // 우리말 표시
    .replace(/㈜|㈲|\(주\)|\（주\）|\(유\)|주식회사|유한회사/g, '')
    // 일본·중국 표시 — 한자면을 견주려면 이것도 떼야 한다(2026-11-25).
    .replace(/㈱|㈲|\(株\)|\（株\）|株式会社|株式會社|有限会社|有限會社/g, '')
    .replace(/[\s()|·.,-]/g, '')
    .toLowerCase()

/**
 * 이 면은 **연락처가 없는 면**인가 — 새 명함으로 담지 않는다 (2026-11-25 3차).
 *   ⓐ 모델이 뒷면이라고 했다
 *   ⓑ 사람 이름이 없다
 *   ⓒ 이름 칸에 회사명이 들어왔다(둘이 같다)
 *   ⓓ **휴대폰도 이메일도 없다** — 같은 사람을 가려낼 열쇠가 없는 면이다.
 *
 * ⓓ 를 더한 까닭: 같은 사람 판정이 휴대폰·이메일만 본다. 그 둘이 없는 면을 새 명함으로
 * 담으면 뒤따르는 같은 사람의 면과 맞물릴 길이 없어 중복이 쌓인다(실제 20쪽에서 4쌍).
 * 사무실 전화만 있는 면은 **앞 draft 의 다른 면**으로 보고 회사명으로 붙인다.
 */
export function isNoPerson(
  card: { name?: string | null; company?: string | null; mobile?: string | null; email?: string | null },
  back: boolean,
): boolean {
  if (back) return true
  const name = String(card.name ?? '').trim()
  if (!name) return true
  const company = String(card.company ?? '').trim()
  if (company !== '' && norm(name) === norm(company)) return true
  return !hasPersonKey(card)
}

/** 같은 사람을 가려낼 **열쇠**(휴대폰·이메일)가 하나라도 있나. */
export function hasPersonKey(card: { mobile?: string | null; email?: string | null }): boolean {
  return String(card.mobile ?? '').trim() !== '' || String(card.email ?? '').trim() !== ''
}

/**
 * 연락처가 없는 이 면을 **바로 앞 draft 의 다른 면으로 볼 수 있나** (2026-11-25 3차).
 *
 * 가르는 것은 **회사명뿐**이다 — 회사 표시(㈜·株式会社…)와 공백을 턴 뒤 한쪽이 다른
 * 쪽을 품으면 같은 명함의 다른 면이고, 아니면 남의 면이다(no_person).
 * 양쪽 모두 `company` 와 `company_en` 둘을 견준다 — 뒷면에 영문 회사명만 찍힌 일이 흔하다.
 *
 * 2차의 「연락처가 하나도 없을 때만」 조건은 걷었다. 사무실 전화만 있는 뒷면이 그 조건에
 * 걸려 붙지 못하고 새 명함이 되곤 했다.
 */
export function canMergeBack(
  prev: { company?: string | null; company_en?: string | null },
  row: { company?: string | null; company_en?: string | null },
): boolean {
  const mine = [row.company, row.company_en].map(norm).filter(Boolean)
  if (mine.length === 0) return true  // 회사명조차 없는 면 — 앞 명함의 뒷면으로 본다
  for (const side of [prev.company, prev.company_en]) {
    const had = norm(side)
    if (!had) continue
    if (mine.some(c => had === c || had.includes(c) || c.includes(had))) return true
  }
  return false
}

/**
 * 두 면이 **같은 사람**인가 (2026-11-25 3차).
 *
 * 열쇠는 **휴대폰**이다. 둘 중 하나라도 휴대폰이 없으면 **이메일**로 본다.
 * 회사명은 보지 않는다 — 2차의 「회사명이 다르면 분리」가 한글면과 영문면을 다른 회사로
 * 보아 같은 사람을 두 장으로 쪼갰다(실제 20쪽에서 4쌍).
 */
export function samePerson(
  a: { mobile?: string | null; email?: string | null },
  b: { mobile?: string | null; email?: string | null },
): boolean {
  const ma = onlyDigits(a.mobile)
  const mb = onlyDigits(b.mobile)
  if (ma && mb) return ma === mb
  const ea = mail(a.email)
  const eb = mail(b.email)
  return ea !== '' && ea === eb
}

const onlyDigits = (v: string | null | undefined) => String(v ?? '').replace(/\D/g, '')
const mail = (v: string | null | undefined) => String(v ?? '').trim().toLowerCase()

/** 빈 칸만 채우는 조각 — 이미 든 값은 덮지 않는다. */
export function fillBlanks(
  prev: Record<string, unknown>,
  next: Record<string, string | null>,
  fields: readonly string[],
): Record<string, string> {
  const patch: Record<string, string> = {}
  for (const f of fields) {
    const have = String(prev[f] ?? '').trim()
    const got = String(next[f] ?? '').trim()
    if (!have && got) patch[f] = got
  }
  return patch
}

// ── 어느 면의 글자를 앞에 둘까 ───────────────────────────────────────────
/**
 * 글자의 **순위** — 한글 > 일본어·한자 > 로마자 > 그 밖(2026-11-25 3차).
 *
 * 우리 회사 사람이 읽는 명함첩이라 한글이 가장 앞이고, 한글이 없으면 명함에 인쇄된
 * 현지 문자(한자·가나)가 로마자보다 앞이다. 번역은 하지 않는다 — **고르기만** 한다.
 */
export const SCRIPT_RANK = { hangul: 3, cjk: 2, roman: 1, none: 0 } as const

export function scriptRank(s: string | null | undefined): number {
  const v = String(s ?? '').trim()
  if (!v) return SCRIPT_RANK.none
  if (/[가-힣]/.test(v)) return SCRIPT_RANK.hangul
  if (/[㐀-鿿぀-ゟ゠-ヿ]/.test(v)) return SCRIPT_RANK.cjk
  if (/[A-Za-z]/.test(v)) return SCRIPT_RANK.roman
  return SCRIPT_RANK.none
}

/** 순위를 다투는 칸과, 밀려난 로마자가 갈 영문 칸(없으면 null). */
export const PRIORITY_FIELDS: readonly [string, string | null][] = [
  ['name', 'name_en'], ['company', 'company_en'], ['department', null], ['position', null],
]

/** 바뀐 칸 한 줄 — 사건(card_merged_back)의 detail 에 그대로 적는다. */
export type Replaced = { field: string; from: string; to: string }

/**
 * **순위가 높은 면의 값을 앞으로** — 2차의 「현지 문자 우선 교정」을 대신한다(2026-11-25 3차).
 *
 * 이미 값이 든 칸이라도 더 높은 순위의 면이 오면 **교체한다**(교체 전 값은 돌려주는
 * `replaced` 에 담아 사건으로 남긴다). 밀려난 쪽이 로마자뿐이면 name_en·company_en 이
 * **비어 있을 때만** 그리로 옮긴다 — 사람이 적어 둔 영문 값을 지우지 않는다.
 *
 * 밀려나는 쪽은 둘 중 어느 쪽이든 된다. 일본 명함은 한자면이 이기고 로마자면이 영문 칸으로,
 * 한국 명함은 한글면이 이기고 먼저 들어온 영문면이 영문 칸으로 간다.
 */
export function priorityPatch(
  prev: Record<string, unknown>,
  next: Record<string, string | null>,
): { patch: Record<string, string>; replaced: Replaced[] } {
  const patch: Record<string, string> = {}
  const replaced: Replaced[] = []
  for (const [main, en] of PRIORITY_FIELDS) {
    const had = String(prev[main] ?? '').trim()
    const got = String(next[main] ?? '').trim()
    if (!got || had === got) continue
    if (!had) { patch[main] = got; continue }   // 빈 칸은 그냥 채운다

    const rankHad = scriptRank(had)
    const rankGot = scriptRank(got)
    // 순위가 같거나 낮으면 들고 있던 값을 지킨다 — 밀려난 쪽은 이번 면의 값이다.
    const loser = rankGot > rankHad ? had : got
    if (rankGot > rankHad) {
      patch[main] = got
      replaced.push({ field: main, from: had, to: got })
    }
    // 밀려난 로마자는 영문 칸이 비어 있으면 그리로.
    if (en && isRomanOnly(loser) && !String(prev[en] ?? '').trim() && !patch[en]) {
      patch[en] = loser
    }
  }
  return { patch, replaced }
}

/** 사건 이름 — business_card_events.event_type. */
export const EVENT_MERGED = 'card_merged_back'
export const EVENT_HANGUL = 'card_hangul_fixed'
export const EVENT_DELETED = 'card_deleted'

// ── 가져오기 묶음 ─────────────────────────────────────────────────────────
/**
 * 한 번의 여러 장 등록 = 묶음 하나(uuid). 새로 담은 줄에만 적는다 —
 * 합쳐진 뒷면과 이미 있던 명함은 **내 것이 아니므로** 적지 않는다.
 * 그래서 되돌리기가 「이번에 새로 담긴 것」만 지운다.
 * 칸은 db/business_cards_batch_20261125.sql 이 더한다.
 */
export function newBatchId(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  // 아주 오래된 브라우저 — 묶음 id 는 서로 다르기만 하면 된다.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = Math.floor(Math.random() * 16)
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

/** uuid 꼴인가 — 라우트가 받은 값을 믿기 전에 본다. */
export function isBatchId(v: unknown): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v ?? ''))
}

/** 되돌리기 전에 묻는 말 — **무엇이 남는지**를 함께 적는다. */
export function undoQuestion(count: number): string {
  return `이번에 새로 담긴 ${count}건을 삭제합니다. 합쳐진 뒷면·기존 명함은 그대로입니다.`
}

// ── 뒤집힌 쪽 ─────────────────────────────────────────────────────────────
/**
 * 이 쪽을 **돌려서 다시 읽어 볼** 값어치가 있나 (2026-11-25에 좁혔다).
 *
 * 처음에는 「사람 이름 없음·빈 면」이면 무조건 다시 읽었다. 그런데 그 둘은 대개
 * **진짜 뒷면이거나 진짜 빈 면**이라, 돌려도 달라지지 않으면서 토큰만 두 배로 썼다.
 * 이제는 모델이 「글자가 거꾸로 보인다」고 한 쪽만 돌린다(text_upside_down).
 */
export function worthRetry(line: { ok: boolean; upside_down?: boolean }): boolean {
  return !line.ok && line.upside_down === true
}

/**
 * 돌려 읽은 결과를 **받아들일까**.
 *
 * 받아들이는 것은 담겼거나(ok) 기존 명함과 맞물린(dup·merged) 경우뿐이다.
 * 「이름 + 연락할 길이 있어야 한다」는 조건은 **라우트가** 본다(값을 들고 있는 쪽이다) —
 * 다시 읽기(retry)로 온 요청에서 그 조건을 못 넘기면 라우트가 담지 않고 no_person 으로
 * 돌려주므로, 여기서는 그 결과만 보면 된다.
 */
export function acceptRetry(line: { ok: boolean; reason?: BulkReason }): boolean {
  return line.ok || line.reason === 'dup' || line.reason === 'merged'
}

/** 담기 전에 — 이 값들이면 사람으로 쳐 준다(이름 + 연락할 길 하나). */
export function hasContact(row: {
  name?: string | null; mobile?: string | null; email?: string | null; phone?: string | null
}): boolean {
  const name = String(row.name ?? '').trim()
  if (!name) return false
  return [row.mobile, row.email, row.phone].some(v => String(v ?? '').trim() !== '')
}

// ── 누가 볼 수 있나 · 고칠 수 있나 · 지울 수 있나 ────────────────────────
/**
 * **명함은 주인의 것이다** (2026-12-02).
 *
 * ── 왜 이렇게 좁혔나 ───────────────────────────────────────────────────
 *   명함은 받은 사람의 인맥이고, 그 집계가 곧 실적이다. 남의 인맥을 들여다볼
 *   까닭이 없다 — 전에는 로그인한 사람이면 전부 보고 고쳤다.
 *
 *     owner_engineer_id = 나   본다 · 고친다 · 지운다.
 *     super_admin              전부(소유자 필터로 사람을 골라 본다).
 *     그 밖(admin 포함)        **제 것만**. admin 의 사업부 범위는 여기 없다 —
 *                              사업부는 팀의 일이고 명함은 사람의 일이다.
 *
 *   **대신 담아 준 사람**(engineer_id)은 등록 직후 확인 화면까지만 본다
 *   (그 화면은 draft 를 engineer_id 로 읽는다 — app/api/cards/import). 승인된
 *   뒤로는 목록에 서지 않는다. 주인이 아니기 때문이다.
 *
 * ── 어디서 걸리나 ─────────────────────────────────────────────────────
 *   ① 목록·검색·상세·엑셀 — lib/businessCardQuery.ts 의 applyCardFilter.
 *   ② 조회 자체 — RLS(db/cards_rls_20261202.sql, **미적용**)와 화면 조회의 범위.
 *   ③ 고치기·지우기 — 라우트가 줄을 다시 읽어 한 줄씩 묻는다(화면을 믿지 않는다).
 */
export function canSeeCard(
  me: CardActor,
  card: { engineer_id?: number | null; owner_engineer_id?: number | null },
): boolean {
  if (!me) return false
  if (isSuperRole(me)) return true
  const mine = Number(me.engineer_id ?? 0)
  return mine > 0 && ownerIdOf(card) === mine
}

/** 고칠 수 있나 — **보는 범위와 같다**. 두 규칙으로 갈리면 한쪽만 고치는 날이 온다. */
export const canEditCard = canSeeCard

/** 판정에 쓰는 사람. 역할이 먼저고, 없을 때만 옛 깃발이다(lib/roles.ts 의 roleOf). */
export type CardActor = { engineer_id?: number | null; role?: string | null; permission_level?: string | null } | null | undefined

/**
 * 그 명함을 지울 수 있는 사람인가 — **보는 범위와 같다**(2026-12-02).
 *
 * 전에는 「담은 사람이면 누구나 · admin 이상은 전체」였다. 담은 사람이 남의 명함을
 * 지울 수 있으면 주인은 제 인맥이 사라지는 것을 막을 수 없다.
 * 판정은 라우트와 화면이 **같은 함수**를 쓴다. 화면이 보낸 값을 라우트가 다시 센다.
 */
export function canDeleteCard(
  me: CardActor,
  card: { engineer_id?: number | null; owner_engineer_id?: number | null },
): boolean {
  return canSeeCard(me, card)
}

/** 「권한 없는 N건은 제외됩니다」 — 0이면 빈 글자(안내를 띄우지 않는다). */
export function skippedNotice(count: number): string {
  return count > 0 ? `권한 없는 ${count}건은 제외됩니다` : ''
}

/** 선택 띠의 왼쪽 글자. */
export function selectionTitle(count: number): string {
  return `${count}건 선택`
}

// ── 읽기 비용 ─────────────────────────────────────────────────────────────
/**
 * 1M 토큰당 원. claude-haiku-5-5 의 $0.10 / $0.50 를 1,400원/달러로 환산한 값이다.
 * 환율·단가가 바뀌면 **이 둘만** 고친다.
 */
export const WON_PER_MTOK = { input: 140, output: 700 } as const

/** 읽기 비용(원). 소수점은 버린다 — 「약 N원」으로만 말한다. */
export function costWon(usage: { input: number; output: number }): number {
  const won = (usage.input * WON_PER_MTOK.input + usage.output * WON_PER_MTOK.output) / 1_000_000
  return Math.round(won)
}

/** 요약 마지막 줄. */
export function costLabel(usage: { input: number; output: number }): string {
  return `읽기 비용 약 ${costWon(usage).toLocaleString('ko-KR')}원`
}

/** 「137 / 300」. */
export function progressLabel(done: number, total: number): string {
  return `${done} / ${total}`
}

/** 0‥100. 총 개수를 모르면 0. */
export function progressPercent(done: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(100, Math.round((done / total) * 100))
}

/** 끝났을 때 한 줄. 0인 항목은 적지 않는다 — 줄이 길어지면 읽히지 않는다. */
export function summaryLabel(t: BulkTally): string {
  const parts = [`등록 ${t.saved}`, `중복 ${t.dup}`]
  if (t.merged > 0) parts.push(`뒷면 합침 ${t.merged}`)
  if (t.noPerson > 0) parts.push(`사람 이름 없음 ${t.noPerson}`)
  if (t.empty > 0) parts.push(`빈 면 ${t.empty}`)
  if (t.flipped > 0) parts.push(`뒤집어 다시 읽음 ${t.flipped}`)
  parts.push(`실패 ${t.failed}`)
  return parts.join(' · ')
}

/** 진행 중에 닫으려 할 때 묻는 말 — 이미 담긴 것은 남는다는 사실을 먼저 적는다. */
export function stopQuestion(saved: number): string {
  return `지금까지 읽힌 ${saved}건은 저장되어 있습니다. 중단할까요?`
}

/** 파일을 세 개씩 끊는다. */
export function chunk<T>(items: readonly T[], size = MAX_PER_REQUEST): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/**
 * **소유자를 옮길 수 있나** — super admin 뿐이다 (2026-12-02).
 *
 * 2026-12-01 에는 셋이었다(지금 주인 · 담은 사람 · admin 이상). 그런데 주인을 옮기는
 * 일은 **남의 인맥을 제 것으로 끌어오는 길**이기도 하다 — 집계가 곧 실적이라서,
 * 그 길은 한 사람 손에만 둔다. 인수인계·대신 담기 바로잡기는 super admin 에게 부탁한다.
 *
 * ⚠ 화면이 보낸 목록을 믿지 않는다. 라우트가 다시 묻는다.
 */
export function canChangeCardOwner(me: CardActor): boolean {
  return isSuperRole(me)
}

/** 소유자를 옮겼다는 자국. */
export const EVENT_OWNER = 'card_owner_changed'
