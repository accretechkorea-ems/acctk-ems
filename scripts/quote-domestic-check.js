// 국내조달품 줄 시험 — 일반 품목이 된 뒤의 계산과, 옛 줄을 건드리지 않는다는 약속.
//
//   node scripts/quote-domestic-check.js
//
// 왜 따로 두는가 — 이 줄의 뜻이 2026-10-23 에 바뀌었다(숨는 자사 부담 비용 → 일반 품목).
// 바뀐 쪽은 매출·부가세·이익에 들어가므로 **금액이 틀리면 고객에게 나가는 견적서가 틀린다**.
// 그리고 옛 줄(묶음도 판매단가도 없는 줄)은 여전히 숨어야 한다 — 지난 견적을 다시 그릴 때
// 없던 금액이 생기면 되돌릴 수 없다.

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

const { domesticRole, showsOnQuote, isBillableRow } = load(path.join(ROOT, 'lib/quoteDomestic.ts'))
const {
  calcRow, calcTotals, createDomesticRow, createRow, costJpyOf, overrideCostJpy,
} = load(path.join(ROOT, 'app/quote/calc.ts'))
const { profitBreakdown } = load(path.join(ROOT, 'lib/quoteProfit.ts'))

// 통화별 환율 묶음(lib/quoteCurrency.ts). **이 하네스의 줄은 전부 엔**이라
// 달러 값은 쓰이지 않는다 — 종전 `calcRow(row, 9.5)` 와 **같은 결과**여야 한다.
const RATES = { JPY: 9.5, USD: 1600 }

let fails = 0
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}`)
  if (!ok) console.log(`       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
}

const dom = (over = {}) => ({ ...createDomesticRow(), ...over })

console.log('── 역할 판정 ──')
eq('묶음 include → 포함사항', domesticRole({ row_kind: 'domestic', group_kind: 'include', unit_price: 0 }), 'include')
eq('포함사항은 값이 적혀 있어도 포함사항', domesticRole({ row_kind: 'domestic', group_kind: 'include', unit_price: 50000 }), 'include')
eq('묶음 없음 + 판매단가 0 → 옛 규칙(숨김)', domesticRole({ row_kind: 'domestic', group_kind: null, unit_price: 0 }), 'hidden')
eq('묶음 없음 + 판매단가 있음 → 일반 품목', domesticRole({ row_kind: 'domestic', group_kind: null, unit_price: 120000 }), 'item')
eq('묶음 base → 일반 품목', domesticRole({ row_kind: 'domestic', group_kind: 'base', unit_price: 0 }), 'item')
eq('묶음 option → 일반 품목', domesticRole({ row_kind: 'domestic', group_kind: 'option', unit_price: 0 }), 'item')
eq('domestic 이 아닌 줄은 늘 일반 품목', domesticRole({ row_kind: 'price_list', group_kind: null, unit_price: 0 }), 'item')
eq('빈 값도 일반 품목(부르는 쪽이 또 묻지 않게)', [domesticRole(null), domesticRole(undefined)], ['item', 'item'])

console.log('\n── 견적서에 나오는가 ──')
eq('일반 품목은 나온다', showsOnQuote({ row_kind: 'domestic', group_kind: null, unit_price: 1 }), true)
eq('포함사항도 나온다(금액은 「-」)', showsOnQuote({ row_kind: 'domestic', group_kind: 'include', unit_price: 0 }), true)
eq('옛 줄만 안 나온다', showsOnQuote({ row_kind: 'domestic', group_kind: null, unit_price: 0 }), false)
eq('가격표 품목은 당연히 나온다', showsOnQuote({ row_kind: 'price_list', unit_price: 0 }), true)

console.log('\n── 매출에 더하는가 ──')
eq('일반 품목은 더한다', isBillableRow({ row_kind: 'domestic', group_kind: null, unit_price: 1 }), true)
eq('포함사항은 안 더한다', isBillableRow({ row_kind: 'domestic', group_kind: 'include', unit_price: 50000 }), false)
eq('옛 줄도 안 더한다', isBillableRow({ row_kind: 'domestic', group_kind: null, unit_price: 0 }), false)
eq('할인은 더한다(음수로 깎인다)', isBillableRow({ row_kind: 'discount', unit_price: 0 }), true)

