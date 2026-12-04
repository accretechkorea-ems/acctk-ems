/**
 * **분석 탭 — 무엇을 묻고, 무엇으로 답하나** (2026-12-04, 야간 7부-2 [5]).
 *
 * ── 왜 탭을 가르나 ──────────────────────────────────────────────────────────
 *   실적 현황은 「목표 대비 얼마나 했나」를 본다 — 숫자 여섯 칸과 막대 두 단이다.
 *   「**왜** 그렇게 됐나」는 다른 물음이고, 같은 화면에 섞으면 둘 다 흐려진다.
 *   필터(기간·팀)는 **그대로 쓴다** — 보는 범위가 다르면 두 탭의 수가 어긋난다.
 *
 * ── 한 페이지 스크롤인 까닭 ─────────────────────────────────────────────────
 *   물음이 다섯 묶음인데 탭을 다섯 개로 또 나누면 「어디에 뭐가 있더라」가 된다.
 *   한 장으로 늘어놓고 **구역 점프 링크 한 줄**을 위에 둔다.
 *
 * ── ⚠ 비어 있는 카드를 **지우지 않는 까닭** ─────────────────────────────────
 *   실주 사유는 입력률 0.8%(2/238), 경쟁사는 0% 였다(1부 조사). 그 카드를 숨기면
 *   「우리는 그걸 안 본다」가 되고, 영영 안 찬다. 자리를 두고 **왜 비었는지**와
 *   **언제부터 차는지**를 그 자리에서 말한다 — 12-04 부터 실주 사유는 필수다
 *   (lib/lostReasonPolicy.ts).
 *
 * 순수 함수만 둔다(화면·DB 를 모른다) — scripts/sales-analytics-check.js 가 그대로 돌린다.
 */

// ─────────────────────────────────────────────────────────────────────────────
// 구역과 카드 — **등록표 하나**
//
//   카드를 화면 안에 적어 두면 「지금 분석 탭에 무엇이 있나」를 아무도 셀 수 없다.
//   여기 한 벌로 두고 화면은 이 표를 그린다. 하네스도 이 표를 센다.
// ─────────────────────────────────────────────────────────────────────────────

export const ANALYTICS_SECTIONS = [
  { id: 'mix', title: '구성', hint: '무엇을 팔았나' },
  { id: 'profit', title: '이익', hint: '얼마나 남았나' },
  { id: 'pipeline', title: '파이프라인', hint: '어디에서 막히나' },
  { id: 'lost', title: '실주', hint: '왜 졌나' },
  { id: 'service', title: '서비스 · 장비', hint: '판 뒤에 무엇이 도나' },
] as const

export type SectionId = (typeof ANALYTICS_SECTIONS)[number]['id']

/**
 * 카드의 자료 상태 — **셋뿐이다.**
 *
 *   ready      그릴 수 있다. 자료가 다 있다.
 *   collecting 칸은 있는데 **사람이 아직 안 적었다**. 적힌 줄이 있으면 **그린다** —
 *              한 줄도 없을 때만 「자료 쌓이는 중」이다(2026-12-04 [5]-2). 끝까지
 *              빈 상태로 두면, 처음 적은 사람이 「적어도 안 보이네」를 보고 그만둔다.
 *   later      이 절에서 **읽지 않는 자료**다. 없는 수를 지어내지 않는다.
 *
 * ⚠ `collecting` 과 `later` 를 한 글자로 뭉개지 않는다. 앞은 **입력을 기다리는** 것이고
 *   뒤는 **우리가 아직 안 만든** 것이다 — 받는 사람이 할 일이 다르다.
 */
export type CardStatus = 'ready' | 'collecting' | 'later'

export type AnalyticsCard = {
  id: string
  section: SectionId
  title: string
  /** 그 카드가 묻는 말 한 줄. 제목만으로는 무엇을 세는지 모른다. */
  ask: string
  status: CardStatus
  /** `later` 인 카드가 **무엇을 더 읽어야** 서는지. 솔직하게 적는다. */
  needs?: string
}

