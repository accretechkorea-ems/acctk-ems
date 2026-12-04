'use client'

// 좌측 사이드바 — 예전 상단 헤더(components/home/Header.tsx)를 대신한다.
// 메뉴 구성·권한 조건·활성 표시 판정은 헤더에서 쓰던 것을 그대로 옮겼다.
//
// 한 컴포넌트가 PC·모바일 껍데기를 모두 그린다(메뉴·알림 상태를 한 벌로 쓰기 위해서다).
//   PC(769px 이상)  — 왼쪽 고정 사이드바
//   모바일(768 이하) — 상단 얇은 바 + 왼쪽에서 밀려 나오는 드로어
// 어느 쪽을 보여줄지는 HeaderWrapper 의 미디어 쿼리가 정한다.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { HOME_STATE_KEY } from '@/lib/home'
import { adminDivisionOf, type EngineerLike, type TeamPerm } from '@/lib/permissions'
// 메뉴 목록·권한 판정은 이 파일 한곳에서만 정한다(1단계).
import {
  MENU_GROUPS, MENU_PATHS, MENU_PERMS, menuDivision, menuForPath,
  readCollapsedMenuGroups, screenTitleOf, visibleMenus, writeCollapsedMenuGroups,
  type MenuGroup, type MenuPerm,
} from '@/lib/menuPerms'
import { useMe } from '@/lib/appData/MeProvider'
import {
  DIVISIONS, DIVISION_HOME, DIVISION_LABEL, canSwitchDivision, divisionViewOf, readSavedDivision, writeSavedDivision, type Division,
} from '@/lib/division'
import Popover from '@/components/common/Popover'
import { useNotificationStore } from '@/lib/appData/notifications'
import { useApprovalInbox } from '@/lib/appData/approvalInbox'
import { Z } from '@/lib/zIndex'
import Tooltip from '@/components/common/Tooltip'
import { useOverlayEsc } from '@/components/common/overlayStack'
import { R } from '@/lib/radius'
import { logout } from '@/lib/session/logout'
import { CARD_BG, DANGER, SUB } from '@/components/common/ui'
import { TEXT_LABEL } from '@/lib/textTokens'

/** 사이드바 폭. 본문 margin-left 와 같아야 한다(HeaderWrapper 가 같은 값을 쓴다). */
export const SIDEBAR_WIDTH = 232
/** 접었을 때의 폭 — 아이콘만 남는다. */
export const SIDEBAR_COLLAPSED_WIDTH = 64
/** 모바일 상단 바 높이 — 2026-11-25 에 52 → 48(상단 고정 영역을 100 안에 넣는다). */
export const TOPBAR_HEIGHT = 48
/** 모바일 드로어 폭. */
const DRAWER_WIDTH = 304

/**
 * 접힘 전환 시간(ms)과 가속도. ★ HeaderWrapper 의 .ems-sidebar / .ems-main transition 이 이 값을 그대로 쓴다.
 * 두 곳이 항상 같아야 한다 — 전환이 도는 동안에만 will-change 를 붙이는 기준이 이 시간이라,
 * 어긋나면 전환이 끝나기 전에 will-change 가 떨어지거나 끝난 뒤에도 남는다.
 * 폭·여백은 transform 과 달리 배치를 다시 계산하므로, 길게 끌지 않고 끝에서 부드럽게 멈춘다.
 */
export const COLLAPSE_MS = 140
export const COLLAPSE_EASE = 'cubic-bezier(0.4, 0, 0.2, 1)'

/** 메뉴 묶음 접기·스크롤 흐림에 쓰는 전환. 결재 화면 함 목록과 같은 값이다. */
const MOTION_MS = COLLAPSE_MS
const MOTION_EASE = COLLAPSE_EASE


const BORDER = '#ebebeb'
const BG = '#f5f6f8'
const TEXT = '#111827'
const ITEM = TEXT_LABEL
const MUTED = SUB
const BLUE = '#234ea2'
const ACTIVE_BG = '#e6ecf8'

/**
 * 모션 규칙. 폭·여백 전환 자체(HeaderWrapper 의 .ems-sidebar / .ems-main)는 여기서 정하지 않고,
 * 이 파일이 할 수 있는 두 가지만 둔다.
 *
 *   1. will-change 는 전환이 도는 동안에만 붙인다(.moving). 상시로 두면 브라우저가 그 레이어를
 *      계속 붙들고 있어 오히려 손해다.
 *   2. 모션을 줄이길 원하는 사용자(prefers-reduced-motion)에게는 전환을 끈다. 드로어는 인라인
 *      style 로 transition 을 갖고 있어 !important 가 있어야 덮인다.
 *
 * 이 style 태그는 HeaderWrapper 의 것보다 뒤에 붙는다 — 같은 우선순위면 나중 것이 이긴다.
 */
const MOTION_CSS = `
  .ems-sidebar.moving { will-change: width, padding; }
  /* 메뉴 목록 스크롤바 — 이 클래스의 규칙은 이 파일에서만 정한다.
     HeaderWrapper 에 있던 같은 규칙은 지웠다. 다시 넣으면 아래가 전부 무효가 된다.

     왜 webkit 경로여야 하나 — 윈도우 11 의 크로미움은 Fluent 스크롤바를 쓰는데,
     scrollbar-width: thin 으로 얇게 만들어도 위·아래 화살표 버튼은 그대로 남는다(2026-09-29 확인).
     webkit 경로로 넘어가면 크로미움이 "직접 그리는 스크롤바"로 바뀌어, 우리가 규칙을 준 부분만
     그린다 — 그래서 화살표 버튼이 사라지고 6px 폭도 비로소 먹는다.

     크로미움은 표준 속성의 "계산값"이 둘 다 auto 일 때만 webkit 경로로 간다.
     그래서 아래 한 줄이 필요하다 — app/page.tsx 가 전체 선택자로 scrollbar-color 를
     모든 요소에 걸고 있어 이 요소에도 닿는다. 그대로 두면 계산값이 auto 가 아니게 되어
     webkit 규칙이 통째로 무시되고, 짙은 막대와 화살표 버튼이 늘 보인다(2026-09-29 재현 확인).
     auto 로 되돌리면 계산값이 초기값이 되어 webkit 경로가 살아난다.
     ※ 근본 해결은 app/page.tsx 의 전체 선택자를 좁히는 것이다. 그 전까지 이 한 줄이 막아 준다. */
  .ems-nav-scroll { scrollbar-color: auto; }
  .ems-nav-scroll::-webkit-scrollbar { width: 6px; }
  /* 화살표 버튼 제거. 직접 그리는 스크롤바는 크기를 주지 않으면 버튼을 그리지 않지만,
     기본값에 기대지 않고 못 박아 둔다. */
  .ems-nav-scroll::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
  .ems-nav-scroll::-webkit-scrollbar-track { background: transparent; }
  .ems-nav-scroll::-webkit-scrollbar-thumb { background: transparent; border-radius: 99px; }
  .ems-nav-scroll:hover::-webkit-scrollbar-thumb { background: #d1d5db; }
  /* 파이어폭스 — ::-webkit-scrollbar 를 모르므로 표준 속성으로 같은 모양을 낸다.
     (파이어폭스가 직접 그리는 thin 스크롤바에는 화살표 버튼이 없다.)

     조건을 "@supports not selector(::-webkit-scrollbar)" 로 쓰지 않는다 —
     크로미움이 그 선택자를 지원한다고 답하지 않으면 이 블록이 크로미움에도 적용되어
     표준 속성이 선언되고, 위 webkit 규칙이 전부 죽어 화살표가 되돌아온다.
     대신 파이어폭스만 참이 되는 조건을 쓴다. 이쪽이 틀리면 파이어폭스가 기본 스크롤바로
     돌아갈 뿐(화살표는 여전히 없다), 크로미움은 영향을 받지 않는다. */
  @supports (-moz-appearance: none) {
    .ems-nav-scroll { scrollbar-width: thin; scrollbar-color: transparent transparent; }
    .ems-nav-scroll:hover { scrollbar-color: #d1d5db transparent; }
  }
  .ems-grouptitle { transition: color ${MOTION_MS}ms ${MOTION_EASE}; }
  .ems-grouptitle:hover { color: ${TEXT}; }
  .ems-caret { transition: transform ${MOTION_MS}ms ${MOTION_EASE}; }
  .ems-navhint { transition: box-shadow ${MOTION_MS}ms ${MOTION_EASE}; }
  @media (prefers-reduced-motion: reduce) {
    .ems-sidebar, .ems-main { transition: none !important; }
    .ems-sidebar.moving { will-change: auto; }
    .ems-drawer-wrap nav, .ems-drawer-wrap div { transition: none !important; }
  }
`

