'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Contact, Engineer, ServiceForm } from '../types'
import { isCurrentlyEmployed } from '@/lib/engineers'
import { SERVICE_TYPE_COLORS, getCategoryColor } from '@/lib/categoryColors'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import { toMin, stepTime, computeWorkHours, lunchOverlapHours } from '@/lib/workHours'
import { useFieldErrors, FieldError, errBorder } from '@/components/common/fieldErrors'
import Popover from '@/components/common/Popover'
import { todayKST } from '@/lib/date'
import { ATTACH_ACCEPT, ATTACH_MAX } from '../attachments'
import { AttachmentListBox, AttachmentRow, footerBtn, formatBytes } from '../ServiceAttachments'
import { R } from '@/lib/radius'
import { LABEL_WEIGHT, TEXT_LABEL } from '@/lib/textTokens'
import SnippetPicker from '@/components/common/SnippetPicker'
import { INSERT_HINT, insertAtCursor, type SnippetCtx } from '@/lib/snippets'
import { BLUE, BLUE_HOVER, BLUE_TINT, BORDER, CARD_BG, DANGER, FAINT, MUTED, NEUTRAL_BG, SUB, TEXT } from '@/components/common/ui'

type Props = {
  deviceId: number | null
  contacts: Contact[]
  engineers: Engineer[]
  currentUserEngineerId: number | null
  isSaving: boolean
  onClose: () => void
  /** files — 저장 직후 올릴 첨부파일. 서비스 기록이 생겨야 service_id 가 나오므로 그때까지 브라우저에 둔다. */
  onSave: (form: ServiceForm, engineerIds: number[], files: File[], commission?: { serial_number: string; install_date: string }) => void
  /**
   * 이 장비가 **납품 예정**인가(2026-11-26). 그렇다면 신규설치 레포트를 쓸 때
   * S/N·납입일을 함께 받아 **운용으로 바꾼다** — 물건이 왔다는 뜻이기 때문이다.
   */
  pendingDevice?: { device_id: number; label: string } | null
  /**
   * 문구함 자리표의 값 — 사업장·장비·작성자를 부르는 화면이 준다(문구함, 2026-11-25).
   * 수신인·직급·오늘은 이 창이 채운다(고른 담당자와 오늘 날짜를 여기서 안다).
   */
  snippetCtx?: SnippetCtx
}

const labelStyle = { fontSize: 13, fontWeight: LABEL_WEIGHT, color: TEXT_LABEL, marginBottom: 6, display: 'block' } as const
/** 라벨 + 「문구 ▾」 한 줄. */
const snippetRow: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }
// 모바일: iOS 자동 확대 방지를 위해 입력 요소 fontSize 16, 터치 타깃 44px
const fieldStyle: CSSProperties = {
  width: '100%', height: 44, padding: '0 12px', border: `1px solid ${BORDER}`, borderRadius: R.icon,
  boxSizing: 'border-box', color: TEXT, background: '#fff', outline: 'none', fontSize: 16,
}
const dateFieldStyle: CSSProperties = { ...fieldStyle, colorScheme: 'light' }
const areaStyle: CSSProperties = {
  width: '100%', padding: '10px 12px', border: `1px solid ${BORDER}`, borderRadius: R.icon,
  boxSizing: 'border-box', color: TEXT, background: '#fff', outline: 'none', fontSize: 16,
  resize: 'vertical', lineHeight: 1.5,
}
// 작업시간 스테퍼 UI 스타일 (계산 로직은 @/lib/workHours 공용)
// 크기(width·height)는 .svc-step 에 있다 — 모바일에서만 키워야 해서 미디어 쿼리가 필요하고,
// 인라인 스타일이 남아 있으면 그 쿼리를 이기지 못한다.
const stepBtnStyle: CSSProperties = { border: `1px solid ${BORDER}`, borderRadius: R.icon, background: NEUTRAL_BG, cursor: 'pointer', fontSize: 13, fontWeight: 700, flexShrink: 0 }
const timeBoxStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 4, background: '#fff', border: `1px solid ${BORDER}`, borderRadius: R.icon, padding: '0 6px', height: 44, boxSizing: 'border-box' }

