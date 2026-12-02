// 대리점 리드 등록(/lead) 접수 라우트.
//
// ⚠ **공개 라우트 — 인증 없음.** 이 저장소에서 유일하다(2026-11-02 전수 조사). 폼이 로그인
// 없는 공개 페이지라 호출자를 알 수 없고, 그래서 **lib/apiCaller.ts 의 loadCaller 를 쓰지
// 않는다.** 방어선은 셋뿐이다.
//   ① honeypot — 사람 눈에 안 보이는 칸(HONEYPOT_FIELD)이 채워져 오면 **조용히 성공으로**
//      돌려보낸다(봇에게 실패를 알려 주지 않는다. 저장은 하지 않는다).
//   ② 재검증 — 길이·형식·등록표(업종·관심제품·경쟁사·예산·구매시기) 전부 여기서 다시 본다.
//      화면의 검증은 편의일 뿐이다.
//   ③ 중복 검사 — 같은 값이 겹쳐 오는 것을 막는다(경쟁사 중복 등).
//   ④ **속도 제한**(2026-12-02, 8절 보안 조사) — 주소마다 10분에 5번, 서버 한 대가
//      하루에 200번. 넘으면 429 다. 캡차는 아직 없다.
//      그 전에는 제한이 없었다 — 바깥에서 반복문 하나로 리드 표에 쓰레기를 쌓고
//      **우리 메일 계정으로 제가 적은 주소에** 「접수 확인」 메일을 계속 보낼 수 있었다
//      (수신 주소가 폼의 입력값이다). 저장·발송 비용이 들고 발신 평판이 깎인다.
//      ⚠ 메모리로 센다 — 인스턴스마다 제 카운터다. **벽이 아니라 과속방지턱**이고,
//        진짜 벽은 앞단(WAF)이다(docs/security-redteam-20261203.md 로드맵).
//
// 따라서 화면의 검증은 편의일 뿐이고, 여기서 하는 재검증이 유일한 방어선이다.
// 저장은 service role 로 한다(anon 정책에 기대지 않는다). 알림도 여기서만 만든다 —
// 익명 사용자가 notifications 를 직접 건드릴 수 있으면 안 되기 때문이다.
import { adminClient } from '@/lib/apiCaller'
import { NextResponse } from 'next/server'
import { adminEngineerIds, notifyLead } from '@/lib/leadNotify'
import { sendLeadMail, sendPartnerReceiptMail } from '@/lib/leadMail'
import {
  INDUSTRIES, INTEREST_PRODUCTS, COMPETITORS, BUDGET_STATUSES, PURCHASE_PERIODS,
  MAX_LEN, FIELD_LABELS, MEETING_NOTE_MIN, HONEYPOT_FIELD, EMAIL_RE, DEFAULT_COUNTRY,
  LEAD_NO_PREFIX, leadNoTag, CARD_MAX_BYTES, CARD_BUCKET,
} from '@/lib/leadOptions'
import { josa } from '@/lib/josa'
import { isMissingRecallColumn, nextLeadNo as nextLeadNoFrom } from '@/lib/leadRecall'
import { parseDataUrlImage } from '@/lib/imageUpload'
import { todayKST } from '@/lib/date'
import { callerIp, hit, newBucket, sweep, type RateRule } from '@/lib/rateLimit'

// 호출자가 없어도 클라이언트는 **한 곳에서** 받는다(lib/apiCaller.ts 의 adminClient).
const supabaseAdmin = adminClient()

type Body = Record<string, unknown>

// ── 속도 제한 ────────────────────────────────────────────────────────────
/** 한 주소가 10분에 다섯 번. 사람이 폼 하나를 내는 데 다섯 번이면 넉넉하다. */
const PER_IP: RateRule = { limit: 5, windowMs: 10 * 60 * 1000 }
/** 서버 한 대가 하루에 200번 — **메일 계정을 지키는 마지막 턱**이다. */
const PER_DAY: RateRule = { limit: 200, windowMs: 24 * 60 * 60 * 1000 }
const ipBucket = newBucket()
const dayBucket = newBucket()
/** 넘쳤을 때의 글자 — 봇이 아니라 사람이 볼 수도 있다. */
const TOO_MANY = '요청이 너무 잦습니다. 잠시 뒤에 다시 시도해 주세요.'

const tooMany = (retryAfter: number) =>
  NextResponse.json({ error: TOO_MANY }, { status: 429, headers: { 'Retry-After': String(retryAfter) } })

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const bad = (message: string) => NextResponse.json({ error: message }, { status: 400 })

