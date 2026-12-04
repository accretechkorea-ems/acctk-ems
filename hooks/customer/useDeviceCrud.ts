'use client'

// 장비 CRUD + 장비 사진 + 납입의사록·패킹리스트.
// 패킹리스트 업로드(uploadPackingFile)는 장비 추가·수정에서도 쓰이고 카드에서 직접 올릴 때도 쓰여서
// 장비 도메인 안에 함께 둔다.

import { useRef, useState } from 'react'
import { isPdfName, openPdf, pdfNameOf } from '@/lib/pdfViewer'
import { createClient } from '@/lib/supabase/client'
import { customerChange } from '@/lib/customerChange'
import { customerDelete } from '@/lib/customerDelete.client'
import { useToast } from '@/components/common/Toast'
import { DEVICE_BUCKET, deviceImagePath, isDefaultDeviceImage } from '@/lib/deviceImage'
import { useConfirm } from '@/components/common/ConfirmDialog'
import { downsizeImage } from '@/lib/leadCardImage'
import type { Device, DeviceForm } from '@/components/customer/types'
import { errMessage } from '@/lib/errMessage'
import { toInstallWrite, installFormValue } from '@/lib/deviceInstall'
import { isMasterPending, loadEquipmentMaster, type EquipmentMaster } from '@/lib/equipmentMaster'

// ── 장비 사진 ──
// 카드의 사진 아이콘과 「사진 등록」 모달이 같은 경로를 쓰도록 훅 바깥에 둔다.
//
// 저장하는 값은 **버킷 안의 경로**다(2026-10-23 — 버킷을 비공개로 돌린다). 예전에는
// getPublicUrl() 로 만든 공개 주소를 넣었는데 비공개 버킷에서는 열리지 않는다.
// 보여 줄 때는 /api/device-image 가 서명 주소를 준다(lib/deviceImage.ts).
const DEVICE_IMAGE_BUCKET = DEVICE_BUCKET
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const DEVICE_IMAGE_MAX_BYTES = 10 * 1024 * 1024

/**
 * 던져진 오류에서 보여줄 문구를 꺼낸다.
 * 스토리지 오류는 Error 지만 PostgrestError 는 평범한 객체라 둘 다 본다.
 */
function errText(e: unknown, fallback: string): string {
  if (e instanceof Error && e.message) return e.message
  if (e && typeof e === 'object' && 'message' in e) {
    const m = (e as { message?: unknown }).message
    if (typeof m === 'string' && m) return m
  }
  return fallback
}

/**
 * 공개 URL 에서 버킷 안 파일명만 꺼낸다.
 * 기본 이미지(default_*)면 null 을 돌려준다 — 여러 장비가 함께 쓰는 파일이라 절대 지우면 안 된다.
 */
export function deviceImageFileName(url: string | null | undefined): string | null {
  // 경로 뽑기는 공통 함수가 한다(옛 공개 주소·서명 주소·경로를 다 받아들인다).
  const name = deviceImagePath(url)
  if (!name) return null
  // 기본 이미지는 여러 장비가 함께 쓰는 파일이라 절대 지우면 안 된다.
  if (isDefaultDeviceImage(name)) return null
  return name
}

/**
 * data URL 을 Blob 으로 바꾼다.
 * fetch(dataUrl) 로 하면 안 된다 — 그 요청은 CSP 의 connect-src 를 타는데(next.config.ts)
 * 거기에 data: 가 없어 브라우저가 막고 「Failed to fetch」 로 떨어진다. 여기서 직접 디코딩한다.
 */
