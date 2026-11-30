'use client'

/**
 * 명함 여러 장 등록 — **검토 화면 V2** (2026-11-30, PC 전용).
 *
 * ── 세 칸 ────────────────────────────────────────────────────────────────
 *   좌 240  파일명 · 요약(「40쪽 · 명함 15장 · 승인 0 · 대기 15」) · 쪽 줄
 *           줄마다 번호 · 이름 · 회사 · 상태 칩. 합쳐진 명함은 **한 줄**이고 쪽 칩(「3·4」).
 *   중      쪽 이미지만 — 크롬 없이 어두운 바탕에 크게. 좌상단 「3쪽 / 40」, 우상단 회전·크게.
 *   우 440  읽힌 내용 13칸 전부(스크롤 없이) · 「‹ 이전」 「승인 → 다음」 둘.
 *   하단    집계 + 버리기 링크 / 「남은 N건 전부 승인」 「등록 (승인 N건)」
 *
 * ── 읽기도 여기서 한다 (V2) ──────────────────────────────────────────────
 *   전에는 등록 창이 20쪽을 다 읽은 뒤에야 이 화면이 열렸다. 이제 창은 쪽을 쪼개 넘기고
 *   **읽는 일은 이 화면**이 한다(lib/cardBulkRead.ts). 그래서 1쪽이 읽히는 순간부터
 *   검토할 수 있다 — 좌 목록 머리에 「읽는 중 21/40」이 선다.
 *
 * ── 나가면 그대로 남는다 ─────────────────────────────────────────────────
 *   읽은 줄은 `status='draft'` 다 — 목록·검색·엑셀에 나오지 않는다. 승인해야 active 가
 *   된다. 그래서 **따로 저장할 것이 없다**: 창을 닫아도 대기 줄은 그대로 남아 다음에
 *   이어 볼 수 있다(「나중에 이어서」 단추를 없앤 까닭).
 *
 * ── 이미지가 없을 때 ────────────────────────────────────────────────────
 *   새로고침하면 메모리의 Blob 이 사라진다. 그때는 글자만 보며 검토한다.
 */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { usePageGuard } from '@/hooks/usePageGuard'
import AccessGate from '@/components/common/AccessGate'
import { useToast } from '@/components/common/Toast'
import { useConfirm } from '@/components/common/confirmContext'
import {
  BLUE, BLUE_BORDER, BLUE_TINT, BORDER, CARD_BG, DANGER, MUTED, NEUTRAL_BG, PAGE_BG, SUB, TEXT,
} from '@/components/common/ui'
import { LABEL_WEIGHT, TEXT_LABEL } from '@/lib/textTokens'
import { R } from '@/lib/radius'
import {
  CARD_FIELDS, FIELD_INPUT_TYPE, FIELD_LABEL, MEMO_MAX, type BusinessCard, type CardField,
} from '@/lib/businessCard'
import { costLabel } from '@/lib/businessCardBulk'
import { addUsage, clearSession, getSession, markPageRead } from '@/lib/cardImportSession'
import { readCardPages } from '@/lib/cardBulkRead'
import {
  REVIEW_LABEL, approveAllLabel, canMergeUp, discardQuestion, listSummary, mergeChipLabel,
  pageLabel, readFileName, readingLabel, registerLabel, registerQuestion, rowLabel,
  tallyLabel, tallyOf, type ReviewState,
} from '@/lib/cardReview'

/** 뱃지 색 — 상태색은 고객사 규칙과 같은 값. */
const BADGE: Record<ReviewState, { bg: string; fg: string }> = {
  approved: { bg: '#dcfce7', fg: '#166534' },
  wait: { bg: NEUTRAL_BG, fg: SUB },
  skipped: { bg: '#fee2e2', fg: '#b91c1c' },
  merged: { bg: '#e0e7ff', fg: '#3730a3' },
  dup: { bg: '#fef3c7', fg: '#92400e' },
  none: { bg: NEUTRAL_BG, fg: MUTED },
  empty: { bg: NEUTRAL_BG, fg: MUTED },
}

