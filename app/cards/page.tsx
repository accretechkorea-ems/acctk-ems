'use client'

/**
 * 명함 — 목록 (2026-11-23).
 *
 * 보드 「명함 시안 · PC 목록」·「명함 시안 · 모바일 ①」 그대로.
 *   PC : 표 — 이름 · 회사·부서 · 직급 · 휴대폰 · 이메일 · 사업부 · 등록일(+나이) · 마지막 확인 · 등록자 · [확인]
 *   폰 : 카드 한 줄 — 이름·직급·나이 / 회사·부서 / 휴대폰·등록일·사업부·확인
 *
 * 보드와 다르게 한 곳(규칙이 이긴다)
 *   · 파랑은 보드의 #1e40af 가 아니라 토큰 BLUE(#234ea2)다.
 *   · 나이 꼬리표에 **틴트 배경을 쓰지 않는다** — 디자인 규칙이 「상태색은 dot 으로만,
 *     배지에 틴트 금지」다. 색 점 + 글자로 같은 것을 말한다.
 *
 * 조건은 주소에 남는다(lib/businessCardQuery.ts) — 찾아 둔 목록을 그대로 보낼 수 있게.
 */

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { usePageGuard } from '@/hooks/usePageGuard'
import AccessGate from '@/components/common/AccessGate'
import { useToast } from '@/components/common/Toast'
import { useConfirm } from '@/components/common/confirmContext'
import { canSwitchDivision, teamDivisionOf } from '@/lib/division'
import {
  defaultDivision, registrarLabel, ownerColumnMissing, ownerIdOf, personLabel, proxyCreateQuestion,
  COMPANY_PHONE_MARK, displayPhone, visibleDivisions, type BusinessCard, type CardForm,
  OWNER_COLUMN,
} from '@/lib/businessCard'
import { isCurrentlyEmployed } from '@/lib/engineers'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import { applyCardFilter, cardFileName, filterFromQuery, queryFromFilter, type CardFilter } from '@/lib/businessCardQuery'
import { canChangeCardOwner, canDeleteCard, selectionTitle, skippedNotice } from '@/lib/businessCardBulk'
import { isSuperRole } from '@/lib/roles'
import {
  STATUS_ACTIVE, STATUS_DRAFT, discardQuestion, pageRangeLabel, pendingBannerLabel, readFileName,
} from '@/lib/cardReview'
import { exportCardXlsx } from '@/lib/businessCardExcel'
import CardFormModal from '@/components/cards/CardFormModal'
import BulkImportModal from '@/components/cards/BulkImportModal'
import CardFilterModal from '@/components/cards/CardFilterModal'
import ExcelIconButton from '@/components/common/ExcelIconButton'
// 선택 띠의 가름선 — 고객사 목록의 선택 바와 **같은 값**을 그대로 쓴다(새 색을 만들지 않는다).
import { BAR_LINE } from '@/components/home/list/BulkBar'
import { BLUE, BLUE_TINT, BORDER, CARD_BG, DANGER, MUTED, PAGE_BG, SUB, TEXT } from '@/components/common/ui'
import { LABEL_WEIGHT, TEXT_LABEL } from '@/lib/textTokens'
import { R } from '@/lib/radius'

/**
 * 읽는 칸. 영문 둘은 db/business_cards_en_20261123.sql 로 더한다 —
 * **그 SQL 을 돌리기 전에는 이 select 가 통째로 42703 으로 거절된다.**
 * 그래서 영문 없는 짧은 목록을 함께 두고, 42703 이면 그것으로 다시 읽는다
 * (lib/division.ts 의 TEAM_PERM_COLUMNS_LEGACY 와 같은 길이다 — 칸 하나 때문에
 *  화면 전체가 비는 일을 한 번 겪었다).
 */
const SELECT_BASE = 'card_id, name, company, department, position, mobile, phone, fax, email, address, website, memo, ' +
  'division, registered_at, verified_at, input_method, engineer_id, registered_name, registered_team, registered_div, deleted_at'
/**
 * 읽어 볼 차례 — **긴 것부터**. 42703 이 나면 다음 것으로 내려간다.
 * 칸이 더 생길 때마다 맨 앞에 한 줄을 더하면 된다(SQL 적용 전에도 목록이 뜬다).
 */
const SELECT_TRIES = [
  // 소유자 칸은 2026-12-01 에 생겼다(db/cards_owner_20261201.sql) — 없으면 아래로 내려간다.
  `${SELECT_BASE}, name_en, company_en, import_batch_id, status, import_page, owner_engineer_id`,
  `${SELECT_BASE}, name_en, company_en, import_batch_id, status, import_page`,
  `${SELECT_BASE}, name_en, company_en, import_batch_id`,
  `${SELECT_BASE}, name_en, company_en`,
  SELECT_BASE,
] as const

const btn = (primary = false): React.CSSProperties => ({
  height: 34, padding: '0 12px', borderRadius: R.control, cursor: 'pointer', fontFamily: 'inherit',
  border: primary ? 'none' : `1px solid ${BORDER}`,
  background: primary ? BLUE : CARD_BG, color: primary ? '#fff' : TEXT,
  fontSize: 13, fontWeight: primary ? 700 : 500, whiteSpace: 'nowrap',
})
const th: React.CSSProperties = {
  padding: '10px 14px', fontSize: 12, fontWeight: LABEL_WEIGHT, color: TEXT_LABEL, textAlign: 'left', whiteSpace: 'nowrap',
}
const td: React.CSSProperties = { padding: '0 14px', fontSize: 13, color: TEXT, whiteSpace: 'nowrap' }

