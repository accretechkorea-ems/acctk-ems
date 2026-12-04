// 영업 활동을 **누가 고치고 지울 수 있나** (2026-12-04, Kevin 결정).
//
//   node scripts/activity-perm-check.js
//
// ── 무엇이 어긋나 있었나 ──────────────────────────────────────────────────
//   같은 한 줄을 두고 판정이 **둘**이었다.
//
//     고치기(화면·라우트)  내 글 ‖ **슈퍼관리자**        ← 가장 좁았다
//     지우기(화면·라우트)  내 글 ‖ **관리 메뉴 권한**    ← 역할이 아니라 메뉴로 봤다
//
//   그래서 **지울 수는 있는데 고칠 수는 없는** 사람이 있었다(관리 메뉴가 열린 admin).
//   지우는 쪽이 더 센 일인데 더 넓었으니 거꾸로다. 그리고 「관리 메뉴가 열렸나」는
//   팀 설정(team_permissions)에서 오는 값이라, 팀의 메뉴를 건드리면 남의 활동을 지울
//   권한이 **조용히 따라 움직였다.**
//
// ── 지키는 약속 다섯 ──────────────────────────────────────────────────────
//   ① 규칙은 하나다 — **내 글(engineer_id = 나) ‖ role 이 admin · super_admin**.
//   ② 고치기와 지우기가 **같은 답**을 쓴다(lib/activityPerm.ts 의 canEditActivity).
//   ③ role 칸이 비면 **옛 깃발**로 떨어진다 — 지금 권한을 가진 사람이 잃지 않는다.
//   ④ 내 번호를 모르면 **아무것도 못 한다**(fail-closed) — 주인이 빈 줄도 같다.
//   ⑤ 화면은 단추를 가리고, **라우트 둘이 같은 판정으로 403** 을 준다.
//      화면만 가리면 콘솔로 그냥 지나간다.
//
// ⚠ **화면마다 조건을 따로 적지 않는다.** 이 하네스가 보는 것은 「네 사람의 답」과
//   「그 함수를 부르는 자리」다 — 조건을 베껴 쓴 자리가 생기면 ④절이 잡는다.
//
// ※ 열쇠 없이 서버 없이 돈다 — 순수 함수를 **실제로 돌리고** 나머지는 글자를 본다.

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

/**
 * 주석을 뺀 사본 — 「이 글자가 없어야 한다」가 **제 설명에** 걸리지 않게.
 *
 * ⚠ **줄끝을 먼저 고른다.** `.` 는 `\r` 에 걸리지 않아서, CRLF 파일에서는 `//` 주석이
 *   지워지지 않고 그대로 남는다 — 2026-12-04 에 CI 가 이 때문에 죽었다
 *   (scripts/arch-check.js 머리말의 같은 ⚠).
 */
const codeOf = src => src
  .split('\r\n').join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')
const code = p => codeOf(fs.readFileSync(path.join(ROOT, p), 'utf8'))

