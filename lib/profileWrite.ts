/**
 * 내 프로필 저장 — **쓰는 값의 꼴 한 곳** (2026-12-04, 낮 5부).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   내 정보 화면(`app/account/page.tsx`)이 `engineers` 행을 **브라우저에서 직접**
 *   고치고 있었다. 막는 것은 RLS 하나였고, 고치는 대상도 화면이 들고 있는
 *   `engineer.engineer_id` 였다. 쓰기가 서버로 오면 **대상이 세션에서 나온다** —
 *   「내 행만」이 코드의 모양이 아니라 **구조**가 된다.
 *
 * ── 바뀌지 않는 것 ────────────────────────────────────────────────────────
 *   저장하는 칸 일곱(name·initials·tel·profile_image_url·home_address·home_lat·
 *   home_lng)과 글자가 그대로다. 사진 올리기(Storage)와 주소→좌표(지오코딩)는
 *   **화면에 그대로 남는다** — 그 둘은 `engineers` 쓰기가 아니고, 순서를 바꾸면
 *   이니셜이 겹칠 때 고아 사진이 남는다.
 */

/** 이름이 비었다 — 화면이 먼저 막지만 라우트도 본다(요청은 화면을 지나지 않을 수 있다). */
export const PROFILE_NAME_REQUIRED = 'PROFILE_NAME_REQUIRED'
/** 이니셜이 겹친다. 글자는 `lib/initials.ts` 의 `INITIALS_TAKEN_MESSAGE` 하나다. */
export const PROFILE_INITIALS_TAKEN = 'PROFILE_INITIALS_TAKEN'

export type ProfileInput = {
  name?: unknown
  initials?: unknown
  tel?: unknown
  profile_image_url?: unknown
  home_address?: unknown
  home_lat?: unknown
  home_lng?: unknown
}

export type ProfilePatch = {
  name: string
  initials: string | null
  tel: string | null
  profile_image_url: string | null
  home_address: string | null
  home_lat: number | null
  home_lng: number | null
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
/** 좌표 — 수가 아니면 null 이다. 「0」은 수이므로 살린다(적도·본초자오선). */
const coord = (v: unknown): number | null => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * 보낸 값을 **쓰는 꼴**로 바꾼다. 화면이 하던 다듬기와 글자 하나까지 같다:
 * 이름은 trim, 이니셜은 대문자, 빈 글자는 null, 좌표는 수 아니면 null.
 *
 * ⚠ `engineer_id` 는 **받지 않는다**. 대상은 세션이 정한다(라우트 참고).
 */
export function profilePatch(input: ProfileInput): { patch: ProfilePatch } | { code: string } {
  const name = text(input.name)
  if (!name) return { code: PROFILE_NAME_REQUIRED }

  const home = text(input.home_address)
  return {
    patch: {
      name,
      initials: text(input.initials).toUpperCase() || null,
      tel: text(input.tel) || null,
      profile_image_url: text(input.profile_image_url) || null,
      home_address: home || null,
      // 주소가 비면 좌표도 비운다 — 화면이 하던 규칙 그대로다(주소 없는 좌표는 쓸모가 없다).
      home_lat: home ? coord(input.home_lat) : null,
      home_lng: home ? coord(input.home_lng) : null,
    },
  }
}
