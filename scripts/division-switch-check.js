// 사업부 전환 권한은 **팀**이 가진다 (2026-11-23).
//
//   node scripts/division-switch-check.js
//
// 지키는 약속
//   ① 판정은 **함수 하나**(lib/division.ts canSwitchDivision)다 —
//      슈퍼관리자면 참, 아니면 소속 팀의 teams.can_switch_division.
//      can_switch_division 을 **직접 읽어 판정하는 자리**가 그 함수 밖에 없어야 한다
//      (칸을 저장·표시하는 자리 — 팀 관리 화면·팀 라우트·팀 로더 — 는 판정이 아니다).
//   ② 사람 칸(engineers.can_switch_division)은 **어느 조회의 열 목록에도 없다** — 코드가 읽지 않는다.
//   ③ 전환 가능 팀은 어느 사업부에 있든 관리·실적 메뉴를 본다(사이드바의 「관리」 묶음 예외).
//   ④ 팀 추가·수정·삭제는 service role 라우트에서만. 화면은 teams 에 직접 쓰지 않는다.
//   ⑤ 칸이 없는 DB 에서는 저장이 503 으로 **무엇을 돌려야 하는지** 말해 준다.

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

const D = load(path.join(ROOT, 'lib/division.ts'))
const M = load(path.join(ROOT, 'lib/menuPerms.ts'))

