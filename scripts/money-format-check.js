// 금액 축약이 **한 함수**인가 (2026-12-04, Kevin 결정).
//
//   node scripts/money-format-check.js
//
// ── 무엇이 흩어져 있었나 ──────────────────────────────────────────────────
//   같은 2,450만 원이 화면마다 다른 글자로 섰다 — 구현이 **넷**이었다.
//
//     components/customer/opportunity.ts  compactKRW  「₩1.5억」「₩8천만」「₩500만」
//     components/sales/salesChart.tsx     numM        「₩7.5억」「₩8천만」「₩8백만」
//     app/repair/dashboard/page.tsx       fmtKRW      「7.5억원」「750만원」
//     components/dashboard/LostGateModal  money       「133,000만」(늘 만 단위)
//
//   실적 현황 차트는 **한 화면 안에서** 둘을 썼다 — 목표는 krwShort(「7억 6,892만」),
//   막대는 numM(「₩7.6억」)이라 같은 수가 두 글자로 섰다.
//
// ── 지키는 약속 넷 ────────────────────────────────────────────────────────
//   ① 축약 구현은 **lib/formatMoneyShort.ts 하나**다 — 옛 넷은 지웠다.
//   ② 1억 이상 「13.3억」 · 1만 이상 「2,450만」 · 그 미만 쉼표.
//   ③ **단위 글자를 붙이지 않는다** — 「원」도 「₩」도.
//   ④ 0 은 「0」, 모르는 것만 「-」. 음수는 부호를 앞에.
//
// ⚠ `lib/forecastBoard.ts` 의 `krwShort`(「13억 3,000만」)는 **일이 다르다** — 포캐스트
//   판처럼 자릿수를 정확히 보여야 하는 자리다. 둘을 한 쪽으로 더 줄일지는 **결정이
//   필요하다**(lib/formatMoneyShort.ts 머리말의 「판단 필요」). 그래서 이 하네스는
//   krwShort 를 **금지하지 않고**, 옛 넷이 되살아나지 않는지만 본다.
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
 * ⚠ 줄끝을 먼저 고른다(`.` 는 `\r` 에 걸리지 않는다 — scripts/arch-check.js 의 ⚠).
 */
const codeOf = src => src
  .split('\r\n').join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')
const code = p => codeOf(fs.readFileSync(path.join(ROOT, p), 'utf8'))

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

const M = load(path.join(ROOT, 'lib/formatMoneyShort.ts'))
const f = M.formatMoneyShort

console.log('── ① 여덟 가지 모양 ──')
//                      원             나오는 글자    까닭
eq('1억 이상은 소수 한 자리', f(1330000000), '13.3억')
eq('딱 떨어지면 소수를 뗀다', f(200000000), '2억')
eq('1만 이상은 만 단위 쉼표', f(24500000), '2,450만')
eq('1만 미만은 원 단위 쉼표', f(3000), '3,000')
eq('0 은 「0」이다', f(0), '0')
eq('없는 값은 「-」다', f(null), '-')
eq('음수는 부호를 앞에', f(-1330000000), '-13.3억')
eq('작은 음수도 같다', f(-24500000), '-2,450만')

console.log('\n── ② 경계 ──')
eq('1만 바로 아래', f(9999), '9,999')
eq('딱 1만', f(10000), '1만')
eq('1억 바로 아래 — 만 단위로 적는다', f(99500000), '9,950만')
// ⚠ 만으로 반올림하면 「10,000만」이 되는 자리는 **억으로 올려** 적는다.
eq('만으로 반올림하면 1억이 되는 값', f(99999999), '1억')
eq('딱 1억', f(100000000), '1억')
eq('10억 넘어도 소수 한 자리', f(1234567890), '12.3억')
eq('원 단위는 반올림한다', f(2999.6), '3,000')
eq('undefined 도 「-」', f(undefined), '-')
eq('숫자가 아니면 「-」', f(Number.NaN), '-')

console.log('\n── ③ 단위 글자를 붙이지 않는다 ──')
for (const v of [1330000000, 24500000, 3000, 0, -5000]) {
  ok(`${v} 에 단위가 없다`, !/[원₩]/.test(f(v)), f(v))
}
// 전액은 **호버·툴팁 전용**이고 거기서만 ₩ 를 쓴다.
eq('전액은 ₩ 와 전체 자릿수', M.formatMoneyFull(1330000000), '₩1,330,000,000')
eq('전액도 없는 값은 「-」', M.formatMoneyFull(null), '-')

console.log('\n── ④ 옛 구현 넷이 되살아나지 않았다 ──')
const GONE = [
  ['compactKRW', 'components/customer/opportunity.ts'],
  ['numM', 'components/sales/salesChart.tsx'],
]
for (const [name, file] of GONE) {
  ok(`${name} 이 ${file} 에 없다`, !new RegExp(`(export (const|function) )?${name}\\s*[=(]`).test(code(file)))
}
// 어디서도 부르지 않는다(이름만 지우고 호출이 남으면 빌드가 깨지지만, 되살아나는 것은 못 막는다).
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
const all = ['app', 'components', 'hooks', 'lib'].flatMap(d => walk(path.join(ROOT, d))).map(rel)
eq('compactKRW 를 부르는 곳', all.filter(r => /compactKRW/.test(code(r))), [])
eq('numM 을 부르는 곳', all.filter(r => /\bnumM\b/.test(code(r))), [])
// 「천만」·「백만」 자리를 다시 만들지 않는다 — 같은 돈이 두 글자로 갈리는 뿌리였다.
eq('「천만」·「백만」을 적는 곳', all.filter(r => /\$\{[^}]*\}(천만|백만)/.test(code(r))), [])
// 단위 글자를 붙인 축약(「억원」·「만원」)도 돌아오지 않는다.
eq('「억원」·「만원」을 적는 곳', all.filter(r => /\$\{[^}]*\}(억원|만원)/.test(code(r))), [])

console.log('\n── ⑤ 쓰는 자리가 그 함수를 부른다 ──')
for (const [what, file] of [
  ['영업기회 창', 'components/customer/modals/OpportunityModal.tsx'],
  ['포캐스트 담기 창', 'components/forecast/OpportunityCreateModal.tsx'],
  ['80 대시보드', 'app/dashboard/80/page.tsx'],
  ['실적 현황 차트', 'components/sales/salesChart.tsx'],
  ['수리 대시보드', 'app/repair/dashboard/page.tsx'],
  ['실주 게이트', 'components/dashboard/LostGateModal.tsx'],
]) {
  ok(`${what}`, /from '@\/lib\/formatMoneyShort'/.test(code(file)))
}
// 실적 현황 차트는 **축·막대·목표가 한 글자**여야 한다 — 전에는 목표만 달랐다.
const CHART = code('components/sales/salesChart.tsx')
eq('차트가 축약을 부르는 횟수', (CHART.match(/formatMoneyShort\(/g) || []).length, 3)
/**
 * ⚠ 실적이 하나도 없는 사업부에서는 축 최대가 1 까지 내려간다. 간격이 0.25 가 되면
 *   눈금 둘(0.5·1)이 반올림해 **같은 글자**로 섰다 — 「1원이 둘」로 보인다.
 *   돈은 **1원보다 잘게 쪼개지지 않는다**(2026-12-04, 축약 통일에서 드러났다).
 */
ok('눈금 간격이 1원 아래로 내려가지 않는다', /return Math\.max\(1, nice \* exp\)/.test(CHART))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
