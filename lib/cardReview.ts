/**
 * 명함 **검토 대기**의 규칙 한 곳 (2026-11-25).
 *
 * 여러 장 등록이 읽은 줄은 바로 명함첩에 들어가지 않는다. `status='draft'` 로 담기고,
 * 담당자가 쪽 이미지와 대조해 **승인**해야 `active` 가 된다. 목록·검색·엑셀·중복 판정은
 * active 만 본다.
 *
 * 화면(검토 페이지)·라우트·하네스가 같은 값을 쓴다. 서버 전용 코드는 넣지 않는다.
 */

import { companyNameKey } from './companyNameKey'

/** 줄의 상태. 칸은 db/business_cards_draft_20261125.sql 이 더한다. */
export const STATUS_DRAFT = 'draft'
export const STATUS_ACTIVE = 'active'
export type CardStatus = typeof STATUS_DRAFT | typeof STATUS_ACTIVE

/** 사건 이름 — 건너뛴 쪽도 자국을 남긴다. */
export const EVENT_SKIPPED = 'card_skipped'
export const EVENT_APPROVED = 'card_approved'

/** 검토 화면이 보여 줄 한 쪽의 상태. */
export type ReviewState =
  /** 사람 명함 — 아직 보지 않았다. */
  | 'wait'
  /** 승인했다(active 가 됐다). */
  | 'approved'
/**
   * **버렸다** — 이 묶음에서 등록하지 않기로 한 줄.
   *
   * ⚠ 지우지 않는다. 그 draft 는 그대로 남고, 좌 목록에서 그 줄을 다시 눌러
   *   **되살릴 수 있다**. 확인을 묻지 않는 까닭이 그것이다 — 되돌리는 값이 싸다.
   */
  | 'skipped'
  /** 앞 명함에 합쳐진 면. */
  | 'merged'
  /** 이미 있는 명함과 같다. */
  | 'dup'
  /** 사람이 없는 면(광고·뒷면). */
  | 'none'
  /** 빈 면. */
  | 'empty'
/**
 * **읽지 못했다** (2026-12-03). 승인으로 갈 수 없고 등록에 들지 않는다.
 * 아래 FAIL_REASONS 묶음을 보라 — 이 상태가 왜 생겼는지 적어 두었다.
 */
  | 'failed'

/** 뱃지 글자 — 시안 그대로. */
export const REVIEW_LABEL: Record<ReviewState, string> = {
  wait: '대기', approved: '승인', skipped: '버림',
  merged: '합침', dup: '중복', none: '없음', empty: '빈 면',
  failed: '실패',
}

/** 사람이 손볼 수 있는 줄인가 — 대기만 승인·건너뛰기를 할 수 있다. */
export const isPending = (s: ReviewState) => s === 'wait'

/**
 * 한 번에 올릴 수 있는 쪽 수 — **500** (2026-12-02. 그 전에는 40).
 *
 * ── 왜 40 이었나 ──────────────────────────────────────────────────────
 *   40쪽이면 2분 남짓이라 창을 떠날 일이 없었다. 그보다 길면 중간에 닫을 일이 생긴다.
 *
 * ── 왜 500 으로 올렸나 ───────────────────────────────────────────────
 *   명함첩을 통째로 스캔해 오는 일이 있다. 40쪽씩 나눠 올리라는 것은 **그 사람에게
 *   쪽수를 세게 하는 일**이다. 조사해 보니 막는 것은 업로드도 서버도 아니었다 —
 *   **브라우저 메모리**였다(500쪽을 미리 다 쪼개 들고 있었다). 그 자리를 게으르게
 *   고쳐(쪽은 보낼 때 뽑는다) 500쪽이 들어간다.
 *
 *   대신 둘을 받아들였다 —
 *     · 원본 **한 부**는 메모리에 남는다(파일 크기만큼). 그래서 파일 상한을 둔다.
 *     · 500쪽은 **30분 전후** 걸린다. 그 사이 중단·이어서 읽기를 둔다(같은 탭 안).
 *       탭을 닫으면 쪽 이미지는 사라진다 — 그때는 남은 쪽부터 다시 올린다.
 */
export const MAX_PDF_PAGES = 500

/**
 * 파일 하나의 상한 — **150MB** (2026-12-02).
 *
 * 쪼개기가 게을러져도 **원본 한 부는 메모리에 남는다**(그 자리에서 쪽을 뽑는다).
 * 그래서 쪽수와 따로 바이트로도 막는다 — 500쪽이라도 150MB 를 넘으면 브라우저가
 * 버티지 못한다.
 */
export const MAX_PDF_BYTES = 150 * 1024 * 1024

/**
 * 그 상한을 **사람 말로** — 「150MB」 (2026-12-03).
 *
 * 전에는 바이트를 MB 로 바꾸는 식이 **두 곳**에 있었다(이 파일의 tooBigMessage 와
 * 등록 창의 안내문). 둘 중 하나만 고치면 숫자가 어긋난다 — 그래서 여기서 한 번 센다.
 */
export const MAX_PDF_MB = Math.round(MAX_PDF_BYTES / (1024 * 1024))

/**
 * 한 번에 **고를 수 있는 파일 수** — 쪽 한도와 **같은 수**로 둔다 (2026-12-03).
 *
 * ── 왜 같게 두나 ───────────────────────────────────────────────────────
 *   파일 하나는 적어도 한 쪽이다. 그래서 파일 수 한도가 쪽 한도보다 작으면 **쪽은
 *   되는데 파일이 안 되는** 자리가 생긴다 — 사진 500장을 고르면 400장만 담겼다
 *   (아무 말도 없이 잘렸다). 두 숫자를 하나로 묶어 그 틈을 없앤다.
 */
export const MAX_PICK_FILES = MAX_PDF_PAGES

/** 쪽이 너무 많을 때 — **올리기 전에** 띄운다(읽지 않으므로 돈도 들지 않는다). */
export function tooManyPagesMessage(pages: number): string {
  return `${pages}쪽입니다 — ${MAX_PDF_PAGES}쪽 이하로 나눠서 올려 주세요`
}

/** 파일이 너무 클 때 — 쪽수가 적어도 막는다. */
export function tooBigMessage(bytes: number): string {
  const mb = Math.round(bytes / (1024 * 1024))
  return `${mb}MB 입니다 — ${MAX_PDF_MB}MB 이하로 나눠서 올려 주세요`
}

/**
 * 파일을 너무 많이 골랐을 때 — **잘라 놓고 가만히 있지 않는다** (2026-12-03).
 * 전에는 `slice(0, 400)` 으로 조용히 버렸다. 고른 사람은 다 담긴 줄로 안다.
 */
