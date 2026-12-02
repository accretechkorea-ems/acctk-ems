'use client'

/**
 * 비밀번호 **초기화** 단추 — 직원 ✎ 창에 선다 (2026-11-26).
 *
 * 흐름은 셋이다.
 *   ① 확인창 — 「{이름}의 비밀번호를 초기화합니다. 임시 비밀번호는 한 번만 표시됩니다.」
 *   ② 서버가 임시값을 만들어 **한 번** 돌려준다(app/api/admin/reset-password).
 *   ③ 그 값을 **안내 창**이 큰 글씨로 보여 준다(components/admin/TempPasswordModal).
 *
 * ── 안내 창을 여기서 그리지 않는다 (2026-12-02) ───────────────────────────
 *   이 단추는 직원 ✎ **창 안**에 있다. 창을 여기서 그렸더니 두 가지가 났다 —
 *     ① ✎ 창은 Z.subModal 인데 안내 창은 Z.modal 이라 **뒤에 깔렸다.**
 *     ② 「취소」·「저장」으로 ✎ 창을 닫으면 이 단추가 사라지면서 **값도 함께 사라졌다.**
 *   그래서 값은 모달 밖(lib/tempPasswordNotice.ts)에 두고, 창은 화면 뿌리에서 그린다.
 *   이 단추가 하는 일은 **값을 받아 거기 넣는 것**뿐이다.
 *
 * ── 다시 보기 ────────────────────────────────────────────────────────────
 *   창을 닫아 값을 못 옮겨 적는 일이 잦다. 초기화한 뒤 10분 안에는 「마지막 임시
 *   비밀번호 다시 보기」로 한 번 더 열 수 있다(super admin·admin 만 — 이 창 자체가
 *   그 사람들만 여는 자리지만, 단추도 같은 판정을 한 번 더 한다).
 */

import { useState, useSyncExternalStore, type CSSProperties } from 'react'
import { useConfirm } from '@/components/common/ConfirmDialog'
import { useToast } from '@/components/common/Toast'
import {
  REVEAL_LABEL, lastTempPassword, revealTempPassword, showTempPassword, subscribeTempPassword,
} from '@/lib/tempPasswordNotice'

type Props = {
  engineerId: number
  name: string
  /** 표의 다른 단추와 같은 생김새를 받는다(화면이 정한다). */
  style?: CSSProperties
  /**
   * 「다시 보기」를 세울 수 있는 사람인가 — super admin·admin.
   * 주지 않으면 세우지 않는다(모르면 덜 보이는 쪽).
   */
  canReveal?: boolean
}

/** 다시 보기 단추를 **지금** 세울 수 있는지 — 값이 있고 10분이 지나지 않았다. */
const serverSnapshot = () => 0

export default function ResetPasswordButton({ engineerId, name, style, canReveal = false }: Props) {
  const confirm = useConfirm()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  /**
   * 들고 있는 값이 바뀔 때마다 다시 그린다 — 초기화 직후 「다시 보기」가 바로 선다.
   * 10분이 지났는지는 그릴 때 한 번 더 센다(lastTempPassword).
   */
  const version = useSyncExternalStore(subscribeTempPassword, () => {
    const found = lastTempPassword(engineerId)
    return found ? found.at : 0
  }, serverSnapshot)
  const hasLast = canReveal && version > 0 && lastTempPassword(engineerId) != null

  const run = async () => {
    const ok = await confirm({
      title: '비밀번호 초기화',
      message: `${name}의 비밀번호를 초기화합니다. 임시 비밀번호는 한 번만 표시됩니다.`,
      confirmText: '초기화',
      cancelText: '취소',
      variant: 'danger',
    })
    if (!ok) return
    setBusy(true)
    try {
      const r = await fetch('/api/admin/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engineer_id: engineerId }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j?.tempPassword) {
        toast.error(j?.error || '비밀번호를 초기화하지 못했습니다')
        return
      }
      // 창은 화면 뿌리의 TempPasswordModal 이 그린다 — 이 창이 닫혀도 남는다.
      showTempPassword({
        engineerId,
        name: j.name ?? name,
        password: j.tempPassword,
        forced: j.forced !== false,
      })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '비밀번호를 초기화하지 못했습니다')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <button type="button" onClick={() => void run()} disabled={busy} style={style}>
        {busy ? '초기화 중…' : '비밀번호 초기화'}
      </button>

      {hasLast && (
        <button type="button" onClick={() => { revealTempPassword(engineerId) }} style={style}>
          {REVEAL_LABEL}
        </button>
      )}
    </div>
  )
}
