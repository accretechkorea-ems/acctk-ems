import type { AgencyJoin } from '@/lib/customerAgency'

export type Customer = {
  customer_id: number
  /** 지금 화면에 보이는 이름. 새로 등록한 줄은 「회사명 사업장명」을 합쳐 둔 값이다. */
  company_name: string | null
  /** 사업장명(선택). 회사명은 부모 줄에 있다 — lib/customerLabel.ts */
  site_name?: string | null
  address: string | null
  status: string | null
  /** 대리점 줄(customers.is_agency)을 가리키는 FK. null 이면 직판. */
  agency_customer_id?: number | null
  /** 조인해 온 대리점 이름 — lib/customerAgency.ts 의 CUSTOMER_AGENCY_SELECT 로 읽는다. */
  agency_ref?: AgencyJoin
  /** 자유 메모(일본 직수입·이전·사명 변경 같은 한 줄 사정). 상세·수정 폼에서 본다. */
  note?: string | null
  /** 지역1 — 정본 17개 약칭(lib/region.ts). 저장할 때 늘 normalizeRegion 을 지난다. */
  region1?: string | null
  /** 회사 영문명 — 회사 줄(is_parent)에만 적는다. 검색이 한글 이름과 함께 본다. */
  name_en?: string | null
  // 사업장을 묶는 소속회사. 상세는 select(*) 로 읽으므로 값이 들어온다.
  // 목록·검색용 조회는 이 컬럼을 가져오지 않으므로 선택 속성으로 둔다.
  parent_customer_id?: number | null
  is_parent?: boolean | null
  is_agency?: boolean | null
}

export type Device = {
  device_id: number
  customer_id: number
  device_name: string | null
  device_name2: string | null
  option: string | null
  serial_number: string | null
  packing_list_url: string | null
  install_date: string | null
  install_year: string | number | null
  /**
   * 납입 시점 한 쌍 — 2026-12-04 에 더했다(db/devices_install_at_20261204.sql).
   * 화면은 `select('*')` 로 읽으므로 그대로 들어온다. 칸이 없던 때의 줄에는
   * `undefined` 가 와서 `lib/deviceInstall.ts` 의 폴백이 옛 두 칸으로 적는다.
   * `install_day_known` 이 **null 이면 false 로 읽는다**(그 파일 머리말의 ⚠).
   */
  install_at?: string | null
  install_day_known?: boolean | null
  program: string | null
  image_url: string | null
  category: string | null
  /** 사용 상태 — 기본 '사용중'. '폐기' 면 목록에서 숨긴다(lib/deviceStatus.ts). */
  status: string | null
  /** 폐기한 날(date). 폐기가 아니면 null 이다. */
  disposed_at: string | null
  /**
   * 2026-11-26 에 더한 셋(db/devices_delivery_20261126.sql · equipment_master_20261126.sql).
   * 화면은 `select('*')` 로 읽으므로 SQL 을 돌리면 그대로 들어온다 — 돌리기 전에는 undefined 다.
   */
  install_due_month?: string | null
  source_quote_id?: number | null
  master_pending?: boolean | null
}

export type Contact = {
  contact_id: number
  customer_id: number
  name: string | null
  department: string | null
  position: string | null
  phone: string | null
  email: string | null
  /**
   * 2026-11-25 에 더한 네 칸(db/contacts_fields_20261125.sql). 화면은 `select('*')` 로
   * 읽으므로 전부터 값은 와 있었는데 이 표에 없어 타입이 모르고 있었다 — 담당자 카드가
   * 휴대폰과 회사 전화를 가려 보여 주려면 필요하다(phone 은 **회사 전화**다).
   */
  mobile?: string | null
  fax?: string | null
  name_en?: string | null
  memo?: string | null
}

/** 서비스 레포트 첨부파일. report_url(레포트 본체)과는 별개다 — PDF 에는 들어가지 않는다. */
export type ServiceAttachment = {
  attachment_id: number
  service_id: number
  /** service-attachments 버킷 안의 파일명. 열 때 서명 URL 을 받는다. */
  file_path: string
  /** 올린 사람이 보던 이름. 표시 전용이다. */
  file_name: string
  content_type: string | null
  byte_size: number | null
  sort_order: number
  uploaded_by: number | null
  created_at: string
  engineers?: { name: string; position: string | null } | null
}