/**
 * 줄 높이 — **44 고정**. 본칸 13px + 영문 아랫줄 11px 이 그 안에 든다(줄 간격을 좁혔다).
 * 넘치는 글자는 말줄임으로 자른다 — 전체는 칸의 title 로 본다.
 */
const ROW_H = 44

/** 회사·부서·이름 칸 — 본칸 한 줄 + 영문 아랫줄. 넓어지지 않게 폭을 묶는다. */
const wrapCell: React.CSSProperties = {
  whiteSpace: 'normal', verticalAlign: 'middle', maxWidth: 260, overflow: 'hidden',
}
/** 한 줄만 보여 주고 그 뒤는 말줄임 — 전체는 칸의 title 로 본다. */
const clamp1: React.CSSProperties = {
  display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
  lineHeight: 1.25,
}

/** 대기 줄들이 속한 묶음 — 가장 최근 것 하나. */
function draftBatch(drafts: readonly BusinessCard[]): string {
  const sorted = [...drafts].sort((a, b) => String(b.registered_at).localeCompare(String(a.registered_at)))
  return String(sorted[0]?.import_batch_id ?? '')
}

/** 「파일명 · 1~20쪽 · 11-25」. 파일명은 브라우저가 기억한다(표에는 없다). */
function draftLabel(drafts: readonly BusinessCard[]): string {
  const batch = draftBatch(drafts)
  const name = batch ? readFileName(batch) : null
  const pages = drafts.map(d => Number(d.import_page ?? -1)).filter(n => n >= 0).sort((a, b) => a - b)
  const range = pages.length > 0 ? pageRangeLabel(pages[0], pages[pages.length - 1]) : ''
  const day = String(drafts[0]?.registered_at ?? '').slice(5, 10)
  return [name, range, day].filter(Boolean).join(' · ')
}

/**
 * 영문 값 — 본칸 **아랫줄**에 작은 글씨로. 본칸과 같으면 적지 않는다(두 번 읽히지 않게).
 */
function Under({ value, same }: { value?: string | null; same?: string | null }) {
  const v = String(value ?? '').trim()
  if (!v || v === String(same ?? '').trim()) return null
  return (
    <div style={{
      fontSize: 11, color: SUB, fontWeight: 400, lineHeight: 1.15,
      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
    }}>{v}</div>
  )
}

/** 등록일 — 목록은 **yy-mm-dd** 로 짧게 적는다(26-11-25). */
const shortDay = (iso: string | null | undefined): string => {
  const d = String(iso ?? '').slice(0, 10)
  return d.length === 10 ? d.slice(2) : '—'
}

/**
 * 영문 값 — 한글 옆에 **작은 글씨**로. 값이 없으면 **아무것도 그리지 않는다**(자리도 안 쓴다).
 * 색은 안내 글자 토큰 SUB — lib/textTokens.ts 의 TEXT_NOTE 다(값을 직접 적지 않는다).
 */
function En({ value }: { value?: string | null }) {
  const v = String(value ?? '').trim()
  if (!v) return null
  return <span style={{ fontSize: 11, color: SUB, fontWeight: 400, marginLeft: 5 }}>{v}</span>
}