export function tooManyFilesMessage(files: number): string {
  return `파일 ${files}개입니다 — 한 번에 ${MAX_PICK_FILES}개까지만 담았습니다`
}

/**
 * 한 쪽을 읽는 데 걸리는 **대중 시간**(초). 남은 시간을 어림잡는 데만 쓴다.
 * 2026-12-02 어림: 모델 호출 + 쪽 뽑기 + 망 왕복으로 쪽당 2~5초다.
 */
export const SEC_PER_PAGE = 3.5

/** 「약 3분」 — 1분 미만은 「1분 안」. */
export function etaLabel(pagesLeft: number, secPerPage: number = SEC_PER_PAGE): string {
  if (pagesLeft <= 0) return ''
  const min = Math.ceil((pagesLeft * secPerPage) / 60)
  return min <= 1 ? '약 1분' : `약 ${min}분`
}

/**
 * 읽는 동안 좌 목록 머리에 서는 글자 — 「읽는 중 123/500 · 약 22분」.
 * 읽힌 줄은 **그때그때 검토할 수 있다**. 남은 시간은 어림이라 「약」을 붙인다.
 */
export function readingLabel(done: number, total: number): string {
  const eta = etaLabel(Math.max(0, total - done))
  return `읽는 중 ${done}/${total}${eta ? ` · ${eta}` : ''}`
}

/** 멈춰 둔 동안의 글자 — 「멈춤 123/500 · 이어서 읽기」는 단추가 말한다. */
export function pausedLabel(done: number, total: number): string {
  return `멈춤 ${done}/${total}`
}

/** 이어서 읽기 단추의 글자. */
export const RESUME_LABEL = '이어서 읽기'
/** 읽는 중에 멈추는 단추의 글자. */
export const PAUSE_LABEL = '멈추기'

/**
 * 탭을 닫았다 돌아온 사람에게 — **원본이 없으면 이어서 읽을 수 없다**.
 * 브라우저가 고른 파일을 영구히 들고 있을 길이 없다(2026-12-02).
 */
export const LOST_SOURCE_NOTE = '남은 쪽부터 다시 올려 주세요'

/** 쪽 이미지를 몇 장까지 들고 있을까 — **최근 20쪽**. */
export const PAGE_CACHE_MAX = 20

/** 좌 목록 머리의 요약 — 「40쪽 · 명함 15장 · 승인 0 · 대기 15」. */
export function listSummary(x: { pages: number; cards: number; approved: number; wait: number }): string {
  return `${x.pages}쪽 · 명함 ${x.cards}장 · 승인 ${x.approved} · 대기 ${x.wait}`
}

/**
 * 합쳐진 명함 한 줄의 쪽 칩 — 「3·4」. 누르면 분리한다.
 *
 * **늘 쪽 순서로** 적는다(2026-12-01). 뒷면이 앞 쪽에 있는 묶음도 있다 — 사람 없는 면이
 * 먼저 스캔된 경우다. 그때 「6·5」로 적히면 스캔을 잘못한 것처럼 보인다.
 */
export function mergeChipLabel(pages: readonly number[]): string {
  return [...pages].sort((a, b) => a - b).map(p => String(p + 1)).join('·')
}

/**
 * **바로 위 줄과만** 합친다 (2026-11-30).
 *
 * 끌어다 놓기는 두지 않았다 — 스캔한 명함첩에서 합칠 일은 거의 늘 「앞면 바로 다음이
 * 뒷면」이고, 멀리 떨어진 두 쪽을 이으려면 **그 두 쪽이 같은 사람인지**를 눈으로
 * 확인해야 하는데 목록 줄만 보고는 알 수 없다. 멀리 있는 면은 순서를 고쳐 다시 올린다.
 */
export function canMergeUp(index: number): boolean {
  return index > 0
}

/** 바로 **아래** 줄과 합칠 수 있나 — 마지막 줄만 못 한다. */
export function canMergeDown(index: number, total: number): boolean {
  return index >= 0 && index < total - 1
}

/**
 * 그 줄이 어느 쪽으로 합쳐야 하는가 (2026-12-01).
 *
 * ── 왜 방향이 둘인가 ──────────────────────────────────────────────────
 *   스캔 순서가 늘 「앞면 → 뒷면」인 것은 아니다. 명함첩에 거꾸로 꽂혀 있으면
 *   **사람 없는 면이 먼저** 나온다(KSTA 처럼 회사 소개 면이 앞에 오는 명함도 있다).
 *   그때 「↑ 위에 합치기」만 있으면 사람 있는 줄을 **사람 없는 줄에** 밀어 넣게 된다 —
 *   그러면 목록에서 그 사람이 사라진다.
 *
 *   그래서 **사람이 있는 줄이 늘 주인**이 되도록 방향을 가른다:
 *     'down' 사람 없는 줄 → 아래 줄(사람 있는 줄)의 뒷면으로
 *     'pull' 사람 있는 줄 ← 위의 사람 없는 줄을 제 뒷면으로 끌어온다
 *     'up'   그 밖 — 지금까지대로 위 줄에 합친다
 */
export type MergeWay = 'up' | 'down' | 'pull'

export function mergeWay(input: {
  /** 이 줄이 사람 없는 면인가. */
  faceless: boolean
  /** 바로 위 줄이 사람 없는 면인가(없으면 false). */
  prevFaceless: boolean
  /** 위·아래에 줄이 있나. */
  hasPrev: boolean
  hasNext: boolean
}): MergeWay | null {
  if (input.faceless) return input.hasNext ? 'down' : input.hasPrev ? 'up' : null
  if (input.prevFaceless) return 'pull'
  return input.hasPrev ? 'up' : null
}

/** 줄에 뜨는 글자 — 방향마다 다르다. */
export const MERGE_WAY_LABEL: Readonly<Record<MergeWay, string>> = {
  up: '↑ 위 명함에 합치기',
  down: '↓ 아래 명함에 합치기',
  pull: '↑ 위 면을 뒷면으로',
}

/** 「1~20쪽」. 0부터 세는 쪽 번호를 사람 말로. */
export function pageRangeLabel(from: number, to: number): string {
  return `${from + 1}~${to + 1}쪽`
}

/** 「14쪽」. */
export function pageLabel(page: number): string {
  return `${page + 1}쪽`
}