console.log('\n── 계산: 이익률로 역산 + 천원 올림 ──')
{
  // 원가 100,000원 · 이익률 40% → 166,666.67 → 천원 올림 167,000
  const r = calcRow(dom({ manual_cost_jpy: 100000, profit_rate: 40, quantity: 2, price_mode: 'rate' }), RATES)
  eq('단가(천원 올림)', r.unit_price, 167000)
  eq('공급가', r.supply_price, 334000)
  eq('부가세 10%', r.tax, 33400)
  eq('원가(환율·관세 없음)', r.product_price, 200000)
  eq('이익', r.profit, 134000)
  eq('실현 이익률', Number(r.realized_profit_rate.toFixed(4)), 40.1198)
  eq('관세율은 1 로 둔다', r.tariff_rate, 1)
  eq('환율은 원가에 쓰이지 않는다', r.product_price, 200000)
}

console.log('\n── 계산: 판매단가 직접 입력은 올리지 않는다 ──')
{
  const r = calcRow(dom({ manual_cost_jpy: 100000, manual_unit_price: 123456, quantity: 1, price_mode: 'price' }), RATES)
  eq('단가 그대로', r.unit_price, 123456)
  eq('공급가', r.supply_price, 123456)
  eq('부가세', r.tax, 12346)
  eq('원가', r.product_price, 100000)
  eq('이익', r.profit, 23456)
}

console.log('\n── 계산: 원가가 없으면 금액도 없다 ──')
{
  const r = calcRow(dom({ manual_cost_jpy: 0, profit_rate: 40, quantity: 1, price_mode: 'rate' }), RATES)
  eq('단가 0', r.unit_price, 0)
  eq('공급가 0', r.supply_price, 0)
  eq('이익 0', r.profit, 0)
}

console.log('\n── 합계: 일반 품목으로 들어간다 ──')
{
  const normal = calcRow(dom({ manual_cost_jpy: 100000, manual_unit_price: 200000, quantity: 1, price_mode: 'price' }), RATES)
  const t = calcTotals([normal])
  eq('매출에 든다', t.totalSupply, 200000)
  eq('부가세에 든다', t.totalTax, 20000)
  eq('원가에 든다', t.totalCost, 100000)
  eq('이익 = 매출 − 원가', t.totalProfit, 100000)
  eq('국내조달품 원가 표시값', t.domesticCost, 100000)
}

console.log('\n── 합계: 포함사항은 원가만 ──')
{
  const inc = calcRow(dom({ manual_cost_jpy: 300000, manual_unit_price: 0, quantity: 1, price_mode: 'price', group_kind: 'include' }), RATES)
  const t = calcTotals([inc])
  eq('매출 0', t.totalSupply, 0)
  eq('부가세 0', t.totalTax, 0)
  eq('원가에는 든다', t.totalCost, 300000)
  eq('이익은 음수(원가만 얹혔다)', t.totalProfit, -300000)
}

console.log('\n── 합계: 옛 줄도 원가만(지난 견적이 바뀌지 않는다) ──')
{
  // 옛 줄 모양 — 묶음 없음 · 판매단가 0 · 원가만 있다.
  const old = calcRow(dom({ manual_cost_jpy: 250000, manual_unit_price: 0, quantity: 1, price_mode: 'price', group_kind: null }), RATES)
  eq('역할은 숨김', domesticRole(old), 'hidden')
  const t = calcTotals([old])
  eq('매출 0', t.totalSupply, 0)
  eq('원가에만 든다', t.totalCost, 250000)
}

console.log('\n── 판관비·영업이익은 매출 기준이라 함께 움직인다 ──')
{
  const normal = calcRow(dom({ manual_cost_jpy: 1000000, manual_unit_price: 2000000, quantity: 1, price_mode: 'price' }), RATES)
  const t = calcTotals([normal])
  const b = profitBreakdown(t.totalSupply, t.totalCost, 'TSE')
  eq('매출 200만', b.revenue, 2000000)
  eq('매출이익 100만', b.grossProfit, 1000000)
  eq('판관비 30% = 60만', b.sga, 600000)
  eq('영업이익 40만', b.operatingProfit, 400000)
  eq('영업이익률 20%', b.operatingRate, 20)
}

