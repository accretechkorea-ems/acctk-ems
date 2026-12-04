// 팀·직원 관리 — **사업부 분리 · 역할 세 단계** (2026-12-01)
//
//   node scripts/admin-teams-check.js
//
// 지키는 약속
//   ① 사업부 — 팀은 MEA(계측)·SEM(반도체)·ALL(전사) 셋 중 하나다. 코드와 이름을 **둘 다** 읽는다.
//   ② 메뉴 — 권한 창은 **그 팀 사업부 메뉴만** 보여 준다(전환 가능 팀은 둘 다).
//   ③ 역할 — member · admin · super_admin. 역할을 바꾸는 것은 **super admin 뿐**이고,
//     super admin 이 둘뿐이면 그 둘을 내리지 못한다.
//   ④ 범위 — admin 은 제 사업부만 본다. 화면도 라우트도 같은 규칙이다.
//   ⑤ 창 — 권한 창 1200 · 스크롤 없음 · 「항상」 한 줄.
//
// ※ 열쇠 없이 돈다 — 순수 함수와 글자만 본다. 계정은 만들지 않는다.

const load = module.require.bind(module)
const path = load('path')
const fs = load('fs')
const Module = load('module')
const ROOT = path.join(__dirname, '..')
const ts = load(path.join(ROOT, 'node_modules/typescript'))

for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (mod, filename) => {
    mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
        esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX,
      }, fileName: filename,
    }).outputText, filename)
  }
}
const origResolve = Module._resolveFilename
Module._resolveFilename = function (req, ...rest) {
  if (req.startsWith('@/')) req = path.join(ROOT, req.slice(2))
  return origResolve.call(this, req, ...rest)
}

let fails = 0
const ok = (name, cond, hint) => {
  if (cond) console.log(`OK   ${name}`)
  else { fails++; console.error(`FAIL ${name}${hint ? `  — ${hint}` : ''}`) }
}
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want),
  `got ${JSON.stringify(got)} · want ${JSON.stringify(want)}`)

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
const D = load(path.join(ROOT, 'lib/division.ts'))
const RL = load(path.join(ROOT, 'lib/roles.ts'))
const M = load(path.join(ROOT, 'lib/menuPerms.ts'))
const P = load(path.join(ROOT, 'lib/permissions.ts'))

const SQL = read('db/teams_division_roles_20261201.sql')
const ADMIN = read('app/admin/page.tsx')
const ROUTE = read('app/api/update-engineer/route.ts')
const TEAM_ROUTE = read('app/api/team/route.ts')

console.log('\n── ① 사업부 — 코드와 이름을 둘 다 읽는다 ──')
// 2026-12-02 — 반도체 코드를 PSG 에서 **SEM** 으로 바꿨다(PSG 는 팀 이름으로도 쓴다).
eq('코드 둘', [D.DIVISION_CODE['계측'], D.DIVISION_CODE['반도체']], ['MEA', 'SEM'])
eq('코드를 되읽는다', [D.divisionOfCode('MEA'), D.divisionOfCode('SEM'), D.divisionOfCode('XX')], ['계측', '반도체', null])
// 전사는 **한쪽이 아니다** — 사업부로 접지 않는다.
eq('ALL 은 한쪽이 아니다', D.divisionOfCode('ALL'), null)
ok('전사를 가린다', D.isAllDivision('ALL') && D.isAllDivision('all') && !D.isAllDivision('MEA') && !D.isAllDivision(''))
eq('전사 탭 글자', D.ALL_TAB, '전사')
// 옮기는 동안에는 두 벌이 섞여 있다 — 둘 다 받아야 화면이 멈추지 않는다.
eq('이름도 코드도 읽는다',
  [D.toDivision('계측'), D.toDivision('MEA'), D.toDivision('반도체'), D.toDivision('SEM'), D.toDivision('')],
  ['계측', '계측', '반도체', '반도체', '계측'])
eq('탭 글자', [D.DIVISION_TAB['계측'], D.DIVISION_TAB['반도체']], ['계측(MEA)', '반도체(SEM)'])
ok('SQL 이 CHECK 를 건다(셋)', /check \(division in \('MEA','SEM','ALL'\)\)/.test(SQL))
// ⚠ 팀마다의 값은 **사람이 채운다** — 짐작으로 넣어 두지 않는다.
ok('팀 줄은 비워 두었다', (SQL.match(/set division = ''\s+where id = \d+;/g) ?? []).length >= 16)
ok('짐작은 주석으로만', /짐작 MEA/.test(SQL) && /짐작 SEM/.test(SQL) && /짐작 ALL/.test(SQL))
// 전환 가능 깃발이 켜진 팀은 **ALL** 이다 — 그 초안 줄이 SQL 에 있다.
ok('ALL 로 채우는 줄이 있다', /update public\.teams set division = 'ALL' where can_switch_division is true/.test(SQL))
ok('팀 추가는 코드로 쓰고 안 되면 이름으로', /DIVISION_CODE\[d\]/.test(TEAM_ROUTE) && /isDivisionCheck/.test(TEAM_ROUTE))