/** 왼쪽 목록의 한 줄 글자 — 사람 명함은 「이름 · 회사」, 그 밖은 까닭. */
export function rowLabel(row: {
  state: ReviewState; name?: string | null; company?: string | null; mergedInto?: number | null
  /** 실패한 줄의 까닭 글자(BULK_REASON_LABEL). */
  failReason?: string | null
}): string {
  if (row.state === 'merged') {
    // **합쳐 들어간 쪽 번호**를 적는다(2026-11-25 3차) — 「뒷면」이라는 말은 걷었다.
    // 앞뒷면만 합치는 것이 아니라, 몇 쪽 떨어진 같은 사람의 면도 합친다.
    return row.mergedInto != null ? `↳ ${pageLabel(row.mergedInto)}에 합침` : '↳ 앞면에 합침'
  }
  if (row.state === 'none') return '사람 없는 면'
  if (row.state === 'empty') return '빈 면'
  // 실패는 **까닭을 적는다** — 「읽지 못함」 한 글자로 뭉개면 무엇을 할지 알 수 없다.
  if (row.state === 'failed') return row.failReason ? `읽지 못함 — ${row.failReason}` : '읽지 못함'
  const name = String(row.name ?? '').trim()
  const company = String(row.company ?? '').trim()
  if (!name && !company) return '읽지 못함'
  return [name, company].filter(Boolean).join(' · ')
}

/** 집계 한 줄 — 시안의 하단 바. */
export type ReviewTally = {
  approved: number; wait: number; skipped: number
  merged: number; dup: number; none: number; empty: number
  /** 읽지 못한 줄 (2026-12-03) — 하단에 **따로** 센다. */
  failed: number
}

export function tallyOf(states: readonly ReviewState[]): ReviewTally {
  const t: ReviewTally = {
    approved: 0, wait: 0, skipped: 0, merged: 0, dup: 0, none: 0, empty: 0, failed: 0,
  }
  for (const s of states) {
    if (s === 'approved') t.approved += 1
    else if (s === 'wait') t.wait += 1
    else if (s === 'skipped') t.skipped += 1
    else if (s === 'merged') t.merged += 1
    else if (s === 'dup') t.dup += 1
    else if (s === 'none') t.none += 1
    else if (s === 'failed') t.failed += 1
    else t.empty += 1
  }
  return t
}

/**
 * 하단 왼쪽 — 「승인 N · 대기 N · 버림 N · 없음 N · 합침 N」(2026-12-01).
 * **실패가 있으면 그 뒤에 붙는다**(2026-12-03) — 0 일 때는 적지 않는다(평소에는 없다).
 */
export function tallyLabel(t: ReviewTally): string {
  const base = `승인 ${t.approved} · 대기 ${t.wait} · 버림 ${t.skipped} · 없음 ${t.none + t.empty} · 합침 ${t.merged}`
  return t.failed > 0 ? `${base} · 실패 ${t.failed}` : base
}

/**
 * 한 장을 **버린다 / 되살린다** (2026-12-01).
 *
 * 묻지 않는다 — 버려도 줄은 그대로 남고(등록만 안 한다) 좌 목록에서 그 줄을 눌러
 * 되살릴 수 있다. 되돌리는 값이 싼 일에 확인을 걸면 손만 느려진다.
 * (묶음을 통째로 버리는 하단 링크는 **지우는 일**이라 그쪽은 여전히 묻는다.)
 */
export const DISCARD_ONE_LABEL = '버리기'
export const RESTORE_ONE_LABEL = '되살리기'

/** 하단 오른쪽 두 단추. */
export function approveAllLabel(wait: number): string {
  return `남은 ${wait}건 전부 승인`
}
export function registerLabel(approved: number): string {
  return `등록 (승인 ${approved}건)`
}

/**
 * 대기가 남은 채 등록할 때 **한 번만** 묻는다 (2026-11-30).
 *
 * 전에는 대기가 있으면 **막았다**. 그런데 막힌 사람이 할 수 있는 일은 「건너뛰기」를
 * 눌러 그 줄을 지우는 것뿐이었다 — 보지 않은 것을 지우게 만드는 셈이다. 이제 묻고
 * 넘어간다: 대기 줄은 **그대로 남아** 다음에 이어 볼 수 있다.
 */
export function registerQuestion(wait: number): string {
  return `대기 ${wait}건은 등록되지 않습니다. 계속할까요?`
}

/** 파일 이름을 기억해 두는 자리(브라우저). 표에는 적지 않는다. */
export const FILE_NAME_KEY = 'cards.import.fileName'

/** 묶음 → 파일 이름. 없으면 null. */
export function readFileName(batchId: string): string | null {
  try {
    const raw = window.localStorage.getItem(FILE_NAME_KEY)
    if (!raw) return null
    const map = JSON.parse(raw) as Record<string, string>
    return map[batchId] ?? null
  } catch {
    return null
  }
}

export function writeFileName(batchId: string, name: string): void {
  try {
    const raw = window.localStorage.getItem(FILE_NAME_KEY)
    const map = raw ? JSON.parse(raw) as Record<string, string> : {}
    map[batchId] = name
    window.localStorage.setItem(FILE_NAME_KEY, JSON.stringify(map))
  } catch {
    // 저장이 막혀 있어도 검토는 돌아간다 — 이름 대신 날짜만 보인다.
  }
}

/** 목록 위의 띠 글자. */
export function pendingBannerLabel(count: number): string {
  return `검토 대기 ${count}장`
}

/** 버리기 전에 묻는 말. */
export function discardQuestion(count: number): string {
  return `검토 대기 ${count}장을 버립니다. 읽은 글자가 사라지고 되돌릴 수 없습니다.`
}

// ── 이어 읽기는 없앴다 (2026-11-30) ──────────────────────────────────────
//   「다음 20쪽 읽기」·「나중에 이어서」와 그 글자들(nextChunk*)을 걷었다. 한 묶음을
//   한 번에 읽으므로 이어 갈 자리가 없다. 올린 파일은 여전히 서버에 올라가지 않으므로,
//   새로고침하면 이미지만 사라지고 **읽힌 글자는 남는다**(draft 로 담겨 있다).

/** 새로고침해서 올린 파일이 사라졌을 때 — 글자만 보며 검토한다. */
export const RELOAD_NOTICE =
  '올린 파일은 저장하지 않습니다 — 새로고침하면 쪽 이미지는 사라지고 읽힌 글자만 남습니다.'

// ── 면·합침 (2026-11-30 보정) ─────────────────────────────────────────────
/**
 * 한 **면**이 스스로 읽은 값.
 *
 * ── 왜 면마다 들고 있나 ────────────────────────────────────────────────
 *   합치기·분리가 **언제나** 되려면 「이 값이 어느 면에서 왔나」를 알아야 한다. 전에는
 *   서버가 뒷면을 앞 명함에 합쳐 버려서 그 자국이 남지 않았고, 그래서 한 번 합쳐진 것은
 *   풀 수 없었다(「다시 읽어야 합니다」). 이제 면마다 제 값을 들고 있으므로, 합침은
 *   **묶음 정보**일 뿐이고 분리는 그 묶음을 푸는 일이다.
 */
