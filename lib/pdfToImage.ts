'use client'

/**
 * **PDF 한 쪽을 그림으로 그린다** (2026-12-03).
 *
 * ── ⚠ 지금은 **아무도 부르지 않는다** ────────────────────────────────────
 *   모델에 보내는 쪽을 1,200px 그림으로 줄이려고 만들었다가 **되돌렸다**. 재어 보니
 *   쪽당 4,118 → 3,567 토큰(**13%**)밖에 줄지 않았고(쪽당 토큰의 61%가 프롬프트다),
 *   그 13%를 얻으려고 **모델이 보는 그림을 사람이 보는 것과 다르게** 만드는 값이 더
 *   컸다 — 축소가 OCR 정확도를 떨어뜨리는지 실제 명함으로 **재어 보지 못했다**.
 *
 *   쪽은 종전처럼 한 쪽짜리 PDF 그대로 간다(lib/cardBulkRead.ts 의 send).
 *   이 함수는 **정확도를 재어 본 뒤에 다시 꺼내 쓰려고** 남겨 둔다 —
 *   `forModel` 같은 감싸개 하나를 send 앞에 두면 그때 바로 붙는다.
 *
 * ── 왜 파일이 따로인가 (이 자리는 **지워서는 안 된다**) ───────────────────
 *   pdf.js 일꾼의 자리를 `new URL(..., import.meta.url)` 로 적어야 한다(번들러가 제
 *   자리에 넣어 준다 — CDN 을 쓰면 CSP 에 막힌다). 그런데 `import.meta` 가 파일에
 *   있으면 node 가 그 파일을 **ES 모듈로 본다** — lib/cardBulkRead.ts 에 두었더니
 *   그 모듈을 불러오는 하네스 셋이 `exports is not defined` 로 깨졌다.
 *   그래서 그리는 일만 이 파일에 두고, 부르는 쪽은 `await import` 로 늦게 부른다.
 *   (scripts/card-ocr-rate-check.js 가 그 조건을 못 박는다.)
 *
 * ── 못 그리면 ─────────────────────────────────────────────────────────────
 *   **원본 PDF 를 그대로 돌려준다.** 축소는 돈을 아끼는 일이고 읽는 일이 먼저다 —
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
