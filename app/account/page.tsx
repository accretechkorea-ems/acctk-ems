'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { loadMe } from '@/lib/appData/me'
import { useMe } from '@/lib/appData/MeProvider'
import { useAvatarUrl } from '@/hooks/useAvatarUrl'
import {
  PROFILE_BUCKET, PROFILE_IMAGE_MAX_BYTES, PROFILE_IMAGE_TYPES, profileImageFileName,
  profileImagePath, isOwnProfileImageName,
} from '@/lib/profileImage'
import { useRouter } from 'next/navigation'
import { INITIALS_TAKEN_MESSAGE, isInitialsTaken, normalizeInitials } from '@/lib/initials'
// 저장은 /api/profile 이 한다 — 겹침을 가리는 **낱말**로 글자를 고른다(lib/profileWrite.ts).
import { PROFILE_INITIALS_TAKEN } from '@/lib/profileWrite'
import AddressField from '@/components/customer/modals/AddressField'
import { geocodeAddress } from '@/lib/geocode'
import { R } from '@/lib/radius'
import { PASSWORD_MIN, PASSWORD_SHORT_MESSAGE, isPasswordLongEnough } from '@/lib/accountRules'
import MySnippets, { AccountTab } from '@/components/account/MySnippets'
import { BLUE, CARD_BG, DANGER, DANGER_TINT, MUTED, SUB } from '@/components/common/ui'

/**
 * 갈아 끼운 뒤 남은 **옛 프로필 사진**을 버킷에서 지운다.
 *
 * 지우는 일은 라우트가 한다(service role) — 버킷이 비공개라 정책을 타고, 지우기는
 * 되돌릴 수 없어 「자기 사진인가 · 아직 쓰는 사진인가」를 서버에서 한 번 더 본다
 * (app/api/profile-image/route.ts 의 DELETE).
 *
 * 여기서는 **부를 이유가 없는 경우를 걸러내고** 결과를 삼킨다.
 *   · 바뀐 것이 없다(같은 파일) — 지금 쓰는 사진을 지울 뻔한 자리다
 *   · 우리 버킷 파일이 아니다(외부 주소·빈 값) — 지울 것이 없다
 *   · 이름이 자기 것이 아니다 — 라우트가 403 으로 막을 요청을 미리 접는다
 */
async function cleanupOldProfileImage(
  oldPath: string | null,
  newPath: string | null,
  engineerId: number,
): Promise<void> {
  if (!oldPath || oldPath === newPath) return
  if (!isOwnProfileImageName(oldPath, engineerId)) return
  try {
    const res = await fetch(`/api/profile-image?path=${encodeURIComponent(oldPath)}`, { method: 'DELETE' })
    if (!res.ok) console.warn('[account] 옛 사진 삭제 실패 — 고아 파일이 남는다', oldPath, res.status)
  } catch (e) {
    console.warn('[account] 옛 사진 삭제 요청 실패 — 고아 파일이 남는다', oldPath, e)
  }
}

const PAGE_BG = '#f4f5f7'
const PANEL_BG = CARD_BG
const INPUT_BORDER = '#e2e4e9'
const TEXT_PRIMARY = '#111113'
const TEXT_SECONDARY = SUB
const BLUE_BG = BLUE
const BLUE_TEXT = CARD_BG
const DANGER_BG = DANGER
/** 프로필 사진 지름. 받아 올 변환 폭을 이 값으로 정한다(lib/profileImage.ts). */
const AVATAR_SIZE = 72

type Engineer = {
  engineer_id: number
  name: string
  position: string | null
  email: string | null
  tel: string | null
}

/** 저장 결과 한 줄 — 성공·실패 두 가지. */
type Msg = { type: 'success' | 'error'; text: string } | null

/**
 * 결과 알림 상자. **화면 함수 밖**에 둔다 — 렌더 안에서 만들면 매번 새 종류의
 * 컴포넌트가 되어(react-hooks/static-components) 그 안의 상태·포커스가 날아간다.
 */
const MessageBox = ({ message }: { message: Msg }) => {
  if (!message) return null
  return (
    <div style={{
      marginTop: 16, padding: '12px 16px', borderRadius: R.tile,
      background: message.type === 'success' ? '#f0fdf4' : DANGER_TINT,
      color: message.type === 'success' ? '#166534' : DANGER_BG,
      fontSize: 14, fontWeight: 600,
    }}>
      {message.text}
    </div>
  )
}

