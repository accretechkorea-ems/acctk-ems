'use client'

/**
 * 명함 여러 장 등록 — **검토 화면 V2** (2026-11-30, PC 전용).
 *
 * ── 세 칸 ────────────────────────────────────────────────────────────────
 *   좌 320  파일명 · 요약(「40쪽 · 명함 15장 · 승인 0 · 대기 15」 — 보기다) · 쪽 줄
 *           줄마다 번호 · 이름 · 회사 · 상태 칩. 합쳐진 명함은 **한 줄**이고 쪽 칩(「3·4」).
 *   중      남는 폭 전부. 쪽을 **캔버스에 그린다**(PdfPageCanvas) — 브라우저 PDF 뷰어는
 *           제 크롬을 들고 와 명함이 작게 박혔다. 칸의 92% 에 맞춰 최대한 크게.
 *   우 520  읽힌 내용 13칸(2열) 전부 · 「‹ 이전」 「승인 → 다음」 둘.
 *   하단    집계 + 버리기 링크 / 「남은 N건 전부 승인」 「등록 (승인 N건)」
 *
 * ── 합치기·분리는 **언제나** 된다 (2026-11-30 보정) ──────────────────────
 *   면마다 **제가 읽은 값**(raw)을 세션에 들고 있다. 합침은 「어느 면들이 한 명함인가」를
 *   적어 둔 것일 뿐이고(mergedIntoPage), 분리는 그 적바림을 지우는 일이다. 그래서
 *   읽을 때 서버가 합친 면도 똑같이 풀린다 — 전에는 값이 앞 명함으로 녹아 들어가
 *   되돌릴 길이 없었다(「다시 읽어야 합니다」).
 *
 *   보이는 값 = **그 면의 원본 + 뒷면들이 채우는 빈 칸**. 그래서 합치거나 풀 때마다
 *   값이 제자리를 찾는다.
 *
 *   **손으로 고친 값은 그대로 남는다**(2026-12-03, 3절 3-2). 전에는 합치거나 풀 때마다
 *   원본으로 돌아가서, 이름을 고쳐 둔 뒤 뒷면을 붙이면 고친 것이 사라졌다 — 고치고 합치고를
 *   오가는 화면에서 그것은 「고치지 말고 기다려라」는 말과 같다. 되돌리고 싶을 때는
 *   **「원본으로」**를 누른다(그 줄의 고친 값만 지우고 읽은 값으로 되돌린다).
 *
 * ── 읽기도 여기서 한다 ───────────────────────────────────────────────────
 *   등록 창은 쪽을 쪼개 넘기기만 한다. 한 요청에 **한 면씩** 보낸다 — 여러 면을 함께
 *   보내면 옆 명함의 값이 섞여 들어온다(lib/cardBulkRead.ts FACES_PER_REQUEST).
 *
 * ── 나가면 그대로 남는다 ─────────────────────────────────────────────────
 *   읽은 줄은 `status='draft'` 다. 승인해야 active 가 된다. 합침도 세션에 남는다.
 */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { usePageGuard } from '@/hooks/usePageGuard'
import AccessGate from '@/components/common/AccessGate'
import { useToast } from '@/components/common/Toast'
import { useConfirm } from '@/components/common/confirmContext'
import PdfPageCanvas from '@/components/cards/PdfPageCanvas'
import { useParents } from '@/components/home/list/useParents'
import {
  BLUE, BLUE_BORDER, BLUE_TINT, BORDER, CARD_BG, DANGER, MUTED, NEUTRAL_BG, PAGE_BG, SUB, TEXT,
} from '@/components/common/ui'
import { LABEL_WEIGHT, TEXT_LABEL } from '@/lib/textTokens'
import { R } from '@/lib/radius'
import {
  CARD_FIELDS, FIELD_INPUT_TYPE, FIELD_LABEL, MEMO_MAX, type BusinessCard, type CardField,
} from '@/lib/businessCard'
import { BULK_REASON_LABEL, costLabel, type BulkReason } from '@/lib/businessCardBulk'
import { holdIdleTimer } from '@/lib/session/pause'
import { ownerColumnMissing, personLabel, proxyCreateQuestion } from '@/lib/businessCard'
import { isCurrentlyEmployed } from '@/lib/engineers'
import { todayKST } from '@/lib/date'
import { createClient } from '@/lib/supabase/client'
import { useMe } from '@/lib/appData/MeProvider'
import { pageBlob, setPaused, addUsage, clearSession, getSession, markPageRead, markPageUnread, setMerge } from '@/lib/cardImportSession'
import { readCardPages } from '@/lib/cardBulkRead'
import {
  REVIEW_LABEL, approveAllLabel, companySuggestLabel,
  DISCARD_ONE_LABEL, RESTORE_ONE_LABEL, isFaceless, listSummary,
  tallyOf,
  mergeChipLabel, pageLabel, readFileName, readingLabel, registerLabel, registerQuestion,
  LOST_SOURCE_NOTE, PAUSE_LABEL, RESUME_LABEL, pausedLabel,
  canDiscard, canMakePerson, MAKE_PERSON_LABEL, MAKE_PERSON_NOTE,
  failHint, stateForPage,
  CHIP_STATES, ROW_HEIGHT, chipCount, matchesChip, rowSubLabel,
  LEAVE_CANCEL_LABEL, LEAVE_CONFIRM_LABEL, leaveQuestion,
  type ChipState,
  NEXT_ONLY_LABEL, RETRY_ONE_LABEL, UNAPPROVE_ALL_LABEL, UNAPPROVE_LABEL,
  retryAllLabel, unapproveAllQuestion,
  mergeCardFaces, placeFace, rowLabel, shouldSwapOwner, stateAfterMerge,
  suggestBackBetween, suggestCompany, suggestMerge,
  type FaceRaw, type ReviewState,
  dupNote, needsDupRecheck, KEEP_ANYWAY_LABEL, KEEP_ANYWAY_NOTE,
  waitingLabel,
  chunkIds, progressDoneLabel, progressFailLabel, progressLabel,
  PROGRESS_CLOSE_LABEL, PROGRESS_RETRY_LABEL, PROGRESS_TITLE, stillReadingNote,
  type ProgressKind,
} from '@/lib/cardReview'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import { Z } from '@/lib/zIndex'

/** 뱃지 색 — 상태색은 고객사 규칙과 같은 값. */
const BADGE: Record<ReviewState, { bg: string; fg: string }> = {
  approved: { bg: '#dcfce7', fg: '#166534' },
  wait: { bg: NEUTRAL_BG, fg: SUB },
  skipped: { bg: '#fee2e2', fg: '#b91c1c' },
  merged: { bg: '#e0e7ff', fg: '#3730a3' },
  dup: { bg: '#fef3c7', fg: '#92400e' },
  none: { bg: NEUTRAL_BG, fg: MUTED },
  empty: { bg: NEUTRAL_BG, fg: MUTED },
  // 실패 — **버림과 같은 붉은 쌍**을 쓴다(새 색을 만들지 않는다). 가리는 것은 글자다
  //   (「버림」·「실패」). 둘 다 「등록되지 않는다」는 뜻이라 같은 결로 보이는 편이 낫다.
  failed: { bg: '#fee2e2', fg: '#b91c1c' },
}

/** 쪽 이미지가 서는 **어두운 바탕** — 사진의 흰 여백과 화면을 가르는 자리다. */
const VIEWER_BG = '#1f2937'

/**
 * 어두운 바탕 위에 서는 작은 단추는 아래 faceBtn 이다.
 *
 * 세 칸의 폭 — 가운데는 남는 폭 전부.
 *
 * 좌 320 → **400**(2026-12-01). 320 에서는 「이름 · 회사」가 거의 늘 잘렸고, 쪽 칩과
 * 상태 칩까지 서면 글자 칸이 100px 남짓이었다. 칩은 고정 폭이고 **글자 칸만** 줄어든다.
 */
/**
 * 어두운 바탕 위에 서는 작은 단추 — 합치기 셋이 쓴다.
 * 누를 수 없을 때는 **자리는 그대로** 두고 흐려 둔다(무엇이 있었는지 보여야 한다).
 */
const faceBtn = (on: boolean): React.CSSProperties => ({
  height: 26, padding: '0 10px', borderRadius: R.pill, fontSize: 12, fontWeight: LABEL_WEIGHT,
  fontFamily: 'inherit', whiteSpace: 'nowrap',
  border: `1px solid ${on ? CARD_BG : 'rgba(255,255,255,0.25)'}`,
  background: 'transparent', color: CARD_BG, opacity: on ? 1 : 0.4,
  cursor: on ? 'pointer' : 'not-allowed',
})

const LEFT_W = 400
const RIGHT_W = 520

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
  width: '100%', height: 32, padding: '0 9px', boxSizing: 'border-box',
  border: `1px solid ${auto ? BLUE_BORDER : BORDER}`, borderRadius: R.icon,
  background: auto ? BLUE_TINT : CARD_BG, fontSize: 12, color: TEXT,
  outline: 'none', fontFamily: 'inherit',
})

/** 아직 읽지 않은 쪽. 읽히면 ReviewState 로 바뀐다. */
type RowState = ReviewState | 'reading'

