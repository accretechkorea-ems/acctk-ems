'use client'

import { useMemo, Suspense, useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import Icon from '@/components/common/Icon'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { canViewMenu } from '@/lib/permissions'
import { INITIALS_TAKEN_MESSAGE, isInitialsTaken } from '@/lib/initials'
import { josa } from '@/lib/josa'
import { downsizeImage } from '@/lib/leadCardImage'
import {
  NOTICE_MAX_IMAGES, NOTICE_TITLE_MAX, NOTICE_BODY_MAX,
  clearDismiss, noticePhase, type Notice, type NoticePhase,
} from '@/lib/notices'
import { invalidateTeamPerms, loadTeamPerms } from '@/lib/teamPerms'
import { inSalesStats, scopeChoiceOf, scopeValueOf, SCOPE_LABELS, type SalesScopeChoice } from '@/lib/salesScope'
import { loadMe, invalidateMe } from '@/lib/appData/me'
import { invalidateEngineers } from '@/lib/appData/engineers'
// 팀 권한은 메뉴 단위다. 목록·묶음·파생 규칙은 모두 이 파일 한곳에서 온다.
import { checkableGroups, MENU_PERMS } from '@/lib/menuPerms'
import AccessGate from '@/components/common/AccessGate'
import QuoteCategoryManager from '@/components/admin/QuoteCategoryManager'
import ActivityTypeManager from '@/components/admin/ActivityTypeManager'
import PriceListImportModal from '@/components/admin/priceList/PriceListImportModal'
import { selectableOffices, invalidateOffices, type Office } from '@/lib/offices'
import { geocodeAddress } from '@/lib/geocode'
import { ALL_DIVISION, ALL_TAB, DIVISIONS, DIVISION_CODE, DIVISION_TAB, isAllDivision, tabCounts, toDivision, type Division, type DivisionTabKey } from '@/lib/division'
import {
  ADMIN_NOT_FOR_ALL, MIN_SUPER_ADMINS, ROLE_CHIP, canEditRole, divisionTabsFor, isSuperRole, roleChangeBlocked, roleLabel, roleOf,
  type Role,
} from '@/lib/roles'
import { useToast } from '@/components/common/Toast'
import { customerDelete } from '@/lib/customerDelete.client'
import { APPROVAL_PATH } from '@/lib/approval/types'
import { useConfirm } from '@/components/common/ConfirmDialog'
import { useFieldErrors, FieldError, errBorder } from '@/components/common/fieldErrors'
import AutocompleteInput from '@/components/common/AutocompleteInput'
import { Z } from '@/lib/zIndex'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard from '@/components/common/ModalCard'
import { todayKST, nowKSTParts } from '@/lib/date'
import { R } from '@/lib/radius'
import ResetPasswordButton from '@/components/admin/ResetPasswordButton'
import TempPasswordModal from '@/components/admin/TempPasswordModal'
import { BAND_BG, FAINT, MUTED, NEUTRAL_BG, SKELETON, SUB } from '@/components/common/ui'

const BLUE = '#234ea2'
const PAGE_BG = '#f4f5f7'
const CARD_BG = '#ffffff'
const BORDER = SKELETON
const TEXT = '#111113'
const GRAY = SUB
const DANGER = '#dc2626'

type Engineer = {
  engineer_id: number
  name: string
  position: string | null
  teams: string | null
  email: string | null
  initials: string | null
  /** 역할 — member · admin · super_admin. 칸이 없으면 오지 않는다. */
  role?: string | null
  permission_level: string
  resigned_date: string | null
  office: string | null
  /** 실적 집계 개인 설정(null = 소속 팀 설정을 따른다). 판정은 lib/salesScope.ts. */
  in_sales_stats: boolean | null
}

/** 소속회사 한 줄 — 목록에 필요한 것만. childCount 는 살아있는 사업장 수다. */

type SalesTarget = {
  target_id: number
  engineer_id: number | null
  year: number
  quarter: number | null
  target_amount: number | null        // 매출 목표
  order_target_amount: number | null  // 수주 목표
}

type Team = {
  id: number
  name: string
  is_special: boolean
  display_order: number
  /** 팀의 사업부(teams.division). 비면 계측이다 — 권한 체크 목록을 이 값으로 거른다. */
  division: string | null
  /** 실적·활동 집계에 넣는 팀인가(판정은 lib/salesScope.ts). 개인 값으로 덮을 수 있다. */
  in_sales_stats: boolean
  /**
   * 사업부 전환 가능(teams.can_switch_division, 2026-11-23). 이 팀 사람은 사이드바에서
   * 계측/반도체를 고르고 어느 사업부에 있든 관리·실적 메뉴를 본다.
   * 칸을 아직 넣지 않은 DB 에서는 undefined 로 온다 — 저장할 때 503 이 그 사실을 알려 준다.
   */
  can_switch_division?: boolean | null
}

// 팀 관리 표의 열 폭 — 팀 이름(남는 폭) · 권한 개수 · 묶음별 요약(남는 폭) · 버튼 두 개.
// 메뉴 권한은 14개라 칸으로 나열하면 표가 넘친다. 표에는 요약만 두고 상세는 편집 모달에서 본다.
// 팀 관리 표의 열 — 팀명 · 사업부 · 인원 · 집계 · 보이는 메뉴 칩 · 버튼(2026-12-01).
const TEAM_GRID = 'minmax(110px, 1fr) 84px 60px 48px minmax(220px, 2fr) 120px'

/** 칩으로 보여 줄 메뉴 수 — 그보다 많으면 「+N」으로 접는다. */
const TEAM_CHIP_MAX = 5
// 사무실 표 — 코드·이름·주소(남는 폭)·좌표·순서·사용·버튼.
const OFFICE_GRID = '90px 80px minmax(160px, 1fr) 170px 48px 48px 150px'

/**
 * 묶음별로 켜진 개수(예: 고객 3 · 영업 2).
 *
 * 2026-12-01 — 팀 표는 이제 **메뉴 이름 칩**을 보여 준다(숫자만으로는 무엇이 열렸는지
 * 모른다). 이 요약은 그 자리에서 빠졌지만, 다른 곳에서 쓸 수 있게 남겨 둔다.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const permSummary = (keys: Set<string>): string =>
  checkableGroups()
    .map(g => ({ title: g.title, n: g.items.filter(i => keys.has(i.key)).length }))
    .filter(g => g.n > 0)
    .map(g => `${g.title} ${g.n}`)
    .join(' · ')

// 견적서 서비스비의 부대비용 표준 항목·단가. 견적서는 저장 시점 단가를 복사해 쓰므로
// 여기서 값을 바꿔도 과거 견적의 금액은 변하지 않는다.
type ExpensePreset = {
  preset_id: number
  item_name: string
  unit_price: number
  display_order: number
  is_active: boolean
}

const numKR = (n: number) => Math.round(n).toLocaleString('ko-KR')

const POSITION_ORDER: Record<string, number> = {
  '총괄': 0, '관리자': 1, '수석': 2, '책임': 3, '선임': 4, '사원': 5,
}

/**
 * 직원 목록이 읽는 칸. **역할(role)은 따로 붙인다** — 그 칸이 없는 DB 에서는 42703 으로
 * 조회 전체가 거절되므로, 길게 한 번 읽어 보고 안 되면 짧은 것으로 내려간다.
 */
const ENGINEER_BASE = 'engineer_id, name, position, teams, email, initials, permission_level, resigned_date, office, in_sales_stats'
const ENGINEER_COLUMNS = ENGINEER_BASE + ', role'

/**
 * 직원 목록을 읽는다 — **두 자리에서 똑같이** 쓴다. 역할 칸이 없는 DB 에서는 42703
 * 으로 조회 전체가 거절되므로 짧은 목록으로 한 번 더 내려간다. 열 목록을 글자가 아닌
 * 변수로 주면 supabase-js 가 줄의 꼴을 잃어버리므로(GenericStringError) 여기서 한 번만
 * 꼴을 되찾아 준다.
 */
async function readEngineers(db: ReturnType<typeof createClient>): Promise<Engineer[]> {
  const read = (cols: string) => db.from('engineers').select(cols).order('engineer_id')
  let { data, error } = await read(ENGINEER_COLUMNS)
  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    ;({ data, error } = await read(ENGINEER_BASE))
  }
  return (data ?? []) as unknown as Engineer[]
}
const POSITIONS = ['사장', '총괄', '수석', '책임', '선임', '사원']

/**
 * 직원 등록 폼의 **시작값** — 폼을 열 때 넣는 값이자 「적은 것이 있는가」의 기준이다
 * (ModalOverlay 의 dirty. 한곳에서 만들지 않으면 둘이 갈려 「바뀐 게 없는데 묻는다」가 생긴다).
 */
const emptyAddForm = () => ({
  name: '', position: '사원', teams: '', email: '', initials: '', password: '', office: '',
  scope: 'team' as SalesScopeChoice,
})

/** 직원 수정 폼의 시작값 — 고른 직원의 지금 값이다(없으면 빈 값). 같은 이유로 한곳에 둔다. */
const editFormOf = (e: Engineer | null) => ({
  name: e?.name ?? '',
  position: e?.position || (e ? '사원' : ''),
  teams: e?.teams || '',
  email: e?.email || '',
  initials: e?.initials || '',
  permission_level: e?.permission_level || 'member',
  office: e?.office || '',
  scope: e ? scopeChoiceOf(e.in_sales_stats) : ('team' as SalesScopeChoice),
})

