// 포캐스트 **등록 창 V2** (2026-11-30)
//
//   node scripts/opp-create-check.js
//
// 시안: docs/design/opp-create.html
//
// 지키는 약속 넷
//   ① 창 구조 — 1100px 두 칸(좌 440 / 우 나머지). 왼쪽은 「누구의 건인가」, 오른쪽은
//     「무슨 건인가」. 바닥줄은 오른쪽에 취소·저장 둘뿐이다(삭제·종료는 상세 모달 일이다).
//   ② 새 회사 펼침 — 검색해서 없으면 **같은 창에서** 회사+사업장을 받는다. 사업장은 필수다
//     (회사만 만들면 어디에도 서지 못하는 줄이 하나 생긴다).
//   ③ 중복 경고 — 묶는 열쇠(lib/companyNameKey.ts)로 같은 이름을 찾으면 **저장을 막는다**.
//     「(주)하나무역」과 「하나무역」이 두 줄로 갈리는 일이 여기서 시작된다.
//   ④ 저장 순서 — RPC 한 트랜잭션이 먼저, 그 함수가 없을 때만 차례로. 차례로 가는 길은
//     중간에 실패하면 **앞서 만든 것을 지운다**.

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
const eq = (name, got, want) => ok(name, got === want, `got ${JSON.stringify(got)} · want ${JSON.stringify(want)}`)

const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8')
/** 주석은 글자 찾기에서 뺀다 — 설명에 적힌 말이 약속을 지킨 것처럼 보이면 안 된다. */
const noComment = src => src.split(/\r?\n/)
  .filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l))
  .join('\n')

const MODAL = noComment(read('components/forecast/OpportunityCreateModal.tsx'))
const LIB = noComment(read('lib/opportunityCreate.ts'))
const PAGE = noComment(read('app/pipeline/page.tsx'))
const SQL = read('db/opportunity_create_rpc_20261130.sql')
const C = load(path.join(ROOT, 'lib/opportunityCreate.ts'))

console.log('\n── ① 창 구조 ──')
ok('1100px 두 칸 — 좌 440 / 우 나머지',
  /const LEFT_W = 440/.test(MODAL) && /const MODAL_W = 1100/.test(MODAL)
  && /gridTemplateColumns: `\$\{LEFT_W\}px 1fr`/.test(MODAL))