export type FaceRaw = Record<string, string>

/** 빈 값은 없는 것으로 본다. */
const has = (v: string | null | undefined): boolean => String(v ?? '').trim() !== ''
const norm = (v: string | null | undefined): string => String(v ?? '').trim().toLowerCase()
/** 전화번호는 숫자만 견준다(「010-1234-5678」과 「01012345678」은 같다). */
const digits = (v: string | null | undefined): string => String(v ?? '').replace(/[^\d]/g, '')
/** 이메일의 도메인. 없으면 빈 글자. */
export const emailDomain = (v: string | null | undefined): string => {
  const at = norm(v).split('@')
  return at.length === 2 ? at[1] : ''
}

// ── 이름은 어느 칸에 들어가나 (2026-12-01) ───────────────────────────────
/**
 * 그 글자가 **로마자뿐인가**.
 *
 * 한글·한자·가나가 하나라도 있으면 거짓이다. 사이에 끼는 점·하이픈·괄호·공백은
 * 글자로 세지 않는다(「Sin-Ae Kwon」·「ACCRETECH (KOREA)」는 로마자뿐이다).
 */
export function isLatinText(v: string | null | undefined): boolean {
  const t = String(v ?? '').trim()
  if (!t) return false
  if (/[가-힣ㄱ-ㅎㅏ-ㅣ\u3040-\u30ff\u3400-\u9fff]/.test(t)) return false
  return /[A-Za-z]/.test(t)
}

/**
 * 한 면을 **제 칸에** 놓는다 — 읽힌 이름이 로마자뿐이면 「영문 이름」이다.
 *
 * 왜 — 영문 면을 먼저 읽으면 「Sin-Ae Kwon」이 이름 칸에 박혔다. 그러면 목록에서도,
 * 나중에 한글 면을 합칠 때도 그 사람을 못 찾는다(이름 칸이 이미 차 있어 안 채워진다).
 * 회사도 같다.
 */
/**
 * ⚠ **영문 칸이 이미 차 있어도** 이름 칸에서 뺀다 (2026-12-03, 버그 4).
 *
 *   모델이 영문 면을 읽을 때 `name` 과 `name_en` 에 **같은 글자를 둘 다** 적는 일이 있다
 *   (「JD Kim」). 전에는 `!has(out.name_en)` 때문에 그 면의 name 이 그대로 남았고,
 *   아래 primaryFace 가 그 면을 주 면으로 골라 **한글 이름(김종덕)이 사라졌다**.
 *   로마자뿐인 글자는 어느 경우에도 이름 칸의 주인이 아니다.
 */
export function placeFace(face: FaceRaw): FaceRaw {
  const out: FaceRaw = { ...face }
  if (isLatinText(out.name)) {
    if (!has(out.name_en)) out.name_en = out.name
    delete out.name
  }
  if (isLatinText(out.company)) {
    if (!has(out.company_en)) out.company_en = out.company
    delete out.company
  }
  return out
}

/** 한글·한자·가나가 **하나라도** 있나 — 「김종덕」·「株式会社XYZ」는 참, 「JD Kim」은 거짓. */
export function hasCjkText(v: string | null | undefined): boolean {
  return /[가-힣ㄱ-ㅎㅏ-ㅣ\u3040-\u30ff\u3400-\u9fff]/.test(String(v ?? ''))
}

/**
 * 그 면에 **사람이 있나** — 이름이 한글이든 로마자든 있으면 그렇다.
 *
 * `isFaceless` 와 다르다. 그쪽은 **읽힌 날것**(name 칸)만 보므로 영문 면을 사람 없는
 * 면으로 센다. 면을 제 칸에 놓은 뒤(placeFace)에는 이 함수로 본다.
 */
export function hasPerson(f: FaceRaw): boolean {
  return has(f.name) || has(f.name_en)
}

/**
 * 여러 면 가운데 **주 면**(2026-12-03).
 *
 *   ① 한글 이름을 든 면 → ② 이름이라도 있는 면 → ③ 영문 이름이라도 있는 면 → ④ 첫 면.
 *
 * 전에는 ②뿐이었다(`placed.find(f => has(f.name))`). 그래서 영문 면이 name 칸을 쥐고
 * 있으면 그 면이 주인이 되어 한글 면의 이름·직급·부서가 버려졌다.
 */
export function primaryFace(placed: readonly FaceRaw[]): FaceRaw {
  return placed.find(f => hasCjkText(f.name))
    ?? placed.find(f => has(f.name))
    ?? placed.find(f => has(f.name_en))
    ?? placed[0] ?? {}
}

/** 사람이 읽는 칸 — 한 명함 안에서 **비라틴 면이 주인**인 칸들. */
const KO_FIELDS = ['name', 'position', 'department', 'company', 'address'] as const
/** 로마자 면에서 오는 칸. */
const EN_FIELDS = ['name_en', 'company_en'] as const
/** 연락할 길 — 두 면에 다 있으면 **주 면** 값을 쓴다(2026-12-03). */
const CONTACT_FIELDS = ['mobile', 'phone', 'fax', 'email', 'website'] as const

/**
 * 여러 면을 **한 명함으로** 합친다 — 받는 차례가 곧 **읽은 차례**(쪽 순서)다.
 *
 * ── 규칙 — **칸마다 다르다** (2026-12-03 보정) ─────────────────────────
 *   이름·직급·부서·회사·주소  **주 면**(한글 이름을 든 면)의 값. 비어 있으면 다른 면 값.
 *   영문 이름·영문 회사명      **로마자뿐인** 면의 값이 먼저다.
 *   전화·휴대폰·팩스·이메일·홈페이지  주 면 값이 있으면 그것, 없으면 다른 면 값.
 *   메모                      **주 면 값만**. 두 면의 메모를 이어 붙이지 않는다.
 *
 * 그래서 **면의 차례가 바뀌어도**(영문 면이 앞에 와도) 결과가 같다 — 분리했다 다시
 * 합쳐도 같은 자리에 같은 값이 선다.
 *
 * ⚠ 연락할 길이 「먼저 읽힌 값」에서 「주 면 값」으로 바뀌었다(2026-12-03). 회사 소개
 *   면이 앞에 오는 명함(KSTA)에서 **대표 메일 info@ 가 그 사람의 메일을 덮었다**.
 */
