// 분석 탭 — **집계가 맞나 · 빈 카드가 거짓말하지 않나** (2026-12-04, 야간 7부-2 [5]-1).
//
//   node scripts/sales-analytics-check.js
//
// ── 이 화면이 틀리는 길은 둘이다 ───────────────────────────────────────────
//   ① 수를 잘못 센다      — 평균을 합계인 양 적는 자리가 많다(아래 ③).
//   ② **거짓말로 비운다**  — 자료가 없는데 0 을 그리거나, 빈 카드를 숨겨 버린다.
//      숨기면 「우리는 그걸 안 본다」가 되고 영영 안 찬다.
//
// 키도 서버도 없이 돈다 — 순수 함수를 그대로 돌리고 화면 쪽은 글자 검사다.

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
/** 주석을 뺀 코드 — 「이 글자가 없어야 한다」가 제 설명에 걸리지 않게. */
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

const A = load(path.join(ROOT, 'lib/salesAnalytics.ts'))
const PAGE = code('app/sales/page.tsx')
const PANEL = code('components/sales/analytics/AnalyticsPanel.tsx')
const CARD = code('components/sales/analytics/AnalyticsCard.tsx')
const BARS = code('components/sales/analytics/RankBars.tsx')

const label = c => ({ EQ: '장비', SV: '서비스' }[c] ?? c)
const q = (o) => ({ quote_id: o.id, quote_number: `Q-${o.id}`, total_supply: o.s, ...o })

console.log('── ① 등록표 — 카드가 몇 장이고 몇 장이 그려지나 ──')
eq('구역 다섯', A.ANALYTICS_SECTIONS.map(s => s.id), ['mix', 'profit', 'pipeline', 'lost', 'service'])
eq('카드 스물둘', A.ANALYTICS_CARDS.length, 22)
// 지시의 목록 그대로인지 — 구역마다 몇 장인가.
eq('구역별 장수', A.ANALYTICS_SECTIONS.map(s => A.cardsOf(s.id).length), [7, 3, 4, 4, 4])
eq('id 가 겹치지 않는다', new Set(A.ANALYTICS_CARDS.map(c => c.id)).size, 22)
ok('카드마다 **묻는 말**이 있다', A.ANALYTICS_CARDS.every(c => c.ask && c.ask.length > 3),
  '제목만으로는 무엇을 세는지 모른다')
// ⚠ `later` 는 **무엇이 더 필요한지**를 적어야 한다. 안 적으면 빈 카드가 그냥 빈 카드다.
ok('아직 못 그리는 카드는 까닭을 적었다',
  A.ANALYTICS_CARDS.filter(c => c.status === 'later').every(c => !!c.needs))
// ⚠ `needs`·`ask` 는 **화면에 그대로 뜨는 글자**다. 별표는 굵게가 아니라 별표로 보이고,
//   「[5]-2」 같은 우리끼리의 말은 받는 사람이 모른다.
const faces = A.ANALYTICS_CARDS.flatMap(c => [c.ask, c.needs ?? ''])
ok('화면 글자에 마크다운 별표가 없다', faces.every(t => !t.includes('**')))
ok('화면 글자에 절 번호가 없다', faces.every(t => !/\[\d\]-\d/.test(t)),
  '「[5]-2」는 우리끼리의 말이다')
// 「다 됐다」고 적어 두고 빈 카드를 내보내지 않는다 — 수를 센다.
eq('지금 그려지는 장수', A.analyticsReadyCount(), { ready: 10, total: 22 })

console.log('\n── ② 「자료 쌓이는 중」 — 숫자를 지어내지 않는다 ──')
eq('기준일', A.ANALYTICS_BASELINE, '2026-12-04')
eq('적는 글', A.collectingNote(2, 238), '자료 쌓이는 중 — 2/238건(기준일 12-04 이후)')
// ⚠ 0 건이어도 **같은 모양**이다. 「아직 없음」으로 바꾸면 세고 있다는 사실이 사라진다.
eq('0 건도 같은 모양', A.collectingNote(0, 0), '자료 쌓이는 중 — 0/0건(기준일 12-04 이후)')
// ⚠ 기준일 **전** 건은 분모에 넣지 않는다 — 넣으면 영영 0.8% 다.
ok('기준일 당일은 센다', A.afterBaseline('2026-12-04'))
ok('기준일 다음날도 센다', A.afterBaseline('2026-12-05T09:00:00+09:00'))
ok('기준일 전날은 세지 않는다', !A.afterBaseline('2026-12-03'))
ok('날짜가 없으면 세지 않는다', !A.afterBaseline(null) && !A.afterBaseline(''))

