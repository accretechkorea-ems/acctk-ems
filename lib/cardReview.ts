/**
 * 명함 **검토 대기**의 규칙 한 곳 (2026-11-25).
 *
 * 여러 장 등록이 읽은 줄은 바로 명함첩에 들어가지 않는다. `status='draft'` 로 담기고,
 * 담당자가 쪽 이미지와 대조해 **승인**해야 `active` 가 된다. 목록·검색·엑셀·중복 판정은
 * active 만 본다.
 *
 * 화면(검토 페이지)·라우트·하네스가 같은 값을 쓴다. 서버 전용 코드는 넣지 않는다.
 */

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
  /** 건너뛰었다(그 draft 를 지웠다). */
  | 'skipped'
  /** 앞 명함에 합쳐진 면. */
  | 'merged'
  /** 이미 있는 명함과 같다. */
  | 'dup'
  /** 사람이 없는 면(광고·뒷면). */
  | 'none'
  /** 빈 면. */
  | 'empty'

/** 뱃지 글자 — 시안 그대로. */
export const REVIEW_LABEL: Record<ReviewState, string> = {
  wait: '대기', approved: '승인', skipped: '건너뜀',
  merged: '합침', dup: '중복', none: '없음', empty: '빈 면',
}

/** 사람이 손볼 수 있는 줄인가 — 대기만 승인·건너뛰기를 할 수 있다. */
export const isPending = (s: ReviewState) => s === 'wait'

/**
 * 한 번에 올릴 수 있는 쪽 수 (2026-11-30, V2).
 *
 * 전에는 **20쪽씩 끊어 읽고** 「다음 20쪽 읽기」로 이어 갔다. 그 길은 쓰는 사람에게
 * 세 가지를 떠넘겼다 — 어디까지 읽었는지 외우기, 창을 떠나지 않기(메모리에만 있다),
 * 그리고 이어 읽기를 누를 때마다 기다리기. 이제 **한 묶음을 전부 읽는다**. 대신
 * 묶음이 너무 크면 **올리기 전에 거절한다** — 40쪽이면 읽는 데 2분 남짓이고,
 * 그보다 길면 중간에 창을 닫을 일이 생긴다.
 */
export const MAX_PDF_PAGES = 40

/** 쪽이 너무 많을 때 — **올리기 전에** 띄운다(읽지 않으므로 돈도 들지 않는다). */
export function tooManyPagesMessage(pages: number): string {
  return `${pages}쪽입니다 — ${MAX_PDF_PAGES}쪽 이하로 나눠서 올려 주세요`
}

/** 읽는 동안 좌 목록 머리에 서는 글자. 읽힌 줄은 **그때그때 검토할 수 있다**. */
export function readingLabel(done: number, total: number): string {
  return `읽는 중 ${done}/${total}`
}

/** 좌 목록 머리의 요약 — 「40쪽 · 명함 15장 · 승인 0 · 대기 15」. */
export function listSummary(x: { pages: number; cards: number; approved: number; wait: number }): string {
  return `${x.pages}쪽 · 명함 ${x.cards}장 · 승인 ${x.approved} · 대기 ${x.wait}`
}

/** 합쳐진 명함 한 줄의 쪽 칩 — 「3·4」. 누르면 분리한다. */
export function mergeChipLabel(pages: readonly number[]): string {
  return pages.map(p => String(p + 1)).join('·')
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
}): string {
  if (row.state === 'merged') {
    // **합쳐 들어간 쪽 번호**를 적는다(2026-11-25 3차) — 「뒷면」이라는 말은 걷었다.
    // 앞뒷면만 합치는 것이 아니라, 몇 쪽 떨어진 같은 사람의 면도 합친다.
    return row.mergedInto != null ? `↳ ${pageLabel(row.mergedInto)}에 합침` : '↳ 앞면에 합침'
  }
  if (row.state === 'none') return '사람 없는 면'
  if (row.state === 'empty') return '빈 면'
  const name = String(row.name ?? '').trim()
  const company = String(row.company ?? '').trim()
  if (!name && !company) return '읽지 못함'
  return [name, company].filter(Boolean).join(' · ')
}

/** 집계 한 줄 — 시안의 하단 바. */
export type ReviewTally = {
  approved: number; wait: number; skipped: number
  merged: number; dup: number; none: number; empty: number
}

export function tallyOf(states: readonly ReviewState[]): ReviewTally {
  const t: ReviewTally = { approved: 0, wait: 0, skipped: 0, merged: 0, dup: 0, none: 0, empty: 0 }
  for (const s of states) {
    if (s === 'approved') t.approved += 1
    else if (s === 'wait') t.wait += 1
    else if (s === 'skipped') t.skipped += 1
    else if (s === 'merged') t.merged += 1
    else if (s === 'dup') t.dup += 1
    else if (s === 'none') t.none += 1
    else t.empty += 1
  }
  return t
}

/** 하단 왼쪽 — 「승인 N · 대기 N · 없음 N · 합침 N」(2026-11-30 V2). */
export function tallyLabel(t: ReviewTally): string {
  return `승인 ${t.approved} · 대기 ${t.wait} · 없음 ${t.none + t.empty} · 합침 ${t.merged}`
}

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
