// 쇼룸 화면(/showroom 의 장비 · 가동률 · 전체기록 탭)이 쓰는 조회·변환. JSX 없음.
//
// 읽기는 화면에서 직접 한다(새 테이블에 읽기 정책이 있다). 쓰기는 전부 /api/showroom/* 라우트가
// service role 로 한다(쓰기 정책이 없다) — 여기 callShowroomApi 가 그 창구다.
// 조회 함수는 실패하면 Error 를 던진다. 화면이 받아 사용자에게 보일 문구로 바꾼다.

import type { createClient } from '@/lib/supabase/client'
import { CUSTOMER_NAME_SELECT } from '@/lib/customerLabel'
import { normTime, toMin, toHHMM } from '@/lib/workHours'
import {
  siteShortName, DEFAULT_DAILY_HOURS, DEFAULT_DEVICE_STATUS,
  type ShowroomDevice, type ShowroomDeviceBase, type ShowroomSite, type ShowroomUsageRow,
  type UsageApprovalDoc,
} from '@/lib/showroom'
import type { UsageInitial, UsageSubmission } from './UsageModal'
import type { PickerEngineer } from './EngineerPicker'
import type { CustomerHit } from './CustomerSearch'

type Browser = ReturnType<typeof createClient>

/**
 * 장비 칸 — **납입 시점 한 쌍을 더해 먼저 불러 본다**(2026-12-04).
 * 그 칸이 없는 DB(SQL 적용 전)에서는 42703 이 오므로 **옛 칸만으로 한 번 더** 부른다
 * (아래 loadShowroomDevices 의 되돌이길). 한 칸 때문에 쇼룸 장비 목록이 통째로
 * 비는 일은 없어야 한다 — 라우트의 dropMissingDeviceColumns 와 같은 생각이다.
 */
const DEVICE_COLUMNS_OLD =
  'device_id, customer_id, device_name, device_name2, option, serial_number, packing_list_url, install_date, install_year, program, image_url, category, status, disposed_at'
const DEVICE_COLUMNS = `${DEVICE_COLUMNS_OLD}, install_at, install_day_known`
// 데모 신청으로 만든 기록은 그 신청의 처리 정보(승인자 id·승인일시·상태·사후 여부)를 함께 붙여 읽는다.
// showroom_usage → approval_requests 는 FK 가 request_id 하나라 이름 없이 임베딩한다.
// approval_requests → engineers 는 FK 가 두 개(requester_id·approver_id)라 붙여 읽지 않고, 승인자 이름은
// 화면이 이미 가진 엔지니어 목록으로 바꾼다. 읽기 정책 ar_select_showroom 이 쇼룸 권한자에게 데모 신청을 연다.
//
// **전자결재 건(document_id)은 임베딩하지 않는다.** approval_documents 의 읽기 정책(ad_select)은
// 상신자·결재선 참여자·superadmin 에게만 열려 있어, 기록 목록을 보는 제3자에게는 null 만 온다.
// 그래서 문서 id 목록을 /api/showroom/requests/approvals 에 넘겨 service role 로 받아 온다
// (loadUsageApprovals). 옛 건과 새 건이 한 행에 섞이는 일은 없다 — 둘 중 하나만 채워진다.
const USAGE_SELECT =
  'usage_id, device_id, usage_date, start_time, end_time, work_hours, purpose, customer_id,' +
  ' project_name, customer_dept, content, sample_material, carried_out, expected_cost, nda_status,' +
  ' expected_result, result, result_category, issue, follow_up, quote_id, note, request_id, document_id, created_by,' +
  ` customers(${CUSTOMER_NAME_SELECT}), quotes(quote_number),` +
  ' approval_requests(approver_id, decided_at, status, retro:payload->is_retroactive)'

/**
 * 쇼룸 사무실(showroom_sites, created_at 순) → 그 사무실의 devices → showroom_devices 설정을 합친다.
 * 설정 행이 없는 장비도 그대로 쇼룸 장비다 — 기본값을 얹어 같은 모양으로 만든다.
 */