/** 한 쪽. */
type Row = {
  page: number
  state: RowState
  /** 담지 못한 까닭 — 실패한 줄이 무엇을 할지 말해 주려고 들고 있는다(2026-12-03). */
  reason: string | null
  cardId: number | null
  /** 합쳐 들어간 명함의 쪽. 비면 홀로 선 면이다. */
  mergedIntoPage: number | null
  /** 그 면이 **스스로** 읽은 값 — 분리하면 이리로 돌아간다. */
  raw: FaceRaw
  /** 지금 보이는 값(원본 + 뒷면이 채운 빈 칸, 그리고 사람이 고친 것). */
  form: Record<string, string>
  /** 사진에서 읽어 채운 칸 — 파랗게 칠한다. */
  auto: Set<string>
  /**
   * **중복인 그 명함** — 이름과 등록일 (2026-12-03). 중복은 「같은 주인 안에서만」
   * 이므로 「내 명함첩에 이미 있음」이라고 말할 수 있다. 주인을 바꾸면 다시 센다.
   */
  dupName?: string | null
  dupAt?: string | null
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
  /** 기존 고객사 이름 — 회사 칸의 「기존: ○○」 제안이 본다. */
  const parents = useParents(true)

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
  const [readDone, setReadDone] = useState(() => (session?.pages ?? []).filter(p => p.read).length)
  const [reading, setReading] = useState(false)
  /**
   * **요청이 몰려 기다리는 쪽** (2026-12-03) — 쪽 → {몇 번째, 몇 초}.
   * 429·529 는 실패가 아니라 차례다. 아무 표시 없이 멎어 있으면 사람이 멈춘 줄
   * 알고 새로 올리므로 그 줄에 「잠시 대기 중」을 적는다. 기다림이 끝나면 지운다.
   */
  const [waitPages, setWaitPages] = useState<Map<number, { attempt: number; sec: number }>>(new Map())

  /**
   * **명함 주인** — 이 묶음 **전체**에 걸린다(2026-12-01). 한 장씩 고르게 하면 수십 쪽짜리
   * 묶음에서 마흔 번을 고르게 된다. 기본은 나이고, 남을 고르면 등록할 때 한 번 묻는다.
   */
  const { me } = useMe()
  const supabase = useMemo(() => createClient(), [])
  const [people, setPeople] = useState<{ engineer_id: number; name: string; position: string | null }[]>([])
  const [ownerId, setOwnerId] = useState<number | null>(null)
  /**
   * 지금 주인 — **읽기가 보낼 때** 묻는다(2026-12-03). 읽기는 한 번 시작되면 제
   * 클로저로 돌기 때문에 값을 그대로 넘기면 드롭다운을 바꿔도 옛 주인으로 간다.
   */
  const ownerRef = useRef<number | null>(null)
  /** 사람이 「그래도 등록」을 누른 쪽 — 다시 세어도 중복으로 내리지 않는다. */
  const keepAnyway = useRef<Set<number>>(new Set())
  /** 그 칸이 DB 에 있나 — 없으면 고르는 칸을 숨긴다. */
  const [ownerReady, setOwnerReady] = useState<boolean | null>(null)
  useEffect(() => {
    let dead = false
    void (async () => {
      const day = todayKST()
      const [{ data }, { error }] = await Promise.all([
        supabase.from('engineers').select('engineer_id, name, position, resigned_date').order('name'),
        supabase.from('business_cards').select('owner_engineer_id').limit(1),
      ])
      if (dead) return
      setPeople((data ?? [])
        .filter(r => isCurrentlyEmployed(r.resigned_date as string | null, day))
        .map(r => ({ engineer_id: Number(r.engineer_id), name: String(r.name ?? '').trim(), position: (r.position as string | null) ?? null })))
      setOwnerReady(!ownerColumnMissing(error))
    })()
    return () => { dead = true }
  }, [supabase])

  /**
   * ⚠ **쪽 이미지 주소를 그리는 중에 만들지 않는다** (2026-12-03).
   *
   *   전에는 `urlOf(page)` 가 그리기 본문에서 `URL.createObjectURL` 을 부르고 그
   *   결과를 **ref 에 적었다**. 그리기 중에 ref 를 쓰는 일이라,
   *   eslint-plugin-react-hooks 7.1 이 그것을 **오류**로 짚는다(React 가 그 그리기를
   *   버리면 쓰지 않을 주소가 남는다).
   *
   *   이제 **보고 있는 한 쪽만** 주소를 갖는다 — 쪽을 옮기면 앞 주소를 거둔다.
   *   쪽마다 모아 두던 지도(최근 20쪽)는 없앴다: 어차피 한 번에 한 쪽만 보고,
   *   Blob 캐시는 lib/cardImportSession.ts 가 따로 들고 있다.
   */
  /**
   * 보고 있는 쪽의 이미지 — **그때 뽑는다**(2026-12-02). 캐시는 최근 20쪽이고,
   * 넘치면 오래된 것부터 비운다(lib/cardImportSession.ts 의 pageBlob).
   * 원본이 없으면 null — 그때는 글자만 보며 검토한다.
   */
  const [shownBlob, setShownBlob] = useState<Blob | null>(null)
  const blobOf = (page: number): Blob | null => getSession()?.pages.find(p => p.page === page)?.blob ?? null
  const shownPageEarly = face?.at === at ? face.page : rows[at]?.page ?? 0
  const shownBlobEarly = shownBlob ?? blobOf(shownPageEarly)
  /**
   * ⚠ 훅은 **이른 반환보다 위**에 있어야 한다(rules-of-hooks). 이 화면은 아래에서
   *   권한·표 상태로 한 번 빠져나가므로, 주소를 만드는 자리는 여기다.
   */
  const imgSrcEarly = useMemo(() => (shownBlobEarly && shownBlobEarly.type !== 'application/pdf'
    ? URL.createObjectURL(shownBlobEarly) : null), [shownBlobEarly])
  useEffect(() => () => { if (imgSrcEarly) URL.revokeObjectURL(imgSrcEarly) }, [imgSrcEarly])


  /** 대기 줄을 읽어 와 쪽 목록을 세운다(면의 원본과 합침은 session 이 들고 있다). */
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
        page, blob: null, read: true, reason: null, cardId: null,
        mergedIntoPage: null, mergedBy: null, raw: null,
        // 세션이 없는 길(탭을 닫았다 왔다) — 중복 정보도 없다. 주인이 바뀌면 다시 센다.
        dupName: null as string | null, dupAt: null as string | null,
      }))

      /** 그 면이 스스로 읽은 값 — 세션에 있으면 그것, 없으면 대기 줄에서. */
      const rawOf = (page: number): FaceRaw => {
        const kept = pages.find(p => p.page === page)?.raw
        if (kept) return kept
        const d = drafts.get(page) as unknown as Record<string, unknown> | undefined
        const out: FaceRaw = {}
        for (const f of CARD_FIELDS) {
          const v = String(d?.[f] ?? '').trim()
          if (v) out[f] = v
        }
        return out
      }

      setRows(prev => {
        const before = new Map(prev.map(r => [r.page, r]))
        return pages.map(p => {
          const old = before.get(p.page)
          const draft = drafts.get(p.page)
          /**
           * ⚠ **여기 한 줄이 255쪽 버그였다** (2026-12-03).
           *
           *   전에는 이 사다리의 끝이 `: 'approved'` 였다. 읽기 실패의 까닭
           *   (api·parse·rate·too_big…)은 사다리에 없으므로 **읽지도 못한 면이 전부
           *   「승인」으로 세어졌다** — 승인 168 · 대기 46 이 그것이다.
           *   이제 판정은 순수 함수 하나가 하고(lib/cardReview.ts 의 stateForPage),
           *   **모르는 까닭은 「실패」**다. 승인은 까닭이 아예 없을 때뿐이다.
           */
          const state: RowState = stateForPage({
            read: !!p.read,
            hasDraft: !!draft,
            merged: p.mergedIntoPage != null,
            reason: p.reason,
          })
          // 승인·건너뜀은 **이 화면이 한 일**이라 그대로 들고 간다.
          //   「사람 있음으로 바꾸기」로 올린 대기도 같다 — 되읽기가 다시 「없음」으로
          //   내리면 사람이 적던 폼이 그 자리에서 사라진다(2026-12-03, 버그 2).
          // 「그래도 등록」을 누른 중복도 **사람이 한 일**이다 — 다시 읽어도 대기로 둔다.
          const mine = old && (old.state === 'approved' || old.state === 'skipped'
            || (old.state === 'wait' && (state === 'none' || state === 'empty' || state === 'dup')))
          const keep = mine && old ? old.state : state
          /** 실패 줄의 까닭 — 다시 읽어 성공하면 사라진다. */
          const reason = keep === 'failed' ? (p.reason ?? null) : null
          const raw = rawOf(p.page)
          // 면은 **쪽 순서**로 넘긴다 — 「먼저 읽힌 값」이 그 차례를 뜻한다(lib/cardReview.ts).
          const groupPages = [p.page, ...pages.filter(k => k.mergedIntoPage === p.page).map(k => k.page)]
            .sort((a, b) => a - b)
          const form = mergeCardFaces(groupPages.map(rawOf))
          const auto = new Set(Object.keys(form))
          return {
            page: p.page, state: keep, reason, cardId: ownCardId(p, draft),
            dupName: p.dupName ?? null, dupAt: p.dupAt ?? null,
            mergedIntoPage: p.mergedIntoPage, raw,
            // 사람이 고치던 값은 **덮지 않는다** — 읽는 동안 목록을 자꾸 다시 읽기 때문이다.
            form: old ? { ...form, ...pickEdited(old) } : form,
            auto,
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
   * **이 화면에서는 무활동 타이머를 멈춘다** (2026-12-03).
   *
   * 500쪽을 읽는 데 30분 전후가 걸리고(lib/cardReview.ts), 그 뒤 수백 장을 검토하는
   * 동안에도 쪽 이미지를 한참 들여다보다 한 번 누르는 일이 이어진다. 그 사이에
   * 로그아웃되면 **검토 상태가 통째로 사라진다** — 쪽 이미지는 메모리뿐이고
   * 합치기·버리기는 이 탭에만 있다. 다른 화면에서 30분을 쉬는 것과 값이 다르다.
   *
   * 나가면 그 자리에서 다시 돈다(돌려주는 함수가 푼다).
   */
  useEffect(() => holdIdleTimer('cards-review'), [])

  /**
   * **읽기** — 아직 읽지 않은 쪽이 있으면 이 화면이 읽는다. 한 면이 끝날 때마다
   * 그 면의 원본을 세션에 적고, **합칠 만한 면이면 제안**한다(C-8·C-9).
   */
  /**
   * 읽기를 한 번만 걸어 두는 깃발. **「이어서 읽기」가 이것을 푼다**(2026-12-02) —
   * 500쪽은 30분 전후라 중간에 멈추고 다시 거는 길이 있어야 한다.
   */
  const started = useRef(false)
  /** 읽기를 거는 횟수 — 이 값이 바뀌면 아래 효과가 다시 돈다(이어서 읽기). */
  const [runAt, setRunAt] = useState(0)
  useEffect(() => {
    const live = getSession()
    if (!live || started.current) return
    // 멈춰 둔 묶음은 사람이 「이어서 읽기」를 누를 때까지 가만히 둔다.
    if (live.paused) return
    /**
     * 아직 읽지 않은 쪽 — **이미지가 손에 있는지는 보지 않는다**(2026-12-02).
     * 쪽은 보낼 때 뽑으므로, 뽑는 법(piece)만 있으면 읽을 수 있다. 탭을 닫았다
     * 돌아오면 그 법도 없다 — 그때는 읽을 쪽이 0이고 아래 안내가 선다.
     */
    const todo = live.pages.filter(p => !p.read && (p.piece || p.blob))
    if (todo.length === 0) return
    started.current = true
    setReading(true)
    void (async () => {
      /** 바로 앞의 **홀로 선 면** — 제안은 그 면에만 붙인다. */
      let prevPage: number | null = null
      let prevRaw: FaceRaw = {}
      await readCardPages({
        // 뽑는 법을 그대로 넘긴다 — 파일은 보낼 때 하나씩 만들어진다.
        pieces: todo.map(p => p.piece ?? { file: p.blob as File, label: `${p.page + 1}쪽` }),
        pageFrom: todo[0].page,
        division: live.division,
        batchId: live.batchId,
        // 중복은 **이 주인의 명함첩 안에서만** 본다. 읽는 중에 드롭다운을 바꿀 수
        //   있으므로 값이 아니라 **묻는 함수**를 넘긴다(보낼 때 지금 값을 읽는다).
        ownerId: () => ownerRef.current,
        onUsage: (i, o) => addUsage(i, o),
        /**
         * 기다리기 시작했다 / 기다림을 다 썼다. `pageBase` 는 그 요청의 첫 쪽이고,
         * 지금 화면은 한 요청에 한 쪽이므로(FACES_PER_REQUEST = 1) 곧 그 쪽이다.
         */
        onWait: w => setWaitPages(prev => {
          const next = new Map(prev)
          if (w.gaveUp || w.waitMs <= 0) next.delete(w.pageBase)
          else next.set(w.pageBase, { attempt: w.attempt, sec: Math.round(w.waitMs / 1000) })
          return next
        }),
        // 멈춤은 **묶음 사이**에서만 본다 — 보낸 요청은 끝까지 간다(이미 담겼다).
        shouldStop: () => getSession()?.paused === true,
        onPage: r => {
          const raw = r.fields ?? {}
          markPageRead(r.page, { reason: r.reason, cardId: r.cardId, raw, dupName: r.dupName, dupAt: r.dupAt })
          // 읽혔으니 그 쪽은 더 기다리지 않는다.
          setWaitPages(prev => {
            if (!prev.has(r.page)) return prev
            const next = new Map(prev)
            next.delete(r.page)
            return next
          })
          // 서버가 합쳤으면 그대로 받고(ocr), 아니면 두 규칙으로 제안한다.
          if (r.mergedIntoPage != null) {
            setMerge(r.page, r.mergedIntoPage, 'ocr')
          } else if (prevPage != null && (suggestMerge(prevRaw, raw) || suggestBackBetween(prevRaw, raw))) {
            /**
             * **사람이 있는 쪽이 주인**이다 (2026-12-01).
             *
             * 앞 면이 사람 없는 면이면 그쪽을 이 줄의 뒷면으로 끌어온다 — 그러지 않으면
             * 사람 있는 줄이 사람 없는 줄에 묻혀 목록에서 사라진다(명함첩에 거꾸로 꽂힌 건).
             */
            if (isFaceless(prevRaw) && !isFaceless(raw)) {
              setMerge(prevPage, r.page, 'suggest')
              prevPage = r.page
              prevRaw = raw
            } else {
              setMerge(r.page, prevPage, 'suggest')
            }
          } else {
            prevPage = r.page
            prevRaw = raw
          }
          setReadDone(d => d + 1)
          void load()
        },
      })
      setReading(false)
      // 다시 걸 수 있게 깃발을 푼다 — 멈춰서 끝났으면 「이어서 읽기」가 이어 간다.
      started.current = false
      void load()
    })()
  }, [load, runAt])

  /** 멈추기 — 보낸 요청은 끝까지 가고, 다음 쪽부터 서지 않는다. */
  const pauseRead = () => { setPaused(true); setReading(false) }
  /** 이어서 읽기 — 멈춤을 풀고 효과를 다시 건다. */
  const resumeRead = () => { setPaused(false); setRunAt(n => n + 1) }
  /** 아직 안 읽었는데 **뽑을 법도 없는** 쪽 — 탭을 닫았다 돌아온 경우다. */
  const lostPages = useMemo(
    () => (session?.pages ?? []).filter(p => !p.read && !p.piece && !p.blob).length,
    [session],
  )

  const cur = rows[at]
  /**
   * 지금 고른 **상태 칩** — null 이면 전부 (2026-12-03, V3).
   * 259쪽에서 실패가 106장 나왔을 때 그 106장을 찾는 길이 없었다. 숫자를 누를 수
   * 있게 하면 그 수가 곧 길이 된다.
   */
  const [chip, setChip] = useState<ChipState | null>(null)
  /** 합쳐진 면을 뺀 줄 — 집계는 **칩과 무관하게** 이것으로 센다. */
  const standing = useMemo(
    () => rows.map((r, i) => ({ r, i })).filter(({ r }) => r.mergedIntoPage == null),
    [rows],
  )
  /** 목록에 **보이는 줄** — 칩이 걸러 낸다. */
  const visible = useMemo(
    () => standing.filter(({ r }) => matchesChip(r.state, chip)),
    [standing, chip],
  )
  const groupOf = useCallback(
    (page: number) => rows.filter(r => r.mergedIntoPage === page).map(r => r.page).sort((a, b) => a - b),
    [rows],
  )

  /**
   * 집계 — **칩과 무관하다**(standing 으로 센다). 칩을 눌러 목록이 줄어도 숫자는
   * 그대로여야 한다. 그러지 않으면 칩을 누른 순간 그 칩의 수가 전체가 된다.
   */
  const tally = useMemo(
    () => tallyOf(standing.map(({ r }) => (r.state === 'reading' ? 'wait' : r.state))),
    [standing],
  )
  /**
   * ── **주인을 바꾸면 중복을 다시 센다** (2026-12-03) ───────────────────────
   *
   *   중복은 「같은 주인 안에서만」이다. 그러니 드롭다운을 바꾸는 순간 판정이
   *   달라진다 — 권재원의 명함첩에 있던 사람이 박반도의 명함첩에는 없을 수 있다.
   *   읽기를 다시 돌리지 않는다(돈이 든다) — 들고 있는 **열쇠만**(휴대폰·이메일)
   *   보내 다시 묻는다(/api/cards/import 의 dup_check).
   *
   *   양쪽으로 움직인다: 새 주인이 가졌으면 대기 → 중복, 안 가졌으면 중복 → 대기.
   *   「그래도 등록」을 누른 쪽은 건드리지 않는다(keepAnyway).
   */
  useEffect(() => {
    ownerRef.current = ownerId ?? me?.engineer_id ?? null
  }, [ownerId, me?.engineer_id])
  useEffect(() => {
    const owner = ownerId ?? me?.engineer_id ?? null
    if (!owner || !batchId || loading) return
    const people = standing
      .filter(({ r }) => needsDupRecheck(r.state) && !keepAnyway.current.has(r.page))
      .map(({ r }) => ({ page: r.page, mobile: r.form.mobile ?? null, email: r.form.email ?? null }))
      .filter(p => String(p.mobile ?? "").trim() || String(p.email ?? "").trim())
    if (people.length === 0) return
    let dead = false
    void (async () => {
      const res = await fetch('/api/cards/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'dup_check', owner_engineer_id: owner, people }),
      }).catch(() => null)
      if (!res || dead) return
      const json = await res.json().catch(() => null) as {
        ok?: boolean
        hits?: { page: number; card_id: number; name: string | null; registered_at: string | null }[]
      } | null
      if (!json?.ok || dead) return
      const hit = new Map((json.hits ?? []).map(h => [h.page, h]))
      const asked = new Set(people.map(p => p.page))
      setRows(prev => prev.map(r => {
        if (!asked.has(r.page)) return r
        const h = hit.get(r.page)
        if (h) return { ...r, state: 'dup', cardId: null, dupName: h.name, dupAt: h.registered_at }
        return r.state === 'dup' ? { ...r, state: 'wait', dupName: null, dupAt: null } : r
      }))
    })()
    return () => { dead = true }
    // 주인이 바뀔 때만 다시 센다 — rows 가 바뀔 때마다 묻지 않는다(읽는 중에는 매 쪽이다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerId, me?.engineer_id, batchId, loading])

  /** 「그래도 등록」 — 중복이어도 한 장 더 남긴다. 그 결정은 다시 뒤집히지 않는다. */
  const keepDupAnyway = useCallback(() => {
    const row = rows[at]
    if (!row || row.state !== 'dup') return
    keepAnyway.current.add(row.page)
    setRows(prev => prev.map((r, i) => (i === at ? { ...r, state: 'wait' } : r)))
  }, [rows, at])

  const mergedCount = rows.length - standing.length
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
      for (let i = prev + 1; i < rows.length; i++) if (rows[i].state === 'wait' && rows[i].mergedIntoPage == null) return i
      for (let i = 0; i < rows.length; i++) if (rows[i].state === 'wait' && rows[i].mergedIntoPage == null) return i
      return Math.min(prev + 1, rows.length - 1)
    })
  }, [rows])

  /**
   * 승인 — 보이는 값 그대로 올린다(이미 앞면 + 뒷면의 빈 칸 채움이다).
   *
   * 떼어 낸 면은 제 draft 줄이 없을 수 있다(읽을 때 합쳐졌던 면) — 그때는 먼저 세운다.
   * 합친 면의 draft 는 지운다. 한 사람이 두 줄로 남지 않게.
   */
  const approve = useCallback(async () => {
    const row = rows[at]
    if (!row || row.state !== 'wait' || busy) return
    setBusy(true)
    try {
      let cardId = row.cardId
      if (cardId == null) {
        const made = await fetch('/api/cards/import', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            action: 'create_draft', import_batch_id: batchId, import_page: row.page, patch: row.form,
            // 사업부는 **주인의 팀**을 따른다 — 서버가 그 사람의 팀을 읽어 정한다
            //   (lib/cardRegistrar.ts). 보낸 값이 그대로 들어가는 것이 아니다.
            owner_engineer_id: ownerId ?? me?.engineer_id ?? null,
          }),
        })
        const got = await made.json() as { ok?: boolean; card_id?: number; error?: string }
        if (!got?.ok || !got.card_id) { toast.error(got?.error ?? '그 면을 세우지 못했습니다'); return }
        cardId = got.card_id
      }
      const res = await fetch('/api/cards/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'approve', card_id: cardId, patch: row.form }),
      })
      const json = await res.json() as { ok?: boolean; error?: string }
      if (!json?.ok) { toast.error(json?.error ?? '등록하지 못했습니다'); return }

      const kids = rows.filter(r => r.mergedIntoPage === row.page && r.cardId)
      for (const k of kids) {
        await fetch('/api/cards/import', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'skip', card_id: k.cardId }),
        })
      }
      const kidPages = new Set(kids.map(k => k.page))
      setRows(prev => prev.map((r, i) => (
        i === at ? { ...r, state: 'approved', cardId }
          : kidPages.has(r.page) ? { ...r, cardId: null } : r
      )))
      goNext()
    } finally {
      setBusy(false)
    }
  }, [rows, at, busy, toast, goNext, batchId, ownerId, me?.engineer_id])

  /**
   * **이 한 장을 버린다** (2026-12-01) — 등록에서 빼고 다음 장으로 간다.
   *
   * 묻지 않는다. 지우는 것이 아니라 **등록하지 않기로 표시하는 것**이라, 좌 목록에서
   * 그 줄을 다시 눌러 되살릴 수 있다. 서버에는 아무것도 보내지 않는다 — 그 draft 는
   * 그대로 남아 다음에 다시 볼 수 있다(묶음을 통째로 버리는 길은 하단 링크다).
   *
   * ⚠ **대기만 버릴 수 있던 것을 고쳤다** (2026-12-03, 버그 1). 사람 없는 면에서 단추가
   *   눌리는데 아무 일도 일어나지 않았다 — 버릴 수 있는 상태는 canDiscard 가 가린다.
   */
  const discardOne = useCallback(() => {
    const row = rows[at]
    if (!row || !canDiscard(row.state, row.mergedIntoPage != null)) return
    setRows(prev => prev.map((r, i) => (i === at ? { ...r, state: 'skipped' } : r)))
    goNext()
  }, [rows, at, goNext])

  /**
   * **사람 있음으로 바꾼다** (2026-12-03, 버그 2) — 읽기가 「사람 없는 면」으로 잘못
   * 가린 쪽에서 사람이 그 판정을 뒤집는다. 읽힌 값(회사명 따위)은 그대로 들고 간다.
   */
  const makePerson = useCallback(() => {
    const row = rows[at]
    if (!row || !canMakePerson(row.state)) return
    setRows(prev => prev.map((r, i) => (i === at ? { ...r, state: 'wait' } : r)))
  }, [rows, at])

  /**
   * **다시 읽기** — 읽지 못한 쪽을 그 자리에서 다시 읽는다 (2026-12-03).
   *
   * 그 쪽을 「아직 안 읽은 것」으로 되돌리고 읽기 효과를 다시 건다. 쪽을 뽑는 법
   * (piece)이 세션에 남아 있어야 한다 — 탭을 닫았다 돌아오면 그 법이 없고, 그때는
   * 단추가 눌리지 않는다(파일을 다시 올려야 한다).
   */
  const retryPages = useCallback((pages: readonly number[]) => {
    const live = getSession()
    if (!live || pages.length === 0) return
    const can = new Set(pages.filter(pg => {
      const row = live.pages.find(x => x.page === pg)
      return !!(row && (row.piece || row.blob))
    }))
    if (can.size === 0) { toast.error(LOST_SOURCE_NOTE); return }
    // 세션의 그 쪽들을 **안 읽은 상태**로 — 읽기 효과의 todo 가 그것을 집는다.
    for (const pg of can) markPageUnread(pg)
    setRows(prev => prev.map(r => (
      can.has(r.page) ? { ...r, state: 'reading', reason: null } : r
    )))
    // 읽기를 다시 건다(「이어서 읽기」와 같은 길).
    started.current = false
    setPaused(false)
    setRunAt(n => n + 1)
  }, [toast])

  /** 지금 줄만 다시 읽는다. */
  const retryOne = useCallback(() => {
    const row = rows[at]
    if (!row || row.state !== 'failed') return
    retryPages([row.page])
  }, [rows, at, retryPages])

  /** 실패한 줄 전부 다시 읽는다. */
  const retryAllFailed = useCallback(() => {
    retryPages(rows.filter(r => r.state === 'failed').map(r => r.page))
  }, [rows, retryPages])

  /**
   * **승인 취소** — 승인한 면을 다시 대기로 (2026-12-03).
   * 서버가 그 줄의 status 를 draft 로 돌린다(값은 그대로 둔다).
   */
  const unapproveOne = useCallback(async () => {
    const row = rows[at]
    if (!row || row.state !== 'approved' || !row.cardId || busy) return
    setBusy(true)
    try {
      const res = await fetch('/api/cards/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'unapprove', card_id: row.cardId, import_batch_id: batchId }),
      })
      const json = await res.json() as { ok?: boolean; error?: string }
      if (!json?.ok) { toast.error(json?.error ?? '되돌리지 못했습니다'); return }
      setRows(prev => prev.map((r, i) => (i === at ? { ...r, state: 'wait' } : r)))
      toast.success('대기로 되돌렸습니다')
    } finally {
      setBusy(false)
    }
  }, [rows, at, busy, batchId, toast])

  /** 이 묶음에서 승인한 것 **전부** 되돌린다 — 한 번 묻는다. */
  const unapproveAll = useCallback(async () => {
    if (busy || tally.approved === 0) return
    const yes = await confirm({
      title: '승인을 되돌릴까요?',
      message: unapproveAllQuestion(tally.approved),
      confirmText: '되돌리기', cancelText: '그만두기', variant: 'danger',
    })
    if (!yes) return
    setBusy(true)
    try {
      const res = await fetch('/api/cards/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'unapprove_all', import_batch_id: batchId }),
      })
      const json = await res.json() as { ok?: boolean; reverted?: number; error?: string }
      if (!json?.ok) { toast.error(json?.error ?? '되돌리지 못했습니다'); return }
      setRows(prev => prev.map(r => (r.state === 'approved' ? { ...r, state: 'wait' } : r)))
      toast.success(`${json.reverted ?? 0}건을 대기로 되돌렸습니다`)
    } finally {
      setBusy(false)
    }
  }, [busy, tally.approved, batchId, toast, confirm])

  /** 되살린다 — 버린 줄을 다시 대기로. */
  const restoreOne = useCallback(() => {
    const row = rows[at]
    if (!row || row.state !== 'skipped') return
    setRows(prev => prev.map((r, i) => (i === at ? { ...r, state: 'wait' } : r)))
  }, [rows, at])

  /**
   * ── **대기 전부 승인** — 100건씩 묶어 보낸다 (2026-12-03) ─────────────────
   *
   * ── 무엇이 틀어져 있었나 ──────────────────────────────────────────────────
   *   ⓐ 묶음 경로(`approve_all` 에 묶음 id 만)는 **DB 의 draft 줄만** 승인한다. 그런데
   *     「사람 있음으로 바꾸기」·「합침 풀기」로 올라온 대기는 **제 draft 줄이 없다** —
   *     그 줄은 영원히 승인되지 않는데, 화면은 `wait → approved` 를 **전부** 찍어
   *     빠진 것조차 보이지 않았다.
   *   ⓑ 버린 줄이 하나라도 있으면 한 줄씩 보내는 길로 갔고, 그 길의 필터에 `r.cardId`
   *     가 있어 같은 줄들이 **조용히 빠졌다**. 400쪽 묶음에서 4건이 대기로 남은 자리다.
   *   ⓒ 진행 표시가 없고, `busy` 는 닫힌 값이라 같은 틱의 두 번째 클릭이 통과했다.
   *
   * ── 이제 길이 하나다 ──────────────────────────────────────────────────────
   *   ① 누른 **그때의 대기**를 센다(읽는 중은 들지 않는다 — 담기지도 않았다).
   *   ② draft 줄이 없는 면은 **먼저 세운다**(create_draft).
   *   ③ 번호를 100개씩 묶어 보낸다 — 진행이 묶음마다 올라간다.
   *   ④ **승인된 쪽만** 찍는다. 실패한 쪽은 대기로 남고 창 안에서 다시 시도한다.
   */
  const [progress, setProgress] = useState<Progress | null>(null)
  /** 두 번 눌려도 한 번만 간다 — `busy` 는 닫힌 값이라 같은 틱을 못 막는다. */
  const runningRef = useRef(false)

  /** 그 면의 draft 줄을 세운다(없을 때만). 못 세우면 null. */
  const makeDraft = useCallback(async (row: Row): Promise<number | null> => {
    const res = await fetch('/api/cards/import', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'create_draft', import_batch_id: batchId, import_page: row.page, patch: row.form,
        owner_engineer_id: ownerId ?? me?.engineer_id ?? null,
      }),
    })
    const got = await res.json().catch(() => null) as { ok?: boolean; card_id?: number } | null
    return got?.ok && got.card_id ? Number(got.card_id) : null
  }, [batchId, ownerId, me?.engineer_id])

  /** 고른 줄들을 승인한다 — 진행 창을 띄우고 100건씩 보낸다. */
  const runApprove = useCallback(async (targets: readonly Row[]) => {
    const total = targets.length
    setProgress({ kind: 'approve', done: 0, total, failed: 0, finished: false, retryPages: [] })
    const pageOf = new Map<number, number>()
    const failedPages: number[] = []
    let done = 0
    const bump = () => setProgress(p => (p ? { ...p, done, failed: failedPages.length } : p))

    // ② draft 줄이 없는 면을 먼저 세운다.
    for (const r of targets) {
      const id = r.cardId ?? await makeDraft(r)
      if (id == null) { failedPages.push(r.page); bump(); continue }
      pageOf.set(id, r.page)
    }

    // ③ 100건씩. 같은 번호를 두 번 보내도 결과가 같다(라우트가 draft 만 고른다).
    const okPages = new Set<number>()
    for (const chunk of chunkIds([...pageOf.keys()])) {
      const res = await fetch('/api/cards/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'approve_all', import_batch_id: batchId, card_ids: chunk }),
      })
      const json = await res.json().catch(() => null) as
        { ok?: boolean; approved?: number; already?: number; error?: string } | null
      if (json?.ok) {
        // 이미 승인돼 있던 것도 **끝난 것**이다(두 번 눌렀을 때 숫자가 줄지 않게).
        done += Number(json.approved ?? 0) + Number(json.already ?? 0)
        for (const id of chunk) { const pg = pageOf.get(id); if (pg != null) okPages.add(pg) }
      } else {
        for (const id of chunk) { const pg = pageOf.get(id); if (pg != null) failedPages.push(pg) }
        if (json?.error) toast.error(json.error)
      }
      bump()
    }

    // ④ **승인된 쪽만** 찍는다. 번호도 함께 들려 둔다(승인 취소가 그 번호를 쓴다).
    const idOf = new Map<number, number>()
    for (const [id, pg] of pageOf) idOf.set(pg, id)
    setRows(prev => prev.map(r => (okPages.has(r.page)
      ? { ...r, state: 'approved', cardId: idOf.get(r.page) ?? r.cardId }
      : r)))
    setProgress({
      kind: 'approve', done, total, failed: failedPages.length, finished: true, retryPages: failedPages,
    })
    return failedPages
  }, [batchId, makeDraft, toast])

  const approveAll = useCallback(async (only?: readonly number[]) => {
    if (runningRef.current) return
    const pick = only ? new Set(only) : null
    const targets = rows.filter(r => (
      r.state === 'wait' && r.mergedIntoPage == null && (pick == null || pick.has(r.page))
    ))
    if (targets.length === 0) return
    // 읽는 중인 쪽은 아직 담기지도 않았다 — 승인할 줄이 없다. 한 줄 알리고 대기분만 간다.
    if (!only) {
      const left = standing.filter(({ r }) => r.state === 'reading').length
      if (left > 0) toast.error(stillReadingNote(left))
    }
    runningRef.current = true
    setBusy(true)
    try {
      const failed = await runApprove(targets)
      // 실패가 없으면 창이 스스로 닫힌다 — 「N건 승인」을 잠깐 보여 준 뒤다.
      if (failed.length === 0) window.setTimeout(() => setProgress(null), 900)
    } finally {
      runningRef.current = false
      setBusy(false)
    }
  }, [rows, standing, runApprove, toast])

  /**
   * 두 줄을 **한 명함으로** 묶는다 — 이웃끼리만(떨어진 두 쪽은 잇지 않는다).
   * childIndex 가 뒷면이 되고 parentIndex 가 주인이다.
   *
   * ⚠ **사람이 있는 면이 늘 주인**이다 (2026-12-03, 버그 3). 사람 없는 줄에 사람 있는
   *   줄을 밀어 넣으면 결과가 「사람 없는 면 · 없음」이 되어 그 사람이 목록에서
   *   사라졌다. 사람이 어느 쪽을 눌렀든 shouldSwapOwner 가 방향을 바로잡는다.
   */
  const joinRows = useCallback((childIndex: number, parentIndex: number) => {
    const childRow = rows[childIndex]
    const parentRow = rows[parentIndex]
    if (!childRow || !parentRow || childRow.page === parentRow.page) return
    const swap = shouldSwapOwner(childRow.raw, parentRow.raw)
    const page = swap ? parentRow.page : childRow.page
    const parent = swap ? childRow.page : parentRow.page
    setMerge(page, parent, 'user')
    setRows(prev => {
      const faces = prev
        .filter(r => r.mergedIntoPage === parent || r.page === page || r.page === parent)
        .sort((a, b) => a.page - b.page)
        .map(r => r.raw)
      return prev.map(r => {
        if (r.page === page) return { ...r, mergedIntoPage: parent }
        if (r.page !== parent) return r
        // 손으로 고친 칸은 **덮지 않는다**(3절 3-2) — 되돌리려면 「원본으로」를 누른다.
        const form = { ...mergeCardFaces(faces), ...pickEdited(r) }
        // 사람 없던 줄이 주인이 됐다면(둘 다 사람이 없던 경우) 사람이 들어온 만큼 대기로.
        return { ...r, form, auto: autoOf(form, r), state: stateAfterMerge(r.state, form) }
      })
    })
    setAt(swap ? childIndex : parentIndex)
  }, [rows])

  /**
   * 지금 줄에서 **무엇을 할 수 있나** (2026-12-01).
   *
   * 방향은 이제 **사람이 고른다** — 가운데 아래에 단추 셋이 늘 서 있다. 규칙으로 하나를
   * 골라 주던 길(mergeWay)은 걷었다: 「없음」 줄에서도 아래와 합칠 수 있어야 하고,
   * 무엇이 될지는 누르기 전에 보여야 한다.
   *
   *   up    위 줄과 합친다(이 줄이 그 명함의 뒷면이 된다)
   *   down  아래 줄과 합친다
   *   split 이 줄의 묶음을 푼다
   */
  const mergeAbility = useMemo(() => {
    const row = rows[at]
    if (!row || row.state === 'reading') return { up: false, down: false, split: false }
    // 이미 다른 줄에 합쳐진 줄이면 **푸는 일만** 할 수 있다.
    if (row.mergedIntoPage != null) return { up: false, down: false, split: true }
    const spot = visible.findIndex(v => v.i === at)
    const hasGroup = rows.some(r => r.mergedIntoPage === row.page)
    return {
      up: spot > 0,
      down: spot >= 0 && spot < visible.length - 1,
      split: hasGroup,
    }
  }, [rows, at, visible])

  /** 위·아래 줄과 합친다 — 이 줄이 그 명함의 **뒷면**이 된다. */
  const mergeToward = useCallback((dir: -1 | 1) => {
    const spot = visible.findIndex(v => v.i === at)
    if (spot < 0) return
    const other = visible[spot + dir]
    if (!other) return
    joinRows(visible[spot].i, other.i)
  }, [visible, at, joinRows])

  /**
   * 쪽 칩을 누르면 **분리**한다 — 읽을 때 합쳐진 면도 똑같이 풀린다.
   * 두 줄 모두 제 원본으로 돌아가되, **손으로 고친 칸은 그대로 남는다**(3절 3-2).
   */
  const split = (page: number) => {
    const child = rows.find(r => r.page === page)
    if (!child || child.mergedIntoPage == null) return
    const parent = child.mergedIntoPage
    setMerge(page, null, null)
    setRows(prev => prev.map(r => {
      if (r.page === page) {
        // 떼어 낸 면도 **제 칸에** 놓는다(로마자뿐인 이름은 영문 이름으로).
        //   손으로 고친 칸은 덮지 않는다(3절 3-2).
        const form = { ...placeFace(r.raw), ...pickEdited(r) }
        return { ...r, mergedIntoPage: null, state: r.state === 'merged' ? 'wait' : r.state, form, auto: autoOf(form, r) }
      }
      if (r.page !== parent) return r
      const faces = prev
        .filter(k => (k.mergedIntoPage === parent && k.page !== page) || k.page === parent)
        .sort((a, b) => a.page - b.page)
        .map(k => k.raw)
      const form = { ...mergeCardFaces(faces), ...pickEdited(r) }
      return { ...r, form, auto: autoOf(form, r) }
    }))
  }

  /**
   * **「원본으로」** — 그 줄의 손댄 값을 전부 버리고 읽힌 값으로 되돌린다 (3절 3-2).
   * 합쳐진 줄이면 그 묶음의 면들을 다시 합친 값이다(지금 보이는 것과 같은 규칙).
   */
  const resetRow = (page: number) => {
    setRows(prev => prev.map(r => {
      if (r.page !== page) return r
      const faces = prev
        .filter(k => k.mergedIntoPage === page || k.page === page)
        .sort((a, b) => a.page - b.page)
        .map(k => k.raw)
      const form = faces.length > 1 ? mergeCardFaces(faces) : placeFace(r.raw)
      return { ...r, form, auto: new Set(Object.keys(form)) }
    }))
  }

  /** 지금 줄에 **손댄 칸**이 있나 — 「원본으로」가 그때만 눌린다(3절 3-2). */
  const hasEdits = useMemo(() => {
    const row = rows[at]
    return !!row && Object.keys(pickEdited(row)).length > 0
  }, [rows, at])

  /** Enter = 승인, M = 위에 합치기, ←/→ = 이동. 글자를 치는 중에는 Enter 만 듣는다. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const typing = el != null && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
      if (e.key === 'Enter') { e.preventDefault(); void approve(); return }
      if (typing) return
      // M = 위와 합치기 · Shift+M = 아래와 합치기(2026-12-01).
      if (e.key === 'm' || e.key === 'M' || e.key === 'ㅡ') {
        e.preventDefault()
        mergeToward(e.shiftKey ? 1 : -1)
        return
      }
      // Delete — 이 한 장을 버린다(되살릴 수 있어 묻지 않는다).
      if (e.key === 'Delete') { e.preventDefault(); discardOne(); return }
      if (e.key === 'ArrowLeft') { e.preventDefault(); setAt(p => Math.max(0, p - 1)) }
      if (e.key === 'ArrowRight') { e.preventDefault(); setAt(p => Math.min(rows.length - 1, p + 1)) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [approve, mergeToward, discardOne, visible, at, rows.length])

  /**
   * 보고 있는 쪽 — 이 값으로 이미지를 뽑는다. **이른 return 앞**에 두어야 한다
   * (훅은 render 마다 같은 차례로 불려야 한다).
   */
  const viewPage = face?.at === at ? face.page : rows[at]?.page ?? 0
  // 보고 있는 쪽이 바뀌면 그 쪽 이미지를 뽑는다(캐시에 있으면 그대로 온다).
  useEffect(() => {
    let dead = false
    void pageBlob(viewPage).then(b => { if (!dead) setShownBlob(b) })
    return () => { dead = true }
  }, [viewPage])

  /**
   * **떠난다** (2026-12-03, V3).
   *
   * ── 무엇이 바뀌었나 ───────────────────────────────────────────────────
   *   「이어서」를 걷었다. 전에는 떠나도 draft 가 남아 다음에 이어 볼 수 있었는데,
   *   그 길이 **쌓이기만 했다** — 등록하지 않은 draft 가 묶음마다 남고 명함첩
   *   어디에도 보이지 않으니 아무도 치우지 않는다. 이제 **떠나면 사라진다.**
   *
   *   사라지는 것을 말하지 않고 사라지게 두지는 않는다 — 검토 중인 줄이 있으면
   *   한 번 묻는다(ask). 등록을 끝낸 뒤에는 묻지 않는다(그때 이미 물었다).
   *
   * @param opts.ask   검토 중인 줄이 있으면 묻는다(기본 묻는다)
   * @param opts.purge 그 묶음의 draft 를 지운다(기본 지운다)
   */
  const leave = useCallback(async (opts: { ask?: boolean; purge?: boolean } = {}) => {
    const ask = opts.ask ?? true
    const purge = opts.purge ?? true
    /** 사라질 줄 — 아직 등록하지 않은 것들(대기 + 읽는 중). */
    const pending = tally.wait
    if (ask && pending > 0) {
      const yes = await confirm({
        title: '검토를 끝낼까요?',
        message: leaveQuestion(pending),
        confirmText: LEAVE_CONFIRM_LABEL, cancelText: LEAVE_CANCEL_LABEL,
        variant: 'danger',
      })
      if (!yes) return
    }
    // 떠나는 길은 **반드시 간다** — 지우지 못해도 화면은 옮긴다.
    if (purge && batchId) {
      try {
        leavingRef.current = true
        await fetch('/api/cards/import', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'discard', import_batch_id: batchId }),
        })
      } catch (e) {
        console.warn('[cards/import] 떠나며 검토 대기를 지우지 못했다', e)
      }
    }
    clearSession()
    router.push('/cards')
  }, [batchId, confirm, router, tally.wait])

  /**
   * 탭을 닫거나 새로고침할 때 — 브라우저가 **제 글자로** 묻는다(우리 글자를 넣을 수
   * 없다. 2017년부터 브라우저가 거절한다). 검토 중인 줄이 있을 때만 건다.
   *
   * ⚠ 그때는 draft 를 지울 수 없다 — 떠나는 중의 fetch 는 끝까지 가지 않는다.
   *   남은 줄은 `db/cards_draft_cleanup_20261203.sql` 이 치운다.
   */
  const leavingRef = useRef(false)
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (leavingRef.current || tally.wait === 0) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBefore)
    return () => window.removeEventListener('beforeunload', onBefore)
  }, [tally.wait])

  /**
   * 등록 — 승인한 것은 이미 명함첩에 있다. 대기가 남았으면 **한 번만** 묻는다.
   *
   * 주인이 나와 다르면 **그때 한 번 더** 묻고(대리 등록), 이 묶음의 줄을 그 사람 것으로
   * 옮긴다. 담은 사람은 그대로 남는다 — 둘은 다른 것을 센다.
   */
  const register = async () => {
    // ⚠ 전에는 **아무 잠금이 없었다** — 두 번 누르면 주인 옮기기와 떠나기가 두 벌 갔다.
    if (runningRef.current) return
    if (tally.wait > 0) {
      const ok = await confirm({
        title: '등록을 끝낼까요?',
        message: registerQuestion(tally.wait),
        confirmText: '계속', cancelText: '더 검토하기',
      })
      if (!ok) return
    }
    const meId = Number(me?.engineer_id ?? 0)
    if (ownerId != null && ownerId !== meId) {
      const who = personLabel(people.find(pp => pp.engineer_id === ownerId))
      const yes = await confirm({
        title: '다른 사람 이름으로 등록',
        message: proxyCreateQuestion(who, tally.approved),
        confirmText: '등록', cancelText: '그만두기',
      })
      if (!yes) return
      /**
       * 주인 옮기기는 **요청 한 번**이다(묶음 전체). 그래도 진행 창을 띄운다 —
       * 400건이면 몇 초가 걸리고, 그 사이 단추가 다시 눌리면 두 벌이 간다.
       * 사업부도 이때 주인의 팀을 따라간다(lib/cardRegistrar.ts).
       */
      runningRef.current = true
      setBusy(true)
      const n = tally.approved
      setProgress({ kind: 'register', done: 0, total: n, failed: 0, finished: false, retryPages: [] })
      try {
        const res = await fetch('/api/cards/owner', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ import_batch_id: batchId, owner_engineer_id: ownerId }),
        })
        const json = await res.json().catch(() => null) as
          { ok?: boolean; moved?: number; error?: string } | null
        if (!json?.ok) {
          setProgress({ kind: 'register', done: 0, total: n, failed: n, finished: true, retryPages: [] })
          toast.error(json?.error ?? '주인을 옮기지 못했습니다')
          return
        }
        const moved = Number(json.moved ?? 0)
        setProgress({ kind: 'register', done: moved, total: n, failed: 0, finished: true, retryPages: [] })
        window.setTimeout(() => setProgress(null), 900)
        toast.success(`${moved}건을 ${who} 이름으로 등록했습니다`)
      } finally {
        runningRef.current = false
        setBusy(false)
      }
    }
    // 등록을 끝냈다 — **묻지 않고** 떠난다(위에서 이미 물었다). 남은 대기는 치운다.
    await leave({ ask: false })
  }

  // ⚠ **「이 묶음 버리기」는 걷었다** (2026-12-03, V3). 떠나는 것이 곧 버리는 것이다
  //   — leave() 가 묻고 그 묶음의 draft 를 지운다. 단추 둘이 같은 일을 하면 하나는
  //   늘 거짓말이 된다(「버리기」를 누르지 않고 나가도 사라진다).

  if (!authorized) return <AccessGate loading={guardLoading} />

  if (schemaMissing) {
    return (
      <main style={{ padding: 24, background: PAGE_BG, minHeight: '100vh' }}>
        <div style={{ ...card, padding: '18px 20px', maxWidth: 620 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: TEXT, marginBottom: 8 }}>검토를 열 수 없습니다</div>
          <div style={{ fontSize: 13, color: SUB, lineHeight: 1.8 }}>{schemaMissing}</div>
          {/* 아무것도 읽지 않았다 — 묻지도, 지우지도 않는다. */}
          <button type="button" style={{ ...btn(), marginTop: 14 }}
            onClick={() => void leave({ ask: false, purge: false })}>명함 목록으로</button>
        </div>
      </main>
    )
  }

  const group = cur ? groupOf(cur.page) : []
  const shownPage = face?.at === at ? face.page : cur?.page ?? 0
  const blob = shownBlob ?? blobOf(shownPage)
  const isPdf = blob?.type === 'application/pdf'
  // 위에서 만든 주소(훅은 이른 반환보다 위에 있어야 한다).
  const imgSrc = isPdf ? null : imgSrcEarly
  /** 읽힌 회사명에 맞는 기존 고객사 — 자동으로 바꾸지 않고 한 줄로 권한다. */
  const companyHit = cur && cur.state === 'wait'
    ? suggestCompany(cur.form.company, parents.map(p => p.company_name))
    : null

  return (
    <main style={{
      // 고정 셸은 100dvh — iOS 의 vh(=툴바 접은 높이)로 두면 아래에 빈 자리가 남는다.
      height: '100dvh', background: PAGE_BG, padding: 16, boxSizing: 'border-box',
      display: 'flex', flexDirection: 'column', gap: 12,
    }}>
      {/**
        * ── **머리줄 하나** (2026-12-03, V3) ────────────────────────────────
        *
        *   전에는 셋으로 흩어져 있었다 — 좌 목록 머리의 파일명·진행, 하단 바의 집계·
        *   단추들, 그리고 목록 위의 「검토 대기 N장」 띠. 화면을 처음 본 사람이
        *   **어디를 봐야 하는지** 알 수 없었다. 한 줄로 모은다:
        *     파일명·쪽수·진행 막대 → 상태 칩 여섯(= 필터) → 할 일 단추들
        *
        *   하단 바는 **없앴다.** 그 자리의 집계는 칩이 되었고, 단추는 여기로 왔다.
        */}
      <div style={{
        ...card, height: 56, flexShrink: 0, display: 'flex', alignItems: 'center',
        gap: 14, padding: '0 16px',
      }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, maxWidth: 380 }}>
          <div style={{
            fontSize: 14, fontWeight: 700, color: TEXT, whiteSpace: 'nowrap',
            overflow: 'hidden', textOverflow: 'ellipsis',
          }}>{fileName || '검토 대기'}</div>
          <div style={{ fontSize: 11, color: SUB, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>
              {reading
                ? readingLabel(readDone, totalPages)
                : readDone < totalPages && lostPages === 0
                  ? pausedLabel(readDone, totalPages)
                  : listSummary({
                    pages: totalPages,
                    cards: tally.approved + tally.wait + tally.skipped + tally.dup,
                    approved: tally.approved,
                    wait: tally.wait,
                  })}
            </span>
            {/* 멈추기 · 이어서 읽기 — 500쪽은 30분 전후다(2026-12-02). 멈춰도 읽은 쪽은
                그대로 남고, 이어서 읽기가 **안 읽은 쪽부터** 간다.
                ⚠ 이것은 **같은 탭 안에서 읽기를 멈추는 길**이다. 걷은 「이어서」는
                  「다음에 와서 그 묶음을 이어 검토하는」 쪽이다 — 둘은 다른 것이다. */}
            {reading && (
              <button type="button" onClick={pauseRead}
                style={{ fontSize: 11, color: BLUE, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit' }}>
                {PAUSE_LABEL}
              </button>
            )}
            {!reading && readDone < totalPages && lostPages === 0 && (
              <button type="button" onClick={resumeRead}
                style={{ fontSize: 11, color: BLUE, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700 }}>
                {RESUME_LABEL}
              </button>
            )}
            {/* 탭을 닫았다 돌아왔다 — 원본이 없어 이어서 읽을 수 없다. */}
            {!reading && lostPages > 0 && (
              <span style={{ fontSize: 11, color: DANGER }}>{LOST_SOURCE_NOTE}</span>
            )}
          </div>
        </div>

        {/* 진행 막대 — 읽은 쪽 / 전체. 숫자(위 요약)와 짝이다. */}
        <div style={{
          width: 160, height: 6, flexShrink: 0, background: NEUTRAL_BG,
          borderRadius: R.pill, overflow: 'hidden',
        }}>
          <div style={{
            height: '100%', background: BLUE, borderRadius: R.pill,
            width: `${totalPages > 0 ? Math.round((readDone / totalPages) * 100) : 0}%`,
            transition: 'width 0.15s ease',
          }} />
        </div>

        {/**
          * 상태 칩 여섯 — **누르면 그 상태만** 보이고 다시 누르면 전체다.
          * 수는 칩과 무관하게 센다(tally 는 standing 으로 만든다) — 누른 순간
          * 그 칩의 수가 전체가 되어 버리면 필터가 거짓말을 한다.
          */}
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {CHIP_STATES.map(c => {
            const n = chipCount({ ...tally, merged: mergedCount }, c)
            const on = chip === c
            const tone = BADGE[c]
            return (
              <button key={c} type="button"
                onClick={() => setChip(prev => (prev === c ? null : c))}
                title={`${REVIEW_LABEL[c]} ${n}건만 보기`}
                style={{
                  height: 28, padding: '0 10px', borderRadius: R.pill, cursor: 'pointer',
                  fontFamily: 'inherit', fontSize: 12, display: 'inline-flex',
                  alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
                  // 수가 0 인 칩은 **흐리게** 둔다 — 누를 일이 없다.
                  border: `1px solid ${n > 0 ? BORDER : BORDER}`,
                  background: n > 0 ? tone.bg : CARD_BG,
                  color: n > 0 ? tone.fg : MUTED,
                  outline: on ? `2px solid ${BLUE}` : undefined,
                  outlineOffset: on ? 1 : undefined,
                }}>
                {REVIEW_LABEL[c]}
                <b style={{ fontSize: 13, fontWeight: 700 }}>{n}</b>
              </button>
            )
          })}
        </div>

        <span style={{ flex: 1 }} />

        {/* 읽기에 쓴 돈 — 있을 때만. */}
        {session && session.usage.input + session.usage.output > 0 && (
          <span style={{ fontSize: 12, color: MUTED, whiteSpace: 'nowrap' }}>{costLabel(session.usage)}</span>
        )}
        {/* 실패가 있으면 **그것부터** — 다시 읽기가 승인보다 앞에 선다(2026-12-03). */}
        {tally.failed > 0 && (
          <button type="button" style={{ ...btn(), color: BLUE }} disabled={busy || reading}
            onClick={retryAllFailed}>{retryAllLabel(tally.failed)}</button>
        )}
        {/* 잘못 승인한 것을 되돌리는 길 — 한 번 묻는다. */}
        {tally.approved > 0 && (
          <button type="button" style={{ ...btn(), color: DANGER }} disabled={busy}
            onClick={() => void unapproveAll()}>{UNAPPROVE_ALL_LABEL}</button>
        )}
        <button type="button"
          style={{ ...btn(), display: 'inline-flex', alignItems: 'center', gap: 6 }}
          disabled={busy || tally.wait === 0}
          onClick={() => void approveAll()}>
          {busy && progress?.kind === 'approve' && <Spinner />}
          {approveAllLabel(tally.wait)}
        </button>
        {/* **명함 주인** — 이 묶음 전체에 걸린다. 등록 단추 **왼쪽**이다(V3). */}
        {ownerReady !== false && people.length > 0 && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: SUB, whiteSpace: 'nowrap' }}>
            명함 주인
            <select value={ownerId ?? me?.engineer_id ?? ''}
              onChange={e => setOwnerId(e.target.value ? Number(e.target.value) : null)}
              style={{
                height: 30, padding: '0 8px', border: `1px solid ${BORDER}`, borderRadius: R.control,
                fontSize: 12, color: TEXT, background: CARD_BG, fontFamily: 'inherit',
              }}>
              {people.map(pp => (
                <option key={pp.engineer_id} value={pp.engineer_id}>
                  {`${personLabel(pp)}${pp.engineer_id === Number(me?.engineer_id ?? 0) ? ' (나)' : ''}`}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button"
          style={{ ...btn('primary'), display: 'inline-flex', alignItems: 'center', gap: 6 }}
          disabled={busy}
          onClick={() => void register()}>
          {busy && progress?.kind === 'register' && <Spinner />}
          {registerLabel(tally.approved)}
        </button>
      </div>

      {/**
        * 진행 창 — 묶어 보내는 동안 떠 있다. 뒤 화면·단추는 이 창에 덮인다.
        * 실패가 있으면 창 안에서 **그 쪽만** 다시 보낸다.
        */}
      {progress && (
        <ProgressWindow p={progress}
          onRetry={() => { const pages = progress.retryPages; setProgress(null); void approveAll(pages) }}
          onClose={() => setProgress(null)} />
      )}

      {/* 본문 3단 */}
      <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0 }}>
        {/* 좌 — 쪽 목록 */}
        <div style={{ ...card, width: LEFT_W, flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ padding: 6, display: 'flex', flexDirection: 'column', gap: 1, overflowY: 'auto' }}>
            {loading && <div style={{ padding: 14, fontSize: 12, color: SUB }}>불러오는 중…</div>}
            {visible.length === 0 && !loading && (
              <div style={{ padding: 14, fontSize: 12, color: SUB }}>
                {chip ? `${REVIEW_LABEL[chip]} 줄이 없습니다 — 칩을 다시 눌러 전체를 봅니다.` : '검토할 쪽이 없습니다.'}
              </div>
            )}
            {visible.map(({ r, i }) => {
              const pages = groupOf(r.page)
              const dim = r.state !== 'wait' && r.state !== 'approved'
              const failed = r.state === 'failed'
              /** 까닭 글자 — 둘째 줄과 좌 목록이 같은 글자를 쓴다. */
              const why = r.reason ? BULK_REASON_LABEL[r.reason as BulkReason] ?? null : null
              return (
                <div key={r.page} className="card-row"
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, height: ROW_HEIGHT, padding: '0 8px',
                    borderRadius: R.control,
                    border: `1px solid ${i === at ? BLUE : 'transparent'}`,
                    // 실패 줄은 **연한 붉은 바탕** — 259쪽에서 106장을 눈으로 찾아야 했다.
                    background: i === at ? BLUE_TINT : failed ? BADGE.failed.bg : 'transparent',
                  }}>
                  <button type="button" onClick={() => setAt(i)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0,
                      border: 'none', background: 'none', padding: 0, cursor: 'pointer',
                      fontFamily: 'inherit', textAlign: 'left',
                    }}>
                    <span style={{ width: 22, fontSize: 11, color: MUTED, flexShrink: 0, textAlign: 'right' }}>{r.page + 1}</span>
                    {/**
                      * **두 줄** (2026-12-03, V3) — 첫 줄 이름·회사, 둘째 줄 직급·이메일.
                      * 값이 없어도 줄 높이는 그대로다(40px) — 줄마다 높이가 다르면 눈이
                      * 목록을 훑지 못한다. 실패 줄은 둘째 줄에 **까닭과 할 일**이 선다.
                      */}
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
                      <span style={{
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        fontSize: 12, fontWeight: LABEL_WEIGHT,
                        color: failed ? DANGER : r.state === 'skipped' ? MUTED : dim ? SUB : TEXT,
                        textDecoration: r.state === 'skipped' ? 'line-through' : 'none',
                      }}>
                        {r.state === 'reading'
                          ? '읽는 중…'
                          : rowLabel({
                            state: r.state, name: r.form.name, company: r.form.company,
                            mergedInto: r.mergedIntoPage,
                          })}
                      </span>
                      <span style={{
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        fontSize: 11, color: failed ? DANGER : MUTED, minHeight: 14,
                      }}>
                        {/* 기다리는 쪽은 **그 말이 먼저**다 — 「읽는 중」보다 더 많이 말해 준다. */}
                        {waitPages.has(r.page)
                          ? waitingLabel(waitPages.get(r.page)!.attempt, waitPages.get(r.page)!.sec)
                          : rowSubLabel({
                            state: r.state, position: r.form.position, email: r.form.email,
                            failReason: why,
                          }) || '\u00a0'}
                      </span>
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
                  {/* 합치기 단추는 **가운데 아래**에 늘 서 있다(2026-12-01) — 줄에 숨겨 두었더니
                      보이지 않았다(.row-act 는 .site-row·.tl-row 아래에서만 켜지는데 이 줄은
                      .card-row 라 opacity 0 그대로였다). 400 으로 넓혀도 줄은 좁다. */}
                </div>
              )
            })}
          </div>
        </div>

        {/* 중 — 쪽 그림만. 브라우저 PDF 뷰어(iframe)는 쓰지 않는다. */}
        <div style={{
          ...card, flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column',
          overflow: 'hidden', background: VIEWER_BG, border: 'none', position: 'relative',
        }}>
          <div style={{
            position: 'absolute', top: 10, left: 12, zIndex: 1, fontSize: 12,
            color: CARD_BG, opacity: 0.85, fontWeight: LABEL_WEIGHT,
            background: 'rgba(0,0,0,0.25)', borderRadius: R.pill, padding: '2px 10px',
          }}>
            {cur ? `${shownPage + 1}쪽 / ${totalPages}` : ''}
          </div>
          <div style={{ position: 'absolute', top: 8, right: 10, zIndex: 1, display: 'flex', gap: 6 }}>
            <button type="button" onClick={() => setRotate(r => (r + 90) % 360)}
              style={{ ...btn(), height: 28, fontSize: 12, padding: '0 10px' }}>↻ 회전</button>
            <button type="button" onClick={() => setBig(v => !v)}
              style={{ ...btn(), height: 28, fontSize: 12, padding: '0 10px' }}>{big ? '작게' : '⤢ 크게'}</button>
          </div>
          {blob == null ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <div style={{ fontSize: 13, color: CARD_BG, opacity: 0.8, textAlign: 'center', lineHeight: 1.9 }}>
                본인 PDF 의 <b>{cur ? pageLabel(shownPage) : ''}</b>을 보며 검토해 주세요.
              </div>
            </div>
          ) : isPdf ? (
            <PdfPageCanvas blob={blob} rotate={rotate} big={big} />
          ) : (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, overflow: 'auto' }}>
              {/* 명함 사진은 **메모리의 object URL** 이다 — next/image 가 다룰 수 있는 주소가 아니다. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="쪽 그림" src={imgSrc ?? ''}
                style={{
                  maxWidth: big ? '100%' : '92%', maxHeight: '100%',
                  transform: `rotate(${rotate}deg)`, borderRadius: R.control,
                }} />
            </div>
          )}
          {/* 아래 줄 — 왼쪽에 앞·뒤 토글(합쳐졌을 때만), 오른쪽에 **늘 보이는 합치기 단추 셋**.
              줄에 숨겨 두었더니 보이지 않았다(.row-act 가 .card-row 아래에서는 켜지지 않는다). */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', padding: '0 12px 12px', flexWrap: 'wrap' }}>
            {group.length > 0 && cur && (
              <div style={{ display: 'flex', gap: 6 }}>
              {/* 차례는 **쪽 순서**, 이름은 **사람 있는 면이 앞**이다(2026-12-01) —
                  뒷면이 앞 쪽에 있는 묶음도 있다(명함첩에 거꾸로 꽂힌 건). */}
                {[cur.page, ...group].sort((a, b) => a - b).map(p => {
                  const on = p === shownPage
                  return (
                    <button key={p} type="button" onClick={() => setFace({ at, page: p })}
                      style={{
                        height: 26, padding: '0 12px', borderRadius: R.pill, fontSize: 12,
                        fontWeight: LABEL_WEIGHT, fontFamily: 'inherit', cursor: 'pointer',
                        border: 'none', background: on ? CARD_BG : 'transparent',
                        color: on ? TEXT : CARD_BG,
                      }}>
                      {`${p === cur.page ? '앞' : '뒤'} · ${pageLabel(p)}`}
                    </button>
                  )
                })}
              </div>
            )}
            {/* 합치기 — **방향을 사람이 고른다**. 할 수 없는 쪽은 눌리지 않는다.
                넷째는 「원본으로」다 — 고친 값을 버리고 읽힌 값으로 되돌린다. */}
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" disabled={!mergeAbility.up} onClick={() => mergeToward(-1)}
                title="이 면을 위 명함의 뒷면으로 합칩니다 (M)"
                style={faceBtn(mergeAbility.up)}>↑ 위와 합치기</button>
              <button type="button" disabled={!mergeAbility.down} onClick={() => mergeToward(1)}
                title="이 면을 아래 명함의 뒷면으로 합칩니다 (Shift+M)"
                style={faceBtn(mergeAbility.down)}>↓ 아래와 합치기</button>
              <button type="button" disabled={!mergeAbility.split}
                onClick={() => {
                  const row = rows[at]
                  if (!row) return
                  // 묶음의 주인이면 **마지막 뒷면**을, 뒷면이면 제 자신을 뗀다.
                  const kid = row.mergedIntoPage != null ? row.page : groupOf(row.page).slice(-1)[0]
                  if (kid != null) split(kid)
                }}
                title="이 묶음을 풉니다"
                style={faceBtn(mergeAbility.split)}>분리</button>
              {/* **원본으로** — 합치기·분리는 이제 손으로 고친 값을 그대로 둔다(3절 3-2).
                  되돌리고 싶을 때만 누른다. 고친 칸이 하나도 없으면 눌리지 않는다. */}
              <button type="button" disabled={!hasEdits}
                onClick={() => { const row = rows[at]; if (row) resetRow(row.page) }}
                title="손으로 고친 값을 버리고 읽힌 값으로 되돌립니다"
                style={faceBtn(hasEdits)}>원본으로</button>
            </div>
          </div>
        </div>

        {/* 우 — 읽힌 내용 13칸(2열) */}
        <div style={{ ...card, width: RIGHT_W, flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ padding: '10px 12px', borderBottom: `1px solid ${BORDER}`, display: 'flex', alignItems: 'center', gap: 8 }}>
            <b style={{ fontSize: 13, color: TEXT }}>읽힌 내용</b>
            <span style={{ fontSize: 11, color: SUB }}>파란 칸 = 사진에서 읽음</span>
            <span style={{ flex: 1 }} />
            {/* 지금 쪽의 상태 — 머리줄의 칩과 같은 색이다(V3). */}
            {cur && cur.state !== 'reading' && cur.state !== 'wait' && (
              <span style={{
                fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: R.pill,
                background: BADGE[cur.state].bg, color: BADGE[cur.state].fg,
              }}>{REVIEW_LABEL[cur.state]}</span>
            )}
          </div>
          {/* 13칸이 **스크롤 없이** 한눈에 선다 — 520 폭에서 2열. */}
          <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minHeight: 0 }}>
            {!cur && <div style={{ fontSize: 13, color: SUB }}>검토할 쪽이 없습니다.</div>}
            {cur && cur.state === 'reading' && <div style={{ fontSize: 13, color: SUB }}>이 쪽을 읽는 중입니다…</div>}
            {cur && cur.state !== 'wait' && cur.state !== 'reading' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
                <div style={{ fontSize: 12, color: SUB }}>
                  이 쪽은 <b style={{ color: TEXT }}>{REVIEW_LABEL[cur.state]}</b> 입니다{cur.state === 'failed' ? '' : ' — 고칠 수 없습니다'}.
                </div>
                {/**
                  * 중복 — **누구의 것이 언제부터 있었나**를 적고, 그래도 등록할 길을 둔다
                  *   (2026-12-03). 중복은 「같은 주인 안에서만」이므로 「내 명함첩에」라고
                  *   말할 수 있다. 기본은 빠짐이다.
                  */}
                {cur.state === 'dup' && (
                  <>
                    <div style={{
                      width: '100%', boxSizing: 'border-box',
                      fontSize: 12, color: BADGE.dup.fg, background: BADGE.dup.bg,
                      border: `1px solid ${BADGE.dup.bg}`, borderRadius: R.control, padding: '7px 10px',
                    }}>{dupNote(cur.dupName, cur.dupAt)}</div>
                    <div style={{ fontSize: 11, color: MUTED }}>{KEEP_ANYWAY_NOTE}</div>
                    <button type="button" onClick={keepDupAnyway} disabled={busy}
                      style={{ ...btn(), color: BLUE }}>{KEEP_ANYWAY_LABEL} → 대기</button>
                  </>
                )}
                {/* 읽지 못한 쪽 — **까닭과 할 일**을 적고, 그 자리에서 다시 읽는다(2026-12-03). */}
                {cur.state === 'failed' && (
                  <>
                    <div style={{ fontSize: 12, color: DANGER, lineHeight: 1.6 }}>
                      {failHint(cur.reason)}
                    </div>
                    <button type="button" onClick={retryOne} disabled={busy}
                      style={{ ...btn(), color: BLUE }}
                      title={cur.reason ? BULK_REASON_LABEL[cur.reason as BulkReason] ?? cur.reason : undefined}>
                      {RETRY_ONE_LABEL}
                    </button>
                  </>
                )}
                {/**
                  * 승인한 쪽 — **띠 + 읽기 전용 13칸** (2026-12-03, V3).
                  * 전에는 「고칠 수 없습니다」 한 줄뿐이라 **무엇이 승인됐는지 볼 수
                  * 없었다**. 잘못 승인한 것을 알아보려면 값이 보여야 하고, 보고 나서
                  * 되돌릴 수 있어야 한다. 되돌리는 단추는 **그 띠 안**에 둔다 — 값을
                  * 보다가 손이 가는 자리다.
                  */}
                {cur.state === 'approved' && (
                  <>
                    <div style={{
                      width: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 8,
                      fontSize: 12, color: BADGE.approved.fg, background: BADGE.approved.bg,
                      border: `1px solid ${BADGE.approved.bg}`, borderRadius: R.control, padding: '7px 10px',
                    }}>
                      <span>승인한 명함입니다 — 값은 잠겨 있습니다</span>
                      <span style={{ flex: 1 }} />
                      <button type="button" onClick={() => void unapproveOne()} disabled={busy || !cur.cardId}
                        style={{
                          height: 26, padding: '0 10px', borderRadius: R.icon, cursor: 'pointer',
                          border: `1px solid ${BORDER}`, background: CARD_BG,
                          fontSize: 12, fontWeight: 700, color: BADGE.approved.fg, fontFamily: 'inherit',
                        }}>{UNAPPROVE_LABEL} → 대기</button>
                    </div>
                    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <LockedFields row={cur} />
                    </div>
                  </>
                )}
                {/* 버린 쪽 — 같은 모양이고 되돌리는 단추는 「되살리기」다(하단에도 있다). */}
                {cur.state === 'skipped' && (
                  <>
                    <div style={{
                      width: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 8,
                      fontSize: 12, color: BADGE.skipped.fg, background: BADGE.skipped.bg,
                      border: `1px solid ${BADGE.skipped.bg}`, borderRadius: R.control, padding: '7px 10px',
                    }}>
                      <span>버린 명함입니다 — 등록되지 않습니다</span>
                      <span style={{ flex: 1 }} />
                      <button type="button" onClick={restoreOne}
                        style={{
                          height: 26, padding: '0 10px', borderRadius: R.icon, cursor: 'pointer',
                          border: `1px solid ${BORDER}`, background: CARD_BG,
                          fontSize: 12, fontWeight: 700, color: BADGE.skipped.fg, fontFamily: 'inherit',
                        }}>{RESTORE_ONE_LABEL}</button>
                    </div>
                    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8, opacity: 0.6 }}>
                      <LockedFields row={cur} />
                    </div>
                  </>
                )}
                {/* 읽기가 사람을 못 본 쪽 — **사람이 그 판정을 뒤집는 길**(2026-12-03). */}
                {canMakePerson(cur.state) && (
                  <>
                    <button type="button" onClick={makePerson} style={{ ...btn(), color: BLUE }}
                      title={MAKE_PERSON_NOTE}>{MAKE_PERSON_LABEL}</button>
                    <span style={{ fontSize: 11, color: MUTED }}>{MAKE_PERSON_NOTE}</span>
                  </>
                )}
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
                {/* 기존 고객사 제안 — **누를 때만** 바뀐다(자동 교체 없음). */}
                {companyHit && (
                  <button type="button" onClick={() => setField('company', companyHit)}
                    style={{
                      alignSelf: 'flex-start', fontSize: 11, color: BLUE, background: BLUE_TINT,
                      border: `1px solid ${BLUE_BORDER}`, borderRadius: R.pill, padding: '2px 10px',
                      cursor: 'pointer', fontFamily: 'inherit', marginTop: -4,
                    }}>
                    {companySuggestLabel(companyHit)}
                  </button>
                )}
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
          {/**
            * 단추 셋 — **이전 | 버리기(가운데) | 승인 → 다음** (2026-12-03, V3).
            * 버리기를 가운데에 둔 까닭: 왼쪽(되돌아가기)과 오른쪽(나아가기) 사이에
            * 「이건 아니다」가 있다. 셋이 손가락 하나로 이어진다.
            */}
          <div style={{ padding: '10px 12px', borderTop: `1px solid ${BORDER}`, display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" style={btn()} onClick={() => setAt(p => Math.max(0, p - 1))}>‹ 이전</button>
            <span style={{ flex: 1 }} />
            {/* 버리기 — 테두리 단추에 빨간 글자. 되살릴 수 있어 **묻지 않는다**(Delete). */}
            {cur?.state === 'skipped' ? (
              <button type="button" style={{ ...btn(), color: BLUE }} onClick={restoreOne}>
                {RESTORE_ONE_LABEL}
              </button>
            ) : (
              /* 대기만이 아니다 — 사람 없는 면·빈 면·중복도 버린다(2026-12-03, 버그 1). */
              <button type="button" style={{ ...btn(), color: DANGER }}
                disabled={busy || !cur || !canDiscard(cur.state, cur.mergedIntoPage != null)}
                title="이 쪽을 등록에서 뺍니다 (Delete) — 좌 목록에서 되살릴 수 있습니다"
                onClick={discardOne}>
                {DISCARD_ONE_LABEL}
              </button>
            )}
            <span style={{ flex: 1 }} />
            {/* 이미 승인한 면에서는 승인할 것이 없다 — **「다음」**이다(2026-12-03). */}
            {cur?.state === 'approved' ? (
              <button type="button" style={{ ...btn(), minWidth: 170 }} onClick={goNext}>
                {NEXT_ONLY_LABEL} ›
              </button>
            ) : (
              <button type="button" style={{ ...btn('primary'), minWidth: 170 }}
                disabled={busy || cur?.state !== 'wait'} onClick={() => void approve()}>
                승인 → 다음
                <span style={{
                  fontSize: 11, border: '1px solid rgba(255,255,255,.5)', borderRadius: R.tag,
                  padding: '0 5px', marginLeft: 4,
                }}>Enter</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ⚠ **하단 바는 없앴다** (2026-12-03, V3) — 집계는 머리줄의 칩이 되었고
          단추는 머리줄로 올라갔다. 「이 묶음 버리기」는 걷었다(떠나는 것이 곧 버리는 것이다). */}
    </main>
  )
}

/**
 * 합친 뒤의 **자동 칸 목록** — 손댄 칸은 그 목록에서 뺀다 (2026-12-03, 3절 3-2).
 * 이것이 이어져야 다음 합치기·분리에서도 그 칸을 다시 지킬 수 있다.
 */
function autoOf(form: Record<string, string>, row: Row): Set<string> {
  const edited = new Set(Object.keys(pickEdited(row)))
  return new Set(Object.keys(form).filter(k => !edited.has(k)))
}

/** 사람이 손으로 고친 칸만 — 목록을 다시 읽어도 그 값은 지키려고. */
function pickEdited(row: Row): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(row.form)) {
    if (!row.auto.has(k) && String(v ?? '').trim()) out[k] = v
  }
  return out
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

