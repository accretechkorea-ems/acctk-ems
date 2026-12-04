// 엑셀 일괄 입·출고 — **수량을 서버가 읽고 서버가 셈한다** (2026-12-04, 낮 5부).
//
//   node scripts/inventory-bulk-check.js
//
// ── 무엇을 지키나 ────────────────────────────────────────────────────────────
//   일괄 처리가 브라우저에서 표 **셋**을 고치고 있었다 — bulk_uploads 를 만들고,
//   줄마다 inventory_items.quantity 를 **화면이 셈한 값**으로 덮어쓰고,
//   inventory_logs 에 줄을 넣고, 끝에 성공·실패 수를 고쳤다.
//   출고는 재고를 **줄이는** 일이고, 콘솔에서 같은 길을 흉내 내면 아무 품목의
//   수량이나 적어 넣을 수 있었다(막는 것은 RLS 하나였다).
//
//   이제 `/api/inventory-bulk` 이 쓴다. 지키는 것 넷:
//     ① 칸을 꺼내는 규칙은 lib/inventoryBulk.ts **한 곳**이다(화면이 하던 그대로)
//     ② 라우트가 지금 재고를 읽고 셈한다 — 화면은 새 수량을 보내지 않는다
//     ③ 줄마다의 판정 순서와 결과 문구가 그대로다(결과표가 같아 보여야 한다)
//     ④ 한 줄이 실패해도 나머지는 계속 가고, 기록 넣기가 실패하면 수량을 되돌린다
//
// 칸을 꺼내는 함수는 순수 함수라 **돌려 본다**. 키 없이, 서버 없이 돈다.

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

const { sourceOf: code } = load('./lib/source')
const bw = load('./browserWrites')

const B = load(path.join(ROOT, 'lib/inventoryBulk.ts'))
const ROUTE = code('app/api/inventory-bulk/route.ts')
const PAGE = code('app/inventory/page.tsx')
const SHARED = code('app/inventory/inventoryShared.ts')

console.log('── ① 보낸 값의 꼴 ──')
{
  const good = { type: 'out', fileName: 'a.xlsx', rows: [{ 부품코드: 'X' }] }
  eq('셋이 오면 받는다', B.bulkRequest(good), good)
  eq('파일명이 없어도 된다', B.bulkRequest({ type: 'in', rows: [{}] }),
    { type: 'in', fileName: '', rows: [{}] })

  const bad = (what, body) => ok(what, B.bulkRequest(body).code === B.BULK_BAD_REQUEST,
    JSON.stringify(B.bulkRequest(body)))
  bad('몸통이 없으면 막는다', null)
  bad('종류가 없으면 막는다', { rows: [{}] })
  bad('종류가 딴 말이면 막는다', { type: 'delete', rows: [{}] })
  bad('줄이 없으면 막는다', { type: 'out', rows: [] })
  bad('줄이 배열이 아니면 막는다', { type: 'out', rows: { 부품코드: 'X' } })
  bad('줄에 객체가 아닌 것이 섞이면 막는다', { type: 'out', rows: [{}, 'X'] })
}

console.log('── ② 칸을 꺼내는 규칙은 한 곳이다 ──')
{
  const out = B.bulkFields({ 부품코드: ' X-1 ', 출고수량: 3, 출고업체: ' 가나 ', 사유: '', 부서명: '서비스' }, 'out')
  eq('출고 — 부품코드·수량·업체·사유·부서', [out.partCode, out.qty, out.outletCompany, out.reason, out.dept],
    ['X-1', 3, '가나', null, '서비스'])
  eq('출고에는 입고 칸이 없다', [out.poNo, out.lotNo, out.location, out.receivedDate], [null, null, null, null])

  // 수량은 세 이름 가운데 **먼저 있는 것**을 본다(출고수량 → 입고수량 → 수량).
  eq('입고수량도 본다', B.bulkFields({ 입고수량: 5 }, 'in').qty, 5)
  eq('수량도 본다', B.bulkFields({ 수량: 7 }, 'in').qty, 7)
  eq('칸이 비면 0', B.bulkFields({}, 'out').qty, 0)
  // ⚠ 숫자가 아니면 NaN 이다 — 종전과 같다(그 줄은 DB 가 거절한다).
  ok('숫자가 아니면 NaN', Number.isNaN(B.bulkFields({ 수량: '세 개' }, 'in').qty))

  const i = B.bulkFields({ 부품코드: 'Y', 입고수량: 2, 'PO No.': ' P1 ', 제번: 'L1', 보관장소: '1층', 매입일자: 45000 }, 'in')
  eq('입고 — PO·제번·보관장소', [i.poNo, i.lotNo, i.location], ['P1', 'L1', '1층'])
  eq('엑셀 날짜 시리얼을 날짜로', i.receivedDate, '2023-03-15')
  eq('PO번호 라는 머리글도 본다', B.bulkFields({ PO번호: 'P2' }, 'in').poNo, 'P2')
  eq('빈 날짜는 null', B.parseExcelDate(''), null)
  eq('글자 날짜는 다듬어 그대로', B.parseExcelDate(' 2026-12-04 '), '2026-12-04')

  // 메모 — 입고는 PO·제번·부서를 ' / ' 로, 출고는 부서만.
  eq('입고 메모', B.bulkNote({ poNo: 'P1', lotNo: 'L1', dept: '서비스' }, 'in'), 'PO: P1 / 제번: L1 / 부서: 서비스')
  eq('입고 메모 — 있는 것만', B.bulkNote({ poNo: null, lotNo: 'L1', dept: null }, 'in'), '제번: L1')
  eq('입고 메모 — 전부 비면 null', B.bulkNote({ poNo: null, lotNo: null, dept: null }, 'in'), null)
  eq('출고 메모', B.bulkNote({ dept: '서비스' }, 'out'), '부서: 서비스')
  eq('출고 메모 — 부서가 없으면 null', B.bulkNote({ dept: null }, 'out'), null)

  // 입고일 때만 함께 고치는 칸들(값이 있는 것만).
  eq('출고는 수량만 고친다', B.bulkItemPatch({ poNo: 'P1' }, 'out', 9), { quantity: 9 })
  eq('입고는 있는 칸을 함께 고친다',
    B.bulkItemPatch({ poNo: 'P1', lotNo: null, location: '2층', receivedDate: '2026-12-04' }, 'in', 9),
    { quantity: 9, po_no: 'P1', location: '2층', received_date: '2026-12-04' })
}

