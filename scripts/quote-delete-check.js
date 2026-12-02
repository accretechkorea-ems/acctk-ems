// 견적 삭제 — **지우지 않고 숨긴다** (2026-12-03, 2절).
//
//   node scripts/quote-delete-check.js
//
// ── 무엇이 문제였나 ──────────────────────────────────────────────────────
//   견적만 **행을 지웠다**(hard delete). 고객사·사업장·담당자·장비는 전부 숨기기인데
//   (deleted_at) 견적은 사라졌고, 자식(품목·경비)이 CASCADE 로 함께 사라져 되돌릴 길이
//   없었다. 사라지는 것이 금액·품목·고객·담당자라 「왜 11월 수주가 줄었나」에 답할
//   자료 자체가 없어진다.
//
//   그리고 **유효기간 만료로 자동 실주된 건**이 아무 때나 지워졌다. 자동 실주는 사람이
//   판단한 적이 없는 상태다(Cron 이 날짜만 보고 돌린다) — 그대로 지우면 「왜 졌나」가
//   영영 빈다.
//
// ── 지금 지키는 것 ───────────────────────────────────────────────────────
//   ① 지우는 자리는 **하나**(lib/approval/quoteDelete.ts)이고 그 하나가 **숨긴다**.
//      칸이 아직 없으면(42703) 종전처럼 지운다 — 적용 전에도 돈다.
//   ② 목록·집계·포캐스트는 **살아 있는 줄만** 본다.
//   ③ 만료 실주 건은 **사유를 적기 전에는** 못 지운다(화면·서버가 같은 함수로 판정).
//   ④ 되살리기는 **admin 이상**이고 사건으로 남는다.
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
/** 주석을 뺀 코드 — 「이 글자가 없어야 한다」가 제 설명에 걸리지 않게. */
const code = p => read(p)
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split(/\r?\n/).map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')

const SD = load(path.join(ROOT, 'lib/quoteSoftDelete.ts'))
const POLICY = load(path.join(ROOT, 'lib/quoteDeletePolicy.ts'))

console.log('── ① 숨기기 규칙(순수) ──')
eq('살아 있는 줄', SD.isLiveQuote({ deleted_at: null }), true)
eq('칸이 없는 DB 에서는 전부 산 줄이다', SD.isLiveQuote({}), true)
eq('숨긴 줄', SD.isLiveQuote({ deleted_at: '2026-12-03T00:00:00Z' }), false)
eq('목록에서 걷는다', SD.liveQuotes([{ quote_id: 1 }, { quote_id: 2, deleted_at: 'x' }]).map(q => q.quote_id), [1])
eq('숨긴 줄만 모은다', SD.deletedQuotes([{ quote_id: 1 }, { quote_id: 2, deleted_at: 'x' }]).map(q => q.quote_id), [2])
eq('「그런 칸 없다」를 가린다', [
  SD.isMissingDeletedAt({ code: '42703' }),
  SD.isMissingDeletedAt({ code: 'PGRST204' }),
  SD.isMissingDeletedAt({ code: '23505' }),
  SD.isMissingDeletedAt(null),
], [true, true, false, false])
// 숨길 때 적는 값 — 까닭은 **있을 때만** 덮는다(삭제 요청이 이미 쓴 칸이다).
eq('숨김 자국 셋', SD.hidePatch({ at: 'T', by: 7, reason: '중복' }),
  { deleted_at: 'T', deleted_by: 7, delete_reason: '중복' })
eq('까닭이 없으면 그 칸을 건드리지 않는다', SD.hidePatch({ at: 'T', by: null }),
  { deleted_at: 'T', deleted_by: null })
eq('되살리면 두 칸을 비운다', SD.restorePatch(), { deleted_at: null, deleted_by: null })

console.log('\n── ② 칸이 없는 DB 에서도 돈다 ──')
{
  // withLiveFilter — 한 번 걸러 보고, 「그런 칸 없다」면 거르지 않고 다시.
  const calls = []
  const run = async (live) => {
    calls.push(live)
    return live
      ? { data: null, error: { code: '42703', message: 'column quotes.deleted_at does not exist' } }
      : { data: [{ quote_id: 1 }], error: null }
  }
  const main = async () => {
    const out = await SD.withLiveFilter(run)
    eq('두 번 부른다(거르고 → 안 거르고)', calls, [true, false])
    eq('두 번째 결과를 돌려준다', out.data, [{ quote_id: 1 }])
    const calls2 = []
    const out2 = await SD.withLiveFilter(async (live) => {
      calls2.push(live)
      return { data: [{ quote_id: 9 }], error: null }
    })
    eq('칸이 있으면 한 번만', calls2, [true])
    eq('그 결과 그대로', out2.data, [{ quote_id: 9 }])
    return true
  }
  // 하네스는 동기로 끝내야 한다 — 마지막에 한 번만 기다린다.
  module.exports.__wait = main()
}

