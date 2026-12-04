// 재입고 — **지금 수량은 서버가 읽고 서버가 더한다** (2026-12-04, 낮 5부).
//
//   node scripts/inventory-restock-check.js
//
// ── 무엇을 지키나 ────────────────────────────────────────────────────────────
//   재입고가 브라우저에서 표 둘을 고치고 있었다.
//     ① `inventory_items.quantity` 를 **화면이 셈한 값**으로 덮어썼다 —
//        화면이 들고 있던 수량이 낡았으면(그 사이 누가 출고했으면) 낡은 값 +
//        재입고분으로 덮어쓴다. 창고 수량이 조용히 되살아나는 길이다.
//     ② `inventory_logs` 에 'in' 줄을 넣고, 깃발 RPC 까지 브라우저가 불렀다.
//
//   이제 `/api/inventory-restock` 이 쓴다. 지키는 것 넷:
//     ① 보내는 것은 (줄 번호, 수량, 사유) 셋뿐 — **새 수량을 보내지 않는다**
//     ② 라우트가 지금 수량을 **DB 에서 읽어** 더한다
//     ③ 출고 줄만, 이미 재입고된 줄은 다시 처리하지 않는다
//     ④ 바뀌지 않은 것 — 일의 순서(수량 → 'in' 줄 → 깃발), 돌려주는 줄의 모양,
//        화면이 목록을 그 자리에서 고치는 것(fetchAll 은 깃발을 덮는다)
//
// 꼴을 가르는 함수는 순수 함수라 **돌려 본다**. 키 없이, 서버 없이 돈다.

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

// 소스 읽기·주석 걷기는 **scripts/lib/source.js 한 곳**이다(줄끝 정규화 포함).
const { sourceOf: code } = load('./lib/source')
const bw = load('./browserWrites')

const L = load(path.join(ROOT, 'lib/inventoryRestock.ts'))
const ROUTE_REL = 'app/api/inventory-restock/route.ts'
const ROUTE = code(ROUTE_REL)
const PAGE = code('app/inventory/page.tsx')

console.log('── ① 보낸 값의 꼴 ──')
{
  eq('셋이 오면 받는다', L.restockRequest({ log_id: 7, quantity: 3, reason: ' 오배송 ' }),
    { logId: 7, quantity: 3, reason: '오배송' })
  eq('사유가 비면 null', L.restockRequest({ log_id: 7, quantity: 1, reason: '   ' }),
    { logId: 7, quantity: 1, reason: null })
  eq('사유가 없어도 된다', L.restockRequest({ log_id: 7, quantity: 1 }),
    { logId: 7, quantity: 1, reason: null })
  eq('글자로 온 수도 받는다', L.restockRequest({ log_id: '7', quantity: '2' }),
    { logId: 7, quantity: 2, reason: null })

  const bad = (what, body) => ok(what, L.restockRequest(body).code === L.RESTOCK_BAD_REQUEST,
    JSON.stringify(L.restockRequest(body)))
  bad('몸통이 없으면 막는다', null)
  bad('줄 번호가 없으면 막는다', { quantity: 1 })
  bad('줄 번호가 0 이면 막는다', { log_id: 0, quantity: 1 })
  bad('수량이 0 이면 막는다', { log_id: 7, quantity: 0 })
  bad('수량이 음수면 막는다', { log_id: 7, quantity: -3 })
  bad('수량이 소수면 막는다', { log_id: 7, quantity: 1.5 })
  bad('수량이 글자면 막는다', { log_id: 7, quantity: '세 개' })

  // ⚠ 창고 수량을 **보내는 길이 없다**. 꼴에 그 칸이 없으니 라우트가 쓸 수도 없다.
  const got = L.restockRequest({ log_id: 7, quantity: 1, quantity_new: 999, engineer_id: 3 })
  eq('새 수량·engineer_id 는 받지 않는다', Object.keys(got).sort(), ['logId', 'quantity', 'reason'])
}

