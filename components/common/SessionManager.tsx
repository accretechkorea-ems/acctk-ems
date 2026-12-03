'use client'

// 무활동 자동 로그아웃 — **2분 전에 알리고**, 세는 일을 넓히고, 명함 검토 중에는 멈춘다.
//
// ── 2026-12-03 전수 조사로 고친 것 ────────────────────────────────────────
//   「사용 중인데 경고도 없이 튕겼다」의 가장 큰 몫은 **명함 묶음 읽기**였다.
//   500쪽이면 30분 전후가 걸리는데(lib/cardReview.ts) 그동안 사람은 보고만 있고,
//   읽기는 `fetch('/api/cards/ocr-bulk')` 로 나간다 — 그 호출이 활동으로 세어지지
//   않아 **읽는 동안 30분이 흘렀다.** 검토 상태는 메모리뿐이라 통째로 사라졌다.
//
//   그래서 넷을 바꿨다 —
//     ① **앱의 서버 호출도 활동**이다(같은 출처 /api/*, 폴링은 뺀다 — lib/session/idle.ts).
//     ② 명함 읽기·검토 화면에서는 **타이머를 멈춘다**(lib/session/pause.ts).
//     ③ 경고를 1분 전 → **2분 전**으로 당겼다. 1분은 자리를 비운 사람이 못 본다.
//     ④ 다른 탭의 활동을 **그 자리에서** 받는다(storage 이벤트). 전에는 다음 10초 검사를
//        기다렸고, 그 사이에 다른 탭이 경고를 띄웠다.
//
// ── 지금 규칙 ──────────────────────────────────────────────────────────────
//   보이는 탭   28분 → 경고 모달(「계속 사용」) · 30분 → 로그아웃(reason=idle)
//   숨은 탭     **아무것도 하지 않는다.** 돌아온 순간(visibilitychange) 경과를 다시 재서
//               한도를 넘었으면 로그아웃, 경고 구간이면 모달.
//   다른 탭     한 탭이 무활동으로 끊으면 SIGNED_OUT 을 받아 같은 곳으로 간다.
//               저장 안 한 일이 있으면(명함 검토) **먼저 알린다.**
//   연장        활동 여섯 가지와 「계속 사용」이 localStorage 의 lastActivity 를 갱신한다.
//               그 칸은 탭이 공유하므로 **모든 탭의 타이머가 함께 연장된다.**
//   끄기        NEXT_PUBLIC_IDLE_LOGOUT_MINUTES=0 이면 무활동 로그아웃이 없다.
//
//   숨은 탭에서 바로 끊지 않으므로, 탭을 열어 둔 채 30분이 지나면 세션은 돌아올 때까지
//   살아 있다. 돌아오는 즉시 끊기고 이유가 보인다 — 조용히 끊고 이유를 못 보여 주는
//   종전 동작보다 이쪽이 낫다고 보았다.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { isPublicPath } from '@/lib/publicPaths'
import ModalOverlay from './ModalOverlay'
import ModalCard, { keepPads } from './ModalCard'
import { Z } from '@/lib/zIndex'
import { R } from '@/lib/radius'
import { guardRestoredPage, logout, loginPathFor, recordLogout } from '@/lib/session/logout'
import {
  ACTIVITY_KEY, CAPTURE_EVENTS, DIRECT_EVENTS, IDLE_FLAG, IDLE_FLAG_TTL,
  KEEP_USING_LABEL, THROTTLED_EVENTS, THROTTLE_MS, TICK_MS, WARN_BEFORE_MS,
  countsAsActivity, idleMinutes, idleVerdict, warnBody, warnTitle,
} from '@/lib/session/idle'
import { idleHolders, isIdleHeld, onIdleHoldChange } from '@/lib/session/pause'
import { BLUE, BLUE_HOVER, SUB, TEXT } from '@/components/common/ui'

/** 한도(ms). 0 이면 무활동 로그아웃이 없다. 빌드 때 정해진다(NEXT_PUBLIC_). */
const LIMIT_MS = idleMinutes(process.env.NEXT_PUBLIC_IDLE_LOGOUT_MINUTES) * 60 * 1000

/** /login 이 읽는 사유 값. 로그인 화면이 이 글자로 안내를 낸다. */
export const IDLE_REASON = 'idle'
/** 무활동으로 끊겼을 때 가는 곳. 사유는 lib/session/logout.ts 가 붙인다. */
export const IDLE_LOGIN_PATH = loginPathFor('idle')

