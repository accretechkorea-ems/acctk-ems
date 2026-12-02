/**
 * 명함 목록의 **조건을 주소에 남긴다** (2026-11-23).
 *
 * 찾아 둔 목록을 그대로 보내거나 새로고침해도 같은 화면이 떠야 한다. 조건이 화면
 * 상태로만 있으면 그 둘이 안 된다 — 주소(URL 쿼리)가 정본이다.
 *
 * 순수 모듈이다 — 조회도 화면도 없다. 하네스가 돌린다.
 */

import type { BusinessCard } from './businessCard'
import { ownerIdOf } from './businessCard'
import { fiscalYearOfMonth } from './forecast'
import { matchesCard } from './businessCard'

/**
 * **누구의 명함을 보나** (2026-12-01).
 *
 *   'me'  내 것 — **기본값**이다. 명함첩을 여는 사람은 거의 늘 제 인맥을 본다.
 *   'all' 전체 — 볼 수 있는 사업부 안에서 전부.
 *   숫자   그 사람 것(대신 담아 준 건을 찾을 때).
 */
export type OwnerPick = 'me' | 'all' | number

/**
 * 등록일 기간의 **고르는 이름** — 날짜 둘을 손으로 적는 일을 줄인다.
 * 'custom' 은 from·to 를 그대로 쓴다(그 둘이 정본이다).
 */
export type PeriodPreset = 'all' | 'month' | 'quarter' | 'fy' | 'custom'

export type CardFilter = {
  /** 검색어 — 이름·회사·부서·전화·이메일. */
  q: string
  /** 사업부. 빈 글자면 전체. */
  division: string
  /** 등록자(engineer_id). 0이면 전체. */
  engineerId: number
  /** 등록자 팀. 빈 글자면 전체. */
  team: string
  /** 등록 기간 — YYYY-MM-DD. 빈 글자면 열려 있다. */
  from: string
  to: string
| 'none'
  /** 가져오기 묶음(uuid). 빈 글자면 전체 (2026-11-25). */
  batch: string
  /** 명함 주인. 기본은 **나**다. */
  owner: OwnerPick
  /** 기간을 어떤 이름으로 골랐나. 날짜 자체는 from·to 가 들고 있다. */
  period: PeriodPreset
}

/** 처음 여는 화면 — **내 명함**, 기간은 전체. */
export const EMPTY_FILTER: CardFilter =
  { q: '', division: '', engineerId: 0, team: '', from: '', to: '', batch: '', owner: 'me', period: 'all' }

/** 주소에 적는 이름 — 짧게 둔다(붙여 넣은 주소가 읽히게). */
const KEYS = {
  q: 'q', division: 'div', engineerId: 'by', team: 'team', from: 'from', to: 'to', batch: 'batch',
  owner: 'own', period: 'period',
} as const

/** 주소 → 조건. 모르는 값은 기본값으로 떨어진다(깨진 주소로도 화면이 뜬다). */
export function filterFromQuery(params: URLSearchParams | Record<string, string | undefined>): CardFilter {
  const get = (k: string): string => {
    const v = params instanceof URLSearchParams ? params.get(k) : params[k]
    return String(v ?? '').trim()
  }
  const by = Number(get(KEYS.engineerId))
  const div = get(KEYS.division)
  return {
    q: get(KEYS.q),
    division: div === '계측' || div === '반도체' ? div : '',
    engineerId: Number.isInteger(by) && by > 0 ? by : 0,
    team: get(KEYS.team),
    from: get(KEYS.from),
    to: get(KEYS.to),
    batch: get(KEYS.batch),
    // 적지 않으면 **나**다 — 기본값이라 주소에 쓰지 않는다.
    owner: ownerFromQuery(get(KEYS.owner)),
    period: periodFromQuery(get(KEYS.period)),
  }
}

/** 주소의 own= 값 → 소유자. 모르는 값은 기본값(나)으로 떨어진다. */
export function ownerFromQuery(raw: string): OwnerPick {
  if (raw === 'all') return 'all'
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : 'me'
}

function periodFromQuery(raw: string): PeriodPreset {
  return raw === 'month' || raw === 'quarter' || raw === 'fy' || raw === 'custom' ? raw : 'all'
}

