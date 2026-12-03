'use client'

/**
 * 명함 묶음을 **읽는 일** 한 곳 (2026-11-30, V2).
 *
 * ── 왜 모듈로 꺼냈나 ──────────────────────────────────────────────────────
 *   전에는 등록 창(BulkImportModal) 안에 이 반복문이 있었다. 그래서 **다 읽기 전에는**
 *   검토를 시작할 수 없었다 — 창이 닫히면 반복이 죽기 때문이다. 이제 읽는 일은
 *   **검토 화면**이 맡는다. 창은 파일을 고르고 쪼개 넘기기만 한다.
 *
 *   보내는 곳(`/api/cards/ocr-bulk`)·보내는 몸통·세 개씩 나눠 보내는 규칙·거꾸로 들어간
 *   쪽을 한 번 더 보내는 규칙은 **그대로 옮겨 왔다**. 바뀐 것은 「누가 부르나」뿐이다.
 *
 * ── 사진·PDF 는 남지 않는다 ──────────────────────────────────────────────
 *   보내고 버린다. 올리는 저장소도, 기록도 없다.
 */

import {
  acceptRetry, worthRetry,
  type BulkLine, type BulkReason,
} from './businessCardBulk'
import type { FaceRaw } from './cardReview'

/**
 * 한 요청에 **면 하나** (2026-11-30 보정 C-7).
 *
 * 전에는 세 면을 한 요청에 담아 보냈다(라우트의 MAX_PER_REQUEST). 그러면 모델이 한
 * 번에 석 장을 보게 되어, 옆 명함의 영문 이름·회사가 이 명함 칸으로 **새어 들어오는**
 * 일이 있었다. 같은 회사 사람 둘이 나란히 있으면 더 심했다.
 *
 * 한 면씩 보내면 모델은 **그 한 장만** 본다 — 섞일 자리가 없다. 호출 수는 세 배가
 * 되지만(40쪽이면 40번 — 보기다), 사람이 고쳐 적는 수고가 더 비싸다.
 */
export const FACES_PER_REQUEST = 1

/**
 * ── 요청이 몰렸을 때 **기다렸다 다시 보낸다** ────────────────────────────
 *
 * ── 왜 생겼나 (2026-12-03) ────────────────────────────────────────────
 *   쪽마다 한 번 부르므로 255쪽이면 255번이다. 12-02 에 넣은 비용 턱이 시간당 60번
 *   이라 61번째부터 전부 429 였고, 그 줄들이 「읽지 못함」이 되어 **「승인」으로
 *   찍혔다**. 턱은 분당 속도로 바꿨지만, 턱이 있는 한 **걸릴 수는 있다**.
 *
 * ── 왜 더 길게 기다리게 했나 (2026-12-03 2차) ─────────────────────────
 *   429 는 우리 턱만의 일이 아니다. 조직 속도 한도(claude-haiku-5-5 — 분당 요청
 *   4,000 · 분당 입력 토큰 2,000,000)에 닿으면 **모델 쪽이** 429 를 준다. 쪽당
 *   입력 4,118 토큰(실측)이므로 분당 485쪽이 천장이고, 여러 사람이 동시에 읽으면
 *   거기에 닿는다. 그때는 **몇 초만 기다리면 차례가 온다** — 1·2·4초 세 번으로는
 *   모자라서, 읽히지 않은 쪽을 사람이 손으로 찾아 눌러야 했다.
 *
 *     · `Retry-After` 가 오면 **그대로** 따른다(서버가 더 많이 안다).
 *     · 없으면 2 → 4 → 8 → 16 → 30초, 그 뒤로는 계속 30초.
 *     · **열 번**까지, 그리고 한 쪽에 **누적 3분**까지. 그 뒤에만 실패다.
 *
 *   누적 천장이 따로 있는 까닭: Retry-After 가 60초씩 열 번 오면 10분이 된다.
 *   사람이 화면을 보고 있는 일이라, 한 쪽에 3분을 넘기면 실패로 알리고 「다시 읽기」를
 *   보여 주는 쪽이 낫다(읽은 쪽은 그대로 남는다).
 *
 * ⚠ 기다리는 동안 그 줄에 **「잠시 대기 중」**을 띄운다(onWait) — 아무 표시 없이
 *   멎어 있으면 사람이 멈춘 줄 알고 새로 올린다.
 */