export async function loadShowroomDevices(sb: Browser): Promise<{ sites: ShowroomSite[]; devices: ShowroomDevice[] }> {
  const { data: siteData, error: siteErr } = await sb
    .from('showroom_sites').select('customer_id, created_at, customers(company_name)')
    .order('created_at', { ascending: true }).order('customer_id', { ascending: true })
  if (siteErr) throw new Error(`sites: ${siteErr.message}`)
  type SiteRow = { customer_id: number; customers: { company_name: string | null } | null }
  const sites: ShowroomSite[] = ((siteData ?? []) as unknown as SiteRow[]).map(s => {
    const name = s.customers?.company_name ?? '-'
    return { customer_id: s.customer_id, name, short: siteShortName(name) }
  })
  if (sites.length === 0) return { sites, devices: [] }

  const siteName = new Map(sites.map(s => [s.customer_id, s.name]))
  // 장비와 쇼룸 설정(showroom_devices)을 **한 번에** 읽는다 — 설정은 device_id 로 걸린 1:1 이라
  // 임베딩으로 따라온다(통계 라우트가 쓰는 것과 같은 모양이다). 예전에는 두 번 읽었다.
  // 새 칸을 **먼저** 부르고, 그 칸이 없으면(42703) 옛 칸만으로 한 번 더 부른다.
  // 한 번만 `.from(` 을 적는다 — 두 번 적으면 화면의 조회 수가 늘어난다(scripts/arch-check.js 규칙 1).
  let devRows: unknown[] | null = null
  let devErr: { code?: string; message: string } | null = null
  for (const columns of [DEVICE_COLUMNS, DEVICE_COLUMNS_OLD]) {
    const r = await sb
      .from('devices')
      .select(`${columns}, showroom_devices(daily_hours, device_status, is_active, sort_order, note)`)
      .in('customer_id', sites.map(s => s.customer_id)).is('deleted_at', null)
    devRows = r.data
    devErr = r.error
    if (!devErr) break
    if (devErr.code !== '42703' && devErr.code !== 'PGRST204' && devErr.code !== 'PGRST205') break
    console.warn('[showroom] 납입 시점 칸이 아직 없다 — db/devices_install_at_20261204.sql 전까지 옛 칸으로 읽는다')
  }
  if (devErr) throw new Error(`devices: ${devErr.message}`)

  type CfgRow = { daily_hours: number; device_status: string; is_active: boolean; sort_order: number; note: string | null }
  type Row = ShowroomDeviceBase & { showroom_devices: CfgRow | CfgRow[] | null }
  const devices: ShowroomDevice[] = ((devRows ?? []) as unknown as Row[]).map(row => {
    // 임베딩 결과는 관계에 따라 객체 하나 또는 배열로 온다 — 둘 다 받는다.
    const { showroom_devices: embedded, ...d } = row
    const cfg = Array.isArray(embedded) ? embedded[0] : embedded
    return {
      ...d,
      site_name: siteName.get(d.customer_id) ?? '-',
      daily_hours: cfg?.daily_hours ?? DEFAULT_DAILY_HOURS,
      device_status: cfg?.device_status ?? DEFAULT_DEVICE_STATUS,
      is_active: cfg?.is_active ?? true,
      sort_order: cfg?.sort_order ?? 0,
      note: cfg?.note ?? null,
      configured: !!cfg,
    }
  })
  return { sites, devices }
}

/** 참여 엔지니어 칩·작성자 이름에 쓴다. 퇴사자도 이름은 필요하므로 전부 읽는다(신규 선택만 재직자로 거른다). */
export async function loadEngineers(sb: Browser): Promise<PickerEngineer[]> {
  const { data, error } = await sb
    .from('engineers').select('engineer_id, name, position, resigned_date').order('engineer_id', { ascending: true })
  if (error) throw new Error(`engineers: ${error.message}`)
  return (data ?? []) as PickerEngineer[]
}

