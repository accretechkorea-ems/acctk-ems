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
 *   읽히는 순간부터 사람이 검토를 시작할 수 있다(묶음을 다 기다리지 않는다).
 *
 * ⚠ 여기에 담은 Blob 은 **어디에도 올라가지 않는다.** object URL 로만 쓰고 창을
 *   닫을 때 거둔다(revoke).
 */

import type { BulkReason } from './businessCardBulk'
import type { FaceRaw } from './cardReview'
import { PAGE_CACHE_MAX } from './cardReview'
import type { PdfSource, ReadPiece } from './cardBulkRead'

/** 한 쪽. */
export type ImportPage = {
  /** 전체에서 몇 쪽인가(0부터). */
  page: number
  /**
   * 쪽 이미지 — PDF 한 장 또는 사진. **메모리에만** 둔다.
   *
   * 2026-12-02 — 이 칸은 이제 **캐시**다. 500쪽을 다 들고 있으면 메모리가 두 배로
   * 드므로, 보여 준 쪽만 최근 PAGE_CACHE_MAX 장 남기고 비운다. 비어 있으면 `piece`
   * 로 다시 뽑는다(원본은 세션이 한 부 들고 있다).
   */
  blob: Blob | null
  /** 그 쪽을 뽑는 법. 사진 한 장은 file 이 그대로 들어 있다. */
  piece: ReadPiece | null
  /** 읽었나. 거짓이면 검토 화면이 이 쪽을 읽는다. */
  read: boolean
  /** 읽은 결과의 판정. */
  reason: BulkReason | null
  /** 담긴 줄(있으면). */
  cardId: number | null
  /**
   * **중복인 그 명함** — 이름과 등록일 (2026-12-03). 중복은 주인 안에서만 보므로
   * 「내 명함첩에 이미 있음」이라고 말할 수 있다. 주인을 바꾸면 다시 센다.
   */
  dupName?: string | null
  dupAt?: string | null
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
  /**
   * 원본 PDF — **한 부**만 들고 있는다(2026-12-02). 쪽은 여기서 뽑는다.
   * 사진만 올린 묶음에는 없다(쪽마다 파일이 이미 있다).
   */
  sources?: PdfSource[]
  /**
   * 읽기를 **멈춰 두었나**. 사람이 「멈추기」를 누르면 참이 되고, 「이어서 읽기」로 푼다.
   * 보낸 요청은 끝까지 간다 — 멈춤은 **묶음 사이**에서만 본다(lib/cardBulkRead.ts).
   */
  paused?: boolean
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

/**
 * 그 쪽의 이미지 — 없으면 **그때 뽑고** 캐시에 넣는다 (2026-12-02).
 *
 * 캐시는 최근 PAGE_CACHE_MAX 장이다. 넘치면 **먼저 담긴 것부터** 비운다 — 검토는
 * 위에서 아래로 내려가므로 지나간 쪽을 다시 볼 일이 드물고, 다시 보면 또 뽑으면 된다.
 * 원본이 없으면(탭을 닫았다 돌아왔다) null 이다 — 그때는 글자만 보며 검토한다.
 */
export async function pageBlob(page: number): Promise<Blob | null> {
  const live = session
  if (!live) return null
  const found = live.pages.find(p => p.page === page)
  if (!found) return null
  if (found.blob) return found.blob
  if (!found.piece) return null
  try {
    const { pieceFile } = await import('./cardBulkRead')
    const file = await pieceFile(found.piece)
    putBlob(page, file)
    return file
  } catch {
    return null
  }
}

/** 캐시에 담긴 쪽 차례 — 넘칠 때 먼저 담긴 것부터 비운다. */
let cached: number[] = []

/** 그 쪽 이미지를 캐시에 넣는다. 넘치면 오래된 것을 비운다. */
export function putBlob(page: number, blob: Blob): void {
  if (!session) return
  cached = [...cached.filter(p => p !== page), page]
  const drop = new Set(cached.slice(0, Math.max(0, cached.length - PAGE_CACHE_MAX)))
  cached = cached.filter(p => !drop.has(p))
  session = {
    ...session,
    pages: session.pages.map(p => (
      p.page === page ? { ...p, blob }
        : drop.has(p.page) ? { ...p, blob: null }
          : p
    )),
  }
}

/** 지금 캐시에 든 쪽 수 — 하네스가 상한을 본다. */
export function cachedPageCount(): number {
  return cached.length
}

/** 멈춤을 켜고 끈다. 「이어서 읽기」가 이것을 끈다. */
export function setPaused(next: boolean): void {
  if (!session) return
  session = { ...session, paused: next }
}

/** 창을 닫을 때 — object URL 을 거두고 메모리를 비운다. */
export function clearSession(): void {
  session = null
  cached = []
}

/**
 * 그 쪽을 **아직 안 읽은 것으로** 되돌린다 — 「다시 읽기」(2026-12-03).
 *
 * 읽기 효과는 `!p.read && (p.piece || p.blob)` 인 쪽을 집어 읽는다. 그래서 되돌릴 것은
 * `read`·`reason`·`cardId` 셋이다. **쪽을 뽑는 법(piece)은 그대로 둔다** — 그것이 없으면
 * 다시 읽을 수가 없다(탭을 닫았다 돌아온 묶음이 그렇다).
 */
export function markPageUnread(page: number): void {
  if (!session) return
  session = {
    ...session,
    pages: session.pages.map(p => (
      p.page === page ? { ...p, read: false, reason: null, cardId: null } : p
    )),
  }
}
