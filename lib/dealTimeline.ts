/**
 * 포캐스트 **한 건의 흐름** — 흩어진 다섯 곳을 한 줄씩으로 합친다 (2026-11-30).
 *
 * ── 왜 ──────────────────────────────────────────────────────────────────────
 *   「이 건이 어디까지 왔나」를 알려면 지금까지는 네 화면을 돌아야 했다:
 *     활동은 영업활동 목록에, 견적은 견적 화면에, 단계는 끝난 건 표의 요약 글자에,
 *     할 일은 홈에. 상세 모달의 오른쪽이 그 다섯을 **한 자리에 시간순**으로 세운다.
 *
 * ── 어디서 오나 ─────────────────────────────────────────────────────────────
 *   활동   sales_activities (opportunity_id 로 걸린 것)
 *   견적   quotes (opportunity_id 로 걸린 것)
 *   단계   opportunity_stage_history (표가 없으면 빈 배열 — 줄이 없을 뿐 나머지는 선다)
 *   할 일  tasks (ref_type 'forecast' · ref_id = 이 건)
 *   생성·종료  sales_opportunities 그 줄 자신(created_at · closed_at)
 *
 * 순수 함수다 — DB 도 브라우저도 모른다. 읽어 오는 일은 부르는 쪽이 한다.
 */

import type { StageHistoryRow } from '@/lib/opportunityStageHistory'
import { CHART_COLORS } from '@/lib/categoryColors'
import { TEXT_DISABLED } from '@/lib/textTokens'
import { dealAuthorId, type DealAuthorKind } from '@/lib/timelineAuthor'

/** 줄의 종류. 점 색이 이것으로 갈린다. */
export type DealTimelineKind = 'activity' | 'quote' | 'task' | 'stage' | 'lost' | 'life'

/**
 * 종류별 점 색 — **값을 여기서 적지 않는다.** 전부 이미 있는 상수에서 고른다:
 * 점 색은 `CHART_COLORS`(활동 현황 dot 과 같은 값 — lib/categoryColors.ts 가 「새 색을
 * 만들지 않고 여기서 고른다」고 적어 둔 그 자리다)와 `TEXT_DISABLED`(흐림)뿐이다.
 *
 *   활동 파랑(액센트) · 견적 초록(활성) · 할 일 주황(잠재) · 단계 회색(흐림) · 실주 빨강(이탈)
 *
 * 생성·종료(life)는 **단계와 같은 회색**이다 — 그 건의 일생을 적는 줄이라 묶음이 같다.
 * 다만 **실주만 빨강**으로 따로 센다(끝난 까닭이 한눈에 보여야 한다).
 */
export const TIMELINE_DOT: Record<DealTimelineKind, string> = {
  activity: CHART_COLORS.blue,
  quote: CHART_COLORS.green,
  task: CHART_COLORS.amber,
  stage: TEXT_DISABLED,
  lost: CHART_COLORS.rose,
  // 「생성」은 **초록**이다(2026-11-30) — 이 건이 태어난 자리라 흐름의 시작이 보여야
  // 한다. 흐림으로 두면 맨 아래에서 묻혔다. 점과 글자가 같은 값을 쓴다.
  life: CHART_COLORS.green,
}

/** 종류 칸에 적는 글자. */
export const TIMELINE_LABEL: Record<DealTimelineKind, string> = {
  activity: '활동',
  quote: '견적',
  task: '할 일',
  stage: '단계',
  lost: '실주',
  life: '생성',
}

export type DealTimelineRow = {
  /** 목록 열쇠 — 출처가 달라도 겹치지 않게 접두를 붙인다. */
  key: string
  kind: DealTimelineKind
  /** 종류 칸(왼쪽). 기본은 TIMELINE_LABEL 이지만 줄마다 덮어쓸 수 있다(「종료」·「수주」). */
  label: string
  /** 제목 또는 번호. */
  title: string
  /** 작성자. 모르면 빈 글자 — 칸을 비운다(「-」를 적지 않는다). */
  who: string
  /** 'YYYY-MM-DD'. */
  date: string
  /** 한 줄 내용. 줄바꿈은 가운뎃점으로 눕힌다 — 한 줄에 서야 한다. */
  body: string
  /** 차례를 매기는 값(ISO). 화면에는 쓰지 않는다. */
  at: string
}