export const RATE_RETRIES = 10
export const RATE_BACKOFF_MS = [2000, 4000, 8000, 16000, 30000] as const
/** 한 번에 기다리는 시간의 천장 — Retry-After 가 터무니없이 길어도 여기서 끊는다. */
export const RATE_WAIT_MAX_MS = 60000
/** 한 쪽에 기다리는 **누적** 천장. 이것을 넘기면 그때 실패다. */
export const RATE_WAIT_BUDGET_MS = 3 * 60 * 1000

/**
 * 그 응답이 **기다렸다 다시 보낼** 것인가.
 *   429  우리 비용 턱이거나 조직 속도 한도
 *   529  모델이 바쁘다(overloaded) — 서버가 `rate` 로 접어 보낸다
 *   그 밖 `rate`·`too_many` 까닭
 */
export function shouldWaitAndRetry(input: { status?: number; reason?: string | null }): boolean {
  if (input.status === 429 || input.status === 529) return true
  return input.reason === 'rate' || input.reason === 'too_many' || input.reason === 'overloaded'
}

/**
 * 얼마나 기다릴까(ms) — 서버가 말해 주면 **그대로**, 아니면 2·4·8·16·30초.
 * `attempt` 는 1부터다(첫 기다림이 1).
 */
export function waitMsFor(attempt: number, retryAfterSec?: number | null): number {
  const told = Number(retryAfterSec)
  if (Number.isFinite(told) && told > 0) return Math.min(told * 1000, RATE_WAIT_MAX_MS)
  const i = Math.max(0, Math.min(attempt - 1, RATE_BACKOFF_MS.length - 1))
  return RATE_BACKOFF_MS[i]
}

/**
 * **더 기다려도 되나** — 횟수와 누적 시간을 함께 본다. 둘 중 하나라도 넘으면 끝이다.
 * 다음에 기다릴 시간이 남은 몫보다 길면 **남은 몫만큼만** 기다린다(3분을 넘기지 않게).
 */
export function nextWait(input: { waited: number; spentMs: number; retryAfterSec?: number | null }):
  { wait: true; ms: number } | { wait: false } {
  if (input.waited >= RATE_RETRIES) return { wait: false }
  const left = RATE_WAIT_BUDGET_MS - input.spentMs
  if (left <= 0) return { wait: false }
  const want = waitMsFor(input.waited + 1, input.retryAfterSec)
  return { wait: true, ms: Math.min(want, left) }
}

/**
 * 한 장 — 보낼 파일과 「몇 번째 장인가」.
 *
 * ── 왜 `get()` 인가 (2026-12-02) ─────────────────────────────────────
 *   전에는 `file` 하나였고, 그래서 올리는 순간 **500쪽을 다 쪼개** 들고 있어야 했다
 *   (스캔본은 쪽마다 이미지를 품으므로 원본 크기만큼 다시 쌓인다 — 150MB 짜리면
 *   쪼갠 것까지 300MB+). 이제 **보낼 때 그 쪽만** 뽑는다.
 *   사진 한 장처럼 이미 파일이 있는 자리는 `file` 을 그대로 쓴다 — 둘 다 받는다.
 */
export type ReadPiece = {
  /** 이미 손에 있는 파일(사진 한 장). */
  file?: File
  /** 보낼 때 그 쪽을 뽑는다(PDF). 둘 중 하나는 있어야 한다. */
  get?: () => Promise<File>
  label: string
}

/** 그 장의 파일 — 게으른 것은 그때 뽑는다. */
export async function pieceFile(p: ReadPiece): Promise<File> {
  if (p.file) return p.file
  if (!p.get) throw new Error('보낼 파일이 없다')
  return p.get()
}

