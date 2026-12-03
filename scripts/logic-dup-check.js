// **같은 규칙을 두 번 적지 않는다** — 날짜·금액 (2026-12-04, 3절 3-6).
//
//   node scripts/logic-dup-check.js
//
// ── 무엇을 재나 ────────────────────────────────────────────────────────────
//   1부는 「FY 계산 62곳 · money 6벌」이라고 적었다. 그 수는 **사람의 grep** 이었고,
//   실제로 세어 보니 달랐다 — 회계연도 판정 자체는 이미 `lib/forecast.ts` 한 곳이고
//   (`fiscalYearOfMonth`), 복제돼 있던 것은 **「회계연도의 달 → 달력 해」** 한 줄
//   (`month < 4 ? fy + 1 : fy`)이 **네 곳**이었다. 이 밤에 한 곳으로 모았다.
//   ⚠ 그 한 줄은 **제목**과 **셈**에 함께 쓰인다 — 한 곳만 고치면 1~3월에서
//     「2027년 1월」이라 적어 놓고 2026년 1월의 수를 보여 준다.
//
// ── ⚠ 금액 축약은 **모으지 않았다** ───────────────────────────────────────
//   모으면 **화면의 글자가 바뀐다.** 1,300,000,000원 하나를 넣어 보면 —
//     lib/forecastBoard.ts               「13억」       (억·만을 둘 다 적는다)
//     components/sales/salesChart.tsx    「₩13.0억」    (소수 한 자리를 늘 적는다)
//     components/customer/opportunity.ts 「₩13억」      (0 이면 떼고 ₩ 를 붙인다)
//     app/repair/dashboard/page.tsx      「13억원」     (「원」을 붙인다)
//     components/dashboard/LostGateModal.tsx 「130,000만」 (**억을 쓰지 않는다**)
//   넷은 「억」을 쓰고 하나는 쓰지 않는다. 그리고 「₩13.0억」 쪽 자는 1억 3,000만과
//   1억 2,500만을 **같게 보이게 한다**(소수 한 자리로 뭉갠다).
//   어느 쪽으로 통일할지는 **사람이 정할 일**이다 — 숫자가 아니라 **말투**를 고르는
//   일이고, 고르면 다섯 화면의 글자가 한꺼번에 바뀐다
//   (docs/decisions.md 「아직 정하지 않은 것」).
//   그래서 이 하네스는 **늘지 않게만** 막고, 수를 글로 남긴다.
//
// ※ 열쇠 없이 서버 없이 돈다 — 순수 함수를 **실제로 돌리고** 나머지는 글자를 센다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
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

const B = load(path.join(__dirname, 'browserWrites.js'))
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
const code = p => B.codeOf(read(p))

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

const F = load(path.join(ROOT, 'lib/forecast.ts'))
const FILES = B.allFiles(ROOT)

console.log('── ① 회계연도의 달 → 달력 해는 **한 곳**이다 ──')
eq('FY2026 의 4월은 2026년', F.calendarYearOf(2026, 4), 2026)
eq('FY2026 의 12월은 2026년', F.calendarYearOf(2026, 12), 2026)
// ⚠ 여기가 틀리면 1~3월의 수가 통째로 한 해 어긋난다.
eq('FY2026 의 1월은 **2027년**', F.calendarYearOf(2026, 1), 2027)
eq('FY2026 의 3월도 2027년', F.calendarYearOf(2026, 3), 2027)
{
  // 그 한 줄을 손으로 적은 자리가 남아 있나(설명문은 세지 않는다).
  const inline = FILES
    .filter(r => r !== 'lib/forecast.ts')
    .filter(r => /month\s*<\s*4\s*\?\s*fy\s*\+\s*1\s*:\s*fy/.test(code(r)))
  eq('손으로 적은 자리가 없다', inline, [])
}
ok('쓰는 쪽은 그 함수를 부른다',
  /calendarYearOf\(fy, month\)/.test(code('app/sales/page.tsx'))
  && /calendarYearOf\(fy, month\)/.test(code('lib/salesStats.ts')),
  '제목과 셈 중 한쪽만 그 함수를 쓰면 1~3월에서 둘이 엇갈린다')
// 회계연도 판정 자체도 한 곳이다(1부가 「62곳」이라 적은 그 규칙).
eq('회계연도 판정은 한 곳에서 내보낸다',
  FILES.filter(r => /export (?:const|function) fiscalYearOfMonth/.test(code(r))),
  ['lib/forecast.ts'])

console.log('\n── ② 금액 축약 — **늘지 않게만** 막는다(모으면 글자가 바뀐다) ──')
{
  /** 「억」으로 줄여 적는 자리. 설명문은 세지 않는다. */
  const eok = FILES.filter(r => {
    const src = code(r)
    return /\/\s*(?:1e8|100000000)/.test(src) && /억/.test(src)
  })
  console.log(`       「억」을 쓰는 곳 ${eok.length}벌 — ${eok.join(' · ')}`)
  ok(`「억」 축약이 ${eok.length}벌 이하다`, eok.length <= 4,
    '새로 만들지 말고 lib/forecastBoard.ts 의 krwShort 를 쓰거나, 통일을 사람에게 묻는다')
  // ⚠ 다섯째는 **억을 쓰지 않는다** — 그래서 위 자에 걸리지 않는다. 그 사실을 적어 둔다.
  ok('억을 쓰지 않는 자리가 하나 더 있다(실주 관문)',
    /\/ 10000\)\.toLocaleString\('ko-KR'\)\}만/.test(code('components/dashboard/LostGateModal.tsx')),
    '그 자리가 없어졌거나 모양이 바뀌었다 — 통일했다면 이 줄과 윗 주석을 같이 고친다')

  // 정본은 하나다 — 「억·만을 둘 다 적는다」. 나머지는 옛 화면의 말투다.
  const FB = load(path.join(ROOT, 'lib/forecastBoard.ts'))
  ok('정본(krwShort)은 lib 에 있다', typeof FB.krwShort === 'function')
  eq('그 정본은 억·만을 둘 다 적는다', FB.krwShort(126_000_000), '1억 2,600만')
  // ⚠ 소수 한 자리로 뭉개면 1억 3,000만과 1억 2,500만이 같아 보인다 — 정본은 그러지 않는다.
  ok('정본은 소수로 뭉개지 않는다', FB.krwShort(130_000_000) !== FB.krwShort(125_000_000))
}

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