/**
 * 스물둘 — 지시의 목록 그대로다(구성 7 · 이익 3 · 파이프라인 4 · 실주 4 · 서비스 4).
 *
 * ⚠ 상태는 **지금 이 순간의 사실**이다. 절이 하나 끝날 때마다 `later` 가 `ready` 로
 *   바뀐다. 「다 됐다」고 적어 두고 빈 카드를 내보내는 쪽이 훨씬 나쁘다.
 */
export const ANALYTICS_CARDS: readonly AnalyticsCard[] = [
  // ── 구성 — 「무엇을 팔았나」 ───────────────────────────────────────────────
  { id: 'mix-category', section: 'mix', title: '분류별 수주', ask: '어느 분류가 수주를 끌었나', status: 'ready' },
  { id: 'mix-form', section: 'mix', title: '양식별 수주', ask: '20 견적서와 일반 견적서의 몫', status: 'ready' },
  { id: 'mix-pareto', section: 'mix', title: '20 / 80', ask: '상위 20% 고객이 매출의 몇 %인가', status: 'ready' },
  { id: 'mix-channel', section: 'mix', title: '대리점 vs 직판', ask: '어느 길로 더 파는가', status: 'ready' },
  { id: 'mix-customer', section: 'mix', title: '고객 Top 10', ask: '누가 가장 많이 샀나', status: 'ready' },
  {
    id: 'mix-lineup', section: 'mix', title: '라인업별 수주', ask: '어느 제품군이 도는가',
    status: 'later', needs: '품목과 제품군을 잇는 표가 아직 없습니다 — 지금은 품목 이름 글자뿐입니다',
  },
  {
    id: 'mix-region', section: 'mix', title: '지역별 수주', ask: '어느 지역에서 팔리나',
    status: 'later', needs: '고객사 주소를 이 화면이 아직 읽지 않습니다',
  },

  // ── 이익 — 「얼마나 남았나」 ───────────────────────────────────────────────
  { id: 'profit-category', section: 'profit', title: '분류별 이익률', ask: '어느 분류가 남는가', status: 'ready' },
  { id: 'profit-spread', section: 'profit', title: '이익률 분포', ask: '고르게 남는가, 몇 건이 끌고 가나', status: 'ready' },
  { id: 'profit-low', section: 'profit', title: '이익률 낮은 건', ask: '어느 건이 남지 않았나', status: 'ready' },

  // ── 파이프라인 — 「어디에서 막히나」 ──────────────────────────────────────
  { id: 'pipe-funnel', section: 'pipeline', title: '단계 깔때기', ask: '어느 단계에 몇 건이 서 있나', status: 'ready' },
  {
    id: 'pipe-source', section: 'pipeline', title: '출처별 영업기회', ask: '어디서 들어온 건이 되는가',
    status: 'later', needs: '영업기회에 출처 칸이 아직 없습니다',
  },
  { id: 'pipe-age', section: 'pipeline', title: '단계 체류일', ask: '한 단계에 며칠씩 머무는가', status: 'later', needs: '단계 이력을 아직 읽지 않습니다' },
  { id: 'pipe-activity', section: 'pipeline', title: '활동 수 vs 수주율', ask: '많이 만나면 더 따는가', status: 'later', needs: '영업 활동 기록을 아직 읽지 않습니다' },

  // ── 실주 — 「왜 졌나」 ─────────────────────────────────────────────────────
  { id: 'lost-reason', section: 'lost', title: '실주 사유', ask: '무엇 때문에 졌나', status: 'collecting' },
  { id: 'lost-competitor', section: 'lost', title: '경쟁사', ask: '누구에게 졌나', status: 'collecting' },
  { id: 'lost-stage', section: 'lost', title: '실주한 단계', ask: '어디까지 갔다가 깨졌나', status: 'later', needs: '단계 이력을 아직 읽지 않습니다' },
  // ⚠ 이 카드만은 **0 건이어도 뜻이 있다** — 「아직 아무도 안 적었다」가 곧 답이다.
  //   그래서 다른 실주 카드와 달리 `collecting` 이 아니라 늘 그린다.
  { id: 'lost-blank', section: 'lost', title: '사유 미입력', ask: '얼마나 안 적히고 있나', status: 'ready' },

  // ── 서비스 · 장비 — 「판 뒤에 무엇이 도나」 ───────────────────────────────
  { id: 'svc-revenue', section: 'service', title: '수리 매출', ask: '수리로 얼마가 들어왔나', status: 'ready' },
  { id: 'svc-count', section: 'service', title: '수리 건수', ask: '달마다 몇 건을 고쳤나', status: 'ready' },
  { id: 'svc-type', section: 'service', title: '수리 유형', ask: '무엇이 자주 들어오나', status: 'ready' },
  { id: 'svc-install', section: 'service', title: '설치 대수', ask: '그 기간에 몇 대가 섰나', status: 'ready' },
] as const