const SUPER_FOR_ALL = { engineer_id: 1, role: 'super_admin' }

console.log('\n── ② 사업부별 메뉴 ──')
const semi = M.checkableGroups('반도체').flatMap(g => g.items.map(i => i.key))
const gyechuk = M.checkableGroups('계측').flatMap(g => g.items.map(i => i.key))
ok('반도체 창에 접촉 보고서가 있다', semi.includes('contact_semi'))
ok('계측 창에는 없다', !gyechuk.includes('contact_semi'))
ok('계측 창에 포캐스트가 있다', gyechuk.includes('pipeline'))
ok('반도체 창에는 없다', !semi.includes('pipeline'))
ok('화면이 팀 사업부로 거른다', ADMIN.includes('permCheckboxes(permEditKeys, setPermEditKeys, permDivision(permEditTeam))'))
ok('새 팀 폼도 고른 사업부로', ADMIN.includes('newTeamDivision === ALL_DIVISION ? undefined : newTeamDivision'))
// 전사 팀은 **두 묶음**으로 — 어느 사업부의 메뉴를 켰는지 섞이면 알 수 없다.
ok('전사 팀은 사업부 두 묶음', /isAllTeam\(permEditTeam\) \?/.test(ADMIN)
  && /permCheckboxes\(permEditKeys, setPermEditKeys, d, i > 0\)/.test(ADMIN))
ok('공통 메뉴는 한 번만 선다', /checkableGroups\(division, skipCommon\)/.test(ADMIN)
  && M.checkableGroups('반도체', true).flatMap(g => g.items.map(i => i.key)).includes('suggestions') === false)
ok('전사 팀원은 사이드바에서 오간다', /isAllDivision\(u\?\.perm\?\.divisionRaw\)/.test(read('lib/division.ts')))

console.log('\n── ②-ⓑ 전사 팀에는 관리자를 두지 않는다 ──')
eq('말은 한 곳에서', RL.ADMIN_NOT_FOR_ALL, '전사 팀에는 관리자를 둘 수 없습니다')
ok('ALL 이면 막는다', !RL.adminAllowedFor('ALL') && RL.adminAllowedFor('MEA') && RL.adminAllowedFor('SEM'))
ok('화면이 그 자리를 잠근다', /r === 'admin' && allTeam/.test(ADMIN) && ADMIN.includes('ADMIN_NOT_FOR_ALL'))
ok('라우트도 한 번 더 본다', /adminAllowedFor\(team\.division\)/.test(ROUTE))
// super admin 은 팀을 가리지 않는다.
eq('super admin 은 그대로', RL.roleChangeBlocked({ me: SUPER_FOR_ALL, current: 'member', next: 'super_admin', superCount: 3 }), null)

console.log('\n── ③ 역할 ──')
const MEMBER = { engineer_id: 5, role: 'member' }
const ADMIN_U = { engineer_id: 6, role: 'admin', perm: { division: '반도체' } }
const SUPER = { engineer_id: 1, role: 'super_admin' }
eq('세 단계', [RL.roleOf(MEMBER), RL.roleOf(ADMIN_U), RL.roleOf(SUPER)], ['member', 'admin', 'super_admin'])
// 칸이 아직 없으면 옛 값으로 — superadmin 이던 사람은 **admin** 이다(아무도 권한을 더 얻지 않는다).
eq('칸이 없으면 옛 값', RL.roleOf({ permission_level: 'superadmin' }), 'admin')
eq('그 밖은 member', RL.roleOf({ permission_level: 'member' }), 'member')
ok('판정은 한 곳이다', /return rawRole\(/.test(read('lib/roles.ts')) && /export function rawRole/.test(read('lib/permissions.ts')))

/**
 * **깃발과 무관하게 super admin 칩**(2026-12-02 긴급).
 *
 * DB 에서 role = super_admin 인 사람이 화면에 「계측 관리자」로 떴다. rawRole 의 순서는
 * 처음부터 role 먼저였는데, 직원 목록·본인 조회의 **열 목록에 role 이 없어서** 역할이
 * 아예 오지 않았고 옛 permission_level 로 떨어졌다. 두 가지를 한꺼번에 못 박는다 —
 * ① 깃발이 무엇이든 role 이 이기고, ② 사람을 읽는 모든 자리가 role 을 싣는다.
 */
eq('role=super_admin 이면 깃발과 무관하게 super admin 칩',
  [RL.roleLabel(RL.roleOf({ role: 'super_admin', permission_level: 'superadmin' })),
   RL.roleLabel(RL.roleOf({ role: 'super_admin', permission_level: 'admin' })),
   RL.roleLabel(RL.roleOf({ role: 'super_admin', permission_level: null }))],
  ['super admin', 'super admin', 'super admin'])
ok('사람을 읽는 자리마다 role 을 싣는다',
  /COLUMNS}, role/.test(read('lib/appData/me.ts'))
  && /COLUMNS}, role/.test(read('lib/appData/engineers.ts'))
  // 2026-12-03 — apiCaller 의 사다리가 세 단이 됐다(깃발 칸이 가운데 들어왔다).
  //   맨 위 단에 role 이 실려 있는지를 본다 — 이름이 CALLER_COLUMNS_FLAG 로 바뀌었다.
  && /CALLER_COLUMNS_FLAG}, role/.test(read('lib/apiCaller.ts'))
  // 2026-12-04(낮 6부) — 관리 화면의 열 목록이 옆 모듈로 **옮겨 갔다**(자리만 바뀌었다).
  && /ENGINEER_BASE \+ ', role'/.test(read('app/admin/adminShared.ts'))
  && /\{ role, permission_level/.test(read('components/layout/Sidebar.tsx')))