ok('바닥줄은 오른쪽에 취소·저장 둘', /right: \(/.test(MODAL) && /취소<\/button>/.test(MODAL) && /busy \? '저장 중…' : '저장'/.test(MODAL))
ok('왼쪽은 업체·사업장·출처·고객 담당자',
  ['업체 *', '사업장 *', '출처', '고객 담당자'].every(s => MODAL.includes(`>${s}</label>`)))
ok('오른쪽은 제목·단계·담당·금액·마감·종류·요청 내용·메모',
  ['제목 *', '단계', '담당 영업', '예상 금액', '예상 마감', '종류', '요청 내용', '메모']
    .every(s => MODAL.includes(`>${s}</label>`)))
ok('파이프라인이 그 창을 쓴다', /<OpportunityCreateModal/.test(PAGE) && !/<OpportunityModal/.test(PAGE))

console.log('\n── ② 새 회사 펼침 ──')
ok('검색 결과 끝에 「+ "○○" 회사로 추가」', /회사로 추가/.test(MODAL) && /setNewCo\(\{ \.\.\.EMPTY_COMPANY, companyName: companyQuery\.trim\(\) \}\)/.test(MODAL))
ok('같은 창에서 회사+사업장을 받는다',
  /function NewCompanyPanel/.test(MODAL)
  && ['회사명 *', '영문명', '대표 전화', '사업장명 * (예: 본사)'].every(s => MODAL.includes(s)))
ok('구분(회사/대리점)을 고른다', /isAgency: agency/.test(MODAL))
ok('사업장은 필수 — 비면 저장이 막힌다', C.blockedReason({
  companyId: null, siteId: null,
  newCompany: { companyName: '새회사', nameEn: '', isAgency: false, phone: '', siteName: '', sitePhone: '', siteAddress: '' },
  title: '건', stage: '상담', engineerId: 1, expectedAmount: null, expectedClose: null,
  kind: '', requestNote: '', memo: '', sourceKind: 'direct', partnerId: null, partnerContactId: null,
  contactIds: [], createdBy: 1,
}, false) === '사업장을 하나는 적어주세요')
ok('이미 있는 회사에 사업장만 더하는 길도 있다', /\+ 사업장 추가/.test(MODAL) && /setNewSite\(/.test(MODAL))

console.log('\n── ③ 중복 경고 ──')
ok('묶는 열쇠로 견준다', /sameCompanyName\(p\.company_name, newCo\.companyName\)/.test(MODAL))
ok('대리점 쪽도 함께 본다', /sameCompanyName\(a\.company_name, newCo\.companyName\)/.test(MODAL))
ok('노란 띠로 알리고 그 회사를 고를 길을 낸다',
  /같은 이름의 \$\{dup\.where\}가 있습니다/.test(MODAL) && /이 회사 고르기 ›/.test(MODAL))
eq('중복이면 저장이 막힌다', C.blockedReason({
  companyId: null, siteId: null,
  newCompany: { companyName: '하나무역', nameEn: '', isAgency: false, phone: '', siteName: '본사', sitePhone: '', siteAddress: '' },
  title: '건', stage: '상담', engineerId: 1, expectedAmount: null, expectedClose: null,
  kind: '', requestNote: '', memo: '', sourceKind: 'direct', partnerId: null, partnerContactId: null,
  contactIds: [], createdBy: 1,
}, true), '같은 이름의 회사가 있습니다 — 그 회사를 고르거나 이름을 바꿔주세요')

console.log('\n── ④ 저장 순서 ──')
ok('RPC 가 먼저다', LIB.indexOf("rpc('create_opportunity_full'") < LIB.indexOf("from('customers').insert"))
ok('그 함수가 없을 때만 차례로', /if \(rpcErr && !rpcMissing\(rpcErr\)\) return \{ ok: false/.test(LIB))
ok('함수 없음을 알아본다', C.rpcMissing({ code: '42883' }) && C.rpcMissing({ code: 'PGRST202' }) && !C.rpcMissing({ code: '23505' }))
ok('칸 없음을 알아본다', C.columnMissing({ code: '42703' }) && C.columnMissing({ code: 'PGRST204' }) && !C.columnMissing({ code: '23505' }))
ok('차례로 가다 실패하면 앞서 만든 것을 지운다',
  /const rollback = async \(\)/.test(LIB) && /from\('customers'\)\.delete\(\)\.eq\('customer_id', id\)/.test(LIB))
ok('칸이 없으면 그 넷만 빼고 다시 담는다',
  /columnMissing\(oppErr\)/.test(LIB) && /\.insert\(baseRow\(f, siteId\)\)/.test(LIB))
// 「포캐스트를 만들지 못했습니다」는 RPC 쪽에도 있어 **마지막 자리**로 본다.
ok('차례는 회사 → 사업장 → 포캐스트',
  LIB.indexOf("'회사를 만들지 못했습니다'") < LIB.indexOf("'사업장을 만들지 못했습니다'")
  && LIB.indexOf("'사업장을 만들지 못했습니다'") < LIB.lastIndexOf("'포캐스트를 만들지 못했습니다'"))
ok('사건 한 줄에 요청 내용이 든다', /type: 'forecast_created'/.test(MODAL) && /request_note: requestNote\.trim\(\) \|\| null/.test(MODAL))

console.log('\n── ⑤ SQL ──')
ok('칸 넷을 더한다', ['request_note', 'source_kind', 'partner_id', 'partner_contact_id']
  .every(c => new RegExp(`add column if not exists ${c}`).test(SQL)))
ok('고객 담당자 이음표', /create table if not exists public\.opportunity_contacts/.test(SQL))
ok('한 트랜잭션 함수', /create or replace function public\.create_opportunity_full/.test(SQL) && /security definer/.test(SQL))
ok('재실행 안전', /begin;/.test(SQL) && /commit;/.test(SQL))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