console.log('\n── ③ 집계 ──')
const ROWS = [
  q({ id: 1, s: 100, category: 'EQ', dealer_id: 7, customer_id: 11, customers: { company_name: '가나다' }, total_profit: 10, profit_rate: 10, form_kind: 'general20' }),
  q({ id: 2, s: 300, category: 'EQ', dealer_id: null, customer_id: 12, customers: { company_name: '라마바' }, total_profit: 15, profit_rate: 5, form_kind: null }),
  q({ id: 3, s: 600, category: 'SV', dealer_id: null, customer_id: 13, customers: { company_name: '사아자' }, total_profit: 300, profit_rate: 50, form_kind: null }),
  q({ id: 4, s: 50, category: null, dealer_id: null, customer_id: null, customers: null, total_profit: null, profit_rate: null, form_kind: null }),
]
eq('분류별 — 값 큰 차례', A.byCategory(ROWS, label).map(s => [s.label, s.value, s.count]),
  [['서비스', 600, 1], ['장비', 400, 2], ['(미입력)', 50, 1]])
// ⚠ 빈 칸은 **맨 뒤**다. 값이 커도 「아직 안 적었다」가 1위로 서면 표가 거짓말을 한다.
const BLANK_BIG = [...ROWS, q({ id: 5, s: 9999, category: null, total_supply: 9999 })]
eq('빈 칸은 값이 커도 맨 뒤', A.byCategory(BLANK_BIG, label).map(s => s.label).at(-1), '(미입력)')
eq('양식별', A.byForm(ROWS, f => f === 'general20').map(s => [s.label, s.count]),
  [['일반 견적서', 3], ['20 견적서', 1]])
eq('대리점 vs 직판', A.byChannel(ROWS).map(s => [s.label, s.value]), [['직판', 950], ['대리점', 100]])
// ⚠ 두 갈래뿐인 카드는 **없는 쪽도 자리를 남긴다.** 한쪽이 사라지면 막대가 하나만 서서
//   「전부 그쪽이다」로 읽힌다 — 0 건이라는 사실이 사라지는 게 아니라 **뒤집혀 보인다**.
const ONLY_DIRECT = [q({ id: 31, s: 10, dealer_id: null, form_kind: null })]
eq('대리점이 0 건이어도 줄은 남는다', A.byChannel(ONLY_DIRECT).map(s => [s.label, s.value]),
  [['직판', 10], ['대리점', 0]])
eq('20 견적서가 0 건이어도 줄은 남는다', A.byForm(ONLY_DIRECT, f => f === 'general20').map(s => [s.label, s.value]),
  [['일반 견적서', 10], ['20 견적서', 0]])
eq('줄이 없어도 두 줄', A.byChannel([]).map(s => s.label), ['대리점', '직판'])
eq('고객별 이름', A.byCustomer(ROWS).map(s => s.label), ['사아자', '라마바', '가나다', '(미입력)'])

// ⚠ 「상위 20%」는 **고객 수**의 20% 다. 올림하지 않으면 네 곳에서 0 곳이 되어 늘 0% 다.
const par = A.paretoOf(A.byCustomer(ROWS))
eq('20/80 — 세 곳 중 한 곳', [par.topCount, par.total], [1, 3])
eq('20/80 — 그 한 곳의 몫', par.share, 60)   // 600 / 1000
eq('자료가 없으면 0 이 아니라 **없음**', A.paretoOf([]), { topCount: 0, total: 0, topValue: 0, allValue: 0, share: 0 })
// 수요처가 빈 줄은 「한 고객」이 아니다 — 분모에 넣으면 20% 경계가 밀린다.
ok('미입력은 고객 수에 들지 않는다', A.paretoOf(A.byCustomer(ROWS)).total === 3)

