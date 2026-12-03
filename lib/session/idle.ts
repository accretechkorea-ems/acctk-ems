/**
 * 무활동 자동 로그아웃의 **규칙 한 곳** (2026-12-03).
 *
 * ── 왜 모으나 ──────────────────────────────────────────────────────────────
 *   「사용 중인데 경고도 없이 튕겼다」를 조사했더니, 타이머 자체는 멀쩡했고 **무엇을
 *   활동으로 세는지**가 좁았다. 가장 아픈 자리는 명함 묶음 읽기다 —
 *
 *     500쪽을 읽는 데 **30분 전후**가 걸린다(lib/cardReview.ts 의 SEC_PER_PAGE 3.5초).
 *     그동안 사람은 진행 줄을 **보고만 있다.** 마우스도 키보드도 건드리지 않는다.
 *     읽기는 `fetch('/api/cards/ocr-bulk')` 로 나가는데 그것은 활동으로 세어지지
 *     않았다 — 그래서 **읽는 동안 30분이 흘러 로그아웃됐고, 검토 상태는 메모리뿐이라
 *     통째로 사라졌다.**
 *
 *   그래서 셋을 고친다: ① 앱의 서버 호출도 활동이다 ② 명함 화면에서는 타이머를 **멈춘다**
 *   ③ 경고를 1분 전에서 **2분 전**으로 당긴다(1분은 자리를 비운 사람이 못 본다).
 *
 * ── 순수 모듈이다 ──────────────────────────────────────────────────────────
 *   import 가 없다. 판정이 전부 순수 함수라 하네스(scripts/idle-logout-check.js)가
 *   **실제로 돌려** 시험한다 — 30분을 기다리지 않고 시각만 넘겨서.
 */

/** 기본 무활동 한도(분). 환경변수가 없으면 이 값이다. */
export const DEFAULT_IDLE_MINUTES = 30

/**
 * 끄기·줄이기 스위치 — `NEXT_PUBLIC_IDLE_LOGOUT_MINUTES`.
 *
 *   없음  → 30분(기본)
 *   0     → **무활동 로그아웃 없음**(끈다)
 *   2     → 2분(측정용. 30분을 기다리지 않고 흐름을 본다)
 *
 * ⚠ 브라우저가 읽어야 하므로 NEXT_PUBLIC_ 이다. 비밀이 아니다(한도 숫자일 뿐이다).
 */
export const IDLE_MINUTES_ENV = 'NEXT_PUBLIC_IDLE_LOGOUT_MINUTES'

/**
 * 그 글자를 분으로 읽는다 — **이상한 값은 기본값으로** 떨어진다.
 * 0 은 뜻이 있다(끈다). 음수·글자·빈 값은 기본값이다.
 */
export function idleMinutes(raw: string | undefined | null): number {
  const t = String(raw ?? '').trim()
  if (t === '') return DEFAULT_IDLE_MINUTES
  const n = Number(t)
  if (!Number.isFinite(n) || n < 0) return DEFAULT_IDLE_MINUTES
  return n
}

/** 그 한도가 **꺼진 것**인가(0). */
export function isIdleOff(minutes: number): boolean {
  return minutes <= 0
}

/**
 * 경고를 띄우는 시점 — 로그아웃 **2분 전** (2026-12-03. 그 전에는 1분).
 *
 * 1분은 자리를 비운 사람이 돌아오기에 짧다. 2분이면 커피를 가져오고 돌아올 수 있다.
 */
export const WARN_BEFORE_MS = 2 * 60 * 1000

/**
 * 검사 간격 — 10초마다 **시각을 견준다**(setTimeout 으로 한 번에 걸지 않는다).
 *
 * 왜 Date 비교인가 — 브라우저는 숨은 탭의 타이머를 **1분 단위로 늦춘다**(throttling).
 * setTimeout(30분) 하나로 걸면 그 타이머가 언제 터질지 알 수 없다. 10초마다 깨어
 * 「마지막 활동이 언제였나」를 보면 늦게 깨어도 판정은 정확하다.
 */
export const TICK_MS = 10 * 1000

/** 활동 시각(모든 탭이 공유한다). */
export const ACTIVITY_KEY = 'lastActivity'
/** 무활동 로그아웃 표식 — 다른 탭이 사유를 알아보는 데 쓴다. */
export const IDLE_FLAG = 'idleLogoutAt'
/** 그 표식을 믿어 주는 시간. 지나면 손으로 한 로그아웃으로 본다. */
export const IDLE_FLAG_TTL = 15 * 1000

/**
 * 활동으로 치는 일 — **여섯 가지**.
 *
 *   바로 기록   pointerdown · keydown · touchstart   (뜻을 가지고 한 일)
 *   10초에 한 번 scroll · pointermove                (쏟아지는 일 — localStorage 쓰기다)
 *   그 밖       탭으로 **돌아온 것**(visibilitychange) · 앱의 **서버 호출 성공**
 *
 * **잡는 단계**(capture)로 듣는다 — 가는 길에 누가 stopPropagation 을 불러도 가려지지
 * 않는다. 거품 단계로 듣던 때는 체크칸·트리 화살표처럼 전파를 멈추는 자리를 눌러
 * 일하는 동안 타이머가 멈추지 않았다(2026-11-27).
 *
 * ⚠ `mousemove` 를 `pointermove` 로 바꿨다 — 펜·터치까지 한 길로 받는다(2026-12-03).
 */
