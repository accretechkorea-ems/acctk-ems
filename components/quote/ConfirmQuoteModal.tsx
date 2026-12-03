'use client'

// 견적 작성 화면의 **확정 확인 모달** — 예상 번호·안내·금액 요약 세 칸·막힌 이유·[취소][확인].
//
// app/quote/page.tsx 에서 **그대로 옮겨 온 것**이다(분리 리팩터 3a). JSX·스타일·문구·주석을
// 한 글자도 바꾸지 않았다(들여쓰기 8칸만 덜어냈다). 여는 조건({showConfirmModal && …})은
// 화면에 남아 있으므로, 이 컴포넌트는 **열려 있을 때만** 마운트된다(종전과 같다).
//
// 확인 버튼은 결재선을 거치지 않고 바로 확정한다(useQuoteSubmit 의 runConfirm 설명).
// 작성자 정보가 PDF 에 들어가므로 engineer 가 없으면 그 자리에서 멈춘다.

import { numKR } from '@/app/quote/format'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard, { keepPads } from '@/components/common/ModalCard'
import type { useToast } from '@/components/common/Toast'
import { R } from '@/lib/radius'
import { BLUE, BLUE_BORDER, BLUE_TINT, BORDER, DANGER, DANGER_TINT, MUTED, NEUTRAL_BG, SUB, TEXT } from '@/components/common/ui'

/** 옛 카드의 여백 32 를 그대로 — 머리·바닥 간격은 본문 줄이 들고 있어 0 이다. */
const PADS = keepPads({ x: 32, top: 32, bottom: 32 }, 0, 0)

export type ConfirmQuoteModalProps = {
  quoteNo: string
  totalSupply: number
  totalCost: number
  totalProfit: number
  totalProfitRate: number
  errors: { company?: string; eu?: string; items?: string; expenses?: string }
  isSubmitting: boolean
  engineer: { engineer_id: number } | null
  toast: ReturnType<typeof useToast>
  setShowConfirmModal: (v: boolean) => void
  runConfirm: () => Promise<void>
}