/** 쪽 이미지가 서는 **어두운 바탕** — 사진의 흰 여백과 화면을 가르는 자리다. */
const VIEWER_BG = '#1f2937'

/** 세 칸의 폭(시안). */
const LEFT_W = 240
const RIGHT_W = 440

const card: React.CSSProperties = {
  background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.card,
}
const btn = (kind: 'plain' | 'primary' = 'plain'): React.CSSProperties => ({
  height: 34, padding: '0 14px', borderRadius: R.control, fontSize: 13, fontWeight: LABEL_WEIGHT,
  fontFamily: 'inherit', cursor: 'pointer',
  border: `1px solid ${kind === 'primary' ? BLUE : BORDER}`,
  background: kind === 'primary' ? BLUE : CARD_BG,
  color: kind === 'primary' ? CARD_BG : TEXT,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
})
const labelStyle: React.CSSProperties = {
  fontSize: 11, color: TEXT_LABEL, fontWeight: LABEL_WEIGHT, marginBottom: 3,
}
const field = (auto: boolean): React.CSSProperties => ({
  width: '100%', height: 30, padding: '0 8px', boxSizing: 'border-box',
  border: `1px solid ${auto ? BLUE_BORDER : BORDER}`, borderRadius: R.icon,
  background: auto ? BLUE_TINT : CARD_BG, fontSize: 12, color: TEXT,
  outline: 'none', fontFamily: 'inherit',
})

/** 아직 읽지 않은 쪽. 읽히면 ReviewState 로 바뀐다. */
type RowState = ReviewState | 'reading'

/** 한 쪽의 검토 상태 + 그 쪽이 담은 줄. */
type Row = {
  page: number
  state: RowState
  cardId: number | null
  /** 읽을 때 서버가 합쳐 넣은 쪽이면 그 부모 쪽. */
  mergedIntoPage: number | null
  /** **이 화면에서** 합친 부모 쪽. 승인할 때 값이 부모로 올라가고 이 줄은 지워진다. */
  localInto: number | null
  /** 편집 중인 값(승인할 때 저장한다). */
  form: Record<string, string>
  /** 사진에서 읽어 채운 칸 — 파랗게 칠한다. */
  auto: Set<string>
}

function Badge({ state }: { state: RowState }) {
  if (state === 'reading') {
    return (
      <span style={{
        fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: R.tag,
        background: NEUTRAL_BG, color: MUTED, whiteSpace: 'nowrap',
      }}>읽는 중</span>
    )
  }
  const c = BADGE[state]
  return (
    <span style={{
      fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: R.tag,
      background: c.bg, color: c.fg, whiteSpace: 'nowrap',
    }}>
      {REVIEW_LABEL[state]}
    </span>
  )
}