/** 그 구역의 카드들 — 등록표의 **차례 그대로**다(화면이 다시 세우지 않는다). */
export const cardsOf = (section: SectionId): AnalyticsCard[] =>
  ANALYTICS_CARDS.filter(c => c.section === section)

/** 지금 그릴 수 있는 카드 수 / 전체 — 보고서와 하네스가 같은 수를 본다. */
export const analyticsReadyCount = (): { ready: number; total: number } => ({
  ready: ANALYTICS_CARDS.filter(c => c.status === 'ready').length,
  total: ANALYTICS_CARDS.length,
})

// ─────────────────────────────────────────────────────────────────────────────
// 「자료 쌓이는 중」 — 숫자를 지어내지 않고 **얼마나 비었는지**를 말한다
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 실주 사유가 **필수가 된 날**(lib/lostReasonPolicy.ts). 그 전 건은 비어 있는 것이
 * 정상이므로 「덜 적었다」로 세지 않는다 — 그렇게 세면 영영 0.8% 다.
 */
export const ANALYTICS_BASELINE = '2026-12-04'

/** 「자료 쌓이는 중 — 2/238건(기준일 12-04 이후)」. 0 건이어도 **같은 모양**으로 적는다. */
export function collectingNote(filled: number, total: number, baseline = ANALYTICS_BASELINE): string {
  const md = baseline.slice(5)
  return `자료 쌓이는 중 — ${filled}/${total}건(기준일 ${md} 이후)`
}

/** 그 줄이 기준일 이후인가. 날짜가 없으면 **아니다**(센 적 없는 줄을 분모에 넣지 않는다). */
export const afterBaseline = (dateStr: string | null | undefined, baseline = ANALYTICS_BASELINE): boolean =>
  !!dateStr && String(dateStr).slice(0, 10) >= baseline

// ─────────────────────────────────────────────────────────────────────────────
// 집계 — 받는 줄은 **화면이 이미 거른 것**이다(기간·팀이 걸려 있다)
//
//   ⚠ 날짜 규칙은 **실적 탭과 같은 함수**를 쓴다(lib/salesStats.ts 의 inOrderPeriod·
//     inRevenuePeriod). 여기서 다시 날짜를 가르지 않는다 — 한 화면의 두 탭이 서로
//     다른 수를 말하면 둘 다 못 믿는다. 거르기는 화면이 하고, 이 파일은 **합치기만** 한다.
// ─────────────────────────────────────────────────────────────────────────────

/** 합치는 데 필요한 만큼의 견적 값. */
export type AnalyticsQuote = {
  quote_id: number
  quote_number?: string
  category?: string | null
  form_kind?: string | null
  dealer_id?: number | null
  customer_id?: number | null
  customers?: { company_name: string } | null
  dealer?: { company_name: string } | null
  total_supply: number
  total_profit?: number | null
  profit_rate?: number | null
}

export type Slice = { key: string; label: string; value: number; count: number }

/** 값 큰 차례. 같으면 **이름 차례**로 — 새로고침마다 순서가 바뀌면 읽는 사람이 헷갈린다. */
const byValueDesc = (a: Slice, b: Slice): number =>
  b.value !== a.value ? b.value - a.value : a.label.localeCompare(b.label)