// 역할을 바꾸는 것은 super admin 뿐이다 — admin 이 제 역할을 올리면 세 단계가 한 단계가 된다.
eq('admin 은 역할을 못 바꾼다',
  RL.roleChangeBlocked({ me: ADMIN_U, current: 'member', next: 'admin', superCount: 3 }),
  '역할은 super admin 만 바꿀 수 있습니다')
eq('super admin 은 바꾼다', RL.roleChangeBlocked({ me: SUPER, current: 'member', next: 'admin', superCount: 3 }), null)
// **둘뿐이면 못 내린다** — 한 명만 남으면 역할을 돌려줄 사람이 없다.
eq('둘뿐일 때 강등은 막힌다',
  RL.roleChangeBlocked({ me: SUPER, current: 'super_admin', next: 'admin', superCount: 2 }),
  'super admin은 최소 2명이어야 합니다')
eq('셋이면 내릴 수 있다',
  RL.roleChangeBlocked({ me: SUPER, current: 'super_admin', next: 'admin', superCount: 3 }), null)
eq('같은 값으로 두는 것은 막지 않는다',
  RL.roleChangeBlocked({ me: SUPER, current: 'super_admin', next: 'super_admin', superCount: 2 }), null)
eq('최소 인원', RL.MIN_SUPER_ADMINS, 2)
eq('말은 한 곳에서', RL.MIN_SUPER_ADMIN_MESSAGE, 'super admin은 최소 2명이어야 합니다')
ok('표도 같은 말로 막는다', SQL.includes('super admin은 최소 2명이어야 합니다')
  && /create trigger engineers_min_super_admins/.test(SQL) && /before delete on public\.engineers/.test(SQL))
