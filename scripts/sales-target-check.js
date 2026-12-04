// 목표 금액 — **어느 줄인지는 서버가 찾는다** (2026-12-04, 낮 5부).
//
//   node scripts/sales-target-check.js
//
// ── 무엇을 지키나 ────────────────────────────────────────────────────────────
//   관리 화면이 브라우저 열쇠로 `sales_targets` 를 담고·고치고·지웠다.
//   이 표는 실적 현황의 **달성률 분모**다 — 목표를 낮추면 모든 달성률이 올라간다.
//
//   이제 `/api/sales-target` 하나가 셋을 다 한다. 지키는 것 넷:
//     ① target_id 를 **받지 않는다** — (사람, 해, 연간) 으로 서버가 찾는다
//        (화면 목록으로 찾으면 한 사람에게 두 줄이 생길 수 있다)
//     ② 금액을 가르는 규칙은 lib/salesTargetWrite.ts 한 곳이다
//     ③ 둘 다 비면 지우기 — 화면이 하던 그대로
//     ④ 자격은 **관리 메뉴 권한**이다 — 화면의 카드와 같은 기준(super admin 으로
//        좁히지 않는다. 좁히면 쓰던 사람이 못 쓰게 된다)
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

const { sourceOf: code } = load('./lib/source')
const bw = load('./browserWrites')

const W = load(path.join(ROOT, 'lib/salesTargetWrite.ts'))
const ROUTE = code('app/api/sales-target/route.ts')
const PAGE = code('app/admin/page.tsx')

console.log('── ① 금액을 가르는 규칙 ──')
{
  eq('쉼표를 걷는다', W.targetAmount('1,200,000'), 1200000)
  eq('수로 와도 받는다', W.targetAmount(5000), 5000)
  eq('빈 글자는 null', W.targetAmount(''), null)
  eq('공백만도 null', W.targetAmount('   '), null)
  eq('0 은 0 이다', W.targetAmount('0'), 0)
  ok('글자는 막는다', W.targetAmount('천만원').code === W.TARGET_BAD_AMOUNT)
  ok('음수는 막는다', W.targetAmount('-1').code === W.TARGET_BAD_AMOUNT)
  eq('화면이 쓰던 문구 그대로다', W.TARGET_BAD_AMOUNT_MESSAGE, '올바른 금액을 입력해주세요')
}

console.log('── ② 보낸 값의 꼴 ──')
{
  eq('둘 다 적으면 둘 다', W.salesTargetRequest({ engineerId: 3, year: 2026, amount: '100', orderAmount: '200' }),
    { engineerId: 3, year: 2026, sales: 100, order: 200, clear: false })
  eq('하나만 적어도 저장이다', W.salesTargetRequest({ engineerId: 3, year: 2026, amount: '100', orderAmount: '' }),
    { engineerId: 3, year: 2026, sales: 100, order: null, clear: false })
  eq('둘 다 비면 지우기', W.salesTargetRequest({ engineerId: 3, year: 2026, amount: '', orderAmount: '' }),
    { engineerId: 3, year: 2026, sales: null, order: null, clear: true })

  const bad = (what, body, code) => ok(what, W.salesTargetRequest(body).code === code,
    JSON.stringify(W.salesTargetRequest(body)))
  bad('몸통이 없으면 막는다', null, W.TARGET_BAD_REQUEST)
  bad('사람이 없으면 막는다', { year: 2026, amount: '1' }, W.TARGET_BAD_REQUEST)
  bad('해가 없으면 막는다', { engineerId: 3, amount: '1' }, W.TARGET_BAD_REQUEST)
  bad('해가 네 자리가 아니면 막는다', { engineerId: 3, year: 26, amount: '1' }, W.TARGET_BAD_REQUEST)
  bad('금액이 글자면 막는다', { engineerId: 3, year: 2026, amount: '많이' }, W.TARGET_BAD_AMOUNT)
  bad('수주가 음수면 막는다', { engineerId: 3, year: 2026, orderAmount: '-5' }, W.TARGET_BAD_AMOUNT)

  // ⚠ 어느 줄인지는 받지 않는다 — 꼴에 그 칸이 없다.
  const got = W.salesTargetRequest({ engineerId: 3, year: 2026, amount: '1', targetId: 99, target_id: 99 })
  eq('target_id 는 받지 않는다', Object.keys(got).sort(), ['clear', 'engineerId', 'order', 'sales', 'year'])
}

console.log('── ③ 라우트 — (사람, 해) 로 찾는다 ──')
{
  ok('관리 메뉴 권한을 본다', /loadCaller\(\s*\n?\s*\{ kind: 'menu', keys: \['admin'\] \}/.test(ROUTE))
  ok('꼴은 lib 가 가른다', ROUTE.includes('salesTargetRequest(await req.json()'))
  ok('사람과 해로 찾는다',
    /eq\('engineer_id', want\.engineerId\)[\s\S]{0,80}eq\('year', want\.year\)[\s\S]{0,60}is\('quarter', null\)/.test(ROUTE))
  ok('몸통의 target_id 를 보지 않는다', !/target_id.{0,20}(body|b)\./.test(ROUTE))
  ok('찾은 줄만 고친다', /update\(\{ target_amount: want\.sales, order_target_amount: want\.order \}\)\s*\n?\s*\.eq\('target_id', existing\.target_id\)/.test(ROUTE))
  ok('없으면 담는다', /insert\(\{[\s\S]{0,200}quarter: null,/.test(ROUTE))
  ok('지우기는 찾은 줄만', /delete\(\)\.eq\('target_id', existing\.target_id\)/.test(ROUTE))
  ok('지울 줄이 없으면 아무것도 하지 않는다', ROUTE.includes("action: 'none'"))
  ok('금액 잘못은 그 말로 돌려준다', ROUTE.includes('TARGET_BAD_AMOUNT_MESSAGE'))
}

console.log('── ④ 화면 — 이제 쓰지 않는다 ──')
{
  ok('라우트로 보낸다', PAGE.includes("fetch('/api/sales-target'"))
  ok('적은 글자를 그대로 보낸다', /amount: salesRaw,\s*\n?\s*orderAmount: orderRaw,/.test(PAGE))
  ok('화면도 먼저 본다(같은 문구)', PAGE.includes("'올바른 금액을 입력해주세요'"))
  ok('조회는 그대로 화면에 있다', PAGE.includes("from('sales_targets').select('*')"))

  const sites = bw.writeSites(ROOT).filter(s => s.table === 'sales_targets')
  eq('브라우저가 쓰는 자리', sites.map(s => `${s.file}:${s.line}`), [])

  // 관리 화면에는 이제 **직접 쓰기가 하나도 없다**.
  const admin = bw.writeSites(ROOT).filter(s => s.file === 'app/admin/page.tsx')
  eq('관리 화면이 직접 쓰는 자리', admin.map(s => `${s.table} ${s.op}`), [])
}

console.log(fails === 0 ? '\n통과 — 목표 금액' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
