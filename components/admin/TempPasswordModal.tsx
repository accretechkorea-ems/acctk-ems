'use client'

/**
 * 임시 비밀번호 **안내 창** — 화면 뿌리에서 한 번 그린다 (2026-12-02).
 *
 * ── 왜 여기 있나 ─────────────────────────────────────────────────────────
 *   전에는 이 창을 「비밀번호 초기화」 단추가 제 안에서 그렸다. 그 단추는 직원 ✎ **창
 *   안**에 있어서 두 가지가 났다 —
 *     ① ✎ 창은 Z.subModal(10010) 인데 이 창은 기본값 Z.modal(10000) 이라 **뒤에 깔렸다.**
 *     ② 「취소」·「저장」으로 ✎ 창을 닫으면 단추가 사라지면서 **값도 함께 사라졌다.**
 *   그래서 상태를 모달 밖(lib/tempPasswordNotice.ts)으로 내고, 창은 관리 화면 뿌리에서
 *   그린다. 이제 바깥 모달이 닫혀도 이 창은 혼자 남는다.
 *
 *   층은 Z.notice — 서브모달 위, 확인 창 아래다(그 위에서 「저장하지 않고 닫을까요?」를
 *   받아야 한다. lib/zIndex.ts).
 *
 * ── 값은 어디에도 저장하지 않는다 ────────────────────────────────────────
 *   브라우저 메모리에만 있다. 새로 고치면 사라진다 — 10분 안에 「다시 보기」로 한 번 더
 *   열 수 있고, 그 뒤에는 우리도 꺼내 줄 수 없다.
 */

import { useState, useSyncExternalStore } from 'react'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import { useToast } from '@/components/common/Toast'
import { R } from '@/lib/radius'
import { Z } from '@/lib/zIndex'
import { BLUE, BORDER, CARD_BG, MUTED, NEUTRAL_BG, TEXT } from '@/components/common/ui'
import { TEXT_LABEL } from '@/lib/textTokens'
import {
  closeTempPassword, readTempPassword, subscribeTempPassword, TEMP_PASSWORD_REVEAL_MS,
} from '@/lib/tempPasswordNotice'

/** 서버에서 그릴 때는 떠 있는 창이 없다. */
const serverSnapshot = () => null

const REVEAL_MIN = Math.round(TEMP_PASSWORD_REVEAL_MS / 60000)

export default function TempPasswordModal() {
  const shown = useSyncExternalStore(subscribeTempPassword, readTempPassword, serverSnapshot)
  const toast = useToast()
  const [copied, setCopied] = useState(false)

  if (!shown) return null

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shown.password)
      setCopied(true)
    } catch {
      // 비공개 모드·권한 거부 — 글자는 화면에 그대로 있으니 손으로 옮겨 적으면 된다.
      toast.error('복사하지 못했습니다. 화면의 값을 그대로 옮겨 적어주세요')
    }
  }

  const close = () => { setCopied(false); closeTempPassword() }

  return (
    // 닫는 길이 하나다 — 「닫기」. 바깥 클릭·Esc 로도 닫히지만 값은 10분간 남는다.
    <ModalOverlay onClose={close} style={{ zIndex: Z.notice }}>
      <ModalCard
        width={420}
        title={`${shown.name} — 임시 비밀번호`}
        footer={
          <button type="button" onClick={close}
            style={{ flex: 1, padding: 10, background: BLUE, color: '#fff', border: 'none', borderRadius: R.control, fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
            닫기
          </button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* 값 — 크고, 고르기 쉽고, 숫자·영문이 한 칸씩 선다. */}
          <div style={{
            padding: '14px 16px', background: NEUTRAL_BG, border: `1px solid ${BORDER}`,
            borderRadius: R.control, textAlign: 'center',
          }}>
            <code className="num" style={{
              fontSize: 24, fontWeight: 800, color: TEXT, letterSpacing: '0.08em',
              userSelect: 'all', wordBreak: 'break-all',
            }}>
              {shown.password}
            </code>
          </div>

          <button type="button" onClick={() => void copy()}
            style={{
              padding: '9px 0', background: copied ? NEUTRAL_BG : CARD_BG, color: copied ? MUTED : BLUE,
              border: `1px solid ${BORDER}`, borderRadius: R.control, fontWeight: 700, fontSize: 13,
              cursor: 'pointer', fontFamily: 'inherit',
            }}>
            {copied ? '복사했습니다' : '복사'}
          </button>

          <div style={{ fontSize: 12, color: TEXT_LABEL, lineHeight: 1.7 }}>
            이 값은 <b>{REVEAL_MIN}분 안에</b> 직원 창의 「마지막 임시 비밀번호 다시 보기」로
            한 번 더 볼 수 있습니다. 그 뒤에는 다시 볼 수 없습니다 — 어디에도 저장하지 않습니다
            (이 브라우저의 메모리에만 있어, 새로 고치면 사라집니다).
            {shown.forced
              ? ' 본인이 로그인하면 바로 새 비밀번호를 정하는 화면으로 갑니다.'
              : ' ⚠ 강제 변경 표식은 켜지 못했습니다 — db/must_change_password_20261126.sql 을 적용하면 켜집니다. 지금은 본인에게 직접 바꾸라고 알려 주세요.'}
          </div>
        </div>
      </ModalCard>
    </ModalOverlay>
  )
}