function ImportReviewInner() {
  const { loading: guardLoading, authorized } = usePageGuard()
  const router = useRouter()
  const params = useSearchParams()
  const toast = useToast()
  const confirm = useConfirm()

  /** 등록 창이 넘겨준 묶음(이미지 포함). 새로고침하면 없다. */
  const session = useMemo(() => getSession(), [])
  const batchId = session?.batchId ?? String(params.get('batch') ?? '')

  const [rows, setRows] = useState<Row[]>([])
  const [at, setAt] = useState(0)
  const [loading, setLoading] = useState(true)
  const [schemaMissing, setSchemaMissing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [rotate, setRotate] = useState(0)
  const [big, setBig] = useState(false)
  /** 합쳐진 명함에서 지금 보고 있는 면. 다른 줄로 옮기면 그 줄의 첫 면으로 돌아간다. */
  const [face, setFace] = useState<{ at: number; page: number } | null>(null)
  /** 읽는 중 — 몇 쪽까지 읽었나. */
  const [readDone, setReadDone] = useState(() => (session?.pages ?? []).filter(p => p.read).length)
  const [reading, setReading] = useState(false)

  /** 쪽 → 이미지 주소. 메모리의 Blob 에서 만들고 떠날 때 거둔다. */
  const urls = useRef<Map<number, string>>(new Map())
  useEffect(() => {
    const made = urls.current
    return () => {
      for (const u of made.values()) URL.revokeObjectURL(u)
      made.clear()
    }
  }, [])
  const urlOf = (page: number): string | null => {
    const blob = session?.pages.find(p => p.page === page)?.blob
    if (!blob) return null
    const had = urls.current.get(page)
    if (had) return had
    const next = URL.createObjectURL(blob)
    urls.current.set(page, next)
    return next
  }

  /** 대기 줄을 읽어 와 쪽 목록을 세운다(읽은 결과는 session 이 들고 있다). */
  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/cards/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'list', import_batch_id: batchId }),
      })
      const json = await res.json() as { ok?: boolean; rows?: BusinessCard[]; error?: string }
      if (!json?.ok) { setSchemaMissing(json?.error ?? '검토 대기를 읽지 못했습니다'); return }

      const drafts = new Map<number, BusinessCard>()
      for (const r of json.rows ?? []) drafts.set(Number(r.import_page ?? -1), r)

      const live = getSession()
      const pages = live?.pages ?? [...drafts.keys()].sort((a, b) => a - b).map(page => ({
        page, blob: null, read: true, reason: null, cardId: null, mergedIntoPage: null,
      }))

      setRows(prev => {
        const before = new Map(prev.map(r => [r.page, r]))
        return pages.map(p => {
          const old = before.get(p.page)
          const draft = drafts.get(p.page)
          const state: RowState = !p.read ? 'reading'
            : draft ? 'wait'
              : p.reason === 'merged' ? 'merged'
                : p.reason === 'dup' ? 'dup'
                  : p.reason === 'empty' ? 'empty'
                    : p.reason == null ? (old?.state === 'approved' ? 'approved' : 'approved') : 'none'
          // 승인·건너뜀은 **이 화면이 한 일**이라 그대로 들고 간다.
          const keep = old && (old.state === 'approved' || old.state === 'skipped') ? old.state : state
          const form: Record<string, string> = {}
          const auto = new Set<string>()
          for (const f of CARD_FIELDS) {
            const read = String((draft as unknown as Record<string, unknown> | undefined)?.[f] ?? '')
            // 사람이 고치던 값은 **덮지 않는다** — 읽기가 끝날 때마다 목록을 다시 읽기 때문이다.
            const mine = old?.form?.[f]
            form[f] = old && old.auto && !old.auto.has(f) && mine ? mine : read
            if (read) auto.add(f)
          }
          return {
            page: p.page, state: keep, cardId: draft?.card_id ?? p.cardId ?? null,
            mergedIntoPage: p.mergedIntoPage, localInto: old?.localInto ?? null, form, auto,
          }
        })
      })
    } catch {
      setSchemaMissing('검토 대기를 읽지 못했습니다')
    } finally {
      setLoading(false)
    }
  }, [batchId])

  useEffect(() => { void load() }, [load])

  /**
   * **읽기** — 아직 읽지 않은 쪽이 있으면 이 화면이 읽는다. 한 쪽이 끝날 때마다
   * 목록을 다시 읽어 그 줄을 세운다(읽힌 줄부터 바로 검토할 수 있다).
   */
  const started = useRef(false)
  useEffect(() => {
    const live = getSession()
    if (!live || started.current) return
    const todo = live.pages.filter(p => !p.read && p.blob)
    if (todo.length === 0) return
    started.current = true
    setReading(true)
    void (async () => {
      await readCardPages({
        pieces: todo.map(p => ({ file: p.blob as File, label: `${p.page + 1}쪽` })),
        pageFrom: todo[0].page,
        division: live.division,
        batchId: live.batchId,
        onUsage: (i, o) => addUsage(i, o),
        onPage: r => {
          markPageRead(r.page, { reason: r.reason, cardId: r.cardId, mergedIntoPage: r.mergedIntoPage })
          setReadDone(d => d + 1)
          void load()
        },
      })
      setReading(false)
      void load()
    })()
  }, [load])

  const cur = rows[at]
  /** 보이는 줄 — 다른 줄에 합쳐진 면은 **제 줄을 갖지 않는다**. */
  const visible = useMemo(
    () => rows.map((r, i) => ({ r, i })).filter(({ r }) => r.mergedIntoPage == null && r.localInto == null),
    [rows],
  )
  /** 이 줄에 합쳐 들어온 면들(읽을 때 합친 것 + 이 화면에서 합친 것). */
  const groupOf = useCallback(
    (page: number) => rows.filter(r => r.mergedIntoPage === page || r.localInto === page).map(r => r.page).sort((a, b) => a - b),
    [rows],
  )

  const tally = useMemo(
    () => tallyOf(visible.map(({ r }) => (r.state === 'reading' ? 'wait' : r.state))),
    [visible],
  )
  const mergedCount = rows.length - visible.length
  const fileName = useMemo(
    () => session?.fileName || (batchId ? readFileName(batchId) : null) || '',
    [session, batchId],
  )
  const totalPages = session?.total ?? rows.length

  const setField = (f: string, v: string) => {
    setRows(prev => prev.map((r, i) => {
      if (i !== at) return r
      const auto = new Set(r.auto)
      auto.delete(f)
      return { ...r, form: { ...r.form, [f]: v }, auto }
    }))
  }

  /** 다음 대기 줄로. 없으면 그 자리에 머문다. */
  const goNext = useCallback(() => {
    setAt(prev => {
      for (let i = prev + 1; i < rows.length; i++) if (rows[i].state === 'wait') return i
      for (let i = 0; i < rows.length; i++) if (rows[i].state === 'wait') return i
      return Math.min(prev + 1, rows.length - 1)
    })
  }, [rows])

  /**
   * 승인 — **합친 면의 값도 함께** 올린다.
   *
   * 이 화면에서 합친 면은 아직 제 draft 줄을 들고 있다. 부모에 **빈 칸만** 채워 넣고,
   * 그 줄은 지운다(skip). 읽을 때 서버가 합친 면은 이미 값이 부모에 들어가 있다.
   */
  const approve = useCallback(async () => {
    const row = rows[at]
    if (!row || row.state !== 'wait' || !row.cardId || busy) return
    const kids = rows.filter(r => r.localInto === row.page && r.cardId)
    const form = { ...row.form }
    for (const k of kids) {
      for (const f of CARD_FIELDS) {
        if (!String(form[f] ?? '').trim() && String(k.form[f] ?? '').trim()) form[f] = k.form[f]
      }
    }
    setBusy(true)
    try {
      const res = await fetch('/api/cards/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'approve', card_id: row.cardId, patch: form }),
      })
      const json = await res.json() as { ok?: boolean; error?: string }
      if (!json?.ok) { toast.error(json?.error ?? '등록하지 못했습니다'); return }
      // 합친 면의 draft 는 지운다 — 한 사람이 두 줄로 남지 않게.
      for (const k of kids) {
        await fetch('/api/cards/import', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'skip', card_id: k.cardId }),
        })
      }
      const kidPages = new Set(kids.map(k => k.page))
      setRows(prev => prev.map((r, i) => (
        i === at ? { ...r, state: 'approved', form }
          : kidPages.has(r.page) ? { ...r, state: 'merged', cardId: null } : r
      )))
      goNext()
    } finally {
      setBusy(false)
    }
  }, [rows, at, busy, toast, goNext])

  const approveAll = async () => {
    if (busy || tally.wait === 0) return
    setBusy(true)
    try {
      const res = await fetch('/api/cards/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'approve_all', import_batch_id: batchId }),
      })
      const json = await res.json() as { ok?: boolean; approved?: number; error?: string }
      if (!json?.ok) { toast.error(json?.error ?? '등록하지 못했습니다'); return }
      setRows(prev => prev.map(r => (r.state === 'wait' ? { ...r, state: 'approved' } : r)))
      toast.success(`${json.approved ?? 0}건을 등록했습니다`)
    } finally {
      setBusy(false)
    }
  }

  /** Enter = 승인, ←/→ = 이동. 글자를 치는 중에는 Enter 만 듣는다. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const typing = el != null && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
      if (e.key === 'Enter') { e.preventDefault(); void approve(); return }
      if (typing) return
      if (e.key === 'ArrowLeft') { e.preventDefault(); setAt(p => Math.max(0, p - 1)) }
      if (e.key === 'ArrowRight') { e.preventDefault(); setAt(p => Math.min(rows.length - 1, p + 1)) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [approve, rows.length])

  const leave = () => { clearSession(); router.push('/cards') }

  /** 등록 — 승인한 것은 이미 명함첩에 있다. 대기가 남았으면 **한 번만** 묻는다. */
  const register = async () => {
    if (tally.wait > 0) {
      const ok = await confirm({
        title: '등록을 끝낼까요?',
        message: registerQuestion(tally.wait),
        confirmText: '계속', cancelText: '더 검토하기',
      })
      if (!ok) return
    }
    leave()
  }

  /**
   * **이 묶음 버리기** — 읽은 글자를 통째로 버리고 목록으로 나간다.
   * 승인한 줄은 이미 명함첩에 있으므로 남는다. 대기 줄만 사라진다.
   */
  const discard = async () => {
    if (busy || !batchId) return
    const yes = await confirm({
      title: '이 묶음을 버릴까요?',
      message: discardQuestion(tally.wait),
      confirmText: '버리기', cancelText: '그만두기', variant: 'danger',
    })
    if (!yes) return
    setBusy(true)
    try {
      const res = await fetch('/api/cards/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'discard', import_batch_id: batchId }),
      })
      const json = await res.json() as { ok?: boolean; discarded?: number; error?: string }
      if (!json?.ok) { toast.error(json?.error ?? '버리지 못했습니다'); return }
      toast.success(`${json.discarded ?? 0}건을 버렸습니다`)
      leave()
    } finally {
      setBusy(false)
    }
  }

  /** 바로 위 줄에 합친다 — 떨어진 두 쪽은 잇지 않는다(lib/cardReview.ts canMergeUp). */
  const mergeUp = (index: number) => {
    const spot = visible.findIndex(v => v.i === index)
    if (!canMergeUp(spot)) return
    const parent = visible[spot - 1].r.page
    setRows(prev => prev.map(r => (r.page === rows[index].page ? { ...r, localInto: parent } : r)))
    setAt(visible[spot - 1].i)
  }

  /** 쪽 칩을 누르면 분리한다 — 읽을 때 합쳐진 면은 되돌릴 값이 없다. */
  const split = (page: number) => {
    const row = rows.find(r => r.page === page)
    if (!row) return
    if (row.localInto != null) {
      setRows(prev => prev.map(r => (r.page === page ? { ...r, localInto: null } : r)))
      return
    }
    toast.error('읽을 때 합쳐진 면입니다 — 분리하려면 그 쪽을 다시 읽어야 합니다')
  }

  if (!authorized) return <AccessGate loading={guardLoading} />

  if (schemaMissing) {
    return (
      <main style={{ padding: 24, background: PAGE_BG, minHeight: '100vh' }}>
        <div style={{ ...card, padding: '18px 20px', maxWidth: 620 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: TEXT, marginBottom: 8 }}>검토를 열 수 없습니다</div>
          <div style={{ fontSize: 13, color: SUB, lineHeight: 1.8 }}>{schemaMissing}</div>
          <button type="button" style={{ ...btn(), marginTop: 14 }} onClick={leave}>명함 목록으로</button>
        </div>
      </main>
    )
  }

  const group = cur ? groupOf(cur.page) : []
  const shownPage = face?.at === at ? face.page : cur?.page ?? 0
  const src = urlOf(shownPage)
  const isPdf = session?.pages.find(p => p.page === shownPage)?.blob?.type === 'application/pdf'

  return (
    <main style={{
      // 고정 셸은 100dvh — iOS 의 vh(=툴바 접은 높이)로 두면 아래에 빈 자리가 남는다.
      height: '100dvh', background: PAGE_BG, padding: 16, boxSizing: 'border-box',
      display: 'flex', flexDirection: 'column', gap: 12,
    }}>
      {/* 본문 3단 — **머리줄은 없다**(2026-11-30). 단계 줄·「나중에 이어서」는 걷었다:
          나가도 대기 줄이 그대로 남으므로 「이어서」라고 말할 일이 없다. */}
      <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0 }}>
        {/* 좌 — 쪽 목록 */}
        <div style={{ ...card, width: LEFT_W, flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ padding: '10px 12px', borderBottom: `1px solid ${BORDER}` }}>
            <div style={{
              fontSize: 13, fontWeight: 700, color: TEXT, whiteSpace: 'nowrap',
              overflow: 'hidden', textOverflow: 'ellipsis',
            }}>{fileName || '검토 대기'}</div>
            <div style={{ fontSize: 11, color: SUB, marginTop: 3 }}>
              {reading
                ? readingLabel(readDone, totalPages)
                : listSummary({
                  pages: totalPages,
                  cards: tally.approved + tally.wait + tally.skipped + tally.dup,
                  approved: tally.approved,
                  wait: tally.wait,
                })}
            </div>
          </div>
          <div style={{ padding: 6, display: 'flex', flexDirection: 'column', gap: 1, overflowY: 'auto' }}>
            {loading && <div style={{ padding: 14, fontSize: 12, color: SUB }}>불러오는 중…</div>}
            {visible.map(({ r, i }, spot) => {
              const pages = groupOf(r.page)
              const dim = r.state !== 'wait' && r.state !== 'approved'
              return (
                <div key={r.page} className="card-row"
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, minHeight: 38, padding: '4px 8px',
                    borderRadius: R.control,
                    border: `1px solid ${i === at ? BLUE : 'transparent'}`,
                    background: i === at ? BLUE_TINT : 'transparent',
                  }}>
                  <button type="button" onClick={() => setAt(i)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0,
                      border: 'none', background: 'none', padding: 0, cursor: 'pointer',
                      fontFamily: 'inherit', textAlign: 'left',
                    }}>
                    <span style={{ width: 20, fontSize: 11, color: MUTED, flexShrink: 0 }}>{r.page + 1}</span>
                    <span style={{
                      flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      fontSize: 12, color: dim ? SUB : TEXT,
                    }}>
                      {r.state === 'reading'
                        ? '읽는 중…'
                        : rowLabel({ state: r.state, name: r.form.name, company: r.form.company, mergedInto: r.mergedIntoPage })}
                    </span>
                  </button>
                  {/* 합쳐진 명함은 한 줄 — 쪽 칩을 누르면 분리한다. */}
                  {pages.length > 0 && (
                    <button type="button" onClick={() => split(pages[pages.length - 1])}
                      title="눌러서 분리합니다"
                      style={{
                        fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: R.tag,
                        background: BADGE.merged.bg, color: BADGE.merged.fg, border: 'none',
                        cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0,
                      }}>
                      {mergeChipLabel([r.page, ...pages])}
                    </button>
                  )}
                  <Badge state={r.state} />
                  {/* 줄에 손을 올렸을 때만 보이는 합치기 — **바로 위 줄과만** 잇는다. */}
                  {canMergeUp(spot) && r.state !== 'reading' && (
                    <button type="button" className="row-act" onClick={() => mergeUp(i)}
                      title="바로 위 명함의 뒷면으로 합칩니다"
                      style={{
                        fontSize: 11, color: BLUE, border: 'none', background: 'none', padding: 0,
                        cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', flexShrink: 0,
                      }}>
                      ↑ 합치기
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* 중 — 쪽 이미지만. 크롬 없이 어두운 바탕에 크게. */}
        <div style={{
          ...card, flex: 1, display: 'flex', flexDirection: 'column',
          overflow: 'hidden', background: VIEWER_BG, border: 'none', position: 'relative',
        }}>
          <div style={{
            position: 'absolute', top: 10, left: 12, zIndex: 1, fontSize: 12,
            color: CARD_BG, opacity: 0.85, fontWeight: LABEL_WEIGHT,
          }}>
            {cur ? `${shownPage + 1}쪽 / ${totalPages}` : ''}
          </div>
          <div style={{ position: 'absolute', top: 8, right: 10, zIndex: 1, display: 'flex', gap: 6 }}>
            <button type="button" onClick={() => setRotate(r => (r + 90) % 360)}
              style={{ ...btn(), height: 28, fontSize: 12, padding: '0 10px' }}>↻ 회전</button>
            <button type="button" onClick={() => setBig(v => !v)}
              style={{ ...btn(), height: 28, fontSize: 12, padding: '0 10px' }}>{big ? '작게' : '⤢ 크게'}</button>
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, overflow: 'auto' }}>
            {src == null ? (
              <div style={{ fontSize: 13, color: CARD_BG, opacity: 0.8, textAlign: 'center', lineHeight: 1.9 }}>
                본인 PDF 의 <b>{cur ? pageLabel(shownPage) : ''}</b>을 보며 검토해 주세요.
              </div>
            ) : isPdf ? (
              <iframe title="쪽 이미지" src={src}
                style={{
                  width: big ? '100%' : '86%', height: big ? '100%' : '92%', border: 'none',
                  transform: `rotate(${rotate}deg)`, background: CARD_BG, borderRadius: R.control,
                }} />
            ) : (
              // 명함 사진은 **메모리의 object URL** 이다 — next/image 가 다룰 수 있는 주소가 아니다.
              // eslint-disable-next-line @next/next/no-img-element
              <img alt="쪽 이미지" src={src}
                style={{
                  maxWidth: big ? '100%' : '86%', maxHeight: '100%',
                  transform: `rotate(${rotate}deg)`, borderRadius: R.control,
                }} />
            )}
          </div>
          {/* 합쳐진 명함은 **앞·뒤를 번갈아** 본다. */}
          {group.length > 0 && cur && (
            <div style={{ display: 'flex', gap: 6, justifyContent: 'center', padding: '0 0 12px' }}>
              {[cur.page, ...group].map((p, i) => {
                const on = p === shownPage
                return (
                  <button key={p} type="button" onClick={() => setFace({ at, page: p })}
                    style={{
                      height: 26, padding: '0 12px', borderRadius: R.pill, fontSize: 12,
                      fontWeight: LABEL_WEIGHT, fontFamily: 'inherit', cursor: 'pointer',
                      border: 'none', background: on ? CARD_BG : 'transparent',
                      color: on ? TEXT : CARD_BG,
                    }}>
                    {`${i === 0 ? '앞' : '뒤'} · ${pageLabel(p)}`}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* 우 — 읽힌 내용 13칸 */}
        <div style={{ ...card, width: RIGHT_W, flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ padding: '10px 12px', borderBottom: `1px solid ${BORDER}`, display: 'flex', alignItems: 'center', gap: 8 }}>
            <b style={{ fontSize: 13, color: TEXT }}>읽힌 내용</b>
            <span style={{ fontSize: 11, color: SUB }}>파란 칸 = 사진에서 읽음</span>
          </div>
          {/* 13칸이 **스크롤 없이** 한눈에 선다(시안) — 칸 높이 30 · 사이 8. */}
          <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minHeight: 0 }}>
            {!cur && <div style={{ fontSize: 13, color: SUB }}>검토할 쪽이 없습니다.</div>}
            {cur && cur.state === 'reading' && <div style={{ fontSize: 13, color: SUB }}>이 쪽을 읽는 중입니다…</div>}
            {cur && cur.state !== 'wait' && cur.state !== 'reading' && (
              <div style={{ fontSize: 12, color: SUB }}>
                이 쪽은 <b style={{ color: TEXT }}>{REVIEW_LABEL[cur.state]}</b> 입니다 — 고칠 수 없습니다.
              </div>
            )}
            {cur && cur.state === 'wait' && (
              <>
                <Grid2>
                  {(['name', 'name_en', 'position', 'department'] as const).map(f => (
                    <Field key={f} f={f} row={cur} onChange={setField} />
                  ))}
                </Grid2>
                <Grid2>
                  {(['company', 'company_en'] as const).map(f => (
                    <Field key={f} f={f} row={cur} onChange={setField} />
                  ))}
                </Grid2>
                <Grid2>
                  {(['mobile', 'phone', 'fax', 'email'] as const).map(f => (
                    <Field key={f} f={f} row={cur} onChange={setField} />
                  ))}
                </Grid2>
                <Field f="address" row={cur} onChange={setField} />
                <Field f="website" row={cur} onChange={setField} />
                <div>
                  <div style={labelStyle}>{FIELD_LABEL.memo}</div>
                  <textarea value={cur.form.memo ?? ''} maxLength={MEMO_MAX}
                    onChange={e => setField('memo', e.target.value)}
                    style={{ ...field(false), height: 52, padding: '6px 8px', resize: 'none' }} />
                </div>
              </>
            )}
          </div>
          {/* 단추는 **둘뿐**이다(2026-11-30) — 건너뛰기·다음을 걷었다. 보지 않은 줄을
              지우게 만드는 단추였고, 「다음」은 승인과 한 뜻이라 손이 갈렸다. */}
          <div style={{ padding: '10px 12px', borderTop: `1px solid ${BORDER}`, display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" style={btn()} onClick={() => setAt(p => Math.max(0, p - 1))}>‹ 이전</button>
            <span style={{ flex: 1 }} />
            <button type="button" style={{ ...btn('primary'), minWidth: 170 }}
              disabled={busy || cur?.state !== 'wait'} onClick={() => void approve()}>
              승인 → 다음
              <span style={{
                fontSize: 11, border: '1px solid rgba(255,255,255,.5)', borderRadius: R.tag,
                padding: '0 5px', marginLeft: 4,
              }}>Enter</span>
            </button>
          </div>
        </div>
      </div>

      {/* 하단 바 */}
      <div style={{ ...card, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
        <span style={{ fontSize: 13, color: TEXT }}>{tallyLabel({ ...tally, merged: mergedCount })}</span>
        {/* 되돌릴 수 없는 일은 **작은 링크**로 왼쪽 끝에. 확인을 한 번 받는다. */}
        <button type="button" onClick={() => void discard()} disabled={busy || !batchId}
          style={{
            fontSize: 12, color: DANGER, background: 'none', border: 'none', padding: 0,
            cursor: 'pointer', fontFamily: 'inherit',
          }}>이 묶음 버리기</button>
        {session && session.usage.input + session.usage.output > 0 && (
          <span style={{ fontSize: 12, color: MUTED }}>{costLabel(session.usage)}</span>
        )}
        <span style={{ flex: 1 }} />
        <button type="button" style={btn()} disabled={busy || tally.wait === 0}
          onClick={() => void approveAll()}>{approveAllLabel(tally.wait)}</button>
        <button type="button" style={btn('primary')} disabled={busy}
          onClick={() => void register()}>{registerLabel(tally.approved)}</button>
      </div>
    </main>
  )
}

/** 두 칸 나란히. */
function Grid2({ children }: { children: React.ReactNode }) {
  return <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>{children}</div>
}

function Field({ f, row, onChange }: {
  f: CardField; row: Row; onChange: (f: string, v: string) => void
}) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={labelStyle}>{FIELD_LABEL[f]}</div>
      <input value={row.form[f] ?? ''} type={FIELD_INPUT_TYPE[f] ?? 'text'}
        onChange={e => onChange(f, e.target.value)} style={field(row.auto.has(f))} />
    </div>
  )
}

// useSearchParams 는 **Suspense 경계 안에서만** 쓸 수 있다 — 없으면 빌드가 멈춘다.
export default function ImportReviewPage() {
  return (
    <Suspense fallback={null}>
      <ImportReviewInner />
    </Suspense>
  )
}