console.log('── ③ 라우트 — 지금 재고를 읽고 서버가 셈한다 ──')
{
  ok('재고 메뉴 권한을 본다', /loadCaller\(\s*\n?\s*\{ kind: 'menu', keys: \['inventory'\] \}/.test(ROUTE))
  ok('꼴은 lib 가 가른다', ROUTE.includes('bulkRequest(await req.json()'))
  ok('칸도 lib 가 꺼낸다', ROUTE.includes('bulkFields(row, type)'))
  ok('메모도 lib 가 만든다', ROUTE.includes('bulkNote(f, type)'))
  ok('고치는 칸도 lib 가 고른다', ROUTE.includes('bulkItemPatch(f, type, newQty)'))
  ok('지금 재고를 읽는다', /from\('inventory_items'\)[\s\S]{0,120}select\('item_id, part_code, item_name, quantity'\)/.test(ROUTE))
  ok('서버가 셈한다', ROUTE.includes("type === 'out' ? item.quantity - qty : item.quantity + qty"))
  ok('올린 사람은 세션이 정한다', ROUTE.includes('engineer_id: caller.engineer_id'))
  ok('몸통의 engineer_id 를 보지 않는다', !/body\.engineer_id|b\.engineer_id/.test(ROUTE))

  // 판정 순서 — 부품코드 없음 → 미등록 → 수량 오류 → 재고 부족.
  const iNo = ROUTE.indexOf('BULK_NO_PART_CODE }')
  const iUnk = ROUTE.indexOf('BULK_UNKNOWN_PART }')
  const iQty = ROUTE.indexOf('BULK_BAD_QTY }')
  const iShort = ROUTE.indexOf('bulkShortText(item.quantity)')
  ok('판정 순서가 그대로다', iNo > 0 && iNo < iUnk && iUnk < iQty && iQty < iShort,
    `${iNo} · ${iUnk} · ${iQty} · ${iShort}`)

  ok('한 줄이 실패해도 계속 간다', (ROUTE.match(/continue/g) || []).length >= 6)
  ok('기록이 실패하면 수량을 되돌린다',
    /update\(\{ quantity: item\.quantity \}\)\.eq\('item_id', item\.item_id\)/.test(ROUTE))
  ok('같은 품목은 앞 줄 결과를 이어 받는다', ROUTE.includes('liveItems[idx] = { ...liveItems[idx], quantity: newQty }'))
  ok('끝에 성공·실패 수를 적는다', /success_count: successCount, fail_count: results\.length - successCount/.test(ROUTE))
  ok('기록 줄을 못 만들어도 멈추지 않는다', ROUTE.includes('const bulkId = bulkData?.upload_id ?? null'))
  ok('결과를 돌려준다', /NextResponse\.json\(\{ ok: true, results \}\)/.test(ROUTE))
}

console.log('── ④ 화면 — 시트만 읽는다 ──')
{
  ok('라우트로 보낸다', PAGE.includes("fetch('/api/inventory-bulk'"))
  ok('읽어 낸 줄을 그대로 보낸다', PAGE.includes('rows: excelRows'))
  ok('시트 읽기는 그대로 화면이 한다', PAGE.includes("import('xlsx')"))
  ok('돌려받은 결과를 그린다', PAGE.includes('setExcelResults((saved.results ?? []) as ExcelResult[])'))
  ok('화면이 수량을 셈하지 않는다', !/item\.quantity - qty|item\.quantity \+ qty/.test(PAGE))
  ok('미리보기의 날짜도 **같은 함수**다', PAGE.includes("parseExcelDate } from '@/lib/inventoryBulk'"))
  ok('옆 모듈에는 그 함수가 남아 있지 않다', !SHARED.includes('export const parseExcelDate'))

  // 재고 화면에 직접 쓰기가 **하나도 없다**.
  const sites = bw.writeSites(ROOT).filter(s => s.file === 'app/inventory/page.tsx')
  eq('화면이 직접 쓰는 자리', sites.map(s => `${s.table} ${s.op}`), [])

  // 세 표는 앱 전체에서도 브라우저 쓰기가 0 이다 — revoke 를 말할 수 있는 상태다.
  const all = bw.writeSites(ROOT)
  for (const t of ['bulk_uploads', 'inventory_items', 'inventory_logs']) {
    eq(`${t} 의 브라우저 쓰기`, all.filter(s => s.table === t).map(s => s.file + ':' + s.line), [])
  }
}

console.log(fails === 0 ? '\n통과 — 엑셀 일괄' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