/**
 * ── **사진**을 줄이는 크기 ─────────────────────────────────────────────────
 *
 *   긴 변 **1,200px · JPEG 품질 0.8**. 사진으로 올린 명함에만 걸린다(아래 shrink).
 *   PDF 쪽은 **줄이지 않는다** — 종전처럼 한 쪽짜리 PDF 그대로 보낸다.
 *
 * ── 쪽당 입력 토큰 (2026-12-03 실측, count_tokens) ────────────────────────
 *   PDF 쪽 그대로        4,118 토큰  (프롬프트 2,532 + 쪽 1,586)
 *   1200×667 그림        3,567 토큰  (프롬프트 2,532 + 그림 1,035)
 *
 *   ⚠ **지배항은 그림이 아니라 프롬프트다**(2,532 = 61%). 쪽을 그림으로 줄여도
 *     13%뿐이라, 정확도를 재어 보지 못한 채 바꿀 값이 아니었다(되돌렸다).
 *     그 프롬프트도 줄이지 않는다 — 줄마다 실제 OCR 버그를 고친 것이다.
 *
 * ※ lib/pdfToImage.ts 가 이 두 값을 함께 쓴다(지금은 보내는 길에 없다).
 */
export const MAX_EDGE = 1200
export const QUALITY = 0.8

/**
 * PDF 의 **쪽 수만** 센다 — 올리기 전에 거절할지 보려고(MAX_PDF_PAGES 규칙).
 * 읽지 못하면 null: 그때는 막지 않는다(막아 놓고 까닭을 못 대는 것이 더 나쁘다).
 */
export async function pdfPageCount(file: File): Promise<number | null> {
  try {
    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.load(await file.arrayBuffer())
    return doc.getPageCount()
  } catch {
    return null
  }
}

/**
 * ⚠ **PDF 쪽을 그림으로 줄여 보내는 길은 걷었다** (2026-12-03, 되돌림).
 *
 *   한 번 넣었다가 되돌렸다. 재어 보니 **쪽당 4,118 → 3,567 토큰(13%)** 밖에
 *   줄지 않았고(쪽당 토큰의 61%가 프롬프트다), 그 13%를 얻으려고 **모델이 보는
 *   그림을 사람이 보는 것과 다르게** 만드는 값이 더 컸다 — 축소가 OCR 정확도를
 *   떨어뜨리는지 실제 명함으로 **재어 보지 못했기 때문이다**.
 *
 *   그래서 쪽은 종전처럼 **한 쪽짜리 PDF 그대로** 보낸다(모델에는 document
 *   블록으로 간다 — lib/cardOcrServer.ts). 그리는 함수는 lib/pdfToImage.ts 에
 *   남겨 두었다: 정확도를 재어 본 뒤에 다시 꺼내 쓸 수 있다.
 */

/** 사진을 긴 변 1,200px·jpg 로 줄인다. 줄이지 못하면 원본을 보낸다. */
export async function shrink(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', QUALITY))
    return blob ? new File([blob], 'card.jpg', { type: 'image/jpeg' }) : file
  } catch {
    return file
  }
}

/**
 * PDF 를 페이지마다 한 장짜리 PDF 로 쪼갠다. **브라우저에서만** 돈다 —
 * pdf-lib 는 누를 때 불러온다(명함 화면을 열기만 한 사람에게 내리지 않는다).
 */
/**
 * 원본 PDF 를 **한 번 열어 두고** 쪽을 하나씩 뽑는다 (2026-12-02).
 *
 * 원본 한 부가 메모리에 남는다(파일 크기만큼) — 그래서 파일 상한이 따로 있다
 * (lib/cardReview.ts 의 MAX_PDF_BYTES). 500쪽을 미리 다 쪼개는 것보다 **한 부**가 낫다.
 */
export type PdfSource = {
  name: string
  count: number
  /** i 쪽(0부터)만 한 장짜리 PDF 로 뽑는다. */
  pageFile: (i: number) => Promise<File>
}

