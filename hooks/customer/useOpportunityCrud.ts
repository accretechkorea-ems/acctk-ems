'use client'

// 영업기회 CRUD. 모달 열림 상태와 선택된 기회도 이 훅이 소유한다
// (useSalesActivityCrud 와 같은 방식).
//
// RLS 가 로그인 사용자 전원 허용이라 담당자 판정은 여기서 한다.
// 담당 영업 본인 또는 superadmin 만 수정·삭제.

import { useState } from 'react'
import { josa } from '@/lib/josa'
import { useToast } from '@/components/common/Toast'
import { useConfirm } from '@/components/common/ConfirmDialog'
import { isSuperAdmin } from '@/lib/permissions'
import { isClosedStage, monthToDate } from '@/components/customer/opportunity'
import type { OpportunityForm, SalesOpportunity } from '@/components/customer/types'

// customerId 가 null 이면 신규 등록은 못 하고 기존 기회 수정만 된다 (파이프라인 화면에서 그렇게 쓴다).
type Args = {
  customerId: number | null
  engineerId: number | null
  role: string | null
  fetchDetail: () => Promise<boolean>
}

/**
 * ⚠ **이 훅은 더 이상 DB 를 직접 만지지 않는다** (2026-12-04, 보안 2-1 ①).
 *
 *   `createClient()` 를 부르던 줄을 걷었다 — 쓰기 아홉 자리가 전부
 *   `/api/opportunity` 로 갔고, 읽기는 애초에 부르는 쪽(`fetchDetail`)이 한다.
 *   `docs/ARCHITECTURE.md` 규칙 1 이 바라는 모양이다.
 */