/**
 * **읽기 전용 13칸** — 승인한 면·버린 면의 값을 그대로 보여 준다 (2026-12-03).
 *
 * 왜 — 전에는 그 줄에 「고칠 수 없습니다」 한 줄뿐이라 **무엇이 승인됐는지 볼 수 없었다.**
 * 잘못 승인한 것을 알아보려면 값이 보여야 하고, 보고 나서 되돌릴 수 있어야 한다.
 * 고치지는 못한다(`readOnly`) — 고치려면 「승인 취소」로 대기로 돌린 뒤에 고친다.
 */
function LockedFields({ row }: { row: Row }) {
  const rows: readonly (readonly CardField[])[] = [
    ['name', 'name_en', 'position', 'department'],
    ['company', 'company_en'],
    ['mobile', 'phone', 'fax', 'email'],
  ]
  return (
    <>
      {rows.map((group, i) => (
        <Grid2 key={i}>
          {group.map(f => (
            <div key={f} style={{ minWidth: 0 }}>
              <div style={labelStyle}>{FIELD_LABEL[f]}</div>
              <input value={row.form[f] ?? ''} readOnly tabIndex={-1}
                style={{ ...field(false), background: NEUTRAL_BG, color: SUB }} />
            </div>
          ))}
        </Grid2>
      ))}
      {(['address', 'website'] as const).map(f => (
        <div key={f} style={{ minWidth: 0 }}>
          <div style={labelStyle}>{FIELD_LABEL[f]}</div>
          <input value={row.form[f] ?? ''} readOnly tabIndex={-1}
            style={{ ...field(false), background: NEUTRAL_BG, color: SUB }} />
        </div>
      ))}
      {row.form.memo ? (
        <div>
          <div style={labelStyle}>{FIELD_LABEL.memo}</div>
          <div style={{ fontSize: 12, color: SUB, lineHeight: 1.6, whiteSpace: 'pre-line' }}>{row.form.memo}</div>
        </div>
      ) : null}
    </>
  )
}

