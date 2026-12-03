'use client'

/**
 * PDF 한 쪽을 **캔버스에 그린다** (2026-11-30, 검토 V2 보정).
 *
 * ── 왜 뷰어를 걷었나 ──────────────────────────────────────────────────────
 *   전에는 `<iframe src={blobUrl}>` 로 브라우저 PDF 뷰어를 띄웠다. 그 뷰어는
 *   **제 크롬을 함께 들고 온다** — 위에 도구 모음, 옆에 스크롤바, 가운데에 제 여백.
 *   명함 한 장을 보려고 연 자리인데 명함은 작게 박히고 뷰어 살림이 자리를 먹었다.
 *   브라우저마다 생김새도 다르고, 「92% 로 맞춰 크게」 같은 말을 들을 길도 없다.
 *
 *   pdf.js 로 직접 그리면 **그림만** 남는다. 칸에 맞춰 최대한 크게 그리고, 회전도
 *   우리가 건다(뷰어의 회전 단추를 찾아 누르지 않아도 된다).
 *
 * ── 또렷하게 ─────────────────────────────────────────────────────────────
 *   캔버스는 **장치 화소**로 그린다(devicePixelRatio). 그러지 않으면 고해상도 화면에서
 *   글자가 뭉개져, 명함의 작은 전화번호를 읽으려고 띄운 그림이 제 일을 못 한다.
 *
 * ⚠ 일꾼(worker)은 **같은 출처**에서 내려온다 — `new URL(..., import.meta.url)` 로
 *   번들러가 제 자리에 넣어 준다. CDN 을 쓰면 CSP(script-src 'self')에 막힌다.
 */

import { useEffect, useRef, useState } from 'react'
import { CARD_BG } from '@/components/common/ui'

/** 칸의 몇 %까지 쓸 것인가 — 가장자리에 숨 쉴 자리를 조금 남긴다. */
const FIT = 0.92
/** 「크게」를 눌렀을 때 — 칸을 넘겨 그리고 스크롤로 본다. */
const BIG = 1.6

type Props = {
  /** 한 쪽짜리 PDF. */
  blob: Blob
  /** 0 · 90 · 180 · 270. */
  rotate: number
  /** 「크게」가 눌렸나. */
  big: boolean
}

export default function PdfPageCanvas({ blob, rotate, big }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  /** 칸 크기 — 창이 바뀌면 다시 그린다. */
  const [box, setBox] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const el = boxRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      setBox({ w: el.clientWidth, h: el.clientHeight })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    let dead = false
    /**
     * 이 그림에 쓴 pdf.js 문서 — **끝나면 거둔다**(2026-12-02).
     *
     * 전에는 거두지 않았다. 쪽을 하나만 그리므로 한 장은 가볍지만, 500쪽을 넘겨 보면
     * 그 수만큼 문서와 일꾼 쪽 버퍼가 쌓인다(쓰레기 치우기를 기다리는 동안).
     * 쪽을 바꿀 때마다 destroy 로 거두고, 쪽은 cleanup 으로 비운다.
     */
    let doc: { cleanup?: () => unknown; destroy?: () => unknown } | null = null
    void (async () => {
      const canvas = canvasRef.current
      if (!canvas || box.w === 0 || box.h === 0) return
      try {
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString()
        const opened = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise
        doc = opened as unknown as { cleanup?: () => unknown; destroy?: () => unknown }
        if (dead) return
        const page = await opened.getPage(1)
        if (dead) return

        // 회전을 먼저 걸고, **그 모양**을 칸에 맞춘다(가로 쪽을 돌리면 높이가 폭이 된다).
        const base = page.getViewport({ scale: 1, rotation: rotate })
        const fit = Math.min((box.w * FIT) / base.width, box.h / base.height)
        const scale = Math.max(0.1, fit * (big ? BIG : 1))
        const viewport = page.getViewport({ scale, rotation: rotate })

        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        canvas.width = Math.round(viewport.width * dpr)
        canvas.height = Math.round(viewport.height * dpr)
        canvas.style.width = `${Math.round(viewport.width)}px`
        canvas.style.height = `${Math.round(viewport.height)}px`
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, viewport.width, viewport.height)
        await page.render({ canvas, canvasContext: ctx, viewport }).promise
        // 그린 뒤 그 쪽의 속살을 비운다 — 다시 그릴 때 어차피 다시 읽는다.
        page.cleanup()
        if (!dead) setFailed(false)
      } catch {
        if (!dead) setFailed(true)
      }
    })()
    return () => {
      dead = true
      // 거두지 못해도 그림은 이미 끝났다 — 조용히 넘어간다.
      try { doc?.destroy?.() } catch { /* 그림은 이미 끝났다 */ }
    }
  }, [blob, rotate, big, box.w, box.h])

  return (
    <div ref={boxRef} style={{
      flex: 1, minHeight: 0, width: '100%', display: 'flex',
      alignItems: 'center', justifyContent: 'center', overflow: 'auto',
    }}>
      {failed
        ? <span style={{ fontSize: 13, color: CARD_BG, opacity: 0.8 }}>이 쪽을 그리지 못했습니다</span>
        : <canvas ref={canvasRef} />}
    </div>
  )
}