function AdminPageInner() {
  const supabase = createClient()
  const router = useRouter()
  const searchParams = useSearchParams()
  const toast = useToast()
  const confirmDialog = useConfirm() // native confirm 과 이름 충돌 피하려 confirmDialog
  const [loading, setLoading] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [currentEngineer, setCurrentEngineer] = useState<Engineer | null>(null)

  // 견적서 삭제 안내 — 목록도 삭제 버튼도 없다(전자결재 5단계). 결재함으로 보내는 알림창만 남는다.
  const [showQuoteModal, setShowQuoteModal] = useState(false)

  // 목표 금액 관리
  const [showTargetModal, setShowTargetModal] = useState(false)
  const [targets, setTargets] = useState<SalesTarget[]>([])
  const [targetLoading, setTargetLoading] = useState(false)
  const thisYear = nowKSTParts().y
  const [targetYear, setTargetYear] = useState(thisYear)
  const [editingTarget, setEditingTarget] = useState<{ engineerId: number | null; amount: string; orderAmount: string } | null>(null)
  const [savingTarget, setSavingTarget] = useState(false)

  // 직원 관리
  const [showEngineerModal, setShowEngineerModal] = useState(false)
  const [engineers, setEngineers] = useState<Engineer[]>([])
  const [engineerLoading, setEngineerLoading] = useState(false)
  const [showAddEngineer, setShowAddEngineer] = useState(false)
  const [addForm, setAddForm] = useState(emptyAddForm)
  const [addLoading, setAddLoading] = useState(false)
  const [editEngineer, setEditEngineer] = useState<Engineer | null>(null)
  const [editForm, setEditForm] = useState(() => editFormOf(null))
  const [editLoading, setEditLoading] = useState(false)
  const [deleteEngineer, setDeleteEngineer] = useState<Engineer | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [resignDate, setResignDate] = useState<string>('')
  /** 팀 이름 → 팀의 실적 집계 값. 개인 설정이 null 일 때 이 값을 따른다. */
  const [teamScope, setTeamScope] = useState<Map<string, boolean>>(new Map())
  /** 목표 관리창의 「집계 제외 직원」 접기. 기본은 닫아 둔다 — 평소에 볼 목록이 아니다. */
  const [showExcluded, setShowExcluded] = useState(false)
  /** 집계 설정을 저장 중인 직원. 선택칸을 잠그는 데만 쓴다. */
  const [savingScope, setSavingScope] = useState<number | null>(null)
  const [showLogModal, setShowLogModal] = useState(false)

  /**
   * **삭제된 회사** — 임시 카드 (2026-11-27, 묶음6 4-4).
   *
   * 되돌리는 길은 「정리 필요」 탭의 소탭 하나에만 있었다. 그 탭을 걷으면서(4-1)
   * **지워진 회사를 되살릴 자리가 사라졌다** — 그래서 여기 임시로 둔다.
   * 리뉴얼 때 **휴지통**(사업장·담당자·장비까지 한자리)으로 흡수한다.
   */
  const [showDeletedModal, setShowDeletedModal] = useState(false)
  const [deletedRows, setDeletedRows] = useState<{ customer_id: number; company_name: string; hint: string }[] | null>(null)
  const [deletedBusy, setDeletedBusy] = useState(false)
  const loadDeletedCompanies = useCallback(async () => {
    setDeletedBusy(true)
    const r = await customerDelete({ action: 'list-deleted', target: 'company' })
    setDeletedBusy(false)
    if (!r.ok) { toast.error(r.error); return }
    const rows = (r.data.rows ?? []) as { customer_id: number; company_name: string; hint: string }[]
    setDeletedRows(rows)
  }, [toast])
  const restoreCompany = async (id: number, name: string) => {
    setDeletedBusy(true)
    const r = await customerDelete({ action: 'restore', target: 'company', id })
    setDeletedBusy(false)
    if (!r.ok) { toast.error(r.error); return }
    toast.success(`${name} 을(를) 되돌렸습니다`)
    void loadDeletedCompanies()
  }

  // 팀 관리
  /** 사업부 탭 — 팀도 직원도 **사업부로 갈라 본다**(2026-12-01). */
  /** 전사(ALL)는 한쪽이 아니다 — 두 사업부를 다 보는 팀이다(2026-12-02). */
  /** 팀 표의 사업부 탭 — null 이면 전체(전사+계측+반도체). */
  const [teamTab, setTeamTab] = useState<DivisionTabKey>(null)
  /** 직원 표의 사업부 탭 — null 이면 전체. */
  const [engTab, setEngTab] = useState<DivisionTabKey>(null)
  /** 직원 검색 — 이름·이메일·팀. */
  const [engQuery, setEngQuery] = useState('')
  /**
   * 퇴사자를 **보여 줄까** — 기본은 아니다(2026-12-02).
   *
   * 2026-12-01 에는 목록에 함께 세우고 「비활성」으로 적었다(「왜 안 보이지」를 막으려고).
   * 그런데 89명 가운데 나간 사람이 쌓이면 **지금 일하는 사람을 찾는 일**이 느려진다.
   * 그래서 기본은 빼고, 탭 줄 오른쪽의 「퇴사자 N명 보기」로 켠다. 켜면 취소선과
   * 「퇴사」 칩으로 서고, **탭 건수에는 들지 않는다**(건수는 지금 일하는 사람 수다).
   */
  const [showResigned, setShowResigned] = useState(false)
  /** 고치는 창에서 고른 역할. 저장할 때 한 번에 보낸다. */
  const [editRole, setEditRole] = useState<Role>('member')
  /** 새 팀의 사업부 — **만들 때 고르고, 만든 뒤에는 바꾸지 않는다**. */
  const [newTeamDivision, setNewTeamDivision] = useState<Division | 'ALL'>('계측')
  const [showTeamModal, setShowTeamModal] = useState(false)

  // ── 공지 관리 ──
  // 목록 조회는 RLS(authenticated SELECT)로 직접 읽고, 쓰기는 전부 /api/notice 로 보낸다.
  const [showNoticeModal, setShowNoticeModal] = useState(false)
  const [notices, setNotices] = useState<Notice[]>([])
  const [noticeLoading, setNoticeLoading] = useState(false)
  const [noticeTab, setNoticeTab] = useState<NoticePhase>('active')
  const [noticeSaving, setNoticeSaving] = useState(false)
  // 작성/수정 폼. editing 이 null 이면 폼을 닫은 상태, 0 이면 새 공지다.
  const [noticeEditing, setNoticeEditing] = useState<number | null>(null)
  const [noticeForm, setNoticeForm] = useState({ title: '', body: '', starts_at: '', ends_at: '' })
  // 이미지 — 이미 올라간 것은 URL, 새로 고른 것은 data URL 로 같은 배열에 담는다(배열 순서가 표시 순서).
  const [noticeImages, setNoticeImages] = useState<string[]>([])
  const noticeErr = useFieldErrors<'title' | 'starts_at' | 'ends_at'>()

  // ── 소속회사 관리 ──
  // 소속회사(customers.is_parent = true)는 여러 업체를 묶는 껍데기 행이라 주소·장비가 없다.
  // 만들기만 하고 지울 수단이 없어 오타 행이 쌓이던 것을 여기서 정리한다.

  // ── 사무실 관리 ──
  // 값은 offices 테이블이 정본이다. 직원 등록·수정의 사무실 드롭다운도 같은 목록을 쓴다.
  // 사무실도 모달에서만 쓴다 — 훅으로 늘 읽지 않고, 사무실·직원 모달을 열 때 fetchOffices() 가 읽는다.
  const [officesLoading, setOfficesLoading] = useState(false)
  const [officeList, setOfficeList] = useState<Office[]>([])
  const [showOfficeModal, setShowOfficeModal] = useState(false)
  const [officeSaving, setOfficeSaving] = useState(false)
  const [officeEditing, setOfficeEditing] = useState<Office | null>(null)   // null 이면 추가
  const [officeAddOpen, setOfficeAddOpen] = useState(false)
  const emptyOfficeForm = { code: '', label: '', address: '', latitude: '', longitude: '', sort_order: '0' }
  const [officeForm, setOfficeForm] = useState(emptyOfficeForm)
  const [geoState, setGeoState] = useState<{ busy: boolean; message: string }>({ busy: false, message: '' })
  /**
   * 지금 입력칸에 있는 좌표가 "어느 주소의 것인지".
   * 좌표값끼리 비교하지 않는 이유: 주소를 조금만 고쳐 좌표가 같게 나오는 경우
   * (예: 끝에 층수 추가) 좌표 찾기를 눌러도 값이 그대로라 영영 저장할 수 없게 된다.
   * 수정 창을 열 때는 저장된 주소, 좌표 찾기에 성공하면 그때 쓴 주소,
   * 좌표를 손으로 고치면 그 시점의 주소를 담는다.
   */
  const [coordAddress, setCoordAddress] = useState('')
  const [teamsList, setTeamsList] = useState<Team[]>([])
  const [teamLoading, setTeamLoading] = useState(false)
  const [newTeamName, setNewTeamName] = useState('')
  /** 새 팀의 「실적 집계 대상」 — 기본은 꺼짐(teams.in_sales_stats 의 기본값과 같다). */
  const [newTeamStats, setNewTeamStats] = useState(false)
  /** 편집 모달의 「실적 집계 대상」. 권한과 함께 저장한다(권한 라우트는 손대지 않는다). */
  const [permEditStats, setPermEditStats] = useState(false)
  /** 편집 모달의 「사업부 전환 가능」. 집계 대상과 같은 자리(teams)라 한 번의 저장으로 묶는다. */
  const [permEditSwitch, setPermEditSwitch] = useState(false)
  /**
   * 권한 창에서 고르는 **팀 사업부** (2026-12-02).
   *
   * 팀을 옮기면 **그 팀 사람들의 사업부가 함께 바뀐다** — 사업부는 사람에게 붙지 않고
   * 팀에 붙기 때문이다(lib/division.ts). 그래서 super admin 만 고칠 수 있고,
   * 저장 전에 **몇 명이 함께 바뀌는지** 묻는다.
   */
  const [permEditDivision, setPermEditDivision] = useState<string>('')
  // 새 팀에 켤 메뉴 키. 저장은 라우트가 하고, 화면은 키 목록만 들고 있는다.
  const [newTeamPerm, setNewTeamPerm] = useState<string[]>([])
  const [addTeamLoading, setAddTeamLoading] = useState(false)
  const [deletingTeam, setDeletingTeam] = useState<number | null>(null)
  // 새 팀 추가는 어쩌다 한 번 쓰므로 접어 두고, 목록이 모달의 본체가 되게 한다.
  const [addTeamOpen, setAddTeamOpen] = useState(false)
  // 저장 중인 팀 — 그 행과 편집 모달을 잠근다.
  const [savingTeamId, setSavingTeamId] = useState<number | null>(null)
  // 팀 이름 → 켜져 있는 메뉴 키. 표의 요약과 편집 모달의 초기값이 여기서 나온다.
  const [teamMenus, setTeamMenus] = useState<Map<string, Set<string>>>(new Map())
  // 권한 편집 모달 — 팀 하나의 메뉴를 고르고 저장 버튼으로 한 번에 보낸다.
  const [permEditTeam, setPermEditTeam] = useState<Team | null>(null)
  const [permEditKeys, setPermEditKeys] = useState<string[]>([])
  /** 견적 열람·내려받기 기록 한 줄 — 표가 읽는 칸만 적는다. */
  type QuoteAccessLogRow = {
    log_id: number
    downloaded_at: string
    action: string | null
    quote_number: string | null
    company_name: string | null
    engineers: { name: string | null } | null
  }
  const [logs, setLogs] = useState<QuoteAccessLogRow[]>([])
  const [logLoading, setLogLoading] = useState(false)

  const [showPresetModal, setShowPresetModal] = useState(false)
  // ── 견적 분류 관리 ── 목록·쓰기는 모달 컴포넌트가 들고 있다(RLS 가 권한을 본다).
  const [showCategoryModal, setShowCategoryModal] = useState(false)
  const [showActivityTypeModal, setShowActivityTypeModal] = useState(false)
  // 가격표 등록 — 종류·엑셀 읽기·서버 호출은 모달 컴포넌트가 들고 있다.
  const [showPriceListModal, setShowPriceListModal] = useState(false)
  const [presets, setPresets] = useState<ExpensePreset[]>([])
  const [presetLoading, setPresetLoading] = useState(false)
  const [editingPreset, setEditingPreset] = useState<{ presetId: number; itemName: string; unitPrice: string } | null>(null)
  const [savingPreset, setSavingPreset] = useState(false)
  const [newPreset, setNewPreset] = useState({ itemName: '', unitPrice: '' })
  const [addPresetLoading, setAddPresetLoading] = useState(false)
  const [deletingPreset, setDeletingPreset] = useState<number | null>(null)

  // ── 폼별 검증 에러 (폼마다 독립 인스턴스 → 서로 새지 않음). 각 gate state 로 초기화 ──
  const targetErr = useFieldErrors<'amount'>()
  const addEngErr = useFieldErrors<'name' | 'email' | 'password' | 'initials' | 'teams'>()
  const editEngErr = useFieldErrors<'name' | 'teams' | 'initials'>()
  const resignErr = useFieldErrors<'resignDate'>()
  const teamErr = useFieldErrors<'teamName'>()
  const presetErr = useFieldErrors<'itemName'>()          // 항목 추가 폼
  const presetEditErr = useFieldErrors<'itemName'>()      // 인라인 수정
  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => { targetErr.setErrors({}) }, [editingTarget])
  useEffect(() => { addEngErr.setErrors({}) }, [showAddEngineer])
  useEffect(() => { editEngErr.setErrors({}) }, [editEngineer])
  useEffect(() => { resignErr.setErrors({}) }, [deleteEngineer])
  useEffect(() => { teamErr.setErrors({}) }, [showTeamModal])
  useEffect(() => { presetErr.setErrors({}) }, [showPresetModal])
  useEffect(() => { presetEditErr.setErrors({}) }, [editingPreset])
  /* eslint-enable react-hooks/exhaustive-deps */

  useEffect(() => {
    const check = async () => {
      // 본인은 공통 층에서(조회 0회 — docs/perf-rules.md 1).
      // 미로그인은 미들웨어가 /login 으로 보낸다. 리다이렉트 대신 미허가 처리(AccessGate).
      const { me: eng } = await loadMe()
      if (!eng) { setLoading(false); return }

      // 진입 판정은 관리 메뉴 권한 기준. currentEngineer 는 기존대로 유지.
      if (canViewMenu(eng, 'admin')) {
        // 화면의 Engineer 모양으로 옮긴다(이 화면은 이름·권한을 빈 값 없는 글자로 다룬다).
        setCurrentEngineer({
          engineer_id: eng.engineer_id,
          name: eng.name ?? '',
          position: eng.position,
          teams: eng.teams,
          email: eng.email,
          initials: eng.initials,
          permission_level: eng.permission_level ?? '',
          // **역할을 반드시 싣는다**(2026-12-02 긴급) — 이 한 칸을 빠뜨리면 roleOf 가
          //   옛 깃발로 떨어져 super admin 이 admin 으로 보이고 전사 탭이 사라진다.
          role: eng.role ?? null,
          resigned_date: eng.resigned_date,
          office: eng.office,
          in_sales_stats: eng.in_sales_stats,
        })
        setAuthorized(true)
      }
      setLoading(false)
    }
    check()
  }, [])

  // 옛 알림(link: '/admin?tab=quotes')으로 들어오면 안내창을 연다.
  // 그 알림은 이제 만들지 않지만, 예전에 받은 것이 알림함에 남아 있어 길을 알려 줘야 한다.
  useEffect(() => {
    if (!authorized) return
    if (searchParams.get('tab') !== 'quotes') return
    setShowQuoteModal(true)
  }, [authorized, searchParams])

  // 모달을 닫으면 주소의 tab 도 지운다(뒤로 가기 기록을 늘리지 않도록 replace).
  const closeQuoteModal = () => {
    setShowQuoteModal(false)
    if (searchParams.get('tab')) router.replace('/admin')
  }

  const fetchLogs = async () => {
    setLogLoading(true)
    const sevenDaysAgo = new Date()
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)
    const { data } = await supabase
      .from('download_logs')
      .select('*, engineers(name)')
      .gte('downloaded_at', sevenDaysAgo.toISOString())
      .order('downloaded_at', { ascending: false })
      .limit(1000)
    setLogs(data || [])
    setLogLoading(false)
  }
  // ── 견적서 ──────────────────────────────────────────────────────────────────
  // 견적을 지우는 코드는 이 화면에서 없앴다(전자결재 5단계).
  //
  // 견적 삭제는 결재 완료 시점에 딱 한 곳에서만 실행된다 — lib/approval/quoteDelete.ts 의
  // onCompleteQuoteDelete. 여기에 직접 지우는 길을 남겨 두면 결재선도 이력도 없이 지워지고,
  // 실행 경로가 둘로 갈려 어느 쪽이 지웠는지 추적할 수 없다.
  //
  // 대기 중인 삭제 요청 목록도 뺐다 — 같은 목록을 결재함에서 결재선·이력과 함께 본다.

  // ── 목표 금액 ───────────────────────────────────────────────────────────────
  const fetchTargetData = async () => {
    setTargetLoading(true)
    // 팀 값(in_sales_stats)도 같이 읽는다 — 목록을 집계 대상/제외로 가르는 데 쓴다.
    // loadTeamPerms 는 모듈 캐시라 이미 읽었으면 왕복이 늘지 않는다.
    const [eData, { data: tData }, permMap] = await Promise.all([
      // 열을 꼽아 적는다(규칙 5). **자택 주소 세 칸은 넣지 않는다** — 남의 사는 곳은
      // 화면에 그리지 않아도 목록에 실으면 브라우저까지 나간다(lib/appData/me.ts).
      readEngineers(supabase),
      supabase.from('sales_targets').select('*').eq('year', targetYear).is('quarter', null),
      loadTeamPerms(),
    ])
    setTeamScope(new Map([...permMap].map(([name, p]) => [name, p.inSalesStats])))
    const sorted = eData.sort((a: Engineer, b: Engineer) =>
      (POSITION_ORDER[a.position ?? ''] ?? 99) - (POSITION_ORDER[b.position ?? ''] ?? 99)
    )
    setEngineers(sorted)
    setTargets(tData || [])
    setTargetLoading(false)
  }

  useEffect(() => { if (showTargetModal) fetchTargetData() }, [targetYear])

  const getTarget = (engineerId: number | null) => targets.find(t => t.engineer_id === engineerId) ?? null

  const handleSaveTarget = async () => {
    if (!editingTarget) return
    const salesRaw = editingTarget.amount.trim()
    const orderRaw = editingTarget.orderAmount.trim()
    // 수주·매출 둘 다 비면 기존 목표 삭제
    if (!salesRaw && !orderRaw) {
      const existing = getTarget(editingTarget.engineerId)
      if (existing) await supabase.from('sales_targets').delete().eq('target_id', existing.target_id)
      setEditingTarget(null)
      fetchTargetData()
      return
    }
    // 비어 있으면 null, 값이 있으면 숫자. 하나만 입력해도 저장.
    const sales = salesRaw ? Number(salesRaw.replace(/,/g, '')) : null
    const order = orderRaw ? Number(orderRaw.replace(/,/g, '')) : null
    const bad = (v: number | null) => v != null && (isNaN(v) || v < 0)
    if (!targetErr.validate({ amount: (bad(sales) || bad(order)) ? '올바른 금액을 입력해주세요' : null })) return
    setSavingTarget(true)
    const existing = getTarget(editingTarget.engineerId)
    if (existing) {
      await supabase.from('sales_targets').update({ target_amount: sales, order_target_amount: order }).eq('target_id', existing.target_id)
    } else {
      await supabase.from('sales_targets').insert({ engineer_id: editingTarget.engineerId, year: targetYear, quarter: null, target_amount: sales, order_target_amount: order })
    }
    setSavingTarget(false)
    setEditingTarget(null)
    fetchTargetData()
  }

  /**
   * 개인 집계 설정을 바로 저장한다. 저장이 끝나면 목록이 다시 갈려(대상 ↔ 제외)
   * 그 행이 다른 묶음으로 옮겨 간다 — 눌렀던 자리에 남지 않는 것이 정상이다.
   *
   * engineers 쓰기는 service role 라우트에서만 한다. update-engineer 는 이름·팀까지
   * 전부 다시 쓰므로, 한 칸만 고치는 좁은 길(engineer-sales-scope)을 따로 쓴다.
   */
  const handleSaveScope = async (eng: Engineer, choice: SalesScopeChoice) => {
    const next = scopeValueOf(choice)
    if (next === (eng.in_sales_stats ?? null)) return
    setSavingScope(eng.engineer_id)
    try {
      const res = await fetch('/api/engineer-sales-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engineer_id: eng.engineer_id, in_sales_stats: next }),
      })
      const result = await res.json().catch(() => ({ error: `서버 오류 (${res.status})` }))
      if (!res.ok || result.error) { toast.error(`오류: ${result.error ?? '알 수 없는 오류'}`); return }
      // 집계 대상이 바뀌면 실적 현황·활동 현황이 보는 캐시도 낡는다.
      // 자기 자신을 고쳤을 때는 홈 「내 실적」 카드가 보는 me 캐시까지 버려야 한다.
      invalidateEngineers()
      invalidateTeamPerms()
      invalidateMe()
      setEngineers(prev => prev.map(e => e.engineer_id === eng.engineer_id ? { ...e, in_sales_stats: next } : e))
      toast.success(`${eng.name} · 집계 ${SCOPE_LABELS[choice]}`)
    } catch {
      toast.error('오류가 발생했습니다')
    } finally {
      setSavingScope(null)
    }
  }

  /** 목표 관리창·직원 모달이 함께 쓰는 3선택 칸. 값은 팀 설정 / 포함 / 제외. */
  const scopeSelect = (
    value: SalesScopeChoice,
    onPick: (c: SalesScopeChoice) => void,
    opts?: { disabled?: boolean; width?: number; hint?: string },
  ) => (
    <select value={value} onChange={e => onPick(e.target.value as SalesScopeChoice)}
      disabled={opts?.disabled}
      title={`실적 현황·활동 현황·포캐스트 집계에 넣을지${opts?.hint ? ` — ${opts.hint}` : ''}`}
      style={{
        ...inp, width: opts?.width ?? 108, padding: '5px 8px', fontSize: 12, fontWeight: 600,
        color: value === 'team' ? GRAY : TEXT, flexShrink: 0,
        cursor: opts?.disabled ? 'wait' : 'pointer',
      }}>
      <option value="team">집계: {SCOPE_LABELS.team}</option>
      <option value="in">집계: {SCOPE_LABELS.in}</option>
      <option value="out">집계: {SCOPE_LABELS.out}</option>
    </select>
  )

  // ── 직원 관리 ───────────────────────────────────────────────────────────────
  /**
   * 직원 목록 — **여기서는 공통 캐시를 쓰지 않는다.** 이 화면이 직원을 고치는 자리이고,
   * 편집 칸(이니셜·프로필 등)까지 전부 필요하며 저장 직후 다시 읽어야 한다.
   * 대신 읽을 때마다 공통 캐시를 버려, 다른 화면이 옛 이름을 계속 쓰지 않게 한다.
   */
  const fetchEngineers = async () => {
    setEngineerLoading(true)
    invalidateEngineers()
    // 위 조회와 같은 열 목록이다 — 자택 주소 세 칸은 넣지 않는다.
    const data = await readEngineers(supabase)
    const sorted = data.sort((a: Engineer, b: Engineer) =>
      (POSITION_ORDER[a.position ?? ''] ?? 99) - (POSITION_ORDER[b.position ?? ''] ?? 99)
    )
    setEngineers(sorted)
    setEngineerLoading(false)
  }

  const handleAddEngineer = async () => {
    const ok = addEngErr.validate({
      name: addForm.name.trim() ? null : '이름을 입력해주세요',
      email: addForm.email.trim() ? null : '이메일을 입력해주세요',
      password: addForm.password.trim() ? null : '초기 비밀번호를 입력해주세요',
      // 이미 쓰는 이니셜이면 여기서 막는다. 최종 판정은 DB 인덱스가 하고(아래 23505 처리),
      // 이 검사는 저장을 눌러보기 전에 알려주기 위한 것이다.
      initials: !addForm.initials.trim()
        ? '이니셜을 입력해주세요'
        : isInitialsTaken(engineers, addForm.initials) ? INITIALS_TAKEN_MESSAGE : null,
      teams: addForm.teams ? null : '팀을 선택해주세요',
    })
    if (!ok) return
    setAddLoading(true)
    try {
      const res = await fetch('/api/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: addForm.email.trim(),
          password: addForm.password.trim(),
          name: addForm.name.trim(),
          position: addForm.position,
          teams: addForm.teams,
          initials: addForm.initials.trim().toUpperCase(),
          office: addForm.office,
          in_sales_stats: scopeValueOf(addForm.scope),
        }),
      })
      const result = res.ok
        ? await res.json().catch(() => ({}))
        : await res.json().catch(() => ({ error: `서버 오류 (${res.status})` }))
      if (!res.ok || result.error) {
        const msg = result.error ?? '알 수 없는 오류'
        // 이니셜 중복은 어느 칸이 문제인지 분명하므로 토스트가 아니라 그 칸에 붙인다.
        if (msg === INITIALS_TAKEN_MESSAGE) addEngErr.setErrors(p => ({ ...p, initials: msg }))
        else toast.error(`오류: ${msg}`)
        setAddLoading(false)
        return
      }
      toast.success(`${addForm.name} 직원이 등록되었습니다`)
      setShowAddEngineer(false)
      setAddForm({ name: '', position: '사원', teams: '', email: '', initials: '', password: '', office: '', scope: 'team' })
      fetchEngineers()
    } catch {
      toast.error('오류가 발생했습니다')
    }
    setAddLoading(false)
  }

  const handleUpdateEngineer = async () => {
    if (!editEngineer) return
    if (!editEngErr.validate({
      name: editForm.name.trim() ? null : '이름을 입력해주세요',
      teams: editForm.teams ? null : '팀을 선택해주세요',
      // 자기 자신은 뺀다 — 값을 그대로 다시 저장하는 것이 정상 경로다.
      initials: !editForm.initials.trim()
        ? '이니셜을 입력해주세요'
        : isInitialsTaken(engineers, editForm.initials, editEngineer.engineer_id)
          ? INITIALS_TAKEN_MESSAGE : null,
    })) return
    setEditLoading(true)
    try {
      const res = await fetch('/api/update-engineer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engineer_id: editEngineer.engineer_id,
          name: editForm.name.trim(),
          position: editForm.position,
          teams: editForm.teams,
          email: editForm.email.trim(),
          initials: editForm.initials.trim().toUpperCase(),
          permission_level: editForm.permission_level,
          // 역할(2026-12-01) — 라우트가 **다시 판정한다**(super admin 만, 그리고 두 명 아래로는 못 내린다).
          role: editRole,
          office: editForm.office,
          in_sales_stats: scopeValueOf(editForm.scope),
        }),
      })
      const result = await res.json().catch(() => ({ error: `서버 오류 (${res.status})` }))
      if (!res.ok || result.error) {
        const msg = result.error ?? '알 수 없는 오류'
        // 이니셜 중복은 어느 칸이 문제인지 분명하므로 등록 모달과 같이 그 칸에 붙인다.
        if (msg === INITIALS_TAKEN_MESSAGE) editEngErr.setErrors(p => ({ ...p, initials: msg }))
        else toast.error(`오류: ${msg}`)
        setEditLoading(false)
        return
      }
      toast.success('직원 정보가 수정되었습니다')
      setEditEngineer(null)
      fetchEngineers()
    } catch {
      toast.error('오류가 발생했습니다')
    }
    setEditLoading(false)
  }

  /**
   * **퇴사 처리** (2026-12-02) — 오늘로 비활성으로 돌리고 처리 시각을 남긴다.
   *
   * 「비활성」과 무엇이 다른가: 그쪽은 날짜를 골라 넣는 자리(소급·복직 되돌리기)이고,
   * 이쪽은 **지금 나간 사람**을 한 번에 처리한다. 묻는 말이 그 뜻을 그대로 적는다.
   * 로그인 계정(auth)은 지우지 않는다 — 그 일은 대시보드에서 따로 한다.
   */
  const resignNow = async (eng: Engineer) => {
    const ok = await confirmDialog({
      title: '퇴사 처리',
      message: '퇴사 처리합니다. 로그인이 막히고 목록에서 숨겨집니다. 기록은 남습니다.',
      confirmText: '퇴사',
      cancelText: '취소',
      variant: 'danger',
    })
    if (!ok) return
    setEditLoading(true)
    try {
      const res = await fetch('/api/update-engineer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engineer_id: eng.engineer_id, resigned_date: todayKST() }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) {
        toast.error((json?.error as string | undefined) ?? '퇴사 처리하지 못했습니다')
        return
      }
      toast.success(`${eng.name} 퇴사 처리했습니다`)
      setEditEngineer(null)
      invalidateEngineers()
      await fetchEngineers()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '퇴사 처리하지 못했습니다')
    } finally {
      setEditLoading(false)
    }
  }

  const handleDeleteEngineer = async () => {
    if (!deleteEngineer) return
    if (!resignErr.validate({ resignDate: resignDate ? null : '삭제일을 선택해주세요' })) return
    setDeleteLoading(true)
    try {
      const res = await fetch('/api/delete-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engineer_id: deleteEngineer.engineer_id, email: deleteEngineer.email, resigned_date: resignDate }),
      })
      if (!res.ok) {
        const result = await res.json().catch(() => ({ error: `서버 오류 (${res.status})` }))
        toast.error(`오류: ${result.error ?? '알 수 없는 오류'}`)
        setDeleteLoading(false)
        return
      }
      const result = await res.json()
      if (result.error) { toast.error(`오류: ${result.error}`); setDeleteLoading(false); return }
      const name = deleteEngineer.name
      setDeleteEngineer(null)
      fetchEngineers()
      // 퇴사 처리는 됐는데 로그인 계정만 안 지워진 경우 — 목록은 갱신하되 성공으로 넘기지 않는다.
      if (result.warning) toast.error(result.warning)
      else toast.success(`${name} 직원이 삭제되었습니다`)
    } catch {
      toast.error('오류가 발생했습니다')
    }
    setDeleteLoading(false)
  }


  // ── 공지 관리 ──────────────────────────────────────────────────────────────
  const fetchNotices = async () => {
    setNoticeLoading(true)
    const { data, error } = await supabase
      .from('notices')
      .select('notice_id, title, body, image_urls, starts_at, ends_at, created_at')
      .order('notice_id', { ascending: false })
    if (error) console.error('[admin] 공지 조회 실패', error)
    setNotices((data as Notice[]) ?? [])
    setNoticeLoading(false)
  }

  const openNoticeForm = (n: Notice | null) => {
    noticeErr.setErrors({})
    if (n) {
      setNoticeEditing(n.notice_id)
      setNoticeForm({ title: n.title, body: n.body ?? '', starts_at: n.starts_at, ends_at: n.ends_at })
      setNoticeImages((n.image_urls ?? []).filter(Boolean))
    } else {
      const today = todayKST()
      setNoticeEditing(0)
      setNoticeForm({ title: '', body: '', starts_at: today, ends_at: today })
      setNoticeImages([])
    }
  }

  /** 고른 파일을 화면에서 줄여 배열에 담는다. 원본은 서버로 보내지 않는다(명함과 같은 방식). */
  const addNoticeImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const room = NOTICE_MAX_IMAGES - noticeImages.length
    if (room <= 0) { toast.error(`이미지는 최대 ${NOTICE_MAX_IMAGES}장까지 올릴 수 있습니다`); return }
    const picked = Array.from(files).slice(0, room)
    if (files.length > room) toast.error(`이미지는 최대 ${NOTICE_MAX_IMAGES}장까지 올릴 수 있습니다`)
    const added: string[] = []
    for (const f of picked) {
      if (!f.type.startsWith('image/')) { toast.error('이미지 파일만 올릴 수 있습니다'); continue }
      try {
        const r = await downsizeImage(f)
        added.push(r.dataUrl)
      } catch (e) {
        console.error('[notice] 이미지 변환 실패', e)
        toast.error('이미지를 처리하지 못했습니다')
      }
    }
    if (added.length) setNoticeImages(prev => [...prev, ...added])
  }

  const moveNoticeImage = (from: number, to: number) =>
    setNoticeImages(prev => {
      if (to < 0 || to >= prev.length) return prev
      const next = [...prev]
      const [x] = next.splice(from, 1)
      next.splice(to, 0, x)
      return next
    })

  const saveNotice = async () => {
    const ok = noticeErr.validate({
      title: noticeForm.title.trim() ? null : '제목을 입력해주세요',
      starts_at: noticeForm.starts_at ? null : '게시 시작일을 선택해주세요',
      ends_at: !noticeForm.ends_at ? '게시 종료일을 선택해주세요'
        : noticeForm.ends_at < noticeForm.starts_at ? '종료일이 시작일보다 앞설 수 없습니다' : null,
    })
    if (!ok) return
    setNoticeSaving(true)
    const res = await fetch('/api/notice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: noticeEditing ? 'update' : 'create',
        noticeId: noticeEditing || undefined,
        title: noticeForm.title.trim(),
        body: noticeForm.body,
        starts_at: noticeForm.starts_at,
        ends_at: noticeForm.ends_at,
        images: noticeImages,
      }),
    })
    const json = await res.json().catch(() => ({}))
    setNoticeSaving(false)
    if (!res.ok || json.error) { toast.error(json.error ?? `서버 오류 (${res.status})`); return }
    toast.success(noticeEditing ? '공지를 수정했습니다' : '공지를 등록했습니다')
    setNoticeEditing(null)
    fetchNotices()
  }

  const deleteNotice = async (n: Notice) => {
    const ok = await confirmDialog({
      title: '공지 삭제',
      message: `'${n.title}'${josa(n.title, '을')} 삭제하시겠습니까?\n첨부한 이미지도 함께 지워지며 되돌릴 수 없습니다.`,
      confirmText: '삭제', variant: 'danger',
    })
    if (!ok) return
    const res = await fetch('/api/notice', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', noticeId: n.notice_id }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok || json.error) { toast.error(json.error ?? `서버 오류 (${res.status})`); return }
    // 이 브라우저에 남아 있던 「보지 않기」 기록도 함께 치운다.
    clearDismiss(n.notice_id)
    toast.success('공지를 삭제했습니다')
    if (noticeEditing === n.notice_id) setNoticeEditing(null)
    fetchNotices()
  }

  const visibleNotices = notices.filter(n => noticePhase(n) === noticeTab)

  // ── 소속회사 관리 ──────────────────────────────────────────────────────────
  // 사업장 수는 자식 행을 한 번에 읽어 화면에서 센다. 소속회사가 수백 개라
  // 회사마다 count 질의를 날리면 요청이 그만큼 늘어난다(삭제 직전 판정은 서버가 다시 한다).

  // ── 팀 관리 ────────────────────────────────────────────────────────────────
  const fetchTeams = async () => {
    setTeamLoading(true)
    // 팀 목록과 팀별 메뉴 권한을 함께 읽는다. 권한은 로더의 캐시를 그대로 쓰고,
    // 저장 직후에는 캐시를 버린 뒤 부르므로 새 값이 온다.
    const [{ data }, menuMap] = await Promise.all([
      supabase.from('teams').select('*').order('display_order'),
      loadTeamPerms(),
    ])
    setTeamsList((data as Team[]) ?? [])
    setTeamMenus(new Map([...menuMap].map(([name, p]) => [name, p.menus])))
    setTeamScope(new Map([...menuMap].map(([name, p]) => [name, p.inSalesStats])))
    setTeamLoading(false)
  }

  const handleAddTeam = async () => {
    if (!teamErr.validate({ teamName: newTeamName.trim() ? null : '팀 이름을 입력해주세요' })) return
    setAddTeamLoading(true)
    // 팀 추가는 **서버 라우트**가 한다(2026-11-23) — 브라우저 열쇠로는 teams 에 쓰지 않는다.
    // 순서(display_order)도 서버가 정한다. 화면이 센 값은 다른 사람이 방금 만든 팀을 모른다.
    // 권한은 만들어진 뒤 저장 라우트로 따로 보낸다(team_permissions 와 teams 컬럼을 함께 맞춘다).
    // 사업부는 **만들 때 정한다** — 만든 뒤에는 바꾸지 않는다(그 팀 사람들의 메뉴가 통째로 바뀐다).
    const created = await teamWrite('POST', {
      name: newTeamName.trim(), in_sales_stats: newTeamStats, division: newTeamDivision,
    })
    if (!created.ok) {
      setAddTeamLoading(false)
      toast.error(created.error)
      return
    }
    const permErr = newTeamPerm.length > 0 ? await saveTeamPermKeys(created.team.id, newTeamPerm) : null
    setAddTeamLoading(false)
    if (permErr) {
      // 팀은 만들어졌다 — 권한만 못 들어간 상태라 그대로 알리고 목록은 새로 읽는다.
      toast.error(`'${newTeamName.trim()}' 팀은 만들었지만 권한 저장에 실패했습니다 (${permErr}). 편집에서 다시 설정해주세요`)
    }
    setNewTeamName('')
    setNewTeamPerm([])
    setNewTeamStats(false)
    // 전체 탭에서는 고른 사업부가 없다 — 새 팀 폼은 계측으로 둔다(teams.division 기본값).
    setNewTeamDivision(teamTab ?? '계측')
    setAddTeamOpen(false)
    await dropTeamPermCache()
    fetchTeams()
  }

  const closeTeamModal = () => {
    setShowTeamModal(false)
    setAddTeamOpen(false)
    setNewTeamName('')
    setNewTeamPerm([])
    setNewTeamStats(false)
  }

  // ── 팀 권한 편집 ──
  // 추가 폼과 편집 모달이 같은 체크박스 묶음을 쓴다(두 벌 만들지 않는다).
  // 전원 공개 메뉴(홈·알림·건의사항)는 체크 대상이 아니라 목록에 넣지 않는다.
  /**
   * 메뉴 권한 체크 목록. division 을 받아 **그 사업부 메뉴만** 그린다(2026-11-23).
   * 새 팀은 계측으로 만들어지므로(teams.division 기본값) 추가 폼도 계측으로 그린다.
   */
  /**
   * 체크 목록을 **어느 사업부로** 거를까 — 전환 가능한 팀은 거르지 않는다(2026-11-26 지시).
   *
   * 사이드바에서 사업부를 오갈 수 있는 팀(teams.can_switch_division)이나 사업부가
   * 「전사」로 적힌 팀은 두 사업부의 메뉴를 다 본다. 그런데 권한 화면은 팀의 division
   * 하나로만 걸러, 그 팀에 **반도체 메뉴를 켜 줄 방법이 없었다**(목록에 뜨지 않는다).
   */
  const permDivision = (team: { division?: unknown; can_switch_division?: boolean | null }): Division | undefined =>
    (team.can_switch_division === true || isAllDivision(team.division) || String(team.division ?? '').trim() === '전사')
      ? undefined
      : toDivision(team.division)

  /**
   * 체크 상자 묶음. `skipCommon` 은 **전사 팀의 둘째 열**이 쓴다 — 공통 메뉴가 두 열에
   * 두 번 서면 같은 체크가 둘이 되어 어느 쪽을 눌렀는지 모른다.
   */
  const permCheckboxes = (value: string[], onChange: Dispatch<SetStateAction<string[]>>, division?: Division, skipCommon = false) => {
    const picked = new Set(value)
    const toggle = (key: string, on: boolean) =>
      onChange(prev => (on ? [...new Set([...prev, key])] : prev.filter(k => k !== key)))
    const toggleGroup = (keys: string[], on: boolean) =>
      onChange(prev => (on ? [...new Set([...prev, ...keys])] : prev.filter(k => !keys.includes(k))))
    return (
      /**
       * 묶음을 **가로로 늘어놓는다**(2026-12-01) — 묶음마다 세로 한 열이고, 열이 3~4개다.
       * 세로로만 쌓으면 메뉴 열여섯이 모달을 넘겨 스크롤이 생겼고, 「어느 묶음이 어디까지인가」가
       * 눈에 들어오지 않았다. 창이 좁아지면 열이 저절로 줄어든다(auto-fit).
       */
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, alignItems: 'start' }}>
        {checkableGroups(division, skipCommon).map(g => {
          const keys = g.items.map(i => i.key)
          const allOn = keys.every(k => picked.has(k))
          return (
            <div key={g.group}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: MUTED }}>{g.title}</span>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700, color: GRAY }}>
                  <input type="checkbox" checked={allOn}
                    onChange={e => toggleGroup(keys, e.target.checked)}
                    style={{ width: 13, height: 13, accentColor: BLUE, cursor: 'pointer' }} />
                  전체
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6 }}>
                {g.items.map(m => {
                  const checked = picked.has(m.key)
                  return (
                    <label key={m.key}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer',
                        padding: '8px 10px', borderRadius: R.icon, border: `1px solid ${BORDER}`,
                        background: checked ? NEUTRAL_BG : CARD_BG,
                      }}>
                      <input type="checkbox" checked={checked}
                        onChange={e => toggle(m.key, e.target.checked)}
                        style={{ width: 14, height: 14, accentColor: BLUE, cursor: 'pointer', flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        {/* 경로는 title 로 옮겼다 — 열이 좁아 두 줄이 되면 체크칸이 들쭉날쭉해진다. */}
                        <div title={m.path} style={{ fontSize: 13, fontWeight: 700, color: checked ? BLUE : TEXT }}>{m.label}</div>
                      </div>
                    </label>
                  )
                })}
              </div>
            </div>
          )
        })}
        <div style={{ fontSize: 11, color: MUTED, lineHeight: 1.7 }}>
          * {MENU_PERMS.filter(m => m.public).map(m => m.label).join(' · ')}은(는) 전원 공개라 체크 대상이 아닙니다
        </div>
      </div>
    )
  }

  /**
   * 사무실 목록을 읽는다 — 모달을 열 때와 저장한 뒤다.
   * 캐시를 버리고 읽으므로 다른 화면(동선·업체 카드)도 새로고침하면 새 값을 본다.
   */
  const fetchOffices = async () => {
    setOfficesLoading(true)
    invalidateOffices()
    const { data } = await supabase
      .from('offices')
      .select('office_id, code, label, address, latitude, longitude, sort_order, is_active')
      .order('sort_order').order('code')
    setOfficeList((data ?? []) as Office[])
    setOfficesLoading(false)
  }

  const openOfficeAdd = () => {
    setOfficeEditing(null)
    setOfficeForm(emptyOfficeForm)
    setCoordAddress('')
    setGeoState({ busy: false, message: '' })
    setOfficeAddOpen(true)
  }
  const openOfficeEdit = (o: Office) => {
    setOfficeEditing(o)
    setOfficeForm({
      code: o.code, label: o.label, address: o.address,
      latitude: o.latitude == null ? '' : String(o.latitude),
      longitude: o.longitude == null ? '' : String(o.longitude),
      sort_order: String(o.sort_order),
    })
    setCoordAddress(o.address)   // 저장된 좌표는 저장된 주소의 것이다
    setGeoState({ busy: false, message: '' })
    setOfficeAddOpen(true)
  }
  const closeOfficeForm = () => {
    setOfficeAddOpen(false)
    setOfficeEditing(null)
    setOfficeForm(emptyOfficeForm)
    setCoordAddress('')
    setGeoState({ busy: false, message: '' })
  }

  /** 주소를 좌표로 바꿔 입력칸에 채운다. 실패하면 직접 입력하도록 안내만 남긴다. */
  const runGeocode = async () => {
    const address = officeForm.address.trim()
    if (!address) { setGeoState({ busy: false, message: '주소를 먼저 입력해주세요.' }); return }
    setGeoState({ busy: true, message: '' })
    try {
      const { latitude, longitude } = await geocodeAddress(address)
      setOfficeForm(f => ({ ...f, latitude: String(latitude), longitude: String(longitude) }))
      setCoordAddress(address)   // 이 좌표는 이 주소의 것이다
      setGeoState({ busy: false, message: `좌표를 찾았습니다 — ${latitude}, ${longitude}. 저장 전에 확인해주세요.` })
    } catch (e) {
      setGeoState({ busy: false, message: (e as Error).message + ' 좌표를 직접 입력해주세요.' })
    }
  }

  const callOffice = async (payload: Record<string, unknown>, okMsg: string) => {
    setOfficeSaving(true)
    try {
      const res = await fetch('/api/office', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(json?.error || '저장하지 못했습니다.'); return false }
      await fetchOffices()
      toast.success(okMsg)
      return true
    } finally {
      setOfficeSaving(false)
    }
  }

  const COORD_STALE_MSG = '주소가 변경되었습니다. 「좌표 찾기」로 좌표를 갱신해주세요.'
  // 좌표를 손으로 고친 경우에는 coordAddress 도 함께 옮겨 두므로 여기서 걸리지 않는다
  // (지오코딩이 안 되는 주소를 직접 넣는 경우가 있다).
  const coordStale = !!officeEditing && officeForm.address.trim() !== coordAddress.trim()

  const saveOffice = async () => {
    // 주소를 고치고 좌표를 그대로 두면 지도만 옛 자리를 가리킨다. 원인을 찾기 어려운 오작동이라 저장 전에 막는다.
    // 새로 추가할 때는 비교할 원본이 없으므로 수정할 때만 본다.
    if (coordStale) { toast.error(COORD_STALE_MSG); return }
    const payload = {
      action: officeEditing ? 'update' : 'create',
      officeId: officeEditing?.office_id,
      code: officeForm.code,
      label: officeForm.label,
      address: officeForm.address,
      latitude: officeForm.latitude,
      longitude: officeForm.longitude,
      sort_order: Number(officeForm.sort_order),
    }
    const ok = await callOffice(payload, officeEditing ? '사무실을 수정했습니다.' : '사무실을 추가했습니다.')
    if (ok) closeOfficeForm()
  }

  const toggleOfficeActive = async (o: Office) => {
    if (o.is_active) {
      const ok = await confirmDialog({
        title: '사무실 비활성화',
        message: `${o.label} 사무실을 비활성화합니다. 선택 목록에서 사라지지만 기존 데이터의 표시는 그대로 남습니다.`,
        confirmText: '비활성화',
        variant: 'danger',
      })
      if (!ok) return
      await callOffice({ action: 'deactivate', officeId: o.office_id }, '비활성화했습니다.')
    } else {
      await callOffice({ action: 'activate', officeId: o.office_id }, '다시 사용하도록 바꿨습니다.')
    }
  }

  // 팀 권한 캐시 버리기 — 화면(lib/teamPerms)과 서버(lib/teamPermsServer) 양쪽이다.
  // 서버 캐시는 라우트 프로세스 메모리에 있어 화면에서 직접 못 지운다 → /api/team-perms 로 알린다.
  // 실패해도 30초 뒤 스스로 만료되므로 흐름을 막지 않고 로그만 남긴다.
  const dropTeamPermCache = async () => {
    invalidateTeamPerms()
    // 본인의 perm 도 팀 권한에서 온다 — 함께 버린다(그러지 않으면 내 메뉴만 옛 권한으로 남는다).
    invalidateMe()
    try {
      const res = await fetch('/api/team-perms', { method: 'POST' })
      if (!res.ok) console.error('[admin] 팀 권한 서버 캐시 무효화 실패', res.status)
    } catch (e) { console.error('[admin] 팀 권한 서버 캐시 무효화 실패', e) }
  }

  /**
   * 팀 자체(이름·순서·집계 대상·전환 가능)를 바꾸는 한 길 — /api/team (2026-11-23).
   * 쓰기는 service role 라우트에서만 한다. 브라우저 열쇠로 teams 에 직접 쓰지 않는다.
   */
  /**
   * 팀마다 **재직 인원** — 직원 목록에서 센다(조회를 더 내지 않는다).
   * 삭제는 이 수가 0일 때만 열린다.
   */
  const teamCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of engineers) {
      if (e.resigned_date) continue
      const t = String(e.teams ?? '').trim()
      if (t) m.set(t, (m.get(t) ?? 0) + 1)
    }
    return m
  }, [engineers])


  /**
   * **전사 팀인가** — 사업부 칸이 ALL 이면 그렇다. 옛 깃발(can_switch_division)은
   * ALL 을 다 채울 때까지의 다리다(칸은 지우지 않았다).
   */
  const isAllTeam = (team: { division?: unknown; can_switch_division?: boolean | null } | null | undefined): boolean =>
    team != null && (isAllDivision(team.division) || team.can_switch_division === true)

  /** 팀 이름 → 사업부. 직원의 사업부는 **소속 팀**이 정한다(사람에게는 그 칸이 없다). */
  const divisionOfTeam = useCallback((teamName: string | null | undefined): Division => {
    const t = teamsList.find(x => x.name === String(teamName ?? '').trim())
    return toDivision(t?.division)
  }, [teamsList])

  /**
   * 팀 이름 → **탭 열쇠**. 전사(ALL) 팀은 한쪽이 아니므로 따로 선다 — 위 divisionOfTeam
   * 은 모르는 값을 계측으로 접기 때문에(toDivision) 전사 사람이 계측에 섞여 버린다.
   */
  const divisionKeyOfTeam = useCallback((teamName: string | null | undefined): Division | 'ALL' => {
    const t = teamsList.find(x => x.name === String(teamName ?? '').trim())
    if (t && (isAllDivision(t.division) || t.can_switch_division === true)) return ALL_DIVISION
    return toDivision(t?.division)
  }, [teamsList])

  /** 그 열쇠의 탭 글자 — 표의 「사업부 · 팀」과 탭이 같은 말을 쓴다. */
  const divisionTabOfTeam = useCallback((teamName: string | null | undefined): string => {
    const k = divisionKeyOfTeam(teamName)
    return k === ALL_DIVISION ? ALL_TAB : DIVISION_TAB[k]
  }, [divisionKeyOfTeam])

  /**
   * **super admin 인가** — 이 화면의 모든 「고칠 수 있나」가 이 하나를 본다(2026-12-02).
   *
   * 전에는 자리마다 옛 깃발 permission_level 만 보는 판정을 따로 불렀다. 역할 칸이
   * 생긴 뒤로는 깃발이 비어도 super admin 일 수 있으므로, 판정은 roleOf 한 곳을 지난다
   * (role 이 먼저고, 없을 때만 옛 깃발 — lib/permissions.ts 의 rawRole).
   */
  const isSuper = isSuperRole(currentEngineer)

  /** admin 이 건사하는 사업부. super admin·member 는 null. */
  const myAdminDivision = useMemo<Division | null>(
    () => (roleOf(currentEngineer) === 'admin' ? divisionOfTeam(currentEngineer?.teams) : null),
    [currentEngineer, divisionOfTeam],
  )
  /**
   * 사업부 탭 — **전체 · 전사 · 계측(MEA) · 반도체(SEM)** 넷, 이 순서(2026-12-02).
   * 「전체」는 나머지 셋의 합이다. admin 에게는 전체(제 사업부만)와 제 사업부 탭만 선다.
   */
  const divisionTabs = useMemo<DivisionTabKey[]>(
    () => divisionTabsFor(currentEngineer, myAdminDivision),
    [currentEngineer, myAdminDivision],
  )

  /** 지금 super_admin 이 몇인가 — 둘뿐이면 그 둘의 역할 칸을 잠근다. */
  const superCount = useMemo(() => engineers.filter(e => roleOf(e) === 'super_admin').length, [engineers])

  /**
   * 표에 세울 직원 — 탭·검색·**내가 볼 수 있는 사업부**로 거른다.
   * admin 은 제 사업부만 본다(라우트도 같은 규칙으로 한 번 더 막는다).
   */
  const engBase = useMemo(() => {
    const q = engQuery.trim().toLowerCase()
    const mine = myAdminDivision
    return engineers.filter(e => {
      const d = divisionKeyOfTeam(e.teams)
      // admin 은 제 사업부만 — 전사(ALL) 팀 사람은 어느 쪽도 아니므로 보이지 않는다.
      if (mine && d !== mine) return false
      if (!q) return true
      return [e.name, e.email, e.teams, e.position].some(v => String(v ?? '').toLowerCase().includes(q))
    })
  }, [engineers, engQuery, divisionKeyOfTeam, myAdminDivision])

  /** 퇴사자 수 — 토글 글자에 적는다(탭 건수에는 들지 않는다). */
  const resignedCount = useMemo(() => engBase.filter(e => e.resigned_date).length, [engBase])
  /** 탭 건수·목록이 세는 바탕 — 기본은 **지금 일하는 사람**뿐이다. */
  const engWorking = useMemo(() => engBase.filter(e => !e.resigned_date), [engBase])

  /** 탭으로 한 번 더 거른 목록. 세는 바탕은 engBase 다 — 거른 목록을 다시 세면 합이 틀어진다. */
  const shownEngineers = useMemo(() => {
    // 퇴사자는 **토글을 켰을 때만** 선다. 켜면 지금 일하는 사람 뒤에 붙는다.
    const base = showResigned ? [...engWorking, ...engBase.filter(e => e.resigned_date)] : engWorking
    return base.filter(e => !engTab || divisionKeyOfTeam(e.teams) === engTab)
  }, [engBase, engWorking, showResigned, engTab, divisionKeyOfTeam])
  // 건수는 **지금 일하는 사람**으로 센다 — 나간 사람을 더하면 「이 사업부에 몇 명인가」가 틀어진다.
  const engCounts = useMemo(
    () => tabCounts(engWorking, e => divisionKeyOfTeam(e.teams)),
    [engWorking, divisionKeyOfTeam],
  )

  // 서 있던 탭이 사라지면(역할이 내려간 경우) 전체로 되돌린다.
  useEffect(() => {
    if (!divisionTabs.includes(engTab)) setEngTab(null)
    if (!divisionTabs.includes(teamTab)) setTeamTab(null)
  }, [divisionTabs, engTab, teamTab])

  /**
   * 내가 볼 수 있는 팀 — admin 은 **제 사업부 팀만** 본다(전사 팀은 어느 쪽도 아니다).
   * 「전체」 탭의 건수가 나머지 셋의 합이 되도록, 세는 바탕을 이 하나로 둔다.
   */
  const visibleTeams = useMemo(
    () => teamsList.filter(t => !myAdminDivision || divisionKeyOfTeam(t.name) === myAdminDivision),
    [teamsList, myAdminDivision, divisionKeyOfTeam],
  )

  /** 사업부별 팀. 전사(ALL)는 따로 선다 — 그 팀은 한쪽이 아니다. */
  const teamsByDivision = useMemo(() => {
    const m = new Map<Division | 'ALL', Team[]>()
    for (const d of DIVISIONS) m.set(d, [])
    m.set(ALL_DIVISION, [])
    for (const t of visibleTeams) m.get(divisionKeyOfTeam(t.name))?.push(t)
    return m
  }, [visibleTeams, divisionKeyOfTeam])

  /** 탭에 세울 팀 — 전체(null)면 셋을 합친 그대로다. */
  const shownTeams = teamTab == null ? visibleTeams : (teamsByDivision.get(teamTab) ?? [])
  const teamTabCounts = useMemo(
    () => tabCounts(visibleTeams, t => divisionKeyOfTeam(t.name)),
    [visibleTeams, divisionKeyOfTeam],
  )

  const teamWrite = async (
    method: 'POST' | 'PATCH' | 'DELETE',
    body: Record<string, unknown>,
  ): Promise<{ ok: true; team: Team } | { ok: false; error: string }> => {
    try {
      const res = await fetch('/api/team', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) return { ok: false, error: (json?.error as string | undefined) ?? `저장 실패 (${res.status})` }
      return { ok: true, team: json?.team as Team }
    } catch (e) {
      console.error('[admin] team write failed', method, e)
      return { ok: false, error: '네트워크 오류로 저장하지 못했습니다' }
    }
  }

  // 팀 권한 저장은 서버 라우트가 맡는다 — team_permissions 와 teams.can_view_* 두 곳을
  // 파생 규칙으로 함께 맞춰야 하고, 실패하면 되돌려야 하기 때문이다.
  /** 성공하면 null, 실패하면 화면에 보여줄 메시지를 돌려준다. */
  const saveTeamPermKeys = async (teamId: number, permKeys: string[]): Promise<string | null> => {
    try {
      const res = await fetch('/api/team-permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teamId, permKeys }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) return (json?.error as string | undefined) ?? `저장 실패 (${res.status})`
      return null
    } catch (e) {
      console.error('[admin] save team permissions failed', e)
      return '네트워크 오류로 저장하지 못했습니다'
    }
  }

  const openPermEdit = (team: Team) => {
    setPermEditTeam(team)
    setPermEditKeys([...(teamMenus.get(team.name) ?? new Set<string>())])
    setPermEditStats(team.in_sales_stats)
    setPermEditSwitch(team.can_switch_division === true)
    setPermEditDivision(String(team.division ?? ''))
  }

  const handleSaveTeamPerm = async () => {
    if (!permEditTeam) return
    setSavingTeamId(permEditTeam.id)
    // 집계 대상·전환 가능은 **권한과 다른 자료**다(teams 의 칸). 권한 라우트는 메뉴와
    // can_view_* 만 다루므로 /api/team 으로 따로 보낸다. 둘을 한 번의 저장으로 묶어
    // 사용자에게는 한 동작으로 보인다.
    const statsChanged = permEditStats !== permEditTeam.in_sales_stats
    const switchChanged = permEditSwitch !== (permEditTeam.can_switch_division === true)
    /**
     * 사업부가 바뀌었나 — **super admin 만** 고칠 수 있다(2026-12-02). 그 팀 사람들의
     * 사업부가 함께 바뀌므로, 몇 명인지 적어 한 번 묻는다.
     */
    const divisionChanged = isSuper && permEditDivision !== '' && permEditDivision !== String(permEditTeam.division ?? '')
    if (divisionChanged) {
      const n = teamCounts.get(permEditTeam.name) ?? 0
      const ok = await confirmDialog({
        title: '팀 사업부 변경',
        message: `소속 직원 ${n}명의 사업부가 함께 바뀝니다`,
        confirmText: '바꾸기',
        cancelText: '취소',
        variant: 'danger',
      })
      if (!ok) { setSavingTeamId(null); return }
    }
    if (statsChanged || switchChanged || divisionChanged) {
      const patch: Record<string, unknown> = { teamId: permEditTeam.id }
      if (statsChanged) patch.in_sales_stats = permEditStats
      if (switchChanged) patch.can_switch_division = permEditSwitch
      if (divisionChanged) patch.division = permEditDivision
      const saved = await teamWrite('PATCH', patch)
      if (!saved.ok) {
        setSavingTeamId(null)
        toast.error(saved.error)
        return
      }
    }
    const err = await saveTeamPermKeys(permEditTeam.id, permEditKeys)
    setSavingTeamId(null)
    if (err) { toast.error(`권한 저장에 실패했습니다 (${err})`); return }
    setPermEditTeam(null)
    // 캐시를 먼저 버려야 다시 읽을 때 새 값이 온다.
    await dropTeamPermCache()
    await fetchTeams()
    toast.success('저장되었습니다. 해당 팀 사용자는 새로고침 후 적용됩니다')
  }

  const handleDeleteTeam = async (team: Team) => {
    // 재직 인원은 **서버도 다시 센다**(라우트가 막는다). 여기서 먼저 세는 것은 확인 창을
    // 띄우기 전에 알려 주기 위해서다 — 퇴사자는 팀 이름이 남아 있어도 인원으로 세지 않는다.
    const { count } = await supabase
      .from('engineers')
      .select('engineer_id', { count: 'exact', head: true })
      .eq('teams', team.name)
      .is('resigned_date', null)
    if (count && count > 0) {
      toast.error(`이 팀에 재직 중인 직원이 ${count}명 있습니다. 먼저 직원 팀을 변경해주세요`)
      return
    }
    const ok = await confirmDialog({ title: '팀 삭제', message: `'${team.name}' 팀을 삭제하시겠습니까?`, confirmText: '삭제', variant: 'danger' })
    if (!ok) return
    setDeletingTeam(team.id)
    const removed = await teamWrite('DELETE', { teamId: team.id })
    setDeletingTeam(null)
    if (!removed.ok) {
      toast.error(removed.error)
      return
    }
    dropTeamPermCache()
    fetchTeams()
  }

  // 팀 목록을 **들어올 때 읽지 않는다.** 쓰는 곳은 팀 관리 모달과 직원 모달의 팀 선택칸뿐이고,
  // 두 모달이 열 때 fetchTeams() 를 부른다. 게다가 이 조회는 loadTeamPerms 가 읽는 teams 와
  // 겹쳐, 관리 화면에 들어오기만 해도 같은 표를 두 번 읽었다(docs/perf/baseline-browser.md ③).

  // ── 부대비용 단가 ───────────────────────────────────────────────────────────
  const fetchPresets = async () => {
    setPresetLoading(true)
    const { data } = await supabase.from('expense_presets').select('*').order('display_order')
    setPresets((data as ExpensePreset[]) ?? [])
    setPresetLoading(false)
  }

  const handleAddPreset = async () => {
    if (!presetErr.validate({ itemName: newPreset.itemName.trim() ? null : '항목명을 입력해주세요' })) return
    setAddPresetLoading(true)
    const maxOrder = presets.length > 0 ? Math.max(...presets.map(p => p.display_order)) : 0
    const { error } = await supabase.from('expense_presets').insert({
      item_name: newPreset.itemName.trim(),
      unit_price: parseInt(newPreset.unitPrice) || 0,
      display_order: maxOrder + 1,
      is_active: true,
    })
    setAddPresetLoading(false)
    if (error) { toast.error(error.message); return }
    setNewPreset({ itemName: '', unitPrice: '' })
    fetchPresets()
  }

  const handleSavePreset = async () => {
    if (!editingPreset) return
    if (!presetEditErr.validate({ itemName: editingPreset.itemName.trim() ? null : '항목명을 입력해주세요' })) return
    setSavingPreset(true)
    const { error } = await supabase.from('expense_presets').update({
      item_name: editingPreset.itemName.trim(),
      unit_price: parseInt(editingPreset.unitPrice) || 0,
    }).eq('preset_id', editingPreset.presetId)
    setSavingPreset(false)
    if (error) { toast.error(error.message); return }
    setEditingPreset(null)
    fetchPresets()
  }

  // 견적서는 저장 시점 단가를 quote_expenses 에 복사해 두므로 과거 견적은 영향받지 않는다.
  const handleDeletePreset = async (preset: ExpensePreset) => {
    const ok = await confirmDialog({
      title: '항목 삭제',
      message: `'${preset.item_name}' 항목을 삭제하시겠습니까?\n이미 저장된 견적의 부대비용에는 영향이 없습니다.`,
      confirmText: '삭제', variant: 'danger',
    })
    if (!ok) return
    setDeletingPreset(preset.preset_id)
    const { error } = await supabase.from('expense_presets').delete().eq('preset_id', preset.preset_id)
    setDeletingPreset(null)
    if (error) { toast.error(error.message); return }
    fetchPresets()
  }

  /**
   * 직원 창의 팀 드롭다운 — **사업부 접두를 달아** 「전사 · 임원」처럼 보여 준다
   * (이름만으로는 그 팀이 어느 사업부인지 알 수 없다, 2026-12-02).
   * admin 에게는 **제 사업부 팀만** 선다 — 전사 팀은 super admin 만 둔다.
   */
  const teamsOptions = useMemo(
    () => visibleTeams.map(t => ({ name: t.name, label: `${divisionTabOfTeam(t.name)} · ${t.name}` })),
    [visibleTeams, divisionTabOfTeam],
  )

  const inp: React.CSSProperties = {
    padding: '8px 12px', border: `1px solid ${BORDER}`, borderRadius: R.control,
    fontSize: 13, outline: 'none', background: '#fff', boxSizing: 'border-box', width: '100%',
  }

  if (loading || !authorized) return <AccessGate loading={loading} />

  // 목표 금액 관리도 '지금 관리하는 대상' 목록 → 직원 관리 테이블과 동일하게 삭제(resigned_date 있음) 즉시 제외.
  // (과거 기간 집계는 실적 현황이 isActiveInPeriod 로 별도 처리. 여기선 현재 재직자만.)
  const activeEngineers = engineers.filter(e => !e.resigned_date)

  /**
   * 집계 대상 판정 — 개인 설정이 먼저고, 없으면 소속 팀 설정을 따른다(lib/salesScope.ts).
   * 목표를 넣어도 집계에서 빠지는 사람(임원·영업관리 등)을 목록에서 걷어내, 목표 합계가
   * 실적 현황의 모수와 어긋나지 않게 한다.
   */
  const scopeTeamOf = (eng: Engineer) =>
    eng.teams ? { inSalesStats: teamScope.get(eng.teams) === true } : null
  const scopeHint = (eng: Engineer) =>
    eng.teams ? `${eng.teams} 팀 설정: ${teamScope.get(eng.teams) === true ? '포함' : '제외'}` : '팀 미배정'
  const isScoped = (eng: Engineer) => inSalesStats(eng, scopeTeamOf(eng))
  const scopedEngineers = activeEngineers.filter(isScoped)
  const excludedEngineers = activeEngineers.filter(e => !isScoped(e))

  // 팀별 그룹핑 (목표 금액용) — 집계 대상인 재직자만
  const teamGroups = scopedEngineers.reduce((acc, eng) => {
    const team = eng.teams ?? '미배정'
    if (!acc[team]) acc[team] = []
    acc[team].push(eng)
    return acc
  }, {} as Record<string, Engineer[]>)

  const teamOrder = Object.keys(teamGroups).sort((a, b) => {
    if (a === '미배정') return 1
    if (b === '미배정') return -1
    return a.localeCompare(b)
  })

  const getTeamTotal = (teamEngineers: Engineer[]) =>
    teamEngineers.reduce((s, e) => s + (getTarget(e.engineer_id)?.target_amount || 0), 0)
  const getTeamTotalOrder = (teamEngineers: Engineer[]) =>
    teamEngineers.reduce((s, e) => s + (getTarget(e.engineer_id)?.order_target_amount || 0), 0)
  // 전체 목표 합계도 **집계 대상만** 센다 — 제외된 사람의 목표는 실적 현황에 잡히지 않는다.
  const totalAllTarget = scopedEngineers.reduce((s, e) => s + (getTarget(e.engineer_id)?.target_amount || 0), 0)
  const totalAllOrder = scopedEngineers.reduce((s, e) => s + (getTarget(e.engineer_id)?.order_target_amount || 0), 0)

  return (
    <div style={{ background: PAGE_BG, minHeight: '100vh', padding: '32px 24px 24px' }}>
      {/* 카드 그리드 폭 — 카드가 10개라 3열이면 4행이 되어 스크롤이 길다.
          열 수를 정하는 것은 아래 auto-fill 이 아니라 이 컨테이너의 최대 폭이다
          (900px 로는 260px 카드가 3개까지만 들어간다).
          넓은 화면에서만 1216px 로 늘려 4열이 되게 한다 — 카드 폭은 3열 289px,
          4열 292px 로 사실상 그대로다. 이 컨테이너 안에는 카드 그리드밖에 없고
          모달은 전부 바깥 형제라 폭 변화의 영향을 받지 않는다. */}
      <style>{`
        .admin-cards { max-width: 900px; margin: 0 auto; }
        @media (min-width: 1400px) { .admin-cards { max-width: 1216px; } }
      `}</style>
      <div className="admin-cards">

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>

          <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 12, color: TEXT }}><Icon name="target" size="lg" /></div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>목표 금액 관리</div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>연간 목표 금액을 개인별 / 팀별로 설정하고 수정합니다.</div>
            {/* 설명 길이가 카드마다 달라 남는 높이를 여기서 먹는다 — 같은 행의 버튼이 나란해진다. */}
            <div style={{ flex: 1 }} />
            <button style={{ width: '100%', padding: '10px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
              onClick={() => { setShowTargetModal(true); setEditingTarget(null); fetchTargetData() }}>관리하기</button>
          </div>

          <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 12, color: TEXT }}><Icon name="trash" size="lg" /></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: TEXT }}>견적서 삭제</div>
            </div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>결재함으로 옮겼습니다. 삭제 요청은 결재선을 거쳐 처리됩니다.</div>
            {/* 설명 길이가 카드마다 달라 남는 높이를 여기서 먹는다 — 같은 행의 버튼이 나란해진다. */}
            <div style={{ flex: 1 }} />
            <button style={{ width: '100%', padding: '10px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
              onClick={() => setShowQuoteModal(true)}>어디서 처리하나요?</button>
          </div>

          <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 12, color: TEXT }}><Icon name="users" size="lg" /></div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>직원 관리</div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>직원 등록, 정보 수정, 관리자 권한, 계정 삭제를 관리합니다.</div>
            {/* 설명 길이가 카드마다 달라 남는 높이를 여기서 먹는다 — 같은 행의 버튼이 나란해진다. */}
            <div style={{ flex: 1 }} />
            <button
              onClick={() => { setShowEngineerModal(true); fetchEngineers(); fetchTeams(); fetchOffices() }}
              disabled={!isSuper}
              style={{ width: '100%', padding: '10px', background: isSuper ? BLUE : FAINT, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: isSuper ? 'pointer' : 'not-allowed' }}>
              관리하기
            </button>
          </div>

          <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 12, color: TEXT }}><Icon name="building" size="lg" /></div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>사무실 관리</div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>사무실 주소와 좌표를 관리합니다. 길찾기 출발지·동선 지도·직원 소속이 이 값을 함께 씁니다.</div>
            {/* 설명 길이가 카드마다 달라 남는 높이를 여기서 먹는다 — 같은 행의 버튼이 나란해진다. */}
            <div style={{ flex: 1 }} />
            <button
              onClick={() => { setShowOfficeModal(true); fetchOffices() }}
              disabled={!isSuper}
              style={{ width: '100%', padding: '10px', background: isSuper ? BLUE : FAINT, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: isSuper ? 'pointer' : 'not-allowed' }}>
              관리하기
            </button>
          </div>

          <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 12, color: TEXT }}><Icon name="tag" size="lg" /></div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>팀 관리</div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>팀을 추가하거나 삭제합니다. 직원 등록·수정 시 팀 목록에 즉시 반영됩니다.</div>
            {/* 설명 길이가 카드마다 달라 남는 높이를 여기서 먹는다 — 같은 행의 버튼이 나란해진다. */}
            <div style={{ flex: 1 }} />
            <button
              onClick={() => { setShowTeamModal(true); fetchTeams() }}
              disabled={!isSuper}
              style={{ width: '100%', padding: '10px', background: isSuper ? BLUE : FAINT, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: isSuper ? 'pointer' : 'not-allowed' }}>
              관리하기
            </button>
          </div>

          <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 12, color: TEXT }}><Icon name="megaphone" size="lg" /></div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>공지 관리</div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>로그인 후 팝업으로 뜨는 공지를 작성하고 게시 기간을 관리합니다.</div>
            {/* 설명 길이가 카드마다 달라 남는 높이를 여기서 먹는다 — 같은 행의 버튼이 나란해진다. */}
            <div style={{ flex: 1 }} />
            <button
              onClick={() => { setShowNoticeModal(true); setNoticeTab('active'); setNoticeEditing(null); fetchNotices() }}
              disabled={!isSuper}
              style={{ width: '100%', padding: '10px', background: isSuper ? BLUE : FAINT, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: isSuper ? 'pointer' : 'not-allowed' }}>
              관리하기
            </button>
          </div>

          {/* 「회사 관리」 카드는 2026-11-19 에 걷었다 — 고객사 **목록 보기**(/?view=list)가
              그 일을 한다(회사 트리·분류·이름 변경·병합·정리 필요 탭). 라우트
              /api/parent-company 는 그대로 쓴다 — 자식 이름 재생성과 서버 재집계가 거기 있다. */}

          <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 12, color: TEXT }}><Icon name="receipt" size="lg" /></div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>부대비용 단가</div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>견적서 서비스비의 부대비용 표준 항목과 단가를 관리합니다.</div>
            {/* 설명 길이가 카드마다 달라 남는 높이를 여기서 먹는다 — 같은 행의 버튼이 나란해진다. */}
            <div style={{ flex: 1 }} />
            <button
              onClick={() => { setShowPresetModal(true); setEditingPreset(null); setNewPreset({ itemName: '', unitPrice: '' }); fetchPresets() }}
              disabled={!isSuper}
              style={{ width: '100%', padding: '10px', background: isSuper ? BLUE : FAINT, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: isSuper ? 'pointer' : 'not-allowed' }}>
              관리하기
            </button>
          </div>

          {/* 견적 분류 — 아이콘은 이모지 대신 선 아이콘을 쓴다(디자인 규칙).
              주변 카드는 이모지를 쓰던 옛 모양이라 이 카드만 다르다. */}
          <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ height: 28, marginBottom: 12, display: 'flex', alignItems: 'center', color: BLUE }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 7V5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v2" /><path d="M3 7h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>견적 분류 관리</div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>견적 작성 시 고르는 분류(BCT · CMM · KOLAS 등)를 추가하거나 이름·순서·사용 여부를 바꿉니다.</div>
            {/* 설명 길이가 카드마다 달라 남는 높이를 여기서 먹는다 — 같은 행의 버튼이 나란해진다. */}
            <div style={{ flex: 1 }} />
            <button
              onClick={() => setShowCategoryModal(true)}
              disabled={!isSuper}
              style={{ width: '100%', padding: '10px', background: isSuper ? BLUE : FAINT, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: isSuper ? 'pointer' : 'not-allowed' }}>
              관리하기
            </button>
          </div>

          {/* 영업활동 종류 — 견적 분류와 같은 모양(표 + RLS). 아이콘은 선 아이콘을 쓴다. */}
          <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ height: 28, marginBottom: 12, display: 'flex', alignItems: 'center', color: BLUE }}>
              {/* lucide list-checks */}
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 7 5 9 9 5" /><polyline points="3 17 5 19 9 15" /><line x1="13" y1="7" x2="21" y2="7" /><line x1="13" y1="17" x2="21" y2="17" />
              </svg>
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>영업활동 종류 관리</div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>영업 활동을 적을 때 고르는 종류(전화상담 · 방문미팅 등)를 추가하거나 이름·순서·사용 여부를 바꿉니다.</div>
            {/* 설명 길이가 카드마다 달라 남는 높이를 여기서 먹는다 — 같은 행의 버튼이 나란해진다. */}
            <div style={{ flex: 1 }} />
            <button
              onClick={() => setShowActivityTypeModal(true)}
              disabled={!isSuper}
              style={{ width: '100%', padding: '10px', background: isSuper ? BLUE : FAINT, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: isSuper ? 'pointer' : 'not-allowed' }}>
              관리하기
            </button>
          </div>

          <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 12, color: TEXT }}><Icon name="chart" size="lg" /></div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>가격표 등록</div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>본사 가격표 엑셀을 종류별로 올려 가격표를 갱신합니다. 같은 품번은 덮어쓰고, 파일에 없는 품목과 지난 견적의 금액은 그대로 둡니다.</div>
            {/* 설명 길이가 카드마다 달라 남는 높이를 여기서 먹는다 — 같은 행의 버튼이 나란해진다. */}
            <div style={{ flex: 1 }} />
            <button
              onClick={() => setShowPriceListModal(true)}
              disabled={!isSuper}
              style={{ width: '100%', padding: '10px', background: isSuper ? BLUE : FAINT, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: isSuper ? 'pointer' : 'not-allowed' }}>
              등록하기
            </button>
          </div>

          {/* 삭제된 회사 — **임시 카드**(2026-11-27, 묶음6 4-4). 슈퍼관리자만.
              리뉴얼 때 휴지통으로 흡수한다. */}
          {isSuper && (
            <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
              <div style={{ marginBottom: 12, color: TEXT }}><Icon name="folders" size="lg" /></div>
              <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>
                삭제된 회사{deletedRows ? ` ${deletedRows.length}건` : ''}
              </div>
              <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>
                숨긴 회사를 되돌립니다. 지우기는 **숨기기**라 자료는 그대로 있습니다.
              </div>
              <div style={{ flex: 1 }} />
              <button style={{ width: '100%', padding: '10px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
                onClick={() => { setShowDeletedModal(true); void loadDeletedCompanies() }}>조회하기</button>
            </div>
          )}

 <div style={{ background: CARD_BG, borderRadius: R.modal, padding: 24, border: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 12, color: TEXT }}><Icon name="clipboard" size="lg" /></div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 8 }}>다운로드 로그</div>
            <div style={{ fontSize: 13, color: GRAY, marginBottom: 20, lineHeight: 1.6 }}>견적서 PDF 다운로드 이력을 조회합니다.</div>
            <div style={{ flex: 1 }} />
            <button style={{ width: '100%', padding: '10px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
              onClick={() => { setShowLogModal(true); fetchLogs() }}>조회하기</button>
          </div>

        </div>
      </div>

      {/* ── 삭제된 회사 (임시) ── */}
      {showDeletedModal && (
        <ModalOverlay onClose={() => setShowDeletedModal(false)}>
          <ModalCard
            width={640}
            title="삭제된 회사"
            subtitle="되돌리면 목록에 다시 선다. 리뉴얼 때 휴지통으로 옮긴다."
            onClose={() => setShowDeletedModal(false)}
          >
            {deletedRows === null ? (
              <div style={{ padding: '28px 0', textAlign: 'center', color: GRAY, fontSize: 13 }}>불러오는 중…</div>
            ) : deletedRows.length === 0 ? (
              <div style={{ padding: '28px 0', textAlign: 'center', color: GRAY, fontSize: 13 }}>숨긴 회사가 없습니다</div>
            ) : deletedRows.map(r => (
              <div key={r.customer_id}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 2px', borderBottom: `1px solid ${BORDER}` }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.company_name}</div>
                  <div style={{ fontSize: 11, color: GRAY }}>{r.hint}</div>
                </div>
                <button type="button" disabled={deletedBusy}
                  onClick={() => void restoreCompany(r.customer_id, r.company_name)}
                  style={{ height: 30, padding: '0 12px', borderRadius: R.icon, border: `1px solid ${BLUE}`, background: '#fff', color: BLUE, fontSize: 12, fontWeight: 700, cursor: deletedBusy ? 'not-allowed' : 'pointer', fontFamily: 'inherit', flexShrink: 0 }}>
                  복구
                </button>
              </div>
            ))}
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 목표 금액 모달 ── */}
      {showTargetModal && (
        <ModalOverlay onClose={() => setShowTargetModal(false)} confirmClose style={{ background: 'rgba(0,0,0,0.5)' }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 680 · 여백 24 · 최대 높이 88vh ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={680}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)', maxHeight: '88vh' }}
            bodyStyle={{ padding: 24, display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><Icon name="target" size="lg" />목표 금액 관리</span></div>
              <button onClick={() => setShowTargetModal(false)} style={{ width: 32, height: 32, borderRadius: '50%', background: NEUTRAL_BG, border: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
              <span style={{ fontSize: 13, color: GRAY, fontWeight: 600 }}>연도</span>
              <select value={targetYear} onChange={e => setTargetYear(Number(e.target.value))} style={{ ...inp, width: 100 }}>
                {[thisYear - 1, thisYear, thisYear + 1].map(y => <option key={y} value={y}>{y}년</option>)}
              </select>
              <span style={{ fontSize: 12, color: GRAY }}>연간 목표 기준 (월/분기는 자동 계산)</span>
            </div>
            <div style={{ background: '#eff6ff', borderRadius: R.tile, padding: '12px 16px', marginBottom: 16, border: '1px solid #bfdbfe', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: BLUE }}>계측부 전체 목표</span>
              <span style={{ fontSize: 14, fontWeight: 800, color: BLUE }}>수주 ₩{numKR(totalAllOrder)} · 매출 ₩{numKR(totalAllTarget)}</span>
            </div>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {targetLoading ? <div style={{ textAlign: 'center', padding: 40, color: GRAY }}>불러오는 중...</div> : (
                teamOrder.map(team => (
                  <div key={team} style={{ marginBottom: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, padding: '6px 0', borderBottom: `2px solid ${BORDER}` }}>
                      <span style={{ fontSize: 14, fontWeight: 800, color: TEXT }}>{team === '미배정' ? '미배정' : team}</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: GRAY }}>소계 수주 ₩{numKR(getTeamTotalOrder(teamGroups[team]))} · 매출 ₩{numKR(getTeamTotal(teamGroups[team]))}</span>
                    </div>
                    {teamGroups[team].map(eng => {
                      const target = getTarget(eng.engineer_id)
                      const isEditing = editingTarget?.engineerId === eng.engineer_id
                      return (
                        <div key={eng.engineer_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 4px', borderBottom: `1px solid #f3f4f6` }}>
                          <div style={{ width: 120, flexShrink: 0 }}>
                            <span style={{ fontSize: 14, fontWeight: 700, color: TEXT }}>{eng.name}</span>
                            <span style={{ fontSize: 11, color: GRAY, marginLeft: 6 }}>{eng.position}</span>
                          </div>
                          {/* 집계 설정 — 「제외」로 바꾸면 이 행은 아래 제외 묶음으로 옮겨 간다. */}
                          {scopeSelect(scopeChoiceOf(eng.in_sales_stats), c => handleSaveScope(eng, c), {
                            disabled: savingScope === eng.engineer_id,
                            hint: scopeHint(eng),
                          })}
                          {isEditing ? (
                            <div style={{ flex: 1, display: 'flex', gap: 6, alignItems: 'flex-end', position: 'relative', marginBottom: targetErr.errors.amount ? 18 : 0 }}>
                              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                <label style={{ fontSize: 11, fontWeight: 600, color: GRAY }}>수주 목표</label>
                                <input type="number" value={editingTarget.orderAmount}
                                  onChange={e => { setEditingTarget(prev => prev ? { ...prev, orderAmount: e.target.value } : null); targetErr.clearError('amount') }}
                                  onKeyDown={e => e.key === 'Enter' && handleSaveTarget()}
                                  placeholder="선택 입력" style={targetErr.errors.amount ? { ...inp, width: '100%', border: errBorder } : { ...inp, width: '100%' }} />
                              </div>
                              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                <label style={{ fontSize: 11, fontWeight: 600, color: GRAY }}>매출 목표</label>
                                <input type="number" value={editingTarget.amount}
                                  onChange={e => { setEditingTarget(prev => prev ? { ...prev, amount: e.target.value } : null); targetErr.clearError('amount') }}
                                  onKeyDown={e => e.key === 'Enter' && handleSaveTarget()}
                                  placeholder="선택 입력" style={targetErr.errors.amount ? { ...inp, width: '100%', border: errBorder } : { ...inp, width: '100%' }} autoFocus />
                              </div>
                              <button onClick={handleSaveTarget} disabled={savingTarget}
                                style={{ padding: '6px 14px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.control, fontWeight: 700, fontSize: 12, cursor: 'pointer', opacity: savingTarget ? 0.7 : 1, whiteSpace: 'nowrap' }}>
                                {savingTarget ? '...' : '저장'}
                              </button>
                              <button onClick={() => setEditingTarget(null)}
                                style={{ padding: '6px 10px', background: NEUTRAL_BG, border: 'none', borderRadius: R.control, fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>취소</button>
                              <FieldError message={targetErr.errors.amount} style={{ position: 'absolute', top: '100%', left: 0, marginTop: 2, whiteSpace: 'nowrap' }} />
                            </div>
                          ) : (
                            <>
                              <div style={{ flex: 1 }}>
                                {target ? (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                                    <div>
                                      <span style={{ fontSize: 11, color: GRAY, marginRight: 6 }}>수주</span>
                                      {target.order_target_amount != null
                                        ? <span style={{ fontSize: 14, fontWeight: 700, color: TEXT }}>₩{numKR(target.order_target_amount)}</span>
                                        : <span style={{ fontSize: 12, color: MUTED }}>미설정</span>}
                                    </div>
                                    <div>
                                      <span style={{ fontSize: 11, color: GRAY, marginRight: 6 }}>매출</span>
                                      {target.target_amount != null
                                        ? <><span style={{ fontSize: 14, fontWeight: 700, color: TEXT }}>₩{numKR(target.target_amount)}</span><span style={{ fontSize: 11, color: GRAY, marginLeft: 8 }}>월 ₩{numKR(Math.round(target.target_amount / 12))}</span></>
                                        : <span style={{ fontSize: 12, color: MUTED }}>미설정</span>}
                                    </div>
                                  </div>
                                ) : <span style={{ fontSize: 13, color: MUTED }}>미설정</span>}
                              </div>
                              <button onClick={() => setEditingTarget({ engineerId: eng.engineer_id, amount: target?.target_amount != null ? String(target.target_amount) : '', orderAmount: target?.order_target_amount != null ? String(target.order_target_amount) : '' })}
                                style={{ padding: '5px 12px', background: NEUTRAL_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, cursor: 'pointer', fontSize: 12, fontWeight: 600, color: TEXT, whiteSpace: 'nowrap' }}>
                                {target ? '수정' : '설정'}
                              </button>
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ))
              )}

              {/* 집계에서 빠진 재직자 — 목표를 넣어도 실적 현황에 안 잡히므로 평소에는 접어 둔다.
                  여기서도 선택칸을 바꿀 수 있고, 「포함」으로 바꾸면 위 팀 묶음으로 올라간다. */}
              {!targetLoading && excludedEngineers.length > 0 && (
                <div style={{ marginTop: 4, borderTop: `1px solid ${BORDER}`, paddingTop: 12 }}>
                  <button onClick={() => setShowExcluded(v => !v)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: '8px 10px',
                      background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer',
                      fontSize: 12, fontWeight: 700, color: GRAY,
                    }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                      strokeLinecap="round" strokeLinejoin="round"
                      style={{ transform: showExcluded ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s ease' }}>
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                    집계 제외 직원 {excludedEngineers.length}명 {showExcluded ? '접기' : '보기'}
                  </button>
                  {showExcluded && excludedEngineers.map(eng => (
                    <div key={eng.engineer_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 4px', borderBottom: `1px solid #f3f4f6` }}>
                      <div style={{ width: 120, flexShrink: 0 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: TEXT }}>{eng.name}</span>
                        <span style={{ fontSize: 11, color: GRAY, marginLeft: 6 }}>{eng.position}</span>
                      </div>
                      {scopeSelect(scopeChoiceOf(eng.in_sales_stats), c => handleSaveScope(eng, c), {
                        disabled: savingScope === eng.engineer_id,
                        hint: scopeHint(eng),
                      })}
                      <span style={{ flex: 1, fontSize: 12, color: MUTED, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {eng.teams ?? '팀 미배정'} · 목표를 넣어도 실적 현황에 잡히지 않습니다
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={{ marginTop: 12, fontSize: 12, color: GRAY }}>* 수주·매출 목표는 각각 선택 입력이며, 둘 다 비운 채 저장하면 해당 목표가 삭제됩니다</div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* 견적서 삭제 안내 — 이 화면에는 삭제 기능이 없다. 결재함으로 보내는 길만 알려 준다. */}
      {showQuoteModal && (
        <ModalOverlay onClose={closeQuoteModal} style={{ background: 'rgba(0,0,0,0.5)' }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 520 · 여백 24 ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={520}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}
            bodyStyle={{ padding: 24 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><Icon name="trash" size="lg" />견적서 삭제</span></div>
              <button onClick={closeQuoteModal} style={{ width: 32, height: 32, borderRadius: '50%', background: NEUTRAL_BG, border: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>
            <div style={{ fontSize: 13, color: TEXT, lineHeight: 1.8, background: BAND_BG, border: `1px solid ${BORDER}`, borderRadius: R.tile, padding: '14px 16px' }}>
              견적서 삭제는 <b>결재함에서 처리합니다.</b><br />
              삭제 요청이 올라오면 결재선을 따라 진행되고, 결재가 완료된 시점에 견적이 지워집니다.
              반려·회수하면 요청 직전 상태로 돌아갑니다.
            </div>
            <div style={{ fontSize: 12, color: GRAY, lineHeight: 1.7, marginTop: 12 }}>
              · 삭제 요청은 견적을 쓴 사람이 실적 현황이나 개인 대시보드에서 올립니다.<br />
              · 누가 언제 결재했는지는 문서에 남습니다.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
              <button onClick={closeQuoteModal}
                style={{ flex: 1, padding: '10px', background: NEUTRAL_BG, border: 'none', borderRadius: R.tile, cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>닫기</button>
              <button type="button" onClick={() => { closeQuoteModal(); router.push(APPROVAL_PATH) }}
                style={{ flex: 1, padding: '10px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.tile, cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>결재함 열기</button>
            </div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 다운로드 로그 모달 ── */}
      {showLogModal && (
        <ModalOverlay onClose={() => setShowLogModal(false)} style={{ background: 'rgba(0,0,0,0.5)' }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 1100 · 여백 24 · 최대 높이 85vh ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={1100}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)', maxHeight: '85vh' }}
            bodyStyle={{ padding: 24, display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><Icon name="clipboard" size="lg" />다운로드 로그</span></div>
              <button onClick={() => setShowLogModal(false)} style={{ width: 32, height: 32, borderRadius: '50%', background: NEUTRAL_BG, border: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {logLoading ? <div style={{ textAlign: 'center', padding: 40, color: GRAY }}>불러오는 중...</div> : logs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 40, color: GRAY }}>로그가 없습니다</div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead style={{ position: 'sticky', top: 0, background: CARD_BG }}>
                    <tr style={{ borderBottom: `2px solid ${BORDER}` }}>
                      {['일시', '담당자', '견적번호', '고객사', '구분'].map(h => (
                        <th key={h} style={{ padding: '8px 12px', textAlign: 'left', color: GRAY, fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map(log => (
                      <tr key={log.log_id} style={{ borderBottom: `1px solid ${BORDER}` }}
                        onMouseEnter={e => (e.currentTarget.style.background = BAND_BG)}
                        onMouseLeave={e => (e.currentTarget.style.background = '')}>
                        <td style={{ padding: '10px 12px', color: GRAY, whiteSpace: 'nowrap' }}>
                          {new Date(log.downloaded_at).toLocaleString('ko-KR')}
                        </td>
                        <td style={{ padding: '10px 12px', fontWeight: 700, whiteSpace: 'nowrap' }}>
  {log.engineers?.name || (log.action === 'view' ? '(열람자 미확인)' : '-')}
</td>
                        <td style={{ padding: '10px 12px', color: BLUE, fontWeight: 700, whiteSpace: 'nowrap' }}>{log.quote_number}</td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>{log.company_name || '-'}</td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
  <span style={{
    padding: '3px 10px', borderRadius: R.modal, fontSize: 12, fontWeight: 700,
    background: log.action === 'view' ? '#eff6ff' : '#f0fdf4',
    color: log.action === 'view' ? '#234ea2' : '#16a34a',
  }}>
    {log.action === 'view' ? '열람' : '다운로드'}
  </span>
</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div style={{ marginTop: 12, fontSize: 12, color: GRAY }}>* 최근 7일 이내 · 최대 1000건 표시 / 전체 기록은 Supabase에 보관됩니다</div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 직원 관리 모달 ── */}
      {showEngineerModal && (
        <ModalOverlay onClose={() => setShowEngineerModal(false)} style={{ background: 'rgba(0,0,0,0.5)' }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 1000 · 여백 24 · 최대 높이 88vh ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={1000}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)', maxHeight: '88vh' }}
            bodyStyle={{ padding: 24, display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
             <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><Icon name="users" size="lg" />직원 관리</span></div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setShowAddEngineer(true)}
                  style={{ padding: '7px 16px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.control, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>+ 직원 등록</button>
                <button onClick={() => setShowEngineerModal(false)}
                  style={{ width: 32, height: 32, borderRadius: '50%', background: NEUTRAL_BG, border: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
              </div>
            </div>
            {/* 사업부 탭과 검색 — 사람이 백 명을 넘기면 눈으로 찾을 수 없다(2026-12-01). */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
              {divisionTabs.map(d => {
                const on = engTab === d
                const n = engCounts.get(d) ?? 0
                return (
                  <button key={d ?? 'all'} type="button" onClick={() => setEngTab(d)}
                    style={{
                      padding: '6px 12px', borderRadius: R.control, border: `1px solid ${on ? BLUE : BORDER}`,
                      background: on ? BLUE : CARD_BG, color: on ? '#fff' : GRAY,
                      fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                    }}>
                    {d == null ? `전체 ${n}` : `${d === ALL_DIVISION ? ALL_TAB : DIVISION_TAB[d]} ${n}`}
                  </button>
                )
              })}
              {/* 퇴사자 보기 — **탭 줄 오른쪽**(2026-12-02). 기본은 꺼져 있고, 켜면
                  취소선과 「퇴사」 칩으로 선다. 탭 건수에는 들지 않는다. */}
              {resignedCount > 0 && (
                <button type="button" onClick={() => setShowResigned(v => !v)}
                  style={{
                    marginLeft: 'auto', padding: '6px 12px', borderRadius: R.control,
                    border: `1px solid ${showResigned ? BLUE : BORDER}`,
                    background: showResigned ? BLUE : CARD_BG, color: showResigned ? CARD_BG : GRAY,
                    fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                  }}>
                  {`퇴사자 ${resignedCount}명 ${showResigned ? '숨기기' : '보기'}`}
                </button>
              )}
              <input value={engQuery} onChange={e => setEngQuery(e.target.value)}
                placeholder="이름 · 이메일 · 팀"
                style={{ ...inp, width: 220, marginLeft: resignedCount > 0 ? 0 : 'auto' }} />
            </div>
            <div style={{ overflowY: 'auto', overflowX: 'auto', flex: 1 }}>
              {engineerLoading ? <div style={{ textAlign: 'center', padding: 40, color: GRAY }}>불러오는 중...</div> : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 800 }}>
                  <thead style={{ position: 'sticky', top: 0, background: CARD_BG }}>
                    <tr style={{ borderBottom: `2px solid ${BORDER}` }}>
                      {/* 2026-12-01 — 열을 줄였다. 이니셜·비밀번호 초기화는 **고치는 창 안**으로 옮겼다
                          (늘 보던 자리가 아니고, 표가 가로로 넘쳐 사업부·역할이 밀려 났다). */}
                      {['이름', '사업부 · 팀', '역할', '상태', ''].map(h => (
                        <th key={h} style={{ padding: '8px 12px', textAlign: 'left', color: GRAY, fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {/* 나간 사람도 **「비활성」으로 보여 준다**(2026-12-01) — 전에는 목록에서 통째로
                        빠져 「왜 안 보이지」가 됐다. 고치는 길은 그대로 막혀 있다. */}
                    {shownEngineers.map(eng => (
                      <tr key={eng.engineer_id} className="site-row" style={{ borderBottom: `1px solid ${BORDER}` }}
                        onMouseEnter={e => (e.currentTarget.style.background = BAND_BG)}
                        onMouseLeave={e => (e.currentTarget.style.background = '')}>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          {/* 퇴사자는 **취소선 + 「퇴사」 칩**이다(2026-12-02) — 목록에 섰을 때
                              지금 일하는 사람과 한눈에 갈려야 한다. */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{
                              fontWeight: 700, color: eng.resigned_date ? GRAY : TEXT,
                              textDecoration: eng.resigned_date ? 'line-through' : 'none',
                            }}>{`${eng.name} ${eng.position ?? ''}`.trim()}</span>
                            {eng.resigned_date && (
                              <span style={{ padding: '1px 7px', borderRadius: R.pill, background: NEUTRAL_BG, fontSize: 11, fontWeight: 700, color: GRAY }}>퇴사</span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: GRAY }}>{eng.email || '이메일 없음'}</div>
                        </td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', color: GRAY }}>
                          {`${eng.teams ? divisionTabOfTeam(eng.teams) : DIVISION_TAB[divisionOfTeam(eng.teams)]} · ${eng.teams || '팀 없음'}`}
                        </td>
                        {/* 역할 칩 — admin 은 **어느 사업부의** 관리자인지까지 적는다. */}
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          {(() => {
                            const role = roleOf(eng)
                            const chip = ROLE_CHIP[role]
                            return (
                              <span style={{ padding: '3px 10px', borderRadius: R.pill, fontSize: 12, fontWeight: 700, background: chip.bg, color: chip.fg, whiteSpace: 'nowrap' }}>
                                {roleLabel(role, divisionOfTeam(eng.teams))}
                              </span>
                            )
                          })()}
                        </td>
                        {/* 상태 — 나갔으면 비활성, 이메일이 없으면 아직 계정이 없는 것(초대 대기). */}
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', color: GRAY }}>
                          {eng.resigned_date ? '비활성' : eng.email ? '활성' : '초대 대기'}
                        </td>
                        {/* ✎ 하나 — 비밀번호 초기화·이니셜·비활성은 **그 창 안**에 있다. */}
                        <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                          <button className="row-act"
                            onClick={() => { setEditEngineer(eng); setEditForm(editFormOf(eng)); setEditRole(roleOf(eng)) }}
                            title="고칩니다"
                            style={{ padding: '4px 10px', background: NEUTRAL_BG, border: `1px solid ${BORDER}`, borderRadius: R.icon, cursor: 'pointer', fontSize: 12, fontWeight: 600, fontFamily: 'inherit' }}>
                            ✎
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 직원 등록 모달 ── */}
      {showAddEngineer && (
        <ModalOverlay onClose={() => { setShowAddEngineer(false); setAddForm(emptyAddForm()) }} confirmClose dirty={JSON.stringify(addForm) !== JSON.stringify(emptyAddForm())} style={{ background: 'rgba(0,0,0,0.6)', zIndex: Z.subModal }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 480 · 여백 28 ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={480}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}
            bodyStyle={{ padding: 28 }}
          >
            <div style={{ fontSize: 18, fontWeight: 800, color: TEXT, marginBottom: 20 }}>직원 등록</div>
            <div style={{ display: 'grid', gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>이름 *</div>
                <input value={addForm.name} onChange={e => { setAddForm(p => ({ ...p, name: e.target.value })); addEngErr.clearError('name') }} placeholder="예: 홍길동" style={addEngErr.errors.name ? { ...inp, border: errBorder } : inp} />
                <FieldError message={addEngErr.errors.name} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>직책 *</div>
                  {/* 목록 검색 + 직접 입력(목록 외 값도 그대로 저장) */}
                  <AutocompleteInput value={addForm.position} onChange={v => setAddForm(p => ({ ...p, position: v }))} suggestions={POSITIONS} placeholder="직책 선택 또는 직접 입력" style={inp} />
                </div>
                <div>
                  <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>팀 *</div>
                  <select value={addForm.teams} onChange={e => { setAddForm(p => ({ ...p, teams: e.target.value })); addEngErr.clearError('teams') }} style={addEngErr.errors.teams ? { ...inp, border: errBorder } : inp}>
                    <option value="" disabled hidden>팀 선택</option>
                    {teamsOptions.map(t => <option key={t.name} value={t.name}>{t.label}</option>)}
                  </select>
                  <FieldError message={addEngErr.errors.teams} />
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>사무실</div>
                <select value={addForm.office} onChange={e => setAddForm(p => ({ ...p, office: e.target.value }))} style={inp}>
                  <option value="">사무실 미지정</option>
                  {selectableOffices(officeList, addForm.office).map(o => <option key={o.code} value={o.code}>{o.label}{o.is_active ? '' : ' (비활성)'}</option>)}
                </select>
              </div>
              {/* 실적 집계 — 기본은 「팀 설정을 따름」. 대부분은 이대로 두면 맞는다. */}
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>실적 집계</div>
                <select value={addForm.scope} onChange={e => setAddForm(p => ({ ...p, scope: e.target.value as SalesScopeChoice }))} style={inp}>
                  <option value="team">팀 설정을 따름{addForm.teams ? ` (${addForm.teams} 팀: ${teamScope.get(addForm.teams) === true ? '포함' : '제외'})` : ''}</option>
                  <option value="in">포함 — 팀 설정과 무관하게 집계한다</option>
                  <option value="out">제외 — 팀이 대상이어도 빼 둔다</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>이메일 * (로그인 ID)</div>
                <input value={addForm.email} onChange={e => { setAddForm(p => ({ ...p, email: e.target.value })); addEngErr.clearError('email') }} placeholder="예: hong@accretechkorea.com" style={addEngErr.errors.email ? { ...inp, border: errBorder } : inp} />
                <FieldError message={addEngErr.errors.email} />
              </div>
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>초기 비밀번호 *</div>
                <input type="password" value={addForm.password} onChange={e => { setAddForm(p => ({ ...p, password: e.target.value })); addEngErr.clearError('password') }} placeholder="8자 이상" style={addEngErr.errors.password ? { ...inp, border: errBorder } : inp} />
                <FieldError message={addEngErr.errors.password} />
              </div>
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>이니셜 * (견적번호용)</div>
                <input value={addForm.initials} onChange={e => { setAddForm(p => ({ ...p, initials: e.target.value })); addEngErr.clearError('initials') }} placeholder="예: HGD" style={addEngErr.errors.initials ? { ...inp, border: errBorder } : inp} maxLength={5} />
                <FieldError message={addEngErr.errors.initials} />
                <div style={{ fontSize: 11, color: GRAY, marginTop: 3 }}>견적번호에 사용됩니다 (예: No.HGD20260511-A)</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
              <button onClick={() => { setShowAddEngineer(false); setAddForm({ name: '', position: '사원', teams: '', email: '', initials: '', password: '', office: '', scope: 'team' }) }}
                style={{ flex: 1, padding: '11px', background: NEUTRAL_BG, border: 'none', borderRadius: R.tile, fontWeight: 700, cursor: 'pointer' }}>취소</button>
              <button onClick={handleAddEngineer} disabled={addLoading}
                style={{ flex: 1, padding: '11px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, cursor: 'pointer', opacity: addLoading ? 0.7 : 1 }}>
                {addLoading ? '등록 중...' : '등록'}
              </button>
            </div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 직원 수정 모달 ── */}
      {editEngineer && (
        <ModalOverlay onClose={() => setEditEngineer(null)} confirmClose dirty={editEngineer ? JSON.stringify(editForm) !== JSON.stringify(editFormOf(editEngineer)) : false} style={{ background: 'rgba(0,0,0,0.6)', zIndex: Z.subModal }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 640 · 여백 28 ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={640}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}
            bodyStyle={{ padding: 28 }}
          >
            <div style={{ fontSize: 18, fontWeight: 800, color: TEXT, marginBottom: 20 }}>직원 정보 수정</div>
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>이름 *</div>
                  <input value={editForm.name} onChange={e => { setEditForm(p => ({ ...p, name: e.target.value })); editEngErr.clearError('name') }} style={editEngErr.errors.name ? { ...inp, border: errBorder } : inp} />
                  <FieldError message={editEngErr.errors.name} />
                </div>
                <div>
                  <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>직책</div>
                  {/* 목록 검색 + 직접 입력(목록 외 값도 그대로 저장) */}
                  <AutocompleteInput value={editForm.position} onChange={v => setEditForm(p => ({ ...p, position: v }))} suggestions={POSITIONS} placeholder="직책 선택 또는 직접 입력" style={inp} />
                </div>
                <div>
                  <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>팀 *</div>
                  <select value={editForm.teams} onChange={e => { setEditForm(p => ({ ...p, teams: e.target.value })); editEngErr.clearError('teams') }} style={editEngErr.errors.teams ? { ...inp, border: errBorder } : inp}>
                    <option value="" disabled hidden>팀 선택</option>
                    {teamsOptions.map(t => <option key={t.name} value={t.name}>{t.label}</option>)}
                  </select>
                  <FieldError message={editEngErr.errors.teams} />
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>사무실</div>
                <select value={editForm.office} onChange={e => setEditForm(p => ({ ...p, office: e.target.value }))} style={inp}>
                  <option value="">사무실 미지정</option>
                  {selectableOffices(officeList, editForm.office).map(o => <option key={o.code} value={o.code}>{o.label}{o.is_active ? '' : ' (비활성)'}</option>)}
                </select>
              </div>
              {/* 실적 집계 — 퇴사자도 이 모달에서 고친다(목표 관리창은 재직자만 보여 준다). */}
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>실적 집계</div>
                <select value={editForm.scope} onChange={e => setEditForm(p => ({ ...p, scope: e.target.value as SalesScopeChoice }))} style={inp}>
                  <option value="team">팀 설정을 따름{editForm.teams ? ` (${editForm.teams} 팀: ${teamScope.get(editForm.teams) === true ? '포함' : '제외'})` : ''}</option>
                  <option value="in">포함 — 팀 설정과 무관하게 집계한다</option>
                  <option value="out">제외 — 팀이 대상이어도 빼 둔다</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>이메일</div>
                <input value={editForm.email} onChange={e => setEditForm(p => ({ ...p, email: e.target.value }))} style={inp} />
              </div>
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>이니셜 * (견적번호용)</div>
                <input value={editForm.initials} onChange={e => { setEditForm(p => ({ ...p, initials: e.target.value })); editEngErr.clearError('initials') }} placeholder="예: HGD" style={editEngErr.errors.initials ? { ...inp, border: errBorder } : inp} maxLength={5} />
                <FieldError message={editEngErr.errors.initials} />
                {/* 이니셜을 바꿔도 이미 나간 견적번호는 그대로다(번호는 발급 시점의 값을 쓴다). */}
                <div style={{ fontSize: 11, color: GRAY, marginTop: 3 }}>견적번호에 사용됩니다 (예: No.HGD20260511-A)</div>
              </div>
              {/**
                * **역할** — 세 단계(2026-12-01). 고치는 사람은 **super admin 뿐**이고,
                * admin 에게는 읽기만 보인다. 역할은 「권한의 권한」이라 admin 이 제 역할을
                * 올릴 수 있으면 세 단계가 한 단계가 된다.
                */}
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 8, fontWeight: 700 }}>역할</div>
                <div style={{ display: 'inline-flex', border: `1px solid ${BORDER}`, borderRadius: R.control, overflow: 'hidden' }}>
                  {(['member', 'admin', 'super_admin'] as Role[]).map(r => {
                    const on = editRole === r
                    /**
                     * admin 은 「제 사업부를 건사하는 사람」이다 — **전사 팀에는 둘 수 없다**
                     * (제 사업부가 없어 범위가 통째로 열린다. 그것은 super admin 이다).
                     */
                    const allTeam = isAllTeam(teamsList.find(t => t.name === editForm.teams))
                    const blocked = r === 'admin' && allTeam
                      ? ADMIN_NOT_FOR_ALL
                      : roleChangeBlocked({
                        me: currentEngineer, current: roleOf(editEngineer), next: r, superCount,
                      })
                    return (
                      <button key={r} type="button" disabled={blocked != null}
                        title={blocked ?? undefined}
                        onClick={() => setEditRole(r)}
                        style={{
                          padding: '8px 14px', border: 'none', fontSize: 12, fontFamily: 'inherit',
                          fontWeight: on ? 700 : 500,
                          background: on ? BLUE : CARD_BG,
                          color: on ? '#fff' : GRAY,
                          cursor: blocked ? 'not-allowed' : 'pointer',
                        }}>
                        {roleLabel(r, divisionOfTeam(editForm.teams))}
                      </button>
                    )
                  })}
                </div>
                {!canEditRole(currentEngineer) && (
                  <div style={{ fontSize: 11, color: GRAY, marginTop: 6 }}>역할은 super admin 만 바꿀 수 있습니다</div>
                )}
                {/* super admin 이 딱 둘이면 그 둘은 내릴 수 없다 — 한 명만 남으면 돌려줄 사람이 없다. */}
                {canEditRole(currentEngineer) && roleOf(editEngineer) === 'super_admin' && superCount <= MIN_SUPER_ADMINS && (
                  <div style={{
                    marginTop: 8, padding: '8px 12px', borderRadius: R.control,
                    background: 'var(--color-warning-tint)', border: `1px solid var(--color-warning-border)`,
                    fontSize: 11, color: 'var(--color-warning)', lineHeight: 1.7,
                  }}>
                    super admin은 최소 2명이어야 합니다 — 지금 두 명이라 역할을 내릴 수 없습니다
                  </div>
                )}
              </div>
              {/* 비밀번호 초기화 — 표의 열이던 것을 이 창으로 옮겼다(2026-12-01). */}
              <div>
                <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>비밀번호</div>
                {/* 「다시 보기」는 super admin·admin 만 — 값은 이 브라우저 메모리에만 있다. */}
                <ResetPasswordButton
                  engineerId={editEngineer.engineer_id}
                  name={editEngineer.name}
                  canReveal={isSuper || roleOf(currentEngineer) === 'admin'}
                  style={{ padding: '8px 14px', background: NEUTRAL_BG, border: `1px solid ${BORDER}`, borderRadius: R.icon, cursor: 'pointer', fontSize: 12, fontWeight: 600, fontFamily: 'inherit', color: TEXT }}
                />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 22, alignItems: 'center' }}>
              {/* 되돌릴 수 없는 일은 **왼쪽 끝**이다 — 저장 옆에 두면 잘못 눌린다. */}
              <button onClick={() => { setResignDate(todayKST()); setDeleteEngineer(editEngineer) }}
                style={{ padding: '11px 16px', background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.tile, fontWeight: 700, color: DANGER, cursor: 'pointer', fontFamily: 'inherit' }}>비활성</button>
              {/* 「퇴사」 — 날짜를 묻지 않고 **오늘로** 처리한다(2026-12-02). 옆의 「비활성」은
                  날짜를 골라 넣는 자리다(지난 날로 소급하거나 복직을 되돌릴 때 쓴다).
                  퇴사 = resigned_date(비활성 판정) + left_at(처리 시각). 로그인 계정은
                  **지우지 않는다** — 그 일은 대시보드에서 따로 한다. */}
              {!editEngineer.resigned_date && (
                <button onClick={() => void resignNow(editEngineer)} disabled={editLoading}
                  style={{ padding: '11px 16px', background: DANGER, border: 'none', borderRadius: R.tile, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: 'inherit', opacity: editLoading ? 0.7 : 1 }}>퇴사</button>
              )}
              <span style={{ flex: 1 }} />
              <button onClick={() => setEditEngineer(null)}
                style={{ padding: '11px 20px', background: NEUTRAL_BG, border: 'none', borderRadius: R.tile, fontWeight: 700, cursor: 'pointer' }}>취소</button>
              <button onClick={handleUpdateEngineer} disabled={editLoading}
                style={{ padding: '11px 20px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, cursor: 'pointer', opacity: editLoading ? 0.7 : 1 }}>
                {editLoading ? '저장 중...' : '저장'}
              </button>
            </div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 견적 분류 관리 모달 ── 목록·쓰기는 컴포넌트가 들고 있다. */}
      {showCategoryModal && (
        <QuoteCategoryManager
          onClose={() => setShowCategoryModal(false)}
          canEdit={isSuper}
        />
      )}

      {/* ── 영업활동 종류 관리 모달 ── 견적 분류와 같은 모양이다(표 + RLS). */}
      {showActivityTypeModal && (
        <ActivityTypeManager
          onClose={() => setShowActivityTypeModal(false)}
          canEdit={isSuper}
        />
      )}

      {/* ── 가격표 등록 모달 ── 엑셀은 브라우저가 읽고, 쓰기는 서버 라우트(service role)가 한다. */}
      {showPriceListModal && (
        <PriceListImportModal
          onClose={() => setShowPriceListModal(false)}
          canEdit={isSuper}
        />
      )}

      {/* ── 부대비용 단가 모달 ── */}
      {showPresetModal && (
        <ModalOverlay onClose={() => { setShowPresetModal(false); setEditingPreset(null) }} confirmClose style={{ background: 'rgba(0,0,0,0.5)' }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 560 · 여백 24 · 최대 높이 80vh ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={560}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)', maxHeight: '80vh' }}
            bodyStyle={{ padding: 24, display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><Icon name="receipt" size="lg" />부대비용 단가</span></div>
              <button onClick={() => { setShowPresetModal(false); setEditingPreset(null) }} style={{ width: 32, height: 32, borderRadius: '50%', background: NEUTRAL_BG, border: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            {/* 항목 추가 폼 */}
            <div style={{ background: BAND_BG, borderRadius: R.card, padding: '14px 16px', marginBottom: 16, border: `1px solid ${BORDER}` }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: TEXT, marginBottom: 10 }}>새 항목 추가</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <input value={newPreset.itemName}
                  onChange={e => { setNewPreset(p => ({ ...p, itemName: e.target.value })); presetErr.clearError('itemName') }}
                  onKeyDown={e => e.key === 'Enter' && handleAddPreset()}
                  placeholder="항목명 (예: 숙박비)" style={presetErr.errors.itemName ? { ...inp, flex: 1, border: errBorder } : { ...inp, flex: 1 }} />
                <input type="number" value={newPreset.unitPrice}
                  onChange={e => setNewPreset(p => ({ ...p, unitPrice: e.target.value }))}
                  onKeyDown={e => e.key === 'Enter' && handleAddPreset()}
                  placeholder="단가(선택)" style={{ ...inp, width: 130, textAlign: 'right' }} />
                <button onClick={handleAddPreset} disabled={addPresetLoading || !newPreset.itemName.trim()}
                  style={{ padding: '8px 18px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.control, fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap', opacity: (addPresetLoading || !newPreset.itemName.trim()) ? 0.6 : 1 }}>
                  {addPresetLoading ? '...' : '추가'}
                </button>
              </div>
              <FieldError message={presetErr.errors.itemName} />
            </div>

            {/* 항목 목록 */}
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {presetLoading ? (
                <div style={{ textAlign: 'center', padding: 40, color: GRAY }}>불러오는 중...</div>
              ) : presets.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 40, color: GRAY }}>등록된 항목이 없습니다</div>
              ) : presets.map(preset => {
                const isEditing = editingPreset?.presetId === preset.preset_id
                return (
                  <div key={preset.preset_id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 4px', borderBottom: `1px solid ${BORDER}` }}>
                    {isEditing ? (
                      <div style={{ flex: 1, display: 'flex', gap: 6, alignItems: 'center', position: 'relative', marginBottom: presetEditErr.errors.itemName ? 18 : 0 }}>
                        <input value={editingPreset.itemName} autoFocus
                          onChange={e => { setEditingPreset(prev => prev ? { ...prev, itemName: e.target.value } : null); presetEditErr.clearError('itemName') }}
                          onKeyDown={e => e.key === 'Enter' && handleSavePreset()}
                          style={presetEditErr.errors.itemName ? { ...inp, flex: 1, border: errBorder } : { ...inp, flex: 1 }} />
                        <input type="number" value={editingPreset.unitPrice}
                          onChange={e => setEditingPreset(prev => prev ? { ...prev, unitPrice: e.target.value } : null)}
                          onKeyDown={e => e.key === 'Enter' && handleSavePreset()}
                          placeholder="0" style={{ ...inp, width: 120, textAlign: 'right' }} />
                        <button onClick={handleSavePreset} disabled={savingPreset}
                          style={{ padding: '6px 14px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.control, fontWeight: 700, fontSize: 12, cursor: 'pointer', opacity: savingPreset ? 0.7 : 1, whiteSpace: 'nowrap' }}>
                          {savingPreset ? '...' : '저장'}
                        </button>
                        <button onClick={() => setEditingPreset(null)}
                          style={{ padding: '6px 10px', background: NEUTRAL_BG, border: 'none', borderRadius: R.control, fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>취소</button>
                        <FieldError message={presetEditErr.errors.itemName} style={{ position: 'absolute', top: '100%', left: 0, marginTop: 2, whiteSpace: 'nowrap' }} />
                      </div>
                    ) : (
                      <>
                        {/* 항목명·단가 어느 쪽을 눌러도 인라인 수정으로 들어간다 */}
                        <div onClick={() => setEditingPreset({ presetId: preset.preset_id, itemName: preset.item_name, unitPrice: String(preset.unit_price || '') })}
                          style={{ flex: 1, cursor: 'pointer', minWidth: 0 }}>
                          <span style={{ fontWeight: 700, fontSize: 15, color: TEXT }}>{preset.item_name}</span>
                        </div>
                        <div onClick={() => setEditingPreset({ presetId: preset.preset_id, itemName: preset.item_name, unitPrice: String(preset.unit_price || '') })}
                          title="클릭하여 수정"
                          style={{ width: 120, textAlign: 'right', cursor: 'pointer', flexShrink: 0 }}>
                          {preset.unit_price > 0
                            ? <span style={{ fontSize: 14, fontWeight: 700, color: TEXT }}>₩{numKR(preset.unit_price)}</span>
                            : <span style={{ fontSize: 13, color: GRAY }}>미정</span>}
                        </div>
                        <button onClick={() => handleDeletePreset(preset)} disabled={deletingPreset === preset.preset_id}
                          style={{ padding: '4px 14px', background: DANGER, color: '#fff', border: 'none', borderRadius: R.icon, cursor: 'pointer', fontSize: 12, fontWeight: 700, flexShrink: 0, opacity: deletingPreset === preset.preset_id ? 0.6 : 1 }}>
                          {deletingPreset === preset.preset_id ? '삭제 중...' : '삭제'}
                        </button>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
            <div style={{ marginTop: 12, fontSize: 11, color: GRAY }}>* 항목명이나 단가를 클릭하면 바로 수정할 수 있습니다. 단가를 바꿔도 이미 저장된 견적서 금액은 변하지 않습니다</div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 공지 관리 모달 ── */}
      {showNoticeModal && (
        <ModalOverlay onClose={() => { setShowNoticeModal(false); setNoticeEditing(null) }} confirmClose style={{ background: 'rgba(0,0,0,0.5)' }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 760 · 여백 24 · 최대 높이 85vh ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={760}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)', maxHeight: '85vh' }}
            bodyStyle={{ padding: 24, display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><Icon name="megaphone" size="lg" />공지 관리</span></div>
              <button onClick={() => { setShowNoticeModal(false); setNoticeEditing(null) }}
                style={{ width: 32, height: 32, borderRadius: '50%', background: NEUTRAL_BG, border: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            {noticeEditing === null ? (
              <>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
                  {/* 기간이 지나도 지우지 않는다 — 탭으로만 나눈다. 시작 전 건은 손볼 대상이라 따로 뺀다. */}
                  <div style={{ display: 'flex', background: NEUTRAL_BG, borderRadius: R.control, padding: 3, gap: 1 }}>
                    {([
                      { key: 'active' as const, label: '게시중' },
                      { key: 'upcoming' as const, label: '시작 전' },
                      { key: 'ended' as const, label: '종료됨' },
                    ]).map(t => (
                      <button key={t.key} onClick={() => setNoticeTab(t.key)}
                        style={{ padding: '5px 12px', borderRadius: R.icon, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12, background: noticeTab === t.key ? '#fff' : 'transparent', color: noticeTab === t.key ? TEXT : MUTED }}>
                        {t.label} {notices.filter(n => noticePhase(n) === t.key).length}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => openNoticeForm(null)}
                    style={{ marginLeft: 'auto', padding: '7px 14px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.icon, cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                    + 새 공지
                  </button>
                </div>

                <div style={{ overflowY: 'auto', flex: 1, border: `1px solid ${BORDER}`, borderRadius: R.tile }}>
                  {noticeLoading ? (
                    <div style={{ textAlign: 'center', padding: 40, color: GRAY }}>불러오는 중...</div>
                  ) : visibleNotices.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: 40, color: GRAY }}>공지가 없습니다</div>
                  ) : (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead style={{ position: 'sticky', top: 0, background: CARD_BG, zIndex: Z.thead }}>
                        <tr style={{ borderBottom: `2px solid ${BORDER}` }}>
                          {['제목', '게시 기간', '이미지', '작성일', '관리'].map(h => (
                            <th key={h} style={{ padding: '9px 12px', textAlign: 'left', color: GRAY, fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleNotices.map(n => (
                          <tr key={n.notice_id} style={{ borderBottom: `1px solid ${BORDER}` }}>
                            <td style={{ padding: '9px 12px', color: TEXT, fontWeight: 600, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.title}</td>
                            <td style={{ padding: '9px 12px', whiteSpace: 'nowrap', color: GRAY }}>{n.starts_at} ~ {n.ends_at}</td>
                            <td style={{ padding: '9px 12px', whiteSpace: 'nowrap', color: GRAY }}>{(n.image_urls ?? []).length}장</td>
                            <td style={{ padding: '9px 12px', whiteSpace: 'nowrap', color: GRAY }}>{n.created_at?.slice(0, 10)}</td>
                            <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button onClick={() => openNoticeForm(n)}
                                  style={{ padding: '4px 10px', background: NEUTRAL_BG, color: GRAY, border: 'none', borderRadius: R.icon, cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>수정</button>
                                <button onClick={() => deleteNotice(n)}
                                  style={{ padding: '4px 10px', background: DANGER, color: '#fff', border: 'none', borderRadius: R.icon, cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>삭제</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            ) : (
              /* 작성·수정 폼 — 순서 고정: 제목 → 이미지 → 본문 → 게시 기간 */
              <div style={{ overflowY: 'auto', flex: 1, display: 'grid', gap: 14 }}>
                <div>
                  <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>제목 *</div>
                  <input value={noticeForm.title} maxLength={NOTICE_TITLE_MAX}
                    onChange={e => { setNoticeForm(p => ({ ...p, title: e.target.value })); noticeErr.clearError('title') }}
                    placeholder="공지 제목"
                    style={noticeErr.errors.title ? { ...inp, border: errBorder } : inp} />
                  <FieldError message={noticeErr.errors.title} />
                </div>

                <div>
                  <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>이미지 (최대 {NOTICE_MAX_IMAGES}장)</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    {noticeImages.map((src, i) => (
                      <div key={i} style={{ width: 110, border: `1px solid ${BORDER}`, borderRadius: R.control, padding: 6, display: 'grid', gap: 5 }}>
                        {/* 미리보기 — data URL 이거나 스토리지 공개 URL 이라 next/image 를 쓰지 않는다 */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt={`이미지 ${i + 1}`} style={{ width: '100%', height: 70, objectFit: 'cover', borderRadius: R.tag, display: 'block' }} />
                        <div style={{ display: 'flex', gap: 3, justifyContent: 'center' }}>
                          <button onClick={() => moveNoticeImage(i, i - 1)} disabled={i === 0} title="앞으로"
                            style={{ padding: '2px 6px', background: NEUTRAL_BG, border: 'none', borderRadius: R.tag, cursor: i === 0 ? 'not-allowed' : 'pointer', fontSize: 11, color: GRAY }}>←</button>
                          <button onClick={() => moveNoticeImage(i, i + 1)} disabled={i === noticeImages.length - 1} title="뒤로"
                            style={{ padding: '2px 6px', background: NEUTRAL_BG, border: 'none', borderRadius: R.tag, cursor: i === noticeImages.length - 1 ? 'not-allowed' : 'pointer', fontSize: 11, color: GRAY }}>→</button>
                          <button onClick={() => setNoticeImages(prev => prev.filter((_, k) => k !== i))} title="삭제"
                            style={{ padding: '2px 6px', background: NEUTRAL_BG, border: 'none', borderRadius: R.tag, cursor: 'pointer', fontSize: 11, color: DANGER }}>✕</button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <input type="file" accept="image/*" multiple
                    onChange={e => { addNoticeImages(e.target.files); e.target.value = '' }}
                    disabled={noticeImages.length >= NOTICE_MAX_IMAGES}
                    style={{ fontSize: 12, color: GRAY }} />
                </div>

                <div>
                  <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>본문</div>
                  <textarea value={noticeForm.body} maxLength={NOTICE_BODY_MAX} rows={5}
                    onChange={e => setNoticeForm(p => ({ ...p, body: e.target.value }))}
                    placeholder="줄바꿈은 그대로 표시됩니다"
                    style={{ ...inp, width: '100%', resize: 'vertical', lineHeight: 1.7 }} />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>게시 시작일 *</div>
                    <input type="date" className="date-fit" value={noticeForm.starts_at}
                      onChange={e => { setNoticeForm(p => ({ ...p, starts_at: e.target.value })); noticeErr.clearError('starts_at') }}
                      style={{ ...(noticeErr.errors.starts_at ? { ...inp, border: errBorder } : inp), colorScheme: 'light' }} />
                    <FieldError message={noticeErr.errors.starts_at} />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>게시 종료일 *</div>
                    <input type="date" className="date-fit" value={noticeForm.ends_at}
                      onChange={e => { setNoticeForm(p => ({ ...p, ends_at: e.target.value })); noticeErr.clearError('ends_at') }}
                      style={{ ...(noticeErr.errors.ends_at ? { ...inp, border: errBorder } : inp), colorScheme: 'light' }} />
                    <FieldError message={noticeErr.errors.ends_at} />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button onClick={() => setNoticeEditing(null)} disabled={noticeSaving}
                    style={{ flex: 1, padding: 10, background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700, fontSize: 13, color: GRAY }}>취소</button>
                  <button onClick={saveNotice} disabled={noticeSaving}
                    style={{ flex: 1, padding: 10, background: BLUE, color: '#fff', border: 'none', borderRadius: R.control, cursor: noticeSaving ? 'not-allowed' : 'pointer', fontWeight: 700, fontSize: 13, opacity: noticeSaving ? 0.7 : 1 }}>
                    {noticeSaving ? '저장 중...' : noticeEditing ? '수정' : '등록'}
                  </button>
                </div>
              </div>
            )}
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 소속회사 관리 모달 ── */}

      {/* ── 팀 관리 모달 ── */}
      {showOfficeModal && (
        <ModalOverlay onClose={() => { setShowOfficeModal(false); closeOfficeForm() }} confirmClose style={{ background: 'rgba(0,0,0,0.5)' }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 1000 · 여백 24 · 최대 높이 80vh ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={1000}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)', maxHeight: '80vh' }}
            bodyStyle={{ padding: 24, display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><Icon name="building" size="lg" />사무실 관리</span></div>
              <button onClick={() => { setShowOfficeModal(false); closeOfficeForm() }} style={{ width: 32, height: 32, borderRadius: '50%', background: NEUTRAL_BG, border: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            {/* 추가·수정 폼 — 어쩌다 한 번 쓰므로 접어 둔다. */}
            {!officeAddOpen ? (
              <button onClick={openOfficeAdd} disabled={!isSuper}
                style={{ padding: '9px 16px', background: NEUTRAL_BG, color: TEXT, border: 'none', borderRadius: R.control, fontWeight: 700, fontSize: 13, cursor: 'pointer', marginBottom: 16, alignSelf: 'flex-start' }}>
                + 새 사무실 추가
              </button>
            ) : (
              <div style={{ border: `1px solid ${BORDER}`, borderRadius: R.card, padding: 16, marginBottom: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: TEXT, marginBottom: 12 }}>
                  {officeEditing ? `${officeEditing.label} 수정` : '새 사무실'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>코드 *</div>
                    <input value={officeForm.code} disabled={!!officeEditing}
                      onChange={e => setOfficeForm(f => ({ ...f, code: e.target.value }))}
                      placeholder="예: busan"
                      style={{ ...inp, background: officeEditing ? NEUTRAL_BG : '#fff', color: officeEditing ? GRAY : TEXT }} />
                    <div style={{ fontSize: 11, color: GRAY, marginTop: 4, lineHeight: 1.6 }}>
                      {officeEditing
                        ? '코드는 직원 소속(engineers.office)이 참조하는 값이라 수정할 수 없습니다.'
                        : '영문 소문자·숫자·하이픈. 만든 뒤에는 바꿀 수 없습니다.'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>이름 *</div>
                    <input value={officeForm.label} onChange={e => setOfficeForm(f => ({ ...f, label: e.target.value }))} placeholder="예: 부산" style={inp} />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>표시 순서</div>
                    <input type="number" value={officeForm.sort_order} onChange={e => setOfficeForm(f => ({ ...f, sort_order: e.target.value }))} style={inp} />
                  </div>
                </div>

                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>주소 *</div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input value={officeForm.address} onChange={e => setOfficeForm(f => ({ ...f, address: e.target.value }))}
                      placeholder="도로명 또는 지번 주소" style={{ ...inp, flex: 1 }} />
                    <button onClick={runGeocode} disabled={geoState.busy}
                      style={{ padding: '9px 14px', background: geoState.busy ? FAINT : NEUTRAL_BG, color: geoState.busy ? '#fff' : TEXT, border: 'none', borderRadius: R.control, fontWeight: 700, fontSize: 13, cursor: geoState.busy ? 'default' : 'pointer', whiteSpace: 'nowrap' }}>
                      {geoState.busy ? '변환 중...' : '좌표 찾기'}
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginTop: 12 }}>
                  <div>
                    <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>위도</div>
                    <input value={officeForm.latitude} onChange={e => { setOfficeForm(f => ({ ...f, latitude: e.target.value })); setCoordAddress(officeForm.address) }} placeholder="-90 ~ 90" style={inp} />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: GRAY, marginBottom: 5 }}>경도</div>
                    <input value={officeForm.longitude} onChange={e => { setOfficeForm(f => ({ ...f, longitude: e.target.value })); setCoordAddress(officeForm.address) }} placeholder="-180 ~ 180" style={inp} />
                  </div>
                </div>
                {/* 주소와 좌표가 어긋난 상태는 저장을 누르기 전에도 계속 보이게 둔다. */}
                {(coordStale || geoState.message) && (
                  <div style={{ fontSize: 12, color: GRAY, marginTop: 8, lineHeight: 1.6 }}>{coordStale ? COORD_STALE_MSG : geoState.message}</div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                  <button onClick={closeOfficeForm} disabled={officeSaving}
                    style={{ padding: '9px 16px', background: '#fff', color: GRAY, borderRadius: R.control, border: `1px solid ${BORDER}`, cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>취소</button>
                  <button onClick={saveOffice} disabled={officeSaving}
                    style={{ padding: '9px 18px', background: officeSaving ? FAINT : BLUE, color: '#fff', borderRadius: R.control, border: 'none', cursor: officeSaving ? 'default' : 'pointer', fontWeight: 700, fontSize: 13 }}>
                    {officeSaving ? '저장 중...' : '저장'}</button>
                </div>
              </div>
            )}

            {/* 목록 */}
            <div style={{ overflowY: 'auto', border: `1px solid ${BORDER}`, borderRadius: R.card }}>
              <div style={{ display: 'grid', gridTemplateColumns: OFFICE_GRID, alignItems: 'center', gap: 8, padding: '10px 14px', background: BAND_BG, borderBottom: `1px solid ${BORDER}`, fontSize: 11, fontWeight: 700, color: GRAY }}>
                <div>코드</div><div>이름</div><div>주소</div><div>좌표</div><div>순서</div><div>사용</div><div />
              </div>
              {officesLoading && officeList.length === 0 ? (
                <div style={{ padding: 40, textAlign: 'center', color: GRAY, fontSize: 13 }}>불러오는 중...</div>
              ) : officeList.length === 0 ? (
                <div style={{ padding: 40, textAlign: 'center', color: GRAY, fontSize: 13 }}>등록된 사무실이 없습니다</div>
              ) : officeList.map(o => (
                <div key={o.office_id} style={{ display: 'grid', gridTemplateColumns: OFFICE_GRID, alignItems: 'center', gap: 8, padding: '11px 14px', borderBottom: `1px solid ${BORDER}`, fontSize: 12, color: o.is_active ? TEXT : GRAY }}>
                  <div style={{ fontWeight: 700 }}>{o.code}</div>
                  <div>{o.label}</div>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={o.address}>{o.address}</div>
                  <div style={{ color: o.latitude == null ? MUTED : undefined }}>
                    {o.latitude == null || o.longitude == null ? '좌표 없음' : `${o.latitude}, ${o.longitude}`}
                  </div>
                  <div>{o.sort_order}</div>
                  <div>{o.is_active ? '사용' : '중지'}</div>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button onClick={() => openOfficeEdit(o)} disabled={officeSaving}
                      style={{ padding: '5px 10px', background: NEUTRAL_BG, color: TEXT, border: 'none', borderRadius: R.icon, cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>수정</button>
                    <button onClick={() => toggleOfficeActive(o)} disabled={officeSaving}
                      style={{ padding: '5px 10px', background: o.is_active ? DANGER : NEUTRAL_BG, color: o.is_active ? '#fff' : TEXT, border: 'none', borderRadius: R.icon, cursor: 'pointer', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {o.is_active ? '비활성화' : '다시 사용'}</button>
                  </div>
                </div>
              ))}
            </div>
          </ModalCard>
        </ModalOverlay>
      )}

      {showTeamModal && (
        <ModalOverlay onClose={closeTeamModal} confirmClose style={{ background: 'rgba(0,0,0,0.5)' }}>
          {/* 팀 목록이 본체라 다른 모달보다 넓게 쓴다(이 모달에만 적용) */}
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 1000 · 여백 24 · 최대 높이 80vh ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={1000}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)', maxHeight: '80vh' }}
            bodyStyle={{ padding: 24, display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><Icon name="tag" size="lg" />팀 관리</span></div>
              <button onClick={closeTeamModal} style={{ width: 32, height: 32, borderRadius: '50%', background: NEUTRAL_BG, border: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            {/* 사업부 탭 — 팀은 **사업부에 속한다**(2026-12-01). 섞어 보면 어느 쪽 팀인지
                한눈에 갈리지 않고, 권한 창의 메뉴 목록도 사업부마다 다르다. */}
            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              {divisionTabs.map(d => {
                const n = teamTabCounts.get(d) ?? 0
                const on = teamTab === d
                return (
                  <button key={d ?? 'all'} type="button"
                    onClick={() => { setTeamTab(d); if (d) setNewTeamDivision(d) }}
                    style={{
                      padding: '7px 14px', borderRadius: R.control, border: `1px solid ${on ? BLUE : BORDER}`,
                      background: on ? BLUE : CARD_BG, color: on ? '#fff' : GRAY,
                      fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                    }}>
                    {d == null ? `전체 ${n}` : `${d === ALL_DIVISION ? ALL_TAB : DIVISION_TAB[d]} ${n}`}
                  </button>
                )
              })}
            </div>

            {/* 팀 추가 — 어쩌다 한 번 쓰므로 접어 둔다. 펼친 내용은 종전과 같다. */}
            {!addTeamOpen ? (
              <button onClick={() => setAddTeamOpen(true)} disabled={!isSuper}
                style={{
                  alignSelf: 'flex-start', marginBottom: 14, padding: '7px 14px',
                  background: NEUTRAL_BG, color: GRAY, border: 'none', borderRadius: R.icon,
                  cursor: isSuper ? 'pointer' : 'not-allowed',
                  fontSize: 12, fontWeight: 700, opacity: isSuper ? 1 : 0.6,
                }}>
                + 새 팀 추가
              </button>
            ) : (
            <div style={{ background: BAND_BG, borderRadius: R.card, padding: '14px 16px', marginBottom: 16, border: `1px solid ${BORDER}` }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: TEXT, marginBottom: 10 }}>새 팀 추가</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <input value={newTeamName} onChange={e => { setNewTeamName(e.target.value); teamErr.clearError('teamName') }}
                  onKeyDown={e => e.key === 'Enter' && handleAddTeam()}
                  placeholder="팀 이름 (예: Apps., 5)" style={teamErr.errors.teamName ? { ...inp, flex: 1, border: errBorder } : { ...inp, flex: 1 }} />
                {/* 사업부 — **필수**다. 만든 뒤에는 바꿀 수 없으니 여기서 한 번에 고른다. */}
                <select value={newTeamDivision} onChange={e => setNewTeamDivision(e.target.value === ALL_DIVISION ? ALL_DIVISION : toDivision(e.target.value))}
                  title="만든 뒤에는 바꿀 수 없습니다" style={{ ...inp, width: 150, flex: 'none' }}>
                  {DIVISIONS.map(d => <option key={d} value={d}>{DIVISION_TAB[d]}</option>)}
                  <option value={ALL_DIVISION}>{ALL_TAB}</option>
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 12, fontWeight: 700, color: newTeamStats ? BLUE : GRAY, whiteSpace: 'nowrap' }}
                  title="켜면 이 팀의 사람들이 실적 현황·활동 현황·포캐스트 집계에 들어갑니다">
                  <input type="checkbox" checked={newTeamStats} onChange={e => setNewTeamStats(e.target.checked)}
                    style={{ width: 14, height: 14, accentColor: BLUE, cursor: 'pointer' }} />
                  실적 집계 대상
                </label>
                <button onClick={handleAddTeam} disabled={addTeamLoading || !newTeamName.trim() || !isSuper}
                  style={{ padding: '8px 18px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.control, fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap', opacity: (addTeamLoading || !newTeamName.trim() || !isSuper) ? 0.6 : 1 }}>
                  {addTeamLoading ? '...' : '추가'}
                </button>
              </div>
              <FieldError message={teamErr.errors.teamName} />
              {/* 메뉴가 14개라 그대로 펼치면 모달을 넘긴다 — 추가 폼에서는 이 안에서만 스크롤한다. */}
              <div style={{ maxHeight: 260, overflowY: 'auto' }}>
                {permCheckboxes(newTeamPerm, setNewTeamPerm, newTeamDivision === ALL_DIVISION ? undefined : newTeamDivision)}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                <button onClick={() => { setAddTeamOpen(false); setNewTeamName(''); setNewTeamPerm([]); teamErr.clearError('teamName') }}
                  style={{ padding: '6px 14px', background: NEUTRAL_BG, color: GRAY, border: 'none', borderRadius: R.icon, cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                  취소
                </button>
              </div>
            </div>
            )}

            {/* 팀 목록 — 한 행에 한 팀. 권한은 개수와 묶음별 요약만 보이고, 상세는 편집 모달에서 고친다
                (메뉴가 14개라 칸으로 나열하면 표가 넘친다). */}
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {teamLoading ? (
                <div style={{ textAlign: 'center', padding: 40, color: GRAY }}>불러오는 중...</div>
              ) : teamsList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 40, color: GRAY }}>등록된 팀이 없습니다</div>
              ) : (
                <>
                  {/* 열 제목 — 스크롤이 생겨도 남아 있도록 붙여 둔다 */}
                  <div style={{
                    display: 'grid', gridTemplateColumns: TEAM_GRID, alignItems: 'center',
                    padding: '0 4px 8px', borderBottom: `1px solid ${BORDER}`,
                    position: 'sticky', top: 0, background: CARD_BG, zIndex: Z.thead,
                  }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: MUTED }}>팀</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: MUTED }}>사업부</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: MUTED, textAlign: 'center' }}>인원</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: MUTED, textAlign: 'center' }} title="실적·활동 집계에 넣는 팀">집계</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: MUTED }}>보이는 메뉴</span>
                    <span />
                  </div>

                  {shownTeams.map(team => {
                    const keys = teamMenus.get(team.name) ?? new Set<string>()
                    const headcount = teamCounts.get(team.name) ?? 0
                    /** 보이는 메뉴 — 이름 칩 다섯 개와 「+N」. 숫자만으로는 무엇이 열렸는지 모른다. */
                    const labels = MENU_PERMS.filter(m => keys.has(m.key)).map(m => m.label)
                    return (
                      <div key={team.id} className="site-row" style={{
                        display: 'grid', gridTemplateColumns: TEAM_GRID, alignItems: 'center',
                        padding: '9px 4px', borderBottom: `1px solid ${BORDER}`,
                      }}>
                        <span style={{ fontWeight: 700, fontSize: 14, color: TEXT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {team.name}
                        </span>
                        {/* 사업부 — **읽기 전용**이다(만든 뒤에는 바꾸지 않는다). */}
                        <span style={{ fontSize: 12, color: GRAY }} title="만든 뒤에는 바꿀 수 없습니다">
                          {isAllDivision(team.division) || team.can_switch_division === true
                            ? ALL_TAB
                            : DIVISION_TAB[toDivision(team.division)]}
                        </span>
                        <span style={{ textAlign: 'center', fontSize: 13, color: headcount > 0 ? TEXT : GRAY }}>
                          {headcount}
                        </span>
                        {/* 집계 대상 — 켜져 있으면 ○, 아니면 —. 개인 값으로 덮인 사람은 목표 관리창에서 본다. */}
                        <span style={{ textAlign: 'center', fontSize: 13, fontWeight: 700, color: team.in_sales_stats ? BLUE : MUTED }}
                          title={team.in_sales_stats ? '실적 집계 대상' : '집계에서 제외'}>
                          {team.in_sales_stats ? '○' : '—'}
                        </span>
                        <span style={{ display: 'flex', gap: 4, flexWrap: 'nowrap', overflow: 'hidden' }}>
                          {labels.length === 0
                            ? <span style={{ fontSize: 12, color: MUTED }}>권한 없음</span>
                            : (
                              <>
                                {labels.slice(0, TEAM_CHIP_MAX).map(l => (
                                  <span key={l} style={{
                                    background: NEUTRAL_BG, borderRadius: R.pill, padding: '2px 8px',
                                    fontSize: 11, fontWeight: 700, color: GRAY, whiteSpace: 'nowrap',
                                  }}>{l}</span>
                                ))}
                                {labels.length > TEAM_CHIP_MAX && (
                                  <span title={labels.slice(TEAM_CHIP_MAX).join(' · ')} style={{
                                    background: NEUTRAL_BG, borderRadius: R.pill, padding: '2px 8px',
                                    fontSize: 11, fontWeight: 700, color: BLUE, whiteSpace: 'nowrap',
                                  }}>{`+${labels.length - TEAM_CHIP_MAX}`}</span>
                                )}
                              </>
                            )}
                        </span>
                        <span style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                          <button onClick={() => openPermEdit(team)} disabled={!isSuper || savingTeamId === team.id}
                            style={{
                              padding: '4px 12px', background: NEUTRAL_BG, color: GRAY, border: 'none', borderRadius: R.icon,
                              cursor: isSuper ? 'pointer' : 'not-allowed', fontSize: 12, fontWeight: 700,
                              opacity: isSuper ? 1 : 0.6, whiteSpace: 'nowrap',
                            }}>
                            편집
                          </button>
                          {/* 삭제는 **인원이 0일 때만** — 사람이 있는 팀을 지우면 그 사람들의
                              메뉴가 통째로 사라진다(라우트도 한 번 더 센다). */}
                          <button onClick={() => handleDeleteTeam(team)} disabled={deletingTeam === team.id || headcount > 0}
                            title={headcount > 0 ? `재직 중인 직원이 ${headcount}명 있습니다` : '이 팀을 지웁니다'}
                            style={{ padding: '4px 12px', background: headcount > 0 ? NEUTRAL_BG : DANGER, color: headcount > 0 ? GRAY : '#fff', border: 'none', borderRadius: R.icon, cursor: headcount > 0 ? 'not-allowed' : 'pointer', fontSize: 12, fontWeight: 700, opacity: deletingTeam === team.id ? 0.6 : 1, whiteSpace: 'nowrap' }}>
                            {deletingTeam === team.id ? '삭제 중...' : '삭제'}
                          </button>
                        </span>
                      </div>
                    )
                  })}
                </>
              )}
            </div>
            <div style={{ marginTop: 12, fontSize: 11, color: GRAY, lineHeight: 1.7 }}>
              * 재직 중인 직원이 배정된 팀은 삭제할 수 없습니다<br />
              * 권한 변경은 저장 즉시 서버(API·RLS)에 반영됩니다. 다만 화면 메뉴는 브라우저가 팀 권한을 세션당 한 번만 읽어 두므로, 해당 팀 사용자는 새로고침 후 적용됩니다
            </div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* ── 팀 권한 편집 모달 ── */}
      {permEditTeam && (
        <ModalOverlay onClose={() => setPermEditTeam(null)} confirmClose closeOn={savingTeamId === permEditTeam.id ? 'none' : 'both'} style={{ background: 'rgba(0,0,0,0.6)', zIndex: Z.subModal }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 560 · 여백 24 · 최대 높이 80vh ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          {/* 폭 min(1200, 96vw) · 높이는 내용만큼(2026-12-01) — 묶음을 가로로 늘어놓아
              메뉴 열여섯이 **스크롤 없이** 한눈에 선다. */}
          <ModalCard
            width={1200}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}
            bodyStyle={{ padding: 24, display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}>{permEditTeam.name} 권한</div>
              {/* 분모는 **이 사업부에서 고를 수 있는 수**다 — 전체 수를 적으면 거른 뒤와 어긋난다. */}
              <span style={{ fontSize: 12, color: GRAY }}>
                {permEditKeys.length} / {checkableGroups(permDivision(permEditTeam)).reduce((n, g) => n + g.items.length, 0)}개 선택
              </span>
            </div>
            <div style={{ fontSize: 12, color: GRAY, marginBottom: 14 }}>
              체크한 메뉴만 이 팀에 보입니다. 데이터 접근 권한은 메뉴에서 자동으로 정해집니다.
              {/* 사업부를 적어 둔다 — 적지 않으면 「접촉 보고서가 왜 없지」가 된다(목록을 사업부로 거른다). */}
              <span style={{ color: TEXT, fontWeight: 700 }}>
                {' '}사업부 {permDivision(permEditTeam) ?? '전부(전환 가능 팀)'}
              </span>
              {' '}메뉴만 보입니다.
            </div>
            {/* 팀 사업부 — **super admin 만** 고친다(2026-12-02). 사업부는 사람에게 붙지
                않고 팀에 붙으므로, 이 값을 바꾸면 **그 팀 사람들의 사업부가 함께 바뀐다**
                (lib/division.ts). 저장 전에 몇 명인지 묻는다. */}
            {isSuper && (
              <label style={{
                display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14,
                background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, padding: '8px 12px',
              }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: TEXT }}>사업부</span>
                <select value={permEditDivision} onChange={e => setPermEditDivision(e.target.value)}
                  style={{ ...inp, width: 180, flex: 'none' }}>
                  {DIVISIONS.map(d => <option key={d} value={DIVISION_CODE[d]}>{DIVISION_TAB[d]}</option>)}
                  <option value={ALL_DIVISION}>{ALL_TAB}</option>
                </select>
                <span style={{ fontSize: 11, color: GRAY }}>바꾸면 소속 직원의 사업부가 함께 바뀝니다</span>
              </label>
            )}
            {/* **항상 보이는 것** — 체크와 상관없이 누구에게나 열린 자리다. 체크칸 사이에
                두면 「왜 못 끄지」가 되므로 회색 한 줄로 따로 적는다. */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14,
              background: BAND_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, padding: '8px 12px',
            }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: MUTED }}>항상</span>
              <span style={{ fontSize: 12, color: GRAY }}>홈 · 명함첩 · 내 설정은 체크와 상관없이 늘 보입니다</span>
            </div>
            {/* 집계 대상 — **메뉴와 무관한 값**이다. 메뉴를 켜고 끄는 것이 실적 집계를 바꾸지 않는다. */}
            <label style={{
              display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: 14,
              background: NEUTRAL_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, padding: '10px 12px',
            }}>
              <input type="checkbox" checked={permEditStats} onChange={e => setPermEditStats(e.target.checked)}
                style={{ width: 14, height: 14, accentColor: BLUE, cursor: 'pointer' }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: TEXT }}>실적 집계 대상</span>
              <span style={{ fontSize: 11, color: GRAY }}>
                실적 현황·활동 현황·포캐스트에 이 팀 사람들을 넣는다(개인별로 덮을 수 있다)
              </span>
            </label>
            {/* 사업부 전환 — 권한과도, 집계와도 다른 자료다. 사람이 아니라 **팀**이 가진다(2026-11-23). */}
            <label style={{
              display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: 14,
              background: NEUTRAL_BG, border: `1px solid ${BORDER}`, borderRadius: R.control, padding: '10px 12px',
            }}>
              <input type="checkbox" checked={permEditSwitch} onChange={e => setPermEditSwitch(e.target.checked)}
                style={{ width: 14, height: 14, accentColor: BLUE, cursor: 'pointer' }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: TEXT }}>사업부 전환 가능</span>
              <span style={{ fontSize: 11, color: GRAY }}>
                두 사업부 메뉴 모두 보임(임원용)
              </span>
            </label>
            <div style={{ paddingRight: 2 }}>
              {/* 전사 팀은 **두 묶음**으로 보여 준다(2026-12-02) — 어느 사업부의 메뉴를 켰는지
                  섞여 있으면 알 수 없다. 체크는 한 벌이고(같은 키), 보이는 규칙도 같다:
                  **체크한 것 + 공통**. 공통 메뉴는 왼쪽 묶음에만 세운다(두 번 서지 않게). */}
              {isAllTeam(permEditTeam) ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'start' }}>
                  {DIVISIONS.map((d, i) => (
                    <div key={d}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: TEXT, marginBottom: 8 }}>{DIVISION_TAB[d]}</div>
                      {permCheckboxes(permEditKeys, setPermEditKeys, d, i > 0)}
                    </div>
                  ))}
                </div>
              ) : (
                permCheckboxes(permEditKeys, setPermEditKeys, permDivision(permEditTeam))
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button onClick={() => setPermEditTeam(null)} disabled={savingTeamId === permEditTeam.id}
                style={{ padding: '8px 18px', background: NEUTRAL_BG, color: GRAY, border: 'none', borderRadius: R.control, cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
                취소
              </button>
              <button onClick={handleSaveTeamPerm} disabled={savingTeamId === permEditTeam.id || !isSuper}
                style={{
                  padding: '8px 18px', background: BLUE, color: '#fff', border: 'none', borderRadius: R.control,
                  cursor: 'pointer', fontSize: 13, fontWeight: 700,
                  opacity: (savingTeamId === permEditTeam.id || !isSuper) ? 0.6 : 1,
                }}>
                {savingTeamId === permEditTeam.id ? '저장 중...' : '저장'}
              </button>
            </div>
          </ModalCard>
        </ModalOverlay>
      )}
      {/* ── 직원 삭제 모달 ── */}
      {deleteEngineer && (
        <ModalOverlay onClose={() => setDeleteEngineer(null)} style={{ background: 'rgba(0,0,0,0.6)', zIndex: Z.subModal }}>
          {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭이
              한 함수를 지난다. **겉 상자만** 바꿨다: 폭 400 · 여백 28 ·
              속 구조(머리줄·단추 줄)는 옛 모습 그대로다. 카드의 ✕ 는 두지 않는다 —
              이 창은 제 ✕ 를 들고 있다. */}
          <ModalCard
            width={400}
            closeX={false}
            style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}
            bodyStyle={{ padding: 28 }}
          >
            <div style={{ fontSize: 18, fontWeight: 800, color: TEXT, marginBottom: 12 }}>직원 삭제</div>
            <div style={{ fontSize: 14, color: GRAY, lineHeight: 1.8, marginBottom: 16 }}>
              <b style={{ color: TEXT }}>{deleteEngineer.name}</b> ({deleteEngineer.position}) 직원을 삭제하시겠습니까?<br />
              <span style={{ fontSize: 13, color: GRAY }}>
                로그인이 차단되고 직원 목록에서 사라집니다.<br />
                과거 견적·활동 기록의 작성자 이름은 그대로 남습니다.<br />
                되돌릴 수 없으며, 다시 근무하게 되면 직원 등록으로 새로 만들어야 합니다.
              </span>
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: TEXT, display: 'block', marginBottom: 6 }}>삭제일</label>
              <input type="date" className="date-fit" value={resignDate} onChange={e => { setResignDate(e.target.value); resignErr.clearError('resignDate') }}
                style={resignErr.errors.resignDate ? { ...inp, width: '100%', colorScheme: 'light', border: errBorder } : { ...inp, width: '100%', colorScheme: 'light' }} />
              <FieldError message={resignErr.errors.resignDate} />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setDeleteEngineer(null)}
                style={{ flex: 1, padding: '11px', background: NEUTRAL_BG, border: 'none', borderRadius: R.tile, fontWeight: 700, cursor: 'pointer' }}>취소</button>
              <button onClick={handleDeleteEngineer} disabled={deleteLoading}
                style={{ flex: 1, padding: '11px', background: DANGER, color: '#fff', border: 'none', borderRadius: R.tile, fontWeight: 700, cursor: 'pointer', opacity: deleteLoading ? 0.7 : 1 }}>
                {deleteLoading ? '처리 중...' : '삭제'}
              </button>
            </div>
          </ModalCard>
        </ModalOverlay>
      )}

      {/* 임시 비밀번호 안내 창 — **모든 모달 바깥**에 한 번만 세운다(2026-12-02).
          직원 ✎ 창 안에서 그리면 그 창이 닫힐 때 값도 함께 사라졌고, 층도 ✎ 창(Z.subModal)
          보다 아래라 뒤에 깔렸다. 상태는 lib/tempPasswordNotice.ts 가 들고 있다. */}
      <TempPasswordModal />
    </div>
  )
}

// useSearchParams 는 Suspense 경계가 필요하다(재고·견적 화면과 같은 패턴).
export default function AdminPage() {
  return (
    <Suspense fallback={null}>
      <AdminPageInner />
    </Suspense>
  )
}