/** 비어 있는 열쇠의 이름 — 세 집계가 **같은 글자**를 쓴다. */
export const BLANK_LABEL = '(미입력)'

function group(
  rows: readonly AnalyticsQuote[],
  keyOf: (q: AnalyticsQuote) => string,
  labelOf: (key: string) => string,
): Slice[] {
  const map = new Map<string, Slice>()
  for (const q of rows) {
    const key = keyOf(q)
    const hit = map.get(key) ?? { key, label: labelOf(key), value: 0, count: 0 }
    hit.value += q.total_supply
    hit.count += 1
    map.set(key, hit)
  }
  // 빈 칸은 **맨 뒤**다 — 값이 커도 「아직 안 적었다」가 1위로 서면 표가 거짓말을 한다.
  const list = [...map.values()].sort(byValueDesc)
  const blanks = list.filter(s => s.key === '')
  return [...list.filter(s => s.key !== ''), ...blanks]
}

/** 분류별 — 이름은 등록표(quote_categories)에서 온다. 여기에 분류 이름을 적지 않는다. */
export const byCategory = (
  rows: readonly AnalyticsQuote[],
  labelOf: (code: string) => string,
): Slice[] =>
  group(rows, q => String(q.category ?? '').trim(), k => (k ? labelOf(k) : BLANK_LABEL))

/** 양식별 — 20 견적서(`general20`) 인지 아닌지. 화면의 isGeneral20Form 과 같은 뜻이다. */
export const byForm = (rows: readonly AnalyticsQuote[], is20: (f: string | null | undefined) => boolean): Slice[] =>
  bothWays(group(rows, q => (is20(q.form_kind) ? '20' : 'etc'), k => (k === '20' ? '20 견적서' : '일반 견적서')),
    [['20', '20 견적서'], ['etc', '일반 견적서']])

/** 대리점 vs 직판 — 대리점 번호가 있으면 대리점이다. */
export const byChannel = (rows: readonly AnalyticsQuote[]): Slice[] =>
  bothWays(group(rows, q => (q.dealer_id != null ? 'dealer' : 'direct'), k => (k === 'dealer' ? '대리점' : '직판')),
    [['dealer', '대리점'], ['direct', '직판']])

/**
 * ⚠ **두 갈래뿐인 카드는 없는 쪽도 자리를 남긴다.** 한쪽이 0 건이면 그 줄이 사라져
 *   막대가 하나만 서는데, 그러면 「전부 그쪽이다」로 읽힌다 — 0 건이라는 사실이
 *   사라지는 것이 아니라 **뒤집혀 보인다**. 이익률 구간이 빈 칸을 남기는 것과 같은 까닭.
 */
function bothWays(list: Slice[], all: readonly (readonly [string, string])[]): Slice[] {
  const have = new Map(list.map(s => [s.key, s]))
  return all.map(([key, label]) => have.get(key) ?? { key, label, value: 0, count: 0 })
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
}

/** 고객별 — 이름이 없으면 번호로 묶는다(이름을 못 읽은 것과 수요처가 빈 것은 다르다). */
export const byCustomer = (rows: readonly AnalyticsQuote[]): Slice[] =>
  group(
    rows,
    q => (q.customer_id == null ? '' : String(q.customer_id)),
    k => (k === '' ? BLANK_LABEL : k),
  ).map(s => ({
    ...s,
    label: s.key === '' ? BLANK_LABEL
      : (rows.find(q => String(q.customer_id) === s.key)?.customers?.company_name ?? `#${s.key}`),
  }))

/**
 * **20 / 80** — 상위 20% 고객이 매출의 몇 %를 메우나.
 *
 * ⚠ 「상위 20%」는 **고객 수의 20%** 다(금액의 20% 가 아니다). 고객이 다섯 곳이면
 *   한 곳이고, 세 곳이면 **한 곳**이다(올림) — 0 곳으로 떨어뜨리면 늘 0% 가 된다.
 */
