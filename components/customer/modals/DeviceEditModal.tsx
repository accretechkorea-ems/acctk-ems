'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Device, DeviceForm } from '../types'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import { useFieldErrors, FieldError } from '@/components/common/fieldErrors'
import { useToast } from '@/components/common/Toast'
import { getDefaultImageUrl } from '../utils'
import { getInstallDisplay, installFormValue } from '@/lib/deviceInstall'
import { useDeviceImageUrls } from '@/hooks/useStorageImageUrls'
import { removeDeviceImage, uploadDeviceImage } from '@/hooks/customer/useDeviceCrud'
import { isDisposed, disposedLabel } from '@/lib/deviceStatus'
import EquipmentPicker from '@/components/customer/modals/EquipmentPicker'
import { R } from '@/lib/radius'
import { LABEL_WEIGHT, TEXT_LABEL } from '@/lib/textTokens'
import { BLUE, BLUE_HOVER, BORDER, FAINT, MUTED, NEUTRAL_BG, SUB, TEXT } from '@/components/common/ui'

/** 사진 삭제 확정 대기 시간. */
const IMG_CONFIRM_MS = 3000

type Props = {
  device: Device | null
  isSaving: boolean
  onClose: () => void
  /** `moveTo` 는 **사업장을 바꿨을 때만** 번호가 들어온다(그대로면 null). */
  onSave: (form: DeviceForm, packingFile: File | null, moveTo: number | null) => void
  /**
   * 고를 수 있는 사업장 — **같은 회사의 것 전부**(자기 자신 포함).
   * 비었거나 한 곳뿐이면 드롭다운이 서지 않는다 — 옮길 곳이 없다는 뜻이다.
   */
  sites?: readonly { customer_id: number; company_name: string | null; site_name: string | null }[]
  /** 지금 이 장비가 붙어 있는 사업장. 드롭다운의 시작값이다. */
  currentSiteId?: number
  /** 지우기 — 권한이 없으면 넘어오지 않는다(버튼도 내지 않는다). */
  onDelete?: () => void
  /** 폐기 처리 — 확인창부터 저장까지 훅이 한다(useDeviceCrud). */
  onDispose: () => void
  /** 폐기 취소 — 상태를 「사용중」으로 되돌린다. */
  onRestore: () => void
  onOpenPacking: () => void
  /** 사진을 바꾸거나 지운 직후 목록을 다시 읽는다 — 카드 썸네일이 바로 따라오게. */
  onImageChanged?: () => void
}

const labelStyle: CSSProperties = { fontSize: 13, fontWeight: LABEL_WEIGHT, color: TEXT_LABEL, marginBottom: 6, display: 'block' }
const fieldStyle: CSSProperties = {
  width: '100%', padding: '11px 12px', border: `1px solid ${BORDER}`, borderRadius: R.icon,
  boxSizing: 'border-box', color: TEXT, background: '#fff', outline: 'none', fontSize: 14,
}
const dateStyle: CSSProperties = { ...fieldStyle, colorScheme: 'light' }

/** 드롭다운에 적을 사업장 이름 — 사업장명이 없으면 회사·사업장 이름으로 떨어진다. */
const siteLabel = (s: { customer_id: number; company_name: string | null; site_name: string | null }): string =>
  (s.site_name ?? '').trim() || (s.company_name ?? '').trim() || `#${s.customer_id}`

/** 열었을 때의 값 — 폼의 시작값이자 **변경 여부의 기준**이다(한 곳에서 만든다). */
const formOf = (d: Device): DeviceForm => ({
  device_name: d.device_name ?? '',
  device_name2: d.device_name2 ?? '',
  option: d.option ?? '',
  serial_number: d.serial_number ?? '',
  program: d.program ?? 'ACCTee',
  /**
   * 납입일 — **날짜까지 아는 줄만** 날짜 칸에 넣는다(2026-12-04).
   *
   * 옛 자료는 달까지만 아는 줄이 1,213개다. 그 값('2016-03' · 월 하나 '3')은
   * `input type="date"` 가 받지 못해 **빈 칸으로 그려진다** — 전에는 그 빈 값이
   * 그대로 저장돼 **알던 달이 지워졌다**. 지금은 빈 칸으로 열고, 아는 값을 바로
   * 아래에 적어 주고, 건드리지 않으면 **네 칸을 보내지 않는다**
   * (hooks/customer/useDeviceCrud.ts 의 dropUntouchedInstall).
   * 이 값은 `dirty` 의 기준이기도 하다 — 빈 칸 그대로면 「바뀐 것 없음」이다.
   */
  install_date: installFormValue(d),
  category: d.category ?? '20',
})