/**
 * **그 쪽이 제 줄로 들고 있는 명함 번호** (2026-12-03).
 *
 * ⚠ 전에는 `draft?.card_id ?? p.cardId` 였다. 그런데 합침(`merged`)·중복(`dup`) 쪽의
 *   `p.cardId` 는 **남의 줄 번호**다 — 합침은 앞 명함의 번호, 중복은 이미 있던 명함의
 *   번호다(라우트가 「어디에 합쳤는지」를 알려 주려고 함께 보낸다). 합침을 풀면 그 면이
 *   대기가 되는데, 그 번호를 그대로 들고 승인하면 **앞 명함을 뒷면 값으로 덮어썼다.**
 *   그 두 까닭일 때는 번호를 들지 않는다 — 승인이 create_draft 로 **제 줄을 세운다**.
 */
function ownCardId(
  p: { reason?: string | null; cardId?: number | null },
  draft: { card_id?: number | null } | undefined,
): number | null {
  if (draft?.card_id != null) return Number(draft.card_id)
  if (p.reason === 'merged' || p.reason === 'dup') return null
  return p.cardId ?? null
}

/** 일하는 중인 단추 안에 서는 동그라미(lucide loader-2). 글자 옆 13px. */
function Spinner() {
  return (
    <svg className="ems-spin" width={13} height={13} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  )
}

