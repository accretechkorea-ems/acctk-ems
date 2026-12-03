// **홈 「내 분석」 카드의 네 숫자** (2026-12-04, [6]).
//
//   node scripts/home-analytics-check.js
//
// ── 무엇을 보나 ────────────────────────────────────────────────────────────
//   네 숫자를 **실제로 돌려** 본다. 특히 **「없다」와 「0」을 가리는지**를 본다 —
//   이 카드에서 가장 쉽게 거짓말하는 자리가 거기다:
//     · 결정된 건이 하나도 없는데 수주율을 **0%** 로 적으면 「다 졌다」로 읽힌다
//     · 실주 사유가 아직 안 적혔는데 **「없음」**이라 적으면 「사유 없는 실주」로 읽힌다
//     · 발주일이 비어 있는 수주 건을 **0일**로 세면 평균 영업 기간이 무너진다
//   그래서 네 함수가 모두 `null` 과 `0` 을 **다른 값으로** 돌려준다. 그것을 여기서 묶는다.
//
// ※ 열쇠 없이 서버 없이 돈다 — 순수 함수를 돌리고 화면 쪽은 글자를 센다.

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

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')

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

const A = load(path.join(ROOT, 'lib/homeAnalytics.ts'))
const Q = load(path.join(ROOT, 'lib/quoteStatus.ts'))

console.log('── ① 수주율 — 건수로 세고, 결정 안 된 건은 분모에 없다 ──')
{
  const rows = [
    { status: '매출완료' }, { status: '주문완료' }, { status: '발주(주문 대기)' },
    { status: '실패' },
    // 아래 둘은 **아직 결정이 없다** — 분모에 들어가면 안 된다.
    { status: '견적중' }, { status: '취소요청' },
  ]
  const r = A.winRate(rows)
  eq('수주 3건', r.won, 3)
  eq('미수주 1건', r.lost, 1)
  eq('결정된 건은 **4건**(견적중·삭제요청은 세지 않는다)', r.decided, 4)
  eq('수주율 75%', r.rate, 75)
}
{
  // ⚠ 가장 중요한 줄 — 결정된 건이 없으면 **비율이 없다**(0 이 아니다).
  const r = A.winRate([{ status: '견적중' }, { status: '견적중' }])
  eq('결정된 건이 없으면 rate 는 **null**', r.rate, null)
  ok('0 이 아니다(0% 로 적으면 「다 졌다」로 읽힌다)', r.rate !== 0)
}
eq('줄이 하나도 없어도 터지지 않는다', A.winRate([]).rate, null)
// 「수주로 보는 상태」를 홈이 제 손으로 적지 않는다 — 한 곳에서 온다.
ok('수주 판정은 lib/quoteStatus 의 isOrdered 를 쓴다',
  /isOrdered\(q\.status\)/.test(read('lib/homeAnalytics.ts'))
  && /from '\.\/quoteStatus'/.test(read('lib/homeAnalytics.ts')))
eq('그 함수가 아는 수주 상태는 다섯이다', Q.ORDERED_STATUSES.length, 5)

console.log('\n── ② 실주 사유 1위 — 「아직 안 적혔다」와 「없다」를 가린다 ──')
{
  const r = A.topLostReason([
    { lost_reason_id: 7 }, { lost_reason_id: 7 }, { lost_reason_id: 3 },
    { lost_reason_id: null }, { lost_reason_id: null },
  ])
  eq('1위는 7번', r.reasonId, 7)
  eq('그 사유 2건', r.count, 2)
  eq('사유가 적힌 건 3건', r.filled, 3)
  eq('실주는 모두 5건', r.total, 5)
}
{
  // ⚠ 실주는 있는데 사유가 **하나도 안 적힌** 자리 — 사유를 받기 시작한 날 전의 자료다.
  const r = A.topLostReason([{ lost_reason_id: null }, { lost_reason_id: null }])
  eq('1위가 **없다**(null)', r.reasonId, null)
  eq('적힌 건 0건', r.filled, 0)
  eq('그래도 실주는 2건으로 센다', r.total, 2)
}
{
  // 같은 건수면 **사유 번호 차례** — 새로고침마다 1위가 바뀌면 읽는 사람이 헷갈린다.
  const a = A.topLostReason([{ lost_reason_id: 9 }, { lost_reason_id: 2 }])
  const b = A.topLostReason([{ lost_reason_id: 2 }, { lost_reason_id: 9 }])
  eq('순서가 달라도 1위는 같다', [a.reasonId, b.reasonId], [2, 2])
}

