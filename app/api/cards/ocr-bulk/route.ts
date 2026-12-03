// 명함 **여러 장**을 한꺼번에 — 읽고 바로 담는다 (2026-11-24).
//
// ── 왜 ───────────────────────────────────────────────────────────────────
//   명함 스캐너가 **페이지당 한 장**인 PDF 를 만든다. 몇백 장을 한 번에 넣어야 한다.
//   화면이 페이지를 떼어 **세 개씩** 보내고, 이 라우트가 읽어서 바로 담는다.
//
// ── 왜 세 개인가 ─────────────────────────────────────────────────────────
//   Vercel 함수의 제한 시간 때문이다. 한 장에 3~6초가 걸리므로 셋을 **동시에**(Promise.all)
//   읽어도 한 요청이 그 범위 안에서 끝난다. 더 묶으면 한 요청이 통째로 죽고, 그 안의
//   성공분까지 함께 잃는다. 나눠 보내면 앞의 묶음은 이미 **담긴 뒤**다.
//
// ── 담을 때 ──────────────────────────────────────────────────────────────
//   input_method 는 'bulk'. 등록자는 **세션에서** 만든다 — 화면이 보낸 값을 믿지 않는다.
//
// ── 담지 않는 네 경우 (2026-11-25 3차) ───────────────────────────────────
//   · 'dup'       — 이미 **등록된(active)** 명함과 같은 사람이다. 기존 card_id 를 함께 준다.
//   · 'merged'    — **이번 묶음의 draft** 와 같은 사람이거나, 바로 앞 draft 의 다른 면이다.
//                   그 줄에 얹는다(쪽이 떨어져 있어도).
//   · 'no_person' — 연락처가 없는 면인데 앞 draft 와 회사명이 겹치지 않는다.
//   · 'empty'     — 이름도 회사도 못 읽었다. 빈 줄을 쌓지 않는다.
//
// ── 같은 사람인지 어떻게 아나 ────────────────────────────────────────────
//   **휴대폰**이 둘 다 있으면 휴대폰, 하나라도 없으면 **이메일**(lib/businessCardBulk 의
//   samePerson). 회사명은 보지 않는다 — 한글면과 영문면의 회사명이 글자가 달라
//   「다른 회사」로 보이면서 같은 사람이 두 장으로 쪼개졌다(실제 20쪽에서 4쌍).
//
// ── 사진·PDF 는 남기지 않는다 ────────────────────────────────────────────
//   메모리에서만 쓰고 버린다(lib/cardOcrServer.ts). 남기는 것은 토큰 수뿐이다.

import { NextResponse } from 'next/server'
import { adminClient, loadCaller } from '@/lib/apiCaller'
import { hit, newBucket, sweep, type RateRule } from '@/lib/rateLimit'
import { registrarFill, teamDivisionReader } from '@/lib/cardRegistrar'
import { findDup, ownerCards, type DupCard } from '@/lib/cardDupScope'
import {
  CARD_FIELDS, EN_FIELDS, FIELD_MAX, digitsOf,
} from '@/lib/businessCard'
import type { OcrKey } from '@/lib/businessCardOcr'
import { readCard } from '@/lib/cardOcrServer'
import { STATUS_DRAFT } from '@/lib/cardReview'
import {
  BULK_METHOD, EVENT_HANGUL, EVENT_MERGED, MAX_PER_REQUEST,
  canMergeBack, fillBlanks, hasContact, isBatchId, isNoPerson, priorityPatch, samePerson,
  type BulkLine,
} from '@/lib/businessCardBulk'

const supabaseAdmin = adminClient()
const TAG = 'cards-ocr-bulk'