/**
 * 신규 설치 준비 항목 한 줄(service_install_prep).
 * 항목 4종은 lib/installPrep.ts 의 PREP_ITEMS 가 정하고, 쓰기는 /api/install-prep 만 한다.
 */
export type InstallPrep = {
  prep_id: number
  service_id: number
  /** freight · site · waste · forklift */
  item_key: string
  /** 협의완료 · 미확인 */
  status: string
  /** 화물·지게차 — 업체명 / 기사 연락처 / 예정시각(HH:MM[:SS]) */
  vendor: string | null
  contact: string | null
  planned_at: string | null
  /** 설치 장소·폐기물 — 협의 상대 */
  counterpart: string | null
  note: string | null
  /** 협의완료로 바꾼 사람. 서버가 세션에서 박는다. */
  done_by: number | null
  done_at: string | null
  created_at: string
  updated_at: string
  engineers?: { name: string; position: string | null } | null
}

export type ServiceHistory = {
  service_id: number
  customer_id: number
  device_id: number | null
  visit_date: string | null
  service_notes: string | null
  etc_notes: string | null
  visitor: string | null
  service_type: string | null
  contact_id: number | null
  is_paid: boolean | null
  work_hours: number | null
  start_time: string | null
  end_time: string | null
  report_url: string | null
  service_engineers?: { engineer_id: number; engineers: { name: string; position: string | null } }[]
  service_attachments?: ServiceAttachment[]
}

export type SalesActivity = {
  activity_id: number
  opportunity_id: number | null
  customer_id: number
  engineer_id: number | null
  contact_id: number | null
  activity_date: string | null
  activity_type: string
  content: string | null
  created_at: string
  updated_at: string
  engineers?: { name: string; position: string | null } | null
  contacts?: { name: string | null; position: string | null } | null
  sales_opportunities?: { title: string } | null
}

export type HoldingNote = {
  note_id: number
  holding_id: number
  engineer_id: number | null
  content: string
  created_at: string
  engineers?: { name: string; position: string | null } | null
}

export type Holding = {
  holding_id: number
  service_id: number | null
  device_id: number
  customer_id: number
  title: string
  started_at: string
  resolved_at: string | null
  resolved_note: string | null
  created_by: number | null
  created_at: string
  updated_at: string
  // status·disposed_at 은 **폐기 뱃지** 때문에 함께 읽는다 — 홀딩은 지난 기록이라
  // 폐기된 장비를 그대로 가리킨다(그 장비는 목록에서 숨겨져 찾아도 안 나온다).
  // 조회가 그 두 칸을 빼고 읽어 올 수도 있어 선택 칸으로 둔다(없으면 「사용중」으로 본다 —
  // lib/deviceStatus.ts 의 isDisposed).
  devices?: {
    device_name: string | null; device_name2: string | null; serial_number: string | null
    status?: string | null; disposed_at?: string | null
  } | null
  engineers?: { name: string; position: string | null } | null
  holding_notes?: HoldingNote[]
  // 홀딩 현황 화면에서만 함께 읽는다 (업체 상세는 이미 업체를 알고 있어 생략)
  customers?: { company_name: string | null } | null
}

export type HoldingForm = {
  title: string
  started_at: string
  first_note: string
}

export type SalesOpportunity = {
  opportunity_id: number
  customer_id: number
  engineer_id: number | null
  title: string
  stage: string
  expected_amount: number | null
  expected_close: string | null
  lost_reason: string | null
  lost_note: string | null
  /**
   * 실주 사유 셋 — db/lost_reasons_20261126.sql 이 더한 칸이다. 아직 없는 DB 가 있어
   * 선택 칸으로 둔다(없으면 undefined 로 온다). 끝난 건 표가 「실주 · 가격 · ZEISS」로 적는다.
   */
  lost_reason_id?: number | null
  competitor?: string | null
  lost_at?: string | null
  closed_at: string | null
  created_at: string
  updated_at: string
  engineers?: { name: string; position: string | null } | null
  /**
   * 조인해 온 업체 한 줄. 사업장명·부모(회사) 이름은 **읽는 쪽이 있을 때만** 들어온다
   * (lib/customerLabel.ts 의 CUSTOMER_NAME_SELECT — 포캐스트 판이 쓴다, 2026-11-26).
   */
  customers?: {
    company_name: string | null
    site_name?: string | null
    /** 묶인 회사의 번호 — 상세 모달의 회사 링크가 쓴다(2026-11-30). 읽는 쪽이 있을 때만 들어온다. */
    parent_customer_id?: number | null
    parent?: { company_name?: string | null } | { company_name?: string | null }[] | null
  } | null
  // 이 기회에 연결된 견적 (quotes.opportunity_id 역방향 임베딩)
  quotes?: { quote_id: number; quote_number: string; quote_date: string; total_supply: number; status: string; pdf_url: string | null }[]
}

