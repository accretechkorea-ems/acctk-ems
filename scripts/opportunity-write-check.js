// 포캐스트 쓰기가 **라우트만** 지나나 (2026-12-04, 보안 2-1 ①).
//
//   node scripts/opportunity-write-check.js
//
// ── 무엇이 문제였나 ────────────────────────────────────────────────────────
//   `hooks/customer/useOpportunityCrud.ts` 가 `supabase.from('sales_opportunities')`
//   를 **아홉 자리에서** 직접 불렀다. 그래서 둘이 막혔다 —
//     ① **권한을 화면이 판정했다**(`canEditOpp`). 콘솔에서 같은 토큰으로 남의
//        포캐스트를 실주로 바꿀 수 있었다.
//     ② **문턱을 둘 자리가 없었다.** 2026-12-03 에 실주 사유를 필수로 만들 때
//        라우트가 없어 400 을 둘 곳이 없었고, 막는 자리를 「네 길이 함께 쓰는 창」
//        으로 삼아야 했다.
//   그리고 자국(단계 이력·고객 이력)을 **화면이** 적었으므로, 콘솔로 바꾼 줄에는
//   자국이 **아예 없었다.**
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 훅에 `supabase.from(` 이 **하나도 없다**(createClient 도 부르지 않는다).
//   ② 권한 판정은 **공용 함수 하나**다 — 라우트가 그 줄을 다시 읽어 본다.
//   ③ 사유 문턱이 **라우트에** 있다(기준일 뒤 건은 사유 없이 저장되지 않는다).
//   ④ 자국은 **쓰기와 같은 자리**에서 남긴다. 실패해도 일을 되돌리지 않는다.
//   ⑤ 담당자·소유자 같은 권한 값은 **서버가 정한다**(규칙 6).
//
// ※ 열쇠 없이 서버 없이 돈다 — 순수 함수를 **실제로 돌리고** 글자를 본다.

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

const W = load(path.join(ROOT, 'lib/opportunityWrite.ts'))
const ROUTE = code('app/api/opportunity/route.ts')
const ROUTE_RAW = read('app/api/opportunity/route.ts')
const HOOK = code('hooks/customer/useOpportunityCrud.ts')

console.log('── ① 훅은 DB 를 직접 만지지 않는다 ──')
/**
 * ⚠ 이것이 그 버그 자신이다. 아홉 자리가 여기 있었다.
 */
