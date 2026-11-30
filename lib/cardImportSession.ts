'use client'

/**
 * 올린 묶음을 **검토 화면까지 들고 가는 자리** (2026-11-25 · V2 2026-11-30).
 *
 * 쪽 이미지는 서버로 보내지 않는다(OCR 호출 때 한 번 보내고 끝이다). 그래서 검토
 * 화면이 쓸 이미지는 **브라우저 메모리**에만 둔다 — 이 모듈 변수다. 화면을 옮겨도
 * (같은 탭 안에서는) 살아 있고, 새로고침하면 사라진다. 그때는 이미지 없이 글자만
 * 보며 검토한다.
 *
 * ── V2 에서 달라진 것 ─────────────────────────────────────────────────────
 *   전에는 **다 읽은 뒤에** 이 자리에 담아 검토 화면으로 넘겼다. 이제는 고르자마자
 *   **쪼갠 쪽 전부**를 담고 바로 넘긴다 — 읽는 일은 검토 화면이 한다. 그래서 1쪽이
 *   읽히는 순간부터 사람이 검토를 시작할 수 있다(40쪽을 다 기다리지 않는다).
 *
 * ⚠ 여기에 담은 Blob 은 **어디에도 올라가지 않는다.** object URL 로만 쓰고 창을
 *   닫을 때 거둔다(revoke).
 */

import type { BulkReason } from './businessCardBulk'
import type { FaceRaw } from './cardReview'

/** 한 쪽. */
export type ImportPage = {
  /** 전체에서 몇 쪽인가(0부터). */
  page: number
  /** 쪽 이미지 — PDF 한 장 또는 사진. **메모리에만** 둔다. */
  blob: Blob | null
  /** 읽었나. 거짓이면 검토 화면이 이 쪽을 읽는다. */
  read: boolean
  /** 읽은 결과의 판정. */
  reason: BulkReason | null
  /** 담긴 줄(있으면). */
  cardId: number | null
  /**
   * 합쳐 들어간 명함의 쪽(있으면). **이 자리가 곧 합침**이다 — 값을 옮겨 붙이지 않고
   * 「어느 면들이 한 명함인가」만 적어 둔다. 분리는 이 칸을 비우는 일이다.
   */
  mergedIntoPage: number | null
  /** 누가 합쳤나 — 읽을 때 서버가(ocr) · 제안으로(suggest) · 사람이(user). */
  mergedBy: 'ocr' | 'suggest' | 'user' | null
  /** 그 면이 **스스로** 읽은 값. 분리하면 이 값으로 돌아간다. */
  raw: FaceRaw | null
}

export type ImportSession = {
  batchId: string
  fileName: string
  /** 전체 쪽 수. */
  total: number
  /** 담을 사업부 — 읽기가 그대로 쓴다. */
  division: string
  /** 이 묶음의 쪽 전부. 읽힌 것과 아직 읽지 않은 것이 함께 있다. */
  pages: ImportPage[]
  usage: { input: number; output: number }
}

let session: ImportSession | null = null

export function putSession(next: ImportSession): void {
  session = next
}

export function getSession(): ImportSession | null {
  return session
}

/** 읽은 결과를 그 쪽에 적어 둔다 — 화면을 떠났다 돌아와도 남아 있게. */
export function markPageRead(page: number, patch: Partial<ImportPage>): void {
  if (!session) return
  session = {
    ...session,
    pages: session.pages.map(p => (p.page === page ? { ...p, ...patch, read: true } : p)),
  }
}

/**
 * 합침을 적어 둔다 — **나갔다 와도 남는다**(같은 탭 안에서).
 * parent 가 null 이면 분리다.
 */
export function setMerge(page: number, parent: number | null, by: ImportPage['mergedBy']): void {
  if (!session) return
  session = {
    ...session,
    pages: session.pages.map(p => (p.page === page ? { ...p, mergedIntoPage: parent, mergedBy: parent == null ? null : by } : p)),
  }
}

/** 읽기에 쓴 토큰을 더한다 — 하단의 「읽기 비용」이 본다. */
export function addUsage(input: number, output: number): void {
  if (!session) return
  session = { ...session, usage: { input: session.usage.input + input, output: session.usage.output + output } }
}

/** 창을 닫을 때 — object URL 을 거두고 메모리를 비운다. */
export function clearSession(): void {
  session = null
}