// ⚠⚠ 이익률은 **건별 평균이 아니라 합계로 나눈 값**이다.
//   장비 두 건: 10/100 = 10% 와 15/300 = 5%. 평균은 7.5% 지만 실제는 25/400 = 6.3% 다.
const pc = A.profitByCategory(ROWS, label)
eq('분류별 이익률 — 합계로 나눈다', pc.map(s => [s.label, s.rate]), [['서비스', 50], ['장비', 6.3]])
eq('원가를 모르는 건은 **빠진다**(분모에도)', pc.length, 2)
eq('건수도 그 기준', pc.find(s => s.label === '장비').count, 2)

const bk = A.profitBuckets(ROWS)
eq('구간은 여섯 — 빈 구간도 자리를 남긴다', bk.length, 6)
eq('구간별 건수', bk.map(s => s.value), [0, 1, 1, 0, 0, 1])
// 경계는 아래를 포함한다 — 10% 는 「10~20」이지 「0~10」이 아니다.
eq('경계는 아래 포함', A.profitBuckets([q({ id: 9, s: 10, total_profit: 1, profit_rate: 10 })]).map(s => s.value), [0, 0, 1, 0, 0, 0])
eq('마이너스도 센다', A.profitBuckets([q({ id: 9, s: 10, total_profit: -1, profit_rate: -5 })])[0].value, 1)

const low = A.lowProfitRows(ROWS)
// 경계는 **미만**이다 — 딱 10% 인 Q-1 은 「낮은 건」이 아니다(경고를 남발하지 않는다).
eq('이익률 10% 미만만', low.map(r => r.quoteNumber), ['Q-2'])
const LOW3 = [
  q({ id: 21, s: 100, total_profit: 1, profit_rate: 1 }),
  q({ id: 22, s: 900, total_profit: 9, profit_rate: 1 }),
  q({ id: 23, s: 500, total_profit: 5, profit_rate: 1 }),
]
// ⚠ **금액 큰 차례**다. 작은 건부터 보여 주면 큰 손실이 아래로 밀려 눈에 안 띈다.
eq('금액 큰 차례', A.lowProfitRows(LOW3).map(r => r.quoteNumber), ['Q-22', 'Q-23', 'Q-21'])
eq('몇 줄만 보여 준다', A.lowProfitRows(LOW3, 2).length, 2)
eq('50% 건은 들지 않는다', low.every(r => r.rate < 10), true)
eq('원가 없는 건도 들지 않는다', low.some(r => r.quoteId === 4), false)

