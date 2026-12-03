// 포캐스트 **범위** — 개인 그래프가 사업부 합을 그리지 않는다 (2026-12-03).
//
//   node scripts/forecast-scope-check.js
//
// ── 무엇이 일어났나 ────────────────────────────────────────────────────────
//   조진행(sales_opportunities 기준 0건)의 **개인 실적 모달**에 12월 12.6억 · 2월 1.8억 ·
//   3월 8천만 포캐스트 막대가 섰다. 실적(수주·매출) 막대는 개인 값으로 맞게 나왔다.
//
//   까닭은 **실적과 포캐스트가 범위를 다른 길로 받았다**는 것이다 —
//     실적    SpanChart 의 `engineerIds` 로 거른다 → 모달은 [본인] 하나를 넘겼다
//     포캐스트 화면이 **미리 합쳐 둔 fcMap** 을 받는다 → 모달은 실적 현황이 만든
//            **사업부 전체 지도**를 그대로 받았다(app/sales/page.tsx 의 한 줄)
//
//   달별로 이미 합친 지도에는 **담당자 차원이 없다.** 받는 쪽이 한 사람을 보고 있어도
//   그 지도를 거를 길이 없었다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 범위는 **한 함수**가 정한다(scopeEngineerIds) — 실적 막대·목표 합·포캐스트가 함께 쓴다.
//   ② 그래프는 **합치기 전의 줄**을 받아 **제 범위로** 합친다 — 합친 지도를 넘기는 길이 없다.
//   ③ 포캐스트 0건 담당자의 개인 그래프는 **전부 0**이다.
//   ④ 사업부 합 = 개인 합의 합.
//
// ※ 열쇠 없이 서버 없이 돈다 — 순수 함수를 **실제로 돌린다**.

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

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
const code = p => read(p)
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')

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

const F = load(path.join(ROOT, 'lib/salesForecast.ts'))
const SPAN = code('components/sales/SpanChart.tsx')
const MODAL = code('components/sales/EngineerChartModal.tsx')
const SALES = code('app/sales/page.tsx')
const HOME = code('components/dashboard/HomeCards.tsx')

// ── 사람 셋 · 포캐스트 줄 ───────────────────────────────────────────────────
//   11 김하나 · 22 이두리 · 33 조진행(**포캐스트 0건**, 실적만 있다)
const ROWS = [
  { source: 'opportunity', engineerId: 11, month: '2026-12', amount: 1_260_000_000, status: '포캐스트', closedAt: null, orderedAt: null },
  { source: 'opportunity', engineerId: 11, month: '2027-02', amount: 180_000_000, status: '포캐스트(80)', closedAt: null, orderedAt: null },
  { source: 'quote', engineerId: 22, month: '2027-03', amount: 80_000_000, status: '수주확정', closedAt: null, orderedAt: null },
  { source: 'quote', engineerId: 22, month: '2026-12', amount: 50_000_000, status: '포캐스트', closedAt: null, orderedAt: null },
  // 담당자가 비어 있는 줄 — 어느 사람의 것도 아니다.
  { source: 'quote', engineerId: null, month: '2026-12', amount: 999_000_000, status: '포캐스트', closedAt: null, orderedAt: null },
]

const total = (map) => [...map.values()].reduce((s, l) => s + l.order + l.open, 0)
const sumOf = (scope) => total(F.forecastForScope(ROWS, scope))

console.log('── ① 범위는 한 함수가 정한다 ──')
eq('개인은 본인 하나', F.scopeEngineerIds({ kind: 'engineer', engineerId: 33 }), [33])
eq('팀은 그 목록', F.scopeEngineerIds({ kind: 'team', engineerIds: [11, 22] }), [11, 22])
eq('사업부도 그 목록', F.scopeEngineerIds({ kind: 'division', engineerIds: [11, 22, 33] }), [11, 22, 33])
ok('범위 안 판정', F.inScope({ kind: 'engineer', engineerId: 33 }, 33)
  && !F.inScope({ kind: 'engineer', engineerId: 33 }, 11))
ok('담당자가 비면 어느 범위에도 없다',
  !F.inScope({ kind: 'division', engineerIds: [11, 22, 33] }, null)
  && !F.inScope({ kind: 'division', engineerIds: [11, 22, 33] }, undefined))
ok('메모 열쇠는 글자다', F.scopeKey({ kind: 'team', engineerIds: [11, 22] }) === 'team:11,22'
  && F.scopeKey({ kind: 'engineer', engineerId: 33 }) === 'engineer:33')