// ── 비용 턱 — **2026-12-03 에 고쳤다** ─────────────────────────────────
//
// ⚠⚠ **어제(12-02) 넣은 턱이 틀렸다.** 주석에 「쪽마다 한 번이 아니라 묶음마다
//   한 번이다」라고 적었는데 **사실이 아니다** — 화면은 `FACES_PER_REQUEST = 1` 로
//   **쪽마다 한 번** 부른다(lib/cardBulkRead.ts, 2026-11-30 부터 그렇다. 한 요청에
//   여러 면을 담으면 모델이 옆 명함의 값을 섞어 적어서 하나로 줄였다).
//
//   그래서 255쪽 PDF 는 **255번**을 부르고, 61번째부터 429 를 받았다. 그 줄들이
//   「읽지 못함」이 되고, 검토 화면의 상태 판정이 그 까닭을 몰라 **「승인」으로
//   떨어뜨렸다** — 실측에서 승인 168 · 대기 46 이 나온 까닭이다.
//   (실패가 100쪽 즈음부터 보인 것은 메모리 카운터가 **인스턴스마다 따로**라
//    여러 인스턴스에 나뉘어 갔기 때문이다. 시작 쪽은 때마다 다르다.)
//
// ── 그래서 턱을 **속도**와 **묶음**으로 바꾼다 ────────────────────────
//   ① 분당 속도 — 한 쪽에 3.5초쯤 걸리고 요청은 **차례로** 나가므로 자연 속도는
//     분당 17번 남짓이다. 60 은 그 3배가 넘어 정상 사용은 닿지 않고, 터지는
//     스크립트는 잡는다. 걸리면 화면이 **기다렸다 다시 보낸다**(실패가 아니다).
//   ② 묶음당 총량 — 한 묶음(≤500쪽)에 1,200번. 500쪽을 두 번 더 돌려도 남는다.
//     사람이 아니라 **묶음 id** 로 센다 — 묶음 하나가 쓰는 돈의 천장이다.
//   ③ 사람당 시간당은 **넉넉히** 둔다(1,200). 500쪽 두 벌을 한 시간에 넘기는
//     경우까지 받는다. 벽이 아니라 천장이다.
//
// ⚠ 메모리로 센다(lib/rateLimit.ts) — 인스턴스마다 제 카운터다. 벽이 아니라 과속방지턱.
//   그래서 ①이 걸렸을 때 **막지 않고 기다리게** 하는 쪽이 맞다(클라이언트 백오프).
const PER_MIN: RateRule = { limit: 60, windowMs: 60 * 1000 }
const PER_BATCH: RateRule = { limit: 1200, windowMs: 2 * 60 * 60 * 1000 }
const PER_HOUR: RateRule = { limit: 1200, windowMs: 60 * 60 * 1000 }
const minBucket = newBucket()
const batchBucket = newBucket()
const bucket = newBucket()

/** 담은 방식 — 이 라우트가 담는 줄은 늘 이렇다. */
const INPUT_METHOD = BULK_METHOD

type Line = BulkLine

/** 표에 담을 수 있는 칸만, 글자 길이를 맞춰서. */
function toRow(fields: Record<OcrKey, string>, enabled: boolean): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const f of CARD_FIELDS) {
    if (!enabled && (EN_FIELDS as readonly string[]).includes(f)) continue
    const v = String(fields[f as unknown as OcrKey] ?? '').trim().slice(0, FIELD_MAX)
    out[f] = v || null
  }
  return out
}

/** 그 칸이 아직 없다는 뜻인가. */
const missing = (err: { code?: string | null } | null) =>
  err != null && (err.code === '42703' || err.code === 'PGRST204' || err.code === 'PGRST205')

/** 영문 칸이 표에 있나 — db/business_cards_en_20261123.sql 을 아직 안 돌렸을 수 있다. */
let enColumnsKnown: boolean | null = null
async function hasEnColumns(): Promise<boolean> {
  if (enColumnsKnown != null) return enColumnsKnown
  const { error } = await supabaseAdmin.from('business_cards').select('name_en').limit(1)
  enColumnsKnown = !missing(error)
  return enColumnsKnown
}

