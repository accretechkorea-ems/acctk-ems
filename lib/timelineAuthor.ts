/**
 * 활동 이력의 **작성자 칸 — 종류별 매핑 표 한 곳** (2026-12-02).
 *
 * ── 왜 한 곳인가 ─────────────────────────────────────────────────────────
 *   활동 이력은 여덟 군데에서 온다(서비스·견적·영업·홀딩·포캐스트·의뢰·리드·사건).
 *   표마다 작성자를 적는 칸 이름이 다르다 — `engineer_id` · `created_by` ·
 *   `actor_engineer_id` · `requested_by`. 그래서 화면마다 「이 종류는 어느 칸?」을
 *   따로 적었고, 적지 않은 종류는 **작성자 칸이 빈 채로** 섰다(의뢰서 줄·사건 줄).
 *
 *   세 화면이 같은 표를 본다 —
 *     · 사업장 상세 활동 이력(components/customer/ActivityTimeline.tsx)
 *     · 회사 타임라인(hooks/useCompanyTimeline.ts 가 읽어 온 줄)
 *     · 포캐스트 상세 모달 타임라인(lib/dealTimeline.ts)
 *
 * ── 없으면 비운다 ────────────────────────────────────────────────────────
 *   정말 아무 칸도 없으면 **빈 글자**다. 「—」를 적지 않는다 — 빈 칸은 「모른다」지만
 *   「—」는 「없다」로 읽힌다(옛 줄은 그 칸이 없었을 뿐 사람이 없던 것이 아니다).
 *
 * 순수 모듈이다 — 조회도 화면도 모른다(하네스가 그대로 돌린다).
 */

/** 활동 이력 줄의 종류. lib/timelineFilter.ts 의 TIMELINE_KINDS 와 같은 이름이다. */
export type TimelineKind =
  | '서비스' | '견적' | '영업' | '홀딩' | '포캐스트' | '의뢰' | '리드' | '사건' | '변경'

/**
 * 종류 → **작성자를 담은 칸**, 먼저 적은 것이 이긴다.
 *
 * 조인해 온 사람(`engineers`)이 있으면 그쪽을 쓰고, 없으면 번호 칸을 읽어 이름을 찾는다.
 * 번호 칸을 여럿 적은 종류가 있다 — 할 일·의뢰서처럼 「만든 사람」과 「시킨 사람」이
 * 따로 있는 표다(먼저 적은 쪽이 그 줄을 쓴 사람이다).
 */
export const TIMELINE_AUTHOR_FIELDS: Readonly<Record<TimelineKind, readonly string[]>> = {
  // 방문 엔지니어 — 여러 명일 수 있어 조인(service_engineers)으로 받는다.
  '서비스': ['engineer_id'],
  '견적': ['engineer_id', 'created_by'],
  '영업': ['engineer_id', 'created_by'],
  '홀딩': ['engineer_id', 'created_by'],
  '포캐스트': ['engineer_id', 'created_by'],
  // 의뢰서 — 만든 사람이 작성자다. 시킨 사람(requested_by)이 따로 있는 표도 있다.
  '의뢰': ['created_by', 'requested_by', 'engineer_id'],
  // 리드·사건은 사건 로그에서 온다 — 그 일을 한 사람이 actor 다.
  '리드': ['actor_engineer_id', 'created_by'],
  '사건': ['actor_engineer_id', 'created_by'],
  '변경': ['actor_engineer_id', 'created_by'],
}

/** 그 줄의 작성자 번호 — 표에 적어 둔 칸을 차례로 본다. 없으면 null. */
export function authorIdOf(kind: TimelineKind, row: Record<string, unknown> | null | undefined): number | null {
  if (!row) return null
  for (const f of TIMELINE_AUTHOR_FIELDS[kind] ?? []) {
    const n = Number(row[f] ?? 0)
    if (Number.isInteger(n) && n > 0) return n
  }
  return null
}

/** 「이름 직급」 — 직급이 없으면 이름만. 사람이 없으면 빈 글자. */
export function personLabelOf(p: { name?: string | null; position?: string | null } | null | undefined): string {
  if (!p) return ''
  return [String(p.name ?? '').trim(), String(p.position ?? '').trim()].filter(Boolean).join(' ')
}

/**
 * 그 줄에 적을 작성자 글자.
 *
 * `joined` 는 조회가 함께 끌어온 사람이다(있으면 그쪽이 정본 — 그때의 이름이다).
 * 없으면 번호로 지금 이름을 찾는다. 둘 다 없으면 **빈 글자**다.
 */
export function timelineAuthor(
  kind: TimelineKind,
  row: Record<string, unknown> | null | undefined,
  nameOf: (id: number) => string,
  joined?: { name?: string | null; position?: string | null } | null,
): string {
  const fromJoin = personLabelOf(joined)
  if (fromJoin) return fromJoin
  const id = authorIdOf(kind, row)
  return id == null ? '' : nameOf(id)
}

/**
 * 포캐스트 상세 모달 타임라인의 종류 — 그 화면은 이름이 다르다(lib/dealTimeline.ts).
 * 표를 **두 벌로 적지 않는다**: 이름만 다르고 규칙은 같으므로 여기 나란히 둔다.
 */
export type DealAuthorKind = 'activity' | 'quote' | 'task' | 'stage' | 'lost' | 'life'

export const DEAL_AUTHOR_FIELDS: Readonly<Record<DealAuthorKind, readonly string[]>> = {
  // 생성·종료 — 그 건의 담당이 쓴 줄이다.
  life: ['engineer_id', 'created_by'],
  lost: ['engineer_id', 'created_by'],
  // 단계를 옮긴 사람은 그 이력 줄이 들고 있다.
  stage: ['changed_by', 'actor_engineer_id'],
  activity: ['engineer_id', 'created_by'],
  quote: ['engineer_id', 'created_by'],
  // 할 일 — **담은 사람**이 먼저다(시킨 사람이 따로 적힐 수 있다).
  task: ['created_by', 'engineer_id'],
}

/** 그 줄의 작성자 번호(포캐스트 타임라인). 없으면 null. */
export function dealAuthorId(
  kind: DealAuthorKind,
  row: Record<string, unknown> | null | undefined,
): number | null {
  if (!row) return null
  for (const f of DEAL_AUTHOR_FIELDS[kind] ?? []) {
    const n = Number(row[f] ?? 0)
    if (Number.isInteger(n) && n > 0) return n
  }
  return null
}

/** 퇴사한 사람은 이름 뒤에 적어 둔다 — 옛 기록의 이름이 지금 사람과 섞이지 않게. */
export const RESIGNED_SUFFIX = '(퇴사)'

/** 「홍길동 책임 (퇴사)」. 퇴사가 아니면 이름 그대로. */
export function withResigned(label: string, resigned: boolean): string {
  if (!label) return ''
  return resigned ? `${label} ${RESIGNED_SUFFIX}` : label
}
