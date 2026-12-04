// 고객사 **바꾸기 한 길** — 상태·대리점·분류·사업장·담당자·장비 (2026-11-23).
//
// ── 왜 라우트인가 ─────────────────────────────────────────────────────────
//   지금까지 이 저장들은 **브라우저에서 바로** customers·contacts·devices 를 고쳤다.
//   두 가지가 걸린다.
//     (가) 사건을 적을 수 없다. customer_events 는 RLS 로 service role 만 쓴다
//          (db/customer_events_20261120.sql) — 누가 무엇을 바꿨는지 남지 않았다.
//     (나) 레포 규칙이 「쓰기는 service role 라우트에서만」이다.
//   그래서 저장과 **사건 기록을 한 자리에서** 한다. 사건의 before 는 라우트가 DB 에서
//   직접 읽은 값이다 — 화면이 보내 준 값을 믿지 않는다.
//
// ── 누가 쓸 수 있나 ───────────────────────────────────────────────────────
//   **로그인한 직원 전원**(2026-11-23 지시). 종전에 슈퍼관리자만 할 수 있던 이동·병합도
//   열렸다. 그대로 잠겨 있는 것은 **지우는 쪽**이다 — 회사→대리점 전환·삭제·복구.
//   퇴사자는 들어오지 못한다(lib/apiCaller.ts 가 401).
//
// ── 바꿀 수 있는 칸은 못 박는다 ───────────────────────────────────────────
//   화면이 보낸 patch 를 그대로 쓰지 않는다. 칸 이름을 흰 목록으로 거른다 —
//   그러지 않으면 is_parent·deleted_at 같은 칸까지 아무나 바꿀 수 있다.

import { NextResponse } from 'next/server'
import { dbMessage } from '@/lib/apiError'
import { loadCaller } from '@/lib/apiCaller'
import { loadTeamPerms, attachTeamPerm } from '@/lib/teamPermsServer'
import { canViewCustomers, canViewPipeline, canViewQuote } from '@/lib/permissions'
import { disposePatch, restorePatch, DEVICE_IN_USE } from '@/lib/deviceStatus'
import { toInstallWrite } from '@/lib/deviceInstall'
import { todayKST } from '@/lib/date'
import { forecastPatch, type ForecastNow, type LinkedQuote } from '@/lib/forecastSync'
import { recordStageChange } from '@/lib/opportunityStageHistory'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  fieldChanges, writeCustomerEvents, WORK_EVENT_TYPES,
  type CustomerEventRow, type CustomerEventType, type FieldChange,
} from '@/lib/customerEvents'

const TAG = 'customer-change'

/**
 * 수리 완료가 만드는 **영업활동의 종류**. 목록(activity_types)에도 같은 글자가 있어야
 * 활동 현황의 거르기·색이 맞는다(db/activity_type_as_20261126.sql).
 */
const REPAIR_ACTIVITY_TYPE = 'A/S'

/** 사업장 줄에서 고칠 수 있는 칸. 그 밖의 칸은 버린다. */
const SITE_COLUMNS: Record<string, string> = {
  company_name: '회사·사업장 이름',
  site_name: '사업장명',
  address: '주소',
  region1: '지역1',
  region2: '지역2',
  agency_customer_id: '대리점',
  status: '상태',
  note: '메모',
  parent_customer_id: '소속 회사',
  latitude: '위도',
  longitude: '경도',
}
/** 담당자 칸. */
const CONTACT_COLUMNS: Record<string, string> = {
  name: '이름', department: '부서', position: '직급', phone: '전화', email: '이메일',
  // 2026-11-25 — 명함과 같은 칸. db/contacts_fields_20261125.sql 이 더한다.
  name_en: '영문 이름', mobile: '휴대폰', fax: '팩스', memo: '메모',
}

/** 아직 없을 수 있는 담당자 칸 — SQL 적용 전에는 빼고 담는다. */
const CONTACT_NEW = ['name_en', 'mobile', 'fax', 'memo'] as const
/** 장비 칸 — 사진·패킹리스트는 저장소를 거치므로 여기서 다루지 않는다. */
const DEVICE_COLUMNS: Record<string, string> = {
  device_name: '라인업', device_name2: '모델', option: '옵션', serial_number: 'S/N',
  program: '소프트웨어', install_date: '납입일', category: '계열',
  // 2026-11-26 — 마스터 밖 값으로 적었는가(db/equipment_master_20261126.sql 이 더한다).
  master_pending: '마스터 밖',
  // 납품 예정 장비(E) — 설치 예정월. 칸이 없으면 아래 dropMissingDeviceColumns 가 뺀다.
  install_due_month: '설치 예정월',
}
/**
 * 납입 시점 한 쌍 — 2026-12-04(db/devices_install_at_20261204.sql).
 *
 * **흰 목록에는 넣고 사건의 변경 목록에는 넣지 않는다.** 아래 fieldChanges 는
 * DEVICE_COLUMNS 를 쓰는데, 거기 더하면 장비를 등록할 때마다 사건 한 줄에
 * 「납입 시점 2016-03-01T00:00:00+00:00」·「납입 날짜까지 true」 두 줄이 더 붙는다 —
 * 같은 일을 `install_date`(납입일) 한 줄이 이미 적는다.
 */
const DEVICE_INSTALL_PAIR: Record<string, string> = {
  install_at: '납입 시점', install_day_known: '납입 날짜까지',
}

/** 장비 표에 **아직 없을 수 있는** 칸 — SQL 적용 전에는 빼고 담는다. */
const DEVICE_NEW: readonly string[] = ['master_pending', 'install_due_month', 'created_by']
let deviceNewKnown: boolean | null = null
/**
 * 납입 시점 한 쌍은 **따로 묻는다** — 위 셋과 다른 SQL 로 생겼으므로 한쪽이 있고
 * 다른 쪽이 없을 수 있다. `master_pending` 하나로 둘 다 판정하면 거짓말이 된다.
 */
const DEVICE_INSTALL_NEW: readonly string[] = ['install_at', 'install_day_known']
let installNewKnown: boolean | null = null

