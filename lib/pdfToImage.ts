'use client'

/**
 * **PDF 한 쪽을 그림으로 그린다** — 모델에 보내기 직전에만 (2026-12-03).
 *
 * ── 왜 파일이 따로인가 ────────────────────────────────────────────────────
 *   pdf.js 일꾼의 자리를 `new URL(..., import.meta.url)` 로 적어야 한다(번들러가 제
 *   자리에 넣어 준다 — CDN 을 쓰면 CSP 에 막힌다). 그런데 `import.meta` 가 파일에
 *   있으면 node 가 그 파일을 **ES 모듈로 본다** — lib/cardBulkRead.ts 에 두었더니
 *   그 모듈을 불러오는 하네스 셋이 `exports is not defined` 로 깨졌다.
 *   그래서 **이 한 줄만** 따로 두고, 보내는 자리에서 `await import` 로 부른다.
 *
 * ── 왜 보낼 때인가 ────────────────────────────────────────────────────────
 *   검토 화면의 뷰어는 **PDF 그대로**를 봐야 한다(PdfPageCanvas 가 장치 화소로
 *   그린다 — 사람이 작은 전화번호를 대조하는 자리다). 그래서 쪽은 PDF 로 들고,
 *   **모델에 보내는 길에서만** 그림으로 바꾼다. 사람이 보는 것이 더 또렷한 편이 맞다.
 *
 * ── 못 그리면 ─────────────────────────────────────────────────────────────
 *   **원본 PDF 를 그대로 보낸다.** 축소는 돈을 아끼는 일이고 읽는 일이 먼저다 —
 *   그리기가 실패했다고 그 쪽을 못 읽게 두지 않는다.
 *
 * ⚠ 받는 것은 **한 쪽짜리** PDF 다(openPdf 가 뽑아 준 것). pdf.js 가 그 작은 파일만
 *   열므로 원본을 두 번 들고 있지 않는다.
 */

import { MAX_EDGE, QUALITY } from './cardBulkRead'
// 바탕을 흰색으로 — 투명한 쪽이 JPEG 에서 검게 나오면 글자가 묻힌다.
// 새 색을 만들지 않는다(components/common/ui.ts 의 표면 색 그대로).
import { CARD_BG } from '@/components/common/ui'

export async function pdfPageToImage(file: File): Promise<File> {
  try {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString()
    const opened = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
    // 거두는 길은 버전마다 이름이 다르다 — 뷰어(PdfPageCanvas)와 같은 꼴로 받는다.
    const doc = opened as typeof opened & { destroy?: () => unknown }
    try {
      const page = await doc.getPage(1)
      const base = page.getViewport({ scale: 1 })
      const scale = MAX_EDGE / Math.max(base.width, base.height)
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(viewport.width))
      canvas.height = Math.max(1, Math.round(viewport.height))
      const ctx = canvas.getContext('2d')
      if (!ctx) return file
      ctx.fillStyle = CARD_BG
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvas, canvasContext: ctx, viewport }).promise
      const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', QUALITY))
      canvas.width = 0
      canvas.height = 0
      if (!blob) return file
      return new File([blob], file.name.replace(/\.pdf$/i, '') + '.jpg', { type: 'image/jpeg' })
    } finally {
      try { await doc.destroy?.() } catch { /* 그림은 이미 끝났다 */ }
    }
  } catch {
    return file
  }
}