/**
 * 시·도 17곳. 주소에서 시(city)를 뽑을 때 쓰는 유일한 기준이다.
 * 값은 카카오 우편번호 검색이 돌려주는 sido 표기와 같다(정규 주소는 늘 이 이름으로 시작한다).
 */
const SIDO = [
  '서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시', '대전광역시', '울산광역시',
  '세종특별자치시', '경기도', '강원특별자치도', '충청북도', '충청남도', '전북특별자치도', '전라남도',
  '경상북도', '경상남도', '제주특별자치도',
] as const

/**
 * 주소 문자열에서 시·도를 뽑는다. 첫 낱말이 위 목록에 있으면 그 값, 아니면 빈 값이다.
 *
 * 화면(app/lead/page.tsx)은 주소 검색으로 받은 정규 주소를 보내므로 늘 시·도로 시작한다.
 * 손으로 적은 주소는 「울산 북구…」처럼 줄여 쓰기 쉬운데, 그때는 빈 값으로 두어
 * 틀린 지역명을 저장하지 않는다(city 는 목록·엑셀·PDF 에 보여 주기만 하는 값이다).
 *
 * 시·도를 화면에서 따로 받지 않으므로 규칙은 이 한 곳에만 둔다.
 */
const sidoOf = (address: string): string =>
  SIDO.find(s => address.startsWith(s)) ?? ''

/**
 * 그 해의 리드 번호 접두. 서버가 어느 시간대에 떠 있든 한국 기준 연도를 쓴다
 * (UTC 서버라면 1월 1일 오전에 전년도 번호가 나갈 수 있어서 명시한다).
 */
function leadNoPrefix(): string {
  return `${LEAD_NO_PREFIX}-${todayKST().slice(2, 4)}-`
}

/**
 * 그 해의 다음 번호. 뒷자리를 숫자로 파싱해 최댓값을 찾는다
 * (문자열 max 로는 'LD-26-9' 가 'LD-26-10' 보다 커진다).
 * 세 자리로 채우되 999 를 넘으면 자릿수가 자연히 늘어난다.
 */
async function nextLeadNo(prefix: string): Promise<string> {
  // 쓰고 있는 번호와 **반납된 번호**를 함께 읽는다. 반납이 있으면 가장 작은 것부터 쓴다
  // (lib/leadRecall.ts 의 nextLeadNo — 하네스가 그 규칙을 지킨다).
  const [live, back] = await Promise.all([
    supabaseAdmin.from('leads').select('lead_no').like('lead_no', `${prefix}%`),
    // 회수 칸이 아직 없는 DB 에서도 발급은 돌아야 한다 — 실패하면 반납 없음으로 본다.
    supabaseAdmin.from('leads').select('recalled_no').is('lead_no', null).like('recalled_no', `${prefix}%`),
  ])
  if (live.error) console.error('[lead] 번호 조회 실패', live.error)
  if (back.error && !isMissingRecallColumn(back.error)) console.error('[lead] 반납 번호 조회 실패', back.error)
  return nextLeadNoFrom(
    prefix,
    ((live.data ?? []) as { lead_no: string | null }[]).map(r => r.lead_no),
    ((back.data ?? []) as { recalled_no: string | null }[]).map(r => r.recalled_no),
  )
}

// 명함 이미지 검증은 공지 이미지와 같은 규칙이라 lib/imageUpload.ts 로 뺐다.
// (검사 내용·오류 문구는 종전과 같다 — 상한과 이름만 넘겨준다.)
type CardImage = { bytes: Buffer; ext: 'jpg' | 'png' | 'webp'; contentType: string }

const parseCard = (raw: unknown): { ok: true; card: CardImage | null } | { ok: false; error: string } => {
  const r = parseDataUrlImage(raw, CARD_MAX_BYTES, '명함')
  return r.ok ? { ok: true, card: r.image } : r
}

/** 'YYYY-MM-DD' 인지, 그리고 실재하는 날짜인지(2026-02-30 같은 값 차단) 본다. */
function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  // UTC 로만 만들고 UTC 로만 읽어 시간대에 따라 날짜가 밀리지 않게 한다.
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d
}