/** 묶어 보내는 동안 떠 있는 창이 들고 있는 것. */
type Progress = {
  kind: ProgressKind
  /** 끝낸 건수 / 보낼 건수. */
  done: number
  total: number
  /** 실패한 건수(0 이면 바닥줄이 없다). */
  failed: number
  /** 다 보냈나 — 그때만 바닥줄이 선다. */
  finished: boolean
  /** 실패한 쪽 — 창 안의 「다시 시도」가 **이것만** 다시 보낸다. */
  retryPages: readonly number[]
}

/**
 * **진행 창** — 「승인 중 132 / 400」 (2026-12-03).
 *
 * ── 왜 ──────────────────────────────────────────────────────────────────────
 *   400건 승인은 몇십 초다. 전에는 그 동안 **아무 표시가 없었다** — 눌렸는지도
 *   모르니 사람이 한 번 더 누르고, 그러면 같은 일이 두 벌 갔다.
 *
 * ── 닫히지 않는다 ───────────────────────────────────────────────────────────
 *   `closeOn='none'` — Esc·바깥 클릭이 막힌다. 뒤 화면과 단추는 창에 덮인다.
 *   끝나고 실패가 없으면 **스스로 닫힌다**. 실패가 있으면 그때만 바닥줄이 선다.
 */
