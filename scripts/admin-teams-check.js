// 팀·직원 관리 — **사업부 분리 · 역할 세 단계** (2026-12-01)
//
//   node scripts/admin-teams-check.js
//
// 지키는 약속
//   ① 사업부 — 팀은 MEA(계측)·PSG(반도체) 둘 중 하나에 속한다. 코드와 이름을 **둘 다** 읽는다.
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
eq('코드 둘', [D.DIVISION_CODE['계측'], D.DIVISION_CODE['반도체']], ['MEA', 'PSG'])
eq('코드를 되읽는다', [D.divisionOfCode('MEA'), D.divisionOfCode('PSG'), D.divisionOfCode('XX')], ['계측', '반도체', null])
// 옮기는 동안에는 두 벌이 섞여 있다 — 둘 다 받아야 화면이 멈추지 않는다.
eq('이름도 코드도 읽는다',
  [D.toDivision('계측'), D.toDivision('MEA'), D.toDivision('반도체'), D.toDivision('PSG'), D.toDivision('')],
  ['계측', '계측', '반도체', '반도체', '계측'])
eq('탭 글자', [D.DIVISION_TAB['계측'], D.DIVISION_TAB['반도체']], ['계측(MEA)', 'PSG'])
ok('SQL 이 CHECK 를 건다', /check \(division in \('MEA','PSG'\)\)/.test(SQL))
// ⚠ 팀마다의 값은 **사람이 채운다** — 짐작으로 넣어 두지 않는다.
ok('팀 줄은 비워 두었다', (SQL.match(/set division = ''\s+where id = \d+;/g) ?? []).length >= 16)
ok('짐작은 주석으로만', /짐작 MEA/.test(SQL) && /짐작 PSG/.test(SQL))
ok('팀 추가는 코드로 쓰고 안 되면 이름으로', /DIVISION_CODE\[d\]/.test(TEAM_ROUTE) && /isDivisionCheck/.test(TEAM_ROUTE))

console.log('\n── ② 사업부별 메뉴 ──')
const semi = M.checkableGroups('반도체').flatMap(g => g.items.map(i => i.key))
const gyechuk = M.checkableGroups('계측').flatMap(g => g.items.map(i => i.key))
ok('반도체 창에 접촉 보고서가 있다', semi.includes('contact_semi'))
ok('계측 창에는 없다', !gyechuk.includes('contact_semi'))
ok('계측 창에 포캐스트가 있다', gyechuk.includes('pipeline'))
ok('반도체 창에는 없다', !semi.includes('pipeline'))
ok('화면이 팀 사업부로 거른다', ADMIN.includes('permCheckboxes(permEditKeys, setPermEditKeys, permDivision(permEditTeam))'))
ok('새 팀 폼도 고른 사업부로', ADMIN.includes('permCheckboxes(newTeamPerm, setNewTeamPerm, newTeamDivision)'))

console.log('\n── ③ 역할 ──')
const MEMBER = { engineer_id: 5, role: 'member' }
const ADMIN_U = { engineer_id: 6, role: 'admin', perm: { division: '반도체' } }
const SUPER = { engineer_id: 1, role: 'super_admin' }
eq('세 단계', [RL.roleOf(MEMBER), RL.roleOf(ADMIN_U), RL.roleOf(SUPER)], ['member', 'admin', 'super_admin'])
// 칸이 아직 없으면 옛 값으로 — superadmin 이던 사람은 **admin** 이다(아무도 권한을 더 얻지 않는다).
eq('칸이 없으면 옛 값', RL.roleOf({ permission_level: 'superadmin' }), 'admin')
eq('그 밖은 member', RL.roleOf({ permission_level: 'member' }), 'member')
ok('판정은 한 곳이다', /return rawRole\(/.test(read('lib/roles.ts')) && /export function rawRole/.test(read('lib/permissions.ts')))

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

console.log('\n── ⑤ 창·표 ──')
ok('권한 창은 1200', /width=\{1200\}/.test(ADMIN))
ok('스크롤 없이 — 가로 3~4열', /repeat\(auto-fit, minmax\(240px, 1fr\)\)/.test(ADMIN))
ok('묶음 머리의 「전체」는 그대로', ADMIN.includes('전체'))
ok('「항상」 한 줄', ADMIN.includes('홈 · 명함첩 · 내 설정은 체크와 상관없이 늘 보입니다'))
ok('전환 가능 설명이 바뀌었다', ADMIN.includes('두 사업부 메뉴 모두 보임(임원용)'))
ok('팀 표에 사업부·인원·메뉴 칩', ADMIN.includes('>사업부</span>') && ADMIN.includes('>인원</span>')
  && ADMIN.includes('>보이는 메뉴</span>') && /const TEAM_CHIP_MAX = 5/.test(ADMIN))
ok('삭제는 인원 0일 때만', /disabled=\{deletingTeam === team\.id \|\| headcount > 0\}/.test(ADMIN))
ok('직원 표에 역할 칩·상태', ADMIN.includes('roleLabel(role, divisionOfTeam(eng.teams))')
  && ADMIN.includes("eng.resigned_date ? '비활성' : eng.email ? '활성' : '초대 대기'"))
ok('역할 칩 색 셋', Object.keys(RL.ROLE_CHIP).length === 3)
ok('「비활성」은 창 왼쪽', /비활성<\/button>/.test(ADMIN))
// 메뉴 열여섯·묶음·「실적 집계 대상」은 **그대로**다.
eq('고를 수 있는 메뉴 수', M.checkableGroups().reduce((n, g) => n + g.items.length, 0), 16)
ok('실적 집계 대상은 그대로', ADMIN.includes('실적 집계 대상'))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