function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',')
  if (!dataUrl.startsWith('data:') || comma < 0) throw new Error('이미지를 변환하지 못했습니다')
  const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? 'image/jpeg'
  const bin = atob(dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

/**
 * 장비 사진 1장 업로드.
 * 명함과 같은 방식으로 브라우저에서 줄여(긴 변 1600px, JPEG 0.8) 올린다 — 원본 그대로 올리면
 * 카드 한 장에 수 MB 짜리가 걸린다. 갈아 끼운 뒤에는 옛 파일을 지운다(기본 이미지는 제외).
 * 실패하면 어느 단계였는지 함께 남긴다 — 축소·변환·업로드·갱신이 각각 다른 이유로 실패한다.
 */
export async function uploadDeviceImage(
  device: Device,
  file: File,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return { ok: false, error: 'JPG, PNG, WEBP, GIF 형식의 이미지만 업로드 가능합니다' }
  }
  if (file.size > DEVICE_IMAGE_MAX_BYTES) {
    return { ok: false, error: '파일 크기는 10MB 이하여야 합니다' }
  }

  const supabase = createClient()
  let step = '준비'
  try {
    step = '이미지 축소'
    const { dataUrl } = await downsizeImage(file)

    step = '이미지 변환'
    const blob = dataUrlToBlob(dataUrl)
    const fileName = `device-${device.device_id}-${Date.now()}.jpg`

    step = '스토리지 업로드'
    const { error: uploadError } = await supabase.storage
      .from(DEVICE_IMAGE_BUCKET)
      .upload(fileName, blob, { upsert: true, contentType: 'image/jpeg' })
    if (uploadError) throw uploadError

    step = 'DB 갱신'
    // **경로만** 저장한다 — 공개 주소를 넣으면 비공개 버킷에서 깨진다.
    // 쓰기는 **라우트**가 한다(2026-11-26) — 브라우저가 devices 를 직접 고치던 마지막
    // 두 칸(사진·패킹리스트)을 옮겼다. 사건도 그쪽이 함께 남긴다.
    const saved = await customerChange({ action: 'device-photo', id: device.device_id, path: fileName })
    if (!saved.ok) throw new Error(saved.error)

    // 옛 파일 정리. 여기서 실패해도 교체 자체는 끝난 것이라 되돌리지 않고 로그만 남긴다.
    const old = deviceImageFileName(device.image_url)
    if (old && old !== fileName) {
      const { error } = await supabase.storage.from(DEVICE_IMAGE_BUCKET).remove([old])
      if (error) console.error('[장비사진] 옛 파일 삭제 실패 — 고아 파일이 남는다', { old, error })
    }
    return { ok: true, url: fileName }
  } catch (error) {
    console.error('[장비사진] 업로드 실패', {
      step, deviceId: device.device_id, fileName: file.name, fileType: file.type, fileSize: file.size, error,
    })
    return { ok: false, error: `${errText(error, '장비 사진 업로드 중 오류가 발생했습니다')} (${step})` }
  }
}

/** 개별 사진을 지운다 — image_url 을 비우고 파일도 지운다. 화면은 기본 이미지로 돌아간다. */
export async function removeDeviceImage(device: Device): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = createClient()
  try {
    // 칸을 비우는 것도 라우트가 한다(2026-11-26). 파일은 그 뒤에 저장소에서 지운다.
    const cleared = await customerChange({ action: 'device-photo', id: device.device_id, path: null })
    if (!cleared.ok) throw new Error(cleared.error)

    const old = deviceImageFileName(device.image_url)
    if (old) {
      const { error: rmErr } = await supabase.storage.from(DEVICE_IMAGE_BUCKET).remove([old])
      if (rmErr) console.error('[장비사진] 파일 삭제 실패 — 고아 파일이 남는다', { old, error: rmErr })
    }
    return { ok: true }
  } catch (error) {
    console.error('[장비사진] 삭제 실패', { deviceId: device.device_id, error })
    return { ok: false, error: errText(error, '장비 사진 삭제 중 오류가 발생했습니다') }
  }
}

type Args = {
  customerId: number
  fetchDetail: () => Promise<boolean>
}

/**
 * 장비 칸 한 벌 — 추가·수정이 같은 모양을 보낸다(라우트의 흰 목록과 짝이다).
 *
 * **마스터 밖 값인지**(master_pending)는 저장할 때 센다(2026-11-26) — 폼은 자유 입력을
 * 받고, 목록에 없는 이름이면 그 줄에 자국을 남긴다. 마스터가 아직 없으면 늘 거짓이다.
 */
const devicePatch = (form: DeviceForm, master: EquipmentMaster) => ({
  master_pending: isMasterPending(master, form.device_name, form.device_name2, form.option),
  device_name: form.device_name.trim(),
  device_name2: form.device_name2.trim() || null,
  option: form.option.trim() || null,
  serial_number: form.serial_number.trim() || null,
  program: form.program,
  category: form.category,
  // 납입 — **네 칸을 함께** 적는다(2026-12-04, lib/deviceInstall.ts). 폼은 날짜 선택이라
  // 늘 날짜까지다(install_day_known = true). 옛 두 칸의 꼴은 지금까지와 같다.
  // 칸이 아직 없는 DB 에서는 라우트가 빼고 담는다(dropMissingDeviceColumns).
  ...toInstallWrite(form.install_date),
})