export function useOpportunityCrud({ customerId, engineerId, role, fetchDetail }: Args) {
  const toast = useToast()
  const confirmDialog = useConfirm()

  const [isOppModalOpen, setIsOppModalOpen] = useState(false)
  const [editingOpp, setEditingOpp] = useState<SalesOpportunity | null>(null)
  const [isSavingOpp, setIsSavingOpp] = useState(false)

  /**
   * ── **쓰기는 라우트가 한다** (2026-12-04, 보안 2-1 ①) ────────────────────
   *
   *   전에는 이 훅이 `supabase.from('sales_opportunities').update(...)` 를 **아홉
   *   자리에서** 직접 불렀다. 그래서 둘이 막혔다 —
   *     ① 권한을 **화면이** 판정했다(`canEditOpp`) — 콘솔에서 남의 건을 바꿀 수 있었다
   *     ② 문턱을 둘 자리가 없었다(12-03 실주 사유 필수가 그 벽에 부딪혔다)
   *   이제 `/api/opportunity` 하나를 지난다. 그쪽이 그 줄을 **다시 읽어** 담당자를
   *   보고(규칙 1·5·6), 사유 문턱도 그 자리에서 본다.
   */
  const call = async (body: Record<string, unknown>): Promise<boolean> => {
    const res = await fetch('/api/opportunity', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null)
    const json = res ? await res.json().catch(() => null) as { ok?: boolean; error?: string } | null : null
    if (!json?.ok) {
      toast.error(json?.error ?? '저장하지 못했습니다')
      return false
    }
    return true
  }
  /** 새 줄은 번호를 받아야 한다(첫 단계 이력을 그 번호로 적는다). */
  const callCreate = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/opportunity', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null)
    const json = res ? await res.json().catch(() => null) as
      { ok?: boolean; error?: string; opportunity_id?: number; customer_id?: number } | null : null
    if (!json?.ok) {
      toast.error(json?.error ?? '저장하지 못했습니다')
      return null
    }
    return json
  }

  const superAdmin = isSuperAdmin({ permission_level: role })
  // 담당 영업 본인이거나 superadmin 이면 수정·삭제 가능
  const canEditOpp = (o: SalesOpportunity) =>
    superAdmin || (engineerId !== null && o.engineer_id === engineerId)

  /**
   * ⚠ **단계 이력·고객 이력은 라우트가 남긴다** (2026-12-04).
   *
   *   여기 있던 `logStage` 를 걷었다. 쓰기가 `/api/opportunity` 로 간 뒤에도 화면이
   *   자국을 적으면 **두 줄씩 쌓이고**, 콘솔로 바꾼 줄에는 자국이 **아예 없었다**.
   *   자국은 쓰기와 **같은 자리**에 있어야 그 둘을 함께 고칠 수 있다.
   *   규칙은 그대로다 — 만든 때는 첫 줄, 고친 때는 **단계가 바뀐 때만**,
   *   실주·종료는 그 자리에서(app/api/opportunity/route.ts 의 logStage·logEvent).
   */

  const openNewOpp = () => { setEditingOpp(null); setIsOppModalOpen(true) }
  const openEditOpp = (o: SalesOpportunity) => { setEditingOpp(o); setIsOppModalOpen(true) }
  const closeOppModal = () => { setIsOppModalOpen(false); setEditingOpp(null) }

  // 어느 업체 건인지 — 업체 상세에서 열었으면 그 업체로 고정, 파이프라인에서 열었으면 폼에서 고른 값
  const resolveCustomerId = (form: OpportunityForm) => customerId ?? form.customer_id

  const handleSaveOpp = async (form: OpportunityForm) => {
    if (!engineerId) { toast.error('사용자 정보를 불러오는 중입니다'); return }
    if (!editingOpp && resolveCustomerId(form) === null) { toast.error('업체를 선택해주세요'); return }
    if (editingOpp && !canEditOpp(editingOpp)) { toast.error('담당자 본인만 수정할 수 있습니다'); return }

    const closed = isClosedStage(form.stage)
    const amount = form.expected_amount.replace(/[^\d]/g, '')
    // 진행 단계로 되돌리면 closed_at 을 지우고, 실주가 아니면 실주 사유도 비운다.
    const payload = {
      title: form.title.trim(),
      stage: form.stage,
      expected_amount: amount ? Number(amount) : null,
      expected_close: monthToDate(form.expected_close),
      engineer_id: form.engineer_id ?? engineerId,
      lost_reason: form.stage === '실주' ? (form.lost_reason || null) : null,
      lost_note: form.stage === '실주' ? (form.lost_note.trim() || null) : null,
      // 실주면 종료 시점을 남긴다. 실주가 아니면 기존 closed_at 을 그대로 둔다
      // (매출완료로 자동 종료된 건이 제목만 고쳐도 다시 열리면 곤란하므로).
      closed_at: closed ? (editingOpp?.closed_at ?? new Date().toISOString()) : (editingOpp?.closed_at ?? null),
    }

    setIsSavingOpp(true)
    /**
     * 새로 만든 줄의 번호가 필요하다(첫 단계 이력을 그 번호로 적는다).
     * ⚠ 실주 칸 둘(`lost_reason`·`lost_note`)은 **라우트의 흰 목록에 없다** —
     *   실주는 `action: 'lose'` 가 맡는다(사유 문턱이 그쪽에 있다). 이 길로는
     *   단계만 옮기고, 사유는 실주 창이 적는다.
     */
    const saved = editingOpp
      ? (await call({ action: 'update', opportunity_id: editingOpp.opportunity_id, patch: payload, engineer_id: payload.engineer_id })
        ? { opportunity_id: editingOpp.opportunity_id, customer_id: editingOpp.customer_id }
        : null)
      : await callCreate({ action: 'create', customer_id: resolveCustomerId(form), patch: payload, engineer_id: payload.engineer_id })
    setIsSavingOpp(false)
    if (!saved) return
    const wasEditing = !!editingOpp
    /**
     * ⚠ **자국은 라우트가 남긴다**(2026-12-04). 전에는 이 자리에서 단계 이력과
     *   고객 이력을 적었는데, 쓰기가 라우트로 간 뒤에도 여기 남겨 두면 **두 줄씩
     *   쌓인다**. 그리고 화면이 적는 자국은 콘솔로 바꾼 줄에는 아예 없었다 —
     *   자국을 쓰기와 **같은 자리**에 두는 것이 그 둘을 함께 고치는 길이다.
     *   (규칙은 그대로다: 만든 때는 첫 줄, 고친 때는 단계가 바뀐 때만.)
     */
    closeOppModal()
    // 목록 갱신이 실패하면 fetchDetail 쪽에서 알리므로 성공 안내는 띄우지 않는다.
    if (await fetchDetail()) toast.success(wasEditing ? '포캐스트가 수정되었습니다' : '포캐스트가 등록되었습니다')
  }

  /**
   * 포캐스트를 지운다 — **건을 받는다**(2026-11-30).
   *
   * 전에는 `editingOpp`(수정 창이 들고 있던 값)만 지울 수 있었다. 상세 모달
   * (components/forecast/DealDetailModal.tsx)은 그 창을 거치지 않으므로 열린 건을
   * 그대로 넘긴다. 옛 길(handleDeleteOpp)은 이 함수를 editingOpp 로 부른다.
   */
  const deleteOpp = async (target: SalesOpportunity) => {
    if (!canEditOpp(target)) { toast.error('담당자 본인만 삭제할 수 있습니다'); return }
    const ok = await confirmDialog({
      title: '포캐스트 삭제',
      message: `'${target.title}'${josa(target.title, '을')} 삭제하시겠습니까?\n연결된 활동 기록은 남고 포캐스트 연결만 풀립니다.`,
      confirmText: '삭제', variant: 'danger',
    })
    if (!ok) return

    setIsSavingOpp(true)
    // 활동 연결 끊기도 **라우트가** 한다 — 둘이 한 일이라 한 자리에 있어야 한다
    //   (연결만 끊고 지우기가 실패하면 활동이 고아가 된다).
    const ok2 = await call({ action: 'remove', opportunity_id: target.opportunity_id })
    setIsSavingOpp(false)
    if (!ok2) return
    closeOppModal()
    if (await fetchDetail()) toast.success('포캐스트가 삭제되었습니다')
  }

  /** 옛 길 — 수정 창이 열어 둔 건을 지운다. */
  const handleDeleteOpp = async () => { if (editingOpp) await deleteOpp(editingOpp) }

  // 단계만 바꾸는 경로. 업체 상세(요약 패널)와 파이프라인(카드)이 같이 쓴다.
  // 실주는 사유가 필요해 여기로 오지 않고 모달을 거친다.
  // 반환값 = 저장 성공 여부. 파이프라인의 낙관적 업데이트가 되돌릴지 판단하는 데 쓴다.
  const changeStage = async (o: SalesOpportunity, next: string): Promise<boolean> => {
    if (!canEditOpp(o)) { toast.error('담당자 본인만 단계를 바꿀 수 있습니다'); return false }
    if (next === o.stage) return false
    // 실주로 가면 종료 시점을 남기고, 그 외 단계로 옮기면 종료를 푼다(수주는 여전히 진행 중).
    if (!await call({ action: 'stage', opportunity_id: o.opportunity_id, stage: next })) return false
    // 자국은 **라우트가** 남긴다(단계 이력 + 고객 이력). 여기서는 더 적지 않는다 —
    //   전에는 화면이 적어서, 콘솔로 바꾼 단계에는 자국이 없었다.
    if (await fetchDetail()) toast.success(`'${o.title}'${josa(o.title, '을')} ${next}${josa(next, '으로')} 옮겼습니다`)
    return true
  }

  /**
   * 실주·종료를 **사유와 함께** 적는다 (2026-11-26, 지시 L2).
   *
   * 전에는 단계를 「실주」로 바꾸면 영업기회 수정 창이 통째로 열려, 사유를 적으려고 제목·금액·
   * 마감까지 다시 보게 됐다. 지금은 사유 창 하나가 이 길로 들어온다
   * (components/forecast/LostModal.tsx).
   *
   * ── 칸이 아직 없을 때 ────────────────────────────────────────────────────
   *   lost_reason_id · competitor · lost_at 은 db/lost_reasons_20261126.sql 이 더한다.
   *   없으면(42703) 그 셋을 빼고 **다시 쓴다** — 사유 글자와 메모는 옛 칸에 들어가므로
   *   적용 전에도 실주 처리가 끝까지 된다.
   *
   * close 를 주면 stage 는 그대로 두고 closed_at 만 찍는다(칸반의 「종료」).
   */
  const markLost = async (
    o: SalesOpportunity,
    patch: { lost_reason: string; lost_reason_id: number | null; lost_note: string | null; competitor: string | null; lost_at: string },
    opts: { stage?: string; closeOnly?: boolean } = {},
  ): Promise<boolean> => {
    if (!canEditOpp(o)) { toast.error('담당자 본인만 바꿀 수 있습니다'); return false }
    /**
     * ── **라우트가 적는다** (2026-12-04) ──────────────────────────────────
     *   42703 폴백(사유 칸 없음)·23514 폴백(옛 CHECK)·단계 이력·고객 이력이
     *   전부 `/api/opportunity` 의 `lose` 에 있다. 그리고 **사유 문턱도 그쪽**이다 —
     *   기준일 뒤 건은 사유 없이 저장되지 않는다(전에는 창에만 있던 문턱이다).
     */

    const okLose = await call({
      action: 'lose',
      opportunity_id: o.opportunity_id,
      close_only: !!opts.closeOnly,
      stage: opts.closeOnly ? undefined : (opts.stage ?? undefined),
      label: patch.lost_reason,
      lost_note: patch.lost_note,
      competitor: patch.competitor,
      lost_at: patch.lost_at,
    })
    if (!okLose) return false
    // 자국 둘(단계 이력·고객 이력)은 **라우트가** 남긴다 — 위 설명.
    if (await fetchDetail()) {
      toast.success(opts.closeOnly
        ? `'${o.title}'${josa(o.title, '을')} 종료했습니다`
        : `'${o.title}'${josa(o.title, '을')} 실주로 처리했습니다`)
    }
    return true
  }

  // 수동 종료 / 종료 해제. 종료 여부는 stage 가 아니라 closed_at 하나로 표현한다.
  const setClosed = async (o: SalesOpportunity, close: boolean) => {
    if (!canEditOpp(o)) { toast.error('담당자 본인만 바꿀 수 있습니다'); return false }
    if (!await call({ action: 'close', opportunity_id: o.opportunity_id, close })) return false
    // 자국은 **라우트가** 남긴다(종료할 때만 — 해제는 적지 않는다).
    if (await fetchDetail()) {
      toast.success(close
        ? `'${o.title}'${josa(o.title, '을')} 종료했습니다`
        : `'${o.title}'${josa(o.title, '을')} 다시 진행 중으로 되돌렸습니다`)
    }
    return true
  }

  return {
    isOppModalOpen, editingOpp, isSavingOpp,
    canEditOpp, changeStage, setClosed, markLost,
    openNewOpp, openEditOpp, closeOppModal, deleteOpp,
    handleSaveOpp, handleDeleteOpp,
  }
}