export default function DeviceEditModal({ device, isSaving, onClose, onSave, onDelete, onDispose, onRestore, onOpenPacking, onImageChanged, sites, currentSiteId }: Props) {
  const [form, setForm] = useState<DeviceForm>({ device_name: '', device_name2: '', option: '', serial_number: '', program: 'ACCTee', install_date: '', category: '20' })
  const [packingFile, setPackingFile] = useState<File | null>(null)
  /**
   * 옮길 사업장 (2026-11-30, 단건 1).
   *
   * `form` 에 넣지 않는다 — DeviceForm 은 **등록 창과 함께 쓰는 모양**이고, 등록은
   * 지금 보고 있는 사업장에 그대로 만든다. 바꿨는지 여부는 아래 `dirty` 가 함께 본다.
   */
  const [moveTo, setMoveTo] = useState<number | null>(null)
  const { errors, setErrors, clearError, validate } = useFieldErrors<'device_name'>()

  // 장비 사진 — 저장 버튼과 무관하게 즉시 반영된다.
  // 목록(카드)은 이 모달을 저장하거나 화면을 다시 읽을 때 따라온다.
  const toast = useToast()
  const imageInputRef = useRef<HTMLInputElement | null>(null)
  // 처음 그릴 때부터 실제 사진을 보여준다. 다른 장비로 바뀌는 것은 아래 effect 가 맞춘다
  // (effect 로만 잡으면 첫 페인트에 기본 이미지가 잠깐 스친다).
  const [imageUrl, setImageUrl] = useState<string | null>(device?.image_url ?? null)
  const [imgBusy, setImgBusy] = useState(false)
  const [imgRemoving, setImgRemoving] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const removeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!

  useEffect(() => {
    if (device) {
      setForm(formOf(device))
      setPackingFile(null)
      setImageUrl(device.image_url)
      setMoveTo(null)
      setConfirmRemove(false)
      setErrors({})
    }
  // setErrors 는 useState 가 준 손잡이라 바뀌지 않는다(components/common/fieldErrors.tsx).
  }, [device, setErrors])

  useEffect(() => () => { if (removeTimer.current) clearTimeout(removeTimer.current) }, [])

  /** 열었을 때와 달라졌는가 — 그대로면 확인 없이 닫힌다(ModalOverlay). */
  const dirty = (device ? JSON.stringify(form) !== JSON.stringify(formOf(device)) : false) || packingFile !== null || moveTo !== null

  // 개별 사진 → 기본 이미지 → 없음 순으로 보여준다.
  //
  // 버킷이 비공개라 주소를 직접 못 만든다 — 서명 주소를 받아 쓴다(hooks/useStorageImageUrls.ts).
  // 모달은 한 장이고 **원본**이 필요하다(변환 폭을 주지 않는다). 훅은 조건부로 부를 수 없어
  // device 가 없을 때의 이른 반환보다 **앞에** 둔다.
  const defaultImg = device ? getDefaultImageUrl(device, supabaseUrl) : null
  const lookup = useDeviceImageUrls([imageUrl, defaultImg])
  const shownImage = lookup(imageUrl) ?? lookup(defaultImg)

  // 고를 수 있는 사업장 — 지워진 줄은 훅이 이미 뺐다. 자기 자신이 없으면 끼워 둔다.
  const pickableSites = sites ?? []

  if (!device) return null

  /** 폐기된 장비인가 — 뱃지와 버튼이 갈린다. */
  const disposed = isDisposed(device)

  /** 삭제는 두 번 눌러야 실행된다. 3초가 지나면 원래대로 돌아간다. */
  const armRemove = () => {
    if (removeTimer.current) clearTimeout(removeTimer.current)
    setConfirmRemove(true)
    removeTimer.current = setTimeout(() => { removeTimer.current = null; setConfirmRemove(false) }, IMG_CONFIRM_MS)
  }

  const handleImageFile = async (file: File | null) => {
    if (!file) return
    setImgBusy(true)
    // 지금 보이는 개별 사진을 기준으로 올린다 — 연달아 바꿔도 직전 파일이 정리된다.
    const r = await uploadDeviceImage({ ...device, image_url: imageUrl }, file)
    setImgBusy(false)
    if (!r.ok) { toast.error(r.error); return }
    setImageUrl(r.url)
    onImageChanged?.()
    toast.success('장비 사진이 등록되었습니다')
  }

  const handleImageRemove = async () => {
    if (removeTimer.current) { clearTimeout(removeTimer.current); removeTimer.current = null }
    setConfirmRemove(false)
    setImgRemoving(true)
    const r = await removeDeviceImage({ ...device, image_url: imageUrl })
    setImgRemoving(false)
    if (!r.ok) { toast.error(r.error); return }
    setImageUrl(null)
    onImageChanged?.()
    toast.success('장비 사진이 삭제되었습니다')
  }

  const handleSave = () => {
    const ok = validate({ device_name: form.device_name.trim() ? null : '장비 라인업을 입력해주세요' })
    if (!ok) return
    onSave(form, packingFile, moveTo)
  }

  return (
    // 사진은 저장 버튼과 무관하게 이미 반영됐으므로 변경 여부에 넣지 않는다 —
    // 칸의 글자와 고른 패킹 파일만 본다.
    <ModalOverlay onClose={onClose} confirmClose dirty={dirty}>
      <ModalCard
        width={720}
        footStyle={{ justifyContent: 'space-between' }}
        title={<>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: TEXT, letterSpacing: '-0.3px' }}>장비 수정</div>
            {/* 폐기된 장비임을 먼저 알린다 — 칸을 고치러 들어왔는데 목록에 없는 이유가 여기 있다. */}
            {disposed && (
              <span style={{ fontSize: 11, fontWeight: 700, color: SUB, background: NEUTRAL_BG, borderRadius: R.pill, padding: '3px 9px', whiteSpace: 'nowrap' }}>
                {disposedLabel(device)}
              </span>
            )}
          </div>
        </>}
        footer={<>
          <div style={{ display: 'flex', gap: 8 }}>
            {onDelete && (
            <button
              onClick={onDelete}
              disabled={isSaving}
              style={{ padding: '9px 16px', background: '#ef4444', color: '#fff', borderRadius: R.icon, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, opacity: isSaving ? 0.6 : 1 }}
            >삭제</button>
            )}
            {/* 폐기는 되돌릴 수 있어 빨강을 쓰지 않는다 — 삭제와 한눈에 갈라야 한다. */}
            <button
              onClick={disposed ? onRestore : onDispose}
              disabled={isSaving}
              title={disposed ? '상태를 「사용중」으로 되돌립니다' : '목록에서 숨기고 이력은 남깁니다'}
              style={{ padding: '9px 16px', background: '#fff', color: SUB, borderRadius: R.icon, border: `1px solid ${BORDER}`, cursor: 'pointer', fontWeight: 600, fontSize: 13, opacity: isSaving ? 0.6 : 1 }}
            >{disposed ? '폐기 취소' : '폐기 처리'}</button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={onClose}
              style={{ padding: '9px 16px', background: '#fff', color: SUB, borderRadius: R.icon, border: `1px solid ${BORDER}`, cursor: 'pointer', fontWeight: 600, fontSize: 13 }}
            >취소</button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              onMouseEnter={(e) => { if (!isSaving) e.currentTarget.style.background = BLUE_HOVER }}
              onMouseLeave={(e) => { if (!isSaving) e.currentTarget.style.background = BLUE }}
              style={{ padding: '9px 18px', background: BLUE, color: '#fff', borderRadius: R.icon, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, opacity: isSaving ? 0.6 : 1, transition: 'background 0.15s ease' }}
            >
              {isSaving ? '저장 중...' : '저장'}
            </button>
          </div>
        </>}
      >

        <div style={{ display: 'grid', gap: 14 }}>
          <div>
            <label style={labelStyle}>장비 라인업 / 모델명 / 옵션</label>
              {/* 마스터에서 고르거나 그냥 적는다(2026-11-26) — 등록 창과 같은 부품이다.
                  **3열 격자를 여기서 또 두지 않는다**(2026-11-27): 부품이 스스로 3열이라
                  한 번 더 감싸면 세 칸이 1fr 한 칸(390 에서 95px) 안에 다시 갇힌다. */}
              <EquipmentPicker
                lineup={form.device_name} model={form.device_name2} config={form.option}
                onChange={next => {
                  setForm(p => ({
                    ...p,
                    device_name: next.lineup ?? p.device_name,
                    device_name2: next.model ?? p.device_name2,
                    option: next.config ?? p.option,
                  }))
                  if (next.lineup !== undefined) clearError('device_name')
                }}
                fieldStyle={{ ...fieldStyle, fontSize: 13 }}
                lineupInvalid={!!errors.device_name}
              />
            <FieldError message={errors.device_name} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label style={labelStyle}>시리얼넘버</label>
              <input value={form.serial_number} onChange={(e) => setForm(p => ({ ...p, serial_number: e.target.value }))} placeholder="시리얼넘버" style={fieldStyle} />
            </div>
            <div>
              <label style={labelStyle}>프로그램</label>
              <select value={form.program} onChange={(e) => setForm(p => ({ ...p, program: e.target.value }))} style={fieldStyle}>
                <option value="ACCTee">ACCTee</option>
                <option value="Tims">Tims</option>
                <option value="CALYPSO">CALYPSO</option>
                <option value="없음">없음</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label style={labelStyle}>납입일자</label>
              <input type="date" className="date-fit" value={form.install_date} onChange={(e) => setForm(p => ({ ...p, install_date: e.target.value }))} style={dateStyle} />
              {/* 달까지만 아는 줄 — 날짜 칸이 그 값을 담지 못한다. 아는 만큼 적어 둔다. */}
              {form.install_date === '' && getInstallDisplay(device) !== '-' && (
                <div style={{ marginTop: 4, fontSize: 11, fontWeight: 500, color: MUTED }}>
                  지금 {getInstallDisplay(device)} — 날짜까지는 모릅니다. 비워 두면 그대로 둡니다
                </div>
              )}
            </div>
            <div>
              <label style={labelStyle}>구분</label>
              <select value={form.category} onChange={(e) => setForm(p => ({ ...p, category: e.target.value }))} style={fieldStyle}>
                <option value="20">20</option>
                <option value="81">81</option>
                <option value="83">83</option>
                <option value="84">84</option>
              </select>
            </div>
          </div>

          {/**
            * 사업장 — **같은 회사 안에서** 장비를 옮긴다 (2026-11-30, 단건 1).
            *
            * 고를 곳이 둘 이상일 때만 선다. 단독 사업장이나 회사 줄에서는 목록이 비어
            * 있어 이 줄이 아예 없다 — 누를 수 없는 칸을 두는 것보다 낫다.
            *
            * 바꾸면 장비만 가는 것이 아니라 **그 장비로 걸린 기록**(서비스·의뢰서·쇼룸
            * 사용)도 함께 간다. 라우트가 한다(/api/customer-change 의 device-move) —
            * 거기 머리말에 함께 옮기는 표의 전수가 있다.
            */}
          {pickableSites.length > 1 && (
            <div>
              <label style={labelStyle}>사업장</label>
              <select
                value={moveTo ?? currentSiteId ?? ''}
                onChange={e => {
                  const next = Number(e.target.value)
                  setMoveTo(next === currentSiteId ? null : next)
                }}
                style={fieldStyle}
              >
                {pickableSites.map(s => (
                  <option key={s.customer_id} value={s.customer_id}>{siteLabel(s)}</option>
                ))}
              </select>
              {moveTo !== null && (
                <div style={{ marginTop: 6, fontSize: 12, color: SUB }}>
                  저장하면 이 장비와 그 장비로 걸린 기록(서비스·의뢰서·쇼룸 사용)이 함께 옮겨집니다.
                </div>
              )}
            </div>
          )}

          <div>
            <label style={labelStyle}>
              납입의사록•패킹리스트
              {device.packing_list_url && (
                <button
                  type="button"
                  onClick={onOpenPacking}
                  style={{ marginLeft: 8, fontWeight: 700, color: BLUE, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 12 }}
                >
                  현재 파일 열기
                </button>
              )}
            </label>
            <label
              style={{
                ...fieldStyle, display: 'flex', alignItems: 'center', gap: 8,
                cursor: 'pointer', overflow: 'hidden',
              }}
            >
              <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 700, color: '#fff', background: BLUE, borderRadius: R.icon, padding: '5px 10px' }}>
                파일 선택
              </span>
              <span style={{ flex: 1, fontSize: 13, color: packingFile ? TEXT : MUTED, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {packingFile
                  ? packingFile.name
                  : device.packing_list_url
                    ? '등록됨 — 새 파일로 교체하려면 선택'
                    : '납입의사록•패킹리스트 파일 선택'}
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setPackingFile(e.target.files?.[0] ?? null)}
                style={{ display: 'none' }}
              />
            </label>
          </div>

          {/* 장비 사진 — 카드 우측 위는 수정 아이콘 자리라 여기서 바꾼다.
              고르는 즉시 올라가고 지우는 것도 즉시다(저장 버튼과 무관하다). */}
          <div>
            <label style={labelStyle}>장비 사진</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                role="img"
                aria-label={shownImage ? '장비 사진 미리보기' : '등록된 사진 없음'}
                style={{
                  width: 96, flexShrink: 0, aspectRatio: '4 / 3', borderRadius: R.icon, overflow: 'hidden',
                  border: shownImage ? `1px solid ${BORDER}` : `1px dashed ${BORDER}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff',
                  backgroundImage: shownImage ? `url("${shownImage}")` : undefined,
                  backgroundSize: '100% 100%', backgroundRepeat: 'no-repeat',
                }}
              >
                {!shownImage && <span style={{ fontSize: 11, fontWeight: 600, color: MUTED }}>없음</span>}
              </div>

              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, color: MUTED, marginBottom: 8 }}>
                  {imageUrl ? '등록된 사진' : shownImage ? '기본 이미지' : '등록된 사진이 없습니다'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    disabled={imgBusy}
                    onClick={() => imageInputRef.current?.click()}
                    style={{
                      border: `1px solid ${BORDER}`, borderRadius: R.icon, background: '#fff',
                      color: imgBusy ? FAINT : SUB, fontSize: 13, fontWeight: 600,
                      padding: '7px 12px', cursor: imgBusy ? 'default' : 'pointer', whiteSpace: 'nowrap',
                    }}
                  >
                    {imgBusy ? '올리는 중...' : '사진 변경'}
                  </button>

                  {imageUrl && (
                    <button
                      type="button"
                      disabled={imgBusy || imgRemoving}
                      onClick={() => { if (confirmRemove) void handleImageRemove(); else armRemove() }}
                      style={confirmRemove || imgRemoving
                        ? { border: 'none', borderRadius: R.icon, background: '#ef4444', color: '#fff', fontSize: 13, fontWeight: 700, padding: '8px 13px', cursor: imgRemoving ? 'default' : 'pointer', whiteSpace: 'nowrap', opacity: imgRemoving ? 0.6 : 1 }
                        : { border: `1px solid ${BORDER}`, borderRadius: R.icon, background: '#fff', color: MUTED, fontSize: 13, fontWeight: 600, padding: '7px 12px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                    >
                      {imgRemoving ? '삭제 중...' : confirmRemove ? '삭제 확인' : '사진 삭제'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <input
              ref={imageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ''; void handleImageFile(f) }}
              style={{ display: 'none' }}
            />
          </div>
        </div>

      </ModalCard>
    </ModalOverlay>
  )
}