console.log('\n── ③ 평균 영업 기간 — 빈 날짜를 0일로 세지 않는다 ──')
{
  const r = A.avgSalesDays([
    { status: '매출완료', quote_date: '2026-11-01', purchase_order_at: '2026-11-11' },  // 10일
    { status: '주문완료', quote_date: '2026-11-01', purchase_order_at: '2026-11-21' },  // 20일
    // ⚠ 발주일이 비어 있는 수주 건 — **세지 않는다**(0일로 세면 평균이 무너진다).
    { status: '매출완료', quote_date: '2026-11-01', purchase_order_at: null },
    // 수주가 아닌 건 — 세지 않는다(「아직 안 끝났다」를 재게 된다).
    { status: '견적중', quote_date: '2026-11-01', purchase_order_at: '2026-11-05' },
  ])
  eq('평균 15일', r.days, 15)
  eq('센 건 2건', r.counted, 2)
  eq('수주는 3건이다(센 건보다 많다 — 그 차이를 카드가 말할 수 있게)', r.wonTotal, 3)
}
{
  // ⚠ 발주일이 견적일보다 **앞**인 자료 — 손으로 고친 자리다. 버린다.
  const r = A.avgSalesDays([
    { status: '매출완료', quote_date: '2026-11-20', purchase_order_at: '2026-11-01' },
    { status: '매출완료', quote_date: '2026-11-01', purchase_order_at: '2026-11-07' },
  ])
  // 11-01 → 11-07 은 **6일**이다(처음 7 로 적었고 하네스가 잡았다 — 날수는 끝날 빼기 첫날이다).
  eq('거꾸로인 건을 버리고 6일', r.days, 6)
  eq('센 건 1건', r.counted, 1)
}
{
  const r = A.avgSalesDays([{ status: '매출완료', quote_date: null, purchase_order_at: null }])
  eq('셀 것이 없으면 **null**(0 이 아니다)', r.days, null)
  ok('0 이 아니다', r.days !== 0)
}
// 같은 날 발주면 0일이다 — 이것은 **진짜 0** 이라 세어야 한다.
eq('같은 날 발주는 0일로 센다',
  A.avgSalesDays([{ status: '매출완료', quote_date: '2026-11-01', purchase_order_at: '2026-11-01' }]).days, 0)

console.log('\n── ④ 진행 중 금액 — 닫힌 건은 빠진다 ──')
{
  const r = A.openAmount([
    { stage: '상담', expected_amount: 1000, closed_at: null },
    { stage: '협상', expected_amount: 2000 },
    // 끝난 건 — 이겼든 졌든 「진행 중」이 아니다.
    { stage: '수주', expected_amount: 9000, closed_at: '2026-11-30' },
    // 금액이 비어 있는 건은 0 으로 더한다(건수에는 든다).
    { stage: '사양검토', expected_amount: null, closed_at: null },
  ])
  eq('진행 중 3,000', r.amount, 3000)
  eq('진행 중 3건', r.count, 3)
}
eq('줄이 없으면 0 이다(이건 진짜 0 이다)', A.openAmount([]), { amount: 0, count: 0 })

console.log('\n── ⑤ 홈이 **새 조회를 만들지 않는다** ──')
// 홈은 자료 요청이 가장 많은 화면이다(2026-12-04 실측 18건). 카드 넷 중 셋은
// 이미 싣는 줄로 센다 — 견적과 영업기회. 넷째(실주)만 줄이 따로다.
{
  const hook = read('hooks/dashboard/useDashboardCards.ts')
  const tables = [...hook.matchAll(/from\('([a-z_]+)'\)/g)].map(m => m[1])
  console.log(`       홈이 보는 표: ${[...new Set(tables)].join(' · ')}`)
  ok('견적을 이미 싣는다', tables.includes('quotes'))
  ok('영업기회를 이미 싣는다', tables.includes('sales_opportunities'))
  // 수주율·평균 영업 기간이 보는 칸이 그 조회에 **들어 있나**.
  for (const col of ['status', 'quote_date', 'purchase_order_at']) {
    ok(`견적 조회가 ${col} 를 가져온다`, new RegExp(`\\b${col}\\b`).test(hook),
      '칸을 더해야 한다면 조회가 하나 늘지 않는지 먼저 보라')
  }
  for (const col of ['expected_amount', 'closed_at']) {
    ok(`영업기회 조회가 ${col} 를 가져온다`, new RegExp(`\\b${col}\\b`).test(hook))
  }
}

