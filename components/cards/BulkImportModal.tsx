'use client'

/**
 * 명함 **여러 장 등록 — 파일 고르기** (2026-11-24 · V2 2026-11-30).
 *
 * ── 이 창이 하는 일 ──────────────────────────────────────────────────────
 *   ① 파일을 받는다 — 사진 여러 장, 또는 스캐너가 만든 PDF(페이지당 명함 하나).
 *   ② PDF 는 **고르는 즉시 쪽 수를 센다**(pdf-lib getPageCount). 쪽 한도를 넘으면
 *      **올리기 전에 거절한다** — 읽지 않으므로 돈도 시간도 들지 않는다.
 *   ③ 「시작」을 누르면 브라우저에서 쪽을 쪼개고(사진은 줄이고) **검토 화면으로 넘긴다**.
 *
 * ── 읽기는 여기서 하지 않는다 (V2) ───────────────────────────────────────
 *   전에는 이 창이 20쪽을 읽고 요약을 보여 준 뒤 검토 화면으로 넘겼다. 그래서 다 읽을
 *   때까지 아무것도 못 했고, 창을 닫으면 읽기가 죽었다. 이제 읽는 일은 검토 화면이
 *   한다(lib/cardBulkRead.ts) — **1쪽이 읽히는 순간부터** 검토할 수 있다.
 *
 * ── 사진·PDF 는 남지 않는다 ─────────────────────────────────────────────
 *   OCR 에 한 번 보내고 버린다. 올리는 저장소도, 기록도 없다.
 */

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard, { keepPads } from '@/components/common/ModalCard'
import { BLUE, BLUE_BORDER, BLUE_TINT, BORDER, CARD_BG, DANGER, MUTED, SKELETON, SUB, TEXT } from '@/components/common/ui'
import { LABEL_WEIGHT, TEXT_LABEL } from '@/lib/textTokens'
import { R } from '@/lib/radius'
import { putSession } from '@/lib/cardImportSession'
import {
  MAX_PDF_BYTES, MAX_PDF_MB, MAX_PDF_PAGES, MAX_PICK_FILES,
  tooBigMessage, tooManyFilesMessage, tooManyPagesMessage, writeFileName,
} from '@/lib/cardReview'
import { openPdf, pdfPageCount, shrink, type PdfSource, type ReadPiece } from '@/lib/cardBulkRead'
import { newBatchId } from '@/lib/businessCardBulk'
import { holdIdleTimer } from '@/lib/session/pause'

const PADS = keepPads({ x: 16, top: 14, bottom: 10 }, 10, 12)
const BTN_H = 40
// 한 번에 받는 파일 수는 **lib/cardReview.ts 의 MAX_PICK_FILES** 다 (2026-12-03).
//   여기에 400 이 박혀 있어 쪽 한도(500)와 어긋났다 — 사진 500장이 말없이 400장으로
//   잘렸다. 숫자를 한 곳으로 모으고, 넘치면 **그렇다고 말한다**.

const label: React.CSSProperties = { fontSize: 12, fontWeight: LABEL_WEIGHT, color: TEXT_LABEL }

/** 고른 파일 한 줄 — PDF 는 쪽 수를 함께 적는다(센 뒤에 채워진다). */
type Picked = { file: File; pages: number | null }