export function paretoOf(slices: readonly Slice[]): {
  topCount: number; total: number; topValue: number; allValue: number; share: number
} {
  const real = slices.filter(s => s.key !== '' && s.value > 0)
  const total = real.length
  const allValue = real.reduce((a, s) => a + s.value, 0)
  if (total === 0 || allValue === 0) return { topCount: 0, total: 0, topValue: 0, allValue: 0, share: 0 }
  const topCount = Math.max(1, Math.ceil(total * 0.2))
  const topValue = real.slice(0, topCount).reduce((a, s) => a + s.value, 0)
  return { topCount, total, topValue, allValue, share: Math.round((topValue / allValue) * 100) }
}

// ── 이익 ─────────────────────────────────────────────────────────────────────

/**
 * 분류별 이익률 — **건별 이익률의 평균이 아니라 합계로 나눈 값**이다.
 *
 * ⚠ 100만원짜리 50% 한 건과 10억짜리 5% 한 건의 평균은 27.5% 인데, 실제로 남은 돈은
 *   50.5만 + 5천만이고 이익률은 5.0% 다. 「평균」은 작은 건이 큰 건을 가린다.
 *   원가를 못 읽은 건(total_profit 이 빈 줄)은 **분모에서도 뺀다**.
 */
export type ProfitSlice = { key: string; label: string; supply: number; profit: number; rate: number | null; count: number }

export function profitByCategory(
  rows: readonly AnalyticsQuote[],
  labelOf: (code: string) => string,
): ProfitSlice[] {
  const map = new Map<string, ProfitSlice>()
  for (const q of rows) {
    if (q.total_profit == null) continue          // 원가를 모르는 건은 세지 않는다
    const key = String(q.category ?? '').trim()
    const hit = map.get(key) ?? { key, label: key ? labelOf(key) : BLANK_LABEL, supply: 0, profit: 0, rate: null, count: 0 }
    hit.supply += q.total_supply
    hit.profit += q.total_profit
    hit.count += 1
    map.set(key, hit)
  }
  const list = [...map.values()].map(s => ({ ...s, rate: s.supply > 0 ? Math.round((s.profit / s.supply) * 1000) / 10 : null }))
  list.sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || a.label.localeCompare(b.label))
  const blanks = list.filter(s => s.key === '')
  return [...list.filter(s => s.key !== ''), ...blanks]
}

/** 이익률 구간 — 경계는 **아래를 포함**한다(20 은 「20~30」에 든다). */
export const PROFIT_BUCKETS = [
  { key: 'neg', label: '0% 미만', min: -Infinity, max: 0 },
  { key: 'b0', label: '0~10%', min: 0, max: 10 },
  { key: 'b10', label: '10~20%', min: 10, max: 20 },
  { key: 'b20', label: '20~30%', min: 20, max: 30 },
  { key: 'b30', label: '30~40%', min: 30, max: 40 },
  { key: 'b40', label: '40% 이상', min: 40, max: Infinity },
] as const

export function profitBuckets(rows: readonly AnalyticsQuote[]): Slice[] {
  const counts = new Map<string, number>()
  for (const q of rows) {
    if (q.total_profit == null || q.profit_rate == null) continue
    const b = PROFIT_BUCKETS.find(x => q.profit_rate! >= x.min && q.profit_rate! < x.max)
    if (b) counts.set(b.key, (counts.get(b.key) ?? 0) + 1)
  }
  // 빈 구간도 **자리를 남긴다** — 사라지면 분포의 모양이 거짓이 된다.
  return PROFIT_BUCKETS.map(b => ({ key: b.key, label: b.label, value: counts.get(b.key) ?? 0, count: counts.get(b.key) ?? 0 }))
}

export type LowProfitRow = { quoteId: number; quoteNumber: string; company: string; supply: number; profit: number; rate: number }