console.log('\n── ⑥ 카드는 **그리기만** 한다 ──')
{
  const CARD = read('components/dashboard/MyAnalyticsCard.tsx')
  // 셈을 화면이 다시 하면 두 자리가 어긋난다 — lib 의 네 함수를 그대로 부른다.
  for (const fn of ['winRate', 'topLostReason', 'avgSalesDays', 'openAmount']) {
    ok(`${fn} 를 lib 에서 부른다`, new RegExp(`\\b${fn}\\(`).test(CARD))
  }
  // 수주·실주 판정은 lib/quoteStatus 한 곳이다 — 카드가 상태 글자를 적으면 어긋난다.
  ok('카드가 상태 글자를 적지 않는다',
    !/'매출완료'|'주문완료'|'실패'/.test(CARD))
  // ❗ 「없다」와 「0」을 가린다 — null 이면 숫자가 아니라 **까닭**을 적는다.
  ok('수주율이 없으면 0% 가 아니다', /win\.rate == null \? NONE/.test(CARD))
  ok('평균 영업 기간이 없으면 0일이 아니다', /cycle\.days == null \? NONE/.test(CARD))
  ok('실주 사유가 안 적혔으면 **「모으는 중」**이라 적는다', /사유 모으는 중/.test(CARD))
  ok('진행 중이 없으면 ₩0 이 아니다', /openAmt\.count === 0 \? NONE/.test(CARD))
  ok('네 칸이 **같은 글자**로 「없다」를 말한다', (CARD.match(/\? NONE/g) ?? []).length >= 3)
  // 실주 줄은 **사유를 받기 시작한 날 뒤**만 센다(그 전 실주에는 사유 칸이 없었다).
  ok('실주 줄에 기준일을 건다', /afterBaseline\(o\.lost_at, ANALYTICS_BASELINE\)/.test(CARD))
  // 분석 구역은 **새로 만들지 않는다** — 실적 현황의 그 부품이다.
  ok('분석 구역은 공용 부품이다', /components\/sales\/analytics\/AnalyticsPanel/.test(CARD))
  // 크기는 개인 실적 모달과 같다 — 같은 자리에서 열리는 두 창이 들썩이지 않게.
  const sizeOf = src => /min\(1400px, 94vw\)/.test(src) && /min\(760px, 90vh\)/.test(src)
  ok('초대형 모달 크기가 개인 실적 모달과 같다',
    sizeOf(CARD) && sizeOf(read('components/sales/EngineerChartModal.tsx')))
  // 「내 실적」과 같은 조건으로만 선다 — 비대상에게는 수주율·목표가 뜻이 없다.
  ok('집계 대상자에게만 보인다',
    /me && inSalesStats\(me\) && \(\s*<MyAnalyticsCard/.test(read('app/dashboard/page.tsx')))
}

console.log('\n── ⑦ 모달을 **열 때만** 싣는다 ──')
{
  const CARD = read('components/dashboard/MyAnalyticsCard.tsx')
  const HOOK = read('hooks/dashboard/useHomeAnalyticsData.ts')
  // ❗ 이 두 줄이 약속이다 — 닫혀 있으면 null 을 넘기고, 훅은 null 이면 **한 건도 쏘지 않는다**.
  ok('닫혀 있으면 null 을 넘긴다', /useHomeAnalyticsData\(open \? engineerId : null/.test(CARD))
  ok('훅은 null 이면 바로 돌아선다', /if \(engineerId == null\) return/.test(HOOK))
  // 그 조회들이 **홈 첫 로딩에는 없어야** 한다. 홈 훅이 보는 표는 셋뿐이다.
  const HOME = read('hooks/dashboard/useDashboardCards.ts')
  const homeTables = [...new Set([...HOME.matchAll(/from\('([a-z_]+)'\)/g)].map(m => m[1]))].sort()
  eq('홈 첫 로딩이 보는 표는 그대로 셋이다', homeTables,
    ['quotes', 'sales_opportunities', 'sales_targets'])
  /**
   * ❗ 조회를 더하는 대신 **칸을 더했다.** 처음에는 이 훅이 견적·분류표·경쟁사를
   *   따로 읽었고, 그러자 규칙 1(브라우저가 직접 보는 조회)이 299 → **302** 로
   *   늘어 `npm run arch` 가 막았다. 그 표들을 홈이 이미 읽고 있었다.
   *   아래 세 줄이 그 교훈을 지킨다 — 다시 조회로 돌아가면 여기서 막힌다.
   */
  for (const col of ['lost_reason_id', 'lost_at', 'competitor', 'category', 'form_kind', 'profit_rate']) {
    ok(`${col} 를 **기존 조회의 칸**으로 받는다`, new RegExp(`\\b${col}\\b`).test(HOME),
      '조회를 새로 만들면 홈 요청과 규칙 1 이 함께 는다 — 그 표를 이미 읽고 있다')
  }
  // 모달 훅은 **표를 직접 보지 않는다** — 수리·장비는 공용 로더가, 이름은 공용 훅·로더가 맡는다.
  eq('모달 훅에 직접 조회가 없다', [...HOOK.matchAll(/\.from\('([a-z_]+)'\)/g)].map(m => m[1]), [])
  ok('수리·장비는 공용 로더가 읽는다', /loadAnalyticsService\(supabase\)/.test(HOOK))
  ok('분류 이름은 공용 훅이 맡는다', /useQuoteCategories\(\)/.test(HOOK))
  ok('견적·영업기회는 **넘겨받는다**(다시 읽지 않는다)',
    /quotes: readonly CardQuote\[\],/.test(HOOK) && /opps: readonly CardOpportunity\[\],/.test(HOOK))
  ok('둘을 동시에 쏜다(직렬로 엮지 않는다)', /await Promise\.all\(\[/.test(HOOK))
}

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