export default function BulkImportModal({ division, initialFiles, onClose }: {
  /** 담을 사업부 — 목록 화면이 보고 있는 값. */
  division: string
  /**
   * 등록 창(CardFormModal)에서 **이미 고른 파일** — 2026-11-30(단건 6).
   * 「파일로 등록」이 여러 장·여러 쪽을 보고 이리로 보낼 때 들려 보낸다.
   */
  initialFiles?: File[] | null
  onClose: () => void
}) {
  const router = useRouter()
  const [picked, setPicked] = useState<Picked[]>(() => (initialFiles ?? []).slice(0, MAX_PICK_FILES).map(file => ({ file, pages: null })))
  /**
   * 파일을 고르고 쪽을 세는 동안에도 **타이머를 멈춘다** (2026-12-03).
   * 500쪽 PDF 는 여는 데만 한참이고, 그 사이 사람은 기다리기만 한다.
   */
  useEffect(() => holdIdleTimer('cards-import-modal'), [])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const pickRef = useRef<HTMLInputElement>(null)

  /** 고르는 즉시 PDF 쪽 수를 센다 — 쪽 한도 판정을 **올리기 전에** 하려고. */
  const add = async (list: FileList | null) => {
    if (!list) return
    setNote('')
    const all = [...picked, ...Array.from(list).map(file => ({ file, pages: null as number | null }))]
    const next = all.slice(0, MAX_PICK_FILES)
    // 넘친 만큼은 담지 못한다 — **말하고** 담는다(조용히 버리지 않는다).
    if (all.length > next.length) setNote(tooManyFilesMessage(all.length))
    setPicked(next)
    const counted = await Promise.all(next.map(async p => (
      p.pages != null || p.file.type !== 'application/pdf' ? p : { ...p, pages: await pdfPageCount(p.file) }
    )))
    setPicked(counted)
  }

  /** 이 묶음이 몇 쪽인가 — PDF 는 쪽 수, 사진은 한 장이 한 쪽. */
  const totalPages = picked.reduce((n, p) => n + (p.file.type === 'application/pdf' ? (p.pages ?? 1) : 1), 0)
  const tooMany = totalPages > MAX_PDF_PAGES
  /** 파일 하나가 너무 큰가 — 원본 한 부가 메모리에 남으므로 쪽수와 따로 본다. */
  const tooBig = picked.find(p => p.file.size > MAX_PDF_BYTES) ?? null

  const start = async () => {
    if (busy || picked.length === 0) return
    if (tooMany) { setNote(tooManyPagesMessage(totalPages)); return }
    // 파일 하나가 너무 크면 열어 보기 전에 막는다 — 원본 한 부가 메모리에 남는다.
    if (tooBig) { setNote(tooBigMessage(tooBig.file.size)); return }
    setBusy(true)
    setNote('파일을 준비하는 중…')
    try {
      /**
       * 준비 — **쪼개지 않는다**(2026-12-02). 원본을 한 번 열어 두고 「쪽을 뽑는 법」만
       * 모은다. 전에는 여기서 쪽마다 새 PDF 를 만들어, 500쪽이면 메인 스레드가 수십 초
       * 멎고 메모리를 두 배로 썼다.
       *
       * 파일마다 await 로 끊어 가며 진행을 적는다 — 「준비 중 3/7」. 한 줄로 돌면
       * 화면이 멎어 아무것도 알려 주지 못한다.
       */
      const pieces: ReadPiece[] = []
      const sources: PdfSource[] = []
      let at = 0
      for (const { file } of picked) {
        at += 1
        setNote(`파일을 준비하는 중… ${at}/${picked.length}`)
        // 다음 그림이 나가게 한 틈 준다 — 큰 파일을 여는 사이 화면이 멎지 않는다.
        await new Promise(r => setTimeout(r, 0))
        if (file.type === 'application/pdf') {
          // 파일 크기 — 원본 한 부가 메모리에 남으므로 쪽수와 따로 막는다.
          if (file.size > MAX_PDF_BYTES) { setNote(tooBigMessage(file.size)); return }
          try {
            const src = await openPdf(file)
            sources.push(src)
            for (let i = 0; i < src.count; i++) {
              pieces.push({
                get: () => src.pageFile(i),
                label: src.count > 1 ? `${file.name} ${i + 1}쪽` : file.name,
              })
            }
          } catch {
            pieces.push({ file, label: `${file.name}(쪼개지 못함)` })
          }
        } else {
          pieces.push({ file: await shrink(file), label: file.name })
        }
      }
      // 열어 본 뒤에 다시 센다 — 쪽 수를 못 읽은 PDF 가 섞여 있을 수 있다.
      if (pieces.length > MAX_PDF_PAGES) { setNote(tooManyPagesMessage(pieces.length)); return }

      const batchId = newBatchId()
      const fileName = picked[0]?.file.name ?? ''
      putSession({
        batchId,
        fileName,
        total: pieces.length,
        division,
        pages: pieces.map((p, i) => ({
          // 이미지는 **보여 줄 때·보낼 때** 뽑는다. 사진 한 장은 이미 손에 있다.
          page: i, blob: p.file ?? null, piece: p, read: false, reason: null, cardId: null,
          mergedIntoPage: null, mergedBy: null, raw: null,
        })),
        usage: { input: 0, output: 0 },
        sources,
        paused: false,
      })
      if (fileName) writeFileName(batchId, fileName)
      router.push('/cards/import')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <ModalCard
        width={520}
        closeX={false}
        {...PADS}
        title={<div style={{ fontSize: 17, fontWeight: 800, color: TEXT }}>여러 장 등록</div>}
        footer={<>
          <button type="button" onClick={onClose}
            style={{
              height: BTN_H, flex: 1, border: `1px solid ${BORDER}`, borderRadius: R.control,
              background: CARD_BG, color: SUB, fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit',
            }}>
            닫기
          </button>
          <button type="button" onClick={() => void start()} disabled={picked.length === 0 || tooMany || busy}
            style={{
              height: BTN_H, flex: 2, border: 'none', borderRadius: R.control,
              background: picked.length === 0 || tooMany || busy ? SKELETON : BLUE,
              color: picked.length === 0 || tooMany || busy ? MUTED : '#fff',
              fontWeight: 700, fontSize: 14, fontFamily: 'inherit',
              cursor: picked.length === 0 || tooMany || busy ? 'not-allowed' : 'pointer',
            }}>
            {busy ? '여는 중…' : '시작'}
          </button>
        </>}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); void add(e.dataTransfer?.files ?? null) }}
            onClick={() => pickRef.current?.click()}
            style={{
              border: `1px dashed ${BLUE_BORDER}`, borderRadius: R.card, background: BLUE_TINT,
              padding: '26px 16px', textAlign: 'center', cursor: 'pointer',
            }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: TEXT }}>파일을 끌어다 놓거나 눌러서 고르세요</div>
            <div style={{ fontSize: 12, color: SUB, marginTop: 6, lineHeight: 1.7 }}>
              사진 여러 장 또는 PDF — 스캐너가 만든 PDF 는 한 쪽에 명함 한 장이면 됩니다<br />
              한 번에 {MAX_PDF_PAGES}쪽 · 파일 하나 {MAX_PDF_MB}MB 까지 · 사진·PDF 는 저장하지 않습니다
            </div>
          </div>
          <input ref={pickRef} type="file" accept="image/*,application/pdf" multiple hidden
            onChange={e => void add(e.target.files)} />

          {picked.length > 0 && (
            <>
              <div style={label}>고른 파일 {picked.length}개 · 모두 {totalPages}쪽</div>
              <div style={{
                maxHeight: 180, overflowY: 'auto', border: `1px solid ${BORDER}`,
                borderRadius: R.control, padding: '6px 10px',
              }}>
                {picked.map((p, i) => (
                  <div key={`${p.file.name}-${i}`} style={{ fontSize: 12, color: SUB, padding: '3px 0' }}>
                    {p.file.name}
                    {p.file.type === 'application/pdf' && p.pages != null && (
                      <span style={{ color: MUTED }}>{` · ${p.pages}쪽`}</span>
                    )}
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => { setPicked([]); setNote('') }}
                style={{
                  height: 30, alignSelf: 'flex-start', padding: '0 10px', border: `1px solid ${BORDER}`,
                  borderRadius: R.control, background: CARD_BG, color: SUB, fontSize: 12,
                  cursor: 'pointer', fontFamily: 'inherit',
                }}>
                비우기
              </button>
            </>
          )}

          {/* 쪽이 너무 많으면 **여기서 멈춘다** — 「시작」도 눌리지 않는다. */}
          {tooMany && (
            <div style={{ fontSize: 12, color: DANGER, lineHeight: 1.7 }}>{tooManyPagesMessage(totalPages)}</div>
          )}
          {note && !tooMany && <div style={{ fontSize: 12, color: SUB }}>{note}</div>}
        </div>
      </ModalCard>
    </ModalOverlay>
  )
}