/** 이익률이 낮은 건 — 기본 10% 아래. **금액이 큰 차례**다(작은 건부터 보면 눈에 안 띈다). */
export function lowProfitRows(rows: readonly AnalyticsQuote[], limit = 8, under = 10): LowProfitRow[] {
  return rows
    .filter(q => q.total_profit != null && q.profit_rate != null && q.profit_rate < under)
    .map(q => ({
      quoteId: q.quote_id,
      quoteNumber: q.quote_number ?? `#${q.quote_id}`,
      company: q.customers?.company_name ?? q.dealer?.company_name ?? BLANK_LABEL,
      supply: q.total_supply,
      profit: q.total_profit!,
      rate: Math.round(q.profit_rate! * 10) / 10,
    }))
    .sort((a, b) => b.supply - a.supply)
    .slice(0, limit)
}

// ─────────────────────────────────────────────────────────────────────────────
// 파이프라인 · 실주 (2026-12-04, 야간 7부-2 [5]-2)
//
//   영업기회는 화면이 **이미 읽어 둔 것**을 쓴다(조회를 더 내지 않는다). 거르기는
//   화면이 하고, 여기서는 합치기만 한다 — 위 구성·이익과 같은 약속이다.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 깔때기의 칸 — **차례가 곧 뜻**이다(앞에서 뒤로 흐른다).
 *
 * ⚠ 값 큰 차례로 세우지 않는다. 깔때기는 「어디에서 줄어드나」를 보는 그림이라
 *   **단계 차례**가 아니면 아무 말도 하지 않는다. 그래서 다른 카드와 달리
 *   정렬을 하지 않고, 0 건인 단계도 자리를 남긴다.
 */
export const FUNNEL_STAGES = ['상담', '사양검토', '견적제출', '협상'] as const

export type AnalyticsOpp = {
  opportunity_id: number
  stage?: string | null
  expected_amount?: number | null
  closed_at?: string | null
}

/** 아직 안 닫힌 건만 — 닫힌 건은 깔때기에 서지 않는다(지금 서 있는 수를 묻는 그림이다). */
export const openOpps = (rows: readonly AnalyticsOpp[]): AnalyticsOpp[] =>
  rows.filter(o => !o.closed_at && (FUNNEL_STAGES as readonly string[]).includes(String(o.stage ?? '').trim()))

export function funnelOf(rows: readonly AnalyticsOpp[]): Slice[] {
  const open = openOpps(rows)
  return FUNNEL_STAGES.map(stage => {
    const hit = open.filter(o => String(o.stage ?? '').trim() === stage)
    return {
      key: stage, label: stage, count: hit.length,
      value: hit.reduce((a, o) => a + (o.expected_amount ?? 0), 0),
    }
  })
}

/** 실주 한 건 — 세는 데 필요한 만큼. */
export type AnalyticsLost = {
  lost_at?: string | null
  lost_reason_id?: number | null
  competitor?: string | null
}

/**
 * 실주 사유별 — **건수**로 센다(금액이 아니다).
 *
 * ⚠ 「가격 때문에 졌다」가 몇 번인지를 묻는 카드다. 금액으로 세면 큰 건 하나가
 *   사유 하나를 1위로 올려 버린다 — 그 사유가 자주 생긴다는 뜻이 아닌데도.
 */
export function lostByReason(
  rows: readonly AnalyticsLost[],
  labelOf: (id: number) => string,
): Slice[] {
  const map = new Map<string, Slice>()
  for (const r of rows) {
    const key = r.lost_reason_id == null ? '' : String(r.lost_reason_id)
    const label = key === '' ? BLANK_LABEL : labelOf(r.lost_reason_id!)
    const hit = map.get(key) ?? { key, label, value: 0, count: 0 }
    hit.value += 1
    hit.count += 1
    map.set(key, hit)
  }
  const list = [...map.values()].sort(byValueDesc)
  const blanks = list.filter(s => s.key === '')
  return [...list.filter(s => s.key !== ''), ...blanks]
}