// ── 작은 손들 ───────────────────────────────────────────────────────────────

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v))
/** 'YYYY-MM-DD'. 날짜만 있는 값도, ISO 도 받는다. */
const day = (v: unknown): string => str(v).slice(0, 10)
/**
 * 차례를 매길 ISO. 날짜만 있는 값('2026-11-30')은 **그 날의 끝**으로 본다 —
 * 같은 날의 시각이 있는 줄(활동·단계)보다 뒤에 서야 「그날 무엇이 먼저였나」가
 * 뒤집히지 않는다. 활동은 날짜만 들고 있고 단계는 시각까지 있기 때문이다.
 */
const sortAt = (v: unknown, fallback: unknown = ''): string => {
  const s = str(v) || str(fallback)
  if (!s) return ''
  return s.length <= 10 ? `${s}T23:59:59` : s
}
/** 한 줄로 눕힌다 — 긴 글은 모달이 말줄임한다. */
const oneLine = (v: unknown, max = 200): string => {
  const s = str(v).split(/\r?\n/).map(x => x.trim()).filter(Boolean).join(' · ')
  return s.length > max ? `${s.slice(0, max)}…` : s
}

// ── 들어오는 모양 ───────────────────────────────────────────────────────────
//
// 화면의 타입을 그대로 받지 않는다 — 이 파일이 components/ 를 모르게 두려고 **쓰는 칸만**
// 적는다. 넘기는 쪽은 그 타입 그대로 넘겨도 맞는다(칸이 더 많은 것은 상관없다).

export type TimelineActivity = {
  activity_id: number
  activity_date: string | null
  activity_type: string
  content: string | null
  engineer_id: number | null
  created_at?: string | null
}

export type TimelineQuote = {
  quote_id: number
  quote_number: string | null
  quote_date?: string | null
  total_supply?: number | null
  status?: string | null
  engineer_id?: number | null
  created_at?: string | null
}

export type TimelineTask = {
  task_id: number
  title: string
  due_date: string | null
  done_at: string | null
  created_by?: number | null
  engineer_id?: number | null
  memo?: string | null
  created_at?: string | null
}

export type TimelineDeal = {
  opportunity_id: number
  title: string
  stage: string
  created_at: string
  closed_at: string | null
  lost_reason?: string | null
  lost_note?: string | null
  competitor?: string | null
  lost_at?: string | null
  engineer_id?: number | null
}

export type BuildInput = {
  deal: TimelineDeal
  activities: readonly TimelineActivity[]
  quotes: readonly TimelineQuote[]
  stages: readonly StageHistoryRow[]
  tasks: readonly TimelineTask[]
  /** 번호 → 이름. 모르면 빈 글자를 돌려준다. */
  nameOf: (engineerId: number | null | undefined) => string
  /** 금액을 적는 법(「4억 9,040만」). 주지 않으면 금액을 적지 않는다. */
  amountText?: (n: number | null | undefined) => string
}

/**
 * 다섯 곳을 합쳐 **최신이 위**인 한 벌로 돌려준다.
 *
 * 같은 시각이면 **종류 차례**로 가른다(생성이 맨 아래, 종료가 맨 위에 오게) — 그러지
 * 않으면 같은 날 만들고 바로 옮긴 건에서 「단계」가 「생성」보다 아래로 내려간다.
 */