/** 묶음 접힘 표시 — 펼치면 아래, 접으면 오른쪽을 가리킨다(같은 아이콘을 돌려 쓴다). */
function Caret({ open }: { open: boolean }) {
  return (
    <svg className="ems-caret" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      style={{ flexShrink: 0, transform: open ? 'none' : 'rotate(-90deg)' }}>
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

/** 로고 마크. <img> 대신 배경으로 깐다(next/image 경고를 늘리지 않는다). */
const logoMark = (size: number): CSSProperties => ({
  width: size, height: size, borderRadius: R.control, flexShrink: 0,
  backgroundImage: 'url(/logo-mark.png)', backgroundSize: 'cover', backgroundPosition: 'center',
})

/** 아이콘 공통 껍데기 — 시안과 같은 선 아이콘(PC 16px / 모바일 18px, stroke 1.8). */
function I({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      {children}
    </svg>
  )
}

/**
 * 아이콘 키 → 그림. 메뉴 목록(lib/menuPerms.ts)은 키만 들고 있고 그림은 여기 있다
 * (그 파일은 .ts 라 JSX 를 둘 수 없고, 목록은 화면과 무관하게 재사용된다).
 */
const ICONS: Record<string, (size: number) => ReactNode> = {
  home: s => <I size={s}><path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" /></I>,
  bell: s => <I size={s}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 21a2 2 0 0 0 4 0" /></I>,
  approval: s => <I size={s}><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /><path d="m9 15 2 2 4-4" /></I>,
  grid: s => <I size={s}><rect x="3" y="3" width="8" height="8" rx="1" /><rect x="13" y="3" width="8" height="5" rx="1" /><rect x="3" y="13" width="8" height="8" rx="1" /><rect x="13" y="10" width="8" height="11" rx="1" /></I>,
  gauge: s => <I size={s}><circle cx="12" cy="12" r="9" /><path d="M12 12 16 8" /><path d="M12 3v3M21 12h-3M12 21v-3M3 12h3" /></I>,
  activity: s => <I size={s}><path d="M3 12h4l2.5-7 5 14L17 12h4" /></I>,
  building: s => <I size={s}><rect x="4" y="3" width="16" height="18" rx="1" /><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3" /></I>,
  wrench: s => <I size={s}><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" /></I>,
  monitor: s => <I size={s}><rect x="3" y="4" width="18" height="12" rx="1" /><path d="M8 20h8M12 16v4" /></I>,
  userPlus: s => <I size={s}><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6" /></I>,
  kanban: s => <I size={s}><rect x="3" y="4" width="5" height="16" rx="1" /><rect x="10" y="4" width="5" height="11" rx="1" /><rect x="17" y="4" width="4" height="7" rx="1" /></I>,
  fileText: s => <I size={s}><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h5" /></I>,
  barChart: s => <I size={s}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></I>,
  package: s => <I size={s}><path d="m21 8-9-5-9 5 9 5z" /><path d="M3 8v8l9 5 9-5V8M12 13v8" /></I>,
  archive: s => <I size={s}><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" /></I>,
  message: s => <I size={s}><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></I>,
  sliders: s => <I size={s}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></I>,
  clipboard: s => <I size={s}><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01" /></I>,
}

/** 아이콘 키가 목록에만 있고 그림이 없으면 빈 자리로 두지 않고 점 하나를 그린다. */
const iconOf = (key: string, size: number): ReactNode =>
  (ICONS[key] ?? (s => <I size={s}><circle cx="12" cy="12" r="4" /></I>))(size)

const MAIN_GROUPS = MENU_GROUPS.filter(g => g.placement === 'main')
const BOTTOM_GROUPS = MENU_GROUPS.filter(g => g.placement === 'bottom')

type Props = {
  /** 접힘 여부. 저장·단축키는 HeaderWrapper 가 맡는다(본문 여백도 같이 움직여야 해서다). */
  collapsed: boolean
  onToggle: () => void
  /** 로그인 직원이 확인되면 알린다 — 접힘 상태를 계정별로 저장하는 데 쓴다. */
  onEngineerId?: (id: number) => void
}

export default function Sidebar({ collapsed, onToggle, onEngineerId }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const supabase = createClient()

  // 본인 정보는 **조회하지 않는다** — MeProvider 가 앱 당 한 번 읽은 것을 받는다
  // (예전에는 여기서 getUser → engineers → teamPerms 를 부르고, 각 화면이 또 한 벌 불렀다).
  const { me, email, loading: meLoading } = useMe()
  const engineerId = me?.engineer_id ?? null
  const name = me?.name ?? null
  const position = me?.position ?? null
  const teams = me?.teams ?? null
  const permissionLevel = me?.permission_level ?? null
  /** 역할 — 깃발보다 먼저 본다(lib/permissions.ts 의 rawRole). 빠뜨리면 깃발로 떨어진다. */
  const role = me?.role ?? null
  const teamPerm: TeamPerm | null = me?.perm ?? null
  /** 팀 권한(과 팀 사업부)을 다 읽었는지. 팀이 없는 사람은 teamPerm 이 null 로 끝나므로 따로 둔다. */
  const permsReady = !meLoading
  /** 사업부를 바꿀 수 있는 사람인지(소속 팀의 teams.can_switch_division). 못 읽었으면 false. */
  const canSwitch = canSwitchDivision(me)
  /** 전환 가능 팀 사람이 고른 사업부(계정별 저장값). 고른 적이 없으면 null — 본인 팀의 사업부를 쓴다. */
  // 사람이 고른 값이 있으면 그것, 없으면 브라우저에 저장된 값. 저장값은 렌더 중에 읽어도
  // 안전하다 — 본인이 확인되기 전(canSwitch=false)에는 읽지 않으므로 수화 시점에는 null 이다.
  const [pickedDivision, setPickedDivision] = useState<Division | null>(null)
  const savedDivision = useMemo<Division | null>(
    () => pickedDivision ?? (canSwitch && engineerId != null ? readSavedDivision(engineerId) : null),
    [pickedDivision, canSwitch, engineerId],
  )
  /** 사업부 고르기 패널이 열린 곳. PC 사이드바와 모바일 드로어가 앵커를 따로 갖는다. */
  const [divisionOpen, setDivisionOpen] = useState<'pc' | 'mobile' | null>(null)
  const divisionAnchorPc = useRef<HTMLButtonElement | null>(null)
  const divisionAnchorMobile = useRef<HTMLButtonElement | null>(null)
  /**
   * 전환 권한자가 고르기로 사업부를 바꾼 순간의 주소. 시작 화면으로 옮겨 가는 동안 아직 그 주소에 머무는데,
   * 그때 「주소 → 사업부 자동 전환」이 돌면 방금 고른 사업부를 도로 되돌린다. 주소가 바뀔 때까지 건너뛴다.
   */
  const switchedAtPath = useRef<string | null>(null)

  const [meOpen, setMeOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  // 접힘이 바뀌는 동안만 true — 이때만 will-change 를 붙인다.
  const [moving, setMoving] = useState(false)
  const firstPaint = useRef(true)
  // 메뉴 묶음 접힘. 기본은 모두 펼침이고, 계정이 확인되면 그 계정의 저장값으로 맞춘다.
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([])
  // 메뉴 목록이 위·아래로 더 있는지 — 잘린 쪽에만 흐림을 얹는다.
  const [navEdges, setNavEdges] = useState({ top: false, bottom: false })
  const navScrollRef = useRef<HTMLDivElement>(null)

  // 접힌 상태에서 아이콘 옆에 띄우는 이름표. title 속성은 느리고 모양을 정할 수 없어 직접 그린다.
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null)
  const meRef = useRef<HTMLDivElement>(null)

  /*
   * ⚠ 여기 있던 `useOutsideClick(meRef, () => setMeOpen(false), meOpen)` 을 **걷었다**
   *   (2026-11-26). 이것이 「로그아웃이 안 된다」의 원인이었다.
   *
   *   2026-11-25(772c96e)에 아바타 메뉴를 Popover 로 바꾸면서 패널이 **document.body 로
   *   포털**됐다. meRef 는 아바타를 감싼 div 다 — 패널은 더 이상 그 안에 없다. 그래서
   *   패널 안을 누르면 이 훅이 「바깥을 눌렀다」로 보고 **mousedown 에서 메뉴를 닫았다**.
   *   click 은 mousedown 과 mouseup 이 **같은 요소**에서 나야 생기는데, 그 사이에 단추가
   *   사라지니 **click 이 아예 나지 않는다** — 눌러도 아무 일이 없었다.
   *   측정으로 확인했다: pointerdown·mousedown 은 「로그아웃」에서 나고 click 은 0건.
   *   같은 이유로 **「정보 수정」도 눌리지 않았다**.
   *
   *   바깥 클릭과 Esc 는 이제 Popover 가 맡는다 — 그쪽은 **패널 자신**을 보므로 맞게 센다
   *   (components/common/Popover.tsx 의 onDown). 두 벌을 두면 다시 같은 일이 난다.
   */

  // 알림·결재 배지는 **앱 당 한 벌인 스토어**에서 받는다(lib/appData/) — 홈 카드와 같은
  // 자료를 보고, 조회는 60초에 한 번이며 탭이 숨으면 멈춘다. 예전에는 배지가 알림을 10초마다
  // 따로 읽고 결재함도 화면을 옮길 때마다 따로 불러, 홈에서는 같은 것이 두 번씩 나갔다.
  const { unreadCount } = useNotificationStore(engineerId)
  const { count: approvalCount } = useApprovalInbox(engineerId)

  // 접힘 상태를 계정별로 저장하는 쪽(HeaderWrapper)에 본인 번호를 알려준다.
  useEffect(() => {
    if (engineerId != null) onEngineerId?.(engineerId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineerId])


  // ESC — 드로어·알림·프로필을 함께 닫는다.
  //
  // 이 드로어는 모달이 아니지만(ModalOverlay 를 쓰지 않는다) **같은 쌓임에 합류한다** —
  // 드로어 위에서 모달이 열렸을 때 Esc 한 번에 두 겹이 닫히지 않게(2026-11-02,
  // components/common/overlayStack.ts).
  useOverlayEsc(true, () => { setDrawerOpen(false); setMeOpen(false) }, drawerOpen || meOpen)

  // 드로어가 열려 있는 동안 본문 스크롤을 잠근다.
  useEffect(() => {
    if (!drawerOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [drawerOpen])

  // 화면을 옮기면 드로어는 닫는다(항목을 눌러 이동한 경우 포함).
  useEffect(() => { setDrawerOpen(false) }, [pathname])

  // 묶음 접힘 — 저장값은 브라우저에만 있다. 렌더 중에 읽으면 서버가 그린 것과 달라지므로(수화 불일치)
  // 첫 그림은 기본값(모두 펼침)으로 두고, 계정이 확인된 뒤에 입힌다.
  useEffect(() => {
    if (engineerId == null) return
    setCollapsedGroups(readCollapsedMenuGroups(engineerId))
  }, [engineerId])

  // 스크롤 끝 추적 — 스크롤·크기 변화(묶음을 접거나 창을 줄일 때)를 함께 본다.
  useEffect(() => {
    const el = navScrollRef.current
    if (!el) return
    const update = () => {
      const top = el.scrollTop > 1
      const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 1
      setNavEdges(prev => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }))
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    for (const child of Array.from(el.children)) ro.observe(child)
    return () => ro.disconnect()
  }, [collapsed, collapsedGroups, email])

  // 접힘이 바뀌면 전환이 도는 동안에만 will-change 를 켠다. 첫 그림에는 전환이 없으므로 건너뛴다.
  useEffect(() => {
    if (firstPaint.current) { firstPaint.current = false; return }
    setMoving(true)
    const t = setTimeout(() => setMoving(false), COLLAPSE_MS)
    return () => clearTimeout(t)
  }, [collapsed])

  const engineer: EngineerLike | null = email ? { role, permission_level: permissionLevel, teams, perm: teamPerm } : null

  // ── 현재 사업부 ──
  //   전환 가능 팀(teams.can_switch_division, lib/division.ts 의 canSwitchDivision) — 고른 값,
  //     고른 적이 없으면 본인 팀의 사업부.
  //   그 밖의 모든 사람(전환 가능 팀이 아닌 superadmin 포함) — 본인 팀의 사업부(팀이 없거나 비었으면 계측). 고를 수 없다.
  //   팀 권한을 다 읽기 전에는 null — 그동안은 공통 메뉴(건의사항)만 보인다.
  //   superadmin 은 권한 없이도 모든 메뉴를 통과하므로, 이 대기가 없으면 두 사업부 메뉴가 잠깐 섞여 보인다.
  /**
   * 글자와 사업부를 **한 함수에서** 받는다(lib/division.ts 의 divisionViewOf, 2026-12-02).
   *
   * 전에는 여기서 팀 값이 없으면 계측으로 접었다 — 팀 권한을 못 읽은 사람과
   * 전사(ALL) 팀 사람이 전부 계측으로 보였고, 반도체 팀 직원이 첫 로그인에 「계측사업부」를
   * 봤다. 이제 모르면 null 이고, 그동안은 공통 메뉴만 세운다.
   *
   * 소속이 한쪽(MEA·SEM)인 사람은 **저장값이 달라도 소속을 따른다** — 그 판정도 그 함수가 한다.
   */
  const view = divisionViewOf(me, savedDivision)
  const currentDivision: Division | null = permsReady ? view.division : null

  /**
   * 한 묶음의 보이는 메뉴. 사업부가 정해지기 전에는 공통 메뉴만.
   *
   * 「관리」 묶음(실적 현황·관리)만 예외다 — **전환 가능 팀은 사업부와 무관하게 본다**(2026-11-23).
   * 두 메뉴는 사업부 표시가 없어 계측으로 읽히는데, 그래서 사업부를 반도체로 바꾸면 관리 화면이
   * 사이드바에서 사라졌다(주소로 들어가면 열렸다 — 가드는 메뉴 권한만 본다).
   * 관리는 회사 하나를 운영하는 일이라 사업부를 타지 않는다. 볼 자격은 종전대로 메뉴 권한이 정한다.
   *
   * **admin 도 같다**(2026-12-02). 반도체 사업부의 admin 이 제 실적 현황을 못 보고 있었다 —
   * 메뉴 판정은 이미 열어 주는데(lib/permissions.ts 의 ADMIN_GROUP_KEYS) 사이드바가 사업부로
   * 한 번 더 걸렀기 때문이다. 두 곳의 예외를 같은 뜻으로 맞춘다.
   */
  const menusOf = (group: MenuGroup): MenuPerm[] => {
    if ((canSwitch || adminDivisionOf(me) !== null) && group === '관리') return visibleMenus(group, engineer)
    return currentDivision
      ? visibleMenus(group, engineer, currentDivision)
      : visibleMenus(group, engineer).filter(m => menuDivision(m) === '공통')
  }

  /** 전환 가능 팀 사람이 사업부를 고른다 — 저장하고, 그 사업부의 시작 화면으로 옮겨 간다. */
  const chooseDivision = (d: Division) => {
    setDivisionOpen(null)
    if (engineerId == null || d === currentDivision) return
    writeSavedDivision(engineerId, d)
    setPickedDivision(d)
    switchedAtPath.current = pathname
    navigate(DIVISION_HOME[d])
  }

  // 전환 가능 팀 사람이 주소로 다른 사업부의 메뉴 화면에 들어오면 그 사업부로 맞춘다(화면은 옮기지 않는다).
  // 메뉴가 섞여 보이지 않게 하려는 것이다. 공통 화면(건의사항)·메뉴에 없는 경로(/account 등)는 그대로 둔다.
  // 홈(/dashboard)도 계측 메뉴라 반도체를 보다가 홈에 들어오면 계측으로 바뀐다.
  useEffect(() => {
    if (!canSwitch || !currentDivision || engineerId == null) return
    if (switchedAtPath.current !== null) {
      if (switchedAtPath.current === pathname) return   // 고르기 직후, 아직 옮겨 가는 중
      switchedAtPath.current = null
    }
    const menu = menuForPath(pathname)
    if (!menu) return
    const d = menuDivision(menu)
    if (d === '공통' || d === currentDivision) return
    writeSavedDivision(engineerId, d)
    setPickedDivision(d)
  }, [pathname, canSwitch, currentDivision, engineerId])

  // 제 사업부의 시작 화면이 계측 홈이 아닌 사람은 계측 홈(/·/dashboard)을 쓰지 않는다 —
  //   들어오면 제 시작 화면으로 보낸다. 2026-12-02 — 글자 비교를 걷고 DIVISION_HOME 으로 가린다.
  // 로그인 직후의 이동은 app/login/page.tsx 가 먼저 그쪽으로 보내고, 이것은 주소로 직접 들어온 경우를 받는다.
  // 그 밖의 경로(건의사항 등)는 막지 않는다. 전환 가능 팀은 위의 자동 전환을 따른다(보내지 않는다). 전환 가능 팀이 아닌 superadmin 은 팀 사업부로 고정이라 직원과 같다.
  useEffect(() => {
    if (canSwitch || !currentDivision) return
    const home = DIVISION_HOME[currentDivision]
    if (home === '/dashboard') return
    if (pathname === '/' || pathname === '/dashboard') router.replace(home)
  }, [pathname, canSwitch, currentDivision, router])

  /**
   * 브랜드 아래 사업부 이름. 전환 가능 팀 사람은 화살표가 붙은 버튼이고 누르면 고르기 패널이 뜬다.
   * 그 밖의 사람은 이름만(고를 수 없다). 사업부가 정해지기 전에는 자리만 둔다(줄 높이가 출렁이지 않게).
   * 패널은 Popover 로 body 에 띄운다 — 사이드바가 overflow: hidden 이라 안에 두면 잘린다.
   */
  const renderDivision = (where: 'pc' | 'mobile') => {
    const big = where === 'mobile'
    // 글자는 divisionViewOf 가 만든다 — 자리만 남기는 빈 칸(U+00A0)도 그 함수의 빈 글자에서 온다.
    const label = permsReady && view.label ? view.label : ' '
    const textStyle: CSSProperties = { fontSize: big ? 12 : 11, color: MUTED, whiteSpace: 'nowrap' }
    if (!canSwitch || !currentDivision) return <span style={textStyle}>{label}</span>
    const anchor = big ? divisionAnchorMobile : divisionAnchorPc
    const open = divisionOpen === where
    return (
      <>
        <button ref={anchor} type="button" aria-haspopup="menu" aria-expanded={open} title="사업부 바꾸기"
          onClick={() => setDivisionOpen(o => (o === where ? null : where))}
          style={{
            ...textStyle, display: 'flex', alignItems: 'center', gap: 2, alignSelf: 'flex-start',
            padding: 0, border: 0, background: 'transparent', cursor: 'pointer', fontFamily: 'inherit',
          }}>
          {label}
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <Popover anchorRef={anchor} open={open} onClose={() => setDivisionOpen(null)} width={160}
          style={{
            background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, padding: 6,
            boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
          }}>
          <div role="menu" aria-label="사업부">
            {DIVISIONS.map(d => {
              const on = d === currentDivision
              return (
                <button key={d} type="button" role="menuitemradio" aria-checked={on} onClick={() => chooseDivision(d)}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left', padding: '9px 10px', border: 'none',
                    background: on ? ACTIVE_BG : 'transparent', color: on ? BLUE : TEXT,
                    fontWeight: on ? 700 : 600, fontSize: 13, borderRadius: R.icon, cursor: 'pointer', fontFamily: 'inherit',
                  }}>
                  {DIVISION_LABEL[d]}
                </button>
              )
            })}
          </div>
        </Popover>
      </>
    )
  }

  // 활성 표시는 "현재 경로에 가장 잘 맞는 메뉴 경로 한 개"만 고른다.
  // 완전 일치를 우선하고, 하위 경로 매칭은 더 긴 경로가 이긴다
  // (/repair 와 /repair/dashboard 처럼 한쪽이 다른 쪽의 상위 경로인 경우 때문에 필요하다).
  const matchSub = (p: string) => pathname === p || (p !== '/' && pathname.startsWith(p + '/'))
  const activePath = MENU_PATHS
    .filter(matchSub)
    .sort((a, b) => (a === pathname ? 1 : 0) - (b === pathname ? 1 : 0) || a.length - b.length)
    .pop() ?? null
  /**
   * 모바일 상단 바에 띄우는 현재 화면 이름.
   *   ① 지금 켜진 메뉴의 이름 — 하위 경로도 그 메뉴를 따른다(/inquiries/12 → 「의뢰서」).
   *   ② 메뉴에 없는 화면은 **이름표**를 본다(lib/menuPerms.ts 의 SCREEN_TITLES).
   *      사업장 상세·홀딩 현황·내 정보가 그렇다 — 폰에는 사이드바가 없어서, 비워 두면
   *      어느 화면인지 알 길이 없다(2026-11-27, 묶음4 C).
   */
  const currentLabel = MENU_PERMS.find(i => i.path === activePath)?.label ?? screenTitleOf(pathname) ?? ''

  /**
   * '/' 는 홈 상태 초기화 + 하드 내비게이션이 필요하므로 별도 처리한다.
   *
   * ⚠ `location.href = '/'` 가 아니라 `location.assign('/')` 이다 (2026-12-04, 낮 3-2).
   *   **둘은 같은 일을 한다** — 주소로 옮기고 역사에 한 칸을 남긴다(`replace` 와 다르다).
   *   앞의 꼴은 「바깥 변수에 대입한다」로 걸렸고(`react-hooks/immutability`), 검사기가
   *   권하는 「효과로 옮겨라」는 여기서 틀린 답이다 — 이것은 **단추를 누른 순간**의 일이지
   *   그리는 중의 일이 아니다. 뜻을 바꾸지 않고 규칙을 지키는 쪽을 골랐다.
   */
  const navigate = (path: string) => {
    setDrawerOpen(false)
    if (path === '/') { sessionStorage.removeItem(HOME_STATE_KEY); window.location.assign('/'); return }
    router.push(path)
  }

  /**
   * 로그아웃 — 공용 한 길이다(lib/session/logout.ts).
   *
   * 전에는 여기서 `await supabase.auth.signOut()` 뒤에 주소를 바꿨는데, 그 호출이 망을 타는
   * 것이라 거절·지연되면 **다음 줄이 아예 실행되지 않았다** — 눌러도 아무 일이 없었다
   * (2026-11-26 재현). 지금은 못 거둬도 반드시 로그인 화면으로 간다.
   * 두 자리(PC 팝오버·폰 드로어)가 같은 함수를 쓴다.
   */
  //    사유는 'user' — 사람이 눌렀다(lib/session/logout.ts 가 그 사실을 적어 둔다).
  const handleLogout = () => { void logout(supabase, 'user') }

  const itemStyle = (active: boolean, big: boolean): CSSProperties => ({
    display: 'flex', alignItems: 'center', gap: big ? 12 : 10,
    height: big ? 44 : 32, padding: big ? '0 12px' : '0 10px',
    borderRadius: big ? R.control : R.icon, cursor: 'pointer', width: '100%', boxSizing: 'border-box',
    border: 'none', textAlign: 'left', fontFamily: 'inherit',
    fontSize: big ? 15 : 13, fontWeight: active ? 700 : 500,
    background: active ? ACTIVE_BG : 'transparent',
    color: active ? BLUE : ITEM,
    whiteSpace: 'nowrap',
  })

  /** 접힌 사이드바에서 아이콘 옆에 이름표를 띄운다(마우스가 벗어나면 지운다). */
  const showTip = (label: string) => (e: React.MouseEvent<HTMLElement>) => {
    if (!collapsed) return
    const r = e.currentTarget.getBoundingClientRect()
    setTip({ label, top: Math.round(r.top + r.height / 2) })
  }
  const hideTip = () => setTip(null)

  /** 메뉴 한 줄. big 이면 모바일 드로어용(터치 크기). 접힌 PC 사이드바는 아이콘만 남는다. */
  const renderItem = (item: MenuPerm, big = false) => {
    const active = item.path === activePath
    // 배지가 붙는 메뉴 — 알림은 안 읽은 건수, 결재는 내 차례 건수.
    const badge = item.key === 'notifications' ? unreadCount
      : item.key === 'approvals' ? approvalCount : 0
    const mini = collapsed && !big
    return (
      <button
        key={item.key}
        type="button"
        aria-current={active ? 'page' : undefined}
        aria-label={mini ? item.label : undefined}
        onClick={() => navigate(item.path)}
        onMouseEnter={e => {
          showTip(item.label)(e)
          if (!active) { e.currentTarget.style.background = '#eceef2'; e.currentTarget.style.color = TEXT }
        }}
        onMouseLeave={e => {
          hideTip()
          if (!active) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = ITEM }
        }}
        style={{ ...itemStyle(active, big), ...(mini ? { justifyContent: 'center', padding: 0, position: 'relative' } : null) }}
      >
        {iconOf(item.icon, big ? 18 : 16)}
        {/* nowrap 을 여기에도 못 박는다. 부모 버튼(itemStyle)에도 있어 상속되지만, 글자가 줄바꿈되면
            안 되는 이유가 이 자리에 있다 — 펼치는 동안(64px → 224px) mini 가 먼저 false 가 되어
            아직 좁은 폭에 긴 이름이 들어오고, 상속에만 맡겨 두면 부모 스타일을 고칠 때 조용히 깨진다. */}
        {!mini && <span style={{ whiteSpace: 'nowrap' }}>{item.label}</span>}
        {badge > 0 && (
          mini
            // 접히면 숫자가 들어갈 자리가 없다 — 아이콘 오른쪽 위에 점으로만 알린다.
            ? <span style={{ position: 'absolute', top: 5, right: 12, width: 7, height: 7, borderRadius: R.pill, background: BLUE }} />
            : (
              <span style={{
                marginLeft: 'auto', minWidth: big ? 20 : 18, height: big ? 20 : 18, padding: '0 6px', boxSizing: 'border-box',
                borderRadius: R.pill, background: BLUE, color: CARD_BG, fontSize: 11, fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {badge > 99 ? '99+' : badge}
              </span>
            )
        )}
      </button>
    )
  }

  /** 묶음을 접었다 편다. 누른 즉시 그 계정 칸에 저장한다. */
  const toggleGroup = (groupKey: string) => {
    const next = collapsedGroups.includes(groupKey)
      ? collapsedGroups.filter(k => k !== groupKey)
      : [...collapsedGroups, groupKey]
    setCollapsedGroups(next)
    if (engineerId != null) writeCollapsedMenuGroups(engineerId, next)
  }

  /** 그룹 전체. 보이는 항목이 없으면 제목까지 숨긴다. 접히면 제목 대신 얇은 구분선으로 나눈다. */
  const renderGroupList = (groups: typeof MENU_GROUPS, big: boolean) => {
    const mini = collapsed && !big
    let shown = 0
    return groups.map(g => {
      const items = menusOf(g.group)
      if (items.length === 0) return null
      const first = shown === 0
      shown += 1
      // 아이콘만 남은 사이드바에는 제목이 없어 접을 것도 없다.
      const folded = !mini && g.title !== null && collapsedGroups.includes(g.key)
      // 접혀도 지금 보고 있는 메뉴 한 줄은 남긴다 — 어디에 있는지 표시가 사라지면 길을 잃는다
      // (결재 화면 함 목록과 같은 규칙).
      const shownItems = folded ? items.filter(i => i.path === activePath) : items
      return (
        <div key={g.group}>
          {mini
            ? <div style={{ height: 1, background: first ? 'transparent' : '#e6e8ec', margin: first ? '10px 0 0' : '8px 6px' }} />
            : g.title
              ? (
                <button
                  type="button"
                  className="ems-grouptitle"
                  onClick={() => toggleGroup(g.key)}
                  aria-expanded={!folded}
                  title={folded ? `${g.title} 펼치기` : `${g.title} 접기`}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 4, width: '100%',
                    border: 'none', background: 'transparent', cursor: 'pointer',
                    fontFamily: 'inherit', textAlign: 'left',
                    fontSize: 11, fontWeight: 600, color: MUTED, letterSpacing: '0.2px',
                    padding: big ? '14px 12px 4px' : '14px 10px 6px',
                    // 그룹 이름도 줄바꿈을 막는다 — 메뉴 이름과 달리 여기엔 nowrap 이 없어서
                    // 펼치는 동안 「영업관리」 같은 이름이 두 줄로 벌어졌다 펴졌다.
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Caret open={!folded} />
                  {g.title}
                </button>
              )
              : <div style={{ height: big ? 8 : 10 }} />}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{shownItems.map(i => renderItem(i, big))}</div>
        </div>
      )
    })
  }

  const renderGroups = (big: boolean) => renderGroupList(MAIN_GROUPS, big)
  const renderBottom = (big: boolean) => renderGroupList(BOTTOM_GROUPS, big)
  // 하단 고정 영역에 보이는 항목이 하나도 없으면 칸 자체를 그리지 않는다.
  const bottomCount = BOTTOM_GROUPS.reduce((n, g) => n + menusOf(g.group).length, 0)
  const initial = (name?.trim()?.[0]) || email?.[0]?.toUpperCase() || 'U'
  const meLabel = name ? `${name}${position ? ' ' + position : ''}` : (email ?? '불러오는 중...')

  /** 프로필 줄. 드로어에서는 메뉴 없이 표시만 한다(정보 수정·로그아웃은 PC 와 같은 자리). */
  const profile = (big: boolean) => (
    <>
      <span style={{
        width: big ? 32 : 30, height: big ? 32 : 30, borderRadius: R.pill, background: BLUE, color: CARD_BG,
        fontSize: big ? 13 : 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}>{initial}</span>
      <span style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0 }}>
        <span style={{ fontSize: big ? 14 : 13, fontWeight: 700, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meLabel}</span>
        <span style={{ fontSize: big ? 12 : 11, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{teams ?? '-'}</span>
      </span>
    </>
  )

  return (
    <>
      <style>{MOTION_CSS}</style>

      {/* ── 모바일 상단 바 — 흐름 안의 sticky 라 본문이 아래로 밀린다(예전 헤더와 같은 방식).
          display 는 여기서 정하지 않는다 — 인라인이 클래스를 이겨서 PC 에서도 보였다.
          보이고 숨기는 것은 HeaderWrapper 의 .ems-topbar 규칙만 정한다. ── */}
      <header className="ems-topbar" style={{
        position: 'sticky', top: 0, zIndex: Z.sidebar,
        /**
         * 높이는 **48 그대로**이고, 노치 기기에서는 그 위에 상태바 안전 영역만큼만 더 깐다
         * (viewport-fit=cover 를 켠 뒤 그 자리를 우리가 비워 준다 — app/layout.tsx).
         * 안전 영역이 0 인 기기(PC·구형)에서는 아무 차이가 없다.
         *
         * ⚠ 홈 화면 앱(standalone)에서는 바닥값이 하나 더 필요하다 — 상태바를 투명으로
         *   두었으므로(black-translucent) 내용이 그 밑으로 들어가는데, 노치가 없는 기기는
         *   safe-area-inset-top 이 0 이라 상태바(20px)가 앱바를 덮는다. 그 바닥값은
         *   app/globals.css 의 `@media (display-mode: standalone)` 이 깐다 —
         *   높이 숫자를 두 곳에 적지 않도록 **이 변수**를 거기서 읽는다.
         */
        ['--ems-topbar-h' as string]: `${TOPBAR_HEIGHT}px`,
        height: `calc(${TOPBAR_HEIGHT}px + env(safe-area-inset-top))`,
        alignItems: 'center', gap: 8,
        // 위 여백만 안전 영역이다 — 뒤에 오는 padding 단축 속성이 이것을 지우지 않게 함께 적는다.
        padding: 'env(safe-area-inset-top) 8px 0',
        background: CARD_BG, borderBottom: `1px solid ${BORDER}`, boxSizing: 'border-box',
      }}>
        <button type="button" aria-label="메뉴 열기" onClick={() => setDrawerOpen(true)}
          style={{ width: 44, height: 44, border: 0, background: 'transparent', color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        <span style={{ fontSize: 15, fontWeight: 800, color: TEXT, flexGrow: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{currentLabel}</span>
        <button type="button"
          aria-label={unreadCount > 0 ? `알림 ${unreadCount}건` : '알림'}
          onClick={() => { setDrawerOpen(false); navigate('/notifications') }}
          style={{ width: 44, height: 44, border: 0, background: 'transparent', color: TEXT, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 21a2 2 0 0 0 4 0" /></svg>
          {unreadCount > 0 && (
            <span style={{ position: 'absolute', top: 9, right: 9, width: 8, height: 8, borderRadius: R.pill, background: BLUE, border: `2px solid ${CARD_BG}` }} />
          )}
        </button>
      </header>

      {/* ── PC 사이드바 ── */}
      <nav className={`ems-sidebar${collapsed ? ' collapsed' : ''}${moving ? ' moving' : ''}`} aria-label="주 메뉴" style={{
        position: 'fixed', top: 0, left: 0, zIndex: Z.sidebar,
        height: '100dvh', boxSizing: 'border-box',
        background: BG, borderRight: `1px solid ${BORDER}`,
        display: 'flex', flexDirection: 'column', overflow: 'hidden',
      }}>
        {/* 브랜드 — 접히면 로고만 남고, 접기 버튼은 그 아래로 내려가 펼치기 버튼이 된다. */}
        {collapsed ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '4px 0 10px' }}>
            <div style={logoMark(30)} role="img" aria-label="아크레텍코리아" />
            {/* 단축키를 **툴팁이 알려 준다**(2026-11-27, 묶음5 1-4) — 메뉴 어디에도
                Ctrl+B 를 적어 둔 자리가 없어 아는 사람만 썼다. */}
            <Tooltip label="사이드바 펼치기" shortcut="Ctrl+B" prefer="bottom">
            <button type="button" aria-label="사이드바 펼치기"
              onClick={onToggle}
              style={{ width: 28, height: 28, border: 0, background: 'transparent', borderRadius: R.icon, color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg>
            </button>
            </Tooltip>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 6px 12px' }}>
            <div style={logoMark(30)} role="img" aria-label="아크레텍코리아" />
            <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              {/* 회사·부서 이름은 줄바꿈하지 않는다. 좁은 폭에 들어가면 한 글자씩 세로로 늘어선다
                  — 펼치는 전환 중에 실제로 그렇게 보였다(HeaderWrapper 의 min-width 규칙과 한 쌍이다). */}
              <span style={{ fontSize: 13, fontWeight: 800, color: TEXT, lineHeight: 1.2, whiteSpace: 'nowrap' }}>아크레텍코리아</span>
              {renderDivision('pc')}
            </div>
            <Tooltip label="사이드바 접기" shortcut="Ctrl+B" prefer="bottom">
            <button type="button" aria-label="사이드바 접기" onClick={onToggle}
              style={{ width: 28, height: 28, border: 0, background: 'transparent', borderRadius: R.icon, color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg>
            </button>
            </Tooltip>
          </div>
        )}

        {/* 검색 — 표시만(동작은 뒤 단계). 접히면 돋보기만 남는다. */}
        <button type="button" aria-label="검색" disabled
          onMouseEnter={showTip('검색')} onMouseLeave={hideTip}
          style={{
            display: 'flex', alignItems: 'center', gap: 8, height: 32,
            padding: collapsed ? 0 : '0 10px', justifyContent: collapsed ? 'center' : 'flex-start',
            borderRadius: R.icon, border: '1px solid #e3e5e9', background: CARD_BG, color: MUTED,
            fontSize: 13, fontFamily: 'inherit', cursor: 'default', width: '100%', boxSizing: 'border-box',
            whiteSpace: 'nowrap', flexShrink: 0,
          }}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          {!collapsed && (
            <>
              <span>검색</span>
              <span style={{ marginLeft: 'auto', fontSize: 11, color: MUTED, border: '1px solid #e3e5e9', borderRadius: R.tag, padding: '1px 5px' }}>Ctrl K</span>
            </>
          )}
        </button>

        {/* 넘칠 때만 이 안에서 스크롤한다. 브랜드·검색·프로필은 늘 제자리에 있다.
            잘린 항목이 갑자기 끊겨 보이지 않게 위아래에 스크롤 힌트를 둔다 — 디자인 규칙대로
            그라데이션이 아니라 inset shadow 이고, 값은 모달 목록(ActivityDetail)과 같다.
            그 쪽 끝에 닿으면 그림자를 뺀다(더 볼 것이 없다는 뜻). */}
        <div
          ref={navScrollRef}
          className="ems-nav-scroll ems-navhint"
          onScroll={e => {
            const el = e.currentTarget
            const top = el.scrollTop > 1
            const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 1
            setNavEdges(prev => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }))
          }}
          style={{
            // overflowX 를 함께 못 박는다. overflowY 만 두면 CSS 규칙에 따라 overflow-x 가
            // visible → auto 로 올라가, 펼치는 동안 nowrap 글자가 좁은 폭을 넘어서는 순간
            // 가로 스크롤바가 깜빡 나타난다. 바깥 nav 는 overflow: hidden 이라 글자가
            // 사이드바 밖으로 새지는 않는다 — 여기서는 스크롤바만 막는다.
            flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', marginBottom: 8,
            boxShadow: [
              navEdges.top ? 'inset 0 9px 7px -8px rgba(0,0,0,0.12)' : '',
              navEdges.bottom ? 'inset 0 -9px 7px -8px rgba(0,0,0,0.12)' : '',
            ].filter(Boolean).join(', ') || undefined,
          }}
        >
          {renderGroups(false)}
        </div>

        {bottomCount > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingBottom: 8, borderBottom: '1px solid #e6e8ec', marginBottom: 8 }}>
            {renderBottom(false)}
          </div>
        )}

        {/* 프로필 — 접히면 이니셜 원만 남는다 */}
        <div ref={meRef} style={{ position: 'relative' }}>
          <button type="button" onClick={() => setMeOpen(o => !o)}
            onMouseEnter={showTip(meLabel)} onMouseLeave={hideTip}
            style={{
              display: 'flex', alignItems: 'center', gap: 10, width: '100%', border: 0,
              background: 'transparent', padding: 6, borderRadius: R.control, fontFamily: 'inherit',
              cursor: 'pointer', textAlign: 'left', boxSizing: 'border-box',
              justifyContent: collapsed ? 'center' : 'flex-start',
            }}>
            {collapsed ? (
              <span style={{
                width: 30, height: 30, borderRadius: R.pill, background: BLUE, color: CARD_BG,
                fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>{initial}</span>
            ) : (
              <>
                {profile(false)}
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke={MUTED} strokeWidth="2" strokeLinecap="round"><path d="m6 9 6 6 6-6" /></svg>
              </>
            )}
          </button>

          {/*
            아바타 메뉴 — **body 에 띄운다**(Popover, 2026-11-25).
            전에는 사이드바 안의 absolute 였다. 사이드바는 overflow: hidden 이라 접힌 폭
            (64px) 밖으로 나간 부분이 잘려, 「정보 수정·로그아웃」이 반쯤만 보였다.
            SearchSelect·툴팁과 **같은 길**을 쓴다 — 바깥 클릭·Esc 도 Popover 가 맡는다.
            층은 사이드바 위·모달 아래다(Z.sidebarPanel).
          */}
          <Popover anchorRef={meRef} open={meOpen} onClose={() => setMeOpen(false)}
            align="start" prefer="top" width={160} gap={6}
            style={{
              background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.control,
              padding: 6, boxShadow: '0 4px 16px rgba(0,0,0,0.12)', zIndex: Z.sidebarPanel,
            }}>
            <button type="button" onClick={() => { setMeOpen(false); router.push('/account') }}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 10px', border: 'none', background: 'transparent', color: TEXT, fontWeight: 600, fontSize: 13, borderRadius: R.icon, cursor: 'pointer', fontFamily: 'inherit' }}>
              정보 수정
            </button>
            <button type="button" onClick={handleLogout}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 10px', border: 'none', background: 'transparent', color: DANGER, fontWeight: 600, fontSize: 13, borderRadius: R.icon, cursor: 'pointer', fontFamily: 'inherit' }}>
              로그아웃
            </button>
          </Popover>
        </div>
      </nav>

      {/* 접힌 사이드바의 이름표 — 사이드바가 overflow: hidden 이라 화면 기준으로 띄운다 */}
      {collapsed && tip && (
        <div role="tooltip" style={{
          position: 'fixed', left: SIDEBAR_COLLAPSED_WIDTH + 6, top: tip.top, transform: 'translateY(-50%)',
          zIndex: Z.sidebarPanel, pointerEvents: 'none',
          background: '#111827', color: CARD_BG, borderRadius: R.icon, padding: '5px 9px',
          fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
        }}>
          {tip.label}
        </div>
      )}

      {/* ── 모바일 드로어 — 닫혀 있어도 붙여 두고 translateX 로 민다(0.2s) ── */}
      {/* 닫혀 있으면 **그리지 않는다**(2026-11-25). 전에는 화면 왼쪽 밖(-304)에 선 채로
          남아 있었다 — 크로미움에서는 넘침이 아니지만, iOS 의 고무줄 스크롤에서 그 자리가
          가로 스크롤 폭으로 잡히는 일이 있다. 열 때 그리면 그런 자리가 아예 없다.
          (열림 전환은 transform 이라 첫 프레임에 -100% 에서 시작한다 — 움직임은 그대로다) */}
      <div className="ems-drawer-wrap" aria-hidden={!drawerOpen} style={{
        position: 'fixed', inset: 0, zIndex: Z.sidebarPanel,
        pointerEvents: drawerOpen ? 'auto' : 'none',
        display: drawerOpen ? 'block' : 'none',
      }}>
        <div
          onClick={() => setDrawerOpen(false)}
          style={{
            position: 'absolute', inset: 0, background: 'rgba(17,24,39,0.45)',
            opacity: drawerOpen ? 1 : 0, transition: 'opacity 0.2s ease',
          }}
        />
        <nav aria-label="주 메뉴" style={{
          position: 'absolute', top: 0, left: 0, width: DRAWER_WIDTH, height: '100%', boxSizing: 'border-box',
          background: BG, borderRight: `1px solid ${BORDER}`, padding: '14px 12px',
          display: 'flex', flexDirection: 'column', overflowY: 'auto',
          boxShadow: '0 16px 40px rgba(0,0,0,0.18)',
          transform: drawerOpen ? 'translateX(0)' : 'translateX(-100%)',
          transition: 'transform 0.2s ease',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '2px 4px 14px' }}>
            <div style={logoMark(32)} role="img" aria-label="아크레텍코리아" />
            <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 800, color: TEXT }}>아크레텍코리아</span>
              {renderDivision('mobile')}
            </div>
            <button type="button" aria-label="메뉴 닫기" onClick={() => setDrawerOpen(false)}
              style={{ width: 44, height: 44, border: 0, background: 'transparent', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>

          <button type="button" aria-label="검색" disabled
            style={{
              display: 'flex', alignItems: 'center', gap: 8, height: 44, padding: '0 12px',
              borderRadius: R.control, border: '1px solid #e3e5e9', background: CARD_BG, color: MUTED,
              fontSize: 14, fontFamily: 'inherit', cursor: 'default', width: '100%', boxSizing: 'border-box', textAlign: 'left',
            }}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <span>검색</span>
          </button>

          <div style={{ marginTop: 8 }}>{renderGroups(true)}</div>

          <div style={{ flexGrow: 1, minHeight: 12 }} />

          {bottomCount > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingBottom: 8 }}>
              {renderBottom(true)}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 6px 4px', borderTop: '1px solid #e6e8ec' }}>
            {profile(true)}
          </div>
          <div style={{ display: 'flex', gap: 6, padding: '6px 2px 2px' }}>
            <button type="button" onClick={() => { setDrawerOpen(false); router.push('/account') }}
              style={{ flex: 1, height: 40, border: `1px solid ${BORDER}`, background: CARD_BG, color: TEXT, fontWeight: 600, fontSize: 13, borderRadius: R.control, cursor: 'pointer', fontFamily: 'inherit' }}>
              정보 수정
            </button>
            <button type="button" onClick={handleLogout}
              style={{ flex: 1, height: 40, border: `1px solid ${BORDER}`, background: CARD_BG, color: DANGER, fontWeight: 600, fontSize: 13, borderRadius: R.control, cursor: 'pointer', fontFamily: 'inherit' }}>
              로그아웃
            </button>
          </div>
        </nav>
      </div>

    </>
  )
}
