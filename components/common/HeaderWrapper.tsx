// 로그인 영역의 껍데기 — 좌측 사이드바(PC) 또는 상단 바 + 드로어(모바일) + 본문.
// 공개 페이지(로그인·리드 등록)에서는 아무것도 감싸지 않고 본문만 전체 폭으로 둔다.
//
// 사이드바 접힘 상태를 여기서 들고 있다 — 사이드바 폭과 본문 여백이 함께 움직여야 하고,
// 저장·단축키도 한곳에 모아 두는 편이 낫기 때문이다.
//
// 접힘은 두 겹이다.
//   collapsed     — **사용자가 고른 값.** 계정별로 localStorage 에 저장한다
//                   (sidebar:collapsed:<engineer_id>). 손으로 바꾸면 **즉시** 저장되고,
//                   다음 로그인·새로고침·다른 메뉴에서도 그대로 남는다.
//   tempCollapsed — 화면별 임시 값(null 이면 저장값을 그대로 따른다). 화면 안에 자체 레일이 있어
//                   넓게 써야 하는 곳에서만 켜지고(lib/railPaths.ts), 그 화면을 벗어나면 null 로
//                   돌아가 저장값이 다시 드러난다.
//                   임시 값은 절대 저장하지 않는다 — 다음 로그인·다른 화면에 영향을 주면 안 된다.
//
// ── 「메뉴를 옮길 때마다 접는다」는 걷었다 (2026-12-02) ──────────────────────
//   2026-11-27 에 **모든 이동에서** 접게 했다. 그러면 고른 접힘이 한 번도 남지 않는다 —
//   Ctrl+B 로 펴 두고 다음 메뉴로 가면 다시 접혔고, 저장값은 화면에 드러날 틈이 없었다.
//   접힘은 사람이 고르는 것이다. 이제 이동은 접힘을 건드리지 않는다.
//   레일이 있는 화면에 **들어갈 때만** 임시로 접는다(그 화면은 본문이 넓어야 한다).
//
// ── 저장은 localStorage 뿐이다 ───────────────────────────────────────────────
//   engineers 에는 설정 칸이 없다(2026-12-02 읽기 확인 — 칸 20개에 설정용 칸 0). 생기면
//   그 칸과 맞추면 되는데, 지금은 **이 브라우저의 계정별 값**이 정본이다. 저장이 막힌
//   브라우저(비공개 모드)에서는 기억하지 못할 뿐 접기 자체는 그대로 된다.
'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import Sidebar, { COLLAPSE_EASE, COLLAPSE_MS, SIDEBAR_WIDTH, SIDEBAR_COLLAPSED_WIDTH } from '@/components/layout/Sidebar'
import NoticePopup from '@/components/common/NoticePopup'
import { isPublicPath } from '@/lib/publicPaths'
import { hasInnerRail } from '@/lib/railPaths'

/** 폭 경계. 이 아래는 상단 바 + 드로어, 위는 고정 사이드바. */
const MOBILE_MAX = 768

// 들어가면 사이드바를 접어 두는 화면 — 화면 안에 자체 레일이 있는 곳이다.
// 목록과 판정은 lib/railPaths.ts 한 곳에 있다(전자결재·의뢰서가 같은 것을 쓴다).
// 저장된 설정은 건드리지 않는다 — 이 화면을 벗어나면 원래대로 돌아온다.

/**
 * 접힘 상태 저장.
 *   sidebar:collapsed:<engineer_id> — 계정별 값(이것이 기준이다)
 *   sidebar:collapsed:last          — 직전 값. 첫 페인트에 쓴다.
 *
 * 직원 조회는 비동기라 첫 렌더에는 engineer_id 를 모른다. 그때 펼친 채로 그렸다가
 * 접힘으로 바뀌면 화면이 한 번 튄다. 그래서 계정과 무관한 직전 값을 따로 두고,
 * 계정이 확인되면 그 계정의 값으로 맞춘다(보통 같은 값이라 아무 일도 일어나지 않는다).
 */
const LAST_KEY = 'sidebar:collapsed:last'
const keyOf = (engineerId: number) => `sidebar:collapsed:${engineerId}`

function readFlag(key: string): boolean | null {
  try {
    const v = localStorage.getItem(key)
    return v === null ? null : v === '1'
  } catch {
    // 비공개 모드·저장소 차단. 접힘 상태를 기억하지 못할 뿐 화면은 그대로 동작한다.
    return null
  }
}
function writeFlag(key: string, value: boolean): void {
  try { localStorage.setItem(key, value ? '1' : '0') } catch { /* 저장 못 해도 접기는 동작한다 */ }
}

/** 입력 중에는 단축키를 먹지 않는다. */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || !el.tagName) return false
  const tag = el.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable
}