/**
 * 장비의 새 칸이 아직 없으면 빼고 담는다(2026-11-26) — 담당자 쪽과 같은 길이다.
 * 한 칸 때문에 **장비 등록 전체가 거절되는** 일은 없어야 한다.
 */
async function dropMissingDeviceColumns(
  patch: Record<string, unknown>,
  sb: SupabaseClient,
): Promise<Record<string, unknown>> {
  if (deviceNewKnown == null) {
    const { error } = await sb.from('devices').select('master_pending').limit(1)
    deviceNewKnown = !(error != null && (error.code === '42703' || error.code === 'PGRST204' || error.code === 'PGRST205'))
    if (!deviceNewKnown) {
      console.warn('[customer-change] 장비 새 칸이 아직 없다 — db/equipment_master_20261126.sql·devices_delivery_20261126.sql 전까지 빼고 담는다')
    }
  }
  if (installNewKnown == null) {
    const { error } = await sb.from('devices').select('install_at').limit(1)
    installNewKnown = !(error != null && (error.code === '42703' || error.code === 'PGRST204' || error.code === 'PGRST205'))
    if (!installNewKnown) {
      console.warn('[customer-change] 납입 시점 칸이 아직 없다 — db/devices_install_at_20261204.sql 전까지 빼고 담는다')
    }
  }
  if (deviceNewKnown && installNewKnown) return patch
  const out = { ...patch }
  if (!deviceNewKnown) for (const f of DEVICE_NEW) delete out[f]
  if (!installNewKnown) for (const f of DEVICE_INSTALL_NEW) delete out[f]
  return out
}

/**
 * 담당자 표에 **아직 없는 칸은 빼고** 담는다 (2026-11-25).
 * db/contacts_fields_20261125.sql 을 돌리기 전에 그 칸을 같이 보내면 PGRST204 로
 * **담기 전체가 거절된다** — 영문 이름 때문에 담당자를 못 담는 일은 없어야 한다.
 * 한 번만 물어보고 과정이 사는 동안 기억한다(명함 영문 칸과 같은 길).
 */
let contactNewKnown: boolean | null = null
async function dropMissingContactColumns(
  patch: Record<string, unknown>,
  sb: SupabaseClient,
): Promise<Record<string, unknown>> {
  if (contactNewKnown == null) {
    const { error } = await sb.from('contacts').select('name_en').limit(1)
    contactNewKnown = !(error != null && (error.code === '42703' || error.code === 'PGRST204' || error.code === 'PGRST205'))
    if (!contactNewKnown) {
      console.warn('[customer-change] 담당자 새 칸이 아직 없다 — db/contacts_fields_20261125.sql 전까지 빼고 담는다')
    }
  }
  if (contactNewKnown) return patch
  const out = { ...patch }
  for (const f of CONTACT_NEW) delete out[f]
  return out
}

/** 흰 목록에 있는 칸만 남긴다. */
function pick(patch: Record<string, unknown>, allowed: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(patch ?? {})) if (k in allowed) out[k] = v
  return out
}

const bad = (message: string) => NextResponse.json({ error: message }, { status: 400 })

// ── 문턱 (2026-12-02, 5절 — 보안 중-1) ──────────────────────────────────
/**
 * **이 라우트는 로그인만 보고 있었다.**
 *
 * 쓰기 action 이 스물인데(회사·사업장·담당자·장비 고치기, 장비 폐기, 수리 완료,
 * 포캐스트 연결) 문턱은 「로그인했나」 하나였고, 쓰기는 service role 이라 **RLS 도**
 * **지나지 않는다**. 고객 메뉴가 없는 직원도 id 만 알면 아무 회사를 고칠 수 있었다.
 * 화면은 이미 메뉴 권한을 물어보는데 라우트만 열려 있던 셈이다 — 그 둘을 맞춘다.
 *
 * 묶음은 둘이다.
 *   customers  고객 자료를 고치는 일 — 고객 영역이 열려 있어야 한다
 *              (고객사·20 수리·쇼룸·의뢰서·활동 현황 중 하나라도 켜 있으면 열린다
 *               — lib/menuPerms.ts 의 DERIVED_PERMS).
 *   deal       견적·포캐스트를 잇는 일 — 그 셋 중 하나면 된다. 고객 화면에서도,
 *              견적 화면에서도, 포캐스트 칸반에서도 부르기 때문이다.
 *
 * 모르는 action 은 **막는다**(열거에 없으면 거절) — 새 action 을 더할 때 문턱을
 * 함께 적게 만드는 쪽이, 조용히 열린 채로 두는 쪽보다 낫다.
 */
const DEAL_ACTIONS = new Set(['forecast-sync', 'quote-forecast-link', 'log-event'])

/** 403 — 무엇을 하려 했는지 로그에만 남긴다. */
const forbidden = () => NextResponse.json({ error: '권한이 없습니다' }, { status: 403 })

/** 숫자 id 목록으로 다듬는다(빈 값·문자·중복을 버린다). */
function ids(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  const out = new Set<number>()
  for (const v of raw) {
    const n = Number(v)
    if (Number.isInteger(n) && n > 0) out.add(n)
  }
  return [...out]
}