export default function AccountPage() {
  const supabase = createClient()
  const router = useRouter()
  /**
   * 저장 뒤 **Provider 까지** 다시 읽는다.
   *
   * 예전에는 invalidateMe()·invalidateEngineers() 만 불렀다. 그 둘은 모듈 캐시를 버리는
   * 일이라, 같은 레이아웃 안에서 화면만 옮기면(내 정보 → 고객사 현황) Provider 가 들고 있는
   * me 는 **옛 값 그대로**였다. 자택 주소를 지워도 지도의 「자택」이 그대로 살아 있었다.
   * refresh() 는 캐시를 버리고 다시 읽어 Provider 상태까지 갈아 준다(MeProvider).
   */
  const { me, refresh: refreshMe } = useMe()
  /** 어느 탭을 보고 있나 — 기본은 종전 화면(프로필·비밀번호), 「내 문구」가 둘째다(문구함 2026-11-25). */
  const [tab, setTab] = useState<'basic' | 'snippets'>('basic')

  const [engineer, setEngineer] = useState<Engineer | null>(null)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [initials, setInitials] = useState('')
  const [tel, setTel] = useState('')   // 전화번호(선택)
  /**
   * 자택 주소(선택). 고객사 지도의 「자택 출발」에만 쓴다.
   *
   * 좌표(home_lat·home_lng)는 저장할 때 이 주소를 지오코딩해 함께 넣는다 — 업체 등록과
   * 같은 경로다(lib/geocode.ts). 주소가 그대로면 다시 변환하지 않는다(카카오 호출 한 번과
   * 7초 대기를 아낀다). 비우고 저장하면 세 칸 모두 null 이 된다.
   *
   * **남에게 보이지 않는다** — 직원 목록·관리자 화면의 조회 열에 이 칸이 없다.
   */
  const [homeAddress, setHomeAddress] = useState('')
  /** 불러온 값 — 주소가 바뀌었는지 가늠해 지오코딩 여부를 정한다. */
  const [savedHome, setSavedHome] = useState<{ address: string; lat: number | null; lng: number | null }>(
    { address: '', lat: null, lng: null },
  )
  const [profileImageFile, setProfileImageFile] = useState<File | null>(null)
  /** DB 에 저장된 값 — **버킷 안의 경로**다(옛 행은 공개 URL 일 수 있다). */
  const [profileImagePathValue, setProfileImagePathValue] = useState<string | null>(null)
  /** 방금 고른 파일의 미리보기(blob:). 저장 전까지만 쓴다. */
  const [pickedPreview, setPickedPreview] = useState<string | null>(null)
  const [isSavingProfile, setIsSavingProfile] = useState(false)
  const [profileMessage, setProfileMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isSavingPassword, setIsSavingPassword] = useState(false)
  const [passwordMessage, setPasswordMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const inputStyle = {
    width: '100%',
    padding: 12,
    border: `1px solid ${INPUT_BORDER}`,
    borderRadius: R.tile,
    background: PAGE_BG,
    color: TEXT_PRIMARY,
    boxSizing: 'border-box' as const,
    outline: 'none',
    fontSize: 15,
  }

  useEffect(() => {
    const fetchProfile = async () => {
      // 세션은 공통 층에서(조회 0회). 자기 행은 편집 칸(이니셜·프로필 사진)까지 필요해
      // 여기서 그대로 읽는다 — 저장 직후 다시 읽어야 하는 화면이다.
      const { email: userEmail } = await loadMe()
      setEmail(userEmail ?? '')

      const { data: engineerData } = await supabase
        .from('engineers')
        .select('*')
        .eq('email', userEmail ?? '')
        .maybeSingle()

      if (engineerData) {
        setEngineer(engineerData)
        setName(engineerData.name ?? '')
        setInitials(engineerData.initials ?? '')
        setTel(engineerData.tel ?? '')
        setHomeAddress(engineerData.home_address ?? '')
        setSavedHome({
          address: engineerData.home_address ?? '',
          lat: engineerData.home_lat == null ? null : Number(engineerData.home_lat),
          lng: engineerData.home_lng == null ? null : Number(engineerData.home_lng),
        })
        setProfileImagePathValue(engineerData.profile_image_url ?? null)
      }
    }

    fetchProfile()
  // supabase 는 한 덩어리다(lib/supabase/client.ts) — 넣어도 다시 돌지 않는다.
  }, [supabase])

  const handleSaveProfile = async () => {
    if (!engineer) return
    if (!name.trim()) {
      setProfileMessage({ type: 'error', text: '이름을 입력해주세요.' })
      return
    }

    setIsSavingProfile(true)
    setProfileMessage(null)

    // 본인 페이지도 이니셜을 고칠 수 있는 자리다 — 관리자 화면과 같은 규칙으로 막는다.
    //
    // ⚠ 이 검사는 **사진을 올리기 전에** 있다(2026-12-04). 저장 자체는 /api/profile 이
    //   하고 거기서도 같은 판정을 하지만, 그때는 이미 사진이 버킷에 올라가 있다 —
    //   겹쳤을 때 고아 사진을 남기지 않으려고 여기서 **먼저** 본다.
    //   (재직자만 세고, 자기 자신은 뺀다. 여기 조회는 RLS 가 가린 행을 못 볼 수 있다 —
    //    최종 판정은 라우트가 service role 로 다시 본다.)
    if (initials.trim()) {
      const { data: peers, error: peerErr } = await supabase
        .from('engineers')
        .select('engineer_id, initials, resigned_date')
        .eq('initials', normalizeInitials(initials))
      if (peerErr) console.error('[account] 이니셜 조회 실패', peerErr)
      if (isInitialsTaken(peers, initials, engineer.engineer_id)) {
        setProfileMessage({ type: 'error', text: INITIALS_TAKEN_MESSAGE })
        setIsSavingProfile(false)
        return
      }
    }

    // 프로필 사진 — 저장하는 값은 **버킷 안의 경로**다.
    //
    // 예전에는 getPublicUrl() 로 만든 공개 주소를 넣었는데, 이 버킷은 비공개라 그 주소는
    // 열리지 않는다(2026-10-23 확인: HTTP 400 — 사진이 늘 깨져 있었다). 보여 줄 때는
    // /api/profile-image 가 서명 URL 을 준다(lib/profileImage.ts).
    let imagePath = profileImagePathValue
    // 갈아 끼우기 전의 파일 — 저장이 끝나면 이것을 지운다. 외부 주소·빈 값이면 null 이다
    // (lib/storagePath.ts — 우리 버킷 주소가 아니면 지울 것이 없다).
    const previousImagePath = profileImagePath(profileImagePathValue)

    if (profileImageFile) {
      if (!(PROFILE_IMAGE_TYPES as readonly string[]).includes(profileImageFile.type)) {
        setProfileMessage({ type: 'error', text: 'JPG, PNG, WEBP, GIF 형식의 이미지만 업로드 가능합니다.' })
        setIsSavingProfile(false)
        return
      }
      if (profileImageFile.size > PROFILE_IMAGE_MAX_BYTES) {
        setProfileMessage({ type: 'error', text: '파일 크기는 5MB 이하여야 합니다.' })
        setIsSavingProfile(false)
        return
      }
      const fileName = profileImageFileName(engineer.engineer_id, profileImageFile.name, Date.now())

      const { error: uploadError } = await supabase.storage
        .from(PROFILE_BUCKET)
        .upload(fileName, profileImageFile, { upsert: true })

      if (uploadError) {
        console.error('[account] 사진 업로드 실패', uploadError)
        setProfileMessage({ type: 'error', text: '사진 업로드 중 오류가 발생했습니다.' })
        setIsSavingProfile(false)
        return
      }

      imagePath = fileName
    }

    // ── 자택 주소 → 좌표 ────────────────────────────────────────────────
    // 비웠으면 세 칸 모두 null. 주소가 그대로면 가진 좌표를 그대로 둔다(다시 변환하지 않는다).
    // 새 주소면 지오코딩한다 — 실패하면 **주소는 저장하고 좌표만 비운다**. 주소 자체는
    // 쓸모가 있고(사람이 읽는다), 좌표가 없으면 지도의 「자택 출발」이 흐리게 남는다.
    const home = homeAddress.trim()
    let homeLat = savedHome.lat
    let homeLng = savedHome.lng
    let geoFailed = false
    if (!home) {
      homeLat = null
      homeLng = null
    } else if (home !== savedHome.address || homeLat == null || homeLng == null) {
      try {
        const coords = await geocodeAddress(home)
        homeLat = coords.latitude
        homeLng = coords.longitude
      } catch (e) {
        console.error('[account] 자택 주소 좌표 변환 실패', e)
        homeLat = null
        homeLng = null
        geoFailed = true
      }
    }

    // ── 저장 — **라우트가 한다** (2026-12-04, 5부) ─────────────────────────
    // 고칠 대상(engineer_id)을 **보내지 않는다**. 라우트가 쿠키로 알아낸 내 번호로만
    // 쓴다 — 남의 행을 고치는 길이 코드에서 사라진다(app/api/profile/route.ts).
    const res = await fetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        initials: initials.trim().toUpperCase() || null,
        tel: tel.trim() || null,   // 선택 입력, 검증 없음
        profile_image_url: imagePath,
        home_address: home || null,
        home_lat: homeLat,
        home_lng: homeLng,
      }),
    })
    const saved = await res.json().catch(() => null) as { error?: string; code?: string } | null

    setIsSavingProfile(false)

    if (!res.ok) {
      console.error('[account] 프로필 저장 실패', saved)
      // 글자는 그대로다 — 겹침이면 그 한 문장, 그 밖이면 종전 문장.
      setProfileMessage({
        type: 'error',
        text: saved?.code === PROFILE_INITIALS_TAKEN ? INITIALS_TAKEN_MESSAGE : '저장 중 오류가 발생했습니다.',
      })
      return
    }

    setSavedHome({ address: home, lat: homeLat, lng: homeLng })

    // 옛 사진 정리 — **DB 갱신이 끝난 뒤에만** 한다. 이 시점에 옛 파일은 어느 행도
    // 가리키지 않으므로 지워도 화면이 깨지지 않는다(순서를 뒤집으면 저장이 실패했을 때
    // 사진만 사라진다). 실패해도 교체 자체는 끝난 일이라 기다리지 않고 경고만 남긴다 —
    // 남는 것은 고아 파일 한 장이다.
    void cleanupOldProfileImage(previousImagePath, imagePath, engineer.engineer_id)

    // 새 경로를 넣으면 아래 useAvatarUrl 이 그 경로의 서명 URL 을 받아 **바로** 그린다.
    setProfileImagePathValue(imagePath)
    setProfileImageFile(null)
    if (pickedPreview) { URL.revokeObjectURL(pickedPreview); setPickedPreview(null) }
    // 이름·이니셜·사진·자택이 바뀌었다 — 공통 캐시를 버려 사이드바·지도가 새 값을 읽게 한다.
    // (refresh() 가 engineers 목록 캐시까지 함께 버린다 — MeProvider)
    await refreshMe()
    setProfileMessage(geoFailed
      // 저장은 됐다. 다만 지도에서 「자택 출발」을 쓸 수 없다는 사실을 알려 준다.
      ? { type: 'error', text: '저장했지만 자택 주소의 좌표를 찾지 못했습니다. 지도의 「자택 출발」은 쓸 수 없습니다 — 주소를 다시 검색해 보세요.' }
      : { type: 'success', text: '프로필이 저장되었습니다.' })
  }

  // 프로필 사진 — 버킷이 비공개라 서명 URL 을 받아 그린다(hooks/useAvatarUrl.ts).
  // 고른 파일이 있으면 그 미리보기가 먼저다 — 저장 전에도 바뀐 사진이 보인다.
  const { url: avatarUrl } = useAvatarUrl(profileImagePathValue, AVATAR_SIZE)
  const shownAvatar = pickedPreview ?? avatarUrl

  const handleChangePassword = async () => {
    setPasswordMessage(null)

    if (!currentPassword.trim()) {
      setPasswordMessage({ type: 'error', text: '현재 비밀번호를 입력해주세요.' })
      return
    }
    if (!newPassword.trim()) {
      setPasswordMessage({ type: 'error', text: '새 비밀번호를 입력해주세요.' })
      return
    }
    if (!isPasswordLongEnough(newPassword)) {
      setPasswordMessage({ type: 'error', text: `새 ${PASSWORD_SHORT_MESSAGE}` })
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: 'error', text: '새 비밀번호가 일치하지 않습니다.' })
      return
    }

    setIsSavingPassword(true)

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password: currentPassword,
    })

    if (signInError) {
      setPasswordMessage({ type: 'error', text: '현재 비밀번호가 올바르지 않습니다.' })
      setIsSavingPassword(false)
      return
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword })

    setIsSavingPassword(false)

    if (error) {
      setPasswordMessage({ type: 'error', text: '비밀번호 변경 중 오류가 발생했습니다.' })
      return
    }

    setPasswordMessage({ type: 'success', text: '비밀번호가 변경되었습니다.' })
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
  }


  return (
    <main style={{ padding: 24, background: PAGE_BG, minHeight: '100vh' }}>
      <div style={{ maxWidth: 480, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <button
            onClick={() => router.back()}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: TEXT_PRIMARY, padding: 0 }}
          >
            ←
          </button>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: TEXT_PRIMARY, margin: 0 }}>정보 수정</h1>
        </div>

        {/* 탭 — 기본(프로필·비밀번호) · 내 문구 */}
        <div style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${INPUT_BORDER}`, marginBottom: 16 }}>
          <AccountTab on={tab === 'basic'} onClick={() => setTab('basic')}>기본</AccountTab>
          <AccountTab on={tab === 'snippets'} onClick={() => setTab('snippets')}>내 문구</AccountTab>
        </div>

        {tab === 'snippets' && (
          <div style={{ background: PANEL_BG, border: `1px solid ${INPUT_BORDER}`, borderRadius: R.modal, padding: 20 }}>
            <MySnippets me={{ engineer_id: me?.engineer_id ?? engineer?.engineer_id ?? null, permission_level: me?.permission_level ?? null }} />
          </div>
        )}

        {tab === 'basic' && (<>
        {/* 프로필 카드 */}
        <div style={{ background: PANEL_BG, border: `1px solid ${INPUT_BORDER}`, borderRadius: R.modal, padding: 24, marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: TEXT_PRIMARY, margin: '0 0 20px 0' }}>프로필</h2>

          {/* 프로필 사진 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
            <div style={{
              width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: '50%',
              background: BLUE, overflow: 'hidden',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}>
              {shownAvatar ? (
                /* eslint-disable-next-line @next/next/no-img-element -- Supabase 서명 URL 이라 next/image 최적화가 걸리지 않는다 */
                <img src={shownAvatar} alt="프로필" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <span style={{ color: '#fff', fontSize: 28, fontWeight: 700 }}>
                  {name?.[0]?.toUpperCase() || 'U'}
                </span>
              )}
            </div>
            {/* 폰에서 **이 칸이 줄어들어야 한다**(2026-11-27 야간3 8-2 실측: 390 에서 50px 넘침).
                <input type="file"> 은 「파일 선택 + 파일 이름」만큼의 **제 너비**를 갖는데(303px),
                flex 자식은 기본이 「안 줄어듦」이라 그 너비가 그대로 밀고 나갔다. */}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 13, color: TEXT_SECONDARY, marginBottom: 6 }}>프로필 사진</div>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null
                  setProfileImageFile(file)
                  // 고른 파일은 blob: 주소로 먼저 보여 준다(올리기 전이다).
                  setPickedPreview(prev => {
                    if (prev) URL.revokeObjectURL(prev)
                    return file ? URL.createObjectURL(file) : null
                  })
                }}
                style={{ fontSize: 13, color: TEXT_PRIMARY, maxWidth: '100%' }}
              />
            </div>
          </div>

         {/* 이름 / 이니셜 (직책은 관리자 페이지에서만 관리) */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, color: TEXT_SECONDARY, marginBottom: 6 }}>이름</div>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="이름"
                style={inputStyle}
              />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, color: TEXT_SECONDARY, marginBottom: 6 }}>이니셜</div>
              <input
                value={initials}
                onChange={(e) => setInitials(e.target.value.toUpperCase())}
                placeholder="KJW"
                maxLength={5}
                style={inputStyle}
              />
            </div>
          </div>

          {/* 전화번호 (선택 입력) */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, color: TEXT_SECONDARY, marginBottom: 6 }}>전화번호</div>
            <input
              value={tel}
              onChange={(e) => setTel(e.target.value)}
              placeholder="010-1234-5678"
              style={inputStyle}
            />
          </div>

          {/* 자택 주소 (선택) — 업체 등록과 같은 카카오 우편번호 검색 + 상세주소.
              고객사 지도의 「자택 출발」에만 쓰이고 다른 사람에게는 보이지 않는다. */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, color: TEXT_SECONDARY, marginBottom: 6 }}>
              자택 주소 <span style={{ color: MUTED }}>(선택 · 고객사 지도의 「자택 출발」에 쓰입니다)</span>
            </div>
            <AddressField
              value={homeAddress}
              onChange={setHomeAddress}
              inputStyle={inputStyle}
              errorBorder={DANGER_BG}
              // 선택 칸이라 지울 길이 있어야 한다 — 값이 있을 때만 × 가 나온다.
              clearable
            />
            {homeAddress.trim() && savedHome.address === homeAddress.trim() && savedHome.lat == null && (
              <div style={{ fontSize: 12, color: DANGER_BG, marginTop: 6 }}>
                좌표를 찾지 못한 주소입니다 — 지도의 「자택 출발」은 쓸 수 없습니다.
              </div>
            )}
            {homeAddress.trim() === '' && savedHome.address !== '' && (
              <div style={{ fontSize: 12, color: TEXT_SECONDARY, marginTop: 6 }}>
                비운 채 <b>프로필 저장</b>을 누르면 등록된 자택 주소가 지워집니다(지도의 「자택 출발」도 꺼집니다).
              </div>
            )}
          </div>

          {/* 이메일 (수정 불가) */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, color: TEXT_SECONDARY, marginBottom: 6 }}>이메일</div>
            <input
              value={email}
              disabled
              style={{ ...inputStyle, background: '#f0f0f0', color: TEXT_SECONDARY }}
            />
          </div>

          <MessageBox message={profileMessage} />

          <button
            onClick={handleSaveProfile}
            disabled={isSavingProfile}
            style={{
              width: '100%', marginTop: 20, padding: '12px 0',
              background: BLUE_BG, color: BLUE_TEXT, border: 'none',
              borderRadius: R.tile, fontWeight: 700, fontSize: 15,
              cursor: 'pointer', opacity: isSavingProfile ? 0.7 : 1,
            }}
          >
            {isSavingProfile ? '저장 중...' : '프로필 저장'}
          </button>
        </div>

        {/* 비밀번호 카드 */}
        <div style={{ background: PANEL_BG, border: `1px solid ${INPUT_BORDER}`, borderRadius: R.modal, padding: 24 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: TEXT_PRIMARY, margin: '0 0 16px 0' }}>비밀번호 변경</h2>

          <div style={{ display: 'grid', gap: 12 }}>
            <div>
              <div style={{ fontSize: 13, color: TEXT_SECONDARY, marginBottom: 6 }}>현재 비밀번호</div>
              <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="현재 비밀번호 입력" style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 13, color: TEXT_SECONDARY, marginBottom: 6 }}>새 비밀번호</div>
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder={`새 비밀번호 입력 (${PASSWORD_MIN}자 이상)`} style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 13, color: TEXT_SECONDARY, marginBottom: 6 }}>새 비밀번호 확인</div>
              <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="새 비밀번호 다시 입력" style={inputStyle} />
            </div>
          </div>

          <MessageBox message={passwordMessage} />

          <button
            onClick={handleChangePassword}
            disabled={isSavingPassword}
            style={{
              width: '100%', marginTop: 20, padding: '12px 0',
              background: BLUE_BG, color: BLUE_TEXT, border: 'none',
              borderRadius: R.tile, fontWeight: 700, fontSize: 15,
              cursor: 'pointer', opacity: isSavingPassword ? 0.7 : 1,
            }}
          >
            {isSavingPassword ? '변경 중...' : '비밀번호 변경'}
          </button>
        </div>
        </>)}
      </div>
    </main>
  )
}