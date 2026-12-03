'use client'

/**
 * **마지막으로 어떻게 끊겼나** — 로그인 화면 아래 작은 회색 글씨 (2026-12-03).
 *
 * ── 왜 필요한가 ────────────────────────────────────────────────────────────
 *   「사용 중인데 경고도 없이 튕겼다」는 신고를 받아도 **어느 길로 끊겼는지 알 수가
 *   없었다.** /login 으로 보내는 자리가 여섯인데 사유를 붙이던 자리는 둘뿐이었고,
 *   그 사유도 주소의 ?reason= 이라 다른 화면을 한 번 거치면 사라졌다.
 *
 *   이제 끊는 자리마다 사유를 적어 두고(lib/session/logout.ts) 그것을 여기 보여 준다.
 *   사람이 이 한 줄을 그대로 전해 주면 어느 줄에서 끊겼는지 바로 안다.
 *
 * ── 왜 useSyncExternalStore 인가 ──────────────────────────────────────────
 *   저장소는 **브라우저만 아는 값**이다. 서버가 그린 것과 다르면 수화가 어긋난다.
 *   이 훅은 서버 몫의 답을 따로 받는다 — 서버는 빈 글자로 그리고 브라우저는 처음부터
 *   제 값을 쓴다(components/auth/StandaloneNote.tsx 와 같은 길이다).
 *
 *   ⚠ getSnapshot 은 **같은 값이면 같은 글자**를 돌려줘야 한다(React 가 identity 로
 *     견준다). 그래서 객체가 아니라 **글자 한 덩이**를 돌려준다.
 */

import { useSyncExternalStore } from 'react'
import { lastLogoutSnapshot } from '@/lib/session/reasons'
import { TEXT_DISABLED } from '@/lib/textTokens'

/** 로그인 화면에 있는 동안 바뀌지 않는다 — 구독할 것이 없다. */
const subscribe = (): (() => void) => () => {}

/** 서버의 답 — 알 수 없으니 **없는 것으로** 그린다. */
const getServerSnapshot = (): string => ''

export default function LastLogoutNote() {
  const text = useSyncExternalStore(subscribe, lastLogoutSnapshot, getServerSnapshot)
  if (!text) return null

  return (
    <div
      style={{
        marginTop: 14, fontSize: 11, lineHeight: 1.6, color: TEXT_DISABLED,
        textAlign: 'center', whiteSpace: 'pre-line',
      }}
    >
      {text}
    </div>
  )
}