export async function POST(req: Request) {
  const { error: authError, caller, sb } = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (authError) return authError

  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body) return bad('요청을 읽지 못했습니다')
  const action = String(body.action ?? '')
  const now = new Date().toISOString()
  const actor = caller.engineer_id

  // ── 문턱 — 위 설명. 팀 권한은 **지금** 읽는다(권한을 바꾸면 바로 들어야 한다).
  const who = attachTeamPerm(await loadTeamPerms({ fresh: true }), caller)
  const allowed = DEAL_ACTIONS.has(action)
    ? (canViewQuote(who) || canViewPipeline(who) || canViewCustomers(who))
    : canViewCustomers(who)
  if (!allowed) {
    console.warn(`[${TAG}] 권한 없는 요청`, { action, by: caller.email })
    return forbidden()
  }

  /** 사건 한 줄 만들기 — actor·시각은 **세션에서** 넣는다. */
  const event = (customerId: number, type: CustomerEventType, payload: Record<string, unknown>): CustomerEventRow =>
    ({ customer_id: customerId, event_type: type, occurred_at: now, actor_engineer_id: actor, payload })

  // ── 고른 사업장들의 칸 하나 ───────────────────────────────────────────
  if (action === 'site-status' || action === 'site-agency') {
    const targets = ids(body.ids)
    if (targets.length === 0) return bad('바꿀 사업장을 고르세요')

    const isStatus = action === 'site-status'
    const column = isStatus ? 'status' : 'agency_customer_id'
    const value = isStatus
      ? String(body.status ?? '').trim()
      : (body.agencyId == null ? null : Number(body.agencyId))
    if (isStatus && !value) return bad('바꿀 상태를 고르세요')

    // 지금 값 — 사건의 before 다. 이름까지 읽어 두면 화면이 id 를 풀지 않아도 된다.
    const { data: beforeRows, error: readErr } = await sb
      .from('customers')
      .select('customer_id, company_name, status, agency_customer_id')
      .in('customer_id', targets)
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })

    const { error: upErr } = await sb.from('customers').update({ [column]: value }).in('customer_id', targets)
    if (upErr) return NextResponse.json({ error: dbMessage(upErr, TAG) }, { status: 500 })

    // 대리점 이름 — 사건에 id 만 남기면 나중에 읽을 수 없다.
    const agencyIds = new Set<number>()
    for (const r of beforeRows ?? []) if (r.agency_customer_id != null) agencyIds.add(Number(r.agency_customer_id))
    if (!isStatus && value != null) agencyIds.add(Number(value))
    const names = new Map<number, string>()
    if (agencyIds.size > 0) {
      const { data: ag } = await sb.from('customers').select('customer_id, company_name').in('customer_id', [...agencyIds])
      for (const a of ag ?? []) names.set(Number(a.customer_id), (a.company_name ?? '').trim())
    }
    const label = (id: number | null) => (id == null ? '직판(ACCT-K)' : names.get(Number(id)) ?? `#${id}`)

    const rows: CustomerEventRow[] = []
    for (const r of beforeRows ?? []) {
      const before = isStatus ? (r.status ?? null) : label(r.agency_customer_id as number | null)
      const after = isStatus ? (value as string) : label(value as number | null)
      if (String(before ?? '') === String(after ?? '')) continue
      rows.push(event(Number(r.customer_id), isStatus ? 'site_status_changed' : 'site_agency_changed', {
        site_name: r.company_name ?? null, before, after,
      }))
    }
    const { written } = await writeCustomerEvents(sb, rows)
    return NextResponse.json({ ok: true, changed: targets.length, events: written })
  }

  // ── 회사 분류 일괄 지정 ───────────────────────────────────────────────
  if (action === 'company-industry') {
    const targets = ids(body.ids)
    const industry = String(body.industry ?? '').trim()
    if (targets.length === 0) return bad('바꿀 회사를 고르세요')
    if (!industry) return bad('분류를 고르세요')

    const { data: beforeRows, error: readErr } = await sb
      .from('customers').select('customer_id, company_name, industry').in('customer_id', targets)
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })

    const { error: upErr } = await sb.from('customers').update({ industry }).in('customer_id', targets)
    if (upErr) return NextResponse.json({ error: dbMessage(upErr, TAG) }, { status: 500 })

    const rows = (beforeRows ?? [])
      .filter(r => (r.industry ?? '') !== industry)
      .map(r => event(Number(r.customer_id), 'company_industry_changed', {
        company_name: r.company_name ?? null, before: r.industry ?? null, after: industry,
      }))
    const { written } = await writeCustomerEvents(sb, rows)
    return NextResponse.json({ ok: true, changed: targets.length, events: written })
  }

  // ── 회사 한 줄 수정(분류·메모) ────────────────────────────────────────
  //   이름 바꾸기는 여기 없다 — 사업장 이름을 전부 다시 만드는 일이라 /api/parent-company
  //   의 rename 이 맡고 그쪽은 슈퍼관리자 문턱이다.
  //   사건은 **분류가 바뀐 때만** 적는다(메모는 적지 않는다 — 고친 자국을 남길 값이 아니다).
  if (action === 'company-edit') {
    const id = Number(body.id)
    if (!Number.isInteger(id) || id <= 0) return bad('회사를 찾지 못했습니다')
    const patch: Record<string, unknown> = {}
    if ('industry' in (body.patch as Record<string, unknown> ?? {})) {
      patch.industry = String((body.patch as Record<string, unknown>).industry ?? '').trim() || null
    }
    if ('note' in (body.patch as Record<string, unknown> ?? {})) {
      patch.note = String((body.patch as Record<string, unknown>).note ?? '').trim() || null
    }
    // 영문명 — **회사 줄 한 칸**이다. 회사명과 달리 사업장 이름을 다시 만들지 않으므로
    // 이름 바꾸기(슈퍼관리자)와 같은 문턱에 둘 까닭이 없다(2026-11-23).
    if ('name_en' in (body.patch as Record<string, unknown> ?? {})) {
      patch.name_en = String((body.patch as Record<string, unknown>).name_en ?? '').trim() || null
    }
    if (Object.keys(patch).length === 0) return bad('바꿀 값이 없습니다')

    const { data: before, error: readErr } = await sb
      .from('customers').select('customer_id, company_name, industry, note, is_parent').eq('customer_id', id).maybeSingle()
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
    if (!before) return bad('회사를 찾지 못했습니다')

    const { error: upErr } = await sb.from('customers').update(patch).eq('customer_id', id)
    if (upErr) return NextResponse.json({ error: dbMessage(upErr, TAG) }, { status: 500 })

    const rows: CustomerEventRow[] = []
    if ('industry' in patch && String(before.industry ?? '') !== String(patch.industry ?? '')) {
      rows.push(event(id, 'company_industry_changed', {
        company_name: before.company_name ?? null,
        before: before.industry ?? null, after: patch.industry ?? null,
      }))
    }
    const { written } = await writeCustomerEvents(sb, rows)
    return NextResponse.json({ ok: true, events: written })
  }

  // ── 사업장 한 줄 수정 ─────────────────────────────────────────────────
  if (action === 'site-edit') {
    const id = Number(body.id)
    if (!Number.isInteger(id) || id <= 0) return bad('사업장을 찾지 못했습니다')
    const patch = pick(body.patch as Record<string, unknown>, SITE_COLUMNS)
    if (Object.keys(patch).length === 0) return bad('바꿀 값이 없습니다')

    const { data: before, error: readErr } = await sb
      .from('customers').select('*').eq('customer_id', id).maybeSingle()
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
    if (!before) return bad('사업장을 찾지 못했습니다')

    const { error: upErr } = await sb.from('customers').update(patch).eq('customer_id', id)
    if (upErr) return NextResponse.json({ error: dbMessage(upErr, TAG) }, { status: 500 })

    const changes = fieldChanges(before as Record<string, unknown>, patch, SITE_COLUMNS)
    // ⚠ **사건으로 적지 않는다**(2026-11-27 야간3 2-2). 주소·전화·메모를 고친 것은
    //   「이 사업장에 무슨 일이 있었나」가 아니다 — 그 줄이 쌓이면 정작 일(홀딩·포캐스트·
    //   수리·의뢰서)이 그 사이에 묻힌다. 감사 자국은 audit_log 가 들고 있다.
    //   되살리려면 여기서 site_edited 를 다시 적으면 된다(종류는 그대로 남겨 두었다 —
    //   **옛 줄**이 그 종류로 쌓여 있어 지우면 이력에서 사라진다).
    return NextResponse.json({ ok: true, events: 0, changed: changes.length })
  }

  // ── 담당자 추가·수정 ──────────────────────────────────────────────────
  if (action === 'contact-add' || action === 'contact-edit') {
    const patch = await dropMissingContactColumns(pick(body.patch as Record<string, unknown>, CONTACT_COLUMNS), sb)
    if (!String(patch.name ?? '').trim()) return bad('이름을 입력해주세요')

    if (action === 'contact-add') {
      const customerId = Number(body.customerId)
      if (!Number.isInteger(customerId) || customerId <= 0) return bad('사업장을 찾지 못했습니다')
      const { data: made, error } = await sb.from('contacts')
        .insert({ customer_id: customerId, ...patch }).select('contact_id').single()
      if (error) return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })
      const { written } = await writeCustomerEvents(sb, [event(customerId, 'contact_edited', {
        mode: 'add', contact_id: made.contact_id, name: patch.name ?? null,
        changes: trimChanges(fieldChanges(null, patch, CONTACT_COLUMNS)),
      })])
      return NextResponse.json({ ok: true, contact_id: made.contact_id, events: written })
    }

    const id = Number(body.id)
    if (!Number.isInteger(id) || id <= 0) return bad('담당자를 찾지 못했습니다')
    const { data: before, error: readErr } = await sb
      .from('contacts').select('*').eq('contact_id', id).maybeSingle()
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
    if (!before) return bad('담당자를 찾지 못했습니다')

    const { error } = await sb.from('contacts').update(patch).eq('contact_id', id)
    if (error) return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })
    const changes = fieldChanges(before as Record<string, unknown>, patch, CONTACT_COLUMNS)
    // ⚠ **수정은 사건이 아니다**(2026-11-27 야간3 2-2) — 전화번호를 고친 것은 일이 아니다.
    //   **추가는 그대로 남긴다**(위 contact-add) — 그 사업장에 사람이 하나 생긴 일이다.
    return NextResponse.json({ ok: true, events: 0, changed: changes.length })
  }

  // ── 장비 추가·수정 ────────────────────────────────────────────────────
  if (action === 'device-add' || action === 'device-edit') {
    const patch = await dropMissingDeviceColumns(
      pick(body.patch as Record<string, unknown>, { ...DEVICE_COLUMNS, ...DEVICE_INSTALL_PAIR }), sb)

    if (action === 'device-add') {
      const customerId = Number(body.customerId)
      if (!Number.isInteger(customerId) || customerId <= 0) return bad('사업장을 찾지 못했습니다')
      if (!String(patch.device_name ?? '').trim()) return bad('장비 라인업을 입력해주세요')
      // **만든 사람**을 적는다(2026-11-27, 묶음4 G1) — 「납품 예정」 줄의 주인을 정할 때
      // 견적 작성자 다음으로 보는 값이다(lib/deviceOwner.ts). 칸이 아직 없으면 위
      // dropMissingDeviceColumns 가 빼므로, SQL 적용 전에도 장비 등록은 그대로 된다.
      const withOwner = deviceNewKnown === false ? patch : { ...patch, created_by: actor }
      const { data: made, error } = await sb.from('devices')
        .insert({ customer_id: customerId, ...withOwner }).select('device_id').single()
      if (error) return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })
      const { written } = await writeCustomerEvents(sb, [event(customerId, 'device_edited', {
        mode: 'add', device_id: made.device_id,
        device: [patch.device_name, patch.device_name2].filter(Boolean).join(' ') || null,
        changes: trimChanges(fieldChanges(null, patch, DEVICE_COLUMNS)),
      })])
      return NextResponse.json({ ok: true, device_id: made.device_id, events: written })
    }

    const id = Number(body.id)
    if (!Number.isInteger(id) || id <= 0) return bad('장비를 찾지 못했습니다')
    const { data: before, error: readErr } = await sb
      .from('devices').select('*').eq('device_id', id).maybeSingle()
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
    if (!before) return bad('장비를 찾지 못했습니다')

    const { error } = await sb.from('devices').update(patch).eq('device_id', id)
    if (error) return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })
    const changes = fieldChanges(before as Record<string, unknown>, patch, DEVICE_COLUMNS)
    //  **장비 정보 수정은 사건이 아니다**(2026-11-27 야간3 2-2) — 옵션·메모·납입일을
    //   고친 것은 일이 아니다. **추가·폐기·폐기 취소·운용 전환**은 그대로 남긴다(상태가
    //   바뀐 일이다). 종류(device_edited)는 지우지 않는다 — 옛 줄이 그 종류로 쌓여 있다.
    return NextResponse.json({ ok: true, events: 0, changed: changes.length })
  }

  /**
   * ── 장비를 **다른 사업장으로** 옮긴다 (2026-11-30, 단건 1) ─────────────
   *
   * 같은 회사 안에서만 옮긴다. 장비 혼자 가면 **그 장비로 걸린 기록이 남는 사업장에
   * 남아** 서로 다른 곳을 가리킨다 — 함께 옮긴다.
   *
   * 함께 옮기는 표는 「장비 id 로 걸리고 사업장 칸을 가진 것」 전부다
   * (docs/lk-devices-20261127.md ⑤ 의 전수 표):
   *
   *   devices          본인                    → 옮긴다
   *   service_history  device_id · customer_id → 옮긴다 (그 장비의 서비스 기록이다)
   *   inquiries        device_id · customer_id → 옮긴다 (그 장비의 의뢰서다)
   *   showroom_usage   device_id · customer_id → 옮긴다 (쇼룸 장비에만 붙는다)
   *   showroom_devices device_id · **사업장 칸 없음** → 옮길 것이 없다
   *   repairs          **device_id 없음**            → 장비로 걸리지 않는다
   *   quote_items      둘 다 없음                    → 견적이 옮겨 가면 따라간다
   *
   * 누가 — **로그인한 직원 전원**(이 라우트의 규칙 그대로). 지우는 일이 아니다.
   */
  if (action === 'device-move') {
    const id = Number(body.id)
    const to = Number(body.toCustomerId)
    if (!Number.isInteger(id) || id <= 0) return bad('장비를 찾지 못했습니다')
    if (!Number.isInteger(to) || to <= 0) return bad('옮길 사업장을 고르세요')

    const { data: before, error: readErr } = await sb
      .from('devices').select('device_id, customer_id, device_name, device_name2')
      .eq('device_id', id).maybeSingle()
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
    if (!before) return bad('장비를 찾지 못했습니다')

    const from = Number(before.customer_id)
    if (from === to) return NextResponse.json({ ok: true, events: 0, moved: {} })

    // 두 줄을 **DB 에서** 읽어 같은 회사인지 본다 — 화면이 보낸 값을 믿지 않는다.
    const { data: rows, error: sitesErr } = await sb.from('customers')
      .select('customer_id, company_name, site_name, parent_customer_id, is_parent, deleted_at')
      .in('customer_id', [from, to])
    if (sitesErr) return NextResponse.json({ error: dbMessage(sitesErr, TAG) }, { status: 500 })
    const src = (rows ?? []).find(r => Number(r.customer_id) === from)
    const dst = (rows ?? []).find(r => Number(r.customer_id) === to)
    if (!dst || dst.deleted_at) return bad('옮길 사업장을 찾지 못했습니다')
    if (dst.is_parent) return bad('회사 줄에는 장비를 둘 수 없습니다 — 사업장을 고르세요')
    // 회사에 묶이지 않은 단독 사업장은 옮길 곳이 없다(형제가 없다).
    if (src?.parent_customer_id == null) return bad('회사에 묶이지 않은 사업장입니다 — 옮길 곳이 없습니다')
    if (Number(dst.parent_customer_id) !== Number(src.parent_customer_id)) {
      return bad('같은 회사의 사업장으로만 옮길 수 있습니다')
    }

    const { error: moveErr } = await sb.from('devices').update({ customer_id: to }).eq('device_id', id)
    if (moveErr) return NextResponse.json({ error: dbMessage(moveErr, TAG) }, { status: 500 })

    /**
     * 걸린 기록도 따라간다. 표가 아직 없는 DB 가 있을 수 있어(42P01/PGRST205)
     * **그 표만 건너뛴다** — 장비 이동 자체를 되돌리지는 않는다(이 저장소의 폴백 태도).
     * `eq('customer_id', from)` 을 함께 거는 까닭: 이미 다른 사업장을 가리키도록
     * 손본 줄이 있다면 그것까지 끌고 가지 않는다.
     */
    const moved: Record<string, number> = {}
    for (const table of ['service_history', 'inquiries', 'showroom_usage'] as const) {
      const { count, error } = await sb.from(table)
        .update({ customer_id: to }, { count: 'exact' })
        .eq('device_id', id).eq('customer_id', from)
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205' || error.code === '42703') {
          console.warn(`[${TAG}] device-move — ${table} 는 건너뛴다`, error.code)
          continue
        }
        return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })
      }
      moved[table] = count ?? 0
    }

    const siteOf = (r: typeof dst | undefined) =>
      (r?.site_name ?? '').trim() || (r?.company_name ?? '').trim() || `#${r?.customer_id ?? '?'}`
    const name = [before.device_name, before.device_name2].filter(Boolean).join(' ') || null
    const note = `장비 이동 ${siteOf(src)} → ${siteOf(dst)}`
    const payload = {
      mode: 'moved',
      device_id: id,
      device: name,
      from_customer_id: from,
      to_customer_id: to,
      note,
      moved,
    }
    /**
     * 줄을 **양쪽에** 남긴다. 한쪽에만 적으면 반대쪽에서는 장비가 까닭 없이 사라지거나
     * 나타난다 — 「어디로 갔나」를 떠난 사업장에서 묻는 일이 더 잦다.
     * 종류·라벨은 그대로다(device_edited · mode moved → 「장비 이동」).
     */
    const { written } = await writeCustomerEvents(sb, [
      event(from, 'device_edited', payload),
      event(to, 'device_edited', payload),
    ])
    console.log(`[${TAG}] device-move`, { id, from, to, moved, by: caller.email })
    return NextResponse.json({ ok: true, events: written, moved })
  }

  // ── 장비 폐기·폐기 취소 ───────────────────────────────────────────────
  //
  // 2026-11-25 에 **화면에서 라우트로** 옮겼다. 전에는 브라우저가 devices 를 직접
  // update 했다 — 그 길은 ① 사건이 남지 않고(누가 언제 폐기했는지 알 수 없다)
  // ② 열 단위 GRANT·RLS 에 걸리면 42501 로 조용히 막힌다. 쓰기는 라우트가 한다.
  if (action === 'device-dispose' || action === 'device-restore') {
    const id = Number(body.id)
    if (!Number.isInteger(id) || id <= 0) return bad('장비를 찾지 못했습니다')
    const { data: before, error: readErr } = await sb
      .from('devices').select('device_id, customer_id, device_name, device_name2, status, disposed_at')
      .eq('device_id', id).maybeSingle()
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
    if (!before) return bad('장비를 찾지 못했습니다')

    const dispose = action === 'device-dispose'
    const patch = dispose ? disposePatch(todayKST()) : restorePatch()
    const { error } = await sb.from('devices').update(patch).eq('device_id', id)
    if (error) return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })

    const name = [before.device_name, before.device_name2].filter(Boolean).join(' ') || null
    const { written } = await writeCustomerEvents(sb, [event(Number(before.customer_id), 'device_edited', {
      mode: dispose ? 'dispose' : 'undispose',
      device_id: id, device: name,
      changes: trimChanges(fieldChanges(before as Record<string, unknown>, patch, DEVICE_COLUMNS)),
    })])
    console.log(`[${TAG}] ${action}`, { id, by: caller.email })
    return NextResponse.json({ ok: true, events: written })
  }

  // ── 장비 **사진·패킹리스트의 경로** ───────────────────────────────────
  //
  // 2026-11-26 에 화면에서 라우트로 옮겼다. 파일 자체는 브라우저가 저장소(Storage)에
  // 올리고, **devices 의 경로 칸**은 여기서 쓴다. 전에는 브라우저가 그 두 칸을 직접
  // update 했다 — 「쓰기는 service role 라우트에서만」에서 마지막까지 남아 있던 자리다.
  //   · 사진을 지울 때는 path 를 null 로 보낸다(그때만 null 을 받는다).
  //   · 사건은 경로가 아니라 **있다/없다**로 적는다 — 긴 파일 이름은 이력에서 읽히지 않는다.
  if (action === 'device-photo' || action === 'device-packing') {
    const id = Number(body.id)
    if (!Number.isInteger(id) || id <= 0) return bad('장비를 찾지 못했습니다')
    const photo = action === 'device-photo'
    const column = photo ? 'image_url' : 'packing_list_url'
    const raw = body.path
    const path = raw == null ? null : String(raw).trim()
    if (path === '') return bad('파일 경로가 없습니다')
    if (path === null && !photo) return bad('파일 경로가 없습니다')   // 패킹리스트는 비우지 않는다
    if (path && path.length > 300) return bad('파일 경로가 너무 깁니다')
    // 납입의사록·패킹리스트는 **PDF 만**이다(2026-11-26 지시). 화면도 그렇게 받지만
    // 서버가 한 번 더 본다 — 라우트를 직접 부르면 화면의 accept 는 지나가지 않는다.
    if (!photo && path && !/\.pdf$/i.test(path)) return bad('납입의사록·패킹리스트는 PDF 만 올릴 수 있습니다')

    const { data: before, error: readErr } = await sb
      .from('devices').select(`device_id, customer_id, device_name, device_name2, ${column}`)
      .eq('device_id', id).maybeSingle()
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
    if (!before) return bad('장비를 찾지 못했습니다')

    const { error } = await sb.from('devices').update({ [column]: path }).eq('device_id', id)
    if (error) return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })

    const had = !!(before as Record<string, unknown>)[column]
    const name = [before.device_name, before.device_name2].filter(Boolean).join(' ') || null
    const { written } = await writeCustomerEvents(sb, [event(Number(before.customer_id), 'device_edited', {
      mode: photo ? 'photo' : 'packing',
      device_id: id, device: name,
      changes: [{
        field: column, label: photo ? '장비 사진' : '패킹리스트',
        before: had ? '있음' : null, after: path ? '있음' : null,
      }],
    })])
    console.log(`[${TAG}] ${action}`, { id, by: caller.email, cleared: path === null })
    return NextResponse.json({ ok: true, events: written })
  }

  // ── 수리 완료 ↔ 영업활동 한 줄(A/S) ──────────────────────────────────
  //
  // 20 수리의 **수리 완료**(repair_done_at)는 현장에 다녀온 일이다 — 활동 현황에서
  // 그 일이 보이지 않아 「아무 접점이 없는 업체」로 읽히던 자리다(2026-11-26 지시).
  // 완료할 때 영업활동 한 줄을 자동으로 만들고, 완료를 취소하면 그 줄을 지운다.
  //
  //   · 종류는 'A/S' 하나다(db/activity_type_as_20261126.sql 이 목록에 더한다).
  //   · 내용 첫 줄의 **[수리 #N]** 이 자국이다 — 지울 때 그 줄만 집는다.
  //     사람이 쓴 줄은 종류가 다르고(방문미팅 등) 이 자국도 없다.
  //   · 고객사가 붙지 않은 수리 건은 만들지 않는다(활동은 고객사 줄에 달린다).
  if (action === 'repair-done' || action === 'repair-undone') {
    const repairId = Number(body.repairId)
    if (!Number.isInteger(repairId) || repairId <= 0) return bad('수리 건을 찾지 못했습니다')
    const { data: rep, error: readErr } = await sb
      .from('repairs')
      .select('repair_id, customer_id, customer_name, product_type, item_type, serial_number, repair_done_at, shipped_date, created_by')
      .eq('repair_id', repairId).maybeSingle()
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
    if (!rep) return bad('수리 건을 찾지 못했습니다')

    const mark = `[수리 #${repairId}]`
    // 자국이 붙은 **자동 줄만** 지운다 — 먼저 지우고 다시 넣는다(두 번 눌러도 하나다).
    const { error: delErr } = await sb.from('sales_activities')
      .delete().eq('activity_type', REPAIR_ACTIVITY_TYPE).like('content', `${mark}%`)
    if (delErr) return NextResponse.json({ error: dbMessage(delErr, TAG) }, { status: 500 })

    if (action === 'repair-undone') {
      console.log(`[${TAG}] repair-undone`, { repairId, by: caller.email })
      return NextResponse.json({ ok: true, removed: true })
    }

    const customerId = Number(rep.customer_id)
    if (!Number.isInteger(customerId) || customerId <= 0) {
      // 고객사가 안 붙은 건이다 — 만들지 않는다(막지도 않는다. 수리 자체는 끝났다).
      return NextResponse.json({ ok: true, skipped: '고객사 없음' })
    }
    const model = [rep.product_type, rep.item_type].map(v => String(v ?? '').trim()).filter(Boolean)[0] ?? null
    const line = [String(rep.customer_name ?? '').trim() || null, model, rep.serial_number ? `S/N ${rep.serial_number}` : null]
      .filter(Boolean).join(' · ')
    const when = String(rep.repair_done_at ?? rep.shipped_date ?? '').slice(0, 10) || todayKST()
    const { error: insErr } = await sb.from('sales_activities').insert({
      customer_id: customerId,
      engineer_id: rep.created_by ?? caller.engineer_id,
      activity_date: when,
      activity_type: REPAIR_ACTIVITY_TYPE,
      content: `${mark} ${line}`,
    })
    if (insErr) return NextResponse.json({ error: dbMessage(insErr, TAG) }, { status: 500 })
    console.log(`[${TAG}] repair-done`, { repairId, customerId, by: caller.email })
    return NextResponse.json({ ok: true, made: true })
  }

  // ── 밖에서 벌어진 일 한 줄 (2026-11-27 야간3 2-2) ─────────────────────
  //
  // 홀딩·포캐스트·수리·의뢰서는 화면이 **제 표에 직접** 쓴다(service role 이 아니다).
  // 그런데 customer_events 는 RLS 로 service role 만 쓸 수 있어, 그 일들이 이력에
  // 한 줄도 남지 않았다. 그 한 줄만 여기서 받아 적는다 — **본 일은 부르는 쪽이 이미
  // 끝냈고**, 이 길이 실패해도 그 일을 되돌리지 않는다(이력 한 줄이 빠질 뿐이다).
  //
  // 받는 종류는 **허용 목록**뿐이다. 아무 종류나 받으면 화면이 제멋대로 이력을 쓸 수
  // 있게 되고, 그러면 「이력은 서버가 적는다」는 약속이 깨진다.
  if (action === 'log-event') {
    const customerId = Number(body.customerId)
    const type = String(body.type ?? '')
    if (!Number.isInteger(customerId) || customerId <= 0) return bad('사업장을 찾지 못했습니다')
    if (!(WORK_EVENT_TYPES as readonly string[]).includes(type)) return bad('적을 수 없는 종류입니다')
    const payload = (body.payload && typeof body.payload === 'object' ? body.payload : {}) as Record<string, unknown>
    // 일이 벌어진 때를 부르는 쪽이 알면 그것을 쓴다(수리 입고일처럼 오늘이 아닐 수 있다).
    const at = typeof body.occurredAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(body.occurredAt)
      ? new Date(body.occurredAt).toISOString() : new Date().toISOString()
    const { written } = await writeCustomerEvents(sb, [{
      customer_id: customerId,
      event_type: type as CustomerEventType,
      occurred_at: at,
      actor_engineer_id: actor,
      payload,
    }])
    return NextResponse.json({ ok: true, events: written })
  }

  // ── 포캐스트 ↔ 연결 견적 맞추기 ──────────────────────────────────────
  //
  // 견적의 상태가 바뀔 때마다 부른다(lib/quoteMutations.ts · 발주 라우트).
  // 규칙은 lib/forecastSync.ts 한 곳에 있다 — **올리는 쪽으로만** 간다.
  // 포캐스트를 못 찾거나 바꿀 것이 없으면 조용히 끝난다(견적 쪽 일을 막지 않는다).
  if (action === 'forecast-sync') {
    const quoteId = Number(body.quoteId)
    const oppFromBody = Number(body.opportunityId)
    let oppId = Number.isInteger(oppFromBody) && oppFromBody > 0 ? oppFromBody : 0
    if (!oppId) {
      if (!Number.isInteger(quoteId) || quoteId <= 0) return bad('견적을 찾지 못했습니다')
      const { data: q } = await sb.from('quotes').select('opportunity_id').eq('quote_id', quoteId).maybeSingle()
      oppId = Number(q?.opportunity_id ?? 0)
    }
    if (!oppId) return NextResponse.json({ ok: true, skipped: '연결된 포캐스트 없음' })

    const [{ data: opp }, { data: linked }] = await Promise.all([
      sb.from('sales_opportunities').select('opportunity_id, customer_id, stage, expected_amount, closed_at').eq('opportunity_id', oppId).maybeSingle(),
      sb.from('quotes').select('quote_id, status, total_supply, purchase_order_at').eq('opportunity_id', oppId),
    ])
    if (!opp) return NextResponse.json({ ok: true, skipped: '포캐스트를 찾지 못함' })

    const patch = forecastPatch(opp as ForecastNow, (linked ?? []) as LinkedQuote[])
    if (Object.keys(patch).length === 0) return NextResponse.json({ ok: true, changed: false })
    const { error } = await sb.from('sales_opportunities').update(patch).eq('opportunity_id', oppId)
    if (error) return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })
    /**
     * **견적이 끌고 간 단계도 자국을 남긴다** (2026-11-28, 야간4 4-1).
     *
     * 이 길은 사람이 카드를 옮긴 것이 아니라 **견적 상태가 올린** 것이다. 그래도 이력에는
     * 똑같이 한 줄이어야 한다 — 「언제 견적제출로 갔나」를 묻는 사람은 누가 올렸는지를
     * 먼저 묻지 않는다. changed_by 는 비운다(사람이 아니다).
     */
    if (typeof patch.stage === 'string' && patch.stage !== opp.stage) {
      await recordStageChange(sb, {
        opportunityId: oppId,
        fromStage: (opp.stage as string | null) ?? null,
        toStage: patch.stage,
        changedBy: null,
        customerId: Number((opp as { customer_id?: number }).customer_id ?? 0) || null,
        logEvent: row => { void writeCustomerEvents(sb, [event(row.customerId, row.type, row.payload)]) },
      })
    }
    console.log(`[${TAG}] forecast-sync`, { oppId, patch, by: caller.email })
    return NextResponse.json({ ok: true, changed: true, patch })
  }

  // ── 견적 ↔ 포캐스트 **걸고 풀기** (2026-11-26) ────────────────────────
  //
  // 견적을 쓴 뒤에 생각나는 일이 더 많다 — 목록에서도 걸고 푼다.
  // 바꾼 뒤에는 **옛 포캐스트와 새 포캐스트 둘 다** 다시 셈한다(금액이 옮겨 간다).
  if (action === 'quote-forecast-link') {
    const quoteId = Number(body.quoteId)
    if (!Number.isInteger(quoteId) || quoteId <= 0) return bad('견적을 찾지 못했습니다')
    const raw = body.opportunityId
    const next = raw == null ? null : Number(raw)
    if (next !== null && (!Number.isInteger(next) || next <= 0)) return bad('포캐스트를 찾지 못했습니다')

    const { data: q, error: readErr } = await sb
      .from('quotes').select('quote_id, quote_number, customer_id, opportunity_id').eq('quote_id', quoteId).maybeSingle()
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
    if (!q) return bad('견적을 찾지 못했습니다')
    const before = q.opportunity_id == null ? null : Number(q.opportunity_id)
    if (before === next) return NextResponse.json({ ok: true, changed: false })

    // 거는 포캐스트는 **그 견적의 업체 것**이어야 한다(남의 회사 딜에 걸리지 않게).
    let nextTitle: string | null = null
    if (next !== null) {
      const { data: opp } = await sb.from('sales_opportunities')
        .select('opportunity_id, customer_id, title').eq('opportunity_id', next).maybeSingle()
      if (!opp) return bad('포캐스트를 찾지 못했습니다')
      if (Number(opp.customer_id) !== Number(q.customer_id)) return bad('다른 업체의 포캐스트입니다')
      nextTitle = (opp.title as string) ?? null
    }

    const { error } = await sb.from('quotes').update({ opportunity_id: next }).eq('quote_id', quoteId)
    if (error) return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })

    // 옛 쪽·새 쪽 모두 다시 셈한다. 하나는 금액이 빠지고 하나는 더해진다.
    for (const id of [before, next]) {
      if (id == null) continue
      const [{ data: opp }, { data: linked }] = await Promise.all([
        sb.from('sales_opportunities').select('opportunity_id, stage, expected_amount, closed_at').eq('opportunity_id', id).maybeSingle(),
        sb.from('quotes').select('quote_id, status, total_supply, purchase_order_at').eq('opportunity_id', id),
      ])
      if (!opp) continue
      const patch = forecastPatch(opp as ForecastNow, (linked ?? []) as LinkedQuote[])
      if (Object.keys(patch).length > 0) await sb.from('sales_opportunities').update(patch).eq('opportunity_id', id)
    }

    const customerId = Number(q.customer_id)
    const { written } = Number.isInteger(customerId) && customerId > 0
      ? await writeCustomerEvents(sb, [event(customerId, 'quote_forecast_linked', {
        quote_id: quoteId, quote_no: q.quote_number ?? null,
        before, after: next, forecast: nextTitle,
      })])
      : { written: 0 }
    console.log(`[${TAG}] quote-forecast-link`, { quoteId, before, next, by: caller.email })
    return NextResponse.json({ ok: true, changed: true, events: written })
  }

  // ── 납품 예정 → **운용** (2026-11-26) ────────────────────────────────
  //
  // 신규설치 레포트를 쓰면 그 장비는 **온 것**이다 — S/N·납입일을 받아 '사용중' 으로
  // 바꾸고 설치 예정월을 비운다(E4). 칸이 아직 없으면(42703) 설치 예정월만 빼고 다시
  // 쓴다 — 레포트 저장을 막지 않는다.
  // ⚠ 'device-calibrated'(다음 교정일 + 12개월)는 2026-11-26 지시로 **뺐다**.
  if (action === 'device-commission') {
    const id = Number(body.id)
    if (!Number.isInteger(id) || id <= 0) return bad('장비를 찾지 못했습니다')
    const { data: before, error: readErr } = await sb
      .from('devices').select('device_id, customer_id, device_name, device_name2, status')
      .eq('device_id', id).maybeSingle()
    if (readErr) return NextResponse.json({ error: dbMessage(readErr, TAG) }, { status: 500 })
    if (!before) return bad('장비를 찾지 못했습니다')
    const name = [before.device_name, before.device_name2].filter(Boolean).join(' ') || null

    const serial = String(body.serial_number ?? '').trim()
    const installDate = String(body.install_date ?? '').trim()
    if (!serial) return bad('S/N 을 입력해주세요')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(installDate)) return bad('납입일을 입력해주세요')

    // 납입 시점은 **네 칸을 함께** 적는다(2026-12-04) — 옛 두 칸만 고치면 둘이 어긋난다.
    // 없는 칸은 dropMissingDeviceColumns 가 **미리 묻고** 뺀다. 전에는 42703 을 받고
    // 한 번 더 쓰는 되돌이길이었는데, 이제 빠질 수 있는 칸이 두 벌이라 한 자리에서 센다.
    const patch = await dropMissingDeviceColumns({
      status: DEVICE_IN_USE, serial_number: serial,
      install_due_month: null,
      ...toInstallWrite(installDate),
    }, sb)
    const { error } = await sb.from('devices').update(patch).eq('device_id', id)
    if (error) return NextResponse.json({ error: dbMessage(error, TAG) }, { status: 500 })

    const { written } = await writeCustomerEvents(sb, [event(Number(before.customer_id), 'device_edited', {
      mode: 'commission', device_id: id, device: name,
      changes: [
        { field: 'status', label: '상태', before: String(before.status ?? ''), after: DEVICE_IN_USE },
        { field: 'serial_number', label: 'S/N', before: null, after: serial },
        { field: 'install_date', label: '납입일', before: null, after: installDate },
      ],
    })])
    console.log(`[${TAG}] device-commission`, { id, by: caller.email })
    return NextResponse.json({ ok: true, events: written })
  }

  return bad('모르는 작업입니다')
}

/** 사건 한 줄이 너무 커지지 않게 — 긴 값은 줄이고 칸 수도 끊는다. */
function trimChanges(changes: FieldChange[]): FieldChange[] {
  const cut = (v: string | null) => (v == null ? null : v.length > 80 ? `${v.slice(0, 80)}…` : v)
  return changes.slice(0, 12).map(c => ({ ...c, before: cut(c.before), after: cut(c.after) }))
}
