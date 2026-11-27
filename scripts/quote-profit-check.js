// 분류별 수익 규칙 시험 — 판관비·영업이익·기본 이익률.
//
//   node scripts/quote-profit-check.js
//
// 왜 따로 두는가 — 화면(수익 분석)과 엑셀(이익률 분석표)이 **같은 함수**를 봐야 한다.
// 판관비는 매출 기준이고 저장값(total_profit)은 매출이익 그대로라서, 둘을 섞으면
// 실적 현황 숫자까지 흔들린다. 그 경계를 여기서 못 박는다.

// eslint 의 no-require-imports 는 맨 require() 를 센다. 이 파일은 node 로 직접 돌리는
// CJS 스크립트라 모듈을 그렇게 불러올 수밖에 없다 — 한 번만 묶어 두고 그것만 쓴다.
const load = module.require.bind(module)
const path = load('path')
const Module = load('module')
const ROOT = path.join(__dirname, '..')
const ts = load(path.join(ROOT, 'node_modules/typescript'))

for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (mod, filename) => {
    mod._compile(ts.transpileModule(load('fs').readFileSync(filename, 'utf8'), {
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

const {
  CATEGORY_PROFIT_RULES, DEFAULT_MARGIN, defaultMarginOf, sgaRateOf, profitBreakdown,
  profitBreakdownOfLines,
  minOperatingMarginOf, isBelowMinOperating, belowMinOperatingMessage,
} = load(path.join(ROOT, 'lib/quoteProfit.ts'))
// 줄 계산 — 목표 이익률(입력칸)과 실현 이익률(결과)이 갈리는 자리를 보려면 이것이 필요하다.
const {
  calcRow, createRow, calcTotals, createDiscountRow, rowWithSelectedItem,
  rowsForQuoteCategory,
} = load(path.join(ROOT, 'app/quote/calc.ts'))
const {
  inValidQuoteView, EXPIRY_TRACKED_STATUSES, quoteExpiry, isExpired,
} = load(path.join(ROOT, 'lib/quoteStatus.ts'))
 const {
  OPERATING_REASON_PREFIX, operatingReasonOf, stripOperatingReason, withOperatingReason,
} = load(path.join(ROOT, 'lib/quoteOperatingNote.ts'))

let fails = 0
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
}

console.log('── 분류별 기본값 ──')
eq('TSE 이익률 기본 60', defaultMarginOf('TSE'), 60)
// SBS 는 1 − 판관비율 0.20 − 영업이익율 0.06 = 0.74 → 이익률 기본 26%(본사 엑셀).
eq('SBS 이익률 기본 26', defaultMarginOf('SBS'), 26)
eq('분류 미선택도 40', defaultMarginOf(null), DEFAULT_MARGIN)
eq('모르는 분류도 40', defaultMarginOf('ZZZ'), DEFAULT_MARGIN)
eq('TSE 판관비율 0.30', sgaRateOf('TSE'), 0.30)
eq('SBS 판관비율 0.20', sgaRateOf('SBS'), 0.20)
eq('그 밖은 판관비 없음', sgaRateOf('ZZZ'), 0)
eq('규칙 표에는 TSE·SBS', Object.keys(CATEGORY_PROFIT_RULES), ['TSE', 'SBS'])

console.log('\n── TSE: 원가 100만 · 이익률 60% ──')
{
  // 이익률 60% 는 「매출의 60%가 이익」이라는 뜻이다 → 매출 = 원가 ÷ 0.4 = 250만.
  const cost = 1000000
  const revenue = 2500000
  const b = profitBreakdown(revenue, cost, 'TSE')
  eq('매출 250만', b.revenue, 2500000)
  eq('원가 100만', b.cost, 1000000)
  eq('매출이익 150만', b.grossProfit, 1500000)
  eq('매출이익률 60%', Math.round(b.grossRate * 10) / 10, 60)
  eq('판관비 75만(매출 30%)', b.sga, 750000)
  eq('영업이익 75만', b.operatingProfit, 750000)
  eq('영업이익률 30%', Math.round(b.operatingRate * 10) / 10, 30)
  eq('판관비 줄을 낸다', b.hasSga, true)
}

console.log('\n── SBS: 판관비 20% ──')
{
  const b = profitBreakdown(2500000, 1000000, 'SBS')
  eq('매출이익 150만(같다)', b.grossProfit, 1500000)
  eq('판관비 50만(매출 20%)', b.sga, 500000)
  eq('영업이익 100만', b.operatingProfit, 1000000)
  eq('영업이익률 40%', Math.round(b.operatingRate * 10) / 10, 40)
  eq('판관비 줄을 낸다', b.hasSga, true)
}

console.log('\n── 규칙 없는 분류는 종전대로 ──')
{
  const b = profitBreakdown(2500000, 1000000, 'ZZZ')
  eq('판관비 0', b.sga, 0)
  eq('영업이익 = 매출이익', b.operatingProfit, b.grossProfit)
  eq('판관비 줄을 내지 않는다', b.hasSga, false)
}

console.log('\n── SBS 기본 이익률 26% 로 만든 견적은 영업이익이 하한에 딱 선다 ──')
{
  // 원가 100만 · 이익률 26% → 매출 = 100만 ÷ 0.74 = 1,351,351
  const revenue = Math.round(1000000 / 0.74)
  const b = profitBreakdown(revenue, 1000000, 'SBS')
  eq('영업이익률이 6% 안팎', Math.round(b.operatingRate), 6)
  eq('하한 미만이 아니다', isBelowMinOperating(b, 'SBS'), false)
}

console.log('\n── 영업이익 하한 ──')
eq('TSE 하한 15', minOperatingMarginOf('TSE'), 15)
eq('SBS 하한 6', minOperatingMarginOf('SBS'), 6)
eq('규칙 없는 분류는 하한 없음', minOperatingMarginOf('ZZZ'), null)
eq('분류 미선택도 하한 없음', minOperatingMarginOf(null), null)
{
  // TSE 매출 250만 · 원가 100만 → 영업이익률 30% (하한 위)
  eq('TSE 30% 는 통과', isBelowMinOperating(profitBreakdown(2500000, 1000000, 'TSE'), 'TSE'), false)
  // TSE 매출 100만 · 원가 60만 → 매출이익 40만(40%) · 판관비 30만 → 영업이익 10만(10%)
  const low = profitBreakdown(1000000, 600000, 'TSE')
  eq('그 값이 10%', Math.round(low.operatingRate), 10)
  eq('TSE 10% 는 하한 미만', isBelowMinOperating(low, 'TSE'), true)
  // 딱 하한이면 통과한다(미만일 때만 묻는다)
  const exact = { revenue: 1000000, operatingRate: 15 }
  eq('딱 15% 는 통과', isBelowMinOperating(exact, 'TSE'), false)
  eq('14.9% 는 하한 미만', isBelowMinOperating({ revenue: 1000000, operatingRate: 14.9 }, 'TSE'), true)
  // 매출이 없으면 묻지 않는다
  eq('매출 0 이면 묻지 않는다', isBelowMinOperating({ revenue: 0, operatingRate: -100 }, 'TSE'), false)
  // 하한이 없는 분류는 아무리 낮아도 묻지 않는다
  eq('규칙 없는 분류는 적자여도 안 묻는다', isBelowMinOperating({ revenue: 1000000, operatingRate: -50 }, 'ZZZ'), false)
  // SBS 는 6% 선
  eq('SBS 5.9% 는 하한 미만', isBelowMinOperating({ revenue: 1000000, operatingRate: 5.9 }, 'SBS'), true)
  eq('SBS 6.0% 는 통과', isBelowMinOperating({ revenue: 1000000, operatingRate: 6 }, 'SBS'), false)
}
eq('경고 문구', belowMinOperatingMessage(10.04, 15), '영업이익 10.0% — 하한 15% 미만, 사유를 적어 주세요')
eq('경고 문구(적자)', belowMinOperatingMessage(-3.25, 6), '영업이익 -3.3% — 하한 6% 미만, 사유를 적어 주세요')

console.log('\n── 경계 ──')
{
  const zero = profitBreakdown(0, 0, 'TSE')
  eq('매출 0 — 0으로 나누지 않는다', [zero.grossRate, zero.operatingRate, zero.sga], [0, 0, 0])
  const loss = profitBreakdown(1000000, 900000, 'TSE')
  eq('매출이익 10만 · 판관비 30만', [loss.grossProfit, loss.sga], [100000, 300000])
  eq('영업이익은 적자(−20만)', loss.operatingProfit, -200000)
  eq('적자율 −20%', Math.round(loss.operatingRate * 10) / 10, -20)
  const odd = profitBreakdown(1000001, 0, 'TSE')
  eq('판관비는 원 단위로 반올림', odd.sga, 300000)
}

console.log('\n── 유효 견적 목록 판정 ──')
{
  const today = '2026-10-23'
  // 만료일 = 작성일 + 1개월 − 1일. 9/1 작성 → 9/30 만료(오늘 10/23 에는 이미 지났다).
  eq('만료일 계산', quoteExpiry('2026-09-01'), '2026-09-30')
  eq('그 건은 오늘 만료 상태다', isExpired('2026-09-01', today), true)

  // 진행 중인 상태 — 기간 안이면 남고, 만료됐어도(미종결) 남는다.
  eq('견적중·기간 안', inValidQuoteView('견적중', '2026-10-20', today, true), true)
  eq('견적중·만료(미종결) — 남긴다', inValidQuoteView('견적중', '2026-09-01', today, false), true)
  eq('결재중·만료 — 남긴다', inValidQuoteView('결재중', '2026-09-01', today, false), true)
  eq('보류·만료 — 남긴다', inValidQuoteView('보류', '2026-09-01', today, false), true)
  eq('발주 대기·만료 — 남긴다', inValidQuoteView('발주(주문 대기)', '2026-09-01', today, false), true)

  // 결과가 난 상태 — 기간과 무관하게 늘 보인다(예전에는 기간 밖이면 사라졌다).
  for (const st of ['주문완료', '세금계산서 요청', '매출완료', '실패']) {
    eq(st + ' — 기간 밖·오래된 건도 보인다', inValidQuoteView(st, '2024-01-01', today, false), true)
  }
  eq('반려도 보인다', inValidQuoteView('반려', '2024-01-01', today, false), true)
  eq('추적 상태 목록은 넷', [...EXPIRY_TRACKED_STATUSES], ['견적중', '결재중', '보류', '발주(주문 대기)'])
  eq('상태가 비어도 막지 않는다', inValidQuoteView(null, '2024-01-01', today, false), true)
}

console.log('\n── 영업이익 사유 줄(quotes.note) ──')
eq('머리표', OPERATING_REASON_PREFIX, '[영업이익 사유]')
eq('빈 본문에 사유만', withOperatingReason('', '인상 어려움'), '[영업이익 사유] 인상 어려움')
eq('본문 뒤에 한 줄', withOperatingReason('* E.U  : 무브넥스\n비고 본문', '가격 확정'),
  '* E.U  : 무브넥스\n비고 본문\n[영업이익 사유] 가격 확정')
eq('사유가 비면 붙이지 않는다', withOperatingReason('비고 본문', '   '), '비고 본문')
eq('두 번 저장해도 한 줄', withOperatingReason(withOperatingReason('본문', '첫 사유'), '고친 사유'),
  '본문\n[영업이익 사유] 고친 사유')
eq('사유의 줄바꿈은 한 줄로 눕힌다', withOperatingReason('본문', '가격 확정\n내년 인상'),
  '본문\n[영업이익 사유] 가격 확정 내년 인상')
eq('꺼내기', operatingReasonOf('본문\n[영업이익 사유] 가격 확정'), '가격 확정')
eq('없으면 빈 글자', operatingReasonOf('본문만 있다'), '')
eq('null·undefined', [operatingReasonOf(null), operatingReasonOf(undefined)], ['', ''])
eq('줄이 여럿이면 마지막', operatingReasonOf('[영업이익 사유] 옛것\n본문\n[영업이익 사유] 새것'), '새것')
eq('본문만 남긴다', stripOperatingReason('본문\n[영업이익 사유] 사유'), '본문')
eq('본문이 없으면 빈 글자', stripOperatingReason('[영업이익 사유] 사유'), '')
eq('사유가 없으면 그대로', stripOperatingReason('본문\n둘째 줄'), '본문\n둘째 줄')
eq('PDF 비고에는 사유가 없다', stripOperatingReason(withOperatingReason('비고 본문', '사유')), '비고 본문')

console.log('\n── 혼합 견적: 판관비를 줄별 분류로 안분한다 ──')
// 한 견적에 TSE 와 SBS 가 섞이면 판관비율이 줄마다 다르다(0.30 / 0.20).
// 견적 분류 하나로 전부 곱하면 SBS 줄에 TSE 의 30% 가 붙어 영업이익이 낮게 나온다.
{
  // TSE 2줄(매출 300만·200만) + SBS 2줄(매출 100만·400만). 원가는 각각 절반이다.
  const lines = [
    { supply: 3000000, cost: 1500000, category: 'TSE' },
    { supply: 2000000, cost: 1000000, category: 'TSE' },
    { supply: 1000000, cost: 600000, category: 'SBS' },
    { supply: 4000000, cost: 2400000, category: 'SBS' },
  ]
  const b = profitBreakdownOfLines(lines, 'TSE')
  eq('매출은 네 줄 합', b.revenue, 10000000)
  eq('원가도 네 줄 합', b.cost, 5500000)
  eq('매출이익 = 매출 − 원가', b.grossProfit, 4500000)
  // TSE 500만 × 0.30 = 150만 · SBS 500만 × 0.20 = 100만 → 250만
  eq('판관비는 분류별로 매겨 더한다', b.sga, 2500000)
  eq('**견적 분류 하나로 곱한 값(300만)과 다르다**', b.sga !== profitBreakdown(10000000, 5500000, 'TSE').sga, true)
  eq('영업이익 = 매출이익 − 판관비', b.operatingProfit, 2000000)
  eq('영업이익률', Number(b.operatingRate.toFixed(1)), 20)
  eq('판관비 줄을 낸다', b.hasSga, true)
}

{
  // 줄에 분류가 없으면 **견적 분류**를 따른다 — 「분류 나누기」를 켜지 않은 견적이 그렇다.
  const lines = [
    { supply: 1500000, cost: 600000 },
    { supply: 1000000, cost: 400000, category: null },
  ]
  const got = profitBreakdownOfLines(lines, 'TSE')
  const want = profitBreakdown(2500000, 1000000, 'TSE')
  eq('전 줄 같은 분류면 지금 함수와 **한 원도 다르지 않다**',
    [got.revenue, got.cost, got.sga, got.operatingProfit, got.hasSga],
    [want.revenue, want.cost, want.sga, want.operatingProfit, want.hasSga])
}

{
  // 반올림은 **분류 묶음마다 한 번**이다 — 줄마다 반올림하면 줄 수에 따라 합이 흔들린다.
  const odd = [{ supply: 333333, cost: 0, category: 'SBS' }, { supply: 333333, cost: 0, category: 'SBS' }]
  eq('한 묶음은 합계에 한 번만 반올림', profitBreakdownOfLines(odd, 'SBS').sga, Math.round(666666 * 0.2))
  eq('줄마다 반올림한 값과 다를 수 있다', Math.round(333333 * 0.2) * 2, 133334)

  // 규칙이 없는 분류가 섞이면 그 줄만 판관비가 0 이다.
  const mixedFree = profitBreakdownOfLines([
    { supply: 1000000, cost: 0, category: 'TSE' },
    { supply: 1000000, cost: 0, category: 'ETC' },
  ], null)
  eq('규칙 없는 분류 줄은 판관비 0', mixedFree.sga, 300000)
  eq('그래도 판관비 줄은 낸다(TSE 가 있다)', mixedFree.hasSga, true)

  eq('줄이 없으면 전부 0', profitBreakdownOfLines([], 'TSE'),
    { revenue: 0, cost: 0, grossProfit: 0, grossRate: 0, sga: 0, operatingProfit: 0, operatingRate: 0, hasSga: false })
  eq('규칙 없는 분류만이면 판관비 줄을 내지 않는다', profitBreakdownOfLines([{ supply: 100, cost: 0 }], null).hasSga, false)
}
console.log('\n── 목표 이익률 vs 실현 이익률 ──')
// 이익률 칸(row.profit_rate)은 **사람이 넣는 목표**이고, 실현 이익률
// (row.realized_profit_rate = 매출이익 ÷ 공급가)은 **결과**다. 금액 옆에 적는 %는
// 늘 실현값이어야 한다 — 목표를 적으면 바로 옆 금액과 앞뒤가 맞지 않는다.
{
  const RATES = { JPY: 8.49, USD: 1600 }
  const item = (cost) => ({ id: 1, sheet_name: 'CMM', item_code: 'K-1', variant: '',
    item_name_jp: null, model_jp: null, item_name_en: null, model_en: null,
    price_jpy: null, cost_jpy: cost, delivery_time: null, stock_quantity: null })

  // ① 판매가 모드 — 단가 450,000 × 3개, 구입가 ¥13,900(원가 400,071).
  const price = calcRow({ ...createRow(), row_kind: 'price_list', selectedItem: item(13900),
    price_mode: 'price', manual_unit_price: 450000, quantity: 3, tariff_rate: 1.13, profit_rate: 40 }, RATES)
  eq('판매가 모드 — 공급가', price.supply_price, 1350000)
  eq('판매가 모드 — 원가', price.product_price, 400057)   // 13,900 × 8.49 × 1.13 × 3
  eq('판매가 모드 — 매출이익', price.profit, 949943)
  eq('판매가 모드 — **실현 이익률 70.4%**', Number(price.realized_profit_rate.toFixed(1)), 70.4)
  eq('목표 이익률 칸은 입력값 그대로(40)', price.profit_rate, 40)
  eq('**둘이 다르다** — 금액 옆에는 실현값을 적어야 한다', price.profit_rate !== Number(price.realized_profit_rate.toFixed(1)), true)

  // ② 수량을 바꿔도 실현 이익률은 그대로다(공급가·원가가 같은 배수로 움직인다).
  const price1 = calcRow({ ...price, quantity: 1 }, RATES)
  eq('판매가 모드 — 수량 1 로 줄여도 실현 이익률이 같다',
    [Number(price1.realized_profit_rate.toFixed(1)), price1.supply_price, price1.product_price],
    [70.4, 450000, 133352])

  // ③ 이익률 모드 — 1,000원 올림 때문에 목표와 실현이 **조금** 다르다.
  const rate = calcRow({ ...createRow(), row_kind: 'price_list', selectedItem: item(13900),
    price_mode: 'rate', profit_rate: 40, quantity: 1, tariff_rate: 1.13 }, RATES)
  // 원가 133,352 → 목표 40% 역산 222,254 → 천원 올림 223,000
  eq('이익률 모드 — 단가는 천원 올림', rate.unit_price, 223000)
  eq('이익률 모드 — 원가', rate.product_price, 133352)
  eq('이익률 모드 — 실현 이익률은 목표(40)보다 조금 높다', Number(rate.realized_profit_rate.toFixed(1)), 40.2)
  eq('목표와 실현이 같지 않다(올림분)', rate.profit_rate !== Number(rate.realized_profit_rate.toFixed(1)), true)

  // ④ 달러 줄 — 그 줄의 통화 환율로 원가가 잡히고, 실현 이익률도 그 원가로 난다.
  const usd = calcRow({ ...createRow(), row_kind: 'price_list', currency: 'USD',
    selectedItem: { ...item(1200), currency: 'USD' },
    price_mode: 'price', manual_unit_price: 3000000, quantity: 1, tariff_rate: 1.13 }, RATES)
  eq('달러 줄 — 원가는 달러 환율로', usd.product_price, Math.round(1200 * 1600 * 1.13))
  eq('달러 줄 — 실현 이익률', Number(usd.realized_profit_rate.toFixed(1)),
    Number((((3000000 - Math.round(1200 * 1600 * 1.13)) / 3000000) * 100).toFixed(1)))

  // ⑤ 합계 이익률의 분모 — **할인을 뺀 뒤의 공급가**다(할인 줄도 청구 대상이다).
  const disc = { ...createDiscountRow(), manual_unit_price: 350000 }
  const totals = calcTotals([price, calcRow(disc, RATES)])
  eq('합계 공급가는 할인 반영 후', totals.totalSupply, 1350000 - 350000)
  eq('합계 이익률의 분모도 그 값', Number(totals.totalProfitRate.toFixed(1)),
    Number((((1000000 - 400057) / 1000000) * 100).toFixed(1)))
}
console.log('\n── 판매가 모드: 품목을 바꾸면 손으로 적은 단가를 버린다 ──')
// 판매가 모드의 단가는 **그 품목을 보고 적은 금액**이다. 다른 품목을 골랐는데 그 값이
// 남아 있으면 원가와 아무 관계 없는 단가가 조용히 따라다닌다.
{
  const RATES = { JPY: 8.49, USD: 1600 }
  const item = (code, cost) => ({ id: code.length, sheet_name: 'CMM', item_code: code, variant: '',
    item_name_jp: null, model_jp: null, item_name_en: null, model_en: null,
    price_jpy: null, cost_jpy: cost, delivery_time: null, stock_quantity: null })

  // 판매가 모드로 단가 450,000 을 적어 둔 줄(앞 품목 구입가 ¥13,900).
  const priced = calcRow({ ...createRow(), row_kind: 'price_list', selectedItem: item('A-1', 13900),
    price_mode: 'price', manual_unit_price: 450000, quantity: 3, tariff_rate: 1.13,
    profit_rate: 55, margin_touched: true }, RATES)
  eq('되돌리기 전 — 판매가 모드·단가 450,000', [priced.price_mode, priced.unit_price], ['price', 450000])

  // 다른 품목(구입가 ¥20,000)을 고른다 → 이익률 모드로 돌아가고 단가를 버린다.
  const next = rowWithSelectedItem({ row: priced, item: item('B-2', 20000), itemText: 'B 품목', category: 'TSE', rates: RATES })
  eq('이익률 모드로 되돌린다', next.price_mode, 'rate')
  eq('손으로 적은 단가를 버린다', next.manual_unit_price, 0)
  eq('이익률은 **분류 기본값**에서 다시 시작(TSE 60)', next.profit_rate, 60)
  eq('사람이 고쳤다는 표시도 지운다', next.margin_touched, false)
  eq('품목·품번·품명이 새 것이다', [next.selectedItem.item_code, next.partCode, next.itemText], ['B-2', 'B-2', 'B 품목'])
  // 새 단가 = 원가(20,000 × 8.49 × 1.13 = 191,826) ÷ (1−0.6) → 천원 올림
  eq('단가는 새 품목 원가에서 다시 난다', next.unit_price, Math.ceil((20000 * 8.49 * 1.13 / 0.4) / 1000) * 1000)
  eq('앞 품목의 450,000 은 어디에도 남지 않는다', next.unit_price !== 450000, true)

  // 줄 분류가 있으면 그것이 견적 분류보다 앞선다(SBS 26).
  const sbs = rowWithSelectedItem({ row: { ...priced, category: 'SBS' }, item: item('C-3', 10000), itemText: 'C', category: 'TSE', rates: RATES })
  eq('줄 분류가 견적 분류보다 앞선다(SBS 26)', sbs.profit_rate, 26)

  // 구입가를 고쳐 둔 값도 함께 버린다(앞 품목의 값이다).
  const edited = rowWithSelectedItem({ row: { ...priced, cost_jpy_override: 99999 }, item: item('B-2', 20000), itemText: 'B', category: 'TSE', rates: RATES })
  eq('고쳐 둔 구입가도 버린다', [edited.cost_jpy_override, edited.cost_price_jpy], [null, 20000])

  // **이익률 모드에서도 똑같이 되돌린다**(2026-11-03). 예전에는 「고친 이익률은 지킨다」는
  // 예외가 있었는데, 같은 동작이 모드에 따라 다르게 끝나 무엇이 남는지 외워야 했다.
  const rateRow = calcRow({ ...createRow(), row_kind: 'price_list', selectedItem: item('A-1', 13900),
    profit_rate: 45, margin_touched: true, quantity: 4, tariff_rate: 1.05,
    subLines: ['- 앞 품목 설명'] }, RATES)
  const rateNext = rowWithSelectedItem({ row: rateRow, item: item('B-2', 20000), itemText: 'B', category: 'TSE', rates: RATES })
  eq('이익률 모드도 분류 기본값으로 되돌린다(45 → 60)',
    [rateNext.price_mode, rateNext.profit_rate, rateNext.margin_touched], ['rate', 60, false])
  eq('수량은 1 로, 관세는 기본값(1.13)으로', [rateNext.quantity, rateNext.tariff_rate], [1, 1.13])
  eq('앞 품목의 상세 설명 줄도 버린다', rateNext.subLines, [])

  // 계정 기본값(내 설정)이 있으면 **새 줄과 같은 규칙**으로 그것이 앞선다.
  const mine = rowWithSelectedItem({ row: rateRow, item: item('B-2', 20000), itemText: 'B',
    category: 'TSE', defaults: { tariffRate: 1.08, marginRate: 52 }, rates: RATES })
  eq('계정 기본값이 분류 기본값보다 앞선다', [mine.tariff_rate, mine.profit_rate], [1.08, 52])

  // 그 줄의 **정체**는 지킨다 — id·종류·줄 분류·장비 묶음.
  const keep = rowWithSelectedItem({ row: { ...rateRow, category: 'SBS', group_kind: 'option' },
    item: item('B-2', 20000), itemText: 'B', category: 'TSE', rates: RATES })
  eq('id·종류·줄 분류·묶음은 그대로',
    [keep.id === rateRow.id, keep.row_kind, keep.category, keep.group_kind], [true, 'price_list', 'SBS', 'option'])

  // **같은 품목에서 수량·관세만 바꾸는 것**은 판매가 모드를 그대로 둔다.
  const qty5 = calcRow({ ...priced, quantity: 5 }, RATES)
  eq('수량만 바꾸면 판매가 모드·단가 유지', [qty5.price_mode, qty5.unit_price, qty5.supply_price], ['price', 450000, 2250000])
  const tariff = calcRow({ ...priced, tariff_rate: 1.2 }, RATES)
  eq('관세만 바꿔도 단가 유지(원가만 바뀐다)', [tariff.price_mode, tariff.unit_price], ['price', 450000])

  // 원가보다 싸게 판 줄 — 실현 이익률이 음수다(결과 줄이 붉어지는 조건).
  const cheap = calcRow({ ...priced, manual_unit_price: 100000 }, RATES)
  eq('단가가 원가보다 낮으면 실현 이익률이 음수', cheap.realized_profit_rate < 0, true)
  eq('그 값', Number(cheap.realized_profit_rate.toFixed(1)), -33.4)
}
console.log('\n── 상단 분류를 바꾸면 줄은 어떻게 따라가나 ──')
// 「분류 나누기」 토글을 걷고(2026-11-03) 모든 매출 줄이 제 분류를 갖는다.
// 상단 분류를 바꾸면 **직접 바꾸지 않은 줄만** 따라간다.
{
  const RATES = { JPY: 8.49, USD: 1600 }
  const base = (over) => calcRow({ ...createRow('TSE'), row_kind: 'price_list',
    selectedItem: { id: 1, sheet_name: 'CMM', item_code: 'A-1', variant: '', item_name_jp: null,
      model_jp: null, item_name_en: null, model_en: null, price_jpy: null, cost_jpy: 13900,
      delivery_time: null, stock_quantity: null },
    quantity: 1, tariff_rate: 1.13, ...over }, RATES)

  eq('새 줄은 상단 분류를 달고 나온다', createRow('TSE').category, 'TSE')
  eq('이익률도 그 분류의 기본값(TSE 60)', createRow('TSE').profit_rate, 60)

  // ① 손대지 않은 줄 — 분류도 이익률도 따라간다.
  const plain = base({})
  const movedPlain = rowsForQuoteCategory([plain], 'SBS', null, RATES)[0]
  eq('손대지 않은 줄은 새 분류로', movedPlain.category, 'SBS')
  eq('이익률도 그 분류 기본값(SBS 26)', movedPlain.profit_rate, 26)

  // ② 줄에서 분류를 직접 바꾼 줄 — 분류는 지키고 이익률만 따라간다.
  const touched = base({ category: 'SBS', category_touched: true })
  const movedTouched = rowsForQuoteCategory([touched], 'TSE', null, RATES)[0]
  eq('직접 바꾼 줄의 분류는 그대로', movedTouched.category, 'SBS')
  eq('이익률은 손대지 않았으므로 따라간다(TSE 60)', movedTouched.profit_rate, 60)

  // ③ 이익률을 손으로 고친 줄 — 이익률은 지킨다(종전 규칙 그대로).
  const margin = base({ profit_rate: 55, margin_touched: true })
  const movedMargin = rowsForQuoteCategory([margin], 'SBS', null, RATES)[0]
  eq('분류는 따라가고', movedMargin.category, 'SBS')
  eq('손으로 고친 이익률은 지킨다', movedMargin.profit_rate, 55)

  // ④ 저장된 내 설정(marginRate)이 분류 기본값보다 앞선다.
  eq('내 설정 이익률이 앞선다', rowsForQuoteCategory([plain], 'SBS', 48, RATES)[0].profit_rate, 48)

  // ⑤ 분류가 뜻 없는 줄(국내 구매·할인)에는 분류를 달지 않는다.
  const dom = calcRow({ ...createRow('TSE'), row_kind: 'domestic', manual_cost_jpy: 1000 }, RATES)
  eq('국내 구매 줄은 분류를 달지 않는다', rowsForQuoteCategory([dom], 'SBS', null, RATES)[0].category, null)
  const disc = calcRow({ ...createDiscountRow(), manual_unit_price: 1000 }, RATES)
  eq('할인 줄도 마찬가지', rowsForQuoteCategory([disc], 'SBS', null, RATES)[0].category, null)

  // ⑥ 바뀔 것이 없으면 **같은 객체**를 돌려준다(쓸데없는 다시 그리기를 만들지 않는다).
  const same = rowsForQuoteCategory([movedPlain], 'SBS', null, RATES)[0]
  eq('바뀐 것이 없으면 줄을 새로 만들지 않는다', same === movedPlain, true)

  // ⑦ 품목을 바꿔도 분류는 유지된다(초기화 대상이 아니다).
  const item2 = { id: 2, sheet_name: 'CMM', item_code: 'B-2', variant: '', item_name_jp: null,
    model_jp: null, item_name_en: null, model_en: null, price_jpy: null, cost_jpy: 20000,
    delivery_time: null, stock_quantity: null }
  const after = rowWithSelectedItem({ row: touched, item: item2, itemText: 'B', category: 'TSE', rates: RATES })
  eq('품목을 바꿔도 줄 분류와 표시는 그대로', [after.category, after.category_touched], ['SBS', true])
  eq('이익률은 그 줄 분류의 기본값으로 돌아간다(SBS 26)', after.profit_rate, 26)
}
console.log(fails === 0 ? '\n모두 통과' : `\n실패 ${fails}건`)
process.exit(fails === 0 ? 0 : 1)
