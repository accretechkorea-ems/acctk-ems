// 발주일 — **사람이 고른 날**이 수주 시각이 된다 (2026-12-02).
//
//   node scripts/purchase-order-check.js
//
// ── 무엇이 잘못돼 있었나 ──────────────────────────────────────────────────
//   발주 시각(quotes.purchase_order_at)이 **발주서를 올린 순간**이었다. 발주서는 며칠
//   지나 올라오는 일이 흔해서(주말·출장·메일 확인) 11월 말 발주가 12월 실적으로 잡혔다.
//   order_date 칸은 처음부터 비어 있다 — 쓰는 코드가 없다(그 칸은 건드리지 않는다).
//
// ── 지금 지키는 것 ────────────────────────────────────────────────────────
//   ① 규칙은 lib/quoteOrderDate.ts **하나**다 — 화면과 서버가 같은 함수를 쓴다.
//      기본 오늘 · 과거 허용 · **미래 금지** · 저장은 그 날 09:00 KST.
//   ② 등록 창 둘(실적 현황·홈의 내 견적)과 수정 창(발주관리)에 같은 칸이 선다.
//   ③ 고친 날은 **자국이 남고**(customer_events) 포캐스트의 종료일·수주 전환 이력도
//      같은 날로 맞춰진다(lib/forecastSync.ts 의 applyOrderDate).
//
// 순수 규칙은 **돌려 본다**. 키 없이 서버 없이 돈다.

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
  if (cond) console.log(`OK   ${name}`)
  else { fails++; console.error(`FAIL ${name}${hint ? `  — ${hint}` : ''}`) }
}
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want),
  `got ${JSON.stringify(got)} · want ${JSON.stringify(want)}`)

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
const D = load(path.join(ROOT, 'lib/quoteOrderDate.ts'))

console.log('── ① 규칙은 함수 하나다 ──')
const TODAY = '2026-12-02'
eq('모양을 가린다', [D.isOrderDate('2026-12-02'), D.isOrderDate('2026-12-2'), D.isOrderDate('')], [true, false, false])
eq('오늘은 미래가 아니다', D.isFutureOrderDate(TODAY, TODAY), false)
eq('내일은 미래다', D.isFutureOrderDate('2026-12-03', TODAY), true)
eq('어제는 미래가 아니다(과거는 고를 수 있다)', D.isFutureOrderDate('2026-11-30', TODAY), false)

// 저장값 — 그 날 **09:00 KST**. 자정이 아닌 까닭: 자정은 시간대가 한 칸만 어긋나도 전날이 된다.
eq('저장값은 09:00 KST', D.orderedAtOf('2026-11-28'), '2026-11-28T09:00:00+09:00')
eq('모양이 아니면 null', D.orderedAtOf('2026-11'), null)
// 한국 날짜로 되읽으면 **같은 날**이다(왕복).
eq('되읽어도 같은 날', D.orderDateOf(D.orderedAtOf('2026-11-28')), '2026-11-28')
eq('UTC 로 적힌 시각도 한국 날짜로 읽는다', D.orderDateOf('2026-11-27T23:30:00Z'), '2026-11-28')
eq('비었으면 빈 글자', D.orderDateOf(null), '')

console.log('\n── ② 받은 값을 하나로 — 기본 오늘 · 미래 거절 ──')
eq('비우면 오늘', D.pickOrderDate('', TODAY), { ok: true, date: TODAY, at: '2026-12-02T09:00:00+09:00' })
eq('안 보내도 오늘', D.pickOrderDate(null, TODAY), { ok: true, date: TODAY, at: '2026-12-02T09:00:00+09:00' })
eq('과거는 그대로', D.pickOrderDate('2026-10-05', TODAY), { ok: true, date: '2026-10-05', at: '2026-10-05T09:00:00+09:00' })
eq('미래는 거절', D.pickOrderDate('2026-12-03', TODAY), { ok: false, error: D.ORDER_DATE_FUTURE })
eq('모양이 아니면 거절', D.pickOrderDate('2026/12/01', TODAY), { ok: false, error: D.ORDER_DATE_BAD })

console.log('\n── ③ 서버가 마지막으로 본다 ──')
const ROUTE = read('app/api/purchase-order/route.ts')
ok('등록 — 고른 날을 쓴다', /const picked = pickOrderDate\(formData\.get\('orderDate'\) as string \| null, todayKST\(\)\)/.test(ROUTE))
ok('등록 — 미래면 400', /if \(!picked\.ok\) return NextResponse\.json\(\{ error: picked\.error \}, \{ status: 400 \}\)/.test(ROUTE))
ok('등록 — purchase_order_at 이 그 값이다', /purchase_order_at: picked\.at,/.test(ROUTE))
ok('등록 — 「올린 순간」을 더 이상 쓰지 않는다', !/purchase_order_at: new Date\(\)\.toISOString\(\)/.test(ROUTE))
ok('수정 — 보낸 경우에만 손댄다', /const pickedEdit = rawOrderDate === null \? null : pickOrderDate\(rawOrderDate, todayKST\(\)\)/.test(ROUTE))
ok('수정 — 미래면 400', /if \(pickedEdit && !pickedEdit\.ok\) return NextResponse\.json\(\{ error: pickedEdit\.error \}, \{ status: 400 \}\)/.test(ROUTE))
ok('수정 — 같은 날을 다시 보내면 아무 일도 없다', /const orderMoved = !!\(pickedEdit && pickedEdit\.ok && beforeAt && pickedEdit\.date !== beforeDate\)/.test(ROUTE))
ok('수정 — 자국을 남긴다', /event_type: 'quote_order_date_changed'/.test(ROUTE))
// **order_date 는 건드리지 않는다** — 그 칸은 비어 있고 쓰는 코드가 없다(지시).
ok('order_date 를 쓰지 않는다', !/order_date:/.test(ROUTE))