/**
 * 열었을 때의 폼 값 — 폼의 시작값이자 **변경 여부의 기준**이다(한 곳에서 만든다).
 * 방문일만 오늘이고 나머지는 고정값이다.
 */
const freshForm = (): ServiceForm => ({
  visit_date: todayKST(), service_notes: '', etc_notes: '', visitor: '',
  service_type: '신규설치', contact_id: null, is_paid: true,
  work_hours: '', start_time: '08:30', end_time: '17:30',
})

export default function ServiceAddModal({ deviceId, contacts, engineers, currentUserEngineerId, isSaving, onClose, onSave, snippetCtx, pendingDevice = null }: Props) {
  // 납품 예정 장비의 S/N·납입일 — 신규설치일 때만 받는다.
  const [serial, setSerial] = useState('')
  const [installDate, setInstallDate] = useState('')
  const [form, setForm] = useState<ServiceForm>(freshForm)
  /** 문구를 끼울 두 칸 — 커서 자리를 알아야 해서 ref 로 잡는다. */
  const notesRef = useRef<HTMLTextAreaElement | null>(null)
  const etcRef = useRef<HTMLTextAreaElement | null>(null)
  const [selectedEngineerIds, setSelectedEngineerIds] = useState<number[]>([])
  const [showExtraEngineers, setShowExtraEngineers] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const { errors, setErrors, clearError, validate } = useFieldErrors<'visit_date' | 'service_notes' | 'contact_id' | 'engineers' | 'serial_number' | 'install_date'>()
  const scrollBodyRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const hintRef = useRef<HTMLDivElement | null>(null)

  // 작업시간 자동 계산 (점심 12:00~13:00 공제). 종료<=시작 또는 작업시간<=0 이면 무효.
  const orderValid = toMin(form.end_time) > toMin(form.start_time)
  const lunchHours = lunchOverlapHours(form.start_time, form.end_time)
  const workHours = computeWorkHours(form.start_time, form.end_time)
  const timeValid = orderValid && workHours > 0

  // 안내 팝오버의 바깥 클릭·ESC 닫기는 Popover 가 맡는다.


  useEffect(() => {
    if (deviceId !== null) {
      setForm(freshForm())
      setSelectedEngineerIds(currentUserEngineerId ? [currentUserEngineerId] : [])
      setShowExtraEngineers(false)
      setErrors({})
    }
  // setErrors 는 useState 가 준 손잡이라 바뀌지 않는다(components/common/fieldErrors.tsx).
  }, [deviceId, currentUserEngineerId, setErrors])

  if (deviceId === null) return null

  /** 문구의 자리표 값 — 고른 담당자와 오늘을 여기서 채운다. */
  const picked = contacts.find(c => c.contact_id === form.contact_id)
  const snipCtx: SnippetCtx = {
    ...snippetCtx,
    수신인: picked?.name ?? snippetCtx?.수신인,
    직급: picked?.position ?? snippetCtx?.직급,
    오늘: snippetCtx?.오늘 ?? todayKST(),
  }

  // 현재 재직 중인 엔지니어만 신규 배정 대상으로 노출 (퇴사자 제외)
  const todayStr = todayKST()
  const selectableEngineers = engineers.filter(e => isCurrentlyEmployed(e.resigned_date, todayStr))

  /** 지금 쓰는 레포트가 그 장비를 **운용으로 바꾸는** 건인가. */
  const commissioning = !!pendingDevice && form.service_type === '신규설치'

  const handleSave = () => {
    // 검증 규칙은 동일. alert 대신 필드별 인라인 에러로 한꺼번에 표시.
    const ok = validate({
      visit_date: form.visit_date.trim() ? null : '방문일자를 입력해주세요',
      service_notes: form.service_notes.trim() ? null : '서비스 내용을 입력해주세요',
      contact_id: form.contact_id ? null : '고객 담당자를 선택해주세요',
      engineers: selectedEngineerIds.length > 0 ? null : '방문 엔지니어를 선택해주세요',
      // 납품 예정 장비 + 신규설치 — S/N·납입일이 있어야 운용으로 바꾼다(2026-11-26).
      serial_number: commissioning && !serial.trim() ? 'S/N 을 입력해주세요' : null,
      install_date: commissioning && !installDate.trim() ? '납입일을 입력해주세요' : null,
    })
    if (!ok) return
    if (!timeValid) return
    onSave({ ...form, work_hours: String(workHours) }, selectedEngineerIds, files,
      commissioning ? { serial_number: serial.trim(), install_date: installDate.trim() } : undefined)
  }

  return (
    <ModalOverlay
      onClose={onClose} confirmClose style={{ padding: '6vh 12px' }}
      // 열었을 때와 같고 붙인 파일도 없으면 확인 없이 닫힌다.
      dirty={
        JSON.stringify([form, selectedEngineerIds])
          !== JSON.stringify([freshForm(), currentUserEngineerId ? [currentUserEngineerId] : []])
        || files.length > 0
      }
    >
      {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms(이 파일에만 있던
          modal-in 0.18s 를 대신한다) · Esc·바깥 클릭·✕ 가 한 함수를 지난다(적던 것이
          있으면 「저장하지 않고 닫을까요?」를 지난다). 겉모양은 그대로다: 폭 560 ·
          머리·발의 선과 여백 · 홈바 safe-area. */}
      <ModalCard
        width={560}
        bodyRef={scrollBodyRef}
        style={{ borderRadius: R.control, maxHeight: 'calc(100dvh - 32px)', border: `1px solid ${BORDER}` }}
        headStyle={{ padding: '16px 20px', borderBottom: `1px solid ${BORDER}`, alignItems: 'center' }}
        bodyStyle={{ padding: '16px 20px', display: 'grid', gap: 14, WebkitOverflowScrolling: 'touch' }}
        footStyle={{ padding: '14px 20px', paddingBottom: 'calc(14px + env(safe-area-inset-bottom))', borderTop: `1px solid ${BORDER}`, justifyContent: 'flex-start' }}
        title={<>
          <div style={{ fontSize: 18, fontWeight: 700, color: TEXT, letterSpacing: '-0.3px' }}>서비스 레포트 추가</div>
          <button
            onClick={onClose}
            title="닫기"
            onMouseEnter={(e) => (e.currentTarget.style.color = TEXT)}
            onMouseLeave={(e) => (e.currentTarget.style.color = MUTED)}
            style={{ width: 30, height: 30, borderRadius: '50%', background: NEUTRAL_BG, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: SUB, transition: 'color 0.15s ease' }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </>}
        footer={<>
          <button onClick={onClose} style={{ padding: '9px 16px', background: '#fff', color: SUB, borderRadius: R.icon, border: `1px solid ${BORDER}`, cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>취소</button>
          <button onClick={handleSave} disabled={isSaving || !timeValid}
            onMouseEnter={(e) => { if (!isSaving && timeValid) e.currentTarget.style.background = BLUE_HOVER }}
            onMouseLeave={(e) => { if (!isSaving && timeValid) e.currentTarget.style.background = BLUE }}
            style={{ padding: '9px 18px', background: BLUE, color: '#fff', borderRadius: R.icon, border: 'none', cursor: (isSaving || !timeValid) ? 'default' : 'pointer', fontWeight: 700, fontSize: 13, opacity: (isSaving || !timeValid) ? 0.6 : 1, transition: 'background 0.15s ease' }}>
            {isSaving ? '저장 중...' : '저장'}
          </button>
        </>}
      >
        <>
          <div>
            {/* 라벨 옆 「문구 ▾」 — 담아 둔 글을 커서 자리에 끼운다(문구함, 2026-11-25). */}
            <div style={snippetRow}>
              <label style={{ ...labelStyle, marginBottom: 0 }}>서비스 내용</label>
              <span style={{ flex: 1 }} />
              <SnippetPicker kind="service_content" ctx={snipCtx} currentValue={form.service_notes}
                onPick={text => { setForm(p => ({ ...p, service_notes: insertAtCursor(notesRef.current, text) })); clearError('service_notes') }} />
            </div>
            <textarea ref={notesRef} value={form.service_notes} onChange={(e) => { setForm(p => ({ ...p, service_notes: e.target.value })); clearError('service_notes') }} placeholder="서비스 내용을 입력하세요" rows={5} style={errors.service_notes ? { ...areaStyle, border: errBorder } : areaStyle} />
            <div style={{ fontSize: 11, color: MUTED, marginTop: 4 }}>{INSERT_HINT}</div>
            <FieldError message={errors.service_notes} />
          </div>

          <div>
            <div style={snippetRow}>
              <label style={{ ...labelStyle, marginBottom: 0 }}>기타사항</label>
              <span style={{ flex: 1 }} />
              <SnippetPicker kind="service_note" ctx={snipCtx} currentValue={form.etc_notes}
                onPick={text => setForm(p => ({ ...p, etc_notes: insertAtCursor(etcRef.current, text) }))} />
            </div>
            <textarea ref={etcRef} value={form.etc_notes} onChange={(e) => setForm(p => ({ ...p, etc_notes: e.target.value }))} placeholder="기타사항 (레포트 하단 '기타사항' 칸에 표시)" rows={2} style={areaStyle} />
          </div>

          <div>
            <label style={labelStyle}>서비스 유형</label>
            <div style={{ position: 'relative' }}>
              {form.service_type && (
                <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', width: 9, height: 9, borderRadius: '50%', pointerEvents: 'none', background: getCategoryColor(SERVICE_TYPE_COLORS, form.service_type).dot }} />
              )}
              <select value={form.service_type} onChange={(e) => setForm(p => ({ ...p, service_type: e.target.value }))} style={{ ...fieldStyle, paddingLeft: 32 }}>
                <option value="신규설치">신규 설치</option>
                <option value="이전설치">이전 설치</option>
                <option value="장비교정">장비 교정</option>
                <option value="A/S">A/S</option>
                <option value="B/S">B/S</option>
                <option value="교육">교육</option>
                <option value="유선기술지원">유선 기술지원</option>
              </select>
            </div>
          </div>

          <div className="svc-row2">
            <div>
              <label style={labelStyle}>고객 담당자</label>
              <select value={form.contact_id ?? ''} onChange={(e) => { setForm(p => ({ ...p, contact_id: e.target.value ? Number(e.target.value) : null })); clearError('contact_id') }} style={errors.contact_id ? { ...fieldStyle, border: errBorder } : fieldStyle}>
                <option value="">고객 담당자 선택</option>
                {contacts.map(c => <option key={c.contact_id} value={c.contact_id}>{c.name} {c.position ?? ''}</option>)}
              </select>
              <FieldError message={errors.contact_id} />
            </div>
            <div>
              <label style={labelStyle}>방문일자</label>
              <input type="date" className="date-fit" value={form.visit_date} onChange={(e) => { setForm(p => ({ ...p, visit_date: e.target.value })); clearError('visit_date') }} style={errors.visit_date ? { ...dateFieldStyle, border: errBorder } : dateFieldStyle} />
              <FieldError message={errors.visit_date} />
            </div>
          </div>

          {/* 납품 예정 장비 — **신규설치**로 쓰면 그 장비가 운용으로 바뀐다(2026-11-26).
              물건이 왔다는 뜻이므로 S/N·납입일을 여기서 받는다. */}
          {commissioning && (
            <div style={{ border: '1px dashed #9ca3af', borderRadius: R.control, padding: '10px 12px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ gridColumn: '1 / -1', fontSize: 12, color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                납품 예정 장비입니다 — S/N 과 납입일을 적으면 **운용**으로 바뀝니다 ({pendingDevice?.label})
              </div>
              <div>
                <label style={labelStyle}>S/N</label>
                <input value={serial} onChange={e => { setSerial(e.target.value); clearError('serial_number') }} placeholder="시리얼넘버"
                  style={errors.serial_number ? { ...fieldStyle, border: errBorder } : fieldStyle} />
                <FieldError message={errors.serial_number} />
              </div>
              <div>
                <label style={labelStyle}>납입일</label>
                <input type="date" className="date-fit" value={installDate} onChange={e => { setInstallDate(e.target.value); clearError('install_date') }}
                  style={errors.install_date ? { ...dateFieldStyle, border: errBorder } : dateFieldStyle} />
                <FieldError message={errors.install_date} />
              </div>
            </div>
          )}

          <div className="svc-row3">
            {/* 유무상 */}
            <div>
              <label style={labelStyle}>유무상</label>
              <div style={{ display: 'flex', background: NEUTRAL_BG, borderRadius: R.icon, padding: 3, height: 44, boxSizing: 'border-box' }}>
                <button type="button" onClick={() => setForm(p => ({ ...p, is_paid: true }))}
                  style={{ flex: 1, border: 'none', borderRadius: R.icon, cursor: 'pointer', fontSize: 14, fontWeight: 700, background: form.is_paid ? CARD_BG : 'transparent', color: form.is_paid ? TEXT : MUTED, transition: 'color 0.15s ease' }}>유상</button>
                <button type="button" onClick={() => setForm(p => ({ ...p, is_paid: false }))}
                  style={{ flex: 1, border: 'none', borderRadius: R.icon, cursor: 'pointer', fontSize: 14, fontWeight: 700, background: !form.is_paid ? CARD_BG : 'transparent', color: !form.is_paid ? TEXT : MUTED, transition: 'color 0.15s ease' }}>무상</button>
              </div>
            </div>
            {/* 시작시간 */}
            <div>
              <label style={labelStyle}>시작시간</label>
              <div style={timeBoxStyle}>
                <button type="button" onClick={() => setForm(p => ({ ...p, start_time: stepTime(p.start_time, -30) }))} className="svc-step" style={stepBtnStyle}>▼</button>
                <span style={{ flex: 1, textAlign: 'center', fontWeight: 700, fontSize: 16 }}>{form.start_time}</span>
                <button type="button" onClick={() => setForm(p => ({ ...p, start_time: stepTime(p.start_time, 30) }))} className="svc-step" style={stepBtnStyle}>▲</button>
              </div>
            </div>
            {/* 종료시간 (+ 안내 팝오버) */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: SUB }}>종료시간</span>
                <div ref={hintRef} style={{ display: 'flex' }}>
                  <button type="button" onClick={() => setShowHint(s => !s)}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: showHint ? BLUE : MUTED, display: 'inline-flex', alignItems: 'center' }}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                  </button>
                  {/* 모달 본문이 overflowY: auto 라 안에 두면 잘린다 — 포털로 띄운다 */}
                  <Popover
                    anchorRef={hintRef}
                    open={showHint}
                    onClose={() => setShowHint(false)}
                    align="end"
                    gap={6}
                    width={200}
                    style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: R.icon, boxShadow: '0 4px 12px rgba(0,0,0,0.1)', padding: '8px 10px', fontSize: 12, fontWeight: 500, color: TEXT, lineHeight: 1.5 }}
                  >
                    이동시간 + 작업 시간으로 기재 부탁드립니다
                  </Popover>
                </div>
              </div>
              <div style={timeBoxStyle}>
                <button type="button" onClick={() => setForm(p => ({ ...p, end_time: stepTime(p.end_time, -30) }))} className="svc-step" style={stepBtnStyle}>▼</button>
                <span style={{ flex: 1, textAlign: 'center', fontWeight: 700, fontSize: 16 }}>{form.end_time}</span>
                <button type="button" onClick={() => setForm(p => ({ ...p, end_time: stepTime(p.end_time, 30) }))} className="svc-step" style={stepBtnStyle}>▲</button>
              </div>
              {!orderValid ? (
                <div style={{ marginTop: 6, fontSize: 12, color: DANGER }}>종료시간을 시작시간 이후로 설정해주세요</div>
              ) : workHours <= 0 ? (
                <div style={{ marginTop: 6, fontSize: 12, color: DANGER }}>점심시간을 제외하면 작업시간이 0입니다</div>
              ) : (
                <div style={{ marginTop: 6, fontSize: 12, color: MUTED }}>작업시간 {workHours}h{lunchHours > 0 ? ` (점심 ${lunchHours}h 제외)` : ''}</div>
              )}
            </div>
          </div>

          <div style={{ border: errors.engineers ? errBorder : `1px solid ${BORDER}`, borderRadius: R.control, padding: 14, background: '#f8f9fb' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: SUB, marginRight: 4 }}>방문 엔지니어</span>
              {selectedEngineerIds.map(id => {
                const eng = engineers.find(e => e.engineer_id === id)
                if (!eng) return null
                return (
                  <button key={id} onClick={() => setSelectedEngineerIds(p => p.filter(i => i !== id))}
                    style={{ padding: '7px 12px', borderRadius: R.modal, border: '1px solid #234ea2', background: BLUE, color: CARD_BG, fontWeight: 700, fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, minWidth: 96 }}>
                    {eng.name} {eng.position || ''}
                    <span style={{ fontSize: 12, opacity: 0.8 }}>✕</span>
                  </button>
                )
              })}
              <button onClick={() => {
                const willExpand = !showExtraEngineers
                setShowExtraEngineers(willExpand)
                if (willExpand) requestAnimationFrame(() => { const el = scrollBodyRef.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }) })
              }}
                style={{ padding: '7px 12px', borderRadius: R.modal, border: `1px solid ${BORDER}`, background: showExtraEngineers ? BLUE_TINT : '#fff', color: BLUE, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                + 추가
              </button>
            </div>
            {showExtraEngineers && (
              <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 7, paddingTop: 10, borderTop: `1px solid ${BORDER}` }}>
                {selectableEngineers.filter(e => !selectedEngineerIds.includes(e.engineer_id)).map(eng => (
                  <button key={eng.engineer_id} onClick={() => { setSelectedEngineerIds(p => [...p, eng.engineer_id]); setShowExtraEngineers(false); clearError('engineers') }}
                    style={{ padding: '6px 12px', borderRadius: R.modal, border: `1px solid ${BORDER}`, background: '#fff', color: TEXT, fontWeight: 600, fontSize: 12, cursor: 'pointer', minWidth: 96, textAlign: 'center' }}>
                    {eng.name} {eng.position || ''}
                  </button>
                ))}
              </div>
            )}
            <FieldError message={errors.engineers} style={{ marginTop: 10 }} />
          </div>

          {/* 첨부파일 — 저장할 때 한꺼번에 올린다. 그 전까지는 브라우저에만 있다.
              아직 서버에 올라간 것이 없으므로 제거는 목록에서 빼기만 하면 된다(2단 확인이 필요 없다).
              행 모양·스크롤은 수정 모달과 같은 것을 쓴다. */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: SUB }}>첨부파일</span>
              <span className="num" style={{ fontSize: 12, color: MUTED }}>첨부 {files.length} / {ATTACH_MAX}</span>
            </div>

            {files.length > 0 && (
              <AttachmentListBox>
                {files.map((f, i) => (
                  <AttachmentRow
                    key={`${f.name}-${i}`}
                    name={f.name}
                    meta={formatBytes(f.size)}
                    divider={i < files.length - 1}
                    actions={
                      <button type="button" onClick={() => setFiles(p => p.filter((_, idx) => idx !== i))}
                        style={{ border: `1px solid ${BORDER}`, borderRadius: R.icon, background: '#fff', color: MUTED, fontSize: 12, fontWeight: 600, padding: '4px 9px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                        제거
                      </button>
                    }
                  />
                ))}
              </AttachmentListBox>
            )}

            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={files.length >= ATTACH_MAX}
              style={{ ...footerBtn, color: files.length >= ATTACH_MAX ? FAINT : SUB, cursor: files.length >= ATTACH_MAX ? 'default' : 'pointer' }}>
              {files.length >= ATTACH_MAX ? '최대 10개' : '첨부 추가'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ATTACH_ACCEPT}
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? [])
                e.target.value = ''
                setFiles(p => [...p, ...picked].slice(0, ATTACH_MAX))
              }}
              style={{ display: 'none' }}
            />
          </div>
        </>
      </ModalCard>
    </ModalOverlay>
  )
}