export async function openPdf(file: File): Promise<PdfSource> {
  const { PDFDocument } = await import('pdf-lib')
  const src = await PDFDocument.load(await file.arrayBuffer())
  const count = src.getPageCount()
  return {
    name: file.name,
    count,
    pageFile: async (i: number) => {
      const one = await PDFDocument.create()
      const [page] = await one.copyPages(src, [i])
      one.addPage(page)
      const bytes = await one.save()
      // ArrayBuffer 로 한 번 복사해 넘긴다 — Uint8Array 를 그대로 주면 타입이 어긋난다.
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
      return new File([buf], `page-${i + 1}.pdf`, { type: 'application/pdf' })
    },
  }
}

/**
 * PDF 를 페이지마다 한 장짜리 PDF 로 쪼갠다 — **게으르게**. 돌려주는 것은 「뽑는 법」이고,
 * 실제로 뽑는 일은 보낼 때·보여 줄 때 일어난다.
 *
 * ⚠ 2026-12-02 전에는 여기서 500쪽을 **다 만들어** 돌려줬다. 그 반복이 메인 스레드를
 *   수십 초~수 분 멎게 했고(진행 표시도 없었다) 메모리를 두 배로 썼다.
 */
export async function splitPdf(file: File): Promise<ReadPiece[]> {
  const src = await openPdf(file)
  return Array.from({ length: src.count }, (_, i) => ({
    get: () => src.pageFile(i),
    label: src.count > 1 ? `${file.name} ${i + 1}쪽` : file.name,
  }))
}

/**
 * 거꾸로 들어간 쪽을 **180° 돌려** 다시 만든다.
 * 스캐너에 뒤집혀 들어간 명함은 글자가 안 잡혀 「사람 이름 없음」·「빈 면」으로 떨어진다.
 * 돌리지 못하면 null — 그러면 원래 판정을 그대로 둔다.
 */
export async function flip(file: File): Promise<File | null> {
  try {
    if (file.type === 'application/pdf') {
      const { PDFDocument, degrees } = await import('pdf-lib')
      const doc = await PDFDocument.load(await file.arrayBuffer())
      for (const pg of doc.getPages()) pg.setRotation(degrees((pg.getRotation().angle + 180) % 360))
      const bytes = await doc.save()
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
      return new File([buf], file.name, { type: 'application/pdf' })
    }
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.translate(bitmap.width / 2, bitmap.height / 2)
    ctx.rotate(Math.PI)
    ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)
    bitmap.close()
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', QUALITY))
    return blob ? new File([blob], file.name, { type: 'image/jpeg' }) : null
  } catch {
    return null
  }
}

/** 한 쪽이 읽혔다. 화면은 이것만 보고 그 줄을 세운다. */
export type PageResult = {
  /** 전체에서 몇 쪽인가(0부터). */
  page: number
  line: BulkLine
  /** 그 면이 **스스로** 읽은 값 — 합침을 푸는 데 쓴다. */
  fields: FaceRaw | null
  /** 담겼으면 null, 아니면 까닭. */
  reason: BulkReason | null
  cardId: number | null
  /** 중복이면 — **그 명함의 이름과 등록일**(2026-12-03). 그 밖에는 null. */
  dupName: string | null
  dupAt: string | null
  /** 합쳐 들어간 명함의 쪽(있으면). */
  mergedIntoPage: number | null
  /** 지금까지 읽은 쪽 수. */
  done: number
}

/**
 * 묶음을 읽는다. **한 쪽이 끝날 때마다** onPage 를 부른다 — 화면은 그때그때 줄을 세운다.
 *
 * 멈춤(shouldStop)은 **묶음 사이**에서만 본다 — 보낸 요청은 끝까지 간다(이미 담겼다).
 */