export function mergeCardFaces(faces: readonly FaceRaw[]): FaceRaw {
  const placed = faces.map(placeFace)
  /** 주 면 — 한글 이름을 든 면이 먼저다(primaryFace). */
  const main = primaryFace(placed)
  const out: FaceRaw = {}
  /** 그 칸의 **먼저 읽힌** 값. */
  const first = (key: string): string => {
    for (const f of placed) if (has(f[key])) return f[key]
    return ''
  }
  /** 주 면 값이 있으면 그것 — 없을 때만 다른 면 값. */
  const fromMain = (key: string): string => (has(main[key]) ? main[key] : first(key))
  // ① 사람이 읽는 칸 — 주 면이 주인이다.
  for (const k of KO_FIELDS) {
    const v = fromMain(k)
    if (has(v)) out[k] = v
  }
  // ② 영문 칸 — **로마자뿐인** 면의 값이 먼저다.
  for (const k of EN_FIELDS) {
    let v = ''
    for (const f of placed) {
      if (has(f[k]) && isLatinText(f[k])) { v = f[k]; break }
    }
    if (!has(v)) v = first(k)
    if (has(v)) out[k] = v
  }
  // ③ 연락할 길 — 둘 다 있으면 주 면 값(그 사람의 번호가 회사 대표 번호보다 낫다).
  for (const k of CONTACT_FIELDS) {
    const v = fromMain(k)
    if (has(v)) out[k] = v
  }
  // ④ 메모 — 주 면 값만.
  if (has(main.memo)) out.memo = main.memo
  // ⑤ 그 밖에 읽힌 칸이 있으면 떨어뜨리지 않는다(메모는 ④에서 끝냈다).
  for (const f of placed) {
    for (const [k, v] of Object.entries(f)) {
      if (k === 'memo') continue
      if (!has(out[k]) && has(v)) out[k] = v
    }
  }
  return out
}

/**
 * **두 면**을 한 명함으로 — 순수 함수 (2026-12-03).
 *
 * 차례는 **읽은 차례**(쪽 순서)로 주면 된다. 어느 면이 주인인지는 규칙이 가리므로
 * (primaryFace) `mergeFaces(a, b)` 와 `mergeFaces(b, a)` 는 **같은 값**이다.
 * 셋 이상이면 mergeCardFaces 를 쓴다.
 */
export function mergeFaces(a: FaceRaw, b: FaceRaw): FaceRaw {
  return mergeCardFaces([a, b])
}

/**
 * 두 줄을 합칠 때 **주인을 바꿔야 하나** (2026-12-03, 버그 3).
 *
 *   사람 없는 줄(5쪽)에 사람 있는 줄(6쪽 정두현)을 밀어 넣으면 결과가 「사람 없는 면 ·
 *   없음」이 되어 **그 사람이 목록에서 사라졌다**. 사람이 어느 쪽을 눌렀든, 사람이
 *   있는 면이 주인이 된다. 둘 다 있거나 둘 다 없으면 누른 그대로 둔다.
 */
export function shouldSwapOwner(child: FaceRaw, parent: FaceRaw): boolean {
  const c = placeFace(child)
  const p = placeFace(parent)
  return hasPerson(c) && !hasPerson(p)
}

/**
 * 합친 뒤 **주인 줄의 상태** — 사람 없던 줄에 사람이 들어오면 「대기」가 된다.
 * (사람이 승인할 수 있어야 한다. draft 가 없는 줄이면 승인할 때 세운다.)
 *
 * 화면의 줄 상태에는 **읽는 중**이 하나 더 있다(RowState) — 그 값도 그대로 돌려준다.
 */
export function stateAfterMerge<T extends string>(state: T, form: FaceRaw): T | 'wait' {
  if ((state === 'none' || state === 'empty') && hasPerson(form)) return 'wait'
  return state
}

/**
 * 이 줄을 **버릴 수 있나** (2026-12-03, 버그 1).
 *
 *   전에는 「대기」만 버릴 수 있었다. 그래서 사람 없는 면·빈 면·중복 줄에서 「버리기」를
 *   눌러도 **아무 일도 일어나지 않았다** — 눌리는 단추가 거짓말을 한 셈이다.
 *   버리기는 지우는 일이 아니라 「등록하지 않기로 표시」이므로 어느 줄에나 뜻이 있다.
 *
 * 뺀 것 — 읽는 중(reading)·이미 승인(approved)·이미 버림(skipped, 그쪽은 되살리기)·
 *         다른 줄에 합쳐진 면(merged, 그 줄은 주인 줄에 딸려 간다).
 */
export const DISCARDABLE: readonly ReviewState[] = ['wait', 'none', 'empty', 'dup', 'failed']

/** 상태는 글자로 받는다 — 화면에는 **읽는 중**이 하나 더 있다(그 값은 버릴 수 없다). */
export function canDiscard(state: string, merged: boolean): boolean {
  return !merged && (DISCARDABLE as readonly string[]).includes(state)
}

/**
 * **「사람 있음으로 바꾸기」** (2026-12-03, 버그 2 뒤풀이).
 *
 * 읽기가 「사람 없는 면」으로 잘못 가린 쪽에서, 사람이 그 판정을 뒤집는 길이다. 전에는
 * 오른쪽에 「고칠 수 없습니다」만 떠서 **고칠 길이 아예 없었다**. 누르면 빈 입력 폼이
 * 열리고(대기), 읽힌 값이 있으면 그대로 들고 있다.
 */
export const MAKE_PERSON_LABEL = '사람 있음으로 바꾸기'
export const MAKE_PERSON_NOTE = '이 쪽에 사람이 있다면 직접 적을 수 있습니다'

/** 그 상태에서 「사람 있음으로 바꾸기」가 뜨나 — 사람 없는 면·빈 면만. */
export function canMakePerson(state: string): boolean {
  return state === 'none' || state === 'empty'
}

/**
 * 두 면이 **한 사람인가** — 합치기 제안의 조건 (C-8).
 *
 *   이름이 같거나 · 이메일이 같거나 · 휴대폰이 같으면 같은 사람으로 **제안**한다.
 *
 * ⚠ 팩스·대표 전화는 **보지 않는다**. 같은 회사 사람끼리 늘 같은 값이라, 그것으로 묶으면
 *   남남인 두 사람이 한 명함이 된다(2026-11-30 지시).
 * ⚠ 제안일 뿐이다 — 칩을 눌러 언제든 분리한다.
 */
export function suggestMerge(a: FaceRaw, b: FaceRaw): boolean {
  if (has(a.name) && norm(a.name) === norm(b.name)) return true
  if (has(a.email) && norm(a.email) === norm(b.email)) return true
  if (digits(a.mobile).length >= 9 && digits(a.mobile) === digits(b.mobile)) return true
  return false
}