/**
 * 수정에서 **날짜를 건드리지 않았으면 네 칸을 아예 보내지 않는다**(2026-12-04).
 *
 * 까닭 — 달까지만 아는 줄(1,213줄)은 날짜 칸에 넣을 값이 없다('2016-03' 은
 * `input type="date"` 가 받지 못한다). 그래서 수정 창의 날짜 칸이 **빈 채로** 열리는데,
 * 그대로 저장하면 「빈 값」이 들어가 **알던 달이 지워진다**. 전에는 실제로 그랬다 —
 * `install_date: form.install_date || null` 이 월 하나('3')를 null 로 덮었다.
 * 값이 그대로면 보내지 않고, **일부러 비웠을 때만** 네 칸을 비운다.
 */
const dropUntouchedInstall = (patch: Record<string, unknown>, form: DeviceForm, before: Device) => {
  if (form.install_date !== installFormValue(before)) return patch
  const out = { ...patch }
  for (const f of ['install_at', 'install_day_known', 'install_date', 'install_year']) delete out[f]
  return out
}

export function useDeviceCrud({ customerId, fetchDetail }: Args) {
  const supabase = createClient()
  const toast = useToast()
  const confirmDialog = useConfirm()

  const [isAddDeviceModalOpen, setIsAddDeviceModalOpen] = useState(false)
  // 파일 열기 연타 가드(렌더를 기다리지 않는다). 화면에는 빈 탭이 먼저 떠 반응이 보인다.
  const openBusyRef = useRef(false)
  const [selectedDevice, setSelectedDevice] = useState<Device | null>(null)
  const [isSavingDevice, setIsSavingDevice] = useState(false)
  const [isSavingDeviceEdit, setIsSavingDeviceEdit] = useState(false)

  // ── 장비 CRUD ──
  const handleAddDevice = async (form: DeviceForm, packingFile: File | null) => {
    setIsSavingDevice(true)
    try {
      // 장비를 먼저 등록하고 device_id를 받아온다 (패킹 파일명에 사용)
      // 저장은 **라우트가** 한다(2026-11-23) — 바뀐 칸을 사건으로 함께 적는다.
      const r = await customerChange({ action: 'device-add', customerId, patch: devicePatch(form, await loadEquipmentMaster()) })
      if (!r.ok) throw new Error(r.error)
      const inserted = { device_id: Number(r.data.device_id) }

      // 납입의사록·패킹리스트 파일이 있으면 업로드 후 경로 연결
      if (packingFile) {
        const path = await uploadPackingFile(inserted.device_id, packingFile)
        const saved = await customerChange({ action: 'device-packing', id: inserted.device_id, path })
        if (!saved.ok) throw new Error(saved.error)
      }

      toast.success('장비가 추가되었습니다')
      setIsAddDeviceModalOpen(false)
      await fetchDetail()
    } catch (error) {
      toast.error(errMessage(error, '장비 추가 중 오류가 발생했습니다'))
    } finally {
      setIsSavingDevice(false)
    }
  }

  /**
   * @param moveTo 다른 사업장으로 옮길 때 그 번호. 그대로면 null (2026-11-30, 단건 1).
   */
  const handleUpdateDevice = async (form: DeviceForm, packingFile: File | null, moveTo: number | null = null) => {
    if (!selectedDevice) return
    setIsSavingDeviceEdit(true)
    try {
      // 새 납입의사록·패킹리스트 파일이 선택됐으면 업로드 후 경로 갱신.
      // 파일 경로는 **저장소를 거치는 값**이라 라우트의 흰 목록에 없다 — 여기서 따로 쓴다.
      let newPackingPath: string | null = null
      if (packingFile) {
        newPackingPath = await uploadPackingFile(selectedDevice.device_id, packingFile)
      }
      const r = await customerChange({
        action: 'device-edit', id: selectedDevice.device_id,
        patch: dropUntouchedInstall(devicePatch(form, await loadEquipmentMaster()), form, selectedDevice),
      })
      if (!r.ok) throw new Error(r.error)
      if (newPackingPath) {
        const saved = await customerChange({ action: 'device-packing', id: selectedDevice.device_id, path: newPackingPath })
        if (!saved.ok) throw new Error(saved.error)
      }

      // 교체 성공 후 기존 파일은 스토리지에서 삭제 (버킷에 고아 파일이 남지 않도록)
      if (newPackingPath && selectedDevice.packing_list_url) {
        const oldPath = toPackingPath(selectedDevice.packing_list_url)
        if (oldPath && oldPath !== newPackingPath) {
          await supabase.storage.from('packing-lists').remove([oldPath])
        }
      }

      /**
       * 사업장을 바꿨으면 **칸을 저장한 뒤** 옮긴다. 순서가 중요하다 — 먼저 옮기면
       * 뒤이은 device-edit 이 이미 남의 사업장이 된 줄을 고치게 되고, 실패했을 때
       * 「어디까지 됐나」가 흐려진다. 옮기기는 라우트가 걸린 기록까지 함께 끌고 간다.
       */
      let movedNote = ''
      if (moveTo != null && moveTo !== customerId) {
        const m = await customerChange({ action: 'device-move', id: selectedDevice.device_id, toCustomerId: moveTo })
        if (!m.ok) throw new Error(m.error)
        const moved = (m.data?.moved ?? {}) as Record<string, number>
        const n = Object.values(moved).reduce((a, b) => a + (Number(b) || 0), 0)
        movedNote = n > 0 ? ` — 걸린 기록 ${n}건도 함께 옮겼습니다` : ''
      }

      toast.success(movedNote ? `장비를 옮겼습니다${movedNote}` : '장비 정보가 수정되었습니다')
      setSelectedDevice(null)
      await fetchDetail()
    } catch (error) {
      toast.error(errMessage(error, '장비 수정 중 오류가 발생했습니다'))
    } finally {
      setIsSavingDeviceEdit(false)
    }
  }

  /**
   * 장비 삭제 — **숨기기다**(deleted_at). 라우트가 한다(2026-11-23).
   * 슈퍼관리자만 할 수 있고, 까닭을 받아 사건으로 남긴다.
   * 쓰던 장비라면 삭제가 아니라 「폐기 처리」가 맞다 — 창이 그 말을 먼저 한다.
   */
  const [deleteDeviceOpen, setDeleteDeviceOpen] = useState(false)
  const openDeleteDevice = () => { if (selectedDevice) setDeleteDeviceOpen(true) }
  const confirmDeleteDevice = async (reason: string) => {
    if (!selectedDevice) return
    setIsSavingDeviceEdit(true)
    const r = await customerDelete({ action: 'delete', target: 'device', id: selectedDevice.device_id, reason })
    setIsSavingDeviceEdit(false)
    if (!r.ok) { toast.error(r.error); return }
    setDeleteDeviceOpen(false)
    toast.success('장비를 숨겼습니다')
    setSelectedDevice(null)
    await fetchDetail()
  }

  const handleDisposeDevice = async () => {
    if (!selectedDevice) return
    const ok = await confirmDialog({
      title: '장비 폐기 처리',
      message: '이 장비를 폐기 처리할까요? 목록에서 숨겨지고 이력은 남습니다',
      confirmText: '폐기 처리',
    })
    if (!ok) return
    setIsSavingDeviceEdit(true)
    // 쓰기는 **라우트**가 한다(2026-11-25) — 사건을 함께 남기고, 열 권한(42501)에 걸리지 않는다.
    const r = await customerChange({ action: 'device-dispose', id: selectedDevice.device_id })
    setIsSavingDeviceEdit(false)
    if (!r.ok) { toast.error(r.error || '폐기 처리 중 오류가 발생했습니다'); return }
    toast.success('장비를 폐기 처리했습니다')
    setSelectedDevice(null)
    await fetchDetail()
  }

  /** 폐기 취소 — 상태를 「사용중」으로 되돌리고 폐기일을 비운다. 확인창은 두지 않는다(되돌리는 쪽이다). */
  const handleRestoreDevice = async () => {
    if (!selectedDevice) return
    setIsSavingDeviceEdit(true)
    const r = await customerChange({ action: 'device-restore', id: selectedDevice.device_id })
    setIsSavingDeviceEdit(false)
    if (!r.ok) { toast.error(r.error || '폐기 취소 중 오류가 발생했습니다'); return }
    toast.success('폐기를 취소했습니다')
    setSelectedDevice(null)
    await fetchDetail()
  }
  // 사진 등록 창(DeviceImageModal)과 그 상태는 걷었다(2026-11-26) — 카드 클릭이
  // **크게 보기**로 바뀌면서 그 창을 여는 길이 하나도 남지 않았다. 올리고 바꾸고
  // 지우는 일은 장비 수정 창 한 곳이고, 업로드 자체는 위의 uploadDeviceImage 가 한다.

  // ── 납입의사록·패킹리스트 (비공개 버킷 + 서명 URL) ──
  // 파일을 packing-lists 버킷에 올리고 "저장 경로(파일명)"를 반환한다.
  // DB(packing_list_url)에는 전체 URL이 아니라 경로만 저장해, 열 때마다 시간제한 서명 URL을 발급한다.
  const uploadPackingFile = async (deviceId: number, file: File): Promise<string> => {
    // **PDF 만** 받는다(2026-11-26 지시). 전에는 엑셀·워드·사진까지 받았는데,
    // 납입의사록·패킹리스트는 받아 보관하는 문서라 열어 보는 자리(모달 뷰어)가 PDF 뿐이다 —
    // 다른 형식은 새 탭으로 떨어져 기기마다 열리는 모양이 달랐다.
    // 확장자도 함께 본다: 브라우저가 type 을 비워 보내는 일이 있다(끌어다 놓기·일부 기기).
    if ((file.type && file.type !== 'application/pdf') || !/.pdf$/i.test(file.name)) {
      throw new Error('납입의사록·패킹리스트는 PDF 만 올릴 수 있습니다')
    }
    if (file.size > 20 * 1024 * 1024) {
      throw new Error('파일 크기는 20MB 이하여야 합니다.')
    }
    const ext = file.name.split('.').pop()
    const fileName = `packing-${deviceId}-${Date.now()}.${ext}`
    const { error: uploadError } = await supabase.storage.from('packing-lists').upload(fileName, file, { upsert: true })
    if (uploadError) throw uploadError
    return fileName
  }

  // 저장값에서 버킷 내 경로만 추출 (과거에 전체 public URL로 저장된 데이터도 호환)
  const toPackingPath = (stored: string): string => {
    const marker = '/packing-lists/'
    const idx = stored.indexOf(marker)
    return idx >= 0 ? stored.slice(idx + marker.length) : stored
  }

  const handleOpenPacking = async (device: Device) => {
    // 렌더를 기다리지 않는 연타 가드 — 두 번 들어오면 탭이 두 개 열린다.
    if (openBusyRef.current) return
    openBusyRef.current = true
    if (!device.packing_list_url) return
    // 팝업 차단 회피: 클릭 시점에 빈 탭을 먼저 연 뒤 서명 URL을 채운다.
    // (주의: window.open 옵션에 'noopener'를 넣으면 null이 반환되어 탭 제어가 불가하므로 넣지 않는다)
    const win = window.open('', '_blank')
    try {
      const path = toPackingPath(device.packing_list_url)
      const { data, error } = await supabase.storage.from('packing-lists').createSignedUrl(path, 3600)
      if (error || !data?.signedUrl) throw error || new Error('파일을 열 수 없습니다.')
      // PDF 면 모달 뷰어로, 사진이면 종전대로 새 탭이다(뷰어는 PDF 만 그린다).
      if (isPdfName(path)) {
        openPdf({ url: data.signedUrl, name: pdfNameOf(path, '납입의사록.pdf') }, win)
      } else if (win) {
        win.opener = null // 보안: 열린 탭이 원본 창에 접근하지 못하도록
        win.location.href = data.signedUrl
      } else {
        // 팝업이 차단된 경우 현재 탭에서 열기
        window.open(data.signedUrl, '_blank')
      }
    } catch (error) {
      if (win) win.close()
      toast.error(errMessage(error, '파일을 여는 중 오류가 발생했습니다'))
    } finally {
      openBusyRef.current = false   // 실패해도 다시 누를 수 있어야 한다
    }
  }

  const handleUploadPacking = async (device: Device, file: File) => {
    try {
      const path = await uploadPackingFile(device.device_id, file)
      const saved = await customerChange({ action: 'device-packing', id: device.device_id, path })
      if (!saved.ok) throw new Error(saved.error)
      toast.success('납입의사록·패킹리스트가 등록되었습니다')
      await fetchDetail()
    } catch (error) {
      toast.error(errMessage(error, '파일 업로드 중 오류가 발생했습니다'))
    }
  }

  return {
    isAddDeviceModalOpen, setIsAddDeviceModalOpen,
    selectedDevice, setSelectedDevice,
    isSavingDevice, isSavingDeviceEdit,
    handleAddDevice, handleUpdateDevice,
    // 삭제 — 창을 열고(openDeleteDevice), 창이 까닭과 함께 부른다.
    deleteDeviceOpen, setDeleteDeviceOpen, openDeleteDevice, confirmDeleteDevice,
    handleDisposeDevice, handleRestoreDevice,
    handleOpenPacking, handleUploadPacking,
  }
}
