'use client'

/**
 * **새 비밀번호를 정하는 화면** — 관리자가 초기화해 준 뒤 한 번 지난다 (2026-11-26).
 *
 * ── 왜 따로 있나 ───────────────────────────────────────────────────────────
 *   내 정보(/account)의 비밀번호 바꾸기는 **지금 비밀번호**를 함께 묻는다. 여기는 그것을
 *   묻지 않는다 — 방금 받은 임시값으로 **이미 들어와 있는 사람**이고, 임시값을 한 번 더
 *   적으라고 하는 것은 아무것도 지키지 못한다. 대신 여기서 벗어날 수 없다:
 *   미들웨어가 표식(must_change_password)이 켜진 사람을 어느 화면에서든 이리로 보낸다.
 *
 * ── 「이동 중…」에서 멈췄던 일 (2026-12-02) ────────────────────────────────
 *   표식을 **화면이** 껐는데, engineers 는 열 단위로 권한을 주는 표라 로그인 사용자의
 *   조회가 42501 로 거절됐다(그 칸에 grant update 를 주지 않았다). 실패를 로그로만
 *   남기고 옮기니 미들웨어가 다시 이리로 돌려보냈고, **같은 주소**라 화면이 그대로
 *   서서 멈췄다. 이제 셋을 바꿨다 —
 *     ① 표식은 서버 라우트(service role)가 끈다. 성공 응답을 **받은 뒤에** 움직인다.
 *     ② 옛 토큰으로 판정하지 않게 refreshSession 을 한 번 지난다.
 *     ③ 옮기는 것은 **통째로**다(window.location) — 화면 안 이동은 미들웨어가 되돌려
 *       보낼 때 아무 일도 일어나지 않은 것처럼 보인다. 그리고 실패해도 멈추지 않는다:
 *       「바뀌었습니다. 다시 로그인해 주세요」를 적고 로그인 화면으로 보낸다.
 *
 * ── 규칙은 그대로다 ────────────────────────────────────────────────────────
 *   길이 기준은 lib/accountRules.ts 한 곳이다(PASSWORD_MIN). 내 정보 화면과 같은 값·같은 문구다.
 */

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { PASSWORD_MIN, PASSWORD_SHORT_MESSAGE, isPasswordLongEnough } from '@/lib/accountRules'
import { invalidateMe } from '@/lib/appData/me'
import { CLEAR_FLAG_PATH } from '@/lib/accountRules'
import { R } from '@/lib/radius'
import { BLUE, BORDER, CARD_BG, DANGER, PAGE_BG, SUB, TEXT } from '@/components/common/ui'


const inputStyle = {
  width: '100%', padding: '10px 12px', boxSizing: 'border-box' as const,
  border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 14,
  color: TEXT, background: CARD_BG, outline: 'none', fontFamily: 'inherit',
}

/** 바꾼 뒤 보여 줄 한 줄. 멈춤이 없다 — 어느 쪽이든 다음 화면이 있다. */
const DONE_MESSAGE = '바꿨습니다. 이동 중…'
export const RELOGIN_MESSAGE = '바뀌었습니다. 다시 로그인해 주세요'