export function buildDealTimeline(input: BuildInput): DealTimelineRow[] {
  const { deal, nameOf } = input
  const amount = input.amountText ?? (() => '')
  const rows: DealTimelineRow[] = []
  /**
   * 그 줄을 쓴 사람 — **어느 칸을 보는지는 lib/timelineAuthor.ts 의 표가 정한다**
   * (2026-12-02). 표마다 칸 이름이 달라(engineer_id · created_by · changed_by) 화면마다
   * 따로 적다 보면 적지 않은 종류가 빈 칸으로 선다. 못 찾으면 **빈 글자**다.
   */
  const whoOf = (kind: DealAuthorKind, row: unknown): string => {
    const id = dealAuthorId(kind, row as Record<string, unknown>)
    return id == null ? '' : nameOf(id)
  }

  // ① 생성 — 늘 한 줄. 이 건의 시작이다.
  rows.push({
    key: `life:new:${deal.opportunity_id}`,
    kind: 'life',
    label: '생성',
    title: str(deal.title),
    who: whoOf('life', deal),
    date: day(deal.created_at),
    body: '포캐스트를 만들었습니다',
    at: sortAt(deal.created_at),
  })

  // ② 단계 — 옮긴 줄만. 만든 때의 첫 줄은 ① 과 겹치므로 from 이 없는 줄은 뺀다.
  for (const s of input.stages) {
    const to = str(s.to_stage)
    const from = str(s.from_stage)
    if (!to || !from || from === to) continue
    rows.push({
      key: `stage:${s.opportunity_id}:${s.changed_at}:${to}`,
      kind: 'stage',
      label: '단계',
      title: `${from} → ${to}`,
      who: whoOf('stage', s),
      date: day(s.changed_at),
      body: '',
      at: sortAt(s.changed_at),
    })
  }

  // ③ 활동
  for (const a of input.activities) {
    rows.push({
      key: `act:${a.activity_id}`,
      kind: 'activity',
      label: '활동',
      title: str(a.activity_type) || '활동',
      who: whoOf('activity', a),
      date: day(a.activity_date ?? a.created_at),
      body: oneLine(a.content),
      at: sortAt(a.activity_date, a.created_at),
    })
  }

  // ④ 견적 — 번호가 제목이고, 상태와 금액이 내용이다.
  for (const q of input.quotes) {
    const money = amount(q.total_supply)
    rows.push({
      key: `quote:${q.quote_id}`,
      kind: 'quote',
      label: '견적',
      title: str(q.quote_number) || `#${q.quote_id}`,
      who: whoOf('quote', q),
      date: day(q.quote_date ?? q.created_at),
      body: [str(q.status), money].filter(Boolean).join(' · '),
      at: sortAt(q.quote_date, q.created_at),
    })
  }

  // ⑤ 할 일 — **끝낸 줄은 끝낸 날**에, 남은 줄은 담은 날에 선다.
  //    기한은 내용 칸이 말한다(「기한 12/5」) — 날짜 칸이 둘이면 어느 것이 그 줄의
  //    시각인지 읽는 사람이 매번 맞춰 봐야 한다.
  for (const t of input.tasks) {
    const done = str(t.done_at)
    const due = day(t.due_date)
    rows.push({
      key: `task:${t.task_id}`,
      kind: 'task',
      label: '할 일',
      title: str(t.title),
      who: whoOf('task', t),
      date: day(done || t.created_at || t.due_date),
      body: [done ? '끝냄' : '남음', due ? `기한 ${due}` : '', oneLine(t.memo, 60)].filter(Boolean).join(' · '),
      at: sortAt(done || t.created_at || t.due_date),
    })
  }

  // ⑥ 종료 — 닫힌 건만. 실주는 **빨강**으로 따로 센다.
  if (deal.closed_at) {
    const lost = deal.stage === '실주'
    const why = [str(deal.lost_reason), str(deal.competitor), oneLine(deal.lost_note, 80)].filter(Boolean).join(' · ')
    rows.push({
      key: `life:closed:${deal.opportunity_id}`,
      kind: lost ? 'lost' : 'life',
      label: lost ? '실주' : '종료',
      title: lost ? '실주 처리' : `${str(deal.stage) || '종료'}로 닫음`,
      who: whoOf(lost ? 'lost' : 'life', deal),
      date: day(deal.lost_at || deal.closed_at),
      body: why,
      at: sortAt(deal.lost_at || deal.closed_at),
    })
  }

  /** 같은 시각일 때의 차례 — 숫자가 클수록 위다. */
  const rank: Record<DealTimelineKind, number> = {
    lost: 5, life: 0, stage: 4, quote: 3, activity: 2, task: 1,
  }
  // 종료(life)는 맨 위여야 하고 생성(life)은 맨 아래여야 한다 — 둘 다 life 라 라벨로 가른다.
  const rankOf = (r: DealTimelineRow) => (r.label === '종료' ? 6 : r.label === '생성' ? 0 : rank[r.kind])

  return rows.sort((a, b) => (a.at === b.at ? rankOf(b) - rankOf(a) : b.at.localeCompare(a.at)))
}