/** 사람이 없는 면인가 — 이름이 없으면 그렇다. */
export function isFaceless(f: FaceRaw): boolean {
  return !has(f.name)
}

/**
 * 사람 없는 면을 **앞 면의 뒷면으로 볼 것인가** (C-9).
 *
 * 버리지 않는다. 바로 앞 면과 회사명이 같거나 이메일 도메인이 같으면 그 명함의 다른
 * 면으로 **제안**한다. 아니면 「없음」으로 둔다 — 지우지는 않는다.
 */
/**
 * 이웃 **둘 다** 본다 (2026-12-01) — 사람 없는 면이 앞에 올 수도, 뒤에 올 수도 있다.
 * 돌려주는 것은 「누가 뒷면인가」다: 사람 없는 쪽이 뒷면이고, 사람 있는 쪽이 주인이다.
 */
export function suggestBackBetween(a: FaceRaw, b: FaceRaw): boolean {
  return suggestBack(a, b) || suggestBack(b, a)
}

export function suggestBack(prev: FaceRaw, cur: FaceRaw): boolean {
  if (!isFaceless(cur)) return false
  const sameCompany = has(prev.company) && companyNameKey(prev.company) === companyNameKey(cur.company)
  const d1 = emailDomain(prev.email)
  const d2 = emailDomain(cur.email)
  const sameDomain = d1 !== '' && d1 === d2
  const siteDomain = has(prev.website) && has(cur.website)
    && norm(prev.website).replace(/^https?:\/\//, '') === norm(cur.website).replace(/^https?:\/\//, '')
  return sameCompany || sameDomain || siteDomain
}

/**
 * 읽힌 회사명에 맞는 **기존 고객사**를 고른다 (C-10).
 *
 * 묶는 열쇠가 같거나 **한쪽이 다른 쪽을 품으면** 제안한다(「대진정밀」 ↔ 「대진정밀(주)
 * 화성공장」). 자동으로 바꾸지 않는다 — 「기존: ○○ ← 이걸로」 한 줄을 띄우고 사람이
 * 누를 때만 바뀐다. 같은 회사가 두 이름으로 갈리는 일을 막되, 다른 회사를 같다고
 * 단정하지는 않는다.
 */
export function suggestCompany(read: string | null | undefined, known: readonly string[]): string | null {
  const key = companyNameKey(read)
  if (key.length < 2) return null
  for (const name of known) {
    const k = companyNameKey(name)
    if (k.length < 2) continue
    if (k === key) return norm(name) === norm(read) ? null : name
  }
  for (const name of known) {
    const k = companyNameKey(name)
    if (k.length < 2) continue
    if (k.includes(key) || key.includes(k)) return name
  }
  return null
}

/** 제안 줄의 글자 — 「기존: ○○ ← 이걸로」. */
export function companySuggestLabel(name: string): string {
  return `기존: ${name} ← 이걸로`
}

// ── 읽기 실패 (2026-12-03, 255쪽 실측에서 드러난 것) ──────────────────────
/**
 * **읽지 못한 면이 「승인」으로 찍혔다.**
 *
 * ── 무엇이 일어났나 ────────────────────────────────────────────────────────
 *   255쪽 PDF 를 읽었더니 100쪽 즈음부터 「읽지 못함」이 수십 장 이어지고, 그 줄들이
 *   사람이 누른 적 없는데 **상태가 「승인」**이었다(승인 168 · 대기 46).
 *
 *   까닭은 검토 화면의 상태 판정 **마지막 한 줄**이었다 —
 *
 *       : p.reason === 'no_person' ? 'none'
 *         : 'approved'        // ← 아는 까닭이 아니면 전부 여기로 떨어졌다
 *
 *   읽기 실패의 까닭(api·parse·rate·too_big…)은 그 사다리에 없다. 그래서 **읽지도 못한
 *   면이 승인으로 세어졌고**, 하단 집계와 「등록 (승인 N건)」이 거짓을 말했다.
 *   (⚠ 실제로 **담기지는 않았다** — 그 쪽에는 draft 줄이 아예 없어 approve_all 이 집을
 *   것이 없다. 거짓말을 한 것은 숫자와 상태다.)
 *
 * ── 그래서 상태를 하나 더 둔다 ─────────────────────────────────────────────
 *   `failed` — **읽지 못했다.** 승인으로 갈 수 없고, 등록에 들지 않고, 하단에 따로 세고,
 *   「다시 읽기」가 그 줄만 다시 읽는다.
 */
export const FAIL_REASONS = [
  'no_key', 'no_file', 'too_big', 'bad_type', 'parse', 'api', 'save', 'schema',
  'rate', 'too_many',
  // 등록자·사업부를 정하지 못했다 (2026-12-03) — 팀이 없거나 세션이 끊겼다.
  'registrar',
] as const

/** 그 까닭이 **읽기 실패**인가 — 아는 까닭(중복·빈 면·합침·사람 없음)은 실패가 아니다. */
export function isFailReason(reason: string | null | undefined): boolean {
  return (FAIL_REASONS as readonly string[]).includes(String(reason ?? ''))
}

/**
 * **그 쪽은 어떤 상태인가** — 판정을 한 함수로 모은다 (2026-12-03).
 *
 * 전에는 검토 화면 안의 삼항 사다리였고, 그 끝이 `'approved'` 였다. 아는 까닭이 아니면
 * 전부 승인이 됐다 — 그 한 줄이 이번 버그다. 이제 **모르는 까닭은 실패**다.
 */
export function stateForPage(input: {
  /** 읽었나(모델 응답이 왔나). */
  read: boolean
  /** 검토 대기 줄이 있나(= 담겼고 아직 승인 전이다). */
  hasDraft: boolean
  /** 다른 쪽에 합쳐졌나. */
  merged: boolean
  /** 담지 못한 까닭(없으면 null). */
  reason: string | null | undefined
}): ReviewState | 'reading' {
  if (!input.read) return 'reading'
  if (input.hasDraft) return 'wait'
  if (input.merged) return 'merged'
  const r = String(input.reason ?? '')
  if (r === 'dup') return 'dup'
  if (r === 'empty') return 'empty'
  if (r === 'no_person') return 'none'
  if (r === 'orphan_back') return 'none'
  if (isFailReason(r)) return 'failed'
  // 까닭이 **아예 없으면** 승인된 줄이다(승인하면 draft 가 아니어서 목록에서 빠진다).
  if (r === '') return 'approved'
  // 모르는 까닭 — **승인이 아니다.** 새 까닭이 생기면 여기로 떨어져 눈에 보인다.
  return 'failed'
}

/** 사람이 **무엇을 해야 하나** — 까닭마다 한 마디. 우측 패널과 툴팁이 같은 글자를 쓴다. */
export const FAIL_HINT: Readonly<Record<string, string>> = {
  rate: '요청 한도 — 잠시 뒤 「다시 읽기」를 눌러 주세요',
  too_many: '한 번에 너무 많이 보냈습니다 — 다시 읽기',
  too_big: '파일이 너무 큽니다 — 그 쪽만 따로 올려 주세요',
  bad_type: '읽을 수 없는 형식입니다',
  parse: '글자를 읽지 못했습니다 — 다시 읽기',
  api: '읽기 오류 — 다시 읽기',
  save: '담는 중 오류 — 다시 읽기',
  no_key: 'OCR 설정이 없습니다 — 관리자에게 알려 주세요',
  no_file: '파일을 받지 못했습니다 — 다시 읽기',
  schema: '표 손질이 먼저 필요합니다',
  registrar: '등록자·사업부를 정하지 못했습니다 — 팀 지정을 확인해 주세요',
}

/** 그 줄에 뜨는 한 마디. 모르는 까닭이면 일반 문구. */
export function failHint(reason: string | null | undefined): string {
  return FAIL_HINT[String(reason ?? '')] ?? '읽지 못했습니다 — 다시 읽기'
}

/** 「다시 읽기」 단추. */
export const RETRY_ONE_LABEL = '다시 읽기'
/** 하단 — 「실패 12건 다시 읽기」. */
export function retryAllLabel(failed: number): string {
  return `실패 ${failed}건 다시 읽기`
}

/** 「승인 취소」 — 승인한 면을 대기로 되돌린다. */
export const UNAPPROVE_LABEL = '승인 취소'
/** 하단 — 「승인 전부 취소」. 되돌릴 수 있지만 수가 많아 한 번 묻는다. */
export const UNAPPROVE_ALL_LABEL = '승인 전부 취소'
export function unapproveAllQuestion(approved: number): string {
  return `승인한 ${approved}건을 모두 대기로 되돌립니다. 명함첩에서 빠집니다.`
}
/** 이미 승인한 면의 주 단추 글자 — 승인할 것이 없으므로 「다음」이다. */
export const NEXT_ONLY_LABEL = '다음'

// ── 머리줄 통합 · 칩 필터 (2026-12-03, V3) ───────────────────────────────
/**
 * 머리줄의 **상태 칩 여섯** — 누르면 좌 목록이 그 상태만 보인다.
 *
 * ── 왜 칩인가 ──────────────────────────────────────────────────────────────
 *   259쪽 묶음에서 실패가 106장 나왔을 때, 그 106장을 **찾는 길이 없었다**. 하단 바의
 *   집계는 수만 말하고 목록은 259줄을 쪽 순서로 늘어놓는다 — 실패만 보려면 끝까지
 *   굴려야 했다. 숫자를 **누를 수 있게** 하면 그 수가 곧 길이 된다.
 *
 * 차례는 사람이 보는 차례다 — 할 일(승인·대기·실패)이 앞, 결과(없음·버림·합침)가 뒤.
 */
export const CHIP_STATES = ['approved', 'wait', 'failed', 'none', 'skipped', 'merged'] as const
export type ChipState = (typeof CHIP_STATES)[number]

/** 그 칩이 세는 수 — 「없음」은 빈 면까지 함께 센다(하단 집계와 같은 규칙이었다). */
export function chipCount(t: ReviewTally, chip: ChipState): number {
  if (chip === 'none') return t.none + t.empty
  return t[chip]
}

/**
 * 그 줄이 **지금 칩**에 보이나 — 칩이 null 이면 전부 보인다.
 *
 * ⚠ 「읽는 중」은 **대기 칩**에 든다(집계가 그렇게 센다 — tally 를 만들 때 reading 을
 *   wait 로 바꾼다). 그래야 칩의 수와 목록 줄 수가 **같아진다**.
 * ⚠ 「없음」 칩은 빈 면도 받는다(chipCount 와 짝).
 */
export function matchesChip(state: ReviewState | 'reading', chip: ChipState | null): boolean {
  if (chip == null) return true
  const s = state === 'reading' ? 'wait' : state
  if (chip === 'none') return s === 'none' || s === 'empty'
  return s === chip
}

/**
 * 목록 줄의 **둘째 줄** — 직급 · 이메일. 없으면 **빈 글자**(줄 높이는 그대로 둔다).
 *
 * 실패한 줄은 그 자리에 **까닭**을 적는다 — 무엇을 해야 하는지가 그 줄에 보여야 한다.
 */
export function rowSubLabel(row: {
  state: ReviewState | 'reading'
  position?: string | null
  email?: string | null
  failReason?: string | null
}): string {
  if (row.state === 'failed') {
    return row.failReason ? `${row.failReason} — ${RETRY_ONE_LABEL}` : RETRY_ONE_LABEL
  }
  if (row.state === 'reading') return ''
  const parts = [String(row.position ?? '').trim(), String(row.email ?? '').trim()].filter(Boolean)
  return parts.join(' · ')
}

/** 목록 줄 높이 — **두 줄**이 들어간다(시안 40px). 값이 없어도 줄어들지 않는다. */
export const ROW_HEIGHT = 40

/**
 * 검토 화면을 **떠날 때** 묻는 말 (2026-12-03, V3).
 *
 * ── 왜 묻나 ────────────────────────────────────────────────────────────────
 *   「이어서」를 걷었다. 전에는 떠나도 draft 가 남아 다음에 이어 볼 수 있었는데, 그
 *   길이 **쌓이기만 했다** — 등록하지 않은 draft 가 묶음마다 남고, 명함첩 어디에도
 *   보이지 않으니 아무도 치우지 않는다. 이제 **떠나면 그 묶음은 사라진다.**
 *   사라지는 것을 말하지 않고 사라지게 두지는 않는다.
 */
export function leaveQuestion(pending: number): string {
  return `검토 중인 ${pending}건이 사라집니다. 나갈까요?`
}
export const LEAVE_CONFIRM_LABEL = '나가기'
export const LEAVE_CANCEL_LABEL = '검토 계속'

// ── 전부 승인 — 묶어 보내기와 진행 표시 (2026-12-03) ────────────────────────
//
// ── 왜 ───────────────────────────────────────────────────────────────────────
//   400건을 요청 **한 번**으로 승인했다. 라우트가 그 안에서 자국 400줄을 차례로 넣어
//   몇십 초가 걸렸고, 화면에는 **아무 표시가 없었다.** 그래서 100건씩 나눠 보내고
//   「승인 중 132 / 400」을 보여 준다 — 묶음마다 끝나므로 중간에 죽어도 앞은 남는다.
//
//   ⚠ 100 이라는 수는 `.in('card_id', ids)` 한 번이 넉넉히 받는 크기다(URL 길이).

/** 한 요청에 보내는 명함 수. */
export const APPROVE_CHUNK = 100

/** 번호를 100개씩 자른다. 빈 배열이면 묶음도 없다. */
export function chunkIds(ids: readonly number[], size = APPROVE_CHUNK): number[][] {
  const out: number[][] = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  return out
}

/** 몇 번 부르게 되나 — 하네스와 화면이 같은 식을 쓴다. */
export const chunkCount = (total: number, size = APPROVE_CHUNK) =>
  total <= 0 ? 0 : Math.ceil(total / size)

/**
 * 진행 창의 한 줄 — 「승인 중 132 / 400」. 끝나면 「400건 승인」.
 * 등록도 같은 창을 쓴다(말만 다르다).
 */
export type ProgressKind = 'approve' | 'register'
export const PROGRESS_TITLE: Readonly<Record<ProgressKind, string>> = {
  approve: '승인', register: '등록',
}
export function progressLabel(kind: ProgressKind, done: number, total: number): string {
  return `${PROGRESS_TITLE[kind]} 중 ${done} / ${total}`
}
export function progressDoneLabel(kind: ProgressKind, done: number): string {
  return `${done}건 ${PROGRESS_TITLE[kind]}`
}
/** 몇 건이 실패했다 — 창 안에서 다시 시도한다. */
export function progressFailLabel(failed: number): string {
  return `${failed}건 실패`
}
export const PROGRESS_RETRY_LABEL = '다시 시도'
export const PROGRESS_CLOSE_LABEL = '닫기'

/**
 * 「읽는 중」이 남아 있을 때 전부 승인을 누르면 — **대기분만** 승인하고 한 줄 알린다.
 * 읽는 중인 쪽은 아직 담기지도 않았다(승인할 줄이 없다).
 */
export function stillReadingNote(reading: number): string {
  return `읽는 중 ${reading}건은 끝난 뒤 다시 눌러 주세요`
}

/**
 * 보낸 번호들을 **상태로 가른다** — 두 번 와도 같아지는 규칙 그 자체 (2026-12-03).
 *
 *   approve  아직 검토 대기(draft) — 이번에 승인한다
 *   already  이미 승인(active) — **아무것도 하지 않는다**(끝난 것으로 센다)
 *   skipped  읽어 오지 못한 번호 — 내 것이 아니거나 지워졌다(조용히 빼고 수를 말한다)
 *
 * 라우트와 하네스가 **같은 함수**를 본다. 같은 요청을 두 번 보내면 두 번째는
 * approve 가 비고 already 가 그만큼 찬다 — 결과(승인된 줄)는 같다.
 */
export function splitForApprove(
  asked: readonly number[],
  rows: readonly { card_id: number; status?: string | null }[],
): { approve: number[]; already: number[]; skipped: number[] } {
  const byId = new Map(rows.map(r => [Number(r.card_id), String(r.status ?? '')]))
  const approve: number[] = []
  const already: number[] = []
  const skipped: number[] = []
  for (const id of asked) {
    const status = byId.get(Number(id))
    if (status === STATUS_DRAFT) approve.push(Number(id))
    else if (status === STATUS_ACTIVE) already.push(Number(id))
    else skipped.push(Number(id))
  }
  return { approve, already, skipped }
}

// ── 중복은 **그 주인의 명함첩 안에서만** (2026-12-03) ───────────────────────
//
// ── 왜 ───────────────────────────────────────────────────────────────────────
//   전에는 중복 판정에 범위가 없었다 — **누가 올렸든** 같은 사람이면 등록에서 빠졌다.
//   그런데 명함첩은 사람별 인맥 기록이다(lib/businessCardBulk.ts 의 canSeeCard —
//   「명함은 주인의 것이다」). 같은 전시회에서 둘이 같은 사람의 명함을 받는 일은
//   흔하고, 남이 가졌다는 까닭으로 내 기록에서 빠지면 그 기록은 틀린 것이다.
//
//   범위는 lib/cardDupScope.ts 가 정한다. 여기 있는 것은 **사람에게 보이는 글자**다.

/**
 * 중복 줄에 뜨는 한 줄 — 「내 명함첩에 이미 있음 — 홍길동 (2026-11-20 등록)」.
 * 이름을 모르면 이름 자리를 비우고, 날짜를 모르면 날짜를 적지 않는다.
 */
export function dupNote(name: string | null | undefined, at: string | null | undefined): string {
  const who = String(name ?? '').trim()
  const day = String(at ?? '').slice(0, 10)
  const tail = [who, day ? `${day} 등록` : ''].filter(Boolean).join(' · ')
  return tail ? `내 명함첩에 이미 있음 — ${tail}` : '내 명함첩에 이미 있음'
}

/** 중복이어도 등록하겠다 — 누르면 대기로 올라간다(기본은 빠짐). */
export const KEEP_ANYWAY_LABEL = '그래도 등록'
export const KEEP_ANYWAY_NOTE = '같은 사람이 내 명함첩에 있어도 한 장 더 남깁니다'

/**
 * 주인을 바꿨을 때 — **다시 세어야 하는 줄**인가.
 *
 * 중복이던 줄과, 중복이 아니어서 대기인 줄 **둘 다**다(주인을 바꾸면 양쪽으로 움직인다).
 * 사람이 「그래도 등록」을 누른 쪽은 빼 둔다 — 그 결정을 다시 뒤집지 않는다.
 * 합쳐진 면·승인한 면·버린 면·실패한 면은 중복과 관계가 없다.
 */
export function needsDupRecheck(state: ReviewState | 'reading'): boolean {
  return state === 'dup' || state === 'wait'
}

/**
 * ── **기다리는 중** — 요청이 몰려 차례를 기다린다 (2026-12-03) ─────────────
 *
 * 429(우리 비용 턱 또는 조직 속도 한도)·529(모델이 바쁘다)를 만나면 그 쪽은 실패가
 * 아니라 **대기**다(lib/cardBulkRead.ts 의 사다리 — 2·4·8·16·30초, 열 번·누적 3분).
 * 아무 표시 없이 멎어 있으면 사람이 멈춘 줄 알고 새로 올리므로 그 줄에 적어 준다.
 */
export const WAITING_LABEL = '잠시 대기 중'
export function waitingLabel(attempt: number, seconds: number): string {
  const sec = Math.max(1, Math.round(seconds))
  return attempt > 1
    ? `${WAITING_LABEL} — ${sec}초 뒤 다시 (${attempt}번째)`
    : `${WAITING_LABEL} — ${sec}초 뒤 다시`
}