console.log('\n── ③ 만료 실주 건은 사유가 먼저다 ──')
{
  const base = { gate: 'exempt', docs: 'none' }
  // 자동 실주 = 상태 '실패' + 사유가 정확히 '유효기간 만료'(lib/quoteStatus.ts 의 isAutoFailed).
  const auto = POLICY.selfDeleteVerdict({ ...base, status: '실패', failReason: '유효기간 만료' })
  eq('막는다', [auto.ok, auto.block], [false, 'lost_reason'])
  ok('그 까닭을 사람 말로 적는다', auto.message === POLICY.LOST_REASON_FIRST)
  // 사람이 사유를 적으면 종전 규칙으로 — 실패 건은 본인이 바로 지운다.
  const written = POLICY.selfDeleteVerdict({ ...base, status: '실패', failReason: '가격 경쟁력 부족' })
  eq('사유를 적으면 지울 수 있다', written.ok, true)
  // 사유 칸을 주지 않는 옛 호출부는 그대로 돈다.
  eq('사유를 주지 않으면 그 검사를 건너뛴다', POLICY.selfDeleteVerdict({ ...base, status: '실패' }).ok, true)
  // 다른 상태는 영향 없다.
  eq('견적중은 그대로', POLICY.selfDeleteVerdict({ ...base, status: '견적중', failReason: '유효기간 만료' }).ok, true)
  // 결재 갈래보다 **먼저** 묻는다 — 어느 길로 지우든 까닭이 비는 것은 같다.
  const withDocs = POLICY.selfDeleteVerdict({
    gate: 'approved', docs: 'completed', status: '실패', failReason: '유효기간 만료',
  })
  eq('결재 갈래보다 먼저다', withDocs.block, 'lost_reason')
}

console.log('\n── ④ 지우는 자리는 하나이고, 그 하나가 숨긴다 ──')
{
  const DEL = read('lib/approval/quoteDelete.ts')
  ok('숨기기를 먼저 시도한다', /\.update\(hidePatch\(\{ at: new Date\(\)\.toISOString\(\), by: opts\.actorId \?\? null \}\)\)/.test(DEL))
  ok('조건부다(상태가 바뀌었으면 0행)', /\.in\('status', allowedStatuses as string\[\]\)/.test(DEL)
    && /\.is\('deleted_at', null\)/.test(DEL))
  ok('칸이 없으면 종전처럼 지운다', /isMissingDeletedAt\(hidden\.error\)/.test(DEL))
  ok('그때만 PDF 를 거둔다(되돌릴 것이 없다)', DEL.indexOf('await removeQuotePdf') > DEL.indexOf('isMissingDeletedAt(hidden.error)'))
  ok('숨긴 뒤에는 PDF 를 남긴다', (DEL.match(/await removeQuotePdf\(/g) || []).length === 1)
  // 견적 행을 지우는 자리가 **그 한 곳**뿐이다(다른 데서 조용히 지우지 않는다).
  const dirs = ['app', 'lib', 'components', 'hooks']
  const files = []
  const walk = d => {
    for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
      const rel = `${d}/${e.name}`
      if (e.isDirectory()) walk(rel)
      else if (/\.(ts|tsx)$/.test(e.name)) files.push(rel)
    }
  }
  for (const d of dirs) walk(d)
  const killers = files.filter(f => /from\('quotes'\)[\s\S]{0,120}\.delete\(\)/.test(code(f)))
  eq('견적 행을 지우는 자리는 하나뿐', killers, ['lib/approval/quoteDelete.ts'])
}

console.log('\n── ⑤ 목록·집계는 살아 있는 줄만 ──')
ok('실적 현황', /setQuotes\(liveQuotes\(merged as Quote\[\]\)\)/.test(read('app/sales/page.tsx')))
ok('홈 내 견적', /withLiveFilter\(live => read\(/.test(read('components/dashboard/MyQuotesPanel.tsx')))
ok('발주관리', /withLiveFilter\(live => \{/.test(read('app/purchase/page.tsx')))
ok('포캐스트', /withLiveFilter\(live => \{/.test(read('lib/forecastData.ts')))

console.log('\n── ⑥ 되살리기는 admin 이상 · 사건으로 남는다 ──')
{
  const R = read('app/api/quote-delete/route.ts')
  ok('action 이 셋이다', /action !== 'request' && action !== 'self' && action !== 'restore'/.test(R))
  ok('member 는 막는다', /if \(roleOf\(caller\) === 'member'\)/.test(R) && /status: 403/.test(R))
  ok('숨긴 줄이 아니면 막는다', /숨겨진 견적이 아닙니다/.test(R))
  ok('칸이 없으면 안내한다', /isMissingDeletedAt\(readErr\)/.test(R))
  ok('사건으로 남긴다', /action: 'quote_restored'/.test(R))
  ok('그 종류가 목록에 있다', /'quote_restored',/.test(read('lib/adminEvents.ts')))
}

console.log('\n── ⑦ SQL (적용은 Kevin) ──')
{
  const SQL = read('db/quotes_soft_delete_20261203.sql')
  ok('칸 셋', ['deleted_at', 'deleted_by', 'delete_reason']
    .every(c => new RegExp(`add column if not exists ${c}`).test(SQL)))
  ok('부분 인덱스 둘', /create index if not exists quotes_live_idx/.test(SQL)
    && /create index if not exists quotes_deleted_idx/.test(SQL))
  ok('머리에 0단계 조회', SQL.indexOf('[0' + '단계]') < SQL.indexOf('begin;'))
  ok('재실행 안전', /add column if not exists/.test(SQL) && /create index if not exists/.test(SQL))
  ok('스키마를 다시 읽힌다', /notify pgrst, 'reload schema';/.test(SQL))
}

// ②의 비동기 검사를 기다린 뒤 끝낸다.
module.exports.__wait.then(() => {
  console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
  process.exit(fails === 0 ? 0 : 1)
})