/** 조건 → 주소. **기본값은 적지 않는다** — 주소가 길어지면 읽히지 않는다. */
export function queryFromFilter(f: CardFilter): string {
  const p = new URLSearchParams()
  if (f.q.trim()) p.set(KEYS.q, f.q.trim())
  if (f.division) p.set(KEYS.division, f.division)
  if (f.engineerId > 0) p.set(KEYS.engineerId, String(f.engineerId))
  if (f.team) p.set(KEYS.team, f.team)
  if (f.from) p.set(KEYS.from, f.from)
  if (f.to) p.set(KEYS.to, f.to)
  if (f.batch) p.set(KEYS.batch, f.batch)
  if (f.owner !== 'me') p.set(KEYS.owner, String(f.owner))
  if (f.period !== 'all') p.set(KEYS.period, f.period)
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** 조건이 하나라도 걸려 있나 — 「조건 없음」을 말할 때 쓴다. */
export function hasFilter(f: CardFilter): boolean {
  return queryFromFilter(f) !== ''
}

/**
 * 조건에 맞는 명함만.
 * `allowed` 는 그 사람이 볼 수 있는 사업부다(lib/businessCard.ts 의 visibleDivisions) —
 * **조건보다 먼저** 걸린다. 주소를 손으로 고쳐도 남의 사업부는 보이지 않는다.
 *
 * ── 범위가 조건보다 먼저다 (2026-12-02) ───────────────────────────────
 *   명함은 주인의 것이다. `seesAll` 이 아니면 **주인이 나인 줄만** 남는다 —
 *   주소의 own= 을 손으로 고쳐도, 조건을 다 지워도 남의 명함은 서지 않는다.
 *   `seesAll` 은 super_admin 에게만 준다(lib/businessCardBulk.ts 의 canSeeCard).
 *   기본값은 **false** 다 — 넘기는 것을 잊으면 더 보이는 쪽이 아니라 덜 보이는 쪽이다.
 */
export function applyCardFilter(
  rows: readonly BusinessCard[],
  f: CardFilter,
  allowed: readonly string[],
  /** 지금 보는 사람 — 소유자 「나」를 가리는 데 쓴다. 없으면 「나」는 아무도 고르지 못한다. */
  meId?: number | null,
  /** 전부 볼 수 있는 사람인가(super_admin). 적지 않으면 **제 것만** 본다. */
  seesAll = false,
): BusinessCard[] {
  const myId = Number(meId ?? 0)
  return rows.filter(c => {
    if (c.deleted_at) return false
    if (!allowed.includes(c.division)) return false
    // 범위 — 전부 볼 수 있는 사람이 아니면 **주인이 나인 줄만**이다. 조건보다 먼저다.
    if (!seesAll && !(myId > 0 && ownerIdOf(c) === myId)) return false
    // 소유자 조건 — 칸이 아직 없으면 담은 사람이 주인이다(lib/businessCard.ts 의 ownerIdOf).
    if (f.owner !== 'all') {
      const want = f.owner === 'me' ? myId : f.owner
      if (!(want > 0) || ownerIdOf(c) !== want) return false
    }
    if (f.division && c.division !== f.division) return false
    if (f.engineerId > 0 && Number(c.engineer_id ?? 0) !== f.engineerId) return false
    if (f.team && String(c.registered_team ?? '') !== f.team) return false
    const day = String(c.registered_at ?? '').slice(0, 10)
    if (f.from && day < f.from) return false
    if (f.to && day > f.to) return false
    if (f.batch && String(c.import_batch_id ?? '') !== f.batch) return false
    return matchesCard(c, f.q)
  })
}


// ── 기간 고르기 · 파일 이름 (2026-12-01) ──────────────────────────────────
/**
 * 고른 이름 → 날짜 두 개. **오늘(KST)을 받아** 계산한다 — 함수가 시계를 보지 않아야
 * 하네스가 돌릴 수 있다.
 *
 *   month    이번 달 1일 ~ 오늘
 *   quarter  이번 분기 첫날 ~ 오늘
 *   fy       이번 **회계연도** 첫날 ~ 오늘 (4월 시작 — lib/forecast.ts 의 fiscalYearOfMonth)
 *   all      열린 범위(빈 글자 둘)
 *   custom   손으로 적은 from·to 를 그대로 둔다
 */
export function periodRange(period: PeriodPreset, today: string, current?: { from: string; to: string }):
  { from: string; to: string } {
  if (period === 'custom') return { from: current?.from ?? '', to: current?.to ?? '' }
  if (period === 'all') return { from: '', to: '' }
  const [y, m] = today.split('-').map(Number)
  const pad = (n: number) => String(n).padStart(2, '0')
  if (period === 'month') return { from: `${y}-${pad(m)}-01`, to: today }
  if (period === 'quarter') {
    const first = Math.floor((m - 1) / 3) * 3 + 1
    return { from: `${y}-${pad(first)}-01`, to: today }
  }
  // 회계연도는 **4월 시작**이다 — 실적 현황과 **같은 함수**로 센다(규칙을 두 번 적지 않는다).
  const fy = fiscalYearOfMonth(today.slice(0, 7))
  return { from: `${fy}-04-01`, to: today }
}

/** 고르는 칸에 적는 글자. */
export const PERIOD_LABEL: Readonly<Record<PeriodPreset, string>> = {
  all: '전체', month: '이번 달', quarter: '이번 분기', fy: 'FY(4월~)', custom: '직접',
}

/**
 * 내려받는 파일 이름 — **무엇을 거른 파일인지** 이름만 보고 알게 (2026-12-01).
 *
 *   명함_권재원_2026-11.xlsx     소유자 + 기간
 *   명함_전체_2026-12-01.xlsx    거른 것이 없으면 받은 날
 *
 * 파일 이름에 쓸 수 없는 글자는 떨어뜨린다(윈도의 \ / : * ? " < > |).
 */
export function cardFileName(f: CardFilter, today: string, ownerName?: string | null): string {
  const safe = (s: string) => s.replace(/[\/:*?"<>|]/g, '').trim()
  const who = f.owner === 'all' ? '전체' : safe(String(ownerName ?? '').trim() || '내')
  const span = f.from && f.to
    ? (f.from.slice(0, 7) === f.to.slice(0, 7) ? f.from.slice(0, 7) : `${f.from}~${f.to}`)
    : f.from ? `${f.from}~`
      : f.to ? `~${f.to}`
        : today
  const parts = ['명함', who, span]
  if (f.division) parts.push(safe(f.division))
  if (f.q.trim()) parts.push(safe(f.q.trim()).slice(0, 12))
  return `${parts.join('_')}.xlsx`
}