function CardsPageInner() {
  const { engineer: me, loading: guardLoading, authorized } = usePageGuard()
  const supabase = createClient()
  const router = useRouter()
  const params = useSearchParams()
  /**
   * **이어 읽기는 없앴다**(2026-11-30 V2) — 한 묶음(쪽 한도 이내)을 한 번에 읽는다.
   * 읽는 일은 검토 화면이 하므로 ?resume=1 로 돌아올 자리도 없어졌다.
   */
  /** 등록 창에서 고른 파일 — 검토 화면이 그대로 받는다(2026-11-30, 단건 6). */
  const [bulkFiles, setBulkFiles] = useState<File[] | null>(null)
  const toast = useToast()
  const confirm = useConfirm()

  const [rows, setRows] = useState<BusinessCard[]>([])
  const [loading, setLoading] = useState(true)
  const [schemaMissing, setSchemaMissing] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<BusinessCard | null>(null)
  const [busy, setBusy] = useState(false)
  /** 「소유자 변경」 창이 열려 있나. 고를 사람과 함께 둔다. */
  const [ownerOpen, setOwnerOpen] = useState(false)
  const [ownerPick, setOwnerPick] = useState<number | null>(null)
  /** 여러 장 등록 창 — PDF·사진 묶음을 읽어 바로 담는다(2026-11-24). */
  const [bulkOpen, setBulkOpen] = useState(false)
  const [narrow, setNarrow] = useState(false)
  /** 고른 명함 — 선택 삭제(2026-11-25). */
  const [picked, setPicked] = useState<Set<number>>(new Set())
  /** 폰에서는 체크칸을 늘 두지 않는다 — 「선택」을 눌러야 나온다. */
  const [picking, setPicking] = useState(false)
  /** 필터 창 — 사업부·등록자·기간·가져오기를 한곳에서 고른다(2026-11-25). */
  const [filterOpen, setFilterOpen] = useState(false)
  /** 내 검토 대기 — 목록 위의 띠로만 보인다(명함첩에는 넣지 않는다). */
  const [drafts, setDrafts] = useState<BusinessCard[]>([])

  const filter = useMemo(() => filterFromQuery(params), [params])
  const today = new Date().toISOString()

  /** 폰이면 카드, 넓으면 표. 보드가 그 둘을 다르게 그렸다. */
  useEffect(() => {
    const check = () => setNarrow(window.innerWidth < 900)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  /**
   * **전부 볼 수 있는 사람인가** — super_admin 뿐이다(2026-12-02).
   * admin 도 제 것만 본다. 사업부 범위는 팀의 일이고 명함은 사람의 일이다.
   */
  const seesAllCards = isSuperRole(me)

  const load = useCallback(async () => {
    /**
     * **읽는 것부터 좁힌다** (2026-12-02).
     *
     * 화면에서 거르는 것만으로는 남의 명함이 브라우저까지 내려온다. super admin 이
     * 아니면 조회에 범위를 얹는다 — 주인이 나이거나, 내가 담은 줄(대신 담아 준 건의
     * 검토 띠가 그 줄을 쓴다. 목록에는 applyCardFilter 가 주인만 남긴다).
     * 주인 칸이 아직 없는 DB 에서는 담은 사람이 주인이므로 engineer_id 로만 좁힌다.
     * RLS 로도 같은 규칙을 거는 SQL 이 있다(db/cards_rls_20261202.sql, 미적용).
     */
    const myId = Number(me?.engineer_id ?? 0)
    const scope = <T extends { or: (f: string) => T; eq: (c: string, v: number) => T }>(q: T, hasOwner: boolean): T => {
      if (seesAllCards) return q
      return hasOwner
        ? q.or(`${OWNER_COLUMN}.eq.${myId},engineer_id.eq.${myId}`)
        : q.eq('engineer_id', myId)
    }
    const read = (cols: string, hasOwner: boolean) => scope(supabase
      .from('business_cards').select(cols)
      .is('deleted_at', null), hasOwner)
      .order('registered_at', { ascending: false })
      .limit(2000)
    // 범위 안에 아무것도 들 수 없는 사람(번호가 없다) — 조회를 아끼고 빈 목록으로 둔다.
    if (!seesAllCards && !(myId > 0)) { setRows([]); setDrafts([]); setLoading(false); return }
    // 아직 없는 칸이 섞여 있으면 42703 으로 **조회 전체가 거절된다** — 짧은 것으로 내려간다.
    let { data, error } = await read(SELECT_TRIES[0], true)
    for (let i = 1; i < SELECT_TRIES.length && error?.code === '42703'; i++) {
      ({ data, error } = await read(SELECT_TRIES[i], false))
    }
    if (error) {
      // 표가 아직 없으면 화면이 깨지는 대신 무엇을 돌려야 하는지 말해 준다.
      if (error.code === '42P01' || error.code === 'PGRST205') setSchemaMissing(true)
      else console.error('[cards] 목록을 읽지 못했다', error)
      setLoading(false)
      return
    }
    const all = (data ?? []) as unknown as BusinessCard[]
    // **승인된 줄만** 명함첩에 보인다. 검토 대기(draft)는 띠로만 알린다.
    setRows(all.filter(r => String(r.status ?? STATUS_ACTIVE) === STATUS_ACTIVE))
    setDrafts(all.filter(r => String(r.status ?? '') === STATUS_DRAFT && Number(r.engineer_id ?? 0) === Number(me?.engineer_id ?? -1)))
    setLoading(false)
  }, [supabase, me?.engineer_id, seesAllCards])

  useEffect(() => { void load() }, [load])

  const canSwitch = canSwitchDivision(me)
  const allowed = useMemo(
    () => visibleDivisions({ canSwitch, teamDivision: teamDivisionOf(me) }),
    [canSwitch, me],
  )
  // 소유자 「나」를 가리려면 내가 누구인지 함께 넘겨야 한다(2026-12-01).
  const shown = useMemo(
    () => applyCardFilter(rows, filter, allowed, me?.engineer_id ?? null, seesAllCards),
    [rows, filter, allowed, me?.engineer_id, seesAllCards],
  )

  /** 조건을 주소에 적는다 — 새로고침·공유에도 같은 화면이 뜬다. */
  const setFilter = (next: Partial<CardFilter>) => {
    router.replace(`/cards${queryFromFilter({ ...filter, ...next })}`, { scroll: false })
  }

  /** 등록자 목록 — 지금 보이는 명함에서 뽑는다(없는 사람을 고르게 하지 않는다). */
  const registrars = useMemo(() => {
    const m = new Map<number, string>()
    for (const c of rows) {
      const id = Number(c.engineer_id ?? 0)
      if (id > 0 && !m.has(id)) m.set(id, (c.registered_name ?? '').trim() || `#${id}`)
    }
    return [...m].sort((a, b) => a[1].localeCompare(b[1], 'ko'))
  }, [rows])

  /**
   * 등록자의 **지금 직급** — engineer_id → position. 열람 창의 「등록자 (이름 · 직급)」에 쓴다.
   * 명함에 박힌 것은 그때의 이름·팀뿐이라 직급은 여기서 조인한다(읽기만).
   */
  const [positions, setPositions] = useState<Map<number, string>>(new Map())
  /** 「명함 주인」으로 고를 수 있는 사람 — 재직자만. 소유자 필터·엑셀도 이 목록을 본다. */
  const [people, setPeople] = useState<{ engineer_id: number; name: string; position: string | null }[]>([])
  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from('engineers').select('engineer_id, name, position, resigned_date').order('name')
      const m = new Map<number, string>()
      const list: { engineer_id: number; name: string; position: string | null }[] = []
      for (const r of data ?? []) {
        const p = String(r.position ?? '').trim()
        if (p) m.set(Number(r.engineer_id), p)
        if (!isCurrentlyEmployed(r.resigned_date as string | null, today)) continue
        list.push({ engineer_id: Number(r.engineer_id), name: String(r.name ?? '').trim(), position: p || null })
      }
      setPositions(m)
      setPeople(list)
    })()
  }, [supabase, today])

  /**
   * 소유자 칸이 DB 에 있나 — 없으면 「명함 주인」 고르기와 「소유자 변경」을 **숨긴다**
   * (골라도 담기지 않는 칸을 보여 주지 않는다). 한 번만 묻는다.
   */
  const [ownerReady, setOwnerReady] = useState<boolean | null>(null)
  useEffect(() => {
    void (async () => {
      const { error } = await supabase.from('business_cards').select('owner_engineer_id').limit(1)
      setOwnerReady(!ownerColumnMissing(error))
    })()
  }, [supabase])

  /** engineer_id → 「이름 직급」. 엑셀의 소유자 열과 필터 칸이 함께 쓴다. */
  const peopleLabel = useMemo(
    () => new Map(people.map(pp => [pp.engineer_id, personLabel(pp)])),
    [people],
  )

  /** 가져오기 묶음 — 최근 10개(날짜·건수). 묶음 칸이 없으면 빈 목록이다. */
  const batches = useMemo(() => {
    const m = new Map<string, { count: number; day: string }>()
    for (const c of rows) {
      const id = String(c.import_batch_id ?? '')
      if (!id) continue
      const day = String(c.registered_at ?? '').slice(0, 10)
      const had = m.get(id)
      if (had) { had.count += 1; if (day > had.day) had.day = day }
      else m.set(id, { count: 1, day })
    }
    return [...m].sort((a, b) => b[1].day.localeCompare(a[1].day)).slice(0, 10)
  }, [rows])

  /** 고른 줄 가운데 **내가 지울 수 있는 것**과 그렇지 못한 수. */
  const pickedRows = useMemo(() => shown.filter(c => picked.has(c.card_id)), [shown, picked])
  const deletable = useMemo(() => pickedRows.filter(c => canDeleteCard(me, c)), [pickedRows, me])
  const skipped = pickedRows.length - deletable.length

  /** 보이는 줄이 모두 골라졌나 — 머리글 체크칸의 상태. */
  const allPicked = shown.length > 0 && shown.every(c => picked.has(c.card_id))
  const toggleAll = () => {
    setPicked(allPicked ? new Set() : new Set(shown.map(c => c.card_id)))
  }
  const togglePick = (id: number) => {
    setPicked(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  /** 고른 줄을 지운다 — 권한 밖은 빼고, 서버가 한 번 더 센다. */
  const deletePicked = async () => {
    if (deletable.length === 0) return
    const yes = await confirm({
      title: `명함 ${deletable.length}건을 지울까요?`,
      message: [
        '지운 명함은 목록에서 사라집니다.',
        skippedNotice(skipped),
      ].filter(Boolean).join('\n'),
      confirmText: '삭제',
      cancelText: '그대로 두기',
      variant: 'danger',
    })
    if (!yes) return
    setBusy(true)
    try {
      const res = await fetch('/api/cards/delete', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'cards', card_ids: deletable.map(c => c.card_id) }),
      })
      const json = await res.json() as { ok?: boolean; deleted?: number; skipped?: number; error?: string }
      if (!json?.ok) { toast.error(json?.error ?? '지우지 못했습니다'); return }
      toast.success(`${json.deleted ?? 0}건을 지웠습니다`)
      setPicked(new Set())
      await load()
    } catch {
      toast.error('지우지 못했습니다')
    } finally {
      setBusy(false)
    }
  }

  const call = async (body: Record<string, unknown>): Promise<boolean> => {
    setBusy(true)
    try {
      const res = await fetch('/api/business-card', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) { toast.error((json?.error as string) ?? `실패했습니다 (${res.status})`); return false }
      return true
    } catch (e) {
      console.error('[cards] 보내지 못했다', e)
      toast.error('네트워크 오류로 보내지 못했습니다')
      return false
    } finally {
      setBusy(false)
    }
  }

  const save = async (form: CardForm): Promise<boolean> => {
    const patch: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(form)) {
      if (k === 'division' || k === 'input_method' || k === 'owner_engineer_id') continue
      patch[k] = v
    }
    /**
     * 남의 이름으로 담을 때는 **한 번 묻는다**(2026-12-01). 잘못 고른 채로 담으면
     * 그 명함이 남의 인맥으로 세어지고, 되돌리려면 소유자 변경을 다시 해야 한다.
     */
    const owner = form.owner_engineer_id ?? me?.engineer_id ?? null
    if (!editing && owner != null && owner !== Number(me?.engineer_id ?? 0)) {
      const yes = await confirm({
        title: '다른 사람 이름으로 등록',
        message: proxyCreateQuestion(peopleLabel.get(owner) ?? '', 1),
        confirmText: '등록', cancelText: '그만두기',
      })
      if (!yes) return false
    }
    const ok = editing
      ? await call({ action: 'update', card_id: editing.card_id, patch, division: form.division })
      : await call({ action: 'create', patch, division: form.division, input_method: form.input_method, owner_engineer_id: owner })
    if (!ok) return false
    // 고친 것이면 **창을 닫지 않는다** — 창이 열람 모드로 돌아가 고친 값을 보여 준다.
    if (!editing) { setFormOpen(false); setEditing(null) }
    await load()
    toast.success(editing ? '고쳤습니다' : `${form.name} 명함을 담았습니다`)
    return true
  }

  /**
   * 고른 명함의 **주인을 옮긴다** (2026-12-01).
   *
   * 누가 할 수 있는지는 **라우트가 다시 판정한다**(주인 본인·등록자·admin). 화면은
   * 고른 id 만 보내고, 권한 밖이라 빠진 수를 받아 그대로 알린다.
   */
  const moveOwner = async () => {
    const to = ownerPick
    if (!to || picked.size === 0 || busy) return
    setBusy(true)
    try {
      const res = await fetch('/api/cards/owner', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ card_ids: [...picked], owner_engineer_id: to }),
      })
      const json = await res.json() as { ok?: boolean; moved?: number; skipped?: number; error?: string }
      if (!json?.ok) { toast.error(json?.error ?? '주인을 옮기지 못했습니다'); return }
      toast.success(`${json.moved ?? 0}건의 주인을 ${peopleLabel.get(to) ?? ''} 으로 옮겼습니다${json.skipped ? ` · 권한 밖 ${json.skipped}건 제외` : ''}`)
      setOwnerOpen(false)
      setPicked(new Set())
      await load()
    } finally {
      setBusy(false)
    }
  }

  /** 검토 대기를 통째로 버린다 — 읽은 글자가 사라진다. */
  const discardDrafts = async () => {
    const batch = draftBatch(drafts)
    if (!batch) return
    const ok = await confirm({
      title: '검토 대기를 버릴까요?',
      message: discardQuestion(drafts.length),
      confirmText: '버리기', cancelText: '그대로 두기', variant: 'danger',
    })
    if (!ok) return
    setBusy(true)
    try {
      const res = await fetch('/api/cards/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'discard', import_batch_id: batch }),
      })
      const json = await res.json() as { ok?: boolean; discarded?: number; error?: string }
      if (!json?.ok) { toast.error(json?.error ?? '버리지 못했습니다'); return }
      toast.success(`${json.discarded ?? 0}장을 버렸습니다`)
      await load()
    } catch {
      toast.error('버리지 못했습니다')
    } finally {
      setBusy(false)
    }
  }

  /** 열람 창의 「삭제」 — 고른 줄 지우기와 **같은 라우트**를 쓴다(권한도 같다). */
  const deleteOne = async (card: BusinessCard) => {
    const ok = await confirm({
      title: `${card.name} 명함을 지울까요?`,
      message: '지운 명함은 목록에서 사라집니다.',
      confirmText: '삭제', cancelText: '그대로 두기', variant: 'danger',
    })
    if (!ok) return
    setBusy(true)
    try {
      const res = await fetch('/api/cards/delete', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'cards', card_ids: [card.card_id] }),
      })
      const json = await res.json() as { ok?: boolean; deleted?: number; error?: string }
      if (!json?.ok || !json.deleted) { toast.error(json?.error ?? '지우지 못했습니다'); return }
      setFormOpen(false); setEditing(null)
      await load()
      toast.success('지웠습니다')
    } catch {
      toast.error('지우지 못했습니다')
    } finally {
      setBusy(false)
    }
  }

  const openNew = () => { setEditing(null); setFormOpen(true) }
  const openCard = (c: BusinessCard) => { setEditing(c); setFormOpen(true) }

  if (!authorized) return <AccessGate loading={guardLoading} />

  if (schemaMissing) {
    return (
      <main style={{ padding: 24, background: PAGE_BG, minHeight: '100vh' }}>
        <div style={{ background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.card, padding: '18px 20px', maxWidth: 560 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: TEXT, marginBottom: 8 }}>명함 표가 아직 없습니다</div>
          <div style={{ fontSize: 13, color: SUB, lineHeight: 1.8 }}>
            <code>db/business_cards_20261123.sql</code> 을 먼저 적용해 주세요.
          </div>
        </div>
      </main>
    )
  }

  /** 걸려 있는 조건 수 — 「필터」 단추의 숫자. 검색어는 제 칸이 따로 있어 세지 않는다. */
  const filterCount = [
    filter.division, filter.engineerId > 0 ? '1' : '', filter.from, filter.to, filter.batch,
  ].filter(Boolean).length

  const header = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <b style={{ fontSize: 18, color: TEXT, letterSpacing: '-0.3px' }}>명함</b>
      <span style={{ fontSize: 12, color: SUB }}>전사 · {shown.length}장</span>
      <span style={{ flex: 1 }} />
      <input
        value={filter.q}
        onChange={e => setFilter({ q: e.target.value })}
        placeholder="이름 · 회사 · 부서 · 전화 · 이메일"
        style={{
          width: narrow ? '100%' : 300, height: 34, padding: '0 10px', boxSizing: 'border-box',
          border: `1px solid ${BORDER}`, borderRadius: R.control, fontSize: 13, color: TEXT,
          background: CARD_BG, outline: 'none', fontFamily: 'inherit',
        }} />

      {/* 소유자 — 가장 자주 바꾸는 조건이라 바에 둔다. 기본은 **나**다.
          2026-12-02 — **super admin 에게만** 선다. 그 밖의 사람은 고를 것이 없다(제 것만 본다). */}
      {seesAllCards && (
      <div style={{ display: 'inline-flex', border: `1px solid ${BORDER}`, borderRadius: R.control, overflow: 'hidden', height: 34, flexShrink: 0 }}>
        {([['me', '내 명함'], ['all', '전체']] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setFilter({ owner: k })}
            style={{
              padding: '0 12px', border: 'none', fontSize: 12, fontFamily: 'inherit',
              fontWeight: filter.owner === k ? 700 : 500,
              background: filter.owner === k ? BLUE : CARD_BG,
              color: filter.owner === k ? CARD_BG : SUB, cursor: 'pointer',
            }}>{label}</button>
        ))}
        {typeof filter.owner === 'number' && (
          <span style={{ padding: '0 12px', display: 'flex', alignItems: 'center', fontSize: 12, fontWeight: 700, background: BLUE, color: CARD_BG }}>
            {peopleLabel.get(filter.owner) ?? `#${filter.owner}`}
          </span>
        )}
      </div>
      )}

      {/* 필터 — 고객사 목록과 같은 단추·아이콘. 걸려 있으면 숫자가 붙는다. */}
      <button type="button" onClick={() => setFilterOpen(true)} title="필터" aria-label="필터"
        onMouseEnter={e => { e.currentTarget.style.borderColor = BLUE }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = BORDER }}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 5, height: 34, padding: '0 10px',
          border: `1px solid ${BORDER}`, borderRadius: R.control, background: CARD_BG,
          color: TEXT_LABEL, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
          transition: 'border-color 0.15s ease', flexShrink: 0,
        }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 5h18l-7 8v6l-4-2v-4z" />
        </svg>
        필터
        {filterCount > 0 && (
          <span style={{ fontSize: 11, fontWeight: 700, color: BLUE, background: BLUE_TINT, borderRadius: R.pill, padding: '1px 7px' }}>
            {filterCount}
          </span>
        )}
      </button>

      {/* 엑셀 — 시스템 공통 아이콘 버튼(components/common/ExcelIconButton.tsx).
          이 줄의 다른 단추들이 34px 이라 크기만 맞춘다. */}
      {/* 내려받는 줄은 **지금 보고 있는 줄 그대로**다(shown) — 목록은 쪽을 나누지 않으므로
          화면에 보이는 것이 곧 조건에 맞는 전부다. 파일 이름에도 그 조건을 적는다. */}
      <ExcelIconButton size={34}
        onClick={() => void exportCardXlsx(shown, today, {
          owners: peopleLabel,
          fileName: cardFileName(filter, today, filter.owner === 'me' ? peopleLabel.get(Number(me?.engineer_id ?? 0)) : typeof filter.owner === 'number' ? peopleLabel.get(filter.owner) : null),
        })}
        disabled={shown.length === 0} count={shown.length} />

      {narrow && (
        <button type="button" style={btn(picking)}
          onClick={() => { setPicking(v => !v); setPicked(new Set()) }}>
          {picking ? '선택 끝' : '선택'}
        </button>
      )}
      <button type="button" style={btn(true)} onClick={openNew}>＋ 명함</button>
    </div>
  )

  return (
    <main style={{ padding: narrow ? '12px 12px 96px' : 16, background: PAGE_BG, minHeight: '100vh', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {header}

      {/* 검토 대기 띠 — 시안 3번째 패널. 내 대기 줄이 있을 때만 선다. */}
      {drafts.length > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px',
          borderRadius: R.card, background: '#fff7ed', border: '1px solid #fed7aa', flexWrap: 'wrap',
        }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <b style={{ fontSize: 14, color: TEXT }}>{pendingBannerLabel(drafts.length)}</b>
            <div style={{ fontSize: 12, color: SUB, marginTop: 2 }}>
              {draftLabel(drafts)} · 검토 대기는 목록·엑셀에 나오지 않습니다
            </div>
          </div>
          <button type="button" style={btn()} onClick={() => router.push(`/cards/import?batch=${draftBatch(drafts)}`)}>
            이어서
          </button>
          <button type="button" style={{ ...btn(), color: DANGER, borderColor: '#fecaca' }}
            disabled={busy} onClick={() => void discardDrafts()}>
            버리기
          </button>
        </div>
      )}

      {/* 고른 것이 있으면 검은 띠 — 고객사 목록의 선택 바와 같은 모양이다. */}
      {picked.size > 0 && (
        <div className="ems-bulk-bar"
          style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '9px 14px',
            background: TEXT, color: CARD_BG, fontSize: 12, flexWrap: 'wrap', flexShrink: 0,
            borderRadius: R.control,
          }}>
          <b style={{ fontWeight: 700 }}>{selectionTitle(picked.size)}</b>
          {skipped > 0 && (
            <span style={{ color: MUTED }}>{skippedNotice(skipped)}</span>
          )}
          <span style={{ width: 1, height: 16, background: BAR_LINE, margin: '0 4px' }} />
          <button type="button" disabled={busy || deletable.length === 0}
            title={deletable.length === 0 ? '지울 수 있는 명함이 없습니다' : '고른 명함을 지웁니다'}
            onClick={() => void deletePicked()}
            style={{
              height: 26, padding: '0 10px', borderRadius: R.icon,
              border: `1px solid ${BAR_LINE}`, background: 'transparent',
              color: busy || deletable.length === 0 ? MUTED : CARD_BG,
              fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
              cursor: busy || deletable.length === 0 ? 'not-allowed' : 'pointer',
            }}>
            삭제
          </button>
          {/* 소유자 변경 — **super admin 만**(2026-12-02). 라우트가 다시 판정한다. */}
          {ownerReady !== false && canChangeCardOwner(me) && (
            <button type="button" disabled={busy || people.length === 0}
              title="고른 명함의 주인을 옮깁니다"
              onClick={() => setOwnerOpen(true)}
              style={{
                height: 26, padding: '0 10px', borderRadius: R.icon,
                border: `1px solid ${BAR_LINE}`, background: 'transparent',
                color: busy ? MUTED : CARD_BG,
                fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
                cursor: busy ? 'not-allowed' : 'pointer',
              }}>
              소유자 변경
            </button>
          )}
          <button type="button" onClick={() => setPicked(new Set())}
            style={{
              height: 26, padding: '0 10px', borderRadius: R.icon,
              border: `1px solid ${BAR_LINE}`, background: 'transparent', color: CARD_BG,
              fontSize: 12, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
            }}>
            선택 해제
          </button>
        </div>
      )}

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: SUB, fontSize: 13 }}>불러오는 중…</div>
      ) : shown.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', color: SUB, fontSize: 13 }}>
          {rows.length === 0 ? '담긴 명함이 없습니다 — 「＋ 명함 등록」으로 시작하세요' : '조건에 맞는 명함이 없습니다'}
        </div>
      ) : narrow ? (
        /* ── 폰 — 카드 한 줄(보드 ①) ── */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* 폰에서 「선택」을 켜면 머리줄에 전체 고르기가 선다. */}
          {picking && shown.length > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: TEXT_LABEL, padding: '2px 2px' }}>
              <input type="checkbox" checked={allPicked} onChange={toggleAll} style={{ cursor: 'pointer' }} />
              모두 고르기
            </label>
          )}
          {shown.map(c => (
            <div key={c.card_id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {picking && (
                <input type="checkbox" checked={picked.has(c.card_id)}
                  onChange={() => togglePick(c.card_id)}
                  aria-label={`${c.name} 고르기`} style={{ cursor: 'pointer', flexShrink: 0 }} />
              )}
            <button type="button" onClick={() => openCard(c)}
              style={{
                flex: 1, minWidth: 0,
                background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.card, padding: '12px 14px',
                display: 'flex', flexDirection: 'column', gap: 3, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
              }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <b style={{ fontSize: 15, color: TEXT }}>{c.name}<En value={c.name_en} /></b>
                <span style={{ fontSize: 12, color: SUB }}>{c.position ?? ''}</span>
              </div>
              <div style={{ fontSize: 13, color: TEXT_LABEL }}>
                {[c.company, c.department].filter(Boolean).join(' · ') || '—'}
                <En value={c.company_en} />
              </div>
              <div style={{ fontSize: 12, color: SUB, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {/* 휴대폰이 없으면 회사 전화를 대신. 둘 다 없으면 아무것도 적지 않는다. */}
                {(() => {
                  const got = displayPhone(c)
                  if (!got) return null
                  return (
                    <span style={{ color: BLUE }}>
                      {got.isCompany && (
                        <span style={{ color: SUB, marginRight: 3 }}>{COMPANY_PHONE_MARK}</span>
                      )}
                      {got.number}
                    </span>
                  )
                })()}
                <span>등록 {shortDay(c.registered_at)}</span>
                <span>{c.division}</span>
              </div>
            </button>
            </div>
          ))}
        </div>
      ) : (
        /* ── PC — 표 ── */
        <div style={{ background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.card, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
            <thead>
              <tr style={{ background: '#f9fafb' }}>
                <th style={{ ...th, width: 34, paddingRight: 0 }}>
                  <input type="checkbox" checked={allPicked} onChange={toggleAll}
                    aria-label="모두 고르기" style={{ cursor: 'pointer' }} />
                </th>
                <th style={th}>등록일</th><th style={th}>회사</th><th style={th}>부서</th>
                <th style={th}>이름</th><th style={th}>직급</th><th style={th}>전화번호</th>
                <th style={th}>이메일</th><th style={th}>사업부</th><th style={th}>등록자</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(c => (
                /* 호버·고른 줄이 **같은 링**이다(2026-11-26 묶음2 D) — 전에는 호버에
                   바탕만 깔리고 고른 줄(체크)에는 표시가 없었다. */
                <tr key={c.card_id} className="ems-row-hover ems-pick"
                  aria-selected={picked.has(c.card_id)}
                  style={{ height: ROW_H, cursor: 'pointer' }}
                  onClick={() => openCard(c)}>
                  {/* 체크칸은 줄 열기와 섞이지 않게 눌림을 여기서 멈춘다. */}
                  <td style={{ ...td, paddingRight: 0 }} onClick={e => e.stopPropagation()}>
                    <input type="checkbox" checked={picked.has(c.card_id)}
                      onChange={() => togglePick(c.card_id)}
                      aria-label={`${c.name} 고르기`} style={{ cursor: 'pointer' }} />
                  </td>
                  <td style={{ ...td, color: SUB }}>{shortDay(c.registered_at)}</td>
                  {/* 회사·부서는 한 줄 말줄임 + 영문 아랫줄. 전체는 호버(title)로 본다. */}
                  <td style={{ ...td, ...wrapCell, minWidth: 220 }} title={[c.company, c.company_en].filter(Boolean).join(' ')}>
                    <span style={clamp1}>{c.company || '—'}</span>
                    <Under value={c.company_en} same={c.company} />
                  </td>
                  <td style={{ ...td, ...wrapCell }} title={c.department ?? ''}>
                    <span style={clamp1}>{c.department || '—'}</span>
                  </td>
                  <td style={{ ...td, ...wrapCell }}>
                    <b>{c.name}</b>
                    <Under value={c.name_en} same={c.name} />
                  </td>
                  <td style={{ ...td, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }}
                    title={c.position ?? ''}>{c.position || '—'}</td>
                  {/* 휴대폰이 없으면 회사 전화를 대신 보여 준다(앞에 작은 「회사」). */}
                  <td style={{ ...td, color: BLUE }}>
                    {(() => {
                      const got = displayPhone(c)
                      if (!got) return '—'
                      return (
                        <>
                          {got.isCompany && (
                            <span style={{ fontSize: 11, color: SUB, marginRight: 4 }}>{COMPANY_PHONE_MARK}</span>
                          )}
                          <a href={`tel:${got.number}`} onClick={e => e.stopPropagation()}
                            className="card-link" style={{ color: BLUE }}>{got.number}</a>
                        </>
                      )
                    })()}
                  </td>
                  <td style={td}>
                    {c.email ? <a href={`mailto:${c.email}`} onClick={e => e.stopPropagation()} className="card-link" style={{ color: TEXT }}>{c.email}</a> : '—'}
                  </td>
                  <td style={td}>{c.division}</td>
                  <td style={td}>
                    {registrarLabel(c)}
                    {/* 대신 담아 준 건 — 주인과 등록자가 다르면 주인을 아랫줄에 적는다(2026-12-01). */}
                    {ownerIdOf(c) !== Number(c.engineer_id ?? 0) && (
                      <div style={{ fontSize: 11, color: SUB }}>
                        {`주인 ${peopleLabel.get(ownerIdOf(c) ?? 0) ?? ''}`}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!narrow && (
        <div style={{ fontSize: 12, color: SUB, lineHeight: 1.8 }}>
          줄을 누르면 명함을 펼쳐 봅니다. 여러 장을 지우려면 왼쪽 네모를 골라 주세요.
        </div>
      )}
      {/* 폰 — 우하단 고정 버튼(보드 ①) */}
      {narrow && (
        <button type="button" onClick={openNew}
          style={{
            position: 'fixed', right: 16, bottom: 16, height: 48, padding: '0 18px', borderRadius: R.pill,
            background: BLUE, color: '#fff', border: 'none', fontWeight: 700, fontSize: 14, cursor: 'pointer',
            boxShadow: '0 6px 16px rgba(35,78,162,0.35)', fontFamily: 'inherit', zIndex: 20,
          }}>
          ＋ 명함 등록
        </button>
      )}

      {formOpen && (
        <CardFormModal
          key={editing?.card_id ?? 'new'}
          initial={editing}
          existing={rows}
          defaultDivision={defaultDivision(me)}
          busy={busy}
          canDelete={editing ? canDeleteCard(me, editing) : false}
          registrarPosition={editing ? positions.get(Number(editing.engineer_id ?? 0)) : null}
          people={people}
          meId={me?.engineer_id ?? null}
          ownerReady={ownerReady !== false}
          onSave={save}
          onOpenExisting={c => { setEditing(c) }}
          onDelete={() => { if (editing) void deleteOne(editing) }}
          /* 고른 파일을 **그대로** 들려 보낸다(2026-11-30, 단건 6) — 검토 화면에서 다시 고르게 하지 않는다. */
          onBulk={files => { setFormOpen(false); setEditing(null); setBulkFiles(files); setBulkOpen(true) }}
          onClose={() => { setFormOpen(false); setEditing(null) }}
        />
      )}

      {bulkOpen && (
        <BulkImportModal
          division={filter.division || teamDivisionOf(me)}
          initialFiles={bulkFiles}
          onClose={() => { setBulkOpen(false); setBulkFiles(null) }}
        />
      )}

      {/* 소유자 변경 — 고른 줄의 주인을 한 사람으로 옮긴다. */}
      {ownerOpen && (
        <ModalOverlay onClose={() => setOwnerOpen(false)}>
          <ModalCard width={380} title="소유자 변경"
            footer={{
              right: (
                <>
                  <button type="button" style={btn()} onClick={() => setOwnerOpen(false)}>취소</button>
                  <button type="button" style={btn(true)} disabled={busy || ownerPick == null}
                    onClick={() => void moveOwner()}>옮기기</button>
                </>
              ),
            }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, color: SUB, lineHeight: 1.7 }}>
                {`고른 ${picked.size}건의 주인을 옮깁니다. 담은 사람(등록자)은 그대로 남습니다.`}
              </div>
              <select value={ownerPick ?? ''} onChange={e => setOwnerPick(e.target.value ? Number(e.target.value) : null)}
                style={{
                  height: 34, padding: '0 10px', border: `1px solid ${BORDER}`, borderRadius: R.control,
                  fontSize: 13, color: TEXT, background: CARD_BG, fontFamily: 'inherit',
                }}>
                <option value="">받을 사람을 고르세요</option>
                {people.map(pp => (
                  <option key={pp.engineer_id} value={pp.engineer_id}>
                    {`${personLabel(pp)}${pp.engineer_id === Number(me?.engineer_id ?? 0) ? ' (나)' : ''}`}
                  </option>
                ))}
              </select>
              <div style={{ fontSize: 11, color: MUTED, lineHeight: 1.7 }}>
                주인 본인 · 등록자 · 관리자만 옮길 수 있습니다 — 권한 밖인 건은 빠집니다.
              </div>
            </div>
          </ModalCard>
        </ModalOverlay>
      )}

      {filterOpen && (
        <CardFilterModal
          value={filter}
          /* 「명함 주인」 고르기는 super admin 에게만 — 그 밖의 사람은 고를 것이 없다. */
          options={{ divisions: allowed, registrars, batches, people: seesAllCards ? people : [] }}
          today={today}
          meId={me?.engineer_id ?? null}
          // 미리 보는 수도 **같은 함수**로 센다 — 창에서 본 수와 목록의 수가 어긋나지 않는다.
          matchCount={next => applyCardFilter(rows, next, allowed, me?.engineer_id ?? null, seesAllCards).length}
          onApply={next => { setPicked(new Set()); setFilter(next) }}
          onClose={() => setFilterOpen(false)}
        />
      )}
    </main>
  )
}

// useSearchParams 는 **Suspense 경계 안에서만** 쓸 수 있다 — 없으면 빌드가 멈춘다
// (prerender 중 "should be wrapped in a suspense boundary"). 다른 화면과 같은 패턴이다.
export default function CardsPage() {
  return (
    <Suspense fallback={null}>
      <CardsPageInner />
    </Suspense>
  )
}
