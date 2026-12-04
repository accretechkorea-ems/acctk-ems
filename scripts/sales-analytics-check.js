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
const LOAD = code('lib/salesAnalyticsLoad.ts')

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
eq('지금 그려지는 장수', A.analyticsReadyCount(), { ready: 14, total: 22 })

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


console.log('\n── ⑫ 서비스 · 장비 ──')
const INP = d => d >= '2026-10-01' && d <= '2026-12-31'
const REPS = [
  { repair_id: 1, item_type: '하드웨어', received_date: '2026-10-01', repair_done_at: '2026-10-20', quote_id: 101 },
  { repair_id: 2, item_type: '하드웨어', received_date: '2026-11-01', repair_done_at: '2026-11-05', quote_id: 102 },
  { repair_id: 3, item_type: '소프트웨어', received_date: '2026-11-02', repair_done_at: '2026-11-09', quote_id: null },
  { repair_id: 4, item_type: '', received_date: '2026-11-03', repair_done_at: '2026-12-01', quote_id: 999 },
  // 아직 안 끝난 건 — 「고쳤나」를 묻는 카드에 서지 않는다.
  { repair_id: 5, item_type: '하드웨어', received_date: '2026-11-04', repair_done_at: null, quote_id: 103 },
  // 기간 밖(완료일 기준) — 입고일은 기간 안이어도 서지 않는다.
  { repair_id: 6, item_type: '하드웨어', received_date: '2026-12-20', repair_done_at: '2027-01-05', quote_id: 104 },
]
const done = A.repairsDone(REPS, INP)
// ⚠ **완료일**이 기준이다. 입고일로 세면 「이번 달에 들어온 건」이 되어 뜻이 달라진다.
eq('그 기간에 고친 건만', done.map(r => r.repair_id), [1, 2, 3, 4])
eq('아직 안 끝난 건은 빠진다', done.some(r => r.repair_id === 5), false)
eq('완료가 기간 밖이면 빠진다', done.some(r => r.repair_id === 6), false)

// ⚠⚠ 견적이 안 붙은 건은 **0 이 아니라 「모름」**이다. 0 으로 더하면 「공짜로 고쳤다」가
//    되고 매출이 조용히 줄어든다 — 그 건수를 따로 돌려준다.
const supplyOf = id => ({ 101: 300, 102: 200 })[id] ?? null
eq('수리 매출 — 아는 것만 더한다', A.repairRevenue(done, supplyOf), { amount: 500, withQuote: 2, noQuote: 2 })
eq('고친 건이 없으면 0/0/0', A.repairRevenue([], supplyOf), { amount: 0, withQuote: 0, noQuote: 0 })

eq('유형별 — 값 큰 차례, 빈 칸은 맨 뒤', A.repairsByType(done).map(s => [s.label, s.count]),
  [['하드웨어', 2], ['소프트웨어', 1], ['(미입력)', 1]])

// ⚠ 달은 **받아서** 그린다. 자료에 있는 달만 그리면 비어 있는 달이 사라져 추세가 거짓이 된다.
eq('달별 — 0 건인 달도 자리를 남긴다',
  A.repairsByMonth(done, ['2026-10', '2026-11', '2026-12']).map(s => [s.label, s.count]),
  [['10월', 1], ['11월', 2], ['12월', 1]])
eq('자료에 없는 달도 0 으로 선다',
  A.repairsByMonth([], ['2026-10', '2026-11']).map(s => s.count), [0, 0])

/**
 * ⚠ 2026-12-04 — 설치 집계의 기준이 **install_at(timestamptz)** 로 바뀌었다.
 *   옛 `install_date` 는 text 이고 꼴이 셋 섞여 있었다 — 그 가운데 **달 하나('3')가
 *   1,101줄**이라 `slice(0, 10)` 으로 기간과 견주면 **어느 기간에도 맞지 않았다**.
 *   그 장비들이 「설치 대수」에서 통째로 빠져 있었다(아래 8번이 그 줄이다).
 *   이관이 달까지만 아는 줄을 **그 달 1일**로 적어 두었으므로 이제 그 달에 잡힌다.
 */
const DEVS = [
  { device_id: 1, install_at: '2026-10-11T00:00:00+00:00', category: 'CMM', deleted_at: null, disposed_at: null },
  { device_id: 2, install_at: '2026-11-11T00:00:00+00:00', category: 'CMM', deleted_at: null, disposed_at: null },
  { device_id: 3, install_at: '2026-11-12T00:00:00+00:00', category: '', deleted_at: null, disposed_at: null },
  // 지운 줄·폐기한 줄은 「현장에 선 대수」가 아니다.
  { device_id: 4, install_at: '2026-11-13T00:00:00+00:00', category: 'CMM', deleted_at: '2026-11-20', disposed_at: null },
  { device_id: 5, install_at: '2026-11-14T00:00:00+00:00', category: 'CMM', deleted_at: null, disposed_at: '2026-11-21' },
  // 설치 시점이 비었다 — 기간을 물을 수 없다. 조용히 빼지 않고 **몇 대인지 함께 돌려준다**.
  { device_id: 6, install_at: null, category: 'CMM', deleted_at: null, disposed_at: null },
  { device_id: 7, install_at: '2026-09-01T00:00:00+00:00', category: 'CMM', deleted_at: null, disposed_at: null },
  /**
   * **달까지만 아는 장비** — 옛 자료의 1,101줄이 이 꼴이다(install_date 가 '11' 이고
   * 연도가 install_year 에 따로 있었다). 이관이 그 달 1일로 적었고 day_known 은 false 다.
   * 전에는 '11'.slice(0,10) = '11' 이라 **그 달에도 잡히지 않았다**.
   */
  { device_id: 8, install_at: '2026-11-01T00:00:00+00:00', install_day_known: false, category: 'CMM', deleted_at: null, disposed_at: null },
]
const inst = A.devicesInstalled(DEVS, INP)
eq('그 기간에 설치한 대수', inst.total, 4)
eq('지운 줄·폐기한 줄은 빠진다', A.liveDevices(DEVS).length, 6)
eq('설치 시점이 빈 대수를 함께 돌려준다', inst.noDate, 1)
eq('분류별 — 빈 칸은 맨 뒤', inst.byCategory.map(s => [s.label, s.count]), [['CMM', 3], ['(미입력)', 1]])
// **달까지만 아는 장비가 그 달에 잡힌다** — 이 커밋의 까닭이다.
ok('달만 아는 장비(그 달 1일)가 그 달 기간에 잡힌다',
  A.devicesInstalled([DEVS[7]], INP).total === 1,
  '옛 기준(install_date 의 앞 열 글자)으로는 1,101대가 어느 기간에도 안 잡혔다')
