'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { isMobileViewport } from '@/lib/viewport'
import { invalidateMe, loadMe } from '@/lib/appData/me'
import { canViewCustomers } from '@/lib/permissions'
import { DIVISION_HOME, canSwitchDivision, divisionViewOf, readSavedDivision } from '@/lib/division'
import { IDLE_REASON } from '@/components/common/SessionManager'
import { RESIGNED_MESSAGE, RESIGNED_REASON } from '@/lib/accountRules'
import { R } from '@/lib/radius'
import StandaloneNote from '@/components/auth/StandaloneNote'
import LastLogoutNote from '@/components/auth/LastLogoutNote'
import { LOGIN_FAIL_MESSAGE } from '@/lib/loginGate'
import { MUTED } from '@/components/common/ui'

function LoginPageInner() {
  const router = useRouter()
  const supabase = createClient()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  /**
   * 왜 이 화면에 왔는가 — ?reason=idle 이면 30분 무활동으로 끊긴 것이다
   * (components/common/SessionManager.tsx 가 그 주소로 보낸다).
   *
   * 토스트가 아니라 **폼 위 고정 문구**다. 돌아와서 화면을 보는 시점이 몇 분 뒤일 수도
   * 있어 잠깐 뜨고 사라지는 안내는 못 본다. 로그인에 성공하면 이 화면을 떠나므로
   * 따로 지울 일이 없다.
   */
  const reason = useSearchParams().get('reason')
  const idleLogout = reason === IDLE_REASON
  /**
   * **마지막으로 어떻게 끊겼나** — 사유·시각·화면을 작은 회색 글씨로 한 줄 (2026-12-03).
   *
   * 왜 필요한가 — 「경고도 없이 튕겼다」는 신고를 받아도 **어느 길로 끊겼는지 알 수가
   * 없었다.** /login 으로 보내는 자리가 여섯인데 사유를 붙이던 자리는 둘뿐이었다.
   * 이제 끊는 자리마다 사유를 적고(lib/session/logout.ts), 그것을 여기 보여 준다 —
   * 사람이 그 한 줄을 그대로 전해 주면 어느 줄에서 끊겼는지 바로 안다.
   *
   * ⚠ 주소의 ?reason= 이 아니라 **저장해 둔 기록**을 읽는다. 주소는 지워지거나 다른
   *   화면을 거치며 사라지지만 기록은 하루 남는다. 첫 그림에는 넣지 않는다(서버가
   *   알 수 없는 값이라 수화가 어긋난다) — 그래서 효과로 한 번 읽는다.
   */
  //   (components/auth/LastLogoutNote.tsx 가 그 한 줄을 그린다)
  /** 퇴사 계정이라 끊겨 돌아온 것인가 — 미들웨어가 ?reason=resigned 로 보낸다. */
  const resignedOut = reason === RESIGNED_REASON

  const handleLogin = async () => {
    setError('')
    setLoading(true)

    /**
     * ── **라우트를 지나 로그인한다** (2026-12-03, 보안 2-2) ──────────────────
     *
     *   전에는 여기서 `supabase.auth.signInWithPassword` 를 **바로** 불렀다. 그 길에는
     *   우리 코드가 없어서 비밀번호를 몇 번 틀렸는지 **셀 자리가 아예 없었다** —
     *   무차별 대입을 늦추는 것이 하나도 없었다.
     *
     *   이제 `/api/login` 이 주소·계정마다 세고(5회/10분 · 20회/10분), 넘으면
     *   429 와 함께 「N분 뒤에」를 돌려준다. 통과하면 **토큰만** 받아 오고,
     *   쿠키는 여기서 `setSession` 이 심는다 — @supabase/ssr 의 쿠키 꼴을 아는
     *   쪽이 하나여야 한다.
     *
     * ⚠ 이 문턱은 **우리 화면을 쓰는** 대입만 늦춘다. anon 키가 공개 값이라
     *   공격자는 Supabase 를 직접 두드릴 수 있다 — 그쪽은 Supabase 대시보드의
     *   Authentication → Rate Limits 로 막는다(app/api/login/route.ts 머리글).
     */
    const res = await fetch('/api/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }).catch(() => null)
    const got = res ? await res.json().catch(() => null) as
      { ok?: boolean; error?: string; access_token?: string; refresh_token?: string } | null : null
    if (!res || !got?.ok || !got.access_token || !got.refresh_token) {
      setLoading(false)
      // 라우트가 준 말을 그대로 — 「틀렸다」와 「잠시 뒤에」를 그쪽이 가린다.
      setError(got?.error ?? LOGIN_FAIL_MESSAGE)
      return
    }
    const { data, error } = await supabase.auth.setSession({
      access_token: got.access_token,
      refresh_token: got.refresh_token,
    })
    if (error || !data.session) {
      setLoading(false)
      setError(LOGIN_FAIL_MESSAGE)
      return
    }

    // 첫 화면은 사업부로 먼저 가른다(lib/division.ts).
    //   반도체 — 반도체 시작 화면(/contact/semi). 계측 홈(/dashboard)은 반도체 메뉴가 아니다.
    //            전환 가능 팀(teams.can_switch_division)은 사이드바에서 마지막으로 고른 사업부,
    //            고른 적이 없으면 본인 팀의 사업부를 본다. 그 밖의 사람은 본인 팀의 사업부.
    //   계측   — 종전 그대로. 모바일은 현장 서비스 인원만 쓰므로 첫 화면을 고객사 현황으로 연다.
    //            단, 고객사 열람 권한이 없는 팀(영업관리 등)이 모바일로 들어오면 막힌 화면을
    //            마주치게 되므로 그때는 기존대로 본인 페이지로 보낸다.
    // 본인 정보는 **공통 층**에서 읽는다(lib/appData/me.ts). 여기서 따로 조회하지 않는
    // 이유 — 다음 화면의 MeProvider 가 같은 약속(Promise)을 받아 **조회를 한 번도 하지
    // 않는다**. 예전에는 이 화면이 engineers·teams 를 읽고, 홈에 가서 MeProvider 가
    // auth/user·engineers 를 또 읽어 사슬이 두 벌이었다(docs/perf/login-flow.md).
    //
    // invalidateMe() 가 먼저다 — 캐시를 버리는 때 셋 중 하나가 「로그인」이다.
    invalidateMe()
    let target = '/dashboard'
    if (data.user?.email) {
      const { me, error: meError } = await loadMe()
      // 퇴사 처리된 계정 — 비밀번호가 맞아도 들여보내지 않는다. 세션을 바로 지운다
      // (지우지 않으면 쿠키가 남아 미들웨어가 매 이동마다 돌려보내는 모양이 된다).
      if (meError === RESIGNED_MESSAGE) {
        await supabase.auth.signOut()
        invalidateMe()
        setLoading(false)
        setError(RESIGNED_MESSAGE)
        return
      }
      /**
       * 첫 화면은 **제 사업부의 시작 화면**이다(2026-12-02).
       * 사업부도 글자도 divisionViewOf 한 곳에서 받는다 — 사이드바와 같은 답이 나온다.
       * 소속이 한쪽이면 저장값이 달라도 소속을 따르므로, 반도체 팀 사람은 첫 로그인부터
       * 반도체 시작 화면으로 간다.
       */
      const saved = me && canSwitchDivision(me) ? readSavedDivision(me.engineer_id) : null
      const division = divisionViewOf(me, saved).division
      const home = division ? DIVISION_HOME[division] : null
      if (home && home !== '/dashboard') target = home
      else if (isMobileViewport() && canViewCustomers(me)) target = '/'
    }

    setLoading(false)
    // router.refresh() 는 부르지 않는다 — push 가 이미 새 쿠키로 그 경로의 RSC 를 받아
    // 오는데, refresh 가 같은 것을 한 번 더 받아 왔다(측정에서 /dashboard?_rsc 두 번).
    // 화면들은 모두 'use client' 이고 자료는 브라우저가 읽으므로 다시 받을 것이 없다.
    router.push(target)
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#111',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 380,
          padding: 32,
          background: '#1c1c1c',
          borderRadius: R.modal,
          border: '0.5px solid #2a2a2a',
        }}
      >
        <div style={{ marginBottom: 28, textAlign: 'center' }}>
          <div
            style={{
              fontSize: 11,
              color: '#555',
              letterSpacing: '0.08em',
              marginBottom: 6,
            }}
          >
            ACCRETECH KOREA
          </div>
          <div style={{ fontSize: 22, fontWeight: 500, color: '#f0f0f0' }}>
            로그인
          </div>
        </div>

        {idleLogout && (
          <div
            style={{
              marginBottom: 16, padding: '10px 12px', background: '#111',
              border: '0.5px solid #2a2a2a', borderRadius: R.tile,
              fontSize: 12, lineHeight: 1.6, color: MUTED, textAlign: 'center',
            }}
          >
            30분 동안 활동이 없어 자동 로그아웃되었습니다.
          </div>
        )}
        {/* 퇴사로 끊겨 돌아온 경우 — 무활동 안내와 같은 자리·같은 모양이다. */}
        {resignedOut && (
          <div
            style={{
              marginBottom: 16, padding: '10px 12px', background: '#111',
              border: '0.5px solid #2a2a2a', borderRadius: R.tile,
              fontSize: 12, lineHeight: 1.6, color: MUTED, textAlign: 'center',
            }}
          >
            퇴사 처리된 계정입니다. 관리자에게 문의해 주세요.
          </div>
        )}

        <div style={{ display: 'grid', gap: 12 }}>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="아이디"
            style={{
              width: '100%',
              padding: '12px 14px',
              background: '#111',
              border: '0.5px solid #2a2a2a',
              borderRadius: R.tile,
              color: '#f0f0f0',
              fontSize: 14,
              boxSizing: 'border-box',
              outline: 'none',
            }}
          />

          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="비밀번호"
            onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
            style={{
              width: '100%',
              padding: '12px 14px',
              background: '#111',
              border: '0.5px solid #2a2a2a',
              borderRadius: R.tile,
              color: '#f0f0f0',
              fontSize: 14,
              boxSizing: 'border-box',
              outline: 'none',
            }}
          />

          {error && (
            <div style={{ fontSize: 12, color: '#ef4444', textAlign: 'center' }}>
              {error}
            </div>
          )}

          <button
            onClick={handleLogin}
            disabled={loading}
            style={{
              width: '100%',
              padding: '12px',
              background: '#fff',
              color: '#111',
              border: 'none',
              borderRadius: R.tile,
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
              opacity: loading ? 0.7 : 1,
              marginTop: 4,
            }}
          >
            {loading ? '로그인 중...' : '로그인'}
          </button>
        </div>

        {/* 홈 화면 앱(standalone)일 때만 한 줄 — Safari 와 로그인이 따로라는 안내.
            첫 그림에는 없다(서버가 알 수 없는 값이라 수화가 어긋난다). */}
        <StandaloneNote />

        {/* 마지막 로그아웃 — 사유·시각·화면. 신고할 때 그대로 읽어 주면 된다. */}
        <LastLogoutNote />
      </div>
    </div>
  )
}
// useSearchParams 는 Suspense 경계 안에서만 쓸 수 있다(견적·리드 화면과 같은 방식).
// 이 화면은 ?reason=idle 로 「왜 로그아웃됐는지」를 받는다.
export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', background: '#111' }} />}>
      <LoginPageInner />
    </Suspense>
  )
}
