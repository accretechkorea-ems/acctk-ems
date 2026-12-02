import { loadCaller } from '@/lib/apiCaller'
import { ADMIN_NOT_FOR_ALL, ROLES, adminAllowedFor, canEditRole, isSuperAdminGate, roleChangeBlocked, roleOf, type Role } from '@/lib/roles'
import { writeAdminEvent } from '@/lib/adminEvents'
import { NextResponse } from 'next/server'
import { INITIALS_TAKEN_MESSAGE, isInitialsTaken, isInitialsUniqueViolation, normalizeInitials } from '@/lib/initials'

const ALLOWED_POSITIONS = ['사장', '총괄', '수석', '책임', '선임', '사원']
// '팀장'(manager) 은 폐지했다. 새로 부여할 수 없다.
const ALLOWED_PERMISSIONS = ['superadmin', 'member']

export async function POST(req: Request) {
  // 인증·권한 — 관리자 전용(lib/apiCaller.ts 의 Need 가 그 판정을 한다).
  // 「대상이 관리자면」·「권한 칸은 관리자만」 같은 세부 판정은 아래에서 그대로 본다.
  const { error: authErr, caller, sb } = await loadCaller({ kind: 'superadmin' }, { tag: 'update-engineer', method: 'POST' })
  if (authErr) return authErr

  const body = await req.json()
  const { engineer_id, name, position, teams, email, initials, permission_level, role, resigned_date, office, in_sales_stats } = body

  if (!engineer_id || !name?.trim()) {
    return NextResponse.json({ error: '필수 값 누락' }, { status: 400 })
  }

  // 대상 가드 — 본인 정보 수정은 허용. 타인이 superadmin 이면 caller 도 superadmin 이어야 한다.
  // delete-user 와 동일한 판정. 대상 레벨은 RLS 에 막히지 않도록 service role 로 조회한다.
  if (Number(engineer_id) !== caller.engineer_id) {
    const { data: target } = await sb
      .from('engineers')
      .select('permission_level, role')
      .eq('engineer_id', Number(engineer_id))
      .single()
    // 관리자를 고치는 것은 **관리자만** — 판정은 한 곳이다(isSuperAdminGate).
    if (isSuperAdminGate(target) && !isSuperAdminGate(caller)) {
      return NextResponse.json({ error: '해당 계정을 수정할 권한이 없습니다.' }, { status: 403 })
    }
  }

  // 입력값 검증
  if (position && !ALLOWED_POSITIONS.includes(position)) {
    return NextResponse.json({ error: '유효하지 않은 직책' }, { status: 400 })
  }

  const updateData: Record<string, unknown> = {
    name: name.trim(),
    position: position || null,
    teams: teams?.trim() || null,
    email: email?.trim() || null,
    initials: initials?.trim().toUpperCase() || null,
    office: office?.trim() || null,
  }

  // 복직 처리: resigned_date 를 명시적으로 보냈을 때만 반영 (null = 재직 복귀)
  if (resigned_date !== undefined) {
    if (resigned_date === null) {
      updateData.resigned_date = null
      // 복직하면 **퇴사 시각도 비운다** — 둘이 어긋난 줄을 남기지 않는다.
      updateData.left_at = null
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(resigned_date)) {
      updateData.resigned_date = resigned_date
      /**
       * **퇴사 시각**(2026-12-02, db/engineers_left_20261202.sql).
       *
       * 날짜만 있는 resigned_date 로는 「오늘 퇴사 처리했다」와 「오늘이 마지막
       * 근무일이다」를 가릴 수 없다. 비활성 판정은 **종전대로 resigned_date** 가
       * 하고(코드 전체가 그것을 본다 — lib/accountRules.ts 의 isResigned), 이 칸은
       * **언제 처리했는지**를 남긴다. 칸이 아직 없으면 아래에서 그 칸만 빼고 쓴다.
       */
      updateData.left_at = new Date().toISOString()
    } else {
      return NextResponse.json({ error: '유효하지 않은 퇴사일 형식입니다.' }, { status: 400 })
    }
  }

  // 실적 집계 개인 설정 — 보냈을 때만 반영한다(null = 팀 설정을 따른다).
  // 한 칸만 고치는 길은 /api/engineer-sales-scope 다. 여기는 수정 모달의 전체 저장용.
  if (in_sales_stats !== undefined) {
    if (in_sales_stats !== null && typeof in_sales_stats !== 'boolean') {
      return NextResponse.json({ error: '집계 설정 값이 올바르지 않습니다.' }, { status: 400 })
    }
    updateData.in_sales_stats = in_sales_stats
  }

  /**
   * **역할**(2026-12-01) — super admin 만 바꾼다. 그리고 super admin 이 둘뿐이면
   * 그 둘을 내리지 못한다(한 명만 남으면 역할을 돌려줄 사람이 없다).
   * ⚠ 화면이 보낸 값을 믿지 않는다 — 지금 수와 지금 역할을 **여기서 다시 읽는다**.
   * 표에도 같은 규칙의 트리거가 있다(db/teams_division_roles_20261201.sql).
   */
  if (typeof role === 'string' && role !== '') {
    if (!ROLES.includes(role as Role)) {
      return NextResponse.json({ error: '역할 값이 올바르지 않습니다' }, { status: 400 })
    }
    const { data: me } = await sb
      .from('engineers').select('role, permission_level').eq('engineer_id', caller.engineer_id).maybeSingle()
    if (!canEditRole(me ?? caller)) {
      return NextResponse.json({ error: '역할은 super admin 만 바꿀 수 있습니다' }, { status: 403 })
    }
    const { data: before } = await sb
      .from('engineers').select('role, permission_level').eq('engineer_id', engineer_id).maybeSingle()
    const { count } = await sb.from('engineers').select('engineer_id', { count: 'exact', head: true }).eq('role', 'super_admin')
    const blocked = roleChangeBlocked({
      me: me ?? caller,
      current: roleOf(before ?? null),
      next: role as Role,
      superCount: Number(count ?? 0),
    })
    if (blocked) return NextResponse.json({ error: blocked }, { status: 400 })
    /**
     * **전사 팀에는 관리자를 두지 않는다**(2026-12-02) — admin 은 제 사업부를 건사하는
     * 자리인데 전사 팀에는 그 「제 사업부」가 없다. 화면도 막지만 여기서 한 번 더 본다.
     */
    if (role === 'admin') {
      const teamName = typeof teams === 'string' && teams ? teams : String((before as { teams?: string } | null)?.teams ?? '')
      const { data: team } = await sb
        .from('teams').select('division, can_switch_division').eq('name', teamName).maybeSingle()
      if (team && (!adminAllowedFor(team.division) || team.can_switch_division === true)) {
        return NextResponse.json({ error: ADMIN_NOT_FOR_ALL }, { status: 400 })
      }
    }
    updateData.role = role
  }

  // 옛 깃발(permission_level) 변경도 관리자만 — 판정은 한 곳이다(isSuperAdminGate).
  if (permission_level !== undefined) {
    if (!isSuperAdminGate(caller)) {
      return NextResponse.json({ error: '권한 변경은 최고관리자만 가능합니다.' }, { status: 403 })
    }
    if (!ALLOWED_PERMISSIONS.includes(permission_level)) {
      return NextResponse.json({ error: '유효하지 않은 권한 레벨' }, { status: 400 })
    }
    updateData.permission_level = permission_level
  }

  // 이니셜 중복 — 자기 자신은 뺀다(값을 그대로 다시 저장하는 경우가 정상 경로다).
  // 퇴사자는 세지 않는다. 최종 판정은 아래 update 의 23505 처리가 한다.
  const wantInitials = normalizeInitials(initials)
  if (wantInitials) {
    const { data: peers, error: peerErr } = await sb
      .from('engineers')
      .select('engineer_id, initials, resigned_date')
      .eq('initials', wantInitials)
    if (peerErr) console.error('[update-engineer] 이니셜 조회 실패', peerErr)
    if (isInitialsTaken(peers, wantInitials, Number(engineer_id))) {
      return NextResponse.json({ error: INITIALS_TAKEN_MESSAGE }, { status: 400 })
    }
  }

  /**
   * 퇴사 시각 칸이 아직 없으면(42703) **그 칸만 빼고** 한 번 더 쓴다
   * (db/engineers_left_20261202.sql 적용 전). 퇴사 처리 자체는 되어야 한다 —
   * 비활성 판정은 resigned_date 가 하므로 그 칸만으로도 로그인이 막힌다.
   */
  const put = (body: Record<string, unknown>) => sb.from('engineers')
    .update(body).eq('engineer_id', Number(engineer_id))
  let { error } = await put(updateData)
  if (error && (error.code === '42703' || error.code === 'PGRST204') && 'left_at' in updateData) {
    console.warn('[update-engineer] left_at 칸이 아직 없다 — 그 칸을 빼고 쓴다')
    const { left_at: _dropped, ...rest } = updateData
    ;({ error } = await put(rest))
  }

  if (error) {
    console.error('[update-engineer] 수정 실패', error)
    if (isInitialsUniqueViolation(error)) {
      return NextResponse.json({ error: INITIALS_TAKEN_MESSAGE }, { status: 400 })
    }
    return NextResponse.json({ error: '직원 정보 수정에 실패했습니다.' }, { status: 400 })
  }

  // 관리자 기록표에 한 줄 (2026-11-27 야간3 4) — 역할·팀·직책·집계 대상 변경.
  //   사업부 전환 플래그는 **팀** 설정이라 /api/team 쪽에 담긴다(teams.can_switch_division).
  await writeAdminEvent(sb, {
    actorId: caller.engineer_id, action: 'engineer_updated',
    targetType: 'engineer', targetId: engineer_id,
    detail: {
      name: updateData.name, position: updateData.position, teams: updateData.teams,
      permission_level: updateData.permission_level ?? null,
      in_sales_stats: updateData.in_sales_stats ?? null,
      resigned_date: updateData.resigned_date ?? null, office: updateData.office ?? null,
    },
  })
  return NextResponse.json({ success: true })
}