console.log('\n── 가격표 구입가를 줄에서 고쳤을 때 ──')
// 가격표 값은 selectedItem 에 그대로 남고, 고친 값이 있으면 그것으로 계산한다.
// (화면은 그 차이를 「가격표 ¥…」로 보여 주고 되돌릴 수 있게 한다 — app/quote/QuoteItemRow.tsx)
const pl = (over = {}) => ({
  ...createRow(), row_kind: 'price_list',
  selectedItem: { id: 1, sheet_name: 'CMM', item_code: 'K-1', variant: '', item_name_jp: null, model_jp: null,
    item_name_en: null, model_en: null, price_jpy: 300000, cost_jpy: 204200, delivery_time: null, stock_quantity: null },
  ...over,
})
eq('고친 값이 없으면 가격표 값', costJpyOf(pl()), 204200)
eq('고친 값이 있으면 그 값', costJpyOf(pl({ cost_jpy_override: 180000 })), 180000)
eq('**0 도 고친 값이다**(「구입가 0」을 적은 것)', costJpyOf(pl({ cost_jpy_override: 0 })), 0)
eq('품목이 없고 고친 값도 없으면 0', costJpyOf({ ...createRow(), selectedItem: null }), 0)
eq('가격표에 구입가가 없어도 고친 값으로 계산된다',
  costJpyOf(pl({ selectedItem: { ...pl().selectedItem, cost_jpy: null }, cost_jpy_override: 50000 })), 50000)
{
  // 이익률 모드 — 구입가 ¥204,200 × 환율 9.5 × 관세 1.13 이 원가다. 고치면 그 식이 따라 바뀐다.
  const before = calcRow(pl({ profit_rate: 40, quantity: 1 }), RATES)
  const after = calcRow(pl({ profit_rate: 40, quantity: 1, cost_jpy_override: 180000 }), RATES)
  eq('고치면 원가가 따라 바뀐다', [before.product_price, after.product_price],
    [Math.round(204200 * 9.5 * 1.13), Math.round(180000 * 9.5 * 1.13)])
  eq('단가도 다시 계산된다(1,000원 올림)', [before.unit_price > after.unit_price, after.unit_price % 1000], [true, 0])
  eq('저장에 쓰는 구입가 칸도 고친 값이다', [before.cost_price_jpy, after.cost_price_jpy], [204200, 180000])
}
{
  // 판매가 모드 — 단가는 사람이 적은 그대로, 원가만 고친 구입가로 바뀐다.
  const r = calcRow(pl({ price_mode: 'price', manual_unit_price: 3000000, quantity: 2, cost_jpy_override: 100000 }), RATES)
  eq('판매가 모드에서도 원가가 고친 값을 쓴다', [r.unit_price, r.supply_price, r.product_price],
    [3000000, 6000000, Math.round(100000 * 9.5 * 1.13 * 2)])
}

console.log('\n── 저장값 → 고친 값 되살리기(다시쓰기) ──')
eq('저장값이 가격표와 같으면 고친 적이 없다', overrideCostJpy(204200, 204200), null)
eq('다르면 고친 값으로 되살린다', overrideCostJpy(180000, 204200), 180000)
eq('저장값이 비었으면 가격표를 따른다',
  [overrideCostJpy(null, 204200), overrideCostJpy(undefined, 204200), overrideCostJpy('', 204200)], [null, null, null])