/** 경쟁사별 — 같은 회사를 다르게 적은 글자(앞뒤 공백·대소문자)는 한 줄로 묶는다. */
export function lostByCompetitor(rows: readonly AnalyticsLost[]): Slice[] {
  const map = new Map<string, Slice>()
  for (const r of rows) {
    const raw = String(r.competitor ?? '').trim()
    const key = raw.toLowerCase()
    const hit = map.get(key) ?? { key, label: raw === '' ? BLANK_LABEL : raw, value: 0, count: 0 }
    hit.value += 1
    hit.count += 1
    map.set(key, hit)
  }
  const list = [...map.values()].sort(byValueDesc)
  const blanks = list.filter(s => s.key === '')
  return [...list.filter(s => s.key !== ''), ...blanks]
}

/**
 * 사유 미입력 — **적힌 비율**을 센다.
 *
 * ⚠ 이 카드만은 **자료가 0 건이어도 뜻이 있다**. 「아직 아무도 안 적었다」가 곧 답이다.
 *   그래서 다른 실주 카드와 달리 늘 그린다.
 */
export function lostBlankRate(rows: readonly AnalyticsLost[]): { filled: number; total: number; rate: number } {
  const total = rows.length
  const filled = rows.filter(r => r.lost_reason_id != null).length
  return { filled, total, rate: total === 0 ? 0 : Math.round((filled / total) * 100) }
}

// ─────────────────────────────────────────────────────────────────────────────
// 서비스 · 장비 (2026-12-04, 야간 7부-2 [5]-3)
//
//   ⚠ 이 둘은 실적 화면이 **읽지 않던 표**다(repairs · devices). 그래서 조회가 는다 —
//     「실적」 탭만 보는 사람에게까지 비용을 물리지 않도록, 화면은 **「분석」 탭을
//     처음 누를 때 한 번** 읽는다(app/sales/page.tsx 의 loadService).
//   ⚠ 기간을 거르는 일은 **화면이 넘긴 판정 함수**(inPeriod)가 한다. 여기서 날짜를
//     다시 가르면 실적 탭과 어긋난다 — 위 구성·이익과 같은 약속이다.
// ─────────────────────────────────────────────────────────────────────────────

export type AnalyticsRepair = {
  repair_id: number
  /** 수리 유형(item_type) — 관리 화면에서 고르는 글자다. 여기에 목록을 적지 않는다. */
  item_type?: string | null
  received_date?: string | null
  repair_done_at?: string | null
  /** 이어진 견적 — 금액은 그 견적에서 온다(수리 표에는 금액 칸이 없다). */
  quote_id?: number | null
}

export type AnalyticsDevice = {
  device_id: number
  /**
   * 납입 시점(timestamptz) — 2026-12-04 부터 이것으로 센다.
   * 옛 `install_date`(text)는 **보지 않는다**: 꼴이 셋 섞여 있어(달만 '3' 이 1,101줄)
   * 기간과 견줄 수 없었고, 그 줄들이 **어느 기간에도 잡히지 않았다**.
   */
  install_at?: string | null
  category?: string | null
  /** 지운 줄·폐기한 줄은 「현장에 선 대수」가 아니다. */
  deleted_at?: string | null
  disposed_at?: string | null
}

/** 그 기간에 **고친** 수리 — 입고일이 아니라 **완료일**이 기준이다. */
export const repairsDone = (
  rows: readonly AnalyticsRepair[],
  inPeriod: (d: string) => boolean,
): AnalyticsRepair[] =>
  rows.filter(r => !!r.repair_done_at && inPeriod(String(r.repair_done_at).slice(0, 10)))

/**
 * 수리 매출 — **이어진 견적의 금액**을 더한다.
 *
 * ⚠ 수리 표에는 금액 칸이 없다. 견적이 안 붙은 건은 **0 이 아니라 「모름」**이다 —
 *   0 으로 더하면 「공짜로 고쳤다」가 되고, 매출이 조용히 줄어든다. 그래서 금액과 함께
 *   **금액을 모르는 건수**를 돌려주고 화면이 그 수를 적는다.
 */
