// 홈의 「내 실적」 그래프 — **실적 현황과 한 부품**이다 (2026-12-02).
//
//   node scripts/home-check.js
//
// ── 무엇이 잘못돼 있었나 ──────────────────────────────────────────────────
//   홈에서 카드를 누르면 **FY 열두 달 고정** 그래프가 떴다. 기간을 바꿀 길이 없어
//   「이번 달 내 수주가 어떻게 되고 있나」를 보려면 실적 현황으로 건너가야 했고,
//   그쪽에는 창·포캐스트 막대·색이 새로 들어왔는데 홈 그래프만 옛 그림으로 남았다.
//
// ── 지금 지키는 것 ────────────────────────────────────────────────────────
//   ① 세그먼트 넷(연간·반기·분기·월별) + ‹ › + 막대 클릭 — 실적 현황과 **같은 부품**
//      (components/sales/SpanChart.tsx 의 SpanPicker·SpanChart).
//   ② 창 규칙(13·7·5·FY12 · 현재 정중앙)·포캐스트 막대·색을 **다시 구현하지 않는다**.
//   ③ 기본 단위는 **월별**. 머리줄(상단 요약)은 **고른 기간** 기준이다.
//   ④ 포캐스트는 **내 담당 건만**.

const load = module.require.bind(module)
const path = load('path')
const fs = load('fs')
const ROOT = path.join(__dirname, '..')

let fails = 0
const ok = (name, cond, hint) => {
  if (cond) console.log(`OK   ${name}`)
  else { fails++; console.error(`FAIL ${name}${hint ? `  — ${hint}` : ''}`) }
}
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
/** 주석을 뺀 코드 — 「이 글자가 없어야 한다」는 제 설명에 걸리지 않게 이것으로 본다. */
const code = p => read(p)
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split(/\r?\n/).map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')

const MODAL = read('components/sales/EngineerChartModal.tsx')
const MODAL_CODE = code('components/sales/EngineerChartModal.tsx')
const SPAN = read('components/sales/SpanChart.tsx')
const CARDS = read('components/dashboard/HomeCards.tsx')
const PAGE = read('app/dashboard/page.tsx')

console.log('── ① 고르는 줄 — 실적 현황과 같은 부품 ──')
ok('공용 부품을 들여온다',
  /import \{ SpanChart, SpanPicker \} from '@\/components\/sales\/SpanChart'/.test(MODAL))
ok('세그먼트 넷 + ‹ › 이 선다', /<SpanPicker span=\{span\} onChange=\{setSpan\} \/>/.test(MODAL))
ok('막대 클릭도 같은 부품이 받는다', /<SpanChart/.test(MODAL) && /onSelect=\{setSpan\}/.test(MODAL))
// 실적 현황도 **같은 둘**을 쓴다 — 한쪽만 바뀌는 일이 없도록.
ok('실적 현황도 같은 둘을 쓴다',
  /import \{ SpanChart, SpanPicker \} from '@\/components\/sales\/SpanChart'/.test(read('app/sales/page.tsx')))

console.log('\n── ② 중복 구현 0 ──')
// 그리는 일은 공용 부품이 한다 — 모달이 패널·축·창·막대를 **직접** 만들지 않는다.
ok('패널을 직접 그리지 않는다', !/<ChartPanel/.test(MODAL_CODE))
ok('축을 직접 재지 않는다', !/axisMaxOf/.test(MODAL_CODE))
ok('달 단위 셈을 직접 하지 않는다', !/unitBars/.test(MODAL_CODE))
ok('창을 직접 만들지 않는다', !/spanWindow|periodWindow|WINDOW_LEN/.test(MODAL_CODE))
ok('포캐스트 층을 직접 세지 않는다', !/forecastByMonth/.test(MODAL_CODE))
// 창·막대·포캐스트는 한곳에 있다.
ok('그 일은 공용 부품이 한다',
  /const spans = useMemo\(\(\) => spanWindow\(selected\), \[selected\]\)/.test(SPAN)
  && /<ChartPanel kind="order"/.test(SPAN) && /<ChartPanel kind="sales"/.test(SPAN))

console.log('\n── ③ 기본 단위는 월별 · 머리줄은 고른 기간 ──')
// 2026-12-02 v4(1절 1-6) — 부르는 화면이 보던 칸을 물려받는다. 홈은 주지 않으므로 월별이다.
ok('기본은 월별(물려받은 칸이 없으면)', /useState<PeriodSpan>\(\(\) => initialSpan \?\? currentSpan\('month', today\)\)/.test(MODAL))
ok('머리줄이 고른 기간을 말한다', /\{spanTitle\(span\)\} 실적/.test(MODAL)
  && /\{spanRangeLabel\(span\)\}/.test(MODAL))
ok('목표도 그 기간 몫이다', /spanTarget\(span, \(\) => Math\.round\(\(sum\[field\] \|\| 0\) \/ 12\)\)/.test(MODAL))
ok('「FY 월별 실적」 고정 글자는 걷었다', !/FY\{fy\} 월별 실적/.test(MODAL))
// 아래 다섯 칸은 **연간 누적**이다(기간을 바꿔도 그대로 — 실적 현황과 같다).
ok('연간 누적 다섯 칸은 그대로', /<SummaryBoxes sum=\{sum\} \/>/.test(MODAL))

console.log('\n── ④ 포캐스트는 내 담당 건만 ──')
/**
 * 2026-12-03 — **범위를 넘기는 모양이 바뀌었다.** 전에는 화면이 미리 합친 지도
 * (fcMap)를 넘겼는데, 그 모양이 실적 현황 쪽에서 사고를 냈다 — 개인 모달이 사업부
 * 전체 포캐스트를 그렸다(조진행 — 영업기회 0건인데 12월 12.6억).
 * 이제 그래프가 **줄**을 받아 **제 범위로** 합친다(scripts/forecast-scope-check.js).
 */
ok('내 번호 하나로 센다', /scope=\{\{ kind: 'engineer', engineerId: engineer\.engineer_id \}\}/.test(MODAL))
ok('홈이 포캐스트 줄을 만들어 넘긴다',
  /const fcRows = useMemo\(\(\) => buildForecast\(\{/.test(CARDS)
  && /fcRows=\{fcRows\}/.test(CARDS))
ok('집계 규칙은 공용 모듈이다(새로 만들지 않는다)', /from '@\/lib\/forecast'/.test(CARDS))
ok('홈이 영업기회를 넘긴다', /opportunities=\{cards\.opportunities\.data\}/.test(PAGE))
ok('그 조회가 예상 마감월을 읽는다',
  /expected_close/.test(read('hooks/dashboard/useDashboardCards.ts')))
ok('주지 않으면 미래 칸이 빈다(빈 줄 하나)', /const EMPTY_FC: readonly ForecastRow\[\] = \[\]/.test(MODAL))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
