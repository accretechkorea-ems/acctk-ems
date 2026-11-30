// 견적 — **대리점 재고 보유(E.U 없음)** (2026-11-30)
//
//   node scripts/quote-dealer-stock-check.js
//
// ── 무슨 일인가 ──────────────────────────────────────────────────────────
//   대리점이 **제 재고로** 사 두는 건이 있다. 그 순간에는 쓸 사람(E.U)이 없다. 그런데
//   화면은 대리점을 고르면 E.U 를 **반드시** 받았다 — 그래서 아무 사업장이나 골라 넣었고,
//   그 사업장에 **남의 거래 이력**이 붙었다.
//
// 지키는 약속
//   ① 폼 검증 — 대리점 + 재고 = 통과 · 대리점 + E.U 없음 + 재고 아님 = 막힘.
//   ② 그 건은 어디서나 「대리점 재고」로 읽힌다(빈칸이 아니다).
//   ③ 칸이 없어도 돈다 — 저장은 그 칸만 빼고, 폼은 항목을 숨기고 한 줄로 알린다.
//   ④ 통계는 **고객사 없음**으로 집계된다(customer_id 가 null 이므로 저절로 그렇다).
//
// ※ 이 파일은 **열쇠 없이** 돈다 — 글자와 순수 함수만 본다. 견적 번호를 쓰지 않는다.

const fs = require('fs')
const path = require('path')
const Module = require('module')
const ROOT = path.join(__dirname, '..')
const ts = require(path.join(ROOT, 'node_modules/typescript'))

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
  if (cond) console.log(`OK   ${name}`)
  else { fails++; console.error(`FAIL ${name}${hint ? `  — ${hint}` : ''}`) }
}
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want),
  `got ${JSON.stringify(got)} · want ${JSON.stringify(want)}`)

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
const E = require(path.join(ROOT, 'lib/quoteEuName.ts'))

const SQL = read('db/quotes_dealer_stock_20261130.sql')
const FORM = read('app/quote/page.tsx')
const CARD = read('components/quote/CustomerCard.tsx')
const HOOK = read('hooks/quote/useQuoteCustomer.ts')
const SUBMIT = read('hooks/quote/useQuoteSubmit.tsx')

console.log('\n── ① 폼 검증 ──')
/**
 * 화면의 그 줄을 **그대로 옮긴 판정**이다 — 글자만 보는 것으로는 「막히는가」를 알 수 없어
 * 여기서 값을 넣어 본다. 아래 ok 가 화면의 줄과 같은 꼴인지 함께 센다.
 */
const euBlocked = (isDealer, euCustomerId, dealerStock) =>
  isDealer && !euCustomerId && !dealerStock
ok('화면이 그 판정을 쓴다',
  FORM.includes('eu: isDealer && !euCustomerId && !dealerStock ?'))