export async function POST(req: Request) {
  // ── 속도 제한이 **맨 앞**이다 — 몸통을 읽기 전에 돌려보낸다(읽는 것도 일이다). ──
  const now = Date.now()
  sweep(ipBucket, PER_IP, now)
  const byIp = hit(ipBucket, callerIp(req), PER_IP, now)
  if (!byIp.ok) {
    console.warn('[lead] 속도 제한 — 주소별', { retryAfter: byIp.retryAfter })
    return tooMany(byIp.retryAfter)
  }
  const byDay = hit(dayBucket, 'all', PER_DAY, now)
  if (!byDay.ok) {
    console.error('[lead] 속도 제한 — 하루 상한', { retryAfter: byDay.retryAfter })
    return tooMany(byDay.retryAfter)
  }

  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return bad('요청을 읽을 수 없습니다.')
  }

  // 허니팟 — 사람 눈에 보이지 않는 칸이 채워져 있으면 봇이다.
  // 봇에게 실패를 알리면 우회를 시도하므로, 저장하지 않고 성공처럼 응답한다.
  if (str(body[HONEYPOT_FIELD])) {
    console.error('[lead] honeypot triggered — 저장하지 않고 성공 응답')
    return NextResponse.json({ success: true })
  }

  // ── 필수 텍스트 ──
  // 항목 이름은 FIELD_LABELS 한 곳에서만 온다(길이 초과 문구도 같은 것을 쓴다).
  // 주소는 2026-09-28 부터 필수다(주소 검색으로 받는다). 시(city)는 주소에서 뽑으므로 받지 않는다.
  const required = [
    'partner_company', 'partner_name', 'partner_email', 'customer_company', 'products', 'address',
    'contact_name', 'contact_dept', 'contact_mobile', 'meeting_note',
  ] as const
  const value: Record<string, string> = {}
  for (const key of required) {
    const v = str(body[key])
    if (!v) return bad(`${FIELD_LABELS[key]}${josa(FIELD_LABELS[key], '을')} 입력해주세요.`)
    value[key] = v
  }

  // 국내 리드만 받는다 — 국가는 화면에서 받지 않고 여기서 고정한다.
  value.country = DEFAULT_COUNTRY
  // 시·도는 주소에서 뽑는다. 화면이 보낸 값은 쓰지 않는다(자유 입력 오타를 그대로 저장하지 않기 위해).
  value.city = sidoOf(value.address)

  // ── 선택 텍스트 ──
  for (const key of ['partner_contact', 'request_note', 'contact_title', 'contact_office_tel', 'contact_email'] as const) {
    value[key] = str(body[key])
  }

  // ── 길이 제한 — 컬럼이 text 라 서버에서 막지 않으면 무제한으로 들어온다 ──
  for (const [key, max] of Object.entries(MAX_LEN)) {
    if ((value[key] ?? '').length > max) {
      const label = FIELD_LABELS[key as keyof typeof MAX_LEN]
      return bad(`${label}${josa(label, '은')} ${max}자를 넘을 수 없습니다.`)
    }
  }

  // ── 형식·길이 규칙 ──
  // 파트너사 이메일은 필수다(빈 값은 위 required 가 걸렀다). 형식은 고객사 이메일과 같은 EMAIL_RE 로 본다.
  if (!EMAIL_RE.test(value.partner_email)) return bad('파트너사 이메일 형식이 올바르지 않습니다.')
  // 고객사 담당자 이메일은 선택 항목이다 — 적어 보냈을 때만 형식을 본다.
  if (value.contact_email && !EMAIL_RE.test(value.contact_email)) return bad('이메일 형식이 올바르지 않습니다.')
  if (value.meeting_note.length < MEETING_NOTE_MIN) {
    return bad(`회의록은 ${MEETING_NOTE_MIN}자 이상 입력해주세요.`)
  }

  // ── 화이트리스트 — 폼을 우회한 임의 값을 막는다 ──
  const industry = str(body.industry)
  if (!INDUSTRIES.includes(industry)) return bad('산업군 값이 올바르지 않습니다.')

  const interestProduct = str(body.interest_product)
  if (!(INTEREST_PRODUCTS as readonly string[]).includes(interestProduct)) {
    return bad('관심 제품 값이 올바르지 않습니다.')
  }

  const budgetStatus = str(body.budget_status)
  if (!(BUDGET_STATUSES as readonly string[]).includes(budgetStatus)) {
    return bad('예산 값이 올바르지 않습니다.')
  }

  const purchasePeriod = str(body.purchase_period)
  if (!(PURCHASE_PERIODS as readonly string[]).includes(purchasePeriod)) {
    return bad('예상 구매 기간을 선택해주세요.')
  }

  const rawCompetitor = Array.isArray(body.competitor) ? body.competitor : []
  const competitor = rawCompetitor.map(str).filter(Boolean)
  if (competitor.some(c => !(COMPETITORS as readonly string[]).includes(c))) {
    return bad('경쟁사 값이 올바르지 않습니다.')
  }
  if (new Set(competitor).size !== competitor.length) return bad('경쟁사가 중복되었습니다.')

  const competitorOther = str(body.competitor_other)
  if (competitorOther.length > MAX_LEN.competitor_other) {
    return bad(`${FIELD_LABELS.competitor_other}${josa(FIELD_LABELS.competitor_other, '은')} ${MAX_LEN.competitor_other}자를 넘을 수 없습니다.`)
  }

  // 날짜는 date 컬럼이라 'YYYY-MM-DD' 문자열을 그대로 넣는다(Date 객체를 거치지 않는다).
  const expectedPurchase = str(body.expected_purchase)
  if (expectedPurchase && !isValidDate(expectedPurchase)) {
    return bad('예상 구매 시기가 올바른 날짜가 아닙니다.')
  }

  // 명함(선택). 형식이 틀리면 여기서 거절한다 — 리드를 저장한 뒤 실패하는 것보다 낫다.
  const parsed = parseCard(body.business_card)
  if (!parsed.ok) return bad(parsed.error)
  const card = parsed.card

  const row = {
    partner_company: value.partner_company,
    partner_name: value.partner_name,
    // str() 이 앞뒤 공백만 뗀 값을 그대로 넣는다 — 이 코드베이스에 메일 소문자 변환 규칙이 없어 새로 만들지 않는다.
    partner_email: value.partner_email,
    partner_contact: value.partner_contact || null,
    customer_company: value.customer_company,
    industry,
    products: value.products,
    address: value.address || null,
    city: value.city,
    country: value.country,
    interest_product: interestProduct,
    request_note: value.request_note || null,
    competitor: competitor.length ? competitor : null,
    competitor_other: competitorOther || null,
    budget_status: budgetStatus,
    purchase_period: purchasePeriod || null,
    expected_purchase: expectedPurchase || null,
    // 화면은 이름을 한 칸으로 받고 contact_name 에 그대로 담는다.
    // 옛 contact_first_name / contact_last_name 은 NOT NULL 이 풀렸으므로 건드리지 않는다(NULL 로 남는다).
    contact_name: value.contact_name,
    contact_dept: value.contact_dept || null,
    contact_title: value.contact_title || null,
    // 이메일은 선택 항목이 됐지만 leads.contact_email 은 NOT NULL 이다(스키마는 건드리지 않는다).
    // 빈 문자열로 저장한다 — 화면·PDF 의 Row 는 빈 값을 '-' 로 그리므로 표시는 달라지지 않는다.
    contact_email: value.contact_email,
    contact_office_tel: value.contact_office_tel || null,
    contact_mobile: value.contact_mobile,
    meeting_note: value.meeting_note,
  }

  // 번호를 붙여 넣는다. 동시에 들어온 두 요청이 같은 번호를 계산해도 unique 인덱스가
  // 한쪽을 튕겨내므로, 튕긴 쪽은 다시 읽어 다음 번호를 받는다. 인덱스가 최종 방어선이다.
  const prefix = leadNoPrefix()
  // created_at 은 접수 확인 메일의 '접수일시'에 쓴다(저장 시각을 다시 조회하지 않으려고 함께 받는다).
  type Saved = { lead_id: number; lead_no: string | null; created_at: string | null }
  let saved: Saved | null = null
  let conflicted = false
  for (let attempt = 0; attempt < 5; attempt++) {
    const leadNo = await nextLeadNo(prefix)
    const { data, error } = await supabaseAdmin
      .from('leads')
      .insert({ ...row, lead_no: leadNo })
      .select('lead_id, lead_no, created_at')
      .single<Saved>()
    if (!error && data) { saved = data; break }
    if (error?.code === '23505') {   // 번호가 겹쳤다 — 다시 계산해서 재시도
      conflicted = true
      console.error('[lead] 번호 충돌, 재시도', { attempt: attempt + 1, leadNo })
      continue
    }
    console.error('[lead] insert failed', error)
    return NextResponse.json({ error: '등록에 실패했습니다. 잠시 후 다시 시도해주세요.' }, { status: 500 })
  }

  // 다섯 번 모두 번호가 겹쳤다면 번호 없이 저장한다 — 리드 자체를 잃는 것보다 낫다.
  if (!saved && conflicted) {
    console.error('[lead] 번호 발급 5회 실패 — 번호 없이 저장한다', { prefix })
    const { data, error } = await supabaseAdmin
      .from('leads')
      .insert(row)
      .select('lead_id, lead_no, created_at')
      .single<Saved>()
    if (error || !data) {
      console.error('[lead] insert failed', error)
      return NextResponse.json({ error: '등록에 실패했습니다. 잠시 후 다시 시도해주세요.' }, { status: 500 })
    }
    saved = data
  }
  if (!saved) {
    return NextResponse.json({ error: '등록에 실패했습니다. 잠시 후 다시 시도해주세요.' }, { status: 500 })
  }

  // ── 명함 업로드 ──
  // 리드를 저장한 뒤에 올린다. 파일명에 lead_id 를 넣어야 어느 리드의 명함인지 파일만 봐도 알 수 있고,
  // 이름을 서버가 정하므로 클라이언트가 경로를 조작하거나 남의 파일을 덮어쓸 수 없다.
  //
  // 업로드가 실패해도 리드 저장은 되돌리지 않는다 — 명함은 부가 정보이고,
  // 여기서 리드를 지우면 파트너사가 애써 적은 내용이 통째로 사라진다.
  // 대신 그 사실을 응답에 담아 완료 화면이 알리도록 한다.
  let cardWarning: string | null = null
  if (card) {
    const fileName = `lead-${saved.lead_id}-${Date.now()}.${card.ext}`
    const { error: upErr } = await supabaseAdmin.storage
      .from(CARD_BUCKET)
      .upload(fileName, card.bytes, { contentType: card.contentType, upsert: false })
    if (upErr) {
      console.error('[lead] 명함 업로드 실패', { leadId: saved.lead_id, fileName, error: upErr })
      cardWarning = '명함 이미지를 저장하지 못했습니다. 담당자에게 따로 전달해주세요.'
    } else {
      const { error: linkErr } = await supabaseAdmin
        .from('leads')
        .update({ business_card_url: fileName })
        .eq('lead_id', saved.lead_id)
      if (linkErr) {
        // 파일은 올라갔는데 연결에 실패했다 — 아무도 찾을 수 없는 파일이 남으므로 되돌린다.
        console.error('[lead] 명함 연결 실패, 올린 파일을 지운다', { leadId: saved.lead_id, fileName, error: linkErr })
        const { error: rmErr } = await supabaseAdmin.storage.from(CARD_BUCKET).remove([fileName])
        if (rmErr) console.error('[lead] 고아 명함 파일 삭제 실패', { fileName, error: rmErr })
        cardWarning = '명함 이미지를 저장하지 못했습니다. 담당자에게 따로 전달해주세요.'
      }
    }
  }

  // 알림은 부가 작업이다 — 실패해도 리드 저장을 되돌리지 않고 성공으로 응답한다.
  // 등록 알림은 리드 관리자(재직 superadmin)에게만 간다. 담당자는 배정될 때 따로 받는다.
  await notifyLead({
    engineerIds: await adminEngineerIds(),
    title: '신규 리드 등록',
    message: `${leadNoTag(saved.lead_no)}신규 리드가 등록되었습니다.`,
    type: 'lead_created',
    leadId: saved.lead_id,
  })

  // 메일도 부가 작업이다. 종 알림과 독립적으로 처리한다 — 한쪽이 실패해도 다른 쪽과 리드 저장은 그대로다.
  // 값은 방금 저장한 row 를 그대로 쓴다(다시 조회하지 않는다).
  await sendLeadMail({ lead_id: saved.lead_id, lead_no: saved.lead_no, ...row })

  // 파트너사 접수 확인 메일 — 내부 알림을 보낸 뒤에 보낸다(순서: 내부 먼저, 파트너사 나중).
  // 주소가 없으면(칸이 생기기 전 등록분) 건너뛴다. 실패해도 접수는 성공이며, 성패는 응답에 담는다.
  // 공개 폼은 파트너사가 보는 화면이라 실패를 안내하지 않는다 — 이미 못 받은 상태고 접수는 정상이다.
  let partnerMailSent = false
  if (row.partner_email) {
    partnerMailSent = await sendPartnerReceiptMail({
      lead_id: saved.lead_id,
      lead_no: saved.lead_no,
      partner_email: row.partner_email,
      partner_name: row.partner_name,
      customer_company: row.customer_company,
      interest_product: row.interest_product,
      created_at: saved.created_at,
    })
  }

  return NextResponse.json({ success: true, partnerMailSent, ...(cardWarning ? { cardWarning } : null) })
}