function ProgressWindow({ p, onRetry, onClose }: {
  p: Progress
  onRetry: () => void
  onClose: () => void
}) {
  const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0
  const bad = p.finished && p.failed > 0
  return (
    <ModalOverlay onClose={() => undefined} closeOn="none" style={{ zIndex: Z.notice }}>
      <ModalCard
        title={p.finished ? progressDoneLabel(p.kind, p.done) : `${PROGRESS_TITLE[p.kind]} 중`}
        width={380}
        closeX={false}
        footer={bad ? (
          <>
            <button type="button" style={btn()} onClick={onClose}>{PROGRESS_CLOSE_LABEL}</button>
            <button type="button" style={btn('primary')} onClick={onRetry}>{PROGRESS_RETRY_LABEL}</button>
          </>
        ) : undefined}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, color: TEXT, fontWeight: 700 }}>
            {progressLabel(p.kind, p.done, p.total)}
          </div>
          {/* 막대 — 머리줄의 읽기 막대와 **같은 모양**이다(새 값을 만들지 않는다). */}
          <div style={{ height: 6, background: NEUTRAL_BG, borderRadius: R.pill, overflow: 'hidden' }}>
            <div style={{
              height: '100%', background: BLUE, borderRadius: R.pill,
              width: `${pct}%`, transition: 'width 0.15s ease',
            }} />
          </div>
          {bad ? (
            <div style={{ fontSize: 12, color: DANGER }}>{progressFailLabel(p.failed)}</div>
          ) : (
            <div style={{ fontSize: 12, color: SUB }}>창을 닫지 마세요 — 끝나면 저절로 닫힙니다.</div>
          )}
        </div>
      </ModalCard>
    </ModalOverlay>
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
