// 알림 읽음 — **누구의 알림인지는 세션이 정한다** (2026-12-04, 낮 5부).
//
//   node scripts/notification-read-check.js
//
// ── 무엇을 지키나 ────────────────────────────────────────────────────────────
//   읽음 처리가 브라우저에서 `notifications` 를 고치고 있었다. 한 건은 `id` 하나로,
//   모두 읽음은 화면이 들고 있던 `engineerId` 로 — 막는 것은 RLS 하나였다.
//   **남의 알림을 읽음으로 바꾸는 것은 그 사람이 못 본 알림을 묻는 일이다.**
//
//   이제 `/api/notification-read` 가 쓴다. 지키는 것 셋:
//     ① 라우트가 `engineer_id` 를 **몸통에서 받지 않는다**
//     ② 한 건 쪽은 **주인을 먼저 보고**, 없는 건과 남의 건을 **같은 말**로 돌려준다
//        (번호를 넣어 보며 남의 알림이 있는지 알아내는 길을 막는다)
//     ③ 화면은 실패해도 조용하다 — 목록을 그대로 둔다(종전 그대로)
//
// 꼴을 가르는 함수는 순수 함수라 **돌려 본다**. 키 없이, 서버 없이 돈다.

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

// 소스 읽기·주석 걷기는 **scripts/lib/source.js 한 곳**이다(줄끝 정규화 포함).
const { readSource: read, sourceOf: code } = load('./lib/source')

const N = load(path.join(ROOT, 'lib/notificationRead.ts'))
const ROUTE = code('app/api/notification-read/route.ts')
const ROUTE_RAW = read('app/api/notification-read/route.ts')
const STORE = code('lib/appData/notifications.ts')

console.log('── ① 꼴은 둘뿐이다 ──')
{
  eq('한 건', N.notificationReadRequest({ id: 12 }), { kind: 'one', id: 12 })
  eq('글자로 온 번호도 받는다', N.notificationReadRequest({ id: '12' }), { kind: 'one', id: 12 })
  eq('전부', N.notificationReadRequest({ all: true }), { kind: 'all' })
  // 둘을 함께 보내면 **좁은 쪽**이 이긴다.
  eq('id 와 all 을 함께 보내면 한 건', N.notificationReadRequest({ id: 3, all: true }), { kind: 'one', id: 3 })
  for (const v of [null, undefined, 'x', 7, {}, { id: 0 }, { id: -1 }, { id: 1.5 }, { id: 'abc' }, { all: false }, { all: 'true' }]) {
    const r = N.notificationReadRequest(v)
    ok(`${JSON.stringify(v)} 는 거절`, 'code' in r && r.code === N.NOTIFICATION_BAD_REQUEST)
  }
}

console.log('── ② 라우트는 몸통의 engineer_id 를 받지 않는다 ──')
{
  ok('몸통에서 번호를 꺼내지 않는다', !/body[.[]\s*['"]?engineer_id/.test(ROUTE),
    'body 의 engineer_id 를 읽기 시작했다 — 남의 알림을 묻는 길이다')
  ok('전부 쪽은 세션의 번호로 쓴다', /\.eq\('engineer_id', caller\.engineer_id\)\s*\n?\s*\.eq\('is_read', false\)/.test(ROUTE))
  // 한 건 쪽도 쓰기에 번호를 **함께** 건다 — 좁은 쪽이 낫다.
  ok('한 건 쪽도 번호를 함께 건다',
    (ROUTE.match(/\.eq\('engineer_id', caller\.engineer_id\)/g) || []).length >= 2)
  ok('쓰는 칸은 is_read 하나다', (ROUTE.match(/\.update\(\{ is_read: true \}\)/g) || []).length === 2)
}

console.log('── ③ 주인을 먼저 보고, 없는 건과 남의 건을 같은 말로 ──')
{
  ok('주인을 본다', /isOwner\(row, caller\)/.test(ROUTE))
  ok('없는 건과 남의 건이 한 줄이다', /if \(!row \|\| !isOwner\(row, caller\)\)/.test(ROUTE))
  ok('403 이다', /NOTIFICATION_NOT_MINE, 403/.test(ROUTE))
  ok('조회가 쓰기보다 먼저다', ROUTE.indexOf("isOwner") < ROUTE.lastIndexOf(".update({ is_read: true })"))
  ok('왜 같은 말인지 적었다', /번호를 넣어 보며/.test(ROUTE_RAW))
}

console.log('── ④ 화면은 더 이상 그 표를 쓰지 않는다 ──')
{
  const writes = [...STORE.matchAll(/\.from\('notifications'\)\s*\n?\s*\.(insert|update|delete|upsert)/g)]
  eq('화면 쪽 notifications 쓰기', writes.map(m => m[1]), [])
  ok('라우트를 부른다', /fetch\('\/api\/notification-read'/.test(STORE))
  ok('읽기는 그대로 남는다', /\.from\('notifications'\)\s*\n?\s*\.select\(/.test(STORE))
}

console.log('── ⑤ 실패해도 조용하다 · 이미 읽은 건은 묻지 않는다 ──')
{
  // 종전 동작이다: 실패하면 콘솔에만 남기고 받아 둔 목록을 **그대로 둔다**.
  ok('실패하면 목록을 고치지 않는다', /if \(!await postRead\(\{ id \}, '읽음 처리'\)\) return/.test(STORE))
  ok('모두 읽음도 같다', /if \(!await postRead\(\{ all: true \}, '모두 읽음'\)\) return/.test(STORE))
  ok('콘솔에만 남긴다', /console\.error\(`\[notifications\] \$\{what\} 실패`/.test(STORE))
  // 이미 읽은 건은 요청조차 하지 않는다 — 그대로다.
  ok('이미 읽은 건은 묻지 않는다', /if \(!target \|\| target\.is_read\) return/.test(STORE))
}

console.log(fails === 0 ? '\n전부 통과' : `\n실패 ${fails}건`)
process.exit(fails === 0 ? 0 : 1)
