// 포캐스트 쓰기가 **라우트만** 지나나 (2026-12-04, 보안 2-1 ①).
//
//   node scripts/opportunity-write-check.js
//
// ── 무엇이 문제였나 ────────────────────────────────────────────────────────
//   `sales_opportunities` 의 쓰기가 **브라우저 세 곳에** 있었다 —
//     `hooks/customer/useOpportunityCrud.ts`   아홉 자리
//     `hooks/pipeline/useDealDetail.ts`        칸 저장 · 다시 열기
//     `hooks/quote/useQuoteCustomer.ts`        견적 쓰다 만드는 포캐스트
//   그래서 둘이 막혔다 —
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
//   ⑤ 담당자·소유자 같은 권한 값은 **서버가 정한다**(규칙 6). 다만 **넘기기 자체는
//      담당자 본인도 할 수 있다** — 옮기기 전부터 그랬다(기능을 줄이지 않는다).
//   ⑥ 「그 칸이 아직 없다」(42703)는 **칸 이름으로** 화면에 돌아간다. 라우트를 거치면
//      `error.code` 가 사라지는데, 화면은 그것을 보고 메모·사업 줄을 접어야 한다.
//   ⑦ 되돌릴 단계는 **서버가 이력에서 읽는다** — 화면이 보낸 값을 꽂지 않는다.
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
const DEAL = code('hooks/pipeline/useDealDetail.ts')
const QUOTE = code('hooks/quote/useQuoteCustomer.ts')
/** 그 파일에 이 표의 **쓰기**가 남아 있나(읽기는 그대로 둔다). */
const writesOpp = src => /from\(\s*'sales_opportunities'\s*\)[\s\S]{0,200}?\.(insert|update|upsert|delete)\(/.test(src)

console.log('── ① 훅은 DB 를 직접 만지지 않는다 ──')
/**
 * ⚠ 이것이 그 버그 자신이다. 아홉 자리가 여기 있었다.
 */
ok('supabase.from( 이 하나도 없다', !/supabase\s*\.\s*from\(/.test(HOOK))
ok('createClient 도 부르지 않는다', !/createClient\(/.test(HOOK))
// 다른 두 훅은 **읽기**가 남아 있다(읽기는 브라우저에서 한다) — 쓰기만 본다.
ok('포캐스트 창도 쓰지 않는다 (useDealDetail)', !writesOpp(DEAL))
ok('견적 쪽도 쓰지 않는다 (useQuoteCustomer)', !writesOpp(QUOTE))
ok('둘 다 라우트를 지난다', /fetch\('\/api\/opportunity'/.test(DEAL) && /fetch\('\/api\/opportunity'/.test(QUOTE))
// 활동 한 줄(sales_activities)도 **2026-12-04(2절 ③)에 옮겼다** — 여기는 그 사실만
//   지킨다(그 표의 약속은 scripts/activity-write-check.js 가 전부 본다).
//   ⚠ 전에는 이 줄이 「아직 남아 있다」를 지켰다 — 다 옮긴 줄 알고 revoke SQL 을
//     돌리면 활동 담기가 죽기 때문이다. 이제 옮겼으니 **뒤집어** 지킨다.
ok('활동 쓰기도 옮겼다', !/from\('sales_activities'\)[\s\S]{0,80}\.(insert|update)\(/.test(DEAL))
ok('그 길도 라우트를 지난다', /fetch\('\/api\/activity'/.test(DEAL))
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
/**
 * ⚠ 이 자리를 처음에 `super_admin` 만으로 좁혔다 — **기능을 줄인 것**이었다.
 *   옮기기 전에는 담당자 본인도 넘길 수 있었다(`DealField` 에 engineer_id 가 있다).
 *   되돌렸고, 이 검사가 **다시 좁아지는 것을 막는다**.
 */
ok('담당자 넘기기는 담당자 본인도 한다',
  /canHandOverOpportunity\(\{ me, superAdmin \}, row\)/.test(ROUTE))
ok('그래도 넘길 사람이 **일하는 사람**인지 본다',
  /await liveEngineer\(nextOwner\)/.test(ROUTE))
ok('퇴사 두 칸을 다 본다', /left_at == null && data\.resigned_date == null/.test(ROUTE))
eq('못 찾으면 하는 말', W.OPP_BAD_OWNER, '넘길 담당자를 찾지 못했습니다')
ok('넘긴 자국 한 줄', /type: 'forecast_owner_changed'/.test(ROUTE))
ok('바뀐 때만 적는다', /if \(patch\.engineer_id\) \{/.test(ROUTE))
// 넘기기는 **흰 목록 밖**이다 — patch 로는 못 바꾼다(권한 값이다).
ok('engineer_id 는 흰 목록에 없다', ![...W.OPP_FIELDS].includes('engineer_id'))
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

console.log('\n── ⑨ 「그 칸이 아직 없다」가 화면까지 간다 ──')
/**
 * ⚠ **라우트를 거치면 `error.code` 가 사라진다.** 이것이 쓰기를 옮길 때마다
 *   조용히 깨지는 자리다 — 화면은 42703 을 보고 메모·사업 줄을 읽기 전용으로
 *   접고 「어느 SQL 을 적용해주세요」를 말했다. 코드가 사라지면 그 말이
 *   「저장하지 못했습니다」로 바뀌고, 사람은 무엇을 해야 할지 모른다.
 *   그래서 라우트가 **칸 이름**을 돌려주고 화면이 그것을 읽는다.
 */
ok('판정은 공용 함수 하나다', /oppMissingColumn/.test(ROUTE) && typeof W.oppMissingColumn === 'function')
ok('42703 을 그렇게 본다', W.oppMissingColumn({ code: '42703' }))
ok('PGRST204 도 같다', W.oppMissingColumn({ code: 'PGRST204' }))
ok('다른 잘못은 아니다', !W.oppMissingColumn({ code: '23514' }) && !W.oppMissingColumn(null))
ok('칸 이름을 돌려준다', /missing_column: field/.test(ROUTE))
// **500 이 아니라 400** 이다 — 고장이 아니라 「아직 적용되지 않았다」다.
ok('그때는 400 이다', /\{ status: 400 \}/.test(ROUTE))
ok('여러 칸을 보낸 때는 젊은 칸을 고른다', /YOUNG_COLUMNS\.has\(f\)/.test(ROUTE))
ok('그 목록에 메모·종류·사업이 있다',
  /YOUNG_COLUMNS = new Set\(\['kind', 'memo', 'business'/.test(ROUTE))
ok('화면이 그 이름을 읽는다', /missingColumnOf\(json\)/.test(DEAL))
ok('사업 칸 안내가 남아 있다', /opportunity_business_20261202\.sql/.test(DEAL))
ok('메모·종류 안내도 남아 있다', /opportunity_memo_20261130\.sql/.test(DEAL))

console.log('\n── ⑩ 다시 열기 — 되돌릴 단계를 서버가 정한다 ──')
/**
 * ⚠ 전에는 **화면이** 들고 있던 단계 이력에서 골라 보냈다. 보낸 값이 그대로
 *   들어갔으므로 콘솔에서 아무 단계나(심지어 「수주」로) 꽂을 수 있었다.
 */
ok('라우트에 그 길이 있다', /action === 'reopen'/.test(ROUTE))
ok('서버가 이력을 읽는다', /from\('opportunity_stage_history'\)/.test(ROUTE))
ok('마지막으로 닫은 줄의 from 을 쓴다',
  /\['수주', '실주'\]\.includes\(String\(h\.to_stage/.test(ROUTE))
ok('이력이 없으면 협상이다', /\|\| '협상'/.test(ROUTE))
ok('닫은 자국 둘을 비운다', /closed_at: null, lost_at: null/.test(ROUTE))
ok('종료 사유 셋도 비운다', /lost_reason: null, lost_note: null, competitor: null/.test(ROUTE))
// 사유 칸이 아직 없는 DB 에서도 **다시 여는 일은 된다**.
ok('사유 칸이 없으면 그 칸만 빼고 다시', /\(\{ error \} = await put\(base\)\)/.test(ROUTE))
ok('자국 둘을 남긴다',
  /logStage\(\{ opportunityId: id, from: row\.stage, to: back/.test(ROUTE)
  && /type: 'forecast_reopened'/.test(ROUTE))
ok('화면은 단계를 보내지 않는다',
  /JSON\.stringify\(\{ action: 'reopen', opportunity_id: o\.opportunity_id \}\)/.test(DEAL))

console.log('\n── ⑪ 견적에서 만든 건도 같은 자국을 남긴다 ──')
// 전에는 이 길이 직접 insert 해서 **첫 단계 이력도 고객 이력도 없었다**.
ok('라우트로 만든다', /action: 'create', customer_id: cid/.test(QUOTE))
ok('만든 줄을 그대로 돌려받는다', /json\.row as SalesOpportunity/.test(QUOTE))
ok('라우트가 줄을 돌려준다', /row: data,/.test(ROUTE))

console.log('\n── ⑫ 왜 옮겼는지 적어 두었다 ──')
ok('라우트 머리글이 까닭을 적었다', /권한을 화면이 판정한다/.test(ROUTE_RAW))
ok('훅도 그 사실을 적었다', /더 이상 DB 를 직접 만지지 않는다/.test(read('hooks/customer/useOpportunityCrud.ts')))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