/** PostgREST 가 한 번에 주는 최대 행 수(서버 max_rows 기본값). 그보다 많으면 이어 읽는다. */
const PAGE_ROWS = 1000
/** 참여 엔지니어를 usage_id 로 묶어 읽을 때 한 번에 넣는 id 수 — 주소 길이와 응답 행 수(1,000)를 넘지 않게. */
const ID_CHUNK = 100
/** 승인 정보를 문서 id 로 묶어 읽을 때 한 번에 보내는 수. 라우트의 상한(MAX_IDS = 300)보다 작게 둔다. */
const APPROVAL_ID_CHUNK = 200

/**
 * 기간(from~to, 양 끝 포함)의 사용 기록과 기록별 참여 엔지니어. 날짜·시작시각 내림차순.
 * 기간이 최대 1년이라 1,000행을 넘을 수 있어 끝까지 이어 읽는다(잘린 채 끝나지 않게).
 */
export async function loadPeriodUsages(sb: Browser, from: string, to: string): Promise<{
  rows: ShowroomUsageRow[]
  usageEngineers: Record<number, number[]>
}> {
  const rows: ShowroomUsageRow[] = []
  for (let offset = 0; ; offset += PAGE_ROWS) {
    const { data, error } = await sb
      .from('showroom_usage').select(USAGE_SELECT)
      .is('deleted_at', null)
      .gte('usage_date', from).lte('usage_date', to)
      .order('usage_date', { ascending: false })
      .order('start_time', { ascending: false })
      .order('usage_id', { ascending: false })   // 페이지를 넘겨 읽을 때 순서가 흔들리지 않게
      .range(offset, offset + PAGE_ROWS - 1)
    if (error) throw new Error(`usage: ${error.message}`)
    const batch = (data ?? []) as unknown as ShowroomUsageRow[]
    rows.push(...batch)
    if (batch.length < PAGE_ROWS) break
  }

  // 참여 엔지니어는 별도 표라 따로 읽어 usage_id 로 묶는다.
  const usageEngineers: Record<number, number[]> = {}
  const ids = rows.map(r => r.usage_id)
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const { data: links, error: linkErr } = await sb
      .from('showroom_usage_engineers').select('usage_id, engineer_id').in('usage_id', ids.slice(i, i + ID_CHUNK))
    if (linkErr) { console.error('[showroom] usage engineer load failed', linkErr); continue }
    for (const l of (links ?? []) as { usage_id: number; engineer_id: number }[]) {
      (usageEngineers[l.usage_id] ??= []).push(l.engineer_id)
    }
  }
  return { rows, usageEngineers }
}

/**
 * 전자결재로 만든 기록의 승인 정보. 문서 id 가 하나도 없으면 아무것도 읽지 않는다.
 *
 * 라우트가 service role 로 읽어 내려 준다(위 USAGE_SELECT 설명 — 읽기 정책 때문에 임베딩이 안 된다).
 * 실패하면 빈 표를 돌려준다 — 승인 칸만 비고 기록 목록 자체는 그려야 한다
 * (lib/showroom.ts 의 usageApprovalView 가 doc 이 없을 때 상태를 꾸며 내지 않는다).
 */
export async function loadUsageApprovals(rows: ShowroomUsageRow[]): Promise<Record<number, UsageApprovalDoc>> {
  const ids = [...new Set(rows.map(r => r.document_id).filter((n): n is number => n != null))]
  if (ids.length === 0) return {}
  // 라우트에 한 번에 보낼 수 있는 수가 정해져 있어(MAX_IDS) 나눠 보낸다. 기간을 1년으로 잡으면
  // 신청 건이 수백이 될 수 있는데, 그때 한 묶음으로 보내면 전부 400 이 되어 승인 칸이 통째로 빈다.
  const out: Record<number, UsageApprovalDoc> = {}
  for (let i = 0; i < ids.length; i += APPROVAL_ID_CHUNK) {
    const chunk = ids.slice(i, i + APPROVAL_ID_CHUNK)
    try {
      const res = await fetch(`/api/showroom/requests/approvals?docs=${chunk.join(',')}`)
      const json = await res.json().catch(() => null)
      if (!res.ok) {
        console.error('[showroom] usage approvals load failed', json)
        continue
      }
      Object.assign(out, (json?.approvals ?? {}) as Record<number, UsageApprovalDoc>)
    } catch (e) {
      console.error('[showroom] usage approvals load failed', e)
    }
  }
  return out
}