ok('대리점 + 재고 = 통과', euBlocked(true, null, true) === false)
ok('대리점 + E.U = 통과', euBlocked(true, 1790, false) === false)
ok('대리점 + E.U 없음 + 재고 아님 = 막힘', euBlocked(true, null, false) === true)
ok('직판은 애초에 묻지 않는다', euBlocked(false, null, false) === false)
// E.U 를 고르면 재고 깃발은 내려간다 — 둘이 함께 설 수 없다.
ok('E.U 를 고르면 재고가 풀린다', /const handleEUSelect = \(c: CustomerResult\) => \{[\s\S]{0,160}setDealerStock\(false\)/.test(HOOK))
ok('직판으로 바꾸면 재고도 내려간다', /const clearEu = \(\) => \{[\s\S]{0,260}setDealerStock\(false\)/.test(HOOK))

console.log('\n── ② 어디서나 「대리점 재고」로 읽힌다 ──')
eq('글자', E.DEALER_STOCK_LABEL, '대리점 재고')
// 칸이 참이면 그렇다.
ok('칸으로 안다', E.isDealerStock({ dealer_stock: true, dealer_id: 7, customer_id: null }))
// 칸이 없어도 **모양**으로 안다 — 대리점은 있고 E.U 가 비었다.
ok('모양으로도 안다(칸 적용 전)', E.isDealerStock({ dealer_id: 7, customer_id: null }))
ok('직판은 아니다', !E.isDealerStock({ dealer_id: null, customer_id: null }))
ok('E.U 가 있으면 아니다', !E.isDealerStock({ dealer_id: 7, customer_id: 1790 }))
eq('표의 글자', E.quoteCustomerLabel(null, null, '-', true), '대리점 재고')
eq('재고가 아니면 종전대로', E.quoteCustomerLabel(null, null), E.EU_UNSET_LABEL)
eq('이름이 있으면 그대로', E.quoteCustomerLabel(1790, '가나정밀'), '가나정밀')

console.log('\n── ②-ⓑ 그 글자를 쓰는 자리들 ──')
const SITES = [
  ['견적 목록(실적 현황)', 'app/sales/page.tsx'],
  ['내 견적', 'components/dashboard/MyQuotesPanel.tsx'],
  ['포캐스트 통계용', 'app/pipeline/page.tsx'],
  ['엑셀', 'lib/quoteExcel.ts'],
  ['결재 검토표(상세)', 'lib/approval/quoteReview.ts'],
  ['활동 이력', 'components/customer/ActivityTimeline.tsx'],
]
for (const [what, file] of SITES) ok(`${what}`, /isDealerStock\(/.test(read(file)))
// PDF — 비고의 E.U 한 줄. 빈칸으로 두지 않는다.
ok('PDF 비고의 E.U 줄', FORM.includes('if (isDealer && dealerStock) parts.push(`* E.U  : ${DEALER_STOCK_LABEL}`)'))
// 폼에서 고른 뒤에도 그 자리에 선다.
ok('폼의 칩', CARD.includes('{DEALER_STOCK_LABEL}'))
ok('드롭다운 맨 위 항목', CARD.includes('대리점 재고 보유 (E.U 없음)') && /where: 'top'/.test(CARD))
ok('직판이면 항목이 아예 없다', /\{isDealer && \(/.test(CARD))

console.log('\n── ③ 칸이 없어도 돈다 ──')
ok('SQL 은 칸 하나 + 알림뿐', /add column if not exists dealer_stock boolean not null default false/.test(SQL)
  && /notify pgrst, 'reload schema'/.test(SQL))
ok('FK 는 더하지 않는다', !/references/.test(SQL))
ok('[0단계] 조회가 있다', /information_schema\.columns/.test(SQL) && /\[0단계\]/.test(SQL))
ok('재실행 안전', /begin;/.test(SQL) && /commit;/.test(SQL))
ok('저장은 그 칸만 빼고 다시', /dsErr\.code === '42703' \|\| dsErr\.code === 'PGRST204'/.test(SUBMIT)
  && /dealer_stock 칸이 아직 없다/.test(SUBMIT))
ok('폼은 칸이 있는지 먼저 묻는다', /from\('quotes'\)\.select\('dealer_stock'\)\.limit\(1\)/.test(HOOK))
ok('없으면 항목을 숨긴다', /extras=\{dealerStockReady === false \? undefined/.test(CARD))
ok('없으면 한 줄로 알린다', CARD.includes('DB 적용 필요'))

console.log('\n── ④ 통계 — 고객사 없음 ──')
/**
 * 재고 건은 customer_id 가 **null** 이다. 고객사별 집계는 그 값으로 묶으므로 저절로
 * 빠지고, 대리점 매출은 dealer_id 로 잡히므로 그대로 들어간다 — 고칠 코드가 없다.
 * 여기서는 그 전제(두 칸의 뜻)가 바뀌지 않았는지만 지킨다.
 */
const P = require(path.join(ROOT, 'lib/quoteCustomerPick.ts'))
eq('대리점 건의 두 칸', P.quoteCustomerColumns({ isDealer: true, customerId: 7, euCustomerId: null }),
  { customer_id: null, dealer_id: 7 })
eq('직판은 그대로', P.quoteCustomerColumns({ isDealer: false, customerId: 1790, euCustomerId: null }),
  { customer_id: 1790, dealer_id: null })
ok('그 줄은 고객사 집계에 들어갈 수 없다(customer_id 가 없다)',
  P.quoteCustomerColumns({ isDealer: true, customerId: 7, euCustomerId: null }).customer_id === null)

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