console.log('\n── ④ 화면 — 두 탭이 **같은 줄**을 본다 ──')
// ⚠ 분석 탭이 따로 거르면 같은 기간에 두 수가 뜬다. 받는 줄은 실적 탭이 보는 그 줄이다.
ok('분석 탭은 scopedOrderQuotes 를 그대로 받는다', /orderQuotes=\{scopedOrderQuotes\}/.test(PAGE))
ok('분석 탭이 따로 거르지 않는다', !/AnalyticsPanel[\s\S]{0,300}\.filter\(/.test(PAGE))
ok('탭이 둘이다', /const SALES_TABS = \['실적', '분석'\] as const/.test(PAGE))
ok('처음에는 실적 탭', /useState<SalesTab>\('실적'\)/.test(PAGE))
// 필터 바는 **두 탭이 함께** 쓴다 — 탭 안에 들어가면 분석 탭에서 기간을 못 고른다.
ok('필터 바는 탭 바깥이다', PAGE.indexOf('<SpanPicker') < PAGE.indexOf("{tab === '실적' ?"))
ok('팀 세그먼트도 바깥이다', PAGE.indexOf('<SegmentedControl') < PAGE.indexOf("{tab === '실적' ?"))

console.log('\n── ⑤ 실주 카드가 세는 수 ──')
// 기준일 이후만 분모다. 팀 필터도 그대로 탄다(분석이 실적과 같은 범위를 봐야 한다).
ok('기준일 이후만 센다', /afterBaseline\(o\.lost_at, ANALYTICS_BASELINE\)/.test(PAGE))
ok('팀 필터를 그대로 탄다', /teamFilter \? \(o\.engineer_id != null && filteredEngineerIds\.includes/.test(PAGE))
ok('사유는 id 로 센다(글자가 아니다)', /lost_reason_id != null/.test(PAGE))
ok('경쟁사는 공백만 있는 칸을 세지 않는다', /String\(o\.competitor \?\? ''\)\.trim\(\) !== ''/.test(PAGE))
// 조회를 더 내지 않는다 — 포캐스트와 **같은 응답**에서 갈라 쓴다.
eq('sales_opportunities 를 읽는 자리는 하나다', (PAGE.match(/from\('sales_opportunities'\)/g) || []).length, 1)
ok('그 조회에 실주 세 칸을 덧붙였다', /lost_at, lost_reason_id, competitor/.test(PAGE))

console.log('\n── ⑥ 빈 카드를 **지우지 않는다** ──')
// 숨기면 「우리는 그걸 안 본다」가 되고 영영 안 찬다. 자리를 두고 까닭을 적는다.
ok('구역의 카드를 **전부** 그린다', /cardsOf\(s\.id\)\.map/.test(PANEL))
ok('status 로 걸러 내지 않는다', !/cardsOf\(s\.id\)[\s\S]{0,80}\.filter\(/.test(PANEL))
ok('몇 장이 그려지는지 숨기지 않는다', /장 그려짐/.test(PANEL))
// ⚠ 「자료 쌓이는 중」과 「아직 읽지 않는 자료」는 **다른 말**이다 — 할 일이 누구 것인지 다르다.
ok('빈 까닭을 둘로 가른다', /자료 쌓이는 중/.test(CARD) && /아직 읽지 않는 자료/.test(CARD))
ok('later 카드는 무엇이 필요한지 적는다', /spec\.needs/.test(CARD))

console.log('\n── ⑦ 색·모양 ──')
// 새 색을 만들지 않는다. 한 카드 안에서 조각을 색으로 가르지도 않는다.
ok('막대는 CHART_COLORS 에서 색을 받는다', /CHART_COLORS\.blue/.test(BARS))
ok('새 hex 를 적지 않았다', !/#[0-9a-fA-F]{3,6}/.test(BARS) && !/#[0-9a-fA-F]{3,6}/.test(CARD))
ok('패널도 새 hex 가 없다', !/#[0-9a-fA-F]{3,6}/.test(PANEL))
ok('radius 는 토큰이다', /R\.(tag|tile|card|pill|control)/.test(BARS))
// 0 으로 나누지 않는다 — 전부 0 인 카드에서 NaN% 막대가 뜨던 자리다.
ok('0 으로 나누지 않는다', /Math\.max\(1, \.\.\.rows\.map/.test(BARS))


console.log('\n── ⑧ 깔때기 — **단계 차례가 곧 뜻**이다 ──')
// ⚠ 값 큰 차례로 세우면 「어디에서 줄어드나」가 보이지 않는다. 0 건인 단계도 남긴다.
const OPPS = [
  { opportunity_id: 1, stage: '상담', expected_amount: 100, closed_at: null },
  { opportunity_id: 2, stage: '협상', expected_amount: 900, closed_at: null },
  { opportunity_id: 3, stage: '협상', expected_amount: 50, closed_at: null },
  { opportunity_id: 4, stage: '수주', expected_amount: 500, closed_at: '2026-11-01' },
  { opportunity_id: 5, stage: '협상', expected_amount: 700, closed_at: '2026-11-02' },
]
const fun = A.funnelOf(OPPS)
eq('칸은 넷 — 단계 차례 그대로', fun.map(s => s.label), ['상담', '사양검토', '견적제출', '협상'])
eq('0 건인 단계도 남는다', fun.map(s => s.count), [1, 0, 0, 2])
eq('금액도 함께 센다', fun.map(s => s.value), [100, 0, 0, 950])
// ⚠ **닫힌 건은 서지 않는다** — 「지금 몇 건이 서 있나」를 묻는 그림이다.
ok('닫힌 건은 빠진다', A.openOpps(OPPS).length === 3)
ok('깔때기 밖 단계(수주·실주)도 빠진다', !A.openOpps(OPPS).some(o => o.stage === '수주'))
eq('줄이 없어도 칸은 넷', A.funnelOf([]).map(s => s.count), [0, 0, 0, 0])

console.log('\n── ⑨ 실주 — **건수**로 센다 ──')
// ⚠ 금액으로 세면 큰 건 하나가 사유 하나를 1위로 올린다. 자주 생긴다는 뜻이 아닌데도.
const LOST = [
  { lost_at: '2026-12-05', lost_reason_id: 1, competitor: 'ZEISS' },
  { lost_at: '2026-12-06', lost_reason_id: 1, competitor: ' zeiss ' },
  { lost_at: '2026-12-07', lost_reason_id: 2, competitor: 'Mitutoyo' },
  { lost_at: '2026-12-08', lost_reason_id: null, competitor: '' },
]
const rl = id => ({ 1: '가격', 2: '납기' })[id] ?? `#${id}`
eq('사유별 건수', A.lostByReason(LOST, rl).map(s => [s.label, s.count]),
  [['가격', 2], ['납기', 1], ['(미입력)', 1]])
// ⚠ 같은 회사를 달리 적은 글자(앞뒤 공백·대소문자)는 **한 줄**이다 — 안 묶으면 1위가 갈린다.
eq('경쟁사는 글자를 다듬어 묶는다', A.lostByCompetitor(LOST).map(s => [s.label, s.count]),
  [['ZEISS', 2], ['Mitutoyo', 1], ['(미입력)', 1]])
ok('미입력은 맨 뒤', A.lostByReason(LOST, rl).at(-1).label === '(미입력)')
eq('사유 미입력 비율', A.lostBlankRate(LOST), { filled: 3, total: 4, rate: 75 })
// ⚠ 0 건이어도 **0% 가 아니라 0/0** 이다 — 나누다 NaN 이 되면 화면에 「NaN%」가 뜬다.
eq('줄이 없으면 0/0', A.lostBlankRate([]), { filled: 0, total: 0, rate: 0 })
// ⚠⚠ 화면이 크게 띄우는 수는 **안 적힌 비율**이다(카드 제목이 「미입력」이다).
//   적힌 비율을 그대로 띄우면 뜻이 뒤집힌다 — 「미입력」 카드에 0% 가 떠 있으면
//   「미입력이 0%」, 곧 다 적혔다는 말로 읽힌다. 실제로는 그 반대였다.
ok('미입력 카드는 100 - rate 를 띄운다', /\{100 - rate\}%/.test(PANEL))
// 그리고 **0 건일 때는 비율을 쓰지 않는다** — 0/0 은 0% 가 아니라 잴 것이 없는 것이다.
ok('실주 0 건이면 「잴 것이 없습니다」', /기준일 이후 실주가 아직 없습니다/.test(PANEL))

console.log('\n── ⑩ 적힌 줄이 있으면 **그린다** ──')
// ⚠ 「자료 쌓이는 중」을 끝까지 붙들고 있으면, 처음 적은 사람이 「적어도 안 보이네」를
//   보고 그만둔다. 한 줄이라도 오면 그 줄을 그려야 한다.
ok('카드가 속을 받으면 그린다',
  /const draws = spec\.status === 'ready' \|\| \(spec\.status === 'collecting' && children != null\)/.test(CARD))
ok('사유는 적힌 줄이 있을 때만 속을 넘긴다', /'lost-reason': lostCounts\.reason > 0/.test(PANEL))
ok('경쟁사도 그렇다', /'lost-competitor': lostCounts\.competitor > 0/.test(PANEL))
// ⚠ 미입력 카드만은 **늘 그린다** — 「아직 아무도 안 적었다」가 곧 답이다.
ok('미입력 카드는 늘 그린다', /'lost-blank': <BlankRateBody/.test(PANEL))

console.log('\n── ⑪ ⚠ 깔때기에는 **기간을 걸지 않는다** ──')
// 「지금 어디에 몇 건이 서 있나」를 묻는 그림이다. 기간을 걸면 「12월에 만든 건」만
// 세어 파이프라인이 텅 빈 것처럼 보인다. 팀 필터는 그대로 탄다.
ok('팀만 거른 영업기회를 넘긴다', /opps=\{scopedOpps\}/.test(PAGE))
ok('그 거르기에 기간이 없다',
  /const scopedOpps = opps\.filter\(o =>[\s\S]{0,200}teamFilter \? \(o\.engineer_id/.test(PAGE))
ok('matchPeriod 를 쓰지 않는다', !/scopedOpps[\s\S]{0,200}matchPeriod/.test(PAGE))
// 사유 이름도 **등록표**에서 온다 — 화면에 사유 글자를 적지 않는다.
ok('사유 이름은 등록표에서', /reasonLabel=\{id => lostReasons\.find/.test(PAGE))
ok('그 목록은 공용 함수가 읽는다', /loadLostReasons\(\)/.test(PAGE))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