ok('supabase.from( 이 하나도 없다', !/supabase\s*\.\s*from\(/.test(HOOK))
ok('createClient 도 부르지 않는다', !/createClient\(/.test(HOOK))
ok('라우트 하나를 지난다', /fetch\('\/api\/opportunity'/.test(HOOK))
// 여섯 길이 다 그 라우트로 간다.
for (const a of ['create', 'update', 'stage', 'lose', 'close', 'remove']) {
  ok(`${a} 를 라우트로 보낸다`, new RegExp(`action: '${a}'`).test(HOOK))
}

console.log('\n── ② 권한 판정 — 공용 함수를 실제로 돌린다 ──')
const ME = { me: 7, superAdmin: false }
const SUPER = { me: 9, superAdmin: true }
ok('내 건은 쓸 수 있다', W.canWriteOpportunity(ME, { engineer_id: 7 }))
ok('남의 건은 못 쓴다', !W.canWriteOpportunity(ME, { engineer_id: 8 }))
ok('super_admin 은 남의 건도 쓴다', W.canWriteOpportunity(SUPER, { engineer_id: 8 }))
// ⚠ engineer 줄이 없는 계정은 **아무것도 못 쓴다**(fail-closed) — 모르는 사람을
//   담당자로 보지 않는다.
ok('내 번호가 없으면 못 쓴다', !W.canWriteOpportunity({ me: null, superAdmin: false }, { engineer_id: 7 }))
ok('담당자가 비어 있어도 못 쓴다', !W.canWriteOpportunity(ME, { engineer_id: null }))
ok('줄이 없으면 못 쓴다', !W.canWriteOpportunity(ME, null) && !W.canWriteOpportunity(SUPER, null))

console.log('\n── ③ 라우트가 **다시 읽어** 본다 ──')
ok('그 줄을 읽어 담당자를 본다', /const mine = async \(id: number\) => \{/.test(ROUTE))
ok('공용 함수로 판정한다', /canWriteOpportunity\(\{ me, superAdmin \}, data\)/.test(ROUTE))
ok('권한 밖이면 403', /return bad\(OPP_NOT_MINE, 403\)/.test(ROUTE))
eq('그때 하는 말', W.OPP_NOT_MINE, '담당자 본인만 바꿀 수 있습니다')
// 「없다」와 「내 것이 아니다」를 가려 주지 않는다 — 번호를 떠보는 길을 막는다.
ok('없는 번호도 같은 403', !/404/.test(ROUTE))
ok('문턱이 먼저다', ROUTE.indexOf('const row = await mine(id)') < ROUTE.indexOf("action === 'update'"))

console.log('\n── ④ 흰 목록 — 보낸 칸을 그대로 쓰지 않는다 ──')
eq('받는 칸', [...W.OPP_FIELDS], [
  'title', 'stage', 'expected_amount', 'expected_close',
  'kind', 'business', 'memo', 'request_note', 'source_kind',
  'partner_id', 'partner_contact_id',
])
{
  const got = W.pickOppFields({
    title: ' 형상 측정기 ', stage: '상담', expected_amount: '40000000',
    engineer_id: 99, customer_id: 1, lost_reason_id: 3, closed_at: 'x',
  })
  // ⚠ 권한 값(engineer_id·customer_id)과 실주 칸은 **흰 목록에 없다** — 버린다.
  eq('흰 목록 밖은 버린다', Object.keys(got).sort(), ['expected_amount', 'stage', 'title'])
  eq('글자는 다듬는다', got.title, '형상 측정기')
  eq('숫자는 숫자로', got.expected_amount, 40000000)
}
eq('빈 글자는 null 로', W.pickOppFields({ expected_close: '' }), { expected_close: null })
eq('숫자가 아니면 null', W.pickOppFields({ expected_amount: '없음' }), { expected_amount: null })
eq('안 보낸 칸은 건드리지 않는다', W.pickOppFields({}), {})
eq('patch 가 아니면 빈 것', W.pickOppFields(null), {})

console.log('\n── ⑤ 권한 값은 서버가 정한다 (규칙 6) ──')
// 담당자는 보낸 값이 아니라 **나**다. super_admin 만 남을 담당자로 세울 수 있다.
ok('만들 때 담당자를 서버가 정한다',
  /const engineerId = superAdmin \? \(Number\(body\.engineer_id\) \|\| me\) : me/.test(ROUTE))
ok('담당자 바꾸기는 super_admin 만',
  /if \(superAdmin && Number\(body\.engineer_id\)\) patch\.engineer_id/.test(ROUTE))
ok('만든 사람을 기록한다', /created_by: me/.test(ROUTE))

console.log('\n── ⑥ 사유 문턱이 라우트에 있다 ──')
/**
 * ⚠ 2026-12-03 에는 이 문턱이 **창에만** 있었다(라우트가 없었다). 이제 서버가 본다 —
 *   콘솔로 빈 사유를 넣는 길이 막힌다.
 */
ok('기준일을 본다', /enforcedFor\(\{ expiry: row\.expected_close \?\? null, changingNow: true \}\)/.test(ROUTE))
ok('사유가 없으면 400', /return bad\(REASON_REQUIRED\)/.test(ROUTE))
ok('표가 없는 DB 는 막지 않는다', /reasons\.some\(r => r\.reason_id > 0\)/.test(ROUTE))
ok('종료만 찍기는 사유를 묻지 않는다', /!closeOnly && patch\.lost_reason_id == null/.test(ROUTE))

console.log('\n── ⑦ 자국 — 쓰기와 같은 자리 ──')
ok('단계 이력을 남긴다', /async function logStage\(/.test(ROUTE))
ok('고객 이력을 남긴다', /async function logEvent\(/.test(ROUTE))
// 표가 없으면 **조용히 지나간다** — 기록이 일을 막지 않는다.
ok('표가 없으면 넘어간다',
  /error\.code !== '42P01' && error\.code !== 'PGRST205'/.test(ROUTE))
ok('만든 때는 첫 단계 한 줄', /logStage\(\{ opportunityId: data\.opportunity_id, from: null/.test(ROUTE))
ok('고친 때는 단계가 바뀐 때만', /if \(nextStage && nextStage !== row\.stage\) \{/.test(ROUTE))
ok('지운 때도 한 줄', /type: 'forecast_deleted'/.test(ROUTE))
// 화면에는 그 자국이 **남아 있지 않다**(두 줄씩 쌓이던 자리다).
ok('화면이 더 적지 않는다',
  !/logCustomerEvent\(/.test(HOOK) && !/recordStageChange\(/.test(HOOK))

console.log('\n── ⑧ 지우기는 활동 연결을 먼저 끊는다 ──')
{
  const unlink = ROUTE.indexOf("from('sales_activities').update({ opportunity_id: null })")
  const del = ROUTE.indexOf("from('sales_opportunities').delete()")
  ok('연결을 먼저 끊는다', unlink > 0 && del > unlink)
}
// 한 자리에 있어야 한다 — 연결만 끊고 지우기가 실패하면 활동이 고아가 된다.
ok('그 둘이 한 라우트에 있다', /action === 'remove'/.test(ROUTE))

console.log('\n── ⑨ 왜 옮겼는지 적어 두었다 ──')
ok('라우트 머리글이 까닭을 적었다', /권한을 화면이 판정한다/.test(ROUTE_RAW))
ok('훅도 그 사실을 적었다', /더 이상 DB 를 직접 만지지 않는다/.test(read('hooks/customer/useOpportunityCrud.ts')))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