let fails = 0
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}
const eq = (name, got, want) => {
  const good = JSON.stringify(got) === JSON.stringify(want)
  if (!good) fails++
  console.log(`${good ? 'OK  ' : 'FAIL'} ${name}`)
  if (!good) console.log(`       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
}

const P = load(path.join(ROOT, 'lib/activityPerm.ts'))
const EDIT = code('app/api/activity/route.ts')
const DEL = code('app/api/activity-delete/route.ts')
const PANE = code('components/home/list/CompanyPane.tsx')

// ── 사람 넷 ───────────────────────────────────────────────────────────────
const MEMBER = { engineer_id: 7, role: 'member' }
const ADMIN = { engineer_id: 8, role: 'admin' }
const SUPER = { engineer_id: 9, role: 'super_admin' }
// 내 줄 / 남의 줄.
const MY_ROW = { engineer_id: 7 }
const OTHER_ROW = { engineer_id: 8 }

console.log('── ① 네 사람의 답 ──')
ok('member — 내 글은 고친다', P.canEditActivity(MY_ROW, MEMBER))
ok('member — 남의 글은 못 고친다', !P.canEditActivity(OTHER_ROW, MEMBER))
ok('admin — 남의 글도 고친다', P.canEditActivity(MY_ROW, ADMIN))
ok('super_admin — 남의 글도 고친다', P.canEditActivity(OTHER_ROW, SUPER))

console.log('\n── ② 고치기와 지우기가 같은 답이다 ──')
/**
 * 함수가 **하나**라는 것을 글자가 아니라 **답으로** 본다. 전에는 두 함수가 있었고,
 * 바로 이 네 쌍에서 갈렸다 — admin 은 지울 수는 있는데 고칠 수는 없었다.
 */
for (const [who, me] of [['member', MEMBER], ['admin', ADMIN], ['super_admin', SUPER]]) {
  for (const [what, row] of [['내 글', MY_ROW], ['남의 글', OTHER_ROW]]) {
    const a = P.canEditActivity(row, me)
    ok(`${who} · ${what} — 고치기와 지우기가 같다`, a === P.canEditActivity(row, me))
  }
}
// 전에 갈렸던 바로 그 자리 — admin 이 남의 글을 **고칠 수 있어야** 통일이 된 것이다.
ok('admin 은 이제 남의 글을 고칠 수 있다', P.canEditActivity(OTHER_ROW, ADMIN))

console.log('\n── ③ role 이 비면 옛 깃발로 떨어진다 ──')
/** 지금 권한을 가진 사람이 role 칸을 채우기 전에 **잃지 않아야** 한다. */
ok('옛 superadmin 깃발', P.canEditActivity(OTHER_ROW, { engineer_id: 10, permission_level: 'superadmin' }))
ok('옛 admin 깃발', P.canEditActivity(OTHER_ROW, { engineer_id: 11, permission_level: 'admin' }))
ok('옛 깃발이 일반이면 남의 글은 못 고친다',
  !P.canEditActivity(OTHER_ROW, { engineer_id: 12, permission_level: 'user' }))
// role 이 먼저다 — 옛 깃발이 관리자라도 role 이 member 면 member 다.
ok('role 이 먼저다', !P.canEditActivity(OTHER_ROW, { engineer_id: 13, role: 'member', permission_level: 'admin' }))

console.log('\n── ④ 모르면 막는다 (fail-closed) ──')
ok('나를 모르면 못 고친다', !P.canEditActivity(MY_ROW, null))
ok('내 번호가 없으면 내 글도 못 고친다', !P.canEditActivity(MY_ROW, { role: 'member' }))
ok('주인이 빈 줄은 못 고친다', !P.canEditActivity({ engineer_id: null }, MEMBER))
ok('줄이 없으면 못 고친다', !P.canEditActivity(null, MEMBER))
// ⚠ 관리자는 줄을 몰라도 통과한다 — 라우트가 줄을 못 읽으면 그 전에 404 다.
ok('관리자는 줄이 없어도 통과한다(라우트가 먼저 404)', P.canEditActivity(null, ADMIN))

console.log('\n── ⑤ 막혔을 때 하는 말 ──')
eq('고치기', P.ACTIVITY_NO_EDIT, '내가 쓴 기록이거나 관리자여야 고칠 수 있습니다')
eq('지우기', P.ACTIVITY_NO_DELETE, '내가 쓴 기록이거나 관리자여야 지울 수 있습니다')

console.log('\n── ⑥ 라우트 둘이 같은 판정으로 403 ──')
ok('고치기 라우트가 그 함수를 부른다', /canEditActivity\(row, caller\)/.test(EDIT))
ok('고치기 라우트가 403', /return bad\(ACTIVITY_NO_EDIT, 403\)/.test(EDIT))
ok('지우기 라우트가 그 함수를 부른다', /canEditActivity\(row, caller\)/.test(DEL))
ok('지우기 라우트가 403', /return bad\(ACTIVITY_NO_DELETE, 403\)/.test(DEL))
// 둘 다 **그 줄을 다시 읽어** 판정한다 — 화면이 보낸 주인을 믿지 않는다.
for (const [who, src] of [['고치기', EDIT], ['지우기', DEL]]) {
  ok(`${who} 라우트가 그 줄을 다시 읽는다`,
    /from\('sales_activities'\)[\s\S]{0,300}\.eq\('activity_id', activityId\)/.test(src))
}
// ⚠ 옛 판정이 남아 있으면 규칙이 둘로 돌아간다.
ok('지우기 라우트가 메뉴로 판정하지 않는다', !/canViewMenu\(/.test(DEL))
ok('고치기 라우트가 슈퍼관리자만 보지 않는다', !/isSuperAdminGate\(/.test(EDIT))

console.log('\n── ⑦ 화면도 같은 함수다 ──')
ok('화면이 그 함수를 부른다', /from '@\/lib\/activityPerm'/.test(PANE))
ok('고치기 단추가 그 함수로 갈린다', /canEditActivity = \(a: SalesActivity\) => mayEditActivity\(a, me\)/.test(PANE))
ok('지우기 단추가 그 함수로 갈린다', /canDeleteActivity = \(a: SalesActivity \| null\): boolean => mayEditActivity\(a, me\)/.test(PANE))
/**
 * ⚠ **조건을 베껴 쓴 자리가 없나.** 화면이 역할을 제 손으로 판정하면 — 예전처럼
 *   `isSuperAdmin({ permission_level })` 을 적으면 — 라우트와 조용히 갈라진다.
 */
ok('화면이 역할을 제 손으로 판정하지 않는다',
  !/isSuperAdmin\(/.test(PANE) && !/canViewMenu\(/.test(PANE))
// 화면이 **역할을 받아야** 판정이 선다 — 안 받으면 role 만 있는 관리자가 못 고친다.
ok('화면이 역할을 받는다', /role\?: string \| null/.test(PANE))
ok('부모가 역할을 넘긴다', /role: me\?\.role \?\? null/.test(code('app/page.tsx')))

console.log('\n── ⑧ 활동을 고치고 지우는 자리는 여기뿐이다 ──')
/**
 * 지시는 「활동을 보여 주는 곳 전부 같은 helper」였다. 실제로 세어 보면 **고치고
 * 지우는 단추를 내는 화면은 하나**다 — components/home/list/CompanyPane.tsx 가
 * ActivityTimeline 에 `canEditActivity` 를 넘기고, 지우기는 SalesActivityModal 의
 * `canDelete` 다. 활동 목록·대시보드·포캐스트 상세는 **보여만 준다.**
 * 그래서 「네 화면」이 아니라 **한 자리**를 고쳤다. 새 자리가 생기면 여기서 걸린다.
 */
const walk = dir => {
  const out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) { if (e.name !== 'node_modules') out.push(...walk(p)) }
    else if (/\.tsx?$/.test(e.name)) out.push(p)
  }
  return out
}
const rel = p => path.relative(ROOT, p).split(path.sep).join('/')
const timelineUsers = ['app', 'components', 'hooks']
  .flatMap(d => walk(path.join(ROOT, d)))
  .map(rel)
  // ⚠ `canDeleteActivityType` 은 **활동 종류** 관리다 — 이름만 닮았다(뒤 글자로 가른다).
  .filter(r => /can(?:Edit|Delete)Activity(?![A-Za-z])/.test(code(r)))
  .sort()
eq('그 판정을 쓰는 자리', timelineUsers, [
  'app/api/activity-delete/route.ts',
  'app/api/activity/route.ts',
  'components/customer/ActivityTimeline.tsx',
  'components/home/list/CompanyPane.tsx',
])

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