export default function SessionManager() {
  const router = useRouter()
  const pathname = usePathname()
  const supabase = createClient()
  // 공개 페이지는 로그인 세션이 없다. 감시를 걸어두면 외부 방문자가 폼을 오래 붙들고 있을 때
  // 자동 로그아웃 안내가 뜨고 /login 으로 튕긴다. 훅 순서는 유지한 채 동작만 건너뛴다.
  const isPublic = isPublicPath(pathname)
  /** 꺼 두었나 — 환경변수 0. 훅은 그대로 걸고 하는 일만 건너뛴다. */
  const off = LIMIT_MS <= 0

  const [warnOpen, setWarnOpen] = useState(false)
  const [leftMs, setLeftMs] = useState(WARN_BEFORE_MS)
  // 로그아웃을 두 번 하지 않게. 10초 검사와 visibilitychange 가 겹칠 수 있다.
  const leavingRef = useRef(false)

  /** 마지막 활동으로부터 지난 시간(ms). 값이 없으면 0 — 막 들어온 것으로 본다. */
  const idleFor = () => {
    try {
      const raw = Number(localStorage.getItem(ACTIVITY_KEY))
      if (!Number.isFinite(raw) || raw <= 0) return 0
      return Date.now() - raw
    } catch {
      // 저장소가 막혀 있으면 **쉰 적 없는 것으로 본다** — 못 재는 것을 근거로 쫓아내지 않는다.
      return 0
    }
  }

  const touch = useCallback(() => {
    try { localStorage.setItem(ACTIVITY_KEY, String(Date.now())) } catch { /* 못 적어도 돈다 */ }
    // 경고가 떠 있었다면 닫는다 — 사람이 돌아왔다. 다음 검사(최대 10초)를 기다리지 않는다.
    // 이미 false 면 React 가 다시 그리지 않으므로 조건 없이 부른다(마우스 이동마다 온다).
    setWarnOpen(false)
  }, [])

  /**
   * 무활동으로 끊는다. 다른 탭이 사유를 알 수 있게 표식을 먼저 남긴다.
   *
   * 끊는 일 자체는 **공용 한 길**이 한다(lib/session/logout.ts) — 사이드바의 로그아웃과
   * 같은 함수이고, 사유를 반드시 받는다.
   */
  const logoutIdle = useCallback(async () => {
    if (leavingRef.current) return
    leavingRef.current = true
    setWarnOpen(false)
    try { localStorage.setItem(IDLE_FLAG, String(Date.now())) } catch { /* 표식을 못 남겨도 끊는다 */ }
    await logout(supabase, 'idle')
  }, [supabase])

  /**
   * 지금 상태를 판정한다 — 10초마다, 그리고 탭으로 **돌아온 순간**.
   *
   * 판정은 순수 함수가 한다(lib/session/idle.ts 의 idleVerdict) — 멈춤·꺼짐·숨은 탭·
   * 경고 구간을 한 자리에서 가른다. 하네스가 그 함수를 그대로 돌린다.
   */
  const check = useCallback(() => {
    const idleMs = idleFor()
    const verdict = idleVerdict({
      idleMs,
      limitMs: LIMIT_MS,
      visible: typeof document === 'undefined' || document.visibilityState === 'visible',
      paused: isIdleHeld(),
    })
    if (verdict === 'logout') { void logoutIdle(); return }
    if (verdict === 'warn') {
      setLeftMs(Math.max(0, LIMIT_MS - idleMs))
      setWarnOpen(true)
      return
    }
    setWarnOpen(false)
  }, [logoutIdle])

  // ── 활동 기록 ──────────────────────────────────────────────────────────
  //
  // ⚠ 2026-11-27(묶음5 8) — 「쓰고 있는데 튕긴다」 신고의 한 몫이 여기 있었다.
  //
  //   ① 듣는 일이 **click · keydown · mousemove** 셋뿐이었다. 긴 표를 **굴려** 읽거나
  //      폰에서 **쓸어 넘기는** 동안에는 활동으로 세어지지 않았다.
  //   ② **거품 단계**로 듣고 있었다. 가는 길에 누가 stopPropagation 을 부르면 그 누름은
  //      window 까지 오지 않는다 — 이 저장소에도 그런 자리가 여럿이다(표의 체크칸,
  //      트리의 화살표, 목록 줄 안의 링크…). 그래서 **잡는 단계**(capture)로 듣는다.
  //   ③ 탭으로 **돌아온 것**도 활동이다.
  //
  //   굴리기·포인터 이동처럼 쏟아지는 일은 **10초에 한 번만** 기록한다(localStorage 쓰기다).
  useEffect(() => {
    if (isPublic || off) return
    let lastThrottled = 0
    const throttled = () => {
      const now = Date.now()
      if (now - lastThrottled < THROTTLE_MS) return
      lastThrottled = now
      touch()
    }

    try {
      localStorage.setItem(ACTIVITY_KEY, String(Date.now()))
      // 지난 무활동 표식은 지운다. 남겨 두면 끊긴 뒤 바로 다시 로그인하고 **손으로** 로그아웃한
      // 경우(15초 안)에 다른 탭이 「30분 동안 활동이 없어」라는 거짓 사유를 보게 된다.
      localStorage.removeItem(IDLE_FLAG)
    } catch { /* 저장소가 막혀 있어도 아래 감시는 걸린다 */ }

    // 바로 기록하는 일 — 사람이 **뜻을 가지고** 한 것이다.
    for (const ev of DIRECT_EVENTS) window.addEventListener(ev, touch, CAPTURE_EVENTS)
    // 쏟아지는 일 — 10초에 한 번.
    for (const ev of THROTTLED_EVENTS) window.addEventListener(ev, throttled, CAPTURE_EVENTS)

    return () => {
      for (const ev of DIRECT_EVENTS) window.removeEventListener(ev, touch, CAPTURE_EVENTS)
      for (const ev of THROTTLED_EVENTS) window.removeEventListener(ev, throttled, CAPTURE_EVENTS)
    }
  }, [isPublic, off, touch])

  /**
   * ── 앱의 **서버 호출**도 활동이다 (2026-12-03) ─────────────────────────
   *
   * 여기가 이번 조사의 핵심이다. 명함 500쪽을 읽는 30분 동안 사람은 **보고만 있고**,
   * 일은 `fetch('/api/cards/ocr-bulk')` 가 한다. 그 호출을 세지 않아 읽는 중에 끊겼다.
   *
   * 한 자리에서 세려고 `window.fetch` 를 **한 겹 감싼다.** 호출하는 자리가 100곳이 넘어
   * (createClient 103회·fetch 수백 곳) 자리마다 고치는 길은 빠뜨리게 된다.
   *
   * ⚠ 무엇을 세는지가 **전부**다 — 세는 범위를 넓히면 세션이 영원해진다.
   *   · 같은 출처 `/api/*` 만. 바깥(Supabase REST·환율·지도)은 세지 않는다 —
   *     그중에 **토큰 자동 갱신**이 있어서, 그것을 세면 아무도 안 쓰는 탭이 스스로 산다.
   *   · 폴링·기록용 호출은 뺀다(lib/session/idle.ts 의 BACKGROUND_PATHS).
   *   · **성공한 호출만** 센다(응답이 왔다 = 서버가 일을 했다).
   *
   * 되돌릴 수 있게 원래 함수를 들고 있다가 떼어 낼 때 되돌린다.
   */
  useEffect(() => {
    if (isPublic || off) return
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') return
    const original = window.fetch
    const wrapped: typeof window.fetch = async (input, init) => {
      const res = await original(input, init)
      try {
        const url = typeof input === 'string' ? input
          : input instanceof URL ? input.toString()
            : (input as Request).url
        if (res.ok && countsAsActivity(url)) touch()
      } catch { /* 주소를 못 읽어도 응답은 그대로 돌려준다 */ }
      return res
    }
    window.fetch = wrapped
    return () => {
      // 다른 누가 또 감쌌으면 건드리지 않는다 — 남의 겹을 벗기면 그쪽이 깨진다.
      if (window.fetch === wrapped) window.fetch = original
    }
  }, [isPublic, off, touch])

  // ── 검사 — 10초마다 + 탭으로 돌아올 때 + 다른 탭의 활동 ────────────────
  useEffect(() => {
    if (isPublic || off) return
    const interval = setInterval(check, TICK_MS)
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      // 돌아온 것도 **활동**이다 — 다만 돌아오기 전의 경과는 그대로 판정해야 하므로
      // **판정을 먼저** 하고, 끊을 일이 아니면 그때 시계를 되돌린다.
      check()
      if (!leavingRef.current && idleFor() < LIMIT_MS) touch()
    }
    /**
     * 다른 탭이 활동을 적으면 **그 자리에서** 받는다 (2026-12-03).
     * 전에는 다음 10초 검사를 기다렸고, 그 사이에 이 탭이 경고를 띄웠다 —
     * 옆 창에서 한참 일하고 있는데 이 창에 「2분 뒤 로그아웃」이 떴다.
     */
    const onStorage = (e: StorageEvent) => {
      if (e.key !== ACTIVITY_KEY) return
      check()
    }
    /** 멈춤이 풀리면(명함 화면을 떠났다) 바로 다시 센다. */
    const offHold = onIdleHoldChange(check)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('storage', onStorage)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('storage', onStorage)
      offHold()
    }
  }, [isPublic, off, check, touch])

  // ── 뒤로 가기로 **되살아난** 화면 ────────────────────────────────────
  // 로그아웃한 뒤 뒤로 가기를 누르면 브라우저가 보호 화면을 그림째 되살릴 수 있다
  // (bfcache — 자바스크립트도 미들웨어도 다시 돌지 않아 옛 화면이 그대로 보인다.
  //  iOS Safari 가 특히 적극적이다). 되살아난 순간에만 세션을 다시 본다.
  useEffect(() => guardRestoredPage(supabase, () => isPublic), [isPublic, supabase])

  // ── 다른 탭에서 끊긴 경우 ─────────────────────────────────────────────
  // 무활동 표식이 방금 찍힌 것이면 같은 곳으로 간다. 표식이 없으면(= 손으로 한 로그아웃)
  // 종전처럼 그대로 둔다 — 그 흐름은 사이드바가 제 갈 곳으로 보낸다.
  //
  // ⚠ **저장 안 한 일이 있으면 먼저 알린다**(2026-12-03). 명함 검토 중이면 그 탭의
  //   상태는 메모리에 있다 — 아무 말 없이 로그인 화면으로 바꾸면 그 일이 사라진 것처럼
  //   보인다. 멈춤을 잡고 있는 자리가 곧 「저장 안 한 일」이다(lib/session/pause.ts).
  useEffect(() => {
    if (isPublic) return
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT') return
      let at = NaN
      try { at = Number(localStorage.getItem(IDLE_FLAG)) } catch { /* 못 읽으면 손으로 본다 */ }
      if (!Number.isFinite(at) || Date.now() - at > IDLE_FLAG_TTL) return
      leavingRef.current = true
      setWarnOpen(false)
      /**
       * **이 탭의 사유를 따로 적는다** — 이 창에서 끊은 것이 아니라 다른 창에서 끊겼다.
       * 저장 안 한 일을 잡고 있었으면(명함 검토) 그 목록도 함께 적힌다. 로그인 화면이
       * 「다른 창에서 로그아웃되었습니다 · 그 작업은 저장되지 않았습니다」를 보여 준다.
       *
       * 모달을 띄우고 기다리지 않는다 — 그 사이 세션은 이미 없어서 화면이 아무것도 못 한다.
       */
      const held = idleHolders()
      if (held.length > 0) {
        console.warn('[session] 다른 창에서 로그아웃됐다 — 이 창에 저장 안 한 일이 있다', { held })
      }
      try {
        recordLogout('remote_signed_out', window.location.pathname + window.location.search, Date.now(), held)
      } catch { /* 못 적어도 옮긴다 */ }
      router.replace(loginPathFor('remote_signed_out'))
    })
    return () => { listener.subscription.unsubscribe() }
  }, [isPublic, router, supabase])

  if (!warnOpen) return null

  // 경고 모달 — 확인 창(ConfirmDialog)과 같은 모양·같은 층(Z.confirm)이다. 단추는 하나다:
  // 「취소」가 뜻을 가질 자리가 아니다(아무것도 하지 않으면 2분 뒤에 끊긴다).
  // 바깥을 눌러도 「계속 사용」으로 본다 — 누른 것 자체가 활동이다.
  return (
    <ModalOverlay onClose={touch} style={{ zIndex: Z.confirm }}>
      {/* 구조는 공용 카드가 든다. ✕ 는 두지 않는다 — 이 창의 길은 「계속 사용」 하나이고,
          바깥을 누르거나 Esc 를 눌러도 같은 일(touch)을 한다.
          여백·글자는 옛 값 그대로(padding 24 · 머리 10 · 바닥 0).
          모션도 공용 한 가지를 쓴다 — 여기만 따로 두었던 session-warn-in 은 걷었다. */}
      <ModalCard
        width={400}
        closeX={false}
        {...keepPads({ x: 24, top: 24, bottom: 24 }, 10, 0)}
        title={<>
          <div style={{ fontSize: 16, fontWeight: 700, color: TEXT, letterSpacing: '-0.2px' }}>
            {warnTitle(leftMs)}
          </div>
        </>}
        footer={<>
          <button
            autoFocus
            onClick={touch}
            onMouseEnter={e => { e.currentTarget.style.background = BLUE_HOVER }}
            onMouseLeave={e => { e.currentTarget.style.background = BLUE }}
            style={{
              padding: '9px 18px', background: BLUE, color: '#fff', borderRadius: R.icon,
              border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13,
              fontFamily: 'inherit', transition: 'background 0.15s ease',
            }}
          >
            {KEEP_USING_LABEL}
          </button>
        </>}
      >
        <div style={{ fontSize: 13, color: SUB, lineHeight: 1.6, marginBottom: 22 }}>
          {warnBody(LIMIT_MS)}
        </div>
      </ModalCard>
    </ModalOverlay>
  )
}