export async function readCardPages(opts: {
  pieces: readonly ReadPiece[]
  /** 그 쪽들이 전체에서 몇 쪽부터인가(보통 0). */
  pageFrom?: number
  division: string
  batchId: string
  /**
   * 이 묶음의 **명함 주인** — 중복을 그 사람의 명함첩 안에서만 본다(2026-12-03).
   * 함수로 받는다: 읽는 중에 드롭다운을 바꿀 수 있으므로 **보낼 때** 물어야 한다.
   */
  ownerId?: () => number | null
  onPage: (r: PageResult) => void
  onUsage?: (input: number, output: number) => void
  /**
   * 요청이 몰려 **기다리는 중**임을 알린다 — 화면이 그 줄에 「잠시 대기 중」을 띄운다.
   * `gaveUp` 이 참이면 열 번·3분을 다 쓴 것이다(그 쪽은 실패로 남는다).
   */
  onWait?: (r: {
    pageBase: number; waitMs: number; attempt: number; totalMs: number; gaveUp?: boolean
  }) => void
  shouldStop?: () => boolean
}): Promise<void> {
  const { pieces, division, batchId, ownerId, onPage, onUsage, onWait, shouldStop } = opts
  const pageFrom = opts.pageFrom ?? 0

  /**
   * 직전 명함과 **그 쪽 번호**. 뒷면은 바로 다음 쪽일 때만 붙으므로 둘을 같이 넘긴다.
   * 요청은 **앞 응답이 온 뒤에** 보낸다 — 나란히 보내면 순서가 뒤섞인다.
   */
  let prevCardId: number | null = null
  let prevPage: number | null = null
  let done = 0

  /**
   * 한 묶음을 보낸다. 흔들렸다고 묶음을 버리지 않는다 —
   *   · 망 오류·그 밖의 실패 → **한 번 더**(종전 그대로)
   *   · 429(요청이 몰렸다) → **기다렸다 다시**, 최대 RATE_RETRIES 번
   */
  const send = async (
    group: readonly ReadPiece[],
    at: { pageBase: number; prevId: number | null; prevPage: number | null; retry?: boolean },
  ): Promise<BulkLine[]> => {
    /** 429 로 기다린 횟수 — 그 몫은 아래 attempt 와 따로 센다. */
    let waited = 0
    /** 이 쪽에서 기다린 **누적** 시간 — 3분 천장을 재는 자다. */
    let spentMs = 0
    for (let attempt = 1; attempt <= 2; attempt++) {
      const body = new FormData()
      body.append('division', division)
      body.append('import_batch_id', batchId)
      // 보낼 때 묻는다 — 읽는 중에 주인이 바뀌면 그 뒤 요청부터 새 주인 기준이다.
      {
        const owner = ownerId?.()
        if (owner) body.append('owner_engineer_id', String(owner))
      }
      if (at.retry) body.append('retry', '1')
      body.append('page_base', String(at.pageBase))
      if (at.prevId != null && at.prevPage != null) {
        body.append('prev_card_id', String(at.prevId))
        body.append('prev_page', String(at.prevPage))
      }
      // 게으른 쪽은 **여기서** 뽑는다 — 보낼 때 하나씩이라 메모리가 한 쪽만 쓴다.
      for (const p of group) {
        // 게으른 쪽은 **여기서** 뽑는다 — 보낼 때 하나씩이라 메모리가 한 쪽만 쓴다.
        const f = await pieceFile(p)
        body.append('files', f, f.name)
      }
      try {
        const res = await fetch('/api/cards/ocr-bulk', { method: 'POST', body })
        const json = await res.json() as {
          ok?: boolean; lines?: BulkLine[]; reason?: string; retryAfter?: number
          usage?: { input: number; output: number }
        }
        if (json?.ok && Array.isArray(json.lines)) {
          onUsage?.(json.usage?.input ?? 0, json.usage?.output ?? 0)
          return json.lines
        }
        /**
         * **요청이 몰렸다** — 기다렸다 다시 보낸다(실패로 떨어뜨리지 않는다).
         * attempt 를 쓰지 않는다: 이것은 「흔들림」이 아니라 「차례를 기다리는 일」이라
         * 따로 센다. 세 번까지 기다려 보고 그래도 안 되면 그때 실패다.
         */
        if (shouldWaitAndRetry({ status: res.status, reason: json?.reason })) {
          const told = json?.retryAfter ?? Number(res.headers.get('retry-after'))
          const next = nextWait({ waited, spentMs, retryAfterSec: told })
          if (next.wait) {
            waited += 1
            spentMs += next.ms
            onWait?.({ pageBase: at.pageBase, waitMs: next.ms, attempt: waited, totalMs: spentMs })
            await new Promise(r => setTimeout(r, next.ms))
            attempt -= 1   // 이 바퀴는 **세지 않는다** — 기다린 것이지 실패한 것이 아니다
            continue
          }
          // 열 번·3분을 다 썼다 — **그때야** 실패다. 까닭은 「요청 한도」로 남긴다.
          onWait?.({ pageBase: at.pageBase, waitMs: 0, attempt: waited, totalMs: spentMs, gaveUp: true })
          return group.map((_, i) => ({
            index: i, ok: false as const, reason: 'rate' as BulkReason,
          }))
        }
        if (attempt === 2) {
          return group.map((_, i) => ({
            index: i, ok: false as const, reason: (json?.reason ?? 'api') as BulkReason,
          }))
        }
      } catch {
        if (attempt === 2) {
          return group.map((_, i) => ({ index: i, ok: false as const, reason: 'api' as BulkReason }))
        }
      }
    }
    return []
  }

  /** 쪽마다 어떤 명함이 되었나(절대 쪽 번호 → card_id). */
  const cardByPage = new Map<number, number>()
  /** card_id → 그 명함이 **처음 담긴 쪽**. 합쳐진 면이 어느 쪽에 붙었는지 되짚는다. */
  const pageOfCard = new Map<number, number>()

  const emit = (page: number, line: BulkLine) => {
    const id = line.card_id ?? null
    if (id != null) {
      cardByPage.set(page, id)
      if (line.ok && !pageOfCard.has(id)) pageOfCard.set(id, page)
    }
    const reason = line.ok ? null : line.reason
    /** 면의 원본 — 빈 칸은 떨어뜨린다(비교·채우기에서 「없음」과 같게 다룬다). */
    const fields: FaceRaw | null = line.fields
      ? Object.fromEntries(Object.entries(line.fields).map(([k, v]) => [k, String(v ?? '')]).filter(([, v]) => v !== ''))
      : null
    const mergedIntoPage = !line.ok && line.reason === 'merged'
      ? (pageOfCard.get(line.merged_into ?? line.card_id ?? -1) ?? null)
      : null
    done += 1
    onPage({
      page, line, fields, reason, cardId: id, mergedIntoPage, done,
      dupName: reason === 'dup' && !line.ok ? line.name ?? null : null,
      dupAt: reason === 'dup' && !line.ok ? line.dup_at ?? null : null,
    })
  }

  for (let base = 0; base < pieces.length; base += FACES_PER_REQUEST) {
    if (shouldStop?.()) break
    const group = pieces.slice(base, base + FACES_PER_REQUEST)
    let got = await send(group, { pageBase: pageFrom + base, prevId: prevCardId, prevPage })

    /**
     * 거꾸로 들어간 쪽을 **한 번 더** — 모델이 「글자가 거꾸로 보인다」고 한 쪽만이다.
     * **그 쪽 차례에서** 바로 처리한다(다음 묶음으로 미루지 않는다) — 미루면 차례가
     * 밀려 엉뚱한 명함에 붙는다(2026-11-25 실측).
     */
    for (let k = 0; k < got.length; k++) {
      if (!worthRetry(got[k])) continue
      const page = pageFrom + base + got[k].index
      const p = group[got[k].index]
      if (!p) continue
      // 돌려 보려면 그 쪽의 파일이 있어야 한다 — 게으른 쪽은 여기서 한 번 뽑는다.
      const flipped = await flip(await pieceFile(p))
      if (!flipped) continue
      const again = await send([{ file: flipped, label: p.label }], {
        pageBase: page, prevId: cardByPage.get(page - 1) ?? null, prevPage: page - 1, retry: true,
      })
      const now = again[0]
      if (!now || !acceptRetry(now)) continue
      got = got.map((l, i) => (i === k ? { ...now, index: got[k].index } : l))
    }

    for (const l of got) emit(pageFrom + base + l.index, l)

    // 다음 묶음의 「직전 명함」 — **마지막 쪽**의 결과로 잡는다.
    const lastPage = pageFrom + base + group.length - 1
    for (let page = lastPage; page >= pageFrom + base; page--) {
      const id = cardByPage.get(page)
      if (id != null) { prevCardId = id; prevPage = page; break }
    }
  }
}