console.log('── ② 라우트 — 지금 수량을 **DB 에서 읽어** 더한다 ──')
{
  ok('재고 메뉴 권한을 본다', /loadCaller\(\s*\n?\s*\{ kind: 'menu', keys: \['inventory'\] \}/.test(ROUTE))
  ok('꼴은 lib 가 가른다', ROUTE.includes('restockRequest(await req.json()'))
  ok('지금 수량을 읽는다', /from\('inventory_items'\)[\s\S]{0,80}select\('item_id, quantity'\)/.test(ROUTE))
  ok('서버가 더한다', ROUTE.includes('Number(item.quantity) + want.quantity'))
  ok('쓴 사람은 세션이 정한다', ROUTE.includes('engineer_id: caller.engineer_id'))
  ok('몸통의 engineer_id 를 보지 않는다', !/body\.engineer_id|b\.engineer_id/.test(ROUTE))

  // 순서 — 수량 → 'in' 줄 → 깃발. 하나라도 앞뒤가 바뀌면 재입고가 두 번 될 수 있다.
  const iUp = ROUTE.indexOf(".update({ quantity })")
  const iIns = ROUTE.indexOf("log_type: 'in'")
  const iFlag = ROUTE.indexOf("rpc('mark_log_restocked'")
  ok('수량 → 입고 줄 → 깃발 순서다', iUp > 0 && iUp < iIns && iIns < iFlag,
    `${iUp} · ${iIns} · ${iFlag}`)

  ok('돌려주는 줄의 모양이 그대로다', ROUTE.includes("select('*, inventory_items(item_name, part_code)')"))
  ok('새 수량도 함께 돌려준다', /NextResponse\.json\(\{ ok: true, log: made, quantity \}\)/.test(ROUTE))
}

console.log('── ③ 출고 줄만, 한 번만 ──')
{
  ok('출고 줄인지 본다', ROUTE.includes("log.log_type !== 'out'"))
  ok('이미 재입고된 줄은 막는다', ROUTE.includes('log.is_restocked'))
  ok('없는 줄은 404', /RESTOCK_LOG_NOT_FOUND, 404/.test(ROUTE))
  ok('낱말이 셋 다 lib 에 있다',
    [L.RESTOCK_LOG_NOT_FOUND, L.RESTOCK_NOT_OUT, L.RESTOCK_ALREADY].every(v => typeof v === 'string'))
  // 윗한계는 **일부러 넣지 않았다** — 화면 스테퍼에 윗한계가 없어서 넣으면 동작이 바뀐다.
  ok('출고 수량과 견주지 않는다(동작 변화 0)', !/quantity_out\s*<|>\s*quantity_out/.test(ROUTE))
}

console.log('── ④ 화면 — 이제 쓰지 않는다 ──')
{
  ok('라우트로 보낸다', PAGE.includes("fetch('/api/inventory-restock'"))
  ok('화면이 새 수량을 셈하지 않는다', !PAGE.includes('item.quantity + restockQty'))
  ok('화면이 깃발 RPC 를 부르지 않는다', !PAGE.includes("rpc('mark_log_restocked'"))
  ok('돌려받은 수량을 그 자리에 넣는다', PAGE.includes('quantity: saved.quantity'))
  ok('돌려받은 줄을 목록 맨 위에 끼운다', PAGE.includes('saved.log as InventoryLog'))
  ok('깃발은 그 자리에서 켠다(fetchAll 로 다시 읽지 않는다)',
    PAGE.includes('is_restocked: true'))

  // 재고 화면에 남은 쓰기는 **엑셀 일괄**뿐이다. 늘면 여기서 잡는다.
  const sites = bw.writeSites(ROOT).filter(s => s.file === 'app/inventory/page.tsx')
  const tables = [...new Set(sites.map(s => s.table))].sort()
  eq('남은 표', tables, ['bulk_uploads', 'inventory_items', 'inventory_logs'])
  ok(`남은 자리 ${sites.length}곳 = 5곳(엑셀 일괄)`, sites.length === 5,
    sites.map(s => `${s.line} ${s.table} ${s.op}`).join(' · '))
}

console.log(fails === 0 ? '\n통과 — 재입고' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