console.log('\n── ② 포캐스트 0건 담당자 — 전부 0 (조진행 재현) ──')
/**
 * ⚠ 이 네 줄이 **그 버그 자신**이다. 고치기 전에는 아래 합이 14.4억(사업부 합)이었다.
 */
{
  const mine = F.forecastForScope(ROWS, { kind: 'engineer', engineerId: 33 })
  eq('달이 하나도 없다', [...mine.keys()], [])
  eq('합이 0', total(mine), 0)
  // 창에 뜬 달을 하나하나 물어도 0이다.
  for (const m of ['2026-12', '2027-02', '2027-03']) {
    const layer = F.spanLayer(mine, [m])
    eq(`${m} — 수주·진행 둘 다 0`, [layer.order, layer.open], [0, 0])
  }
}

console.log('\n── ③ 개인 합 ──')
eq('김하나(11) — 12월 12.6억 + 2월 1.8억', sumOf({ kind: 'engineer', engineerId: 11 }), 1_440_000_000)
eq('이두리(22) — 3월 8천만 + 12월 5천만', sumOf({ kind: 'engineer', engineerId: 22 }), 130_000_000)
eq('조진행(33) — 0', sumOf({ kind: 'engineer', engineerId: 33 }), 0)
// 층이 제 자리에 선다 — 수주확정(발주 전)은 order, 그 밖 열린 단계는 open.
{
  const m = F.forecastForScope(ROWS, { kind: 'engineer', engineerId: 22 })
  eq('수주확정은 수주 층', [m.get('2027-03').order, m.get('2027-03').open], [80_000_000, 0])
  eq('진행 단계는 진행 층', [m.get('2026-12').order, m.get('2026-12').open], [0, 50_000_000])
}

console.log('\n── ④ 팀 필터 — 팀 밖은 들지 않는다 ──')
eq('팀(11,22) 합 = 11 + 22', sumOf({ kind: 'team', engineerIds: [11, 22] }), 1_440_000_000 + 130_000_000)
eq('팀(33) 합 = 0', sumOf({ kind: 'team', engineerIds: [33] }), 0)
ok('팀 밖 사람의 달이 섞이지 않는다',
  [...F.forecastForScope(ROWS, { kind: 'team', engineerIds: [22] }).keys()].sort().join('|')
  === '2026-12|2027-03')

console.log('\n── ⑤ 사업부 합 = 개인 합의 합 ──')
{
  const ids = [11, 22, 33]
  const division = sumOf({ kind: 'division', engineerIds: ids })
  const perPerson = ids.reduce((s, id) => s + sumOf({ kind: 'engineer', engineerId: id }), 0)
  eq('둘이 같다', division, perPerson)
  // 담당자 없는 줄(9.99억)은 **어느 쪽에도** 들지 않는다 — 조용히 더해지면 안 된다.
  eq('담당자 없는 줄은 빠진다', division, 1_570_000_000)
}

console.log('\n── ⑥ 합친 지도를 넘기는 길이 **없다** ──')
/**
 * 이것이 재발을 막는 자리다. 그래프가 **줄**을 받아 제 범위로 합치므로, 부르는 쪽이
 * 남의 지도를 넘길 수가 없다.
 */
ok('그래프는 줄을 받는다', /fcRows: readonly ForecastRow\[\]/.test(SPAN))
ok('그래프가 제 범위로 합친다', /forecastForScope\(fcRows, scope\)/.test(SPAN))
ok('그래프에 fcMap 프롭이 없다', !/fcMap: Map/.test(SPAN))
ok('실적 막대도 같은 범위를 쓴다', /const engineerIds = useMemo\(\(\) => scopeEngineerIds\(scope\), \[scope\]\)/.test(SPAN))
ok('목표 합도 그 범위다', /engineerIds\.includes\(t\.engineer_id\)/.test(SPAN))
// 개인 모달 — 범위가 **본인 하나**로 박혀 있다.
ok('개인 모달의 범위는 본인', /scope=\{\{ kind: 'engineer', engineerId: engineer\.engineer_id \}\}/.test(MODAL))
ok('개인 모달도 줄을 받는다', /fcRows\?: readonly ForecastRow\[\]/.test(MODAL))
ok('개인 모달에 fcMap 이 없다', !/fcMap/.test(MODAL))
// 실적 현황 — 팀을 고르면 team, 아니면 division.
ok('실적 현황이 범위를 글자로 적는다',
  /kind: 'team', engineerIds: filteredEngineerIds/.test(SALES)
  && /kind: 'division', engineerIds: filteredEngineerIds/.test(SALES))
ok('실적 현황이 모달에 **줄**을 넘긴다', /fcRows=\{fcRows\}/.test(SALES) && !/fcMap=\{fcMap\}/.test(SALES))
ok('홈 개인 그래프도 줄을 넘긴다', /fcRows=\{fcRows\}/.test(HOME) && !/fcMap/.test(HOME))
// 부르는 자리 셋이 모두 `scope` 를 적는다 — 하나라도 배열을 넘기면 타입이 막는다.
{
  const n = (SALES.match(/scope=\{chartScope\}/g) || []).length
  ok(`실적 현황 그래프가 그 범위를 쓴다 (${n})`, n === 1)
}

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