export default function ChangePasswordPage() {
  const supabase = createClient()
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<'done' | 'relogin' | null>(null)

  const save = async () => {
    setError(null)
    if (!isPasswordLongEnough(next)) { setError(PASSWORD_SHORT_MESSAGE); return }
    if (next !== again) { setError('새 비밀번호가 일치하지 않습니다.'); return }
    setSaving(true)

    const { error: upErr } = await supabase.auth.updateUser({ password: next })
    if (upErr) {
      setSaving(false)
      setError(upErr.message || '비밀번호를 바꾸지 못했습니다.')
      return
    }

    // 표식을 끈다 — **서버가** 끈다(열 권한이 없어 화면에서는 거절된다).
    // 성공 응답을 받은 뒤에야 움직인다. 표식이 켜진 채 옮기면 미들웨어가 되돌려보낸다.
    let cleared = false
    try {
      const res = await fetch(CLEAR_FLAG_PATH, { method: 'POST' })
      const json = (await res.json().catch(() => null)) as { ok?: boolean } | null
      cleared = res.ok && json?.ok === true
    } catch (e) {
      console.error('[change-password] 표식 끄기 요청이 실패했다', e)
    }
    invalidateMe()

    if (!cleared) {
      // **비밀번호는 이미 바뀌었다.** 그 사실을 적고 로그인으로 보낸다 — 여기 세워 두면
      // 사람이 갇힌다. 로그아웃까지 해 둬야 미들웨어가 다시 이리로 떠밀지 않는다.
      setSaving(false)
      setNotice('relogin')
      try { await supabase.auth.signOut() } catch { /* 이미 끊겼을 수 있다 */ }
      window.location.replace('/login')
      return
    }

    // 옛 토큰으로 판정하지 않게 새 것을 한 번 받는다(비밀번호가 바뀐 직후다).
    try { await supabase.auth.refreshSession() } catch { /* 못 받아도 옮긴다 */ }
    setSaving(false)
    setNotice('done')
    // **통째로** 옮긴다 — 화면 안 이동은 미들웨어가 되돌려보낼 때 멈춘 것처럼 보인다.
    window.location.replace('/dashboard')
  }

  return (
    <main style={{ padding: 24, background: PAGE_BG, minHeight: '100dvh' }}>
      <div style={{
        maxWidth: 420, margin: '40px auto', background: CARD_BG,
        border: `1px solid ${BORDER}`, borderRadius: R.card, padding: '20px 22px',
      }}>
        <h1 style={{ fontSize: 18, fontWeight: 800, color: TEXT, margin: '0 0 6px' }}>새 비밀번호를 정해 주세요</h1>
        <p style={{ fontSize: 13, color: SUB, lineHeight: 1.7, margin: '0 0 18px' }}>
          관리자가 비밀번호를 초기화했습니다. 임시 비밀번호는 한 번 쓰는 값이라
          지금 바꿔야 다른 화면으로 갈 수 있습니다.
        </p>

        <div style={{ display: 'grid', gap: 12 }}>
          <div>
            <label htmlFor="pw-new" style={{ display: 'block', fontSize: 13, color: SUB, marginBottom: 6 }}>새 비밀번호</label>
            <input id="pw-new" type="password" value={next} autoComplete="new-password"
              onChange={e => setNext(e.target.value)}
              placeholder={`${PASSWORD_MIN}자 이상`} style={inputStyle} />
          </div>
          <div>
            <label htmlFor="pw-again" style={{ display: 'block', fontSize: 13, color: SUB, marginBottom: 6 }}>새 비밀번호 확인</label>
            <input id="pw-again" type="password" value={again} autoComplete="new-password"
              onChange={e => setAgain(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void save() }}
              placeholder="한 번 더" style={inputStyle} />
          </div>

          {error && <div style={{ fontSize: 12, color: DANGER, lineHeight: 1.6 }}>{error}</div>}
          {notice && (
            <div style={{ fontSize: 12, color: BLUE, lineHeight: 1.6 }}>
              {notice === 'done' ? DONE_MESSAGE : RELOGIN_MESSAGE}
            </div>
          )}

          <button type="button" onClick={() => void save()} disabled={saving || notice != null}
            style={{
              padding: '11px 0', background: BLUE, color: '#fff', border: 'none',
              borderRadius: R.control, fontWeight: 700, fontSize: 14, cursor: 'pointer',
              fontFamily: 'inherit', opacity: saving || notice != null ? 0.6 : 1,
            }}>
            {saving ? '바꾸는 중…' : '비밀번호 바꾸기'}
          </button>
        </div>
      </div>
    </main>
  )
}
