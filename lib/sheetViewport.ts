// 폰 시트가 **키보드를 피해 서는 자리** (2026-11-28, 야간5 2-1).
//
// ── 무엇이 잘못됐나 ───────────────────────────────────────────────────────
//   아래에서 올라오는 시트(SearchSelect 의 Sheet)는 `position: fixed; bottom: 0` 이고
//   높이가 `70dvh` 였다. 그런데 **키보드가 뜨면 dvh 가 줄지 않는다** — iOS 와 안드로이드
//   크로미움 모두, 키보드는 **시각 뷰포트(visualViewport)** 만 줄이고 레이아웃 뷰포트는
//   그대로 둔다. 그래서 시트가 레이아웃 바닥에 붙은 채 **키보드 뒤로 들어갔다**:
//   검색칸에 글자를 치면 목록이 하나도 보이지 않았다.
//
// ── 어떻게 고치나 ─────────────────────────────────────────────────────────
//   키보드가 가린 높이를 재서 그만큼 **띄워** 둔다.
//
//       가린 높이 = 레이아웃 높이 − (시각 높이 + 시각 위쪽 오프셋)
//
//   `offsetTop` 까지 빼는 까닭: 입력칸에 포커스가 가면 브라우저가 시각 뷰포트를 **위로
//   밀기도** 한다(스크롤). 그만큼 바닥도 함께 올라간다.
//
//   높이는 시각 높이 안에 들어가게 자르되, **검색칸 + 목록 서너 줄**은 반드시 남긴다.
//   남길 수 없을 만큼 좁으면(키보드가 화면을 거의 다 먹으면) 있는 만큼만 쓴다 —
//   그때도 목록이 **조금은** 보이는 편이 아무것도 안 보이는 것보다 낫다.
//
// 순수 함수다 — 하네스가 visualViewport 없이 그대로 돌린다(scripts/sheet-viewport-check.js).

/** 시트 머리(손잡이 + 검색칸 + 아래 선)의 높이. 재보고 적은 값이다. */
export const SHEET_HEAD_H = 72
/** 목록 한 줄의 높이. */
export const SHEET_ROW_H = 44
/** 키보드가 떠도 **반드시 보여야 하는** 줄 수. */
export const SHEET_MIN_ROWS = 3
/** 시트 위로 남겨 두는 숨구멍 — 뒤 화면이 조금 보여야 「덮개」로 읽힌다. */
export const SHEET_TOP_GAP = 12

export type ViewportBox = {
  /** 레이아웃 뷰포트 높이(window.innerHeight). */
  layoutHeight: number
  /** 시각 뷰포트 높이(visualViewport.height). 없으면 레이아웃 높이와 같다. */
  vvHeight: number
  /** 시각 뷰포트가 위로 밀린 양(visualViewport.offsetTop). */
  vvOffsetTop: number
}

export type SheetBox = {
  /** 시트를 바닥에서 띄울 거리(px). 키보드가 없으면 0 이다. */
  bottom: number
  /** 시트 전체의 최대 높이(px). */
  maxHeight: number
  /** 키보드가 가린 높이(px) — 0 이면 키보드가 없다. */
  keyboardInset: number
}

/** 키보드가 가린 높이. 음수는 0 으로 본다(주소창이 접힐 때 잠깐 음수가 된다). */
export function keyboardInsetOf(v: ViewportBox): number {
  const covered = v.layoutHeight - (v.vvHeight + v.vvOffsetTop)
  return covered > 1 ? Math.round(covered) : 0
}

/**
 * 시트가 설 자리와 높이.
 *
 * 키보드가 없으면 종전 그대로다 — 바닥에 붙고 높이는 화면의 70%.
 * 키보드가 뜨면 그만큼 띄우고, 높이는 **보이는 영역 − 숨구멍** 안으로 자른다.
 */
export function sheetBox(v: ViewportBox): SheetBox {
  const keyboardInset = keyboardInsetOf(v)
  const visible = Math.max(0, Math.round(v.vvHeight))
  /** 키보드가 없을 때의 종전 높이 — 화면의 70%. */
  const relaxed = Math.round(visible * 0.7)
  /** 꼭 보여야 하는 높이 — 검색칸 + 세 줄. */
  const needed = SHEET_HEAD_H + SHEET_ROW_H * SHEET_MIN_ROWS
  /** 보이는 영역 안에 들어갈 수 있는 가장 큰 높이. */
  const room = Math.max(0, visible - SHEET_TOP_GAP)

  const maxHeight = keyboardInset === 0
    ? Math.min(relaxed, room)
    // 키보드가 떴다 — 꼭 보여야 하는 만큼은 쓰되, 보이는 영역을 넘지 않는다.
    : Math.min(Math.max(needed, relaxed), room)

  return { bottom: keyboardInset, maxHeight: Math.max(0, maxHeight), keyboardInset }
}

/** 지금 창에서 읽은 값. 브라우저 밖(서버)에서는 null 이다. */
export function readViewport(): ViewportBox | null {
  if (typeof window === 'undefined') return null
  const vv = window.visualViewport
  return {
    layoutHeight: window.innerHeight,
    vvHeight: vv ? vv.height : window.innerHeight,
    vvOffsetTop: vv ? vv.offsetTop : 0,
  }
}
