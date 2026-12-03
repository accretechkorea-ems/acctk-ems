'use client'

// 고객 담당자(contacts) CRUD. 모달의 열림 상태(추가 모달 / 선택된 담당자)도 여기서 들고 있다.
// 핸들러가 그 상태를 그대로 읽으므로 상태와 핸들러를 같은 곳에 둔다.

import { useState } from 'react'
import { customerChange } from '@/lib/customerChange'
import { customerDelete } from '@/lib/customerDelete.client'
import { useToast } from '@/components/common/Toast'
import type { Contact, ContactForm } from '@/components/customer/types'
import { CONTACT_FIELDS } from '@/lib/contactForm'

/**
 * ⚠ **명함첩과의 연계는 걷었다** (2026-12-03).
 *
 *   전에는 담당자를 더한 뒤 「명함첩에도 등록할까요?」를 묻고, 예라고 하면 같은 값을
 *   명함 한 장으로 복사했다(`input_method: 'contact'`). 그 길을 없앴다 —
 *   **담당자 추가는 담당자만, 명함 등록은 명함만** 한다(지시).
 *
 *   그래서 `site`(회사·주소 밑값)도 받지 않는다. 그 값은 **명함을 만들려고만**
 *   받던 것이다 — 담당자 저장에는 쓰이지 않았다.
 *
 * ⚠ DB 는 건드리지 않았다. `business_cards.input_method` 의 CHECK 에 `'contact'` 는
 *   그대로 있고, 그렇게 담긴 옛 줄도 그대로 있다(`lib/businessCard.ts` 의
 *   `METHOD_LABEL.contact` 가 그 줄의 방식 글자를 계속 보여 준다).
 *   **만드는 길만** 끊었다. scripts/contact-form-check.js 가 그 사실을 지킨다.
 */
type Args = {
  customerId: number
  fetchDetail: () => Promise<boolean>
}

/** 담당자 칸 한 벌 — 추가·수정이 같은 모양을 보낸다(라우트의 흰 목록과 짝이다). */
const contactPatch = (form: ContactForm) => {
  const out: Record<string, string | null> = {}
  for (const f of CONTACT_FIELDS) {
    const v = String(form[f] ?? '').trim()
    out[f] = f === 'name' ? v : (v || null)
  }
  return out
}

export function useContactCrud({ customerId, fetchDetail }: Args) {
  const toast = useToast()

  const [isAddContactModalOpen, setIsAddContactModalOpen] = useState(false)
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null)
  const [isSavingContact, setIsSavingContact] = useState(false)
  const [isSavingContactEdit, setIsSavingContactEdit] = useState(false)

  const handleAddContact = async (form: ContactForm) => {
    setIsSavingContact(true)
    const r = await customerChange({ action: 'contact-add', customerId, patch: contactPatch(form) })
    setIsSavingContact(false)
    if (!r.ok) { toast.error(r.error || '고객 담당자 추가 중 오류가 발생했습니다'); return }
    toast.success('고객 담당자가 추가되었습니다')
    setIsAddContactModalOpen(false)
    await fetchDetail()
    // 여기서 끝이다 — 명함첩에 담을지 묻던 자리는 걷었다(위 설명).
  }

  const handleUpdateContact = async (form: ContactForm) => {
    if (!selectedContact) return
    setIsSavingContactEdit(true)
    const r = await customerChange({ action: 'contact-edit', id: selectedContact.contact_id, patch: contactPatch(form) })
    setIsSavingContactEdit(false)
    if (!r.ok) { toast.error(r.error || '고객 담당자 수정 중 오류가 발생했습니다'); return }
    toast.success('고객 담당자 정보가 수정되었습니다')
    setSelectedContact(null)
    await fetchDetail()
  }

  /**
   * 담당자 삭제 — **숨기기다**(deleted_at). 라우트가 한다(2026-11-23).
   * 슈퍼관리자만 할 수 있고, 까닭을 받아 사건으로 남긴다. 창은 부르는 화면이 띄운다.
   */
  const [deleteContactOpen, setDeleteContactOpen] = useState(false)
  const openDeleteContact = () => { if (selectedContact) setDeleteContactOpen(true) }
  const confirmDeleteContact = async (reason: string) => {
    if (!selectedContact) return
    setIsSavingContactEdit(true)
    const r = await customerDelete({ action: 'delete', target: 'contact', id: selectedContact.contact_id, reason })
    setIsSavingContactEdit(false)
    if (!r.ok) { toast.error(r.error); return }
    setDeleteContactOpen(false)
    toast.success('담당자를 숨겼습니다')
    setSelectedContact(null)
    await fetchDetail()
  }

  return {
    isAddContactModalOpen, setIsAddContactModalOpen,
    selectedContact, setSelectedContact,
    isSavingContact, isSavingContactEdit,
    handleAddContact, handleUpdateContact,
    // 삭제 — 창을 열고(openDeleteContact), 창이 까닭과 함께 부른다.
    deleteContactOpen, setDeleteContactOpen, openDeleteContact, confirmDeleteContact,
  }
}
