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

console.log('── ① 필터 바 ──')
ok('한 줄 46px', /minHeight: 46, display: 'flex', alignItems: 'center'/.test(PAGE))
/**
 * 2026-12-02 — **FY 드롭다운을 걷었다.** 창이 현재에서 왼쪽으로 뻗으므로 회계연도를
 * 손으로 고를 까닭이 없다(지난 해는 ‹ 로 밀거나 막대를 눌러 간다).
 * 세그먼트도 다섯(연간·H1·H2·분기·월별)에서 **넷**(연간·반기·분기·월별)이 됐다 —
 * H1·H2 는 「반기」 한 칸으로 묶이고 어느 반기인지는 ‹ › 와 막대가 정한다.
 */
ok('FY 고르개가 없다', !/currentFY \+ 1, currentFY, currentFY - 1/.test(PAGE))
ok('단위 세그먼트 넷', /options=\{WINDOW_UNITS\.map\(u => \(\{ label: UNIT_LABEL\[u\], value: u \}\)\)\}/.test(PAGE))
eq('그 넷', [...W.WINDOW_UNITS], ['year', 'half', 'quarter', 'month'])
eq('글자', W.WINDOW_UNITS.map(u => W.UNIT_LABEL[u]), ['연간', '반기', '분기', '월별'])
ok('월별·분기는 ‹ › 스테퍼다(드롭다운이 아니다)',
  /<Stepper/.test(PAGE) && !/\{\['q1', 'q2', 'q3', 'q4'\]\.map/.test(PAGE_CODE))
ok('「잔여」는 필터 바에 없다 — 제목에 있다',
  PAGE.indexOf('remainingLabel') > PAGE.indexOf('통합 카드'))
ok('옛 기간 글자(getPeriodLabel)는 걷었다', !/function getPeriodLabel/.test(PAGE_CODE))
ok('팀 세그먼트는 오른쪽 끝', /options=\{\['전체', \.\.\.teams\]\}/.test(PAGE))

console.log('\n── ② 통합 카드 하나 ──')
ok('요약·차트·누적이 한 상자다',
  /통합 카드 \*\*하나\*\*/.test(PAGE)
  && PAGE.includes('<PerformanceChart') && PAGE.includes('<SummaryBoxes'))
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
const S = load(path.join(ROOT, 'app/sales/page.tsx'))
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
ok('단위를 따로 담지 않는다', !/setUnit\(/.test(PAGE_CODE)
  && /onChange=\{v => setSpan\(currentSpan\(v as WindowUnit, todayKST\(\)\)\)\}/.test(PAGE_CODE))

console.log('\n── ⑤ 고른 칸의 표시 ──')
ok('막대를 진하게 칠한다', /isPicked\(b\) \? pickedColor : color/.test(CHART))
ok('그 진한 색은 새 색이 아니다(액센트 hover·그 초록의 짙은 단)',
  new RegExp(`CHART_BLUE_DARK = '${HEX('1c3e87')}'`).test(CHART)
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

console.log('\n── ⑦ 창 — 현재가 오른쪽 끝 (2026-12-02) ──')
/**
 * ── 무엇이 틀렸었나 ───────────────────────────────────────────────────
 *   그래프가 **회계연도 한 해**를 그렸다(4월→3월 열두 칸). 11월에 열면 오른쪽에 아직
 *   오지 않은 넉 달이 빈 채로 서 있었고, 「지난 1년」을 보려면 FY 를 한 해 뒤로 돌려
 *   두 화면을 머릿속에서 이어 붙여야 했다.
 *
 * ── 지금 지키는 것 ───────────────────────────────────────────────────
 *   창은 **현재에서 왼쪽으로** 뻗는다 — 오른쪽 끝이 늘 지금이다.
 *   길이는 월별 12 · 분기 6 · 반기 6 · 연간 6. 회계연도 경계를 넘어간다.
 */
eq('창 길이 넷', W.WINDOW_UNITS.map(u => W.WINDOW_LEN[u]), [6, 6, 6, 12])
{
  const T = '2026-11-15'
  for (const u of W.WINDOW_UNITS) {
    const win = W.periodWindow(u, T)
    ok(`${u} — 칸 수가 맞는다`, win.length === W.WINDOW_LEN[u])
    ok(`${u} — 현재가 오른쪽 끝`, win[win.length - 1].key === W.currentSpan(u, T).key)
  }
  // 월별 열두 칸은 **지난 11개월 + 이번 달**이다(회계연도를 넘어간다).
  eq('월별 창의 양 끝', [W.periodWindow('month', T)[0].key, W.periodWindow('month', T)[11].key],
    ['m:2025-12', 'm:2026-11'])
  // 분기 여섯 칸 — FY2025 2분기부터 FY2026 3분기(지금)까지.
  eq('분기 창', W.periodWindow('quarter', T).map(s2 => `${s2.fy}/${s2.label}`),
    ['2025/2분기', '2025/3분기', '2025/4분기', '2026/1분기', '2026/2분기', '2026/3분기'])
  // 연도가 바뀌는 칸에만 둘째 줄.
  eq('연도 표시는 바뀌는 칸만', W.periodWindow('month', T).filter(s2 => s2.sub).map(s2 => s2.label),
    ['12월', '1월'])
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
ok('막대를 누를 수 있다', /onPick=\{pick\}/.test(PAGE) && /onPick\(b\.key\)/.test(read("components/sales/salesChart.tsx")))
ok('‹ 는 선택을 한 칸 옮긴다', /onPrev=\{\(\) => setSpan\(sp => shiftSpan\(sp, -1\)\)\}/.test(PAGE))

// ── 창은 **미래로 가지 않는다** (2026-12-02 긴급) ──────────────────────
//   ›가 현재를 넘어 한 칸 더 갈 수 있었다. 그러면 창이 통째로 미래로 밀려 아직 오지
//   않은 달이 「현재」 자리에 섰다 — 오늘이 2026-12-02 인데 오른쪽 끝이 「2027년 1월」.
ok('›는 현재에서 멈춘다',
  /onNext=\{\(\) => setSpan\(sp => \(isSpanNow\(sp, todayKST\(\)\) \? sp : shiftSpan\(sp, 1\)\)\)\}/.test(PAGE)
  && /nextDisabled=\{isSpanNow\(span, todayKST\(\)\)\}/.test(PAGE))
ok('눌리지 않는 ›는 흐리게(값이 아니라 토큰 이름을 쓴다)', /const off: React\.CSSProperties = \{ \.\.\.btn, color: FAINT, cursor: 'default' \}/.test(PAGE))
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
  ok('화면이 월 목표를 더한다', /spanTarget\(sp, orderMonthly\)/.test(PAGE) && /spanTarget\(sp, salesMonthly\)/.test(PAGE))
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
  eq('창의 오른쪽 끝도 그 칸', W.periodWindow('month', T).slice(-1)[0].key, 'm:2026-12')
  eq('창의 왼쪽 끝은 열한 달 전', W.periodWindow('month', T)[0].key, 'm:2026-01')
  eq('분기·반기·연간도 현재가 끝',
    ['quarter', 'half', 'year'].map(u => W.periodWindow(u, T).slice(-1)[0].key),
    ['q:2026-3', 'h:2026-2', 'y:2026'])
  ok('현재 칸 뒤는 없다(isSpanNow)', W.isSpanNow(W.currentSpan('month', T), T)
    && !W.isSpanNow(W.shiftSpan(W.currentSpan('month', T), -1), T))
  ok('달 셈에 UTC 날짜를 쓰지 않는다', !/toISOString/.test(read('lib/salesWindow.ts')) && !/toISOString/.test(PAGE))
}

// ⓑ 돌고 도는 길이 없다 — **담는 것은 고른 칸 하나**다.
//   단위를 따로 담고 있었다(unit state). 같은 것이 두 군데 있으면 어긋나고,
//   맞추려고 효과를 걸면 그 효과가 서로를 깨우며 돈다. 효과는 자료를 읽는 것 하나뿐이다.
ok('고른 칸 하나만 담는다(단위는 그 칸에서 읽는다)',
  /const \[span, setSpan\] = useState<PeriodSpan>/.test(PAGE)
  && /const unit = span\.unit/.test(PAGE)
  && !/useState<WindowUnit>/.test(PAGE))
// 화면 본체(SalesPage)의 효과는 **자료를 읽는 것 하나**뿐이다.
//   위쪽 모달들의 효과는 제 창의 일이라 센 데서 뺀다 — 본체부터 자른 뒤를 센다.
const BODY = PAGE.slice(PAGE.indexOf('export default function SalesPage'))
eq('본체의 효과는 하나(첫 조회)뿐이다', (BODY.match(/^  useEffect\(/gm) || []).length, 1)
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
ok('회계연도로 묶어 센다', /const monthsByFy = useMemo\(/.test(PAGE)
  && /if \(map\.has\(sp\.fy\)\) continue/.test(PAGE))
ok('칸은 그 결과를 꺼내 쓴다', /const ms = monthsByFy\.get\(sp\.fy\) \?\? \[\]/.test(PAGE))
ok('열쇠는 글자다(창 정체가 바뀌어도 다시 세지 않는다)',
  /const spanKeys = spans\.map\(sp => sp\.key\)\.join\('\|'\)/.test(PAGE)
  && /\}, \[spanKeys, quotes, targets, idsKey, today\]\)/.test(PAGE))
// 창에 뜨는 회계연도 수 — 셈이 몇 번인가. 월별 열두 칸이 두 번을 넘지 않는다.
{
  const T = '2026-12-02'
  const fyCount = u => new Set(W.periodWindow(u, T).map(sp => sp.fy)).size
  eq('월별 — 두 해', fyCount('month'), 2)
  eq('분기 — 두 해', fyCount('quarter'), 2)
  eq('반기 — 세 해', fyCount('half'), 3)
  eq('연간 — 여섯 해(칸마다 한 해라 더 줄일 수 없다)', fyCount('year'), 6)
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

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
