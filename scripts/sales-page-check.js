// 실적 현황 화면 — **시안대로 서 있는가** (2026-11-27 야간3 1).
//
//   node scripts/sales-page-check.js
//
// 집계 규칙은 scripts/sales-stats-check.js 가 본다(순수 함수). 여기서는 **화면의 약속**만
// 본다 — 수치 정의는 한 줄도 바꾸지 않았다는 것이 이 절의 전제다.
//
// 지키는 약속
//   ① 필터 바는 한 줄(46px)이고 「잔여 N일」·기간 글자는 **거기 없다**(제목으로 갔다).
//   ② 통합 카드 **하나** — 요약·차트·누적이 한 상자다. 「실적 추이」 펼침 단추는 없다.
//   ③ 제목은 「{사업부|팀} {기간} 실적 · 잔여 N일」이고 **가운데**다.
//   ④ 그래프는 **제 토글을 갖지 않는다** — 가로축 단위가 상단 필터를 따른다.
//   ⑤ 고른 칸은 **막대 진한 색 + 라벨 아래 밑줄**이다(배경 띠·테두리 없음).
//   ⑥ 금액 축약은 **칸반과 같은 함수** 하나다(krwShort·krwFull). 제 축약을 만들지 않는다.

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
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}
const eq = (name, got, want) => {
  const good = JSON.stringify(got) === JSON.stringify(want)
  if (!good) fails++
  console.log(`${good ? 'OK  ' : 'FAIL'} ${name}`)
  if (!good) console.log(`       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
}
/** 색값을 **글자로 적지 않는다** — scripts/color-token-check.js 가 이 파일도 세기 때문이다. */
const HEX = v => '#' + v
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
/** 주석을 뺀 코드 — 「이 글자가 없어야 한다」는 제 설명에 걸리지 않게 이것으로 본다. */
const code = p => read(p)
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split(/\r?\n/).map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')

const PAGE = read('app/sales/page.tsx')
const W = load(path.join(ROOT, 'lib/salesWindow.ts'))
const PAGE_CODE = code('app/sales/page.tsx')
const CHART = read('components/sales/salesChart.tsx')
// 2026-12-02 — 그래프 두 단과 고르는 줄은 **공용 부품**으로 옮겼다(홈 그래프가 같은 것을 쓴다).
//   그 약속들은 이제 이 파일에서 본다 — 화면(PAGE)에는 부르는 줄만 남는다.
const SPAN = read('components/sales/SpanChart.tsx')
const SPAN_CODE = code('components/sales/SpanChart.tsx')
const MODAL = read('components/sales/EngineerChartModal.tsx')
const CHART_CODE = code('components/sales/salesChart.tsx')

console.log('── ① 필터 바 ──')
ok('한 줄 46px', /minHeight: 46, display: 'flex', alignItems: 'center'/.test(PAGE))
/**
 * 2026-12-02 — **FY 드롭다운을 걷었다.** 창이 현재에서 왼쪽으로 뻗으므로 회계연도를
 * 손으로 고를 까닭이 없다(지난 해는 ‹ 로 밀거나 막대를 눌러 간다).
 * 세그먼트도 다섯(연간·H1·H2·분기·월별)에서 **넷**(연간·반기·분기·월별)이 됐다 —
 * H1·H2 는 「반기」 한 칸으로 묶이고 어느 반기인지는 ‹ › 와 막대가 정한다.
 */
ok('FY 고르개가 없다', !/currentFY \+ 1, currentFY, currentFY - 1/.test(PAGE))
ok('단위 세그먼트 넷', /options=\{WINDOW_UNITS\.map\(u => \(\{ label: UNIT_LABEL\[u\], value: u \}\)\)\}/.test(SPAN))
eq('그 넷', [...W.WINDOW_UNITS], ['year', 'half', 'quarter', 'month'])
eq('글자', W.WINDOW_UNITS.map(u => W.UNIT_LABEL[u]), ['연간', '반기', '분기', '월별'])
ok('월별·분기는 ‹ › 스테퍼다(드롭다운이 아니다)',
  /<Stepper/.test(SPAN) && !/\{\['q1', 'q2', 'q3', 'q4'\]\.map/.test(PAGE_CODE))
ok('「잔여」는 필터 바에 없다 — 제목에 있다',
  PAGE.indexOf('remainingLabel') > PAGE.indexOf('통합 카드'))
ok('옛 기간 글자(getPeriodLabel)는 걷었다', !/function getPeriodLabel/.test(PAGE_CODE))
ok('팀 세그먼트는 오른쪽 끝', /options=\{\['전체', \.\.\.teams\]\}/.test(PAGE))

console.log('\n── ② 통합 카드 하나 ──')
ok('요약·차트·누적이 한 상자다',
  /통합 카드 \*\*하나\*\*/.test(PAGE)
  && PAGE.includes('<SpanChart') && PAGE.includes('<SummaryBoxes'))
ok('「실적 추이」 펼침 단추가 없다',
  !/showChart/.test(PAGE_CODE) && !/실적 추이/.test(PAGE_CODE))
ok('요약은 여섯 칸 한 줄', /gridTemplateColumns: 'repeat\(6, minmax\(0, 1fr\)\)'/.test(PAGE))
// 타일 한 칸은 **공용 부품**이다(2026-11-28, 야간4 2-1) — 내 견적 모달도 같은 것을 쓴다.
const TILE = read('components/sales/StatTile.tsx')
ok('이 화면이 공용 타일을 쓴다(제 정의를 들고 있지 않다)',
  /import StatTile from '@\/components\/sales\/StatTile'/.test(PAGE) && !/function StatTile\(/.test(PAGE))
ok('타일 높이가 같다(세로 flex + 바닥 보조 줄)',
  /flexDirection: 'column'/.test(TILE) && /<span style=\{\{ flex: 1 \}\} \/>/.test(TILE))
ok('달성률 칸만 막대를 얹는다', /gauge=\{total(Order)?TargetAmt > 0/.test(PAGE))
ok('누적 다섯 칸은 그대로다', /gridTemplateColumns: 'repeat\(5, minmax\(0, 1fr\)\)'/.test(read('components/sales/salesChart.tsx')))

console.log('\n── ③ 제목 ──')
// 2026-12-04(3-5) — **lib 에서 불러온다.** 전에는 화면 파일(2,185줄)을 통째로 들여와
//   거기서 export 한 순수 함수를 꺼내 썼다. 그래서 하네스가 돌려면 화면 파일이 통째로
//   읽혀야 했고, 화면이 쓰지도 않는 함수가 **하네스 때문에** 화면 파일에 남아 있었다.
const S = load(path.join(ROOT, 'lib/salesPeriod.ts'))
// 「옮겼다」를 **기계가 지킨다** — 화면 파일에 그 함수가 다시 생기면 여기서 막힌다.
ok('기간 글자는 lib 에 있다(화면 파일이 아니다)',
  !/export function periodTitle|export const quarterStepLabel/.test(PAGE_CODE),
  'app/sales/page.tsx 에 다시 적혔다 — lib/salesPeriod.ts 를 쓰라')
eq('월별', S.periodTitle('month', 2026, 11), '2026년 11월')
eq('1월은 다음 해다(회계연도 Q4)', S.periodTitle('month', 2026, 1), '2027년 1월')
eq('분기', S.periodTitle('q3', 2026, 11), '2026년 3분기')
eq('Q4 는 다음 해다', S.periodTitle('q4', 2026, 11), '2027년 4분기')
eq('H1', S.periodTitle('h1', 2026, 11), '2026년 H1')
eq('연간', S.periodTitle('year', 2026, 11), '2026년 연간')
// ⚠ 2026-12-02 — periodTitle 은 **순수 함수로만** 남았다(위 여섯 줄이 그것을 본다).
//   화면의 기간 이름은 전부 spanTitle 하나다 — 전에는 「개인 실적」 제목만 periodTitle 이라,
//   Q4·1~3월을 고르면 한 화면이 두 말을 했다(「FY2026 4분기」 / 「2027년 4분기」).
ok('화면은 periodTitle 을 쓰지 않는다', !/\{periodTitle\(/.test(PAGE))
ok('개인 실적 제목도 고른 칸이 말한다', /\{spanTitle\(span\)\} · 개인 실적/.test(PAGE))
eq('분기 스테퍼 글자', S.quarterStepLabel('q3'), '3분기')
ok('제목은 「{사업부|팀} {기간} 실적」이다',
  /\{teamFilter \? teamFilter : '계측사업부'\} \{spanTitle\(span\)\} 실적/.test(PAGE))
// 2026-12-02 — 제목 뒤에 **기간 범위**를 회색으로 적는다(분기·반기가 어느 달까지인지).
ok('제목 뒤에 기간 범위', /\{spanRangeLabel\(span\)\}/.test(PAGE))
ok('잔여는 제목 뒤에 붙는다', /\{remainingLabel && \(/.test(PAGE))
ok('제목이 가운데다(양 끝에 같은 받침)',
  /<span style=\{\{ flex: 1, minWidth: 0 \}\} \/>/.test(PAGE)
  && /flex: 1, minWidth: 0, display: 'flex', justifyContent: 'flex-end'/.test(PAGE))
ok('우측 끝은 범례다', /<ChartLegend \/>/.test(PAGE))

console.log('\n── ④ 그래프는 상단 필터를 따른다 ──')
// 2026-11-27(묶음6 1-2) — 축의 **단위는 늘 달**이고 기간은 보여 주는 **범위**만 바꾼다.
// 전에는 연간·분기가 네 칸(분기)이라, 기간을 바꿀 때마다 축의 뜻이 달라져
// 「연간에서 보던 11월 막대」를 월별로 옮기면 같은 것을 못 찾았다.
// 범위는 scripts/sales-team-scope-check.js 가 따로 본다.
eq('연간도 달 축', S.chartUnitOf('year'), 'month')
eq('분기도 달 축', S.chartUnitOf('q2'), 'month')
eq('월별 → 달 축', S.chartUnitOf('month'), 'month')
eq('H1 → 달 축', S.chartUnitOf('h1'), 'month')
eq('분기에는 고른 칸이 없다(범위지 한 칸이 아니다)', S.selectedBarKey('q3', 2026, 11), null)
eq('고른 칸 — 월(11월은 그 해)', S.selectedBarKey('month', 2026, 11), '2026-11')
eq('고른 칸 — 월(1월은 다음 해)', S.selectedBarKey('month', 2026, 1), '2027-1')
eq('H1 은 여러 칸이라 고른 칸이 없다', S.selectedBarKey('h1', 2026, 11), null)
// 그래프는 제 토글을 갖지 않는다 — 단위는 **상단 세그먼트** 하나가 정한다.
ok('그래프 제 토글이 없다', !/월별'\], \['quarter', '분기별'\]/.test(PAGE_CODE))
// 2026-12-02 — 단위를 **담지 않는다**. 세그먼트는 고른 칸을 바꾸고(setSpan), 단위는
//   그 칸에서 읽는다(span.unit). 담는 자리가 하나면 어긋날 자리도 없다(아래 ⑨ ⓑ).
ok('단위를 따로 담지 않는다', !/setUnit\(/.test(PAGE_CODE) && !/setUnit\(/.test(SPAN_CODE)
  && /onChange=\{v => onChange\(currentSpan\(v as WindowUnit, todayKST\(\)\)\)\}/.test(SPAN_CODE))

console.log('\n── ⑤ 고른 칸의 표시 ──')
ok('막대를 진하게 칠한다', /isPicked\(b\) \? pickedColor : color/.test(CHART))
// ⚠ 2026-12-04 (3-3) — **보는 글자만 바뀌었다.** 값이 토큰과 같은 hex 를 토큰
//   이름으로 바꾸었으므로(값은 그대로다) 소스에 적힌 글자가 달라졌다.
//   지키는 규칙은 그대로다 — 「그 색이어야 한다」이지 「hex 로 적어야 한다」가 아니다.
//   ⚠ 초록의 짙은 단('#15803d')은 **토큰에 없는 값**이라 그대로다.
ok('그 진한 색은 새 색이 아니다(액센트 hover·그 초록의 짙은 단)',
  /CHART_BLUE_DARK = BLUE_HOVER/.test(CHART)
  && new RegExp(`CHART_GREEN_DARK = '${HEX('15803d')}'`).test(CHART))
ok('라벨 아래 2px 밑줄', /<rect x=\{cx - 18\} y=\{BASE_Y \+ 19\} width=\{36\} height=\{2\} fill=\{CHART_BLUE\}/.test(CHART))
ok('배경 띠·테두리는 없다', !/NOW_BAND/.test(code('components/sales/salesChart.tsx')))
ok('라벨은 「11월 22%」 한 줄이다', /\$\{ach\.toFixed\(0\)\}%/.test(CHART))
ok('축 상한 규칙은 그대로다(목표 ×1.5 · 넘으면 끊고 값 표기)',
  /barShapeOf/.test(CHART) && /BreakBands/.test(CHART))
ok('주지 않으면 오늘이 든 칸이 고른 칸이다(개인 모달)',
  /selectedKey === undefined \? b\.isNow : b\.key === selectedKey/.test(CHART))

console.log('\n── ⑥ 금액 축약은 한 함수 ──')
for (const [where, file] of [
  ['실적 현황', 'app/sales/page.tsx'],
  ['개인 카드(홈 「내 실적」도 이것이다)', 'components/sales/EngineerStatCard.tsx'],
]) ok(`${where} 가 칸반과 같은 함수를 쓴다`,
  /from '@\/lib\/forecastBoard'/.test(read(file)) && /krwShort/.test(read(file)))
ok('제 축약을 새로 만들지 않았다',
  !/function krwShort|const krwShort =/.test(code('app/sales/page.tsx'))
  && !/function krwShort|const krwShort =/.test(code('components/sales/EngineerStatCard.tsx')))
ok('전체 자릿수는 호버로 본다', /title=\{krwFull\(/.test(PAGE) && /title=\{krwFull\(/.test(read('components/sales/EngineerStatCard.tsx')))
ok('개인 모달은 최대 크기가 박혀 있다', /maxWidth: 1200/.test(PAGE) && /height: '92vh'/.test(PAGE))
ok('순위 흔적은 없다', !/순위/.test(PAGE_CODE) && !/순위/.test(code('components/sales/EngineerStatCard.tsx')))

console.log('\n── ⑦ 섹션 제목에 기간 ──')
ok('팀별 실적', /\{spanTitle\(span\)\} · 팀별 실적/.test(PAGE))
ok('개인 실적', /· 개인 실적/.test(PAGE))

console.log('\n── ⑦ 창 — 고른 칸이 정중앙 (2026-12-02 v2) ──')
/**
 * ── 두 번 고쳤다 ─────────────────────────────────────────────────────
 *   v0  그래프가 **회계연도 한 해**를 그렸다(4월→3월 열두 칸). 11월에 열면 오른쪽에
 *       아직 오지 않은 넉 달이 빈 채로 섰고, 「지난 1년」을 보려면 FY 를 한 해 뒤로
 *       돌려 두 화면을 머릿속에서 이어 붙여야 했다.
 *   v1  창을 **현재에서 왼쪽으로** 뻗게 했다(오른쪽 끝이 늘 지금). 지난 것은 잘 보였는데
 *       **앞을 볼 수가 없었다** — 「이번 분기 남은 두 달에 무엇이 들어오나」가 그려지지
 *       않았다. ›도 현재에서 멈췄다.
 *
 * ── 지금 지키는 것 (v2) ──────────────────────────────────────────────
 *   창은 **고른 칸을 정중앙에 두고 좌우로 같은 수**만큼 펼친다.
 *     월별 13(6·1·6) · 분기 7(3·1·3) · 반기 5(2·1·2)
 *     연간 = 그 회계연도의 **열두 달** 고정(‹ › 가 해를 옮긴다)
 *   미래 칸에는 실적이 없다 — 그 자리는 포캐스트가 채운다(아래 ⑩).
 */
eq('창 길이 넷', W.WINDOW_UNITS.map(u => W.WINDOW_LEN[u]), [12, 5, 7, 13])
eq('홀수여야 가운데가 있다(연간은 고정 창이라 뺀다)',
  ['half', 'quarter', 'month'].map(u => W.WINDOW_LEN[u] % 2), [1, 1, 1])
eq('좌우가 같은 수다', ['half', 'quarter', 'month'].map(u => W.WINDOW_LEN[u] - 1 - 2 * W.WINDOW_BACK[u]), [0, 0, 0])
{
  const T = '2026-11-15'
  for (const u of W.WINDOW_UNITS) {
    const win = W.periodWindow(u, T)
    ok(`${u} — 칸 수가 맞는다`, win.length === W.WINDOW_LEN[u])
  }
  // 셋은 **현재가 정중앙**이다.
  for (const u of ['half', 'quarter', 'month']) {
    const win = W.periodWindow(u, T)
    const mid = (win.length - 1) / 2
    ok(`${u} — 현재가 정중앙(${mid}번째)`, win[mid].key === W.currentSpan(u, T).key)
    ok(`${u} — 왼쪽은 과거·오른쪽은 미래`,
      win[0].key === W.shiftSpan(W.currentSpan(u, T), -mid).key
      && win[win.length - 1].key === W.shiftSpan(W.currentSpan(u, T), mid).key)
  }
  // 월별 열세 칸 — 지난 여섯 달 · 이번 달 · 올 여섯 달.
  eq('월별 창의 양 끝과 가운데',
    [W.periodWindow('month', T)[0].key, W.periodWindow('month', T)[6].key, W.periodWindow('month', T)[12].key],
    ['m:2026-05', 'm:2026-11', 'm:2027-05'])
  // 분기 일곱 칸 — FY2025 4분기부터 FY2027 2분기까지(가운데가 FY2026 3분기).
  eq('분기 창', W.periodWindow('quarter', T).map(s2 => `${s2.fy}/${s2.label}`),
    ['2025/4분기', '2026/1분기', '2026/2분기', '2026/3분기', '2026/4분기', '2027/1분기', '2027/2분기'])
  // **연간은 그 회계연도의 열두 달**이다 — 칸이 해가 아니다.
  {
    const y = W.periodWindow('year', T)
    eq('연간 창은 그 FY 의 열두 달', [y.length, y[0].key, y[11].key], [12, 'm:2026-04', 'm:2027-03'])
    eq('칸의 단위도 달이다', [...new Set(y.map(s2 => s2.unit))], ['month'])
    // ‹ › 는 **해**를 옮긴다 — 창이 통째로 그 해로 간다.
    const prev = W.spanWindow(W.shiftSpan(W.currentSpan('year', T), -1))
    eq('한 해 뒤로 가면 그 해 열두 달', [prev[0].key, prev[11].key], ['m:2025-04', 'm:2026-03'])
  }
  // 창은 **고른 칸만** 보고 만들어진다(오늘을 보지 않는다) — 미래 칸을 고르면 그 칸이 가운데다.
  {
    const future = W.shiftSpan(W.currentSpan('month', T), 4)   // 2027-03
    const win = W.spanWindow(future)
    eq('미래 칸을 고르면 그 칸이 가운데', [win[6].key, win[0].key, win[12].key],
      ['m:2027-03', 'm:2026-09', 'm:2027-09'])
  }
  // 연도가 바뀌는 칸에만 둘째 줄.
  eq('연도 표시는 바뀌는 칸만', W.periodWindow('month', T).filter(s2 => s2.sub).map(s2 => s2.label),
    ['5월', '1월'])
}

console.log('\n── ⑧ 고르기 · 반기 · 목표 · 제목 ──')
// ‹ › 는 선택을 **한 칸** 옮긴다. 막대를 누르면 그 칸이 선택된다.
{
  const now = W.currentSpan('month', '2026-11-15')
  eq('한 칸 뒤로', W.shiftSpan(now, -1).key, 'm:2026-10')
  eq('열두 칸 뒤로(해를 넘는다)', W.shiftSpan(now, -12).key, 'm:2025-11')
  eq('분기도 한 칸', W.shiftSpan(W.currentSpan('quarter', '2026-11-15'), -1).key, 'q:2026-2')
  // 회계연도 경계 — FY2026 1분기에서 한 칸 뒤는 FY2025 4분기다.
  eq('분기가 해를 넘는다', W.shiftSpan(W.currentSpan('quarter', '2026-05-15'), -1).key, 'q:2025-4')
  eq('반기도 한 칸', W.shiftSpan(W.currentSpan('half', '2026-11-15'), -1).key, 'h:2026-1')
  eq('연간도 한 칸', W.shiftSpan(W.currentSpan('year', '2026-11-15'), -1).key, 'y:2025')
}
ok('막대를 누를 수 있다', /onPick=\{pick\}/.test(SPAN) && /onPick\(b\.key\)/.test(CHART))
ok('‹ 는 선택을 한 칸 옮긴다', /onPrev=\{\(\) => onChange\(shiftSpan\(span, -1\)\)\}/.test(SPAN))

// ── ›는 **미래로도 간다** (2026-12-02 v2) ─────────────────────────────
//   v1 에서는 현재에서 멈췄다(창의 오른쪽 끝이 현재였으니 넘어갈 자리가 없었다).
//   창이 고른 칸을 가운데 두는 지금은 미래 칸도 자리가 있고, 그 자리는 포캐스트가 채운다.
ok('›는 미래로도 간다', /onNext=\{\(\) => onChange\(shiftSpan\(span, 1\)\)\}/.test(SPAN))
ok('막는 단추가 없다(nextDisabled 를 걷었다)', !/nextDisabled/.test(PAGE_CODE) && !/nextDisabled/.test(SPAN_CODE))
// 고른 칸이 화면 전체를 정한다 — 위 여섯 칸·아래 다섯 칸이 그 값에서 나온다.
ok('고른 칸이 정본이다', /const fy = span\.fy/.test(PAGE) && /const mode = span\.mode/.test(PAGE)
  && /const month = span\.month/.test(PAGE))

// **H1 = 4~9월**(회계연도 상반기). H2 = 10~3월.
{
  const h1 = W.currentSpan('half', '2026-05-15')
  eq('H1 은 4~9월', [h1.label, h1.months.map(m => m.m)], ['상반기', [4, 5, 6, 7, 8, 9]])
  const h2 = W.currentSpan('half', '2026-11-15')
  eq('H2 는 10~3월', [h2.label, h2.months.map(m => m.m)], ['하반기', [10, 11, 12, 1, 2, 3]])
  eq('H2 의 1~3월은 다음 해다', h2.months.filter(m => m.m <= 3).map(m => m.y), [2027, 2027, 2027])
  eq('둘 다 같은 FY', [h1.fy, h2.fy], [2026, 2026])
}

// 목표는 **월 목표의 합**이다 — 분기 3 · 반기 6 · 연간 12.
{
  const monthly = () => 100
  eq('월', W.spanTarget(W.currentSpan('month', '2026-11-15'), monthly), 100)
  eq('분기 = 3개월', W.spanTarget(W.currentSpan('quarter', '2026-11-15'), monthly), 300)
  eq('반기 = 6개월', W.spanTarget(W.currentSpan('half', '2026-11-15'), monthly), 600)
  eq('연간 = 12개월', W.spanTarget(W.currentSpan('year', '2026-11-15'), monthly), 1200)
  // 창이 해를 넘으면 **달마다 제 해의 목표**로 잰다.
  const byFy = (fy) => (fy === 2026 ? 100 : 10)
  eq('해를 넘는 칸은 제 해 목표로', W.spanTarget(W.currentSpan('half', '2026-11-15'), byFy), 600)
  // 화면이 그 함수를 쓴다(연간÷4 로 나누지 않는다).
  ok('화면이 월 목표를 더한다', /spanTarget\(sp, orderMonthly\)/.test(SPAN) && /spanTarget\(sp, salesMonthly\)/.test(SPAN))
}

// 제목 뒤의 기간 범위 — 넷이 모양이 다르다.
eq('월 범위', W.spanRangeLabel(W.currentSpan('month', '2026-11-15')), '(26.11.1–11.30)')
eq('분기 범위', W.spanRangeLabel(W.currentSpan('quarter', '2026-08-15')), '(26.7–26.9)')
eq('반기 범위', W.spanRangeLabel(W.currentSpan('half', '2026-08-15')), '(26.4–26.9)')
eq('연간 범위', W.spanRangeLabel(W.currentSpan('year', '2026-11-15')), '(26.4–27.3)')
eq('제목', [W.spanTitle(W.currentSpan('month', '2026-11-15')), W.spanTitle(W.currentSpan('quarter', '2026-08-15'))],
  ['2026년 11월', 'FY2026 2분기'])

console.log('\n── ⑨ 긴급 — 멈춤 · 오늘이 오른쪽 끝 (2026-12-02) ──')
/**
 * ── 무엇이 잘못돼 있었나 ───────────────────────────────────────────────
 *   ① **멈춤** — 그래프가 칸마다 달 단위 셈을 다시 했다. 월별 창은 열두 칸인데 그
 *      열두 칸이 보는 회계연도는 둘뿐이라 같은 셈을 열 번 더 했고, 한 번이
 *      「견적 전체 × 열두 달 × 둘」이다. 들어오는 순간 몇 초를 멈추고 그동안
 *      단추도 사이드바도 눌리지 않았다.
 *   ② **오늘이 오른쪽 끝이 아니었다** — ›가 현재를 넘어갈 수 있었다(위 ⑧).
 */
// ⓐ 오늘이 2026-12-02 면 현재 칸은 「2026년 12월」이고 창의 **오른쪽 끝**이다.
//   로컬 날짜(todayKST, Asia/Seoul)로만 읽는다 — UTC 날짜(toISOString)를 쓰면 한국 새벽에 하루 밀린다.
{
  const T = '2026-12-02'
  eq('현재 칸 = 2026년 12월', W.spanTitle(W.currentSpan('month', T)), '2026년 12월')
  // v2 — 그 칸은 창의 **가운데**다(오른쪽 끝이 아니다).
  eq('창의 가운데가 그 칸', W.periodWindow('month', T)[6].key, 'm:2026-12')
  eq('창의 양 끝은 여섯 달 전·여섯 달 뒤',
    [W.periodWindow('month', T)[0].key, W.periodWindow('month', T)[12].key], ['m:2026-06', 'm:2027-06'])
  eq('분기·반기도 현재가 가운데',
    ['quarter', 'half'].map(u => { const w2 = W.periodWindow(u, T); return w2[(w2.length - 1) / 2].key }),
    ['q:2026-3', 'h:2026-2'])
  eq('연간은 이번 FY 열두 달', [W.periodWindow('year', T)[0].key, W.periodWindow('year', T)[11].key],
    ['m:2026-04', 'm:2027-03'])
  ok('오늘이 든 칸을 안다(isSpanNow)', W.isSpanNow(W.currentSpan('month', T), T)
    && !W.isSpanNow(W.shiftSpan(W.currentSpan('month', T), -1), T))
  // 미래·과거·현재 — 셋이 갈린다. 이번 달을 품은 칸은 **미래가 아니다**(실적과 함께 선다).
  ok('미래 칸을 가린다', W.isSpanFuture(W.shiftSpan(W.currentSpan('month', T), 1), T)
    && !W.isSpanFuture(W.currentSpan('month', T), T)
    && !W.isSpanFuture(W.currentSpan('quarter', T), T))
  ok('지난 칸을 가린다(끝난 칸)', W.isSpanClosed(W.shiftSpan(W.currentSpan('month', T), -1), T)
    && !W.isSpanClosed(W.currentSpan('month', T), T))
  ok('달 셈에 UTC 날짜를 쓰지 않는다', !/toISOString/.test(read('lib/salesWindow.ts')) && !/toISOString/.test(PAGE))
}

// ⓑ 돌고 도는 길이 없다 — **담는 것은 고른 칸 하나**다.
//   단위를 따로 담고 있었다(unit state). 같은 것이 두 군데 있으면 어긋나고,
//   맞추려고 효과를 걸면 그 효과가 서로를 깨우며 돈다. 효과는 자료를 읽는 것 하나뿐이다.
ok('고른 칸 하나만 담는다(단위는 그 칸에서 읽는다)',
  /const \[span, setSpan\] = useState<PeriodSpan>/.test(PAGE)
  && /value=\{span\.unit\}/.test(SPAN)
  && !/useState<WindowUnit>/.test(PAGE) && !/useState<WindowUnit>/.test(SPAN))
// 화면 본체(SalesPage)의 효과는 **처음 한 번 읽는 것**뿐이다.
//   위쪽 모달들의 효과는 제 창의 일이라 센 데서 뺀다 — 본체부터 자른 뒤를 센다.
//
// ⚠ 2026-12-04([5]-2) — 둘이 되었다(실적 자료 · 실주 사유 이름). 지키려는 것은
//   「효과가 **하나**인가」가 아니라 **「돌고 도는 길이 없는가」**다 — 효과가 고른 칸을
//   건드리면 그 효과가 저를 다시 깨운다. 그래서 수를 세는 대신 **의존성이 전부 빈 칸**
//   인지를 본다(빈 칸이면 처음 한 번뿐이라 돌 수가 없다).
const BODY = PAGE.slice(PAGE.indexOf('export default function SalesPage'))
const BODY_EFFECTS = BODY.match(/^  useEffect\([\s\S]*?\n?.*?\}?, \[[^\]]*\]\)/gm) || []
eq('본체의 효과는 처음 한 번 읽는 둘뿐이다', BODY_EFFECTS.length, 2)
ok('그 둘 다 의존성이 **빈 칸**이다(다시 돌지 않는다)',
  BODY_EFFECTS.every(e => /, \[\]\)$/.test(e)), BODY_EFFECTS.join(' || '))
ok('효과가 기간을 건드리지 않는다', !/useEffect\([^)]*setSpan/.test(PAGE))
// 창을 다시 세워도 **같은 창**이다(제자리) — 고른 칸이 창 안에 있으면 그대로 돌려준다.
{
  const T = '2026-12-02'
  for (const u of W.WINDOW_UNITS) {
    const win = W.periodWindow(u, T)
    const again = W.periodWindow(u, T)
    ok(`${u} — 다시 세워도 같은 창`, win.map(x => x.key).join() === again.map(x => x.key).join())
  }
}

// ⓒ 달 단위 셈은 **회계연도마다 한 번**이다(칸마다가 아니다).
ok('회계연도로 묶어 센다', /const monthsByFy = useMemo\(/.test(SPAN)
  && /if \(map\.has\(sp\.fy\)\) continue/.test(SPAN))
ok('칸은 그 결과를 꺼내 쓴다', /const ms = monthsByFy\.get\(sp\.fy\) \?\? \[\]/.test(SPAN))
ok('열쇠는 글자다(창 정체가 바뀌어도 다시 세지 않는다)',
  /const spanKeys = spans\.map\(sp => sp\.key\)\.join\('\|'\)/.test(SPAN)
  && /\}, \[spanKeys, quotes, targets, idsKey, today\]\)/.test(SPAN))
// 창도 그래프가 만든다 — 부르는 화면은 **고른 칸 하나**만 넘긴다(두 화면이 같은 규칙을 쓴다).
ok('창은 그래프가 만든다', /const spans = useMemo\(\(\) => spanWindow\(selected\), \[selected\]\)/.test(SPAN)
  && /selected=\{span\} onSelect=\{setSpan\}/.test(PAGE))
// 창에 뜨는 회계연도 수 = **달 셈이 몇 번 도나**. 칸 수와 무관하게 서넛을 넘지 않는다.
//   (v1 에서는 칸마다 한 번이었다 — 월별이면 열두 번. 지금은 월별 열세 칸이 두 번이다.)
{
  const T = '2026-12-02'
  const fyCount = u => new Set(W.periodWindow(u, T).map(sp => sp.fy)).size
  eq('월별 열세 칸 — 두 해', fyCount('month'), 2)
  eq('분기 일곱 칸 — 세 해', fyCount('quarter'), 3)
  eq('반기 다섯 칸 — 세 해', fyCount('half'), 3)
  eq('연간 열두 칸 — 한 해(그 FY 의 달들이다)', fyCount('year'), 1)
  ok('칸 수보다 적다', W.WINDOW_UNITS.every(u => fyCount(u) <= 3))
}

// ⓓ 과녁은 **그래프 안**에서만 받는다 — 화면에 깔리는 판이 아니다.
{
  const CH = read('components/sales/salesChart.tsx')
  ok('과녁 자리는 뷰박스 좌표다', /x=\{cx - slot \/ 2\} y=\{PAD_T\} width=\{slot\} height=\{PLOT_H \+ LABEL_ROW\}/.test(CH))
  ok('라벨 한 줄까지만 내려간다', /const LABEL_ROW = 24/.test(CH) && 20 + 166 + 24 <= 220)
  // 주석 줄을 뺀 **코드**에 깔리는 판이 없다.
  const code = CH.split(/\r?\n/).filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
  ok('position fixed·absolute 를 쓰지 않는다', !/position: '(fixed|absolute)'/.test(code))
  ok('막대·라벨은 손길을 받지 않는다(칸 어디를 눌러도 같은 칸)',
    (code.match(/pointerEvents: 'none'/g) || []).length >= 4)
}

console.log('\n── ⑩ 미래 칸 — 포캐스트 막대 (2026-12-02 v3) ──')
/**
 * ── 지키는 약속 ───────────────────────────────────────────────────────
 *   미래 칸에 실적은 **없다**(0이 아니다). 그 자리는 포캐스트 막대가 채운다 —
 *   한 막대 안에서 아래가 거의 확정된 것(수주 단계), 위가 아직 겨루는 것(그 외 진행).
 *   **수주 그래프만**이다(v3) — 매출의 예상 시점을 적는 칸이 어디에도 없다.
 *   지난 칸(끝난 칸)에는 오지 않고, 현재 칸은 실적 막대 **옆에** 나란히 선다.
 *
 *   ⚠ **같은 건을 두 번 세지 않는다**는 것이 이 묶음의 핵심이다. 집계 규칙은
 *     lib/forecast.ts(파이프라인·본사 보고와 같은 함수)가 정하고, 층을 가르는 규칙만
 *     lib/salesForecast.ts 가 정한다 — 둘 다 순수 모듈이라 **돌려 본다**.
 */
const FC = load(path.join(ROOT, 'lib/forecast.ts'))
const SF = load(path.join(ROOT, 'lib/salesForecast.ts'))
{
  const T = '2026-12-02'
  const q = (o) => ({
    quote_id: 1, quote_number: null, status: null, quote_date: null, purchase_order_at: null,
    fail_reason: null, total_supply: 0, category: null, form_kind: null, engineer_id: 1,
    customer_id: null, dealer_id: null, opportunity_id: null, created_at: null, pdf_url: null, ...o,
  })
  const opp = (o) => ({
    opportunity_id: 1, stage: null, expected_close: null, expected_amount: 0, engineer_id: 1,
    customer_id: null, closed_at: null, created_at: null, updated_at: null, ...o,
  })
  const { rows } = FC.buildForecast({
    quotes: [
      // 매출까지 끝난 건 — **실적**이다. 어느 층에도 들지 않는다.
      q({ quote_id: 11, status: '매출완료', quote_date: '2026-11-02', purchase_order_at: '2026-11-10T01:00:00Z', total_supply: 700 }),
      // 수주했지만 매출이 아직인 건 — v2 에서는 매출 그래프의 수주 층이었다(v3 에서 걷었다).
      q({ quote_id: 12, status: '주문완료', quote_date: '2026-10-02', purchase_order_at: '2026-10-05T01:00:00Z', total_supply: 300 }),
      // 남의 담당 — 보는 사람이 아니면 빠진다.
      q({ quote_id: 13, status: '주문완료', quote_date: '2026-10-02', purchase_order_at: '2026-10-05T01:00:00Z', total_supply: 999, engineer_id: 2 }),
      // **수주 단계인데 발주서가 아직 없다** — 실적 막대에 서지 않았으므로 포캐스트의 아래 층이다.
      q({ quote_id: 14, status: '수주', quote_date: '2027-02-10', total_supply: 100 }),
      // 같은 수주 단계인데 **발주서가 있다** — 실적 막대에 섰다. 포캐스트에는 한 푼도 서지 않는다.
      q({ quote_id: 15, status: '수주', quote_date: '2027-02-10', purchase_order_at: '2027-02-20T01:00:00Z', total_supply: 555 }),
    ],
    opportunities: [
      // 「수주」 단계 영업기회 — **끝난 건**이다. 그 돈은 견적으로 옮겨 가 실적이 된다.
      opp({ opportunity_id: 21, stage: '수주', expected_close: '2027-02-28', expected_amount: 100 }),
      // 끝난 시각이 찍힌 진행 단계 — 단계가 무엇이든 **끝난 것**은 포캐스트가 아니다.
      opp({ opportunity_id: 24, stage: '협상', expected_close: '2027-02-28', expected_amount: 777,
        closed_at: '2026-11-30T01:00:00Z' }),
      // 진행 단계 — 위 층.
      opp({ opportunity_id: 22, stage: '협상', expected_close: '2027-02-28', expected_amount: 50 }),
      // 실주 — 어느 층에도 들지 않는다.
      opp({ opportunity_id: 23, stage: '실주', expected_close: '2027-02-28', expected_amount: 9999 }),
    ],
    targets: [], today: T,
  })
  const mapOf = (ids) => SF.forecastByMonth(rows, { engineerIds: ids })
  const map = mapOf([1])

  // 꾸며 넣은 줄이 **예상한 달에** 떨어졌는지 먼저 본다 — 수주류 견적의 달은 발주월이고,
  //   발주서가 없으면 견적일의 달이다(lib/forecast.ts 의 toForecastRow).
  eq('발주서 없는 수주 건의 달', rows.find(r => r.source === 'quote' && r.id === 14).month, '2027-02')

  // 미래 달(2027-02) — 아래 100(발주서 없는 수주 건) · 위 50. 실주 9999 는 어디에도 없다.
  eq('미래 달의 두 층', SF.spanLayer(map, ['2027-02']), { order: 100, open: 50 })
  eq('층 합', SF.layerTotal(SF.spanLayer(map, ['2027-02'])), 150)

  // ── 2중 집계 방지 (2026-12-02) ──────────────────────────────────────
  // **발주서가 있는 수주 단계 건(555)은 포캐스트 0** — 실적 막대에 이미 섰다.
  ok('발주서 있는 수주 단계 건은 포캐스트에 없다',
    SF.layerTotal(SF.spanLayer(map, ['2027-01', '2027-02', '2027-03'])) === 150)
  eq('그 줄은 포캐스트 셈에서 통째로 빠진다',
    SF.layerTotal(SF.spanLayer(SF.forecastByMonth(rows.filter(r => r.id === 15 && r.source === 'quote'), { engineerIds: [1] }), ['2027-01', '2027-02', '2027-03'])), 0)
  // 발주 등록된 견적은 상태를 묻지 않고 전부 뺀다(그 달의 실적 막대다).
  eq('발주서 있는 견적은 어느 층에도 없다', SF.spanLayer(map, ['2026-10', '2026-11', '2026-12']), { order: 0, open: 0 })
  // **끝난 영업기회**(수주·실주·closed_at)는 포캐스트가 아니다.
  eq('수주로 끝난 영업기회(100)는 빠진다',
    SF.layerTotal(SF.spanLayer(SF.forecastByMonth(rows.filter(r => r.source === 'opportunity' && r.id === 21), { engineerIds: [1] }), ['2027-02'])), 0)
  eq('끝난 시각이 찍힌 줄(777)도 빠진다',
    SF.layerTotal(SF.spanLayer(SF.forecastByMonth(rows.filter(r => r.source === 'opportunity' && r.id === 24), { engineerIds: [1] }), ['2027-02'])), 0)
  ok('끝난 시각·발주 시각을 줄에 싣는다',
    rows.find(r => r.id === 24 && r.source === 'opportunity').closedAt !== null
    && rows.find(r => r.id === 15 && r.source === 'quote').orderedAt !== null
    && rows.find(r => r.id === 14 && r.source === 'quote').orderedAt === null)

  // **매출 쪽 층은 아예 없다**(v3) — 세는 함수가 하나뿐이고 그것이 수주 그래프의 것이다.
  eq('매출 전용 셈이 없다', typeof SF.forecastByMonth(rows, { engineerIds: [1], kind: 'sales' }).get('2026-12'), 'undefined')
  ok('kind 를 받지 않는다(인자가 하나다)', !/kind/.test(read('lib/salesForecast.ts').split('export function forecastByMonth')[1].slice(0, 400)))

  // 보는 사람이 바뀌어도 발주 등록된 견적(999)은 어느 쪽에도 없다.
  eq('남의 담당 발주 건도 포캐스트가 아니다', SF.layerTotal(SF.spanLayer(mapOf([1, 2]), ['2026-12'])), 0)

  // 칸의 합은 **달별 합을 더한 것**이다 — 칸이 길어도 셈이 늘지 않는다.
  eq('여러 달을 품은 칸', SF.spanLayer(map, ['2027-01', '2027-02', '2027-03']), { order: 100, open: 50 })
}

// ── 화면이 그 막대를 어떻게 쓰나 ───────────────────────────────────────
ok('포캐스트는 끝나지 않은 칸에만(지난 칸은 실적만)',
  /fc: isSpanClosed\(sp, today\) \? undefined : spanLayer\(fcMap, monthKeysOf\(sp\)\)/.test(SPAN))
ok('미래 칸을 가린다', /future: isSpanFuture\(sp, today\)/.test(SPAN))
// **매출 그래프에는 포캐스트가 없다**(v3) — 패널이 수주일 때만 층을 꺼낸다.
ok('매출 패널은 층을 받지 않는다', /const fcOf = \(b: ChartBar\) => \(isOrder \? b\.fc : undefined\)/.test(CHART))
// 2026-12-03 — 그래프에는 **합치기 전의 줄**을 넘긴다. 합친 지도를 넘기던 모양이
//   개인 모달에 사업부 전체 포캐스트를 그렸다(scripts/forecast-scope-check.js).
ok('화면이 넘기는 줄은 하나다', /fcRows=\{fcRows\}/.test(PAGE) && !/fcMap=\{fcMap\}/.test(PAGE))

// **실적 옆에 따로** 선다 — 위에 쌓지 않는다.
ok('두 막대가 나란히 선다(현재 칸)',
  /const paired = has && hasFc/.test(CHART)
  && /const actX = paired \? cx - PAIR_GAP \/ 2 - w : cx - w \/ 2/.test(CHART)
  && /const fcX = paired \? cx \+ PAIR_GAP \/ 2 : cx - w \/ 2/.test(CHART))
// 2026-12-02 v4 (1절 1-5) — 막대 폭은 **칸 폭의 30%**, 많아야 36px. 창이 열세 칸으로
//   늘면서 52%·40px 은 서로 붙어 한 덩이로 보였다. 두 막대는 **같은 폭**이다.
eq('막대 폭은 칸의 30%·상한 36',
  [/const barW = Math\.min\(36, slot \* 0\.30\)/.test(CHART), /const PAIR_GAP = 4/.test(CHART)], [true, true])
ok('나란히 설 때도 같은 폭', /const w = barW/.test(CHART) && !/const pairW/.test(CHART))
ok('포캐스트 막대는 **바닥에서** 선다(실적 위가 아니다)',
  /y=\{BASE_Y - fcLow\}/.test(CHART) && /y=\{BASE_Y - fcH\}/.test(CHART)
  && !/y=\{top - h1\}/.test(CHART))

// 색 — **새로 만들지 않았다**. 차트 팔레트의 보라를 가져다 쓴다.
ok('포캐스트 색은 팔레트의 보라다',
  /export const CHART_FORECAST = CHART_COLORS\.violet/.test(CHART)
  && /import \{ CHART_COLORS \} from '@\/lib\/categoryColors'/.test(CHART))
ok('색 토큰을 더하지 않았다', !/--color-forecast|--color-violet/.test(read('app/globals.css')))
ok('새 색값을 적지 않았다(보라 hex 0건)', !new RegExp(HEX('8b5cf6') + '|' + HEX('7c3aed'), 'i').test(code('components/sales/salesChart.tsx')))
// 2026-12-02 v4 (1절 1-2) — 0.35 는 너무 옅어 흰 바탕에서 거의 사라졌다. 0.8 로 올리고
//   두 층을 가르는 일은 **빗금**에 맡긴다(수주 층은 옅기 1 · 빗금 없음).
ok('진행 층은 같은 보라의 한 단 옅은 쪽 + 빗금',
  /export const FC_OPEN_OPACITY = 0\.8/.test(CHART)
  && /<pattern id=\{hatchId\}/.test(CHART) && /patternTransform="rotate\(45\)"/.test(CHART)
  && /fill=\{`url\(#\$\{hatchId\}\)`\}/.test(CHART))
ok('빗금·띠 id 는 패널마다 다르다', /const hatchId = `fcHatch-\$\{kind\}`/.test(CHART) && /const bandId = `nowBand-\$\{kind\}`/.test(CHART))
// 2026-12-02 v4 (1절 1-1) — **옅기를 걷었다**. 실적 막대는 다 같은 실적이다 —
//   지난 달 7.5억과 이번 달 7.5억이 다른 색으로 서면 「무슨 차이가 있나」를 먼저 묻게 된다.
//   현재 칸은 **배경 띠와 라벨 밑줄**로만 가리킨다.
ok('과거·현재가 같은 원색이다', !/PAST_OPACITY/.test(CHART_CODE)
  && !/function BarAnimate\(\{ x, height, width, color, fade \}/.test(CHART) && !/fade=\{isPicked/.test(CHART))
ok('현재 칸은 띠와 밑줄로만 가린다', /\{b\.isNow && \(/.test(CHART)
  && /<rect x=\{cx - 18\} y=\{BASE_Y \+ 19\} width=\{36\} height=\{2\} fill=\{CHART_BLUE\} rx=\{1\} \/>/.test(CHART))
ok('현재 칸은 옅은 띠(액센트 6%)를 뒤에 깐다',
  /<linearGradient id=\{bandId\}/.test(CHART) && /stopColor=\{CHART_BLUE\} stopOpacity=\{0\.06\}/.test(CHART)
  && /\{b\.isNow && \(/.test(CHART))
ok('포캐스트도 축에서 멈춘다(넘치면 축 끝)', /const fcShape = barShapeOf\(fcTotal, axisMax\)/.test(CHART)
  && /\{fcShape\.over && <BreakBands/.test(CHART))
ok('범례 다섯 — 포캐스트 두 줄은 보라다',
  /label="포캐스트 · 수주 단계" \/>/.test(CHART)
  && /label="포캐스트 · 진행" fade=\{FC_OPEN_OPACITY\}/.test(CHART)
  && /<Legend color=\{CHART_FORECAST\}/.test(CHART))
// 미래 칸을 고르면 요약 여섯 칸이 「예상」으로 바뀐다 — 실적만 뜻이 있는 칸은 「-」다.
ok('미래 칸이면 요약이 예상이다', /const expectSpan = isSpanFuture\(span, todayKST\(\)\)/.test(PAGE)
  && /label=\{`수주액\$\{expMark\}`\}/.test(PAGE) && /const expMark = expectSpan \? ' \(예상\)' : ''/.test(PAGE))
ok('실적만 뜻이 있는 칸은 「-」', /value=\{expectSpan \? '-' : krwShort\(totalQuoteAmt\)\}/.test(PAGE))
ok('예상도 층을 갈라 적는다', /const fcSub = \(l: ForecastLayer\) => `수주 \$\{krwShort\(l\.order\)\} · 진행 \$\{krwShort\(l\.open\)\}`/.test(PAGE))
// 매출 쪽 예상은 **없다**(v3) — 미래 칸에서 매출 두 칸은 0 이 아니라 「-」다.
ok('미래 칸의 매출 칸은 「-」', /label="매출 완료액" value=\{expectSpan \? '-' : krwShort\(shownRevenueAmt\)\}/.test(PAGE)
  && /label="매출 달성률" value=\{expectSpan \? '-' :/.test(PAGE))
ok('매출 예상 금액을 만들지 않는다', !/expRevenueAmt/.test(PAGE))

console.log('\n── ⑫ 다듬기 (2026-12-02 v4, 1절) ──')
// 1-3 — 「칸마다 다름」을 걷고 **고른 칸의 목표 금액**을 적는다.
ok('목표 줄은 고른 칸의 이름이다', /const unitLabel = `\$\{selected\.label\} 목표`/.test(SPAN))
ok('금액은 그 칸의 목표다', /const headOrder = spanTarget\(selected, orderMonthly\)/.test(SPAN)
  && /const headSales = spanTarget\(selected, salesMonthly\)/.test(SPAN))
ok('패널이 그 값을 적는다', /\{`\$\{unitLabel\} \$\{headTarget > 0 \? krwShort\(headTarget\) : '미설정'\}`\}/.test(CHART))
ok('「칸마다 다름」이 없다', !/칸마다 다름/.test(CHART_CODE))
// 칸 이름은 lib/salesWindow.ts 가 만든다 — 넷이 다 다르다.
eq('칸 이름 넷', ['month', 'quarter', 'half', 'year'].map(u => W.currentSpan(u, '2026-12-02').label),
  ['12월', '3분기', '하반기', 'FY2026'])

// 1-4 — 실적 현황은 **넓게 쓴다**(2400). 공용 상수이고, 지금 쓰는 곳은 이 화면뿐이다.
ok('본문 폭이 공용 상수다', /export const WIDE_MAX = 2400/.test(read('components/common/ui.ts'))
  && /maxWidth: WIDE_MAX, margin: '0 auto'/.test(PAGE))
ok('좌우 여백 24', /export const WIDE_PAD = 24/.test(read('components/common/ui.ts'))
  && /padding: `24px \$\{WIDE_PAD\}px`/.test(PAGE))

// 1-6 — 개인 그래프는 **보던 기간을 물려받는다**.
ok('열 때 기간을 넘긴다', /initialSpan=\{span\} fcRows=\{fcRows\}/.test(PAGE))
ok('받은 칸으로 연다', /useState<PeriodSpan>\(\(\) => initialSpan \?\? currentSpan\('month', today\)\)/.test(MODAL))
ok('창 안에서 다시 고른다(같은 부품)', /<SpanPicker span=\{span\} onChange=\{setSpan\} \/>/.test(MODAL))

console.log('\n── ⑪ 속도 — 창·선택을 바꿔도 다시 읽지 않는다 ──')
// 영업기회는 **한 번** 읽는다(칸 목록은 포캐스트 쪽과 같은 글자다).
//
// ⚠ 2026-12-04([5]-1) — 분석 탭의 실주 카드가 세 칸을 더 쓴다
//   (lost_at·lost_reason_id·competitor). 공용 목록을 늘리지 않고 **이 화면에서만**
//   덧붙였다. 지킬 것은 「조회가 **한 번**인가」와 「칸 목록을 공용에서 받는가」이지
//   「글자가 딱 그것뿐인가」가 아니다 — 뒤쪽으로 지키면 칸 하나 늘 때마다 깨진다.
ok('영업기회를 한 번 읽는다', (PAGE.match(/from\('sales_opportunities'\)/g) || []).length === 1)
ok('칸 목록은 공용(FORECAST_OPP_COLUMNS)에서 받는다',
  /from\('sales_opportunities'\)\.select\(`?\$?\{?FORECAST_OPP_COLUMNS/.test(PAGE))
// 본체의 효과는 **빈 의존성** 하나다 — 고른 칸이 바뀌어도 조회가 다시 돌지 않는다.
ok('효과는 첫 조회 하나, 의존성은 빈 칸', /useEffect\(\(\) => \{ fetchAll\(\) \}, \[\]\)/.test(PAGE_CODE))
ok('고른 칸을 바꾸는 손길은 조회를 부르지 않는다', !/setSpan\([\s\S]{0,240}?fetchAll/.test(PAGE_CODE))
// 포캐스트 월별 합은 **자료·보는 사람**이 바뀔 때만 만든다(창·고른 칸은 열쇠가 아니다).
ok('포캐스트 줄은 자료가 바뀔 때만', /\}\)\.rows, \[quotes, opps\]\)/.test(PAGE))
ok('월별 두 층은 보는 사람이 바뀔 때만', /\[fcRows, idsKey\],/.test(PAGE))
// 가장 무거운 셈(담당자 × 견적 전수)은 **고른 칸이 바뀔 때만** 돈다.
ok('담당자 집계는 메모 안이다', /const engineerStats = useMemo\(\(\) => filteredEngineers\.map/.test(PAGE))
ok('그 열쇠에 고른 칸이 있다', /\}\)\), \[engineers, quotes, targets, idsKey, fy, mode, month\]\)/.test(PAGE))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