/** 쓰기 라우트 호출. 성공이면 null, 실패면 화면에 띄울 메시지. */
export async function callShowroomApi(url: string, method: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return data?.error || '처리에 실패했습니다.'
    return null
  } catch (e) {
    console.error('[showroom] request failed', { url, method, error: e })
    return '처리 중 오류가 발생했습니다.'
  }
}

/**
 * 사용 기록 모달 저장 결과. 신청이었으면 신청번호·승인서 PDF 성공 여부·사후 여부를 함께 준다.
 *
 * overlapWarning — **사전 신청의 겹침 경고**다. 막힌 것이 아니라 「알고도 올릴 것이냐」를
 * 묻는 자리라, 화면이 warnings 를 보여 주고 force 로 다시 부른다(모달의 submit).
 * 사후 신청의 겹침 차단은 그냥 ok:false 로 온다(force 로 뚫리지 않는다).
 */
export type SubmissionResult =
  | { ok: false; error: string; overlapWarning?: boolean; warnings?: string[] }
  | { ok: true; request: { requestNo: string; pdfOk: boolean; retroactive: boolean } | null }

/**
 * 모달에 돌려주는 결과 — 성공이냐, 메시지를 띄울 실패냐, **겹침 경고**냐.
 * 경고는 막힌 것이 아니라 「알고도 올릴 것이냐」를 묻는 자리다(모달의 send).
 */
export type SubmitOutcome =
  | { ok: true }
  | { ok: false; message: string; overlapWarning?: boolean; warnings?: string[] }

/** SubmissionResult → 모달이 쓰는 결과. 두 화면(장비 탭·전체기록 탭)이 같은 변환을 쓴다. */
export const outcomeOf = (r: SubmissionResult): SubmitOutcome => (
  r.ok ? { ok: true } : { ok: false, message: r.error, overlapWarning: r.overlapWarning, warnings: r.warnings }
)

/**
 * 사용 기록 모달의 저장 — 새 작성·재작성은 결재 상신(/api/showroom/requests, POST·PATCH — 결재선을 함께 보낸다),
 * 기존 기록 수정만 /api/showroom/usage 다. 장비 탭(page)과 전체기록 탭이 같이 쓴다.
 * 2026-09-21 부터 목적 5종이 전부 신청·승인을 거친다 — usage 라우트의 POST 는 막혀 있다.
 */
export async function saveSubmission(sub: UsageSubmission): Promise<SubmissionResult> {
  if (sub.kind === 'usage') {
    const message = sub.usageId
      ? await callShowroomApi('/api/showroom/usage', 'PATCH', { ...sub.payload, usage_id: sub.usageId })
      : await callShowroomApi('/api/showroom/usage', 'POST', sub.payload)
    return message ? { ok: false, error: message } : { ok: true, request: null }
  }
  try {
    const res = await fetch('/api/showroom/requests', {
      method: sub.documentId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sub.documentId ? { ...sub.body, document_id: sub.documentId } : sub.body),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || '신청에 실패했습니다.',
        overlapWarning: data?.overlapWarning === true,
        warnings: Array.isArray(data?.warnings) ? data.warnings.map(String) : undefined,
      }
    }
    return {
      ok: true,
      request: { requestNo: String(data?.request_no ?? ''), pdfOk: data?.pdfOk !== false, retroactive: data?.retroactive === true },
    }
  } catch (e) {
    console.error('[showroom] demo request failed', e)
    return { ok: false, error: '신청 중 오류가 발생했습니다.' }
  }
}

