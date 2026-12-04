// 부대비용 단가 — **자격은 라우트가 본다** (2026-12-04, 낮 5부).
//
//   node scripts/expense-preset-check.js
//
// ── 무엇을 지키나 ────────────────────────────────────────────────────────────
//   관리 화면이 브라우저 열쇠로 `expense_presets` 를 담고·고치고·지웠다.
//   화면의 「관리하기」 단추는 super admin 에게만 열리지만 그것은 **단추의
//   생김새**다 — 막는 것은 RLS 하나였다. 이 표는 앞으로 쓰는 모든 견적의
//   부대비용 단가를 정한다.
//
//   이제 `/api/expense-preset` 이 쓴다. 지키는 것 넷:
//     ① 셋(POST·PATCH·DELETE) 다 **superadmin** 을 본다 — 화면 단추와 같은 기준
//     ② display_order 를 **서버가 정한다**(지금 가장 큰 값 + 1)
//     ③ 항목명·단가를 다듬는 규칙은 lib/expensePresetWrite.ts 한 곳이다
//     ④ 화면에는 이 표의 쓰기가 **하나도 없다**(조회는 그대로 화면에 남는다)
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

const W = load(path.join(ROOT, 'lib/expensePresetWrite.ts'))
const ROUTE = code('app/api/expense-preset/route.ts')
const PAGE = code('app/admin/page.tsx')

console.log('── ① 항목명과 단가 ──')
{
  eq('다듬어 담는다', W.presetInput({ itemName: ' 출장비 ', unitPrice: '50000' }),
    { itemName: '출장비', unitPrice: 50000 })
  eq('수로 와도 받는다', W.presetInput({ itemName: 'X', unitPrice: 1200 }),
    { itemName: 'X', unitPrice: 1200 })
  // parseInt 그대로다 — 글자가 섞이면 앞의 수만 읽는다(화면이 하던 그대로).
  eq('글자가 섞이면 앞의 수만', W.presetInput({ itemName: 'X', unitPrice: '1,200' }),
    { itemName: 'X', unitPrice: 1 })
  eq('수가 없으면 0', W.presetInput({ itemName: 'X', unitPrice: '' }),
    { itemName: 'X', unitPrice: 0 })
  eq('단가를 안 보내면 0', W.presetInput({ itemName: 'X' }), { itemName: 'X', unitPrice: 0 })

  ok('항목명이 비면 막는다', W.presetInput({ itemName: '   ' }).code === W.PRESET_NAME_REQUIRED)
  ok('항목명이 없으면 막는다', W.presetInput({ unitPrice: '1' }).code === W.PRESET_NAME_REQUIRED)
  ok('몸통이 없으면 막는다', W.presetInput(null).code === W.PRESET_BAD_REQUEST)
  ok('음수 단가는 막는다', W.presetInput({ itemName: 'X', unitPrice: '-5' }).code === W.PRESET_BAD_REQUEST)
  eq('화면이 쓰던 문구 그대로다', W.PRESET_NAME_REQUIRED_MESSAGE, '항목명을 입력해주세요')

  eq('번호를 읽는다', W.presetIdOf({ presetId: 3 }), 3)
  eq('글자로 온 번호도', W.presetIdOf({ presetId: '3' }), 3)
  eq('0 은 아니다', W.presetIdOf({ presetId: 0 }), null)
  eq('없으면 null', W.presetIdOf({}), null)
  eq('몸통이 없어도 null', W.presetIdOf(null), null)
}

console.log('── ② 라우트 — 셋 다 superadmin ──')
{
  for (const m of ['POST', 'PATCH', 'DELETE']) {
    ok(`${m} 가 있다`, new RegExp(`export async function ${m}\\(`).test(ROUTE))
  }
  const supers = ROUTE.match(/loadCaller\(\{ kind: 'superadmin' \}/g) || []
  ok('세 자리 다 superadmin 을 본다', supers.length === 3, `${supers.length}자리`)
  ok('꼴은 lib 가 가른다', ROUTE.includes('presetInput(') && ROUTE.includes('presetIdOf('))

  // 순서는 서버가 정한다 — 화면이 셈한 값을 받지 않는다.
  ok('지금 가장 큰 순서를 읽는다', /order\('display_order', \{ ascending: false \}\)/.test(ROUTE))
  ok('거기에 1 을 더한다', ROUTE.includes('Number(last?.display_order ?? 0) + 1'))
  ok('몸통의 display_order 를 보지 않는다', !/body\.display_order|display_order:\s*(Number\(b|b\.)/.test(ROUTE))
  ok('담을 때 is_active 는 true', ROUTE.includes('is_active: true'))

  // 고칠 때는 이름과 단가 둘만 — 순서·활성 여부는 건드리지 않는다.
  ok('고치는 칸은 둘뿐이다', /update\(\{ item_name: input\.itemName, unit_price: input\.unitPrice \}\)/.test(ROUTE))
  ok('없는 항목은 404', /PRESET_NOT_FOUND, 404/.test(ROUTE))
}

console.log('── ③ 화면 — 이제 쓰지 않는다 ──')
{
  ok('라우트로 보낸다', PAGE.includes("fetch('/api/expense-preset'"))
  ok('셋을 한 손잡이로 부른다', /presetWrite\('POST'/.test(PAGE)
    && /presetWrite\('PATCH'/.test(PAGE) && /presetWrite\('DELETE'/.test(PAGE))
  ok('화면이 순서를 셈하지 않는다', !PAGE.includes('Math.max(...presets.map('))
  ok('조회는 그대로 화면에 있다', PAGE.includes("from('expense_presets').select('*').order('display_order')"))

  const sites = bw.writeSites(ROOT).filter(s => s.table === 'expense_presets')
  eq('브라우저가 쓰는 자리', sites.map(s => `${s.file}:${s.line}`), [])
}

console.log(fails === 0 ? '\n통과 — 부대비용 단가' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