/** 검토 대기 칸이 표에 있나 — db/business_cards_draft_20261125.sql 전일 수 있다. */
let draftKnown: boolean | null = null
async function hasDraftColumns(): Promise<boolean> {
  if (draftKnown != null) return draftKnown
  const { error } = await supabaseAdmin.from('business_cards').select('status, import_page').limit(1)
  draftKnown = !missing(error)
  if (!draftKnown) {
    console.warn(`[${TAG}] 검토 대기 칸이 아직 없다 — 그때까지는 읽은 줄을 바로 등록한다`)
  }
  return draftKnown
}

/** 묶음 칸이 표에 있나 — db/business_cards_batch_20261125.sql 을 아직 안 돌렸을 수 있다. */
let batchColumnKnown: boolean | null = null
async function hasBatchColumn(): Promise<boolean> {
  if (batchColumnKnown != null) return batchColumnKnown
  const { error } = await supabaseAdmin.from('business_cards').select('import_batch_id').limit(1)
  batchColumnKnown = !missing(error)
  if (!batchColumnKnown) {
    console.warn(`[${TAG}] 묶음 칸이 아직 없다 — db/business_cards_batch_20261125.sql 전까지 되돌리기를 쓸 수 없다`)
  }
  return batchColumnKnown
}

export async function POST(req: Request) {
  const { error: authErr, caller } = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (authErr) return authErr

  const at = Date.now()
  const who = String(caller.engineer_id ?? caller.email)
  /**
   * 셋을 본다 — 분당 속도 · 묶음당 총량 · 사람당 시간당.
   * 어느 하나에 걸리면 **429 + Retry-After** 다. 화면은 그것을 보고 기다렸다 다시
   * 보낸다(lib/cardBulkRead.ts) — 「실패」로 떨어뜨리지 않는다.
   */
  for (const [name, b, rule, key] of [
    ['분당', minBucket, PER_MIN, who],
    ['사람당', bucket, PER_HOUR, who],
  ] as const) {
    sweep(b, rule, at)
    const q = hit(b, key, rule, at)
    if (!q.ok) {
      console.warn(`[${TAG}] 비용 턱 — ${name}`, { by: caller.email, retryAfter: q.retryAfter })
      return NextResponse.json(
        { ok: false, reason: 'rate' as const, retryAfter: q.retryAfter },
        { status: 429, headers: { 'Retry-After': String(q.retryAfter) } },
      )
    }
  }

  const key = process.env.ANTHROPIC_API_KEY
  if (!key) {
    console.error(`[${TAG}] ANTHROPIC_API_KEY 가 없다`)
    return NextResponse.json({ ok: false, reason: 'no_key' as const })
  }

  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ ok: false, reason: 'no_file' as const }, { status: 400 })

  const files = form.getAll('files')
  if (files.length === 0) return NextResponse.json({ ok: false, reason: 'no_file' as const }, { status: 400 })
  if (files.length > MAX_PER_REQUEST) {
    return NextResponse.json(
      { ok: false, reason: 'too_many' as const, max: MAX_PER_REQUEST },
      { status: 413 },
    )
  }

  /**
   * ── 등록자·사업부 — **서버가 정한다** (2026-12-03) ────────────────────
   *
   *   전에는 `isDivision(form.get('division')) ? … : '계측'` 이었다. 화면이 값을
   *   못 보내면 **조용히 계측**이 됐다 — 400쪽 묶음에서 4건이 그렇게 들어갔다
   *   (그 4건은 이 길이 아니라 /api/cards/import 의 create_draft 로 들어왔지만,
   *   같은 기본값이 양쪽에 있었다). 이제 판정은 lib/cardRegistrar.ts 하나다 —
   *   주인 → 담은 사람 → (전사 팀이면) 화면이 고른 값 → 없으면 400.
   */
  /**
   * **이 묶음의 명함 주인** (2026-12-03). 화면의 「명함 주인」 드롭다운 값이고,
   * 주지 않으면 담은 사람이다. 두 가지가 이 한 사람을 본다 —
   *   ① 사업부(그 사람의 팀) ② **중복 판정의 범위**(그 사람의 명함첩)
   */
  const ownerId = Number(form.get('owner_engineer_id')) || Number(caller.engineer_id) || null
  const fill = await registrarFill(teamDivisionReader(supabaseAdmin), caller, {
    ownerEngineerId: ownerId,
    clientDivision: form.get('division'),
    inputMethod: INPUT_METHOD,
  })
  if ('error' in fill) {
    return NextResponse.json({ ok: false, reason: 'registrar' as const, error: fill.error }, { status: 400 })
  }
  const snap = fill.fill
  const now = new Date().toISOString()
  const enabled = await hasEnColumns()

  /**
   * 이번 가져오기 묶음 — **새로 담는 줄에만** 적는다.
   * 합친 뒷면·이미 있던 명함에는 적지 않는다(되돌리기가 남의 줄을 지우지 않게).
   */
  /** 돌려서 다시 읽는 요청인가 — 담는 문턱이 한 단계 높다. */
  const isRetry = String(form.get('retry') ?? '') === '1'

  const rawBatch = String(form.get('import_batch_id') ?? '')
  const batchId = isBatchId(rawBatch) && await hasBatchColumn() ? rawBatch : null

  /**
   * **묶음당 총량** — 돈의 천장을 묶음 하나에 둔다 (2026-12-03).
   * 500쪽을 두 번 더 돌려도 남는 값이다. 묶음 id 를 알아야 세므로 여기서 본다.
   */
  if (batchId) {
    sweep(batchBucket, PER_BATCH, at)
    const q = hit(batchBucket, batchId, PER_BATCH, at)
    if (!q.ok) {
      console.warn(`[${TAG}] 비용 턱 — 묶음당`, { batchId, retryAfter: q.retryAfter })
      return NextResponse.json(
        { ok: false, reason: 'rate' as const, retryAfter: q.retryAfter },
        { status: 429, headers: { 'Retry-After': String(q.retryAfter) } },
      )
    }
  }

  // ── 셋을 **동시에** 읽는다 ──
  const read = await Promise.all(files.map(f => readCard(f, key)))

  /**
   * ── **요청이 몰렸다 — 담지 않고 기다리라고 한다** (2026-12-03) ────────────
   *
   *   보낸 면이 **전부** 429·529(모델 쪽 속도 한도·과부하)면 이 요청은 아무 일도
   *   하지 못했다. 그때 `ok: true` 로 줄을 돌려주면 그 쪽이 「읽지 못함」이 되어
   *   사람이 손으로 「다시 읽기」를 눌러야 한다 — 그것은 실패가 아니라 **차례**다.
   *   429 로 돌려주면 화면의 사다리가 기다렸다 다시 보낸다(lib/cardBulkRead.ts).
   *
   *   ⚠ 아직 아무것도 담지 않은 자리다(insert 는 아래 반복문에서 일어난다) —
   *     그래서 여기서 빠져나가도 반쯤 담긴 줄이 남지 않는다.
   *   ⚠ 한 요청에 여러 면을 보냈고 그중 일부만 429 면 그 면만 줄로 남긴다
   *     (지금 화면은 FACES_PER_REQUEST = 1 이라 늘 「전부」다).
   */
  const rateOnly = read.length > 0 && read.every(r => !r.ok && r.reason === 'rate')
  if (rateOnly) {
    const told = read
      .map(r => (!r.ok ? Number(r.retryAfterSec ?? 0) : 0))
      .filter(n => Number.isFinite(n) && n > 0)
    const after = told.length > 0 ? Math.max(...told) : null
    console.warn(`[${TAG}] 모델 쪽 요청 한도 — 기다리라고 한다`, { 면: read.length, retryAfter: after })
    return NextResponse.json(
      { ok: false, reason: 'rate' as const, ...(after ? { retryAfter: after } : {}) },
      { status: 429, ...(after ? { headers: { 'Retry-After': String(after) } } : {}) },
    )
  }

  /**
   * 읽은 줄을 **검토 대기**로 담을까 (2026-11-25).
   * 칸이 있으면 draft 로 담아 사람이 승인하게 하고, 아직 없으면 종전처럼 바로 등록한다.
   */
  const asDraft = await hasDraftColumns()

  /**
   * 같은 사람을 가려낼 **열쇠 한 줄** — 휴대폰·이메일만 본다(회사명은 보지 않는다).
   * 판정은 samePerson 한 곳에서 한다: 휴대폰이 둘 다 있으면 휴대폰, 하나라도 없으면 이메일.
   */
  type Key = { card_id: number; name: string | null; mobile: string | null; email: string | null }
  const findPerson = (list: readonly Key[], row: { mobile?: string | null; email?: string | null }) =>
    list.find(c => samePerson(c, row)) ?? null

  /**
   * ── ⓒ 중복 — **그 주인의 명함첩**만 본다 (2026-12-03) ──────────────────
   *
   *   전에는 범위가 없었다(`deleted_at is null` + active 뿐). 그래서 **남이 가진**
   *   같은 명함 때문에 내 등록분이 빠졌다. 명함첩은 사람별 인맥 기록이므로
   *   중복은 **같은 주인 안에서만**이다(lib/cardDupScope.ts).
   *
   *   ⚠ 검토 대기(draft)는 여기 넣지 않는다 — 아직 명함첩에 없는 줄이다.
   *     같은 묶음 안의 같은 명함은 아래 ⓑ(batchDrafts)가 보고, 결과는 중복이
   *     아니라 **합침**이다 — 한 사람이 한 줄로 선다.
   */
  let actives: DupCard[] = []
  try {
    actives = await ownerCards(supabaseAdmin, ownerId, { activeOnly: asDraft })
  } catch (e) {
    console.error(`[${TAG}] 중복을 볼 명함첩을 읽지 못했다`, { ownerId, code: (e as { code?: string })?.code })
    // 못 읽었으면 **중복을 말하지 않는다** — 전체로 넓히는 것보다 두 줄이 되는 편이 낫다.
    actives = []
  }

  /**
   * ── ⓑ **이번 묶음에서 내가 담은 줄** — 같은 사람이면 바로 앞 쪽이 아니어도 그 줄에 합친다 ──
   *
   * 한 묶음은 세 쪽씩 여러 요청으로 나뉘어 온다. 앞 요청에서 담은 줄과도 맞물려야 하므로
   * 표에서 읽어 온다(2026-11-25 3차 — 떨어진 쪽의 같은 사람이 중복으로 쌓였다).
   * 검토 대기 칸이 아직 없는 DB 에서는 이 목록이 **이번 요청에서 담은 줄**만 담는다 —
   * 그래도 한 요청 안(세 쪽)의 같은 사람은 합쳐진다.
   */
  const batchDrafts: Key[] = []
  if (asDraft && batchId) {
    const { data: mine } = await supabaseAdmin
      .from('business_cards').select('card_id, name, mobile, email')
      .eq('status', STATUS_DRAFT)
      .eq('import_batch_id', batchId)
      .eq('engineer_id', caller.engineer_id)
      .is('deleted_at', null)
    for (const r of mine ?? []) {
      batchDrafts.push({ card_id: r.card_id, name: r.name, mobile: r.mobile, email: r.email })
    }
  }

  const lines: Line[] = []
  let usedIn = 0
  let usedOut = 0

  /** 직전 명함 — 같은 요청의 앞 쪽, 없으면 지난 요청이 넘겨준 prev_card_id. */
  let prevId: number | null = Number(form.get('prev_card_id')) || null
  /**
   * 그 명함이 **몇 쪽**이었나 — 응답으로 돌려주어 다음 요청이 이어 쓴다.
   * 2026-11-25 3차부터 **쪽이 붙어 있는지는 보지 않는다** — 합칠지는 열쇠(휴대폰·이메일)와
   * 회사명이 정한다. 떨어진 쪽의 같은 사람을 중복으로 쌓던 것을 고친 자리다.
   */
  let prevPage: number | null = Number.isFinite(Number(form.get('prev_page'))) && String(form.get('prev_page') ?? '') !== ''
    ? Number(form.get('prev_page')) : null
  /** 이 묶음의 첫 파일이 전체에서 **몇 쪽**인가(0부터). */
  const pageBase = Number(form.get('page_base')) || 0
  /** 그 명함의 지금 값(합칠 때 빈 칸을 보려면 필요하다). */
  let prevRow: Record<string, unknown> | null = null
  if (prevId) {
    const { data } = await supabaseAdmin.from('business_cards').select('*').eq('card_id', prevId).maybeSingle()
    prevRow = data ?? null
    if (!prevRow) prevId = null
  }

  /** 담을 수 있는 칸 이름 — 영문 칸이 없는 DB 에서는 뺀다. */
  const WRITE_FIELDS = CARD_FIELDS.filter(f => enabled || !(EN_FIELDS as readonly string[]).includes(f))

  /** 사건 한 줄. 실패해도 일을 되돌리지 않는다. */
  const logEvent = async (cardId: number, type: string, payload: Record<string, unknown>) => {
    const { error } = await supabaseAdmin.from('business_card_events').insert({
      card_id: cardId, event_type: type, occurred_at: now,
      actor_engineer_id: caller.engineer_id, payload,
    })
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      console.error(`[${TAG}] 자국을 남기지 못했다`, { cardId, type, code: error.code })
    }
  }

  /**
   * 그 줄에 이번 면을 **얹는다**.
   *
   *   · `fillBlanks` — 빈 칸을 채운다(어느 경우에나).
   *   · `priorityPatch` — 한글 > 한자·가나 > 로마자 순으로 **이미 든 값도 교체한다**.
   *     밀려난 로마자는 영문 칸이 비어 있으면 그리로 간다.
   *
   * 교체는 **이번 묶음의 draft** 에만 한다(`priority: true`). 이미 등록된(active) 명함은
   * 빈 칸만 채운다 — 사람이 쓰고 있는 줄의 값을 가져오기가 바꾸지 않는다(2026-11-25).
   * 바뀐 것이 없으면 쓰지 않는다.
   */
  const mergeInto = async (
    target: number, targetRow: Record<string, unknown>, row: Record<string, string | null>,
    opts: { priority: boolean },
  ): Promise<Record<string, unknown>> => {
    const fill = fillBlanks(targetRow, row, WRITE_FIELDS)
    const { patch: fix, replaced } = opts.priority
      ? priorityPatch(targetRow, row)
      : { patch: {} as Record<string, string>, replaced: [] }
    // 표에 없는 칸(영문 칸이 아직 없는 DB)은 빼고 쓴다.
    const allow = (p: Record<string, string>) => Object.fromEntries(
      Object.entries(p).filter(([k]) => (WRITE_FIELDS as readonly string[]).includes(k)),
    )
    const patch = { ...fill, ...allow(fix) }
    if (Object.keys(patch).length === 0) return targetRow
    const { error } = await supabaseAdmin.from('business_cards').update(patch).eq('card_id', target)
    if (error) {
      console.error(`[${TAG}] 합치지 못했다`, { target, code: error.code })
      return targetRow
    }
    // 합친 자국 — **교체 전 값**을 함께 남긴다(되짚어 볼 수 있게).
    if (Object.keys(fill).length > 0 || replaced.length > 0) {
      await logEvent(target, EVENT_MERGED, { filled: Object.keys(fill), replaced })
    }
    if (Object.keys(fix).length > 0) {
      await logEvent(target, EVENT_HANGUL, { fixed: Object.keys(fix) })
    }
    return { ...targetRow, ...patch }
  }

  // 담기는 **차례대로** 한다 — 쪽 순서가 곧 앞면·뒷면의 순서다.
  for (let i = 0; i < read.length; i++) {
    const got = read[i]
    usedIn += got.usage.input
    usedOut += got.usage.output
    const usage = got.usage
    // 쪽마다 얼마나 들었는지 — 값은 남기지 않고 숫자만.
    console.log(`[${TAG}] page`, { index: i, input: usage.input, output: usage.output })
    if (!got.ok) { lines.push({ index: i, ok: false, reason: got.reason, usage }); continue }

    const row = toRow(got.fields, enabled)
    /**
     * 이 면이 **스스로** 읽은 값 — 줄마다 함께 내려보낸다(2026-11-30).
     * 화면이 합침을 풀 때 이 값으로 되돌린다. 저장소에는 적지 않는다.
     */
    const face = { ...row }
    const put = (l: Line): void => { lines.push({ ...l, fields: face }) }
    if (!row.name && !row.company) {
      put({ index: i, ok: false, reason: 'empty', usage, upside_down: got.upsideDown })
      continue
    }

    const phone = digitsOf(row.mobile)
    const mail = String(row.email ?? '').trim().toLowerCase()
    const page = pageBase + i

    /**
     * ── ⓐ 연락처가 없는 면(뒷면·이름 없음·휴대폰·이메일 둘 다 없음) ──
     * **바로 앞 draft** 와 회사명이 겹치면 그 명함의 다른 면으로 보고 붙인다.
     * 겹치지 않으면 남의 면이다 — 담지 않고 목록에 남긴다(2026-11-25 3차).
     */
    if (isNoPerson(row, got.back)) {
      if (prevId != null && prevRow
        && canMergeBack(prevRow as Parameters<typeof canMergeBack>[0], row)) {
        prevRow = await mergeInto(prevId, prevRow, row, { priority: true })
        put({ index: i, ok: false, reason: 'merged', card_id: prevId, merged_into: prevId, usage, page })
      } else {
        put({
          index: i, ok: false, reason: 'no_person',
          name: row.company ?? row.name, usage, upside_down: got.upsideDown, page,
        })
      }
      continue
    }

    // 돌려서 **다시 읽은** 요청이면 문턱을 올린다 — 이름만 덩그러니 나온 쪽을 담지 않는다.
    if (isRetry && !hasContact(row)) {
      put({ index: i, ok: false, reason: 'no_person', name: row.name ?? row.company, usage })
      continue
    }

    /**
     * ── ⓑ **이번 묶음의 draft** 와 같은 사람 — 그 줄에 합친다 ──
     * 쪽이 떨어져 있어도 합친다(한글면과 영문면이 몇 쪽 건너 떨어져 있는 PDF 가 흔하다).
     * 회사명은 보지 않는다 — 번역 관계인 회사명을 「다른 회사」로 보던 2차의 잘못을 지웠다.
     */
    const draftHit = findPerson(batchDrafts, row)
    if (draftHit) {
      const { data: target } = await supabaseAdmin
        .from('business_cards').select('*').eq('card_id', draftHit.card_id).maybeSingle()
      if (target) {
        const merged = await mergeInto(draftHit.card_id, target as Record<string, unknown>, row, { priority: true })
        // 이 면에만 있던 열쇠도 더해 둔다 — 다음 면이 그 번호·메일로도 걸리게.
        draftHit.mobile = draftHit.mobile || row.mobile
        draftHit.email = draftHit.email || row.email
        // 합쳐 들어간 명함이 이제 **바로 앞 draft** 다(뒷면이 이 줄에 붙는다).
        prevId = draftHit.card_id
        prevRow = merged
        prevPage = page
        put({
          index: i, ok: false, reason: 'merged',
          card_id: draftHit.card_id, merged_into: draftHit.card_id, usage, page,
        })
        continue
      }
    }

    /**
     * ── ⓒ 이미 **등록된(active)** 명함과 같은 사람 — 중복이다 ──
     * 담지 않고 기존 id 를 알려 준다. 그 줄의 **빈 칸만** 채운다(든 값은 건드리지 않는다).
     */
    const hit = findDup(actives, row)
    if (hit) {
      const { data: old } = await supabaseAdmin
        .from('business_cards').select('*').eq('card_id', hit.card_id).maybeSingle()
      if (old) await mergeInto(hit.card_id, old as Record<string, unknown>, row, { priority: false })
      /**
       * 중복이라고만 말하지 않는다 — **누구의 것이 언제부터 있었나**를 함께 보낸다.
       * 화면이 「내 명함첩에 이미 있음 — ○○○(등록일)」을 적고, 「그래도 등록」을
       * 누르면 대기로 올린다(2026-12-03).
       */
      put({
        index: i, ok: false, reason: 'dup', card_id: hit.card_id, name: hit.name,
        dup_at: hit.registered_at, usage, page,
      })
      continue
    }

    // ── ⓓ 새 명함 ──
    const { data: made, error } = await supabaseAdmin
      .from('business_cards')
      .insert({
        ...row,
        // 사업부·담은 방식·등록자 네 칸은 **모두 snap 이 들고 있다**(lib/cardRegistrar.ts).
        registered_at: now,
        ...(batchId ? { import_batch_id: batchId } : {}),
        // 검토 대기로 담는다 — 사람이 승인해야 명함첩에 나온다.
        ...(asDraft ? { status: STATUS_DRAFT, import_page: page } : {}),
        ...snap,
      })
      .select('card_id')
      .single()
    if (error || !made) {
      // 23514 = CHECK 제약. 표가 아직 'bulk' 를 모른다 — 무엇을 돌려야 하는지 따로 말해 준다.
      const why = error?.code === '23514' ? 'schema' : 'save'
      console.error(`[${TAG}] insert failed`, { index: i, code: error?.code, why })
      put({ index: i, ok: false, reason: why, usage })
      continue
    }

    const cardId = Number(made.card_id)
    put({ index: i, ok: true, card_id: cardId, usage, page })
    /**
     * 같은 묶음의 다음 면이 같은 사람이면 **이 줄에 합쳐지게** 열쇠를 넣어 둔다.
     * 검토 대기 칸이 없는 DB 에서도 똑같이 합친다 — 방금 **내가 담은 줄**이라
     * 중복으로 돌려보내면 한 사람이 두 장으로 쪼개진다(그 자리를 고치는 회차다).
     */
    if (phone || mail) {
      batchDrafts.push({ card_id: cardId, name: row.name, mobile: row.mobile, email: row.email })
    }
    // 이 쪽이 다음 쪽의 「바로 앞 draft」가 된다 — 연락처 없는 면이 여기에 붙는다.
    prevId = cardId
    prevPage = page
    prevRow = { card_id: cardId, ...row }

    await logEvent(cardId, 'card_created', { name: row.name, method: INPUT_METHOD })
  }

  const count = (r: string) => lines.filter(l => !l.ok && l.reason === r).length
  // 남기는 것은 숫자뿐이다 — 파일도, 읽은 값도 적지 않는다.
  console.log(`[${TAG}] done`, {
    받음: files.length, 담음: lines.filter(l => l.ok).length,
    중복: count('dup'), 뒷면합침: count('merged'), 사람없음: count('no_person'),
    input: usedIn, output: usedOut,
  })

  return NextResponse.json({
    ok: true,
    lines,
    usage: { input: usedIn, output: usedOut },
    // 다음 요청이 prev_card_id·prev_page 로 되돌려 보낸다 — 묶음을 넘어가는 뒷면이 붙게.
    last_card_id: prevId,
    last_page: prevPage,
  })
}