export default function ConfirmQuoteModal({
  quoteNo, totalSupply, totalCost, totalProfit, totalProfitRate,
  errors, isSubmitting, engineer, toast, setShowConfirmModal, runConfirm,
}: ConfirmQuoteModalProps) {
  // 견적 확정 확인 모달.
  //
  // 확정은 **결정**이다 — Esc·바깥 클릭은 [취소] 버튼과 같은 길로 간다
  // (setShowConfirmModal(false)). 되돌릴 수 없는 확정이 바깥 클릭으로 실행되는 일은 없다.
  // 배경은 종전 값(0.5)을 그대로 넘긴다 — 공용 오버레이 기본은 0.65 다.
  return (
    <ModalOverlay onClose={() => setShowConfirmModal(false)} style={{ background: 'rgba(0,0,0,0.5)' }}>
  {/* 구조는 공용 카드가 든다 — 머리줄 고정 / 본문 스크롤 / 바닥줄 고정.
      ✕ 는 두지 않는다 — 길은 [취소]·Esc·바깥 클릭 셋이고 모두 같은 함수다.
      제목 20/800 · 설명 13 · 여백 32 와 버튼은 **옛 값 그대로** 둔다.
      머리 간격 0 — 설명 줄의 marginBottom 20 이 본문까지의 거리를 들고 있다.
      바닥 간격 0 — 본문 마지막 줄(요약 칸 24 · 막힌 이유 10)이 그 자리를 든다. */}
  <ModalCard
    width={440}
    closeX={false}
    {...PADS}
    footStyle={{ ...PADS.footStyle, gap: 10 }}
    title={<>
      <div style={{ fontSize: 20, fontWeight: 800, color: TEXT, marginBottom: 4, letterSpacing: '-0.3px' }}>견적 확정</div>
      <div style={{ fontSize: 13, color: SUB, marginBottom: 20, fontWeight: 500 }}>{quoteNo} <span style={{ color: MUTED }}>(예상 번호 — 확정할 때 발급)</span></div>
    </>}
    footer={<>
      <button onClick={() => setShowConfirmModal(false)}
        disabled={isSubmitting}
        style={{ flex: 1, padding: '12px', background: NEUTRAL_BG, border: 'none', borderRadius: R.icon, fontWeight: 700, fontSize: 14, cursor: isSubmitting ? 'not-allowed' : 'pointer', color: TEXT, opacity: isSubmitting ? 0.6 : 1 }}>
        취소
      </button>
      {/* 여기서 바로 확정한다 — 결재선을 받는 단계는 없앴다(runConfirm 설명). */}
      <button onClick={() => {
        if (isSubmitting) return
        // 작성자 정보(담당자 줄·대필 판정)가 PDF 에 들어가므로 먼저 있어야 한다.
        if (!engineer) { toast.error('엔지니어 정보를 불러오는 중입니다'); return }
        void runConfirm()
      }}
        disabled={isSubmitting}
        style={{ flex: 1, padding: '12px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: R.icon, fontWeight: 700, fontSize: 14, cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.6 : 1 }}>
        {isSubmitting ? '저장 중...' : '확인'}
      </button>
    </>}
  >
    <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: R.control, padding: '12px 14px', marginBottom: 20 }}>
      <div style={{ fontSize: 12, color: '#92400e', lineHeight: 1.8 }}>
        확정하면 <b>견적번호가 발급되고 실적으로 기록됩니다.</b>
        <br />견적서 PDF 가 바로 만들어져 내려받아집니다.
      </div>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 24 }}>
      <div style={{ background: BLUE_TINT, borderRadius: R.control, padding: '12px 14px', border: `1px solid ${BLUE_BORDER}`, textAlign: 'center' }}>
        <div style={{ fontSize: 10, color: SUB, marginBottom: 4, fontWeight: 500 }}>공급가</div>
        <div style={{ fontSize: 14, fontWeight: 800, color: BLUE }}>₩{numKR(totalSupply)}</div>
      </div>
      <div style={{ background: NEUTRAL_BG, borderRadius: R.control, padding: '12px 14px', border: `1px solid ${BORDER}`, textAlign: 'center' }}>
        <div style={{ fontSize: 10, color: SUB, marginBottom: 4, fontWeight: 500 }}>원가</div>
        <div style={{ fontSize: 14, fontWeight: 800, color: TEXT }}>₩{numKR(totalCost)}</div>
      </div>
      <div style={{ background: totalProfitRate >= 40 ? '#f0fdf4' : DANGER_TINT, borderRadius: R.control, padding: '12px 14px', border: `1px solid ${totalProfitRate >= 40 ? '#bbf7d0' : '#fecaca'}`, textAlign: 'center' }}>
        <div style={{ fontSize: 10, color: SUB, marginBottom: 4, fontWeight: 500 }}>순이익</div>
        <div style={{ fontSize: 13, fontWeight: 800, color: totalProfitRate >= 40 ? '#16a34a' : DANGER }}>
          ₩{numKR(totalProfit)}<br />
          <span style={{ fontSize: 11 }}>({totalProfitRate.toFixed(1)}%)</span>
        </div>
      </div>
    </div>
    {/* 저장이 막혔을 때 창을 닫지 않고 이유를 여기 모아 보여준다(칸 옆 빨간 글씨는 그대로 있다) */}
    {(() => {
      const messages = [errors.company, errors.eu, errors.items, errors.expenses].filter(Boolean)
      if (messages.length === 0) return null
      return (
        <div style={{ marginBottom: 10, padding: '10px 12px', background: DANGER_TINT, border: '1px solid #fecaca', borderRadius: R.icon }}>
          {messages.map((m, i) => (
            <div key={i} style={{ fontSize: 12, color: DANGER, lineHeight: 1.6 }}>{m}</div>
          ))}
        </div>
      )
    })()}
  </ModalCard>
</ModalOverlay>
  )
}