let fails = 0
const eq = (name, got, want) => {
  const good = JSON.stringify(got) === JSON.stringify(want)
  if (!good) fails++
  console.log(`${good ? 'OK  ' : 'FAIL'} ${name}`)
  if (!good) console.log(`       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
}
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const team = (over) => ({ menus: new Set(), division: '계측', inSalesStats: false, canSwitchDivision: false, ...over })

console.log('\n── ① 판정은 함수 하나다 ──')
// 슈퍼관리자 — 팀과 무관하게 참 (2026-11-23). 전사를 보려고 팀을 옮겨 앉던 일을 없앴다.
ok('슈퍼관리자는 팀이 꺼져 있어도 참',
  D.canSwitchDivision({ permission_level: 'superadmin', perm: team() }))
ok('슈퍼관리자는 팀이 없어도 참',
  D.canSwitchDivision({ permission_level: 'superadmin', perm: null }))
// 그 밖에는 팀이 정한다.
ok('전환 가능 팀이면 참', D.canSwitchDivision({ permission_level: 'member', perm: team({ canSwitchDivision: true }) }))
ok('꺼진 팀의 일반 사용자는 거짓',
  D.canSwitchDivision({ permission_level: 'member', perm: team() }) === false)
ok('꺼진 팀의 admin(슈퍼 아님)도 거짓',
  D.canSwitchDivision({ permission_level: 'admin', perm: team() }) === false)
ok('팀이 없는 일반 사용자는 거짓',
  D.canSwitchDivision({ permission_level: 'member', perm: null }) === false)
ok('아무도 아니면 거짓', D.canSwitchDivision(null) === false)
ok('사람 칸(engineers.can_switch_division)은 여전히 보지 않는다',
  D.canSwitchDivision({ permission_level: 'member', can_switch_division: true, perm: team() }) === false)

const DIV_SRC = read('lib/division.ts')
ok('판정 함수에 슈퍼관리자 분기가 있다',
  /export function canSwitchDivision[\s\S]{0,200}isSuperAdmin\(u\)/.test(DIV_SRC))
ok('등급 판정은 공용 헬퍼로만 — 이름을 코드에 적지 않는다',
  /import \{[^}]*isSuperAdmin[^}]*\} from '\.\/permissions'/.test(DIV_SRC)
  && !/'superadmin'/.test(DIV_SRC)
  && !/권재원|이상철/.test(DIV_SRC.split('\n').filter(l => !/^\s*(\*|\/\/)/.test(l)).join('\n')))
ok('그 밖에는 팀 값을 본다(글자 검사)',
  /return u\?\.perm\?\.canSwitchDivision === true/.test(DIV_SRC))
ok('lib/division.ts 는 사람 칸 이름을 더 쓰지 않는다', !/u\.can_switch_division/.test(DIV_SRC))

// ── 판정하는 자리는 전부 이 함수를 지난다 ──
// can_switch_division 을 직접 읽어도 되는 곳은 **칸을 저장·표시하는 세 자리**뿐이다.
console.log('\n── ①-2 can_switch_division 직접 참조 ──')
const ALLOWED = new Set([
  'lib/division.ts',            // 열 목록(TEAM_PERM_COLUMNS)과 42703 판정
  'lib/teamPerms.ts',           // 칸 → TeamPerm.canSwitchDivision
  'lib/teamPermsServer.ts',     // 같은 일(서버)
  'lib/permissions.ts',         // TeamPerm 타입 주석
  'app/admin/page.tsx',         // 팀 관리 모달의 체크 하나(저장 화면)
  'app/api/team/route.ts',      // 그 저장을 받는 라우트
  // 2026-12-02 — 역할 라우트도 그 깃발을 본다. ALL 을 다 채우기 전까지는 깃발이
  //   「전사 팀」을 뜻하기 때문이다(전사 팀에는 admin 을 두지 않는다).
  'app/api/update-engineer/route.ts',
  // 2026-12-04 — **생성본**이다(npx supabase gen types). 모든 칸 이름이 들어 있다 —
  //   사람이 고치는 파일이 아니므로 이 규칙을 걸지 않는다.
  'lib/db.types.ts',
  // 2026-12-04(낮 6부) — 관리 화면의 `Team` 타입이 옆 모듈로 **옮겨 갔다**.
  //   그 타입이 칸을 들고 있다. 위 'app/admin/page.tsx' 와 같은 한 자리이고,
  //   판정이 아니라 **칸을 담는 꼴**이다.
  'app/admin/adminShared.ts',
])
const SKIP_DIR = new Set(['node_modules', '.next', '.next-perf', '.git', 'docs', 'db', 'scripts', 'ems-backup'])
const users = []
const walk = (d) => {
  for (const e of fs.readdirSync(path.join(ROOT, d || '.'), { withFileTypes: true })) {
    const rel = d ? `${d}/${e.name}` : e.name
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) walk(rel); continue }
    if (!/\.(ts|tsx)$/.test(e.name)) continue
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8')
    // 주석은 설명이다 — 코드 줄만 본다.
    const code = src.split(/\r?\n/).filter(l => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n')
    if (/can_switch_division/.test(code)) users.push(rel)
  }
}
walk('')
eq('함수 밖에서 칸을 읽는 자리', users.filter(f => !ALLOWED.has(f)), [])
console.log(`     칸을 다루는 자리 ${users.length}개 — ${users.join(' · ')}`)

console.log('\n── ② 사람 칸을 읽는 조회가 없다 ──')
for (const [label, file] of [
  ['호출자(lib/apiCaller.ts)', 'lib/apiCaller.ts'],
  ['본인(lib/appData/me.ts)', 'lib/appData/me.ts'],
  ['직원 목록(lib/appData/engineers.ts)', 'lib/appData/engineers.ts'],
  ['페이지 가드(hooks/usePageGuard.ts)', 'hooks/usePageGuard.ts'],
]) {
  const src = read(file)
  // 주석에서는 「옛 자리가 어디였는지」를 설명할 수 있다. 보는 것은 **열 목록 글자**와 **타입 칸**이다.
  const colLines = src.split(/\r?\n/).filter(l => /COLUMNS\s*=/.test(l))
  ok(`${label} 열 목록에 없다`, !colLines.some(l => l.includes('can_switch_division')))
  ok(`${label} 타입 칸에도 없다`, !/^\s*can_switch_division\??:/m.test(src))
}

console.log('\n── ③ 팀 조회는 그 칸을 읽되, 없어도 멈추지 않는다 ──')
// 없는 칸을 select 에 적으면 PostgREST 가 42703 으로 조회 전체를 거절한다 —
// 그러면 팀 권한 맵이 비어 **모든 직원의 메뉴가 사라진다**(superadmin 만 멀쩡해 보인다).
ok('열 목록 두 벌이 있다',
  D.TEAM_PERM_COLUMNS.endsWith('can_switch_division') &&
  !D.TEAM_PERM_COLUMNS_LEGACY.includes('can_switch_division'))
ok('옛 열 목록은 새 것에서 칸 하나만 뺀 것이다',
  D.TEAM_PERM_COLUMNS === `${D.TEAM_PERM_COLUMNS_LEGACY}, can_switch_division`)
eq('「칸이 없다」를 가려낸다', [
  D.isMissingSwitchColumn({ code: '42703' }),
  D.isMissingSwitchColumn({ code: 'PGRST204' }),
  D.isMissingSwitchColumn({ code: '42501', message: 'permission denied' }),
  D.isMissingSwitchColumn(null),
], [true, true, false, false])
for (const file of ['lib/teamPerms.ts', 'lib/teamPermsServer.ts']) {
  const src = read(file)
  ok(`${file} — 공용 열 목록을 쓴다`, src.includes('TEAM_PERM_COLUMNS'))
  ok(`${file} — 거절당하면 옛 열 목록으로 다시 읽는다`,
    src.includes('TEAM_PERM_COLUMNS_LEGACY') && src.includes('isMissingSwitchColumn'))
  ok(`${file} — TeamPerm 에 담는다`, /canSwitchDivision: t\.can_switch_division === true/.test(src))
}

console.log('\n── ④ 관리·실적은 사업부를 타지 않는다 ──')
// 「관리」 묶음은 사업부 표시가 없어 계측으로 읽힌다. 전환 가능 팀은 그 거르기를 건너뛴다.
const admin = { permission_level: 'superadmin', perm: team({ canSwitchDivision: true, division: '반도체' }) }
eq('거르지 않으면 두 메뉴가 다 보인다',
  M.visibleMenus('관리', admin).map(m => m.key), ['sales', 'admin'])
eq('반도체로 거르면 하나도 안 남는다(이것이 사라지던 까닭)',
  M.visibleMenus('관리', admin, '반도체').map(m => m.key), [])
const SIDEBAR = read('components/layout/Sidebar.tsx')
// 2026-12-02 — 그 예외를 **admin 에게도** 준다(반도체 admin 이 제 실적 현황을 못 봤다).
ok('사이드바가 「관리」 묶음만 예외로 둔다 — 전환 가능 팀과 admin',
  /\(canSwitch \|\| adminDivisionOf\(me\) !== null\) && group === '관리'/.test(SIDEBAR))
ok('그 밖의 묶음은 종전대로 사업부로 거른다',
  /visibleMenus\(group, engineer, currentDivision\)/.test(SIDEBAR))

console.log('\n── ⑤ 팀 쓰기는 라우트에서만 ──')
const ROUTE = read('app/api/team/route.ts')
const ADMIN = read('app/admin/page.tsx')
for (const m of ['POST', 'PATCH', 'DELETE']) {
  ok(`${m} 은 슈퍼관리자만`, new RegExp(`export async function ${m}[\\s\\S]{0,400}?loadCaller\\(\\{ kind: 'superadmin' \\}`).test(ROUTE))
}
ok('service role 로 쓴다', /const supabaseAdmin = adminClient\(\)/.test(ROUTE))
ok('지우기 전에 재직 인원을 센다', /is\('resigned_date', null\)/.test(ROUTE) && /재직 중인 직원이/.test(ROUTE))
ok('지울 때 권한 줄을 먼저 치운다', /from\('team_permissions'\)\.delete\(\)\.eq\('team_id', teamId\)/.test(ROUTE))
ok('순서는 서버가 정한다', /display_order: nextOrder/.test(ROUTE))
ok('바꾼 뒤 서버 캐시를 버린다', (ROUTE.match(/invalidateTeamPerms\(\)/g) ?? []).length >= 3)
ok('화면은 teams 에 직접 쓰지 않는다',
  !/from\('teams'\)\s*\.?\s*(insert|update|delete)/.test(ADMIN), '관리 화면에 teams 직접 쓰기가 남아 있다')
ok('화면은 /api/team 으로 보낸다', ADMIN.includes(`fetch('/api/team'`))

console.log('\n── ⑥ 칸이 없으면 무엇을 돌릴지 말해 준다 ──')
ok('503 과 파일 이름', /status: 503/.test(ROUTE) && ROUTE.includes('db/team_division_switch_20261123.sql'))
ok('판정은 공용 함수 하나다', ROUTE.includes('isMissingSwitchColumn'))

console.log('\n── ⑦ SQL ──')
const SQL = read('db/team_division_switch_20261123.sql')
ok('칸만 더한다', /add column if not exists can_switch_division boolean not null default false/.test(SQL))
ok('지우는 문장이 살아 있지 않다',
  !SQL.split(/\r?\n/).some(l => /^\s*(drop|truncate|delete)\s/i.test(l)))
ok('지금 쓰는 사람의 팀을 켠다', /update public\.teams t[\s\S]{0,200}can_switch_division = true/.test(SQL))
ok('스키마를 다시 읽힌다', /notify pgrst, 'reload schema'/.test(SQL))
ok('표 권한 회수는 주석이고 「라우트 배포 후 실행」이라 적혀 있다',
  SQL.includes('라우트 배포 후 실행') && /^--\s+revoke insert, delete on table public\.teams/m.test(SQL))

console.log('\n── ⑧ 사업부는 **소속 팀**에서 — 글자도 메뉴도 (2026-12-02) ──')
/**
 * ── 무엇이 틀렸었나 ───────────────────────────────────────────────────
 *   사이드바가 `teamPerm?.division ?? '계측'` 로 접었고, 메뉴도 사업부를 적지 않은 것을
 *   모두 계측으로 보았다(menuDivision 의 기본값). 그래서 반도체 팀 직원이 첫 로그인에
 *   「계측사업부」를 보고, 홈·알림·전자결재가 **계측 메뉴로 읽혀 사라졌다**.
 *
 * ── 지금 지키는 것 ───────────────────────────────────────────────────
 *   SEM 팀 → 「반도체사업부」, 계측 메뉴 0개. MEA 팀 → 그 반대. ALL 팀 → 전환 스위치.
 *   모르면 **계측으로 접지 않는다**(null). 저장값이 소속과 다르면 **소속을 우선**한다.
 */
const SEM = { permission_level: 'member', perm: team({ division: '반도체', divisionRaw: 'SEM' }) }
const MEA = { permission_level: 'member', perm: team({ division: '계측', divisionRaw: 'MEA' }) }
const ALL = { permission_level: 'member', perm: team({ division: '계측', divisionRaw: 'ALL' }) }

// ─ 소속에서 사업부를 읽는다 ─
eq('SEM 팀 → 반도체', D.teamDivisionOrNull(SEM), '반도체')
eq('MEA 팀 → 계측', D.teamDivisionOrNull(MEA), '계측')
eq('ALL 팀은 한쪽이 아니다', D.teamDivisionOrNull(ALL), null)
eq('팀을 아직 못 읽었으면 모른다', D.teamDivisionOrNull({ perm: null }), null)
eq('이름으로 적힌 옛 값도 읽는다', D.teamDivisionOrNull({ perm: team({ divisionRaw: '반도체' }) }), '반도체')

// ─ 글자는 한 함수에서 ─
eq('SEM 팀 사람의 머리 글자', D.divisionViewOf(SEM).label, '반도체사업부')
eq('MEA 팀 사람의 머리 글자', D.divisionViewOf(MEA).label, '계측사업부')
ok('소속이 한쪽이면 스위치가 없다', D.divisionViewOf(SEM).canSwitch === false && D.divisionViewOf(MEA).canSwitch === false)
// **저장값이 소속과 달라도 소속을 우선한다** — 이것이 「계측사업부」로 보이던 길이었다.
eq('저장값이 계측이어도 반도체', D.divisionViewOf(SEM, '계측').label, '반도체사업부')
eq('저장값이 반도체여도 계측', D.divisionViewOf(MEA, '반도체').label, '계측사업부')
// ALL 팀 → 스위치 + 마지막 고른 사업부.
ok('ALL 팀은 스위치가 선다', D.divisionViewOf(ALL).canSwitch)
eq('ALL 팀은 마지막 고른 사업부', D.divisionViewOf(ALL, '반도체').label, '반도체사업부')
eq('ALL 팀이 고른 적이 없으면 계측', D.divisionViewOf(ALL).label, '계측사업부')
// 모르는 동안에는 글자를 세우지 않는다 — 계측이라고 적지 않는다.
eq('모르면 빈 글자', D.divisionViewOf({ perm: null }), { division: null, label: '', canSwitch: false })

// ─ 메뉴 후보 — 계측은 섞이지 않는다 ─
/** 그 사업부에서 보이는 메뉴 키 전부(묶음을 다 돈다). */
const menuKeys = (u, d) => M.MENU_GROUPS
  .map(g => g.group)
  .flatMap(g => M.visibleMenus(g, u, d))
  .map(m => m.key)
/** 그 가운데 **계측 전용**인 것. 반도체 사람에게 하나도 없어야 한다. */
const meaOnly = keys => keys.filter(k => M.menuDivision(M.MENU_BY_KEY[k]) === '계측')
const semiOnly = keys => keys.filter(k => M.menuDivision(M.MENU_BY_KEY[k]) === '반도체')
{
  // 팀 권한에 체크된 것이 하나도 없는 사람 — 공통만 보인다.
  const bare = { permission_level: 'member', perm: team({ division: '반도체', divisionRaw: 'SEM' }) }
  const keys = menuKeys(bare, '반도체')
  eq('SEM 팀 사람에게 계측 메뉴 0개', meaOnly(keys), [])
  // 공통 넷 — 홈·알림·전자결재·명함. 체크가 없어도 이것은 보인다.
  eq('공통 넷은 보인다', ['home', 'notifications', 'approvals', 'business_cards'].filter(k => keys.includes(k)),
    ['home', 'notifications', 'approvals', 'business_cards'])
}
{
  const bare = { permission_level: 'member', perm: team({ division: '계측', divisionRaw: 'MEA' }) }
  const keys = menuKeys(bare, '계측')
  eq('MEA 팀 사람에게 반도체 메뉴 0개', semiOnly(keys), [])
  eq('공통 넷은 여기서도 보인다', ['home', 'notifications', 'approvals', 'business_cards'].filter(k => keys.includes(k)),
    ['home', 'notifications', 'approvals', 'business_cards'])
}
// 사업부가 정해지기 전(null)에는 **공통만** 세운다 — 사이드바가 그렇게 거른다.
ok('사업부를 모르는 동안에는 공통만', /menuDivision\(m\) === '공통'/.test(read('components/layout/Sidebar.tsx')))
// 홈·알림·전자결재가 공통으로 적혀 있다 — 적지 않으면 계측으로 떨어진다.
eq('홈·알림·전자결재는 공통',
  ['home', 'notifications', 'approvals'].map(k => M.menuDivision(M.MENU_BY_KEY[k])),
  ['공통', '공통', '공통'])

// ─ 글자 비교를 걷었다 ─
/**
 * 사업부를 **글자로 판정**하던 자리들. 전부 함수 한 곳으로 옮겼다.
 * (명함의 사업부 칸·인쇄 문서의 고정 글자는 사람의 사업부가 아니라 그대로 둔다.)
 */
ok('사이드바가 글자로 접지 않는다',
  !/teamPerm\?\.division \?\? '계측'/.test(read('components/layout/Sidebar.tsx'))
  && !/currentDivision !== '반도체'/.test(read('components/layout/Sidebar.tsx'))
  && /divisionViewOf\(me, savedDivision\)/.test(read('components/layout/Sidebar.tsx')))
ok('로그인도 같은 함수를 쓴다',
  /divisionViewOf\(me, saved\)/.test(read('app/login/page.tsx'))
  && !/division === '반도체'/.test(read('app/login/page.tsx')))
ok('접촉 보고서 판정도 한 곳에서', /teamDivisionOrNull\(u\) === SEMI_DIVISION/.test(DIV_SRC)
  && /teamInDivision\(p, SEMI_DIVISION\)/.test(read('app/contact/semi/[projectId]/write/page.tsx')))
ok('역할 칩도 모르면 계측이라 적지 않는다',
  /division \? `\$\{division\} 관리자` : '관리자'/.test(read('lib/roles.ts')))
// 전사 팀은 **양쪽에 든다** — 팀 목록을 거를 때 빠지지 않는다.
ok('전사 팀은 양쪽에 든다',
  D.teamInDivision({ divisionRaw: 'ALL' }, '반도체') && D.teamInDivision({ divisionRaw: 'ALL' }, '계측')
  && D.teamInDivision({ divisionRaw: 'SEM' }, '반도체') && !D.teamInDivision({ divisionRaw: 'SEM' }, '계측'))

console.log('\n── admin 의 사업부 메뉴 · 사이드바 (2026-12-02) ──')
const read2 = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
{
  const semAdmin = { role: 'admin', perm: team({ division: '반도체', divisionRaw: 'SEM' }) }
  const meaMember = { role: 'member', perm: team({ division: '계측', divisionRaw: 'MEA' }) }
  // 사이드바가 묶음마다 부르는 함수 — **사업부로 한 번 더** 거른다.
  const semMenus = (g) => M.visibleMenus(g, semAdmin, '반도체').map(m => m.key)
  ok('반도체 admin 은 제 사업부 메뉴를 본다', semMenus('영업').includes('contact_semi'))
  eq('반도체 admin 에게 계측 메뉴는 서지 않는다',
    ['고객', '주문'].flatMap(g => M.visibleMenus(g, semAdmin, '반도체').map(m => m.key)), [])
  // 관리 묶음은 사업부 없이 묻는다(사이드바의 예외) — 그래서 반도체 admin 에게도 선다.
  ok('관리 묶음은 사업부 없이 묻는다', M.visibleMenus('관리', semAdmin).length > 0)
  ok('사이드바가 admin 에게도 그 예외를 준다',
    /\(canSwitch \|\| adminDivisionOf\(me\) !== null\) && group === '관리'/.test(read2('components/layout/Sidebar.tsx')))
  // member 는 팀 체크만 — 사업부가 같아도 체크가 없으면 서지 않는다.
  eq('member 는 팀 체크만', M.visibleMenus('고객', meaMember, '계측').map(m => m.key), [])
}

// ── 실적 현황도 같은 판정을 쓴다(제 사업부 전체) ──
{
  const PAGE = read2('app/sales/page.tsx')
  ok('범위 판정이 한 곳이다', /const seesEngineer = \(e: Engineer\): boolean =>/.test(PAGE))
  ok('사업부 범위는 teamInDivision 으로 센다', /scope === 'division'/.test(PAGE)
    && /teamInDivision\(e\.perm \?\? null, myDivision\)/.test(PAGE))
  ok('팀 필터 목록도 그 범위를 따른다', /inSalesStats\(e\) && seesEngineer\(e\)/.test(PAGE))
}

// ── DB 쪽 울타리 — db/admin_division_scope_20261202.sql(적용은 Kevin) ──
{
  const SQL = read2('db/admin_division_scope_20261202.sql')
  ok('[0단계] 지금 정책을 먼저 조회한다', /\[0단계\]/.test(SQL) && /from pg_policies/.test(SQL))
  ok('함수 본문을 바꾸지 않는다(조회만)', /pg_get_functiondef/.test(SQL)
    && !/create or replace function public\.has_team_perm/.test(SQL))
  ok('명함은 건너뛴다', /not in \('business_cards', 'business_card_events'\)/.test(SQL))
  ok('SELECT 정책만 넓힌다', /p\.cmd = 'SELECT'/.test(SQL))
  ok('재실행에 안전하다(이미 넓혀졌으면 건너뛴다)', /이미 넓혀져 있다/.test(SQL))
  ok('되돌리는 길이 있다', /policy_backup_20261202/.test(SQL) && /\[4단계\]/.test(SQL))
  ok('칸이 없으면 표 단위로 떨어진다(42703 폴백)', /information_schema\.columns/.test(SQL))
  // 2026-12-02 적용 — Kevin 이 인자를 bigint 로 고쳐 돌렸다(sales_activities.engineer_id 가 bigint).
  //   파일과 DB 가 어긋나면 다시 돌릴 때 **오버로드로 둘**이 된다.
  ok('담당자 인자는 bigint 다', /engineer_in_my_division\(target bigint\)/.test(SQL)
    && !/engineer_in_my_division\(target integer\)/.test(SQL))
  ok('적용 기록이 APPLIED.md 에 있다',
    /admin_division_scope_20261202\.sql` \| 2026-12-02 \| Kevin/.test(read2('db/APPLIED.md')))
}

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