ok('날짜까지 모르는 줄도 **대수로는** 같은 한 대다',
  A.devicesInstalled([DEVS[7]], INP).byCategory.map(x => x.count).join() === '1')
// 옛 칸으로는 세지 않는다 — 폴백이 없다(기준이 둘이면 합이 어긋난다).
ok('install_date 만 있는 줄은 세지 않는다',
  A.devicesInstalled([{ device_id: 9, install_date: '2026-11-11', category: 'CMM' }], INP).total === 0,
  '이관이 끝났으므로 폴백을 두지 않는다 — 두 기준이 섞이면 합이 어긋난다')
ok('조회가 install_at 을 부른다', /install_at, category, deleted_at, disposed_at/.test(LOAD))
ok('조회가 옛 칸을 더 부르지 않는다', !/install_date/.test(LOAD))

console.log('\n── ⑬ ⚠ 서비스 자료는 **「분석」을 처음 누를 때** 읽는다 ──')
// 실적 탭만 보는 사람에게까지 두 벌의 조회를 물리지 않는다.
//
// ⚠ 조회를 **화면에 적었더니 불변 규칙 1 이 막았다**(arch-check: 272 → 274).
//   막히는 쪽이 맞다 — 자료를 읽는 자리는 lib 이고 클라이언트는 받아서 쓴다.
//   그래서 묻는 것이 둘이다: ① 화면에는 그 조회가 **없다** ② lib 에 **있다**.
ok('화면은 수리·장비를 직접 읽지 않는다',
  !/from\('repairs'\)/.test(PAGE) && !/from\('devices'\)/.test(PAGE))
ok('조회는 lib 에 있다', /export async function loadAnalyticsService/.test(LOAD))
ok('클라이언트를 **받아서** 쓴다(제가 만들지 않는다)',
  /sb: SupabaseClient/.test(LOAD) && !/from '@\/lib\/supabase'/.test(LOAD))
ok('화면이 그 함수를 부른다', /setService\(await loadAnalyticsService\(supabase\)\)/.test(PAGE))
ok('탭 단추가 부른다', /if \(t === '분석'\) void loadService\(\)/.test(PAGE))
// ⚠ 효과로 두면 「탭이 바뀔 때마다」가 된다. 깃발 하나로 **한 번만** 돈다.
ok('두 번째부터는 막는다', /if \(serviceOnceRef\.current\) return/.test(PAGE))
ok('효과를 더 만들지 않았다', !/useEffect\([^)]*\[tab\]/.test(PAGE))
// ⚠ PostgREST 기본 상한(1,000줄)을 넘기려면 범위를 적어야 한다 — 넘치면 **덜 센다**.
ok('수리는 범위를 적어 읽는다', /from\('repairs'\)[\s\S]{0,200}\.range\(0, 5000\)/.test(LOAD))
ok('장비도 범위를 적어 읽는다', /from\('devices'\)[\s\S]{0,200}\.range\(0, 9999\)/.test(LOAD))
// 읽는 칸은 세는 데 필요한 것만 — select '*' 가 아니다.
ok('별표로 읽지 않는다', !/\.select\('\*'/.test(LOAD))

console.log('\n── ⑭ ⚠ **아직 모름**과 **0 건**은 다르다 ──')
// 안 읽었는데 0 을 그리면 「수리가 없다」로 읽힌다. 그 둘을 글자로 가른다.
ok('안 읽었으면 「불러오는 중」', /svc \? <RepairRevenueBody[\s\S]{0,40}: <LoadingBody \/>/.test(PANEL))
ok('그 글자가 있다', /불러오는 중/.test(PANEL))
ok('견적 없는 건수를 적는다', /견적이 없는 \{noQuote\}건은 금액을 모릅니다/.test(PANEL))
ok('설치일 빈 대수도 적는다', /설치일이 빈 \{noDate\}대는 세지 않았습니다/.test(PANEL))
// 기간 판정은 **실적 탭과 같은 함수**를 받는다 — 분석이 날짜를 다시 가르지 않는다.
ok('기간 판정을 받아서 쓴다', /inPeriod=\{d => matchPeriod\(d, fy\)\}/.test(PAGE))
ok('달 목록도 화면이 넘긴다', /months=\{monthKeysOf\(span\)\}/.test(PAGE))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