export function repairRevenue(
  rows: readonly AnalyticsRepair[],
  supplyOf: (quoteId: number) => number | null,
): { amount: number; withQuote: number; noQuote: number } {
  let amount = 0
  let withQuote = 0
  let noQuote = 0
  for (const r of rows) {
    const v = r.quote_id == null ? null : supplyOf(r.quote_id)
    if (v == null) { noQuote += 1; continue }
    amount += v
    withQuote += 1
  }
  return { amount, withQuote, noQuote }
}

/** 수리 유형별 건수 — 값 큰 차례, 빈 칸은 맨 뒤(다른 카드와 같은 규칙이다). */
export function repairsByType(rows: readonly AnalyticsRepair[]): Slice[] {
  const map = new Map<string, Slice>()
  for (const r of rows) {
    const key = String(r.item_type ?? '').trim()
    const hit = map.get(key) ?? { key, label: key === '' ? BLANK_LABEL : key, value: 0, count: 0 }
    hit.value += 1
    hit.count += 1
    map.set(key, hit)
  }
  const list = [...map.values()].sort(byValueDesc)
  const blanks = list.filter(s => s.key === '')
  return [...list.filter(s => s.key !== ''), ...blanks]
}

/** 달별 수리 건수 — 「YYYY-MM」. 기간 안의 달은 **건수가 0 이어도** 자리를 남긴다. */
export function repairsByMonth(
  rows: readonly AnalyticsRepair[],
  months: readonly string[],
): Slice[] {
  const counts = new Map<string, number>()
  for (const r of rows) {
    const key = String(r.repair_done_at ?? '').slice(0, 7)
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  // ⚠ 달을 받아서 그린다. 자료에 있는 달만 그리면 **비어 있는 달이 사라져** 추세가 거짓이 된다.
  return months.map(m => ({ key: m, label: m.slice(5) + '월', value: counts.get(m) ?? 0, count: counts.get(m) ?? 0 }))
}

/** 현장에 선 장비 — 지운 줄·폐기한 줄은 뺀다. */
export const liveDevices = (rows: readonly AnalyticsDevice[]): AnalyticsDevice[] =>
  rows.filter(d => !d.deleted_at && !d.disposed_at)

/**
 * 그 기간에 **설치한** 대수 — 분류별.
 *
 * ⚠ 설치일이 **빈 줄은 세지 않는다**(기간을 물을 수 없는 줄이다). 몇 줄이 그런지는
 *   함께 돌려준다 — 조용히 빼면 합이 안 맞는 까닭을 아무도 모른다.
 *
 * ⚠ 2026-12-04 — 기준이 `install_at` 으로 바뀌었다. 전에는 `install_date` 의 앞 열
 *   글자를 기간과 견줬는데, 그 칸은 **달 하나('3')가 1,101줄**이라 그 장비들이
 *   **어느 기간에도 잡히지 않았다**(「2026년 설치 대수」가 조용히 적게 나왔다).
 *   달까지만 아는 줄은 이관이 **그 달 1일**로 적어 두었으므로 이제 그 달에 잡힌다.
 *   날짜는 UTC 자정으로 적혀 있어 앞 열 글자가 곧 그 날이다(표준시로 돌리지 않는다).
 */
export function devicesInstalled(
  rows: readonly AnalyticsDevice[],
  inPeriod: (d: string) => boolean,
): { total: number; noDate: number; byCategory: Slice[] } {
  const live = liveDevices(rows)
  const noDate = live.filter(d => !d.install_at).length
  const hit = live.filter(d => !!d.install_at && inPeriod(String(d.install_at).slice(0, 10)))
  const map = new Map<string, Slice>()
  for (const d of hit) {
    const key = String(d.category ?? '').trim()
    const d0 = map.get(key) ?? { key, label: key === '' ? BLANK_LABEL : key, value: 0, count: 0 }
    d0.value += 1
    d0.count += 1
    map.set(key, d0)
  }
  const list = [...map.values()].sort(byValueDesc)
  const blanks = list.filter(s => s.key === '')
  return { total: hit.length, noDate, byCategory: [...list.filter(s => s.key !== ''), ...blanks] }
}