export type OpportunityForm = {
  customer_id: number | null   // 파이프라인에서 신규 등록할 때 고른다. 업체 상세에서는 그 업체로 고정
  title: string
  stage: string
  expected_amount: string       // 입력 중에는 문자열로 두고 저장할 때 숫자로 바꾼다
  expected_close: string        // 'YYYY-MM' (월 단위 입력)
  engineer_id: number | null
  lost_reason: string
  lost_note: string
}

export type SalesActivityForm = {
  opportunity_id: number | null
  activity_date: string
  activity_type: string
  contact_id: number | null
  content: string
}

export type Engineer = {
  engineer_id: number
  name: string
  position: string | null
  resigned_date?: string | null
  /** 소속 팀 이름(engineers.teams). 포캐스트 화면의 팀 필터가 읽는다 — 조회가 select(*) 라 늘 들어온다. */
  teams?: string | null
}

export type Quote = {
  quote_id: number
  quote_number: string
  quote_date: string
  customer_id: number | null
  dealer_id: number | null
  total_supply: number
  total_amount: number
  total_cost: number | null
  total_profit: number | null
  profit_rate: number | null
  status: string
  recipient: string | null
  // order_date · revenue_date 는 코드에서 쓰지 않는다(수주·매출 시점은 처리 시각 컬럼이 정본).
  pdf_url?: string | null
  /** 등록 시각. 활동 이력 정렬이 이 값을 쓴다(select('*') 로 들어온다). */
  created_at?: string | null
  engineers?: { name: string; position: string | null }
  quote_items?: { product_name: string | null; price_list?: { model_jp: string | null } | null }[]
}

export type ServiceForm = {
  visit_date: string
  service_notes: string
  etc_notes: string
  visitor: string
  service_type: string
  contact_id: number | null
  is_paid: boolean
  work_hours: string
  start_time: string
  end_time: string
}

export type DeviceForm = {
  device_name: string
  device_name2: string
  option: string
  serial_number: string
  program: string
  install_date: string
  category: string
}

/** 담당자 폼 — 명함과 같은 칸이다(lib/contactForm.ts CONTACT_FIELDS). */
export type ContactForm = {
  name: string
  name_en: string
  department: string
  position: string
  mobile: string
  phone: string
  fax: string
  email: string
  memo: string
}

export type CustomerEditFormData = {
  /** 저장할 때 「회사명 사업장명」을 합쳐 넣는다(hooks/customer/useCustomerCrud.ts). */
  company_name: string
  site_name: string
  address: string
  /** 대리점 줄의 id. null 이면 직판. */
  agency_customer_id: number | null
  status: string
  /** 사업장을 묶는 소속회사. null 이면 적혀 있는 company_name 으로 찾거나 만든다. */
  parent_customer_id: number | null
  /** 자유 메모. 빈칸이면 저장할 때 null 로 들어간다. */
  note: string
  /**
   * 회사를 **새로 만들며** 저장할 때의 분류 — 회사 줄에 들어간다.
   *
   * 부모 없는 사업장을 고칠 때 회사명을 골라 두지 않으면 적혀 있는 이름으로 회사를
   * 만든다. 전에는 그 회사에 분류가 비어 있었다(등록 폼·ParentPicker 의 「새 회사로
   * 등록」은 분류를 받는데, 이 길만 받지 않았다). 그래서 같은 값을 여기서도 받는다.
   */
  new_company_industry: string
}