ok('라우트도 다시 판정한다', /canEditRole\(me \?\? caller\)/.test(ROUTE) && /roleChangeBlocked\(/.test(ROUTE))
ok('화면의 세그먼트도 그 규칙을 쓴다', ADMIN.includes('roleChangeBlocked({') && ADMIN.includes('canEditRole(currentEngineer)'))

console.log('\n── ④ 범위 — admin 은 제 사업부만 ──')
ok('super admin 은 둘 다', RL.canSeeDivision(SUPER, '계측') && RL.canSeeDivision(SUPER, '반도체'))
ok('admin 은 제 사업부만', RL.canSeeDivision(ADMIN_U, '반도체') && !RL.canSeeDivision(ADMIN_U, '계측'))
ok('member 는 아무것도', !RL.canSeeDivision(MEMBER, '계측'))
eq('건사하는 사업부', [RL.adminDivision(ADMIN_U), RL.adminDivision(SUPER), RL.adminDivision(MEMBER)], ['반도체', null, null])
ok('직원 표가 그 범위로 거른다', /roleOf\(currentEngineer\) === 'admin' \? divisionOfTeam\(currentEngineer\?\.teams\) : null/.test(ADMIN))
// 관리 메뉴는 역할로도 열린다 — admin 은 **관리만**이고 다른 메뉴는 팀 체크를 따른다.
ok('admin 에게 관리 메뉴가 열린다', P.canViewMenu({ role: 'admin', perm: { menus: new Set() } }, 'admin'))
ok('그 밖의 메뉴는 팀을 따른다', !P.canViewMenu({ role: 'admin', perm: { menus: new Set() } }, 'quote'))
ok('super admin 은 전부', P.canViewMenu({ role: 'super_admin', perm: { menus: new Set() } }, 'quote'))
ok('member 는 팀 체크만', !P.canViewMenu({ role: 'member', perm: { menus: new Set() } }, 'admin'))

console.log('\n── ④-ⓑ 사업부 뜻의 PSG 는 남지 않았다 ──')
/**
 * PSG 는 이제 **팀 이름**으로만 쓴다(id 53). 사업부 코드로 쓰인 자리가 남아 있으면
 * 코드와 자료가 어긋난다 — 그 글자를 **코드 자리에서** 찾는다.
 */
const CODE_FILES = ['lib/division.ts', 'lib/roles.ts', 'app/admin/page.tsx', 'app/api/team/route.ts', 'db/teams_division_roles_20261201.sql']
const psgAsCode = []
for (const f of CODE_FILES) {
  for (const line of read(f).split(/\r?\n/)) {
    // 주석은 뺀다 — **바꿨다는 기록**까지 지울 까닭은 없다.
    if (/^\s*(\/\/|\*|--|\/\*)/.test(line)) continue
    if (!/'PSG'|"PSG"|division in \(.*PSG/.test(line)) continue
    psgAsCode.push(`${f} :: ${line.trim().slice(0, 70)}`)
  }
}
eq('사업부 뜻의 PSG 0건', psgAsCode, [])

console.log('\n── ⑤ 창·표 ──')
ok('권한 창은 1200', /width=\{1200\}/.test(ADMIN))
ok('스크롤 없이 — 가로 3~4열', /repeat\(auto-fit, minmax\(240px, 1fr\)\)/.test(ADMIN))
ok('묶음 머리의 「전체」는 그대로', ADMIN.includes('전체'))
ok('「항상」 한 줄', ADMIN.includes('홈 · 명함첩 · 내 설정은 체크와 상관없이 늘 보입니다'))
ok('전환 가능 설명이 바뀌었다', ADMIN.includes('두 사업부 메뉴 모두 보임(임원용)'))
/**
 * **탭 넷** — 전체 · 전사 · 계측(MEA) · 반도체(SEM), 이 순서(2026-12-02 긴급).
 *
 * 전사 탭이 super admin 에게 보이지 않았다. 판정이 아니라 **자료**가 문제였다 — 화면이
 * 본인을 제 모양으로 옮길 때 role 칸을 빠뜨려 roleOf 가 옛 깃발로 떨어졌다. 그래서
 * 여기서는 **깃발이 member 인 가짜 사람**으로 넷이 서는지 본다(깃발로는 절대 못 선다).
 */
const SUPER_FLAGLESS = { engineer_id: 9, role: 'super_admin', permission_level: 'member' }
const ADMIN_MEA = { engineer_id: 10, role: 'admin', permission_level: 'member' }
eq('깃발이 member 여도 탭 넷 · 이 순서',
  RL.divisionTabsFor(SUPER_FLAGLESS),
  [null, 'ALL', '계측', '반도체'])
eq('admin 은 전체와 제 사업부 둘만', RL.divisionTabsFor(ADMIN_MEA, '계측'), [null, '계측'])
eq('member 는 전사를 못 본다', RL.divisionTabsFor({ role: 'member' }), [null, '계측', '반도체'])
// 전체는 **나머지 셋의 합**이다 — 세는 바탕이 하나라야 맞는다.
{
  const rows = [{ k: 'ALL' }, { k: 'ALL' }, { k: '계측' }, { k: '반도체' }, { k: '반도체' }, { k: '반도체' }]
  const c = D.tabCounts(rows, r => r.k)
  eq('전체 = 전사+계측+반도체',
    [c.get(null), c.get('ALL'), c.get('계측'), c.get('반도체')],
    [6, 2, 1, 3])
  eq('전체는 셋의 합과 같다', c.get(null), c.get('ALL') + c.get('계측') + c.get('반도체'))
  eq('빈 목록도 0 넷', [...D.tabCounts([], () => '계측').values()], [0, 0, 0, 0])
}
// 화면이 그 둘을 쓴다 — 탭 목록도, 탭 건수도.
ok('화면이 공용 부품을 쓴다',
  /divisionTabsFor\(currentEngineer, myAdminDivision\)/.test(ADMIN)
  && ADMIN.includes('{divisionTabs.map(d => {')
  // 2026-12-02 — 건수의 바탕이 engBase 에서 **engWorking**(퇴사자를 뺀 것)으로 바뀌었다.
  && /tabCounts\(engWorking, e => divisionKeyOfTeam\(e\.teams\)\)/.test(ADMIN)
  && /tabCounts\(visibleTeams, t => divisionKeyOfTeam\(t\.name\)\)/.test(ADMIN))
// 판정은 **한 곳**이다 — 옛 깃발을 직접 보는 자리가 이 화면에 남아 있지 않다.
ok('화면에 isSuperAdmin 호출이 없다', !/isSuperAdmin\(/.test(ADMIN) && /const isSuper = isSuperRole\(currentEngineer\)/.test(ADMIN))
// 팀 드롭다운은 「전사 · 임원」처럼 사업부 접두를 달고 admin 범위로 걸러진다.
ok('팀 드롭다운에 사업부 접두',
  /label: `\$\{divisionTabOfTeam\(t\.name\)\} · \$\{t\.name\}`/.test(ADMIN)
  && ADMIN.includes('<option key={t.name} value={t.name}>{t.label}</option>')
  && /visibleTeams\.map\(t => \(\{ name: t\.name/.test(ADMIN))
// 2026-12-04(낮 6부) — 칩 개수(TEAM_CHIP_MAX)는 옆 모듈로 **옮겨 갔다**(자리만 바뀌었다).
ok('팀 표에 사업부·인원·메뉴 칩', ADMIN.includes('>사업부</span>') && ADMIN.includes('>인원</span>')
  && ADMIN.includes('>보이는 메뉴</span>')
  && /export const TEAM_CHIP_MAX = 5/.test(read('app/admin/adminShared.ts')))
ok('삭제는 인원 0일 때만', /disabled=\{deletingTeam === team\.id \|\| headcount > 0\}/.test(ADMIN))
ok('직원 표에 역할 칩·상태', ADMIN.includes('roleLabel(role, divisionOfTeam(eng.teams))')
  && ADMIN.includes("eng.resigned_date ? '비활성' : eng.email ? '활성' : '초대 대기'"))
ok('역할 칩 색 셋', Object.keys(RL.ROLE_CHIP).length === 3)
ok('「비활성」은 창 왼쪽', /비활성<\/button>/.test(ADMIN))
// 메뉴 열여섯·묶음·「실적 집계 대상」은 **그대로**다.
// 2026-12-02 — 명함이 전원 공개가 되어 체크 대상에서 하나 빠졌다(16 → 15).
eq('고를 수 있는 메뉴 수', M.checkableGroups().reduce((n, g) => n + g.items.length, 0), 15)
ok('실적 집계 대상은 그대로', ADMIN.includes('실적 집계 대상'))

console.log('\n── ⑦ 퇴사 (2026-12-02) ──')
/**
 * ── 무엇을 두었나 ───────────────────────────────────────────────────────
 *   퇴사 = `resigned_date`(비활성 판정 — 코드 전체가 이미 그것을 본다) +
 *   `left_at`(**처리 시각**, db/engineers_left_20261202.sql 미적용).
 *
 *   ⚠ `is_active` 칸을 새로 만들지 않았다 — 이 표의 비활성 표식이 이미 resigned_date 라,
 *     깃발을 하나 더 두면 셋이 어긋난다(그 까닭은 SQL 머리말에 적어 두었다).
 *
 *   직원 관리는 **기본으로 퇴사자를 뺀다**. 탭 줄 오른쪽의 「퇴사자 N명 보기」로 켜면
 *   취소선 + 「퇴사」 칩으로 서고, **탭 건수에는 들지 않는다**.
 */
// ─ 「퇴사」 단추와 묻는 말 ─
ok('「비활성」 옆에 「퇴사」가 있다', ADMIN.includes('>퇴사</button>') && ADMIN.includes('>비활성</button>'))
ok('묻는 말이 지시 그대로다',
  ADMIN.includes('퇴사 처리합니다. 로그인이 막히고 목록에서 숨겨집니다. 기록은 남습니다.'))
ok('공용 확인창을 쓴다(alert 아님)', /await confirmDialog\(\{/.test(ADMIN) && !/\balert\(/.test(ADMIN))
// 이미 나간 사람에게는 그 단추를 세우지 않는다(두 번 할 일이 아니다).
ok('이미 나간 사람에게는 없다', /\{!editEngineer\.resigned_date && \(/.test(ADMIN))
// 퇴사 = 오늘 날짜로. 로그인 계정은 지우지 않는다.
ok('오늘로 처리한다', /resigned_date: todayKST\(\)/.test(ADMIN))
ok('로그인 계정을 지우지 않는다', !/auth\.admin\.deleteUser/.test(ADMIN))

// ─ 라우트 — 시각까지 남긴다 ─
{
  const UP = read('app/api/update-engineer/route.ts')
  ok('퇴사하면 시각을 남긴다', /updateData\.left_at = new Date\(\)\.toISOString\(\)/.test(UP))
  // 복직하면 **둘 다** 비운다 — 어긋난 줄을 남기지 않는다.
  ok('복직하면 시각도 비운다', /updateData\.resigned_date = null[\s\S]{0,200}updateData\.left_at = null/.test(UP))
  // 칸이 아직 없으면 그 칸만 빼고 쓴다 — 퇴사 처리 자체는 되어야 한다.
  ok('칸이 없으면 빼고 쓴다', /'left_at' in updateData/.test(UP) && /const \{ left_at: _dropped, \.\.\.rest \} = updateData/.test(UP))
}

// ─ 목록 — 기본은 지금 일하는 사람 ─
ok('기본은 퇴사자를 뺀다', /const engWorking = useMemo\(\(\) => engBase\.filter\(e => !e\.resigned_date\)/.test(ADMIN))
ok('토글이 탭 줄에 선다', /퇴사자 \$\{resignedCount\}명/.test(ADMIN) && /setShowResigned\(v => !v\)/.test(ADMIN))
// 건수는 지금 일하는 사람으로 센다 — 나간 사람을 더하면 「몇 명인가」가 틀어진다.
ok('건수에는 퇴사자가 들지 않는다', /tabCounts\(engWorking, e => divisionKeyOfTeam\(e\.teams\)\)/.test(ADMIN))
ok('켜면 취소선 + 「퇴사」 칩', /textDecoration: eng\.resigned_date \? 'line-through' : 'none'/.test(ADMIN)
  && /}}>퇴사<\/span>/.test(ADMIN))
// 팀 인원도 나간 사람을 세지 않는다(2026-12-01부터 그랬다 — 그대로 둔다).
ok('팀 인원도 뺀다', /for \(const e of engineers\) \{[\s\S]{0,80}if \(e\.resigned_date\) continue/.test(ADMIN))

// ─ 고를 수 있는 사람 — 한 함수에서 ─
{
  const E = load(path.join(ROOT, 'lib/appData/engineers.ts'))
  eq('퇴사자를 뺀다',
    E.pickableEngineers([{ engineer_id: 1 }, { engineer_id: 2, resigned_date: '2026-01-01' }]).map(x => x.engineer_id),
    [1])
  eq('빈 글자는 재직이다', E.pickableEngineers([{ engineer_id: 3, resigned_date: '' }]).map(x => x.engineer_id), [3])
  ok('포캐스트가 그 함수를 쓴다', /pickableEngineers\(allEngineers\)/.test(read('app/pipeline/page.tsx')))
}
// 옛 기록의 이름 뒤에는 「(퇴사)」를 적는다 — 이름을 지우지 않는다.
{
  const A = load(path.join(ROOT, 'lib/timelineAuthor.ts'))
  eq('꼬리표', A.RESIGNED_SUFFIX, '(퇴사)')
  eq('퇴사자면 붙는다', A.withResigned('홍길동 책임', true), '홍길동 책임 (퇴사)')
  eq('재직자면 그대로', A.withResigned('홍길동 책임', false), '홍길동 책임')
  eq('이름이 없으면 빈 글자', A.withResigned('', true), '')
  ok('활동 이력이 그것을 쓴다', /withResigned\(personLabelOf\(found\)/.test(read('components/customer/ActivityTimeline.tsx')))
}

// ─ SQL 둘 ─
{
  const LEFT = read('db/engineers_left_20261202.sql')
  ok('칸 하나를 더한다', /add column if not exists left_at timestamptz/.test(LEFT))
  ok('[0단계] 로 지금 비활성자를 먼저 본다', /\[0단계\]/.test(LEFT) && /where resigned_date is not null/.test(LEFT))
  // Kevin 이 채울 줄 — **값이 비어 있다**(우리가 시각을 짐작해 넣지 않는다).
  ok('채울 줄이 비어 있다', /update public\.engineers set left_at = '' where engineer_id = ;/.test(LEFT))
  ok('스키마를 깨운다', /notify pgrst, 'reload schema'/.test(LEFT))
  ok('is_active 를 만들지 않는다는 것을 적어 두었다', /is_active` 를 새로 만들지 않았다/.test(LEFT))

  const DEL = read('db/delete_test_engineer_20261202.sql')
  // 번호로 박는다 — ilike 로 걸면 소문자 e2e 사원까지 걸린다.
  ok('번호로 박는다', /engineer_id = 227/.test(DEL))
  ok('ilike 를 쓰지 않는다', !/^\s*[^-\s].*ilike/im.test(DEL.split(/\r?\n/).filter(l => !/^\s*--/.test(l)).join('\n')))
  ok('대소문자를 가려 한 번 더 본다', /email = 'E2E@accretechkorea\.com'/.test(DEL))
  ok('남길 줄도 적어 두었다', /engineer_id = 226/.test(DEL))
  // FK 전수를 [0단계] 에서 본다 · 표마다 건수.
  ok('[0단계] 에 FK 전수가 있다', /pg_constraint/.test(DEL) && /confrelid = 'public\.engineers'::regclass/.test(DEL))
  ok('표마다 건수를 센다', /union all select 'quotes'/.test(DEL))
  // 한 트랜잭션 · 자식 → 본 줄. 그리고 **주석으로 묶여 있다**(실행 금지).
  ok('한 트랜잭션이다', /begin;[\s\S]*delete from public\.engineers where engineer_id = 227;[\s\S]*commit;/.test(DEL))
  ok('실행 금지로 묶여 있다', /실행 금지/.test(DEL) && /^\/\*$/m.test(DEL) && /^\*\/$/m.test(DEL))
  ok('auth 계정은 대시보드에서 지운다고 적어 두었다', /Authentication → Users/.test(DEL))
  ok('APPLIED.md 에 둘 다 적어 두었다',
    /engineers_left_20261202\.sql/.test(read('db/APPLIED.md')) && /delete_test_engineer_20261202\.sql/.test(read('db/APPLIED.md')))
}

console.log('\n── ⑧ 라우트의 관리자 문 — role 우선 (2026-12-02) ──')
/**
 * ── 무엇이 틀렸었나 ───────────────────────────────────────────────────
 *   `loadCaller({ kind: 'superadmin' })` 는 **옛 깃발만** 보는 isSuperAdmin 이 지켰다.
 *   역할 칸이 생긴 뒤로는 깃발이 비어도 super admin 일 수 있어서, role 만 있는 사람이
 *   **화면은 열리는데 저장이 403** 이 되는 모양이 생긴다. 라우트 21곳이 그 문을 쓴다.
 *
 * ── 지금 지키는 것 ───────────────────────────────────────────────────
 *   문은 **한 곳**(lib/roles.ts 의 isSuperAdminGate)이고 규칙은 「role 이 있으면 role 로,
 *   없으면 옛 깃발로」다. roleOf 를 그대로 쓸 수 없는 까닭: 그쪽은 옛 깃발 superadmin 을
 *   **admin 으로** 접으므로(아무도 권한을 더 얻지 않는 쪽), 그 규칙을 문에 쓰면 role 칸을
 *   채우기 전까지 **지금 들어오는 사람들이 전부 막힌다**.
 *   그리고 라우트에 `permission_level` 을 직접 견주는 자리가 **0건**이어야 한다.
 */
eq('role 이 super_admin 이면 통과', RL.isSuperAdminGate({ engineer_id: 1, role: 'super_admin' }), true)
// role 이 있으면 **그것이 이긴다** — 깃발이 superadmin 이어도 admin 은 막힌다.
eq('role 이 admin 이면 막는다', RL.isSuperAdminGate({ engineer_id: 1, role: 'admin', permission_level: 'superadmin' }), false)
eq('role 이 member 면 막는다', RL.isSuperAdminGate({ engineer_id: 1, role: 'member', permission_level: 'superadmin' }), false)
// role 칸을 채우기 전 — 옛 깃발이 문을 연다(지금 들어오는 사람들이다).
eq('role 이 없으면 옛 깃발로', RL.isSuperAdminGate({ engineer_id: 1, permission_level: 'superadmin' }), true)
eq('빈 글자도 없는 것으로 본다', RL.isSuperAdminGate({ engineer_id: 1, role: '', permission_level: 'superadmin' }), true)
eq('깃발이 admin 이면 막는다', RL.isSuperAdminGate({ engineer_id: 1, permission_level: 'admin' }), false)
eq('아무도 아니면 막는다', RL.isSuperAdminGate(null), false)

// 라우트 문이 그 함수를 지난다 — 21곳이 한 줄을 공유한다.
{
  const CALLER = read('lib/apiCaller.ts')
  ok('문이 그 함수를 본다', /case 'superadmin': return isSuperAdminGate\(caller\)/.test(CALLER))
  ok('옛 깃발 판정을 직접 부르지 않는다', !/isSuperAdmin\(caller\)/.test(CALLER))
  // 본인이거나 관리자인가 — 같은 문을 쓴다(수정·삭제 권한의 가장 흔한 모양).
  ok('본인·관리자 판정도 같은 문', /isOwner\(row, caller\) \|\| isSuperAdminGate\(caller\)/.test(CALLER))
}

// **라우트에 permission_level 직접 비교 0건** — 역할 칸이 생긴 뒤로 그 비교는 틀린다.
{
  const dir = path.join(ROOT, 'app/api')
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (
    e.isDirectory() ? walk(path.join(d, e.name))
      : /\.ts$/.test(e.name) ? [path.join(d, e.name)] : []
  ))
  const hits = []
  for (const f of walk(dir)) {
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/)
    lines.forEach((l, i) => {
      // 주석은 뺀다 — 바꿨다는 기록까지 지울 까닭은 없다.
      if (/^\s*(\/\/|\*|\/\*)/.test(l)) return
      // 글자를 견주는 자리만 본다(조회 열 목록·타입 선언은 아니다).
      // 「그 칸을 보냈나」(!== undefined)는 글자 비교가 아니다 — 그 자리는 뺀다.
      if (/permission_level\s*!==\s*undefined/.test(l)) return
      if (!/permission_level\s*(===|!==)|\.eq\(\s*'permission_level'/.test(l)) return
      hits.push(`${path.relative(ROOT, f).replace(/\\/g, '/')}:${i + 1}`)
    })
  }
  eq('라우트에 permission_level 직접 비교 0건', hits, [])
}

console.log('\n── admin 은 제 사업부 전체를 본다 (2026-12-02) ──')
/**
 * ── 무엇이 잘못돼 있었나 ───────────────────────────────────────────────
 *   역할이 셋인데(member·admin·super_admin) admin 이 보는 범위는 여전히 **소속 팀**이
 *   정했다. 사업부를 건사하라고 준 자리인데, 제 사업부 화면을 보려면 「내 팀 체크를
 *   켜 달라」고 부탁해야 했고 팀을 옮기면 보던 것이 사라졌다.
 *
 * ── 지금 지키는 것 ─────────────────────────────────────────────────────
 *   admin   제 사업부 메뉴 **전부** + 관리 묶음. 팀 체크와 무관하다.
 *           **다른 사업부 메뉴는 한 칸도** 열리지 않는다.
 *   member  지금 규칙 그대로 — 소속 팀이 켜 둔 메뉴만.
 *   명함    **예외** — admin 도 제 것만 본다(아래 마지막 줄).
 */
// 권한 판정은 위(50줄)에서 이미 들여왔다 — 메뉴 목록만 더 받는다.
const MP = load(path.join(ROOT, 'lib/menuPerms.ts'))
{
  // 팀 체크가 **하나도 없는** 사람들 — 역할만으로 무엇이 열리는지 본다.
  const bare = (over) => ({
    menus: new Set(), division: '계측', inSalesStats: false, canSwitchDivision: false, ...over,
  })
  const meaAdmin = { role: 'admin', perm: bare({ division: '계측', divisionRaw: 'MEA' }) }
  const semAdmin = { role: 'admin', perm: bare({ division: '반도체', divisionRaw: 'SEM' }) }
  const member = { role: 'member', perm: bare({ division: '계측', divisionRaw: 'MEA' }) }
  const superAdmin = { role: 'super_admin', perm: null }
  const allAdmin = { role: 'admin', perm: bare({ division: '계측', divisionRaw: 'ALL' }) }

  const keysOf = (d) => MP.MENU_PERMS.filter(m => MP.menuDivision(m) === d).map(m => m.key)
  const MEA_KEYS = keysOf('계측')
  const SEM_KEYS = keysOf('반도체')
  const COMMON_KEYS = keysOf('공통')

  // ── 사업부 판정 ──
  eq('MEA 팀 admin → 계측', P.adminDivisionOf(meaAdmin), '계측')
  eq('SEM 팀 admin → 반도체', P.adminDivisionOf(semAdmin), '반도체')
  eq('member 는 사업부를 건사하지 않는다', P.adminDivisionOf(member), null)
  eq('super_admin 은 한쪽이 아니다', P.adminDivisionOf(superAdmin), null)
  eq('전사(ALL) 팀에는 admin 을 두지 않는다', P.adminDivisionOf(allAdmin), null)

  // ── 메뉴 ──
  const blocked = (u, keys) => keys.filter(k => !P.canViewMenu(u, k))
  const opened = (u, keys) => keys.filter(k => P.canViewMenu(u, k))
  eq('계측 admin — 계측 메뉴가 전부 열린다', blocked(meaAdmin, MEA_KEYS), [])
  eq('계측 admin — 반도체 메뉴는 0건', opened(meaAdmin, SEM_KEYS), [])
  eq('반도체 admin — 반도체 메뉴가 전부 열린다', blocked(semAdmin, SEM_KEYS), [])
  eq('반도체 admin — 계측 메뉴는 관리 묶음뿐',
    opened(semAdmin, MEA_KEYS).filter(k => !['admin', 'sales'].includes(k)).filter(k => !MP.MENU_BY_KEY[k]?.public), [])
  eq('공통 메뉴는 둘 다 열린다', [blocked(meaAdmin, COMMON_KEYS), blocked(semAdmin, COMMON_KEYS)], [[], []])
  // **관리 묶음**(관리·실적 현황)은 사업부를 타지 않는다 — 반도체 admin 도 제 실적을 본다.
  eq('관리 묶음은 사업부를 타지 않는다',
    ['admin', 'sales'].map(k => [P.canViewMenu(meaAdmin, k), P.canViewMenu(semAdmin, k)]),
    [[true, true], [true, true]])
  // member 는 **팀 체크만** — 체크가 없으면 공개 메뉴 말고는 아무것도 열리지 않는다.
  eq('member — 팀 체크가 없으면 계측 메뉴 0건',
    opened(member, MEA_KEYS).filter(k => !MP.MENU_BY_KEY[k]?.public), [])
  ok('member — 팀이 켜 준 것은 열린다',
    P.canViewMenu({ role: 'member', perm: bare({ menus: new Set(['quote']) }) }, 'quote'))
  // 전사(ALL) 팀 admin 은 **팀 체크로 떨어진다**(사업부가 없으므로) — 관리 묶음만 열린다.
  eq('전사 팀 admin — 관리 묶음만',
    [P.canViewMenu(allAdmin, 'admin'), P.canViewMenu(allAdmin, 'quote')], [true, false])

  // ── 영역 판정도 같은 답이다(메뉴만 열고 영역을 막으면 들어가서 걸린다) ──
  eq('계측 admin 은 고객사·견적 영역이 열린다',
    [P.canViewCustomers(meaAdmin), P.canViewQuote(meaAdmin), P.canViewAdmin(meaAdmin)], [true, true, true])
  eq('member 는 그대로 닫혀 있다',
    [P.canViewCustomers(member), P.canViewQuote(member)], [false, false])

  // ── 보는 범위 ──
  eq('범위 셋', [P.getViewScope(superAdmin), P.getViewScope(meaAdmin), P.getViewScope(member)],
    ['all', 'division', 'self'])
  eq('로딩 중(미확정)은 본인만', P.getViewScope(null), 'self')

  // ── 명함은 **예외** ──
  //   admin 도 제 명함만 본다. 그 판정은 범위 함수를 보지 않고 **주인**을 본다.
  {
    const B = load(path.join(ROOT, 'lib/businessCardBulk.ts'))
    const card = { card_id: 1, owner_engineer_id: 9, engineer_id: 9 }
    const admin9 = { ...meaAdmin, engineer_id: 1 }
    ok('admin 은 남의 명함을 못 본다', !B.canSeeCard(admin9, card))
    ok('super_admin 은 전부 본다', B.canSeeCard({ role: 'super_admin', engineer_id: 1 }, card))
    ok('주인은 제 것을 본다', B.canSeeCard({ role: 'member', engineer_id: 9 }, card))
    ok('명함은 범위 함수를 쓰지 않는다', !/getViewScope/.test(read('lib/businessCardBulk.ts')))
  }
}

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