eq('가격표 품목이 사라졌으면 저장값을 그대로 쓴다', overrideCostJpy(180000, null), 180000)
eq('문자열 숫자도 받는다(PostgREST)', overrideCostJpy('180000', 204200), 180000)
eq('숫자가 아니면 가격표를 따른다', overrideCostJpy('없음', 204200), null)
eq('0 이 저장돼 있으면 고친 값이다', overrideCostJpy(0, 204200), 0)
console.log('\n── 전 줄 엔이면 결과가 달라지지 않는다(다통화 2단계) ──')
// 통화 칸이 생긴 뒤에도 **엔 줄의 금액은 한 원도 바뀌지 않아야** 한다.
// 종전 식(구입가 × 엔환율 × 관세)을 여기서 손으로 다시 세워 비교한다 — calcRow 를 믿지 않는다.
{
  const JPY = RATES.JPY
  const 손계산 = (cost, qty, margin, tariff) => {
    const 원가단가 = cost * JPY * tariff
    const 단가 = Math.ceil((원가단가 / (1 - margin / 100)) / 1000) * 1000
    return { 단가, 공급가: 단가 * qty, 원가: Math.round(원가단가 * qty) }
  }
  const 표본 = [
    { cost: 204200, qty: 1, margin: 40, tariff: 1.13 },
    { cost: 18500, qty: 3, margin: 26, tariff: 1.13 },
    { cost: 1460, qty: 10, margin: 60, tariff: 1 },
    { cost: 3611100, qty: 2, margin: 40, tariff: 1.13 },
  ]
  for (const s of 표본) {
    const want = 손계산(s.cost, s.qty, s.margin, s.tariff)
    // 가격표 줄(통화 칸 기본값 = JPY)
    const row = calcRow(pl({ selectedItem: { ...pl().selectedItem, cost_jpy: s.cost }, quantity: s.qty, profit_rate: s.margin, tariff_rate: s.tariff }), RATES)
    eq(`가격표 엔 줄 — 구입가 ${s.cost} × ${s.qty}개`,
      [row.unit_price, row.supply_price, row.product_price, row.currency],
      [want.단가, want.공급가, want.원가, 'JPY'])
    // 수동입력 줄(통화를 손으로 JPY 로 둔 경우) — 같은 답이어야 한다
    const man = calcRow({ ...createRow(), row_kind: 'manual_jpy', currency: 'JPY', manual_cost_jpy: s.cost, quantity: s.qty, profit_rate: s.margin, tariff_rate: s.tariff }, RATES)
    eq(`수동입력 엔 줄 — 같은 답`, [man.unit_price, man.supply_price, man.product_price], [want.단가, want.공급가, want.원가])
  }
  eq('통화를 적지 않은 옛 줄도 엔으로 계산된다', (() => {
    const legacy = { ...pl({ profit_rate: 40, quantity: 1 }) }
    delete legacy.currency
    const got = calcRow(legacy, RATES)
    return [got.unit_price, got.supply_price, got.product_price]
  })(), (() => { const w = 손계산(204200, 1, 40, 1.13); return [w.단가, w.공급가, w.원가] })())
}

console.log('\n── 달러 줄은 달러 환율로 계산된다 ──')
{
  const usd = calcRow(pl({ selectedItem: { ...pl().selectedItem, cost_jpy: 1500, currency: 'USD' }, currency: 'USD', profit_rate: 26, quantity: 1, tariff_rate: 1.13 }), RATES)
  const 원가 = Math.round(1500 * RATES.USD * 1.13)
  eq('구입가 $1,500 × 1,600원 × 관세 1.13', [usd.product_price, usd.currency], [원가, 'USD'])
  eq('단가는 그 원가에서 역산된다(1,000원 올림)', usd.unit_price, Math.ceil((1500 * RATES.USD * 1.13 / (1 - 0.26)) / 1000) * 1000)
  eq('**엔 환율로 계산하면 150배 작다**(통화를 안 보면 생기는 일)',
    usd.product_price > Math.round(1500 * RATES.JPY * 1.13) * 100, true)
  const noRate = calcRow(pl({ selectedItem: { ...pl().selectedItem, cost_jpy: 1500, currency: 'USD' }, currency: 'USD', profit_rate: 26, quantity: 1 }), { JPY: RATES.JPY })
  eq('달러 환율이 없으면 금액을 만들지 않는다', [noRate.product_price, noRate.supply_price], [0, 0])
}
console.log(fails === 0 ? '\n모두 통과' : `\n실패 ${fails}건`)
process.exit(fails === 0 ? 0 : 1)