export const DIRECT_EVENTS = ['pointerdown', 'keydown', 'touchstart'] as const
export const THROTTLED_EVENTS = ['scroll', 'pointermove'] as const
/** 잡는 단계 + 수동(굴리기를 막지 않는다). */
export const CAPTURE_EVENTS = { capture: true, passive: true } as const
/** 쏟아지는 일을 기록하는 사이 — localStorage 쓰기라 너무 자주 하면 안 된다. */
export const THROTTLE_MS = 10 * 1000

/**
 * 앱의 서버 호출 가운데 **활동으로 세지 않는 것** (2026-12-03).
 *
 * ⚠⚠ 여기가 비면 **세션이 영원해진다.** 사이드바 배지가 60초마다 결재 미결함을 읽는데
 *    (lib/appData/polledStore.ts), 그 호출을 활동으로 세면 화면을 켜 둔 것만으로
 *    타이머가 끝없이 밀린다 — 무활동 로그아웃이 **사실상 사라진다.**
 *
 * 그래서 규칙은 이렇다 — **사람이 기다리는 호출만** 활동이다. 혼자 도는 호출(폴링·
 * 미리 읽기·기록 남기기)은 아니다. 새 폴링을 만들면 **여기에 한 줄 더한다**
 * (scripts/idle-logout-check.js 가 지금 도는 폴링이 이 목록에 있는지 센다).
 */
export const BACKGROUND_PATHS = [
  /** 결재 미결함 배지 — 60초 폴링(lib/appData/approvalInbox.ts). */
  '/api/approval',
  /** 기록만 남기는 호출 — 사람이 기다리지 않는다. */
  '/api/download-log',
  '/api/customer-event',
] as const

/**
 * 그 주소가 **활동으로 셀 호출**인가.
 *
 *   · 우리 서버의 `/api/...` 만 센다. 바깥(Supabase REST·환율·지도)은 세지 않는다 —
 *     그중에는 토큰 **자동 갱신**도 있어서, 그것을 활동으로 세면 아무도 안 쓰는 탭이
 *     스스로 살아 있게 된다.
 *   · 위 BACKGROUND_PATHS 로 시작하면 세지 않는다.
 */
export function countsAsActivity(url: string): boolean {
  const path = pathOf(url)
  if (!path.startsWith('/api/')) return false
  return !BACKGROUND_PATHS.some(p => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}?`))
}

/** 주소에서 경로만. 절대·상대 주소를 함께 받는다(같은 출처만 센다). */
function pathOf(url: string): string {
  const raw = String(url ?? '')
  if (raw.startsWith('/')) return raw
  // 바깥 주소는 경로를 꺼내도 /api/ 로 시작하지 않으므로 아래 판정에서 걸러진다.
  const i = raw.indexOf('://')
  if (i < 0) return ''
  const rest = raw.slice(i + 3)
  const slash = rest.indexOf('/')
  return slash < 0 ? '/' : rest.slice(slash)
}

/** 판정 결과 — 셋뿐이다. */
export type IdleVerdict = 'ok' | 'warn' | 'logout'

export type IdleInput = {
  /** 마지막 활동으로부터 지난 시간(ms). */
  idleMs: number
  /** 한도(ms). 0 이면 꺼진 것이다. */
  limitMs: number
  /** 지금 탭이 보이나. 숨은 탭에서는 **아무것도 하지 않는다**(경고를 보여 줄 수 없다). */
  visible: boolean
  /** 타이머를 멈춰 둔 화면인가(명함 묶음 읽기·검토). */
  paused: boolean
}

/**
 * 지금 무엇을 해야 하나 — **순수 판정**.
 *
 * ── 멈춤·꺼짐이 먼저다 ────────────────────────────────────────────────────
 *   paused  명함 묶음을 읽는·검토하는 동안은 **아무 일도 하지 않는다.** 300장을 읽는
 *           30분은 「쉰 것」이 아니다. 그 화면을 떠나면 다시 돈다.
 *   limitMs 0 이면 꺼진 것이다(측정·특수 환경).
 *
 * ── 숨은 탭 ───────────────────────────────────────────────────────────────
 *   아무것도 하지 않는다. 그 자리에서 끊으면 **이유를 보여 줄 수 없다**(브라우저는
 *   숨은 탭의 대화창을 띄우지 않고 닫는다 — 2026-10-28 에 겪은 일이다). 돌아온 순간에
 *   한 번에 판정한다.
 */
export function idleVerdict(input: IdleInput): IdleVerdict {
  if (input.paused) return 'ok'
  if (input.limitMs <= 0) return 'ok'
  if (!input.visible) return 'ok'
  if (input.idleMs >= input.limitMs) return 'logout'
  if (input.idleMs >= input.limitMs - WARN_BEFORE_MS) return 'warn'
  return 'ok'
}

/** 경고창에 적는 남은 시간 — 「2분」·「1분」·「곧」. */
export function leftLabel(msLeft: number): string {
  if (msLeft <= 0) return '곧'
  const min = Math.ceil(msLeft / 60000)
  return `${min}분`
}

/** 경고창 제목 — 남은 시간을 함께 적는다. */
export function warnTitle(msLeft: number): string {
  return `${leftLabel(msLeft)} 뒤 자동 로그아웃됩니다`
}

/** 경고창 본문 — 몇 분을 쉬었는지 말해 준다(사람이 상황을 안다). */
export function warnBody(limitMs: number): string {
  const min = Math.round(limitMs / 60000)
  return `${min}분 동안 활동이 없었습니다. 계속 사용하시겠습니까?`
}

/** 「계속 사용」 단추의 글자. */
export const KEEP_USING_LABEL = '계속 사용'