/** 신청을 보낸 뒤 화면에 띄울 문구(장비·가동률 탭). PDF 를 못 만들었으면 그 사실을 덧붙인다. */
export function requestNotice(r: { requestNo: string; pdfOk: boolean; retroactive: boolean }): string {
  const head = r.retroactive
    ? `사후 신청을 보냈습니다 (${r.requestNo}). 사용 기록이 만들어졌고 관리자 확인을 기다립니다.`
    : `사용 신청을 보냈습니다 (${r.requestNo}). 관리자가 승인하면 사용 기록이 만들어집니다.`
  return r.pdfOk ? head : `${head} 다만 승인서 PDF 를 만들지 못했습니다 — 관리자에게 알려주세요.`
}

// ── 사용 기록 → 모달 초기값 ──────────────────────────────────────
const customerOf = (row: ShowroomUsageRow): CustomerHit | null =>
  row.customer_id
    ? { customer_id: row.customer_id, company_name: row.customers?.company_name ?? '', address: null, status: null }
    : null

/** 수정 — 기록 값을 그대로 채운다. */
export function editInitial(row: ShowroomUsageRow, engineerIds: number[]): UsageInitial {
  return {
    usage_id: row.usage_id,
    request_id: row.request_id ?? null,
    device_id: row.device_id,
    usage_date: row.usage_date,
    start_time: normTime(row.start_time),
    end_time: normTime(row.end_time),
    purpose: row.purpose,
    project_name: row.project_name ?? '',
    customer: customerOf(row),
    customer_dept: row.customer_dept ?? '',
    content: row.content ?? '',
    sample_material: row.sample_material ?? '',
    carried_out: row.carried_out === true,
    expected_cost: row.expected_cost == null ? null : Number(row.expected_cost),
    nda_status: row.nda_status,
    expected_result: row.expected_result ?? '',
    result: row.result ?? '',
    result_category: row.result_category,
    issue: row.issue ?? '',
    follow_up: row.follow_up ?? '',
    // 견적번호만 들고 있다 — 나머지 값은 칩에 비어 보이므로 목록에서 다시 고르면 채워진다.
    quote: row.quote_id
      ? { quote_id: row.quote_id, quote_number: row.quotes?.quote_number ?? null, quote_date: null, total_supply: null, status: null }
      : null,
    note: row.note ?? '',
    engineer_ids: engineerIds,
  }
}

// 복사 시간 규칙 — 원본이 끝난 시각부터 2시간. 끝이 22:00 을 넘으면 오후 기본 칸으로 둔다.
const COPY_SPAN_MIN = 120
const COPY_LATEST_END = 22 * 60
const COPY_FALLBACK = { start: '13:00', end: '15:00' }

function copyTimes(prevEnd: string): { start: string; end: string } {
  const start = toMin(normTime(prevEnd))
  const end = start + COPY_SPAN_MIN
  if (end > COPY_LATEST_END) return COPY_FALLBACK
  return { start: toHHMM(start), end: toHHMM(end) }
}

/**
 * 복사 — 이 기록을 바탕으로 새 기록을 연다(원본은 건드리지 않는다).
 * 같은 작업을 이어서 한 경우를 빠르게 적으려는 것이라, 누가·어디서·무엇을 은 그대로 두고
 * 시간은 원본이 끝난 뒤로 옮긴다. 이번 작업의 내용·결과·견적은 새로 적어야 하므로 비운다.
 */
export function copyInitial(row: ShowroomUsageRow, engineerIds: number[]): UsageInitial {
  const { start, end } = copyTimes(row.end_time)
  return {
    usage_id: null,
    request_id: null,   // 복사본은 새 기록(고객 데모면 새 신청)이다
    // 그대로 복사
    device_id: row.device_id,
    usage_date: row.usage_date,
    purpose: row.purpose,
    customer: customerOf(row),
    customer_dept: row.customer_dept ?? '',
    engineer_ids: engineerIds,
    project_name: row.project_name ?? '',
    nda_status: row.nda_status,
    // 시간은 원본 종료 뒤로
    start_time: start,
    end_time: end,
    // 비움 — 이번 작업 내용·기대결과·결과 전부·견적·비고
    content: '',
    sample_material: '',
    carried_out: false,
    expected_cost: null,
    expected_result: '',
    result: '',
    result_category: null,
    issue: '',
    follow_up: '',
    quote: null,
    note: '',
  }
}