console.log('\n── ④ 포캐스트 — 종료일·수주 전환 이력도 그 날 ──')
const SYNC = read('lib/forecastSync.ts')
ok('등록 뒤 맞춘다', /await applyOrderDate\(supabaseAdmin, Number\(quoteId\), picked\.at, caller\.engineer_id\)/.test(ROUTE))
ok('수정 뒤에도 맞춘다', /await applyOrderDate\(supabaseAdmin, Number\(quoteId\), pickedEdit\.at, caller\.engineer_id\)/.test(SYNC) || /await applyOrderDate\(supabaseAdmin, Number\(quoteId\), pickedEdit\.at, caller\.engineer_id\)/.test(ROUTE))
ok('수주로 올라간 건에만 뜻이 있다', /if \(!opp \|\| opp\.stage !== AUTO_STAGE_WON\) return \{ changed: false \}/.test(SYNC))
ok('종료일을 그 날로', /\.update\(\{ closed_at: date \}\)/.test(SYNC))
ok('이력의 날짜도 그 날로', /\.update\(\{ changed_at: at \}\)\.eq\('opportunity_id', oppId\)\.eq\('to_stage', AUTO_STAGE_WON\)/.test(SYNC))
ok('이력이 없으면 하나 남긴다', /await recordStageChange\(sb as never, \{/.test(SYNC))
ok('표가 없는 DB 에서는 조용히 넘어간다', /stageTableMissing\(histErr\)/.test(SYNC))

console.log('\n── ⑤ 창 셋에 같은 칸 ──')
for (const [name, file] of [
  ['실적 현황', 'app/sales/page.tsx'],
  ['홈 내 견적', 'components/dashboard/MyQuotesPanel.tsx'],
]) {
  const SRC = read(file)
  ok(`${name} — 발주일 칸이 있다`, /<div style=\{\{ fontSize: 11, color: GRAY, marginBottom: 6, fontWeight: 600 \}\}>발주일<\/div>/.test(SRC))
  ok(`${name} — 기본은 오늘`, /const \[poOrderDate, setPoOrderDate\] = useState\(todayKST\(\)\)/.test(SRC))
  ok(`${name} — 달력이 미래를 막는다`, /value=\{poOrderDate\} max=\{todayKST\(\)\}/.test(SRC))
  ok(`${name} — 창을 열 때 오늘로 채운다`, /setPoOrderDate\(todayKST\(\)\)/.test(SRC))
  ok(`${name} — 보낼 때 같은 함수로 막는다`, /isFutureOrderDate\(poOrderDate, todayKST\(\)\)/.test(SRC))
  ok(`${name} — 발주일을 함께 보낸다`, /orderDate: poOrderDate,/.test(SRC))
}
{
  const SRC = read('app/purchase/page.tsx')
  ok('수정 창 — 발주일 칸이 있다', />발주일<\/div>/.test(SRC))
  ok('수정 창 — 그 견적의 날짜로 채운다', /setEditOrderDate\(orderDateOf\(q\.purchase_order_at\)\)/.test(SRC))
  ok('수정 창 — 달력이 미래를 막는다', /value=\{editOrderDate\} max=\{todayKST\(\)\}/.test(SRC))
  ok('수정 창 — 발주서가 있는 건에만 뜬다', /\{editScheduleModal\.purchase_order_at && \(/.test(SRC))
  ok('수정 창 — 보낼 때 같은 함수로 막는다', /isFutureOrderDate\(editOrderDate, todayKST\(\)\)/.test(SRC))
  ok('수정 창 — 실패를 삼키지 않는다', /toast\.error\(j\.error \|\| '저장하지 못했습니다'\)/.test(SRC))
}
// 문턱 — 발주 메뉴가 있는 팀·관리자, 또는 **그 견적의 작성자**. 라우트의 공통 판정이 세운다.
ok('문턱은 라우트가 세운다', /const privileged = canViewMenu\(attachTeamPerm\(teamPerms, caller\), 'purchase'\)/.test(ROUTE)
  && /ownerQuote\.engineer_id !== caller\.engineer_id/.test(ROUTE))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