export default function HeaderWrapper({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  // 첫 렌더에서 바로 직전 값을 쓴다 — 펼침으로 그렸다가 접히는 깜빡임을 막는다.
  const [collapsed, setCollapsed] = useState(() => readFlag(LAST_KEY) ?? false)
  const [engineerId, setEngineerId] = useState<number | null>(null)
  // 화면별 임시 접힘. null 이면 저장값(collapsed)을 그대로 쓴다.
  // 첫 그림부터 맞춰 두어, 그런 화면을 바로 열었을 때 폈다가 접히는 움직임이 보이지 않게 한다.
  const [tempCollapsed, setTempCollapsed] = useState<boolean | null>(() => (hasInnerRail(pathname) ? true : null))
  /** 실제로 그리는 값 — 임시 값이 있으면 그것이 이긴다. */
  const shown = tempCollapsed ?? collapsed

  /**
   * 화면을 옮기면 **임시 값만** 다시 정한다 (2026-12-02).
   *
   * 레일이 있는 화면이면 그 화면에서만 접고(본문이 넓어야 한다), 그 밖의 화면에서는
   * null 로 돌려 **사람이 고른 저장값이 드러나게** 한다.
   *
   * ⚠ 2026-11-27 ~ 12-02 사이에는 **어느 이동에서든** 접었다. 그래서 Ctrl+B 로 펴 둔
   *   것이 다음 메뉴에서 되돌려졌고, 저장값은 드러날 틈이 없었다. 그 효과를 걷었다 —
   *   이동은 더 이상 사람이 고른 접힘을 건드리지 않는다.
   *
   * 폰 드로어는 이 값과 무관하다(.ems-drawer-wrap 은 따로 열고 닫는다).
   */
  useEffect(() => {
    setTempCollapsed(hasInnerRail(pathname) ? true : null)
  }, [pathname])

  // 계정이 확인되면 그 계정의 저장값으로 맞춘다(저장된 적이 없으면 지금 값을 그 계정 값으로 둔다).
  useEffect(() => {
    if (engineerId == null) return
    const mine = readFlag(keyOf(engineerId))
    if (mine === null) writeFlag(keyOf(engineerId), collapsed)
    else if (mine !== collapsed) setCollapsed(mine)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineerId])

  /**
   * 접기·펴기 — **손으로 바꾼 것은 늘 저장한다**(2026-12-02).
   *
   * 전에는 레일이 있는 화면에서 바꾼 것을 저장하지 않았다. 그런데 Ctrl+B 를 누른 사람은
   * 「이 화면에서만」이 아니라 「이렇게 쓰겠다」를 고른 것이다 — 그 뜻을 버리지 않는다.
   * 임시 값은 null 로 돌려 저장값이 바로 드러나게 한다(두 값이 어긋난 채 남지 않는다).
   */
  const toggle = () => {
    const next = !shown
    setTempCollapsed(null)
    setCollapsed(next)
    writeFlag(LAST_KEY, next)
    if (engineerId != null) writeFlag(keyOf(engineerId), next)
  }

  // Ctrl + \ — 입력칸에 있을 때는 무시한다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl+B(맥은 ⌘B). Ctrl+\ 도 그대로 둔다 — 쓰던 사람이 있다.
      const mod = e.ctrlKey || e.metaKey
      if (!mod || e.altKey) return
      const k = e.key.toLowerCase()
      if (k !== 'b' && k !== '\\') return
      // 글을 쓰는 중이면 아무 일도 하지 않는다.
      if (isTyping(e.target)) return
      // 파이어폭스는 Ctrl+B 가 북마크 사이드바를 연다 — 기본 동작을 막는다.
      e.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // toggle 이 보는 값(shown)이 바뀌면 처리기를 다시 단다 — 옛 값을 쥔 처리기가
    // 남으면 접힘이 한 번 뒤집힌 채로 토글된다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineerId, shown])

  if (isPublicPath(pathname)) return <>{children}</>

  // 공지 팝업도 여기에 둔다 — 로그인 영역에서만 렌더되고, 레이아웃에 붙어 있어
  // 화면을 옮겨 다녀도 다시 마운트되지 않는다(팝업이 매번 뜨지 않게 하는 조건).
  return (
    <>
      <style>{`
        /* 사이드바 폭과 본문 여백은 늘 같이 움직인다.
           폭·여백은 transform 처럼 합성만으로 그릴 수 없어(움직일 때마다 배치를 다시 계산한다)
           짧게 끊고 끝에서 부드럽게 멈추는 가속도를 쓴다.
           ★ 이 시간은 Sidebar.tsx 의 COLLAPSE_MS 와 항상 같아야 한다 —
             거기서 이 시간 동안에만 will-change 를 붙인다. 한쪽을 바꾸면 다른 쪽도 같이 바꾼다. */
        .ems-sidebar { width: ${SIDEBAR_WIDTH}px; padding: 12px 10px; transition: width ${COLLAPSE_MS}ms ${COLLAPSE_EASE}, padding ${COLLAPSE_MS}ms ${COLLAPSE_EASE}; }
        .ems-sidebar.collapsed { width: ${SIDEBAR_COLLAPSED_WIDTH}px; padding: 12px 8px; }
        /* 펼치는 동안 내용은 **펼쳐진 뒤의 폭**으로 미리 배치한다.
           collapsed 가 풀리는 순간 글자가 전부 되살아나는데, 그때 폭은 아직 64px 라
           좁은 폭에 맞춰 줄바꿈·말줄임이 일어났다가 폭이 커지면서 다시 펴진다
           (「아크레텍코리아」가 한 글자씩 세로로 늘어섰다 펴지던 것이 이것이다).
           내용 폭을 끝 모습으로 고정해 두면 배치가 처음부터 끝까지 그대로고,
           사이드바(overflow: hidden)가 넓어지는 만큼 왼쪽부터 드러난다 — 커튼이 열리듯.
           값은 펼친 폭에서 좌우 padding(10+10)을 뺀 내용 폭이다.
           접을 때는 .collapsed 가 즉시 붙어 이 규칙이 빠지므로 종전 동작 그대로다. */
        .ems-sidebar:not(.collapsed) > * { min-width: ${SIDEBAR_WIDTH - 20}px; }
        .ems-main { margin-left: ${SIDEBAR_WIDTH}px; transition: margin-left ${COLLAPSE_MS}ms ${COLLAPSE_EASE}; }
        .ems-main.collapsed { margin-left: ${SIDEBAR_COLLAPSED_WIDTH}px; }
        /* ★ 모바일 전용 껍데기(.ems-topbar · .ems-drawer-wrap)의 display 는 **여기에 두지 않는다**
           — app/globals.css 로 옮겼다(2026-11-26). 여기(본문 style)는 머리 스타일시트보다
           **뒤**라, PC 기본값을 여기 두고 폰 규칙을 머리에 두면 기본값이 늘 이긴다. 그래서
           11-25 에 앱바가 폰에서도 사라졌다. 두 규칙은 한 파일에 차례대로 있어야 한다.
           여기에 다시 쓰지 마라 — scripts/mobile-overflow-check.js 가 두 자리를 함께 본다. */
        /* 사이드바 가운데 메뉴 영역(.ems-nav-scroll)의 스크롤바 규칙은 여기에 두지 않는다.
           ★ Sidebar.tsx 의 MOTION_CSS 한곳에서만 정한다 — 여기에 같은 규칙을 다시 쓰면 안 된다.
           두 곳에 나뉘어 있으면 고칠 방법이 없어진다: 크로미움은 요소에 표준 속성
           (scrollbar-width·scrollbar-color)이 선언되어 있기만 하면 ::-webkit-scrollbar 규칙을
           통째로 무시하는데, 이 무시는 뒤에 오는 style 태그로 덮을 수 없다(캐스케이드 우선순위가
           아니라 스크롤바를 어느 방식으로 그릴지 고르는 단계다). 선언을 지우는 것만이 방법이다. */
        /* 알림 패널 — PC 는 사이드바 오른쪽 */
        .ems-notif { left: ${SIDEBAR_WIDTH + 6}px; top: 72px; width: 340px; }
        /* ★ 폰(≤${MOBILE_MAX})의 **껍데기 규칙은 여기에 없다** — app/globals.css 에 있다.
           ⚠ **이 주석 안에 꺾쇠(여는 부등호)를 한 글자도 적지 마라.** style 태그 안의 그 글자를
             서버는 CSS 이스케이프로 피해 적고 브라우저는 글자 그대로 넣는다 — 두 글자가
             달라져 **전 화면에 수화 오류 한 건**이 떴다(React #418). 2026-11-26 에 찾아
             고쳤다. 태그를 가리켜야 하면 「style 태그」처럼 **글로** 적는다.
           까닭(2026-11-26): 이 style 태그는 **본문 안에서** 그려진다. 머리의 스타일시트가
           아니라서, 느린 회선·캐시 miss·스트리밍 지연이면 **그 사이의 첫 페인트가 PC
           배치**다(.ems-main 의 왼쪽 여백 ${SIDEBAR_WIDTH}px). iOS Safari 는 그 순간 내용이
           화면보다 넓으면 **레이아웃 뷰포트를 넓힌 채로 둔다** — 그 뒤에 이 규칙이 와도
           「왼쪽 여백 크고 오른쪽이 잘린」 모습이 남는다(크로미움은 다시 줄여서 티가 안 난다).
           그래서 **폰으로 접는 세 줄만** 머리 스타일시트로 옮겼다. 여기 다시 쓰지 마라 —
           scripts/mobile-overflow-check.js 가 두 자리를 함께 본다. */
      `}</style>
      <Sidebar collapsed={shown} onToggle={toggle} onEngineerId={setEngineerId} />
      <div className={`ems-main${shown ? ' collapsed' : ''}`}>{children}</div>
      <NoticePopup />
    </>
  )
}
