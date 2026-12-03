// 대리점 재고 건 — **찾기 · 안내 · 수리 연결** (2026-12-02)
//
//   node scripts/quote-dealer-check.js
//
// 서버도 키도 없이 돈다. 조건 글자와 화면 글자는 **글로** 확인한다.
//
// ── 무엇이 틀렸었나 ───────────────────────────────────────────────────────
//   ① 대리점 재고 건은 **수요처(customer_id)가 비어 있다.** 그런데 발주·내 견적의 회사명
//     검색은 수요처만 봐서, 대리점 이름을 쳐도 한 건도 안 나왔다 — 그 건을 찾는 손은
//     대리점 이름을 친다.
//   ② 목록의 고객사 칸에 「-」만 섰다. 자료가 빠진 줄로 읽혀 매번 되묻게 됐다.
//   ③ 견적을 수리 건에 붙일 때 수요처를 그대로 옮겨 적는데, 그 값이 비어 있으면
//     repairs.customer_id 를 **null 로 지워** 손으로 적어 둔 연결이 사라질 수 있었다.

const load = module.require.bind(module)
const path = load('path')
const fs = load('fs')
const ROOT = path.join(__dirname, '..')

let fails = 0
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')

const PURCHASE = read('app/purchase/page.tsx')
const MINE = read('components/dashboard/MyQuotesPanel.tsx')
const SUBMIT = read('hooks/quote/useQuoteSubmit.tsx')
const TEAM_ROUTE = read('app/api/team/route.ts')
const ADMIN = read('app/admin/page.tsx')

console.log('\n── ① 대리점 이름으로도 찾는다 ──')
// 발주 — 그 조건을 쓰는 곳이 **셋**이다(쪽 받기 · 전체 고르기 · 목록 엑셀).
//
// ⚠ 2026-12-04([4]-6) — 전에는 「두 곳에 똑같이 적혀 있나」를 세어 지켰다. 셋째가
//   생기는 날 지킬 수 없는 약속이고, 실제로 그날 깨졌다. 조건을 한 함수로 모았으니
//   지금 지킬 것은 **적힌 자리가 하나**이고 **셋이 그것을 부른다**는 것이다.
{
  const hits = [...PURCHASE.matchAll(/dealer_id\.in\.\(\$\{ids\.join\(','\)\}\)/g)]
  ok(`발주의 대리점 조건은 **한 곳**에만 적혀 있다(${hits.length}곳)`, hits.length === 1,
    '두 벌이 되면 한쪽만 고쳐져 「전체 고르기」가 목록과 다른 줄을 집는다')
  ok('그 한 곳이 셋이 함께 쓰는 함수다', /const purchaseSearchOr = async/.test(PURCHASE))
  const callers = [...PURCHASE.matchAll(/await purchaseSearchOr\(/g)]
  ok(`쪽 받기·전체 고르기·목록 엑셀 셋이 그것을 부른다(${callers.length}곳)`, callers.length === 3)
}
ok('수요처 조건은 그대로 있다', /customer_id\.in\.\(\$\{ids\.join\(','\)\}\)/.test(PURCHASE))
// 내 견적 — 화면에서 거른다. 대리점 이름이 그 바탕에 든다.
ok('내 견적이 대리점 이름을 본다',
  /matchesCompany\(\{ company_name: q\.company_name \}, search,\s*\r?\n\s*\[q\.quote_number, itemsTextOf\(q\), q\.dealer_name\]\)/.test(MINE))

console.log('\n── ② 「-」 대신 무엇을 할지 적는다 ──')
ok('안내 글이 한 곳에 있다',
  /export const STOCK_NO_EU_NOTE =\s*\r?\n?\s*'E\.U 가 없는 건입니다 — 납품 사업장을 고르세요'/.test(PURCHASE))
ok('판정은 수요처가 비었는가', /const noEu = q\.customer_id == null/.test(PURCHASE))
// 표와 폰 카드가 **같은 글자**를 쓴다.
{
  const hits = [...PURCHASE.matchAll(/\{noEu/g)]
  ok(`표와 폰 카드가 함께 적는다(${hits.length}곳)`, hits.length >= 2)
}
ok('글자는 lib 한 곳에서 온다', /import \{ DEALER_STOCK_LABEL \} from '@\/lib\/quoteEuName'/.test(PURCHASE))

console.log('\n── ③ 수리 연결 — 모르면 덮어쓰지 않는다 ──')
ok('수요처가 있을 때만 옮긴다', /if \(savedQuote\?\.customer_id\) \{/.test(SUBMIT))
ok('그 까닭을 적어 두었다', /덮어쓰지 않는다/.test(SUBMIT) && /null 로 \*\*지워진다\*\*/.test(SUBMIT))
// 덮어쓰는 줄이 그 if 안에 있다 — 밖으로 나오면 비는 값이 그대로 들어간다.
ok('덮어쓰기가 그 안에 있다',
  /if \(savedQuote\?\.customer_id\) \{[\s\S]{0,400}from\('repairs'\)\.update\(\{ customer_id: savedQuote\.customer_id \}\)/.test(SUBMIT))

console.log('\n── ④ 팀 사업부 변경은 super admin 만 ──')
// 화면 — 드롭다운이 super admin 에게만 선다.
ok('드롭다운이 super admin 에게만', /\{isSuper && \(\s*\r?\n\s*<label/.test(ADMIN)
  && /setPermEditDivision\(e\.target\.value\)/.test(ADMIN))
// 저장 전에 **몇 명이 함께 바뀌는지** 묻는다.
ok('확인창 문구가 지시 그대로다', ADMIN.includes('소속 직원 ${n}명의 사업부가 함께 바뀝니다'))
ok('super admin 이 아니면 아예 보내지 않는다',
  /const divisionChanged = isSuper && permEditDivision !== ''/.test(ADMIN))
ok('고른 값을 라우트로 보낸다', /if \(divisionChanged\) patch\.division = permEditDivision/.test(ADMIN))
// 라우트 — 이름과 코드를 둘 다 받고, 전사는 그대로 적는다.
ok('라우트가 코드도 받는다', /divisionOfCode\(raw\.toUpperCase\(\)\)/.test(TEAM_ROUTE))
ok('전사는 접지 않는다', /if \(isAllDivision\(raw\)\) \{\s*\r?\n\s*patch\.division = ALL_DIVISION/.test(TEAM_ROUTE))
ok('팀 라우트는 종전대로 관리자 문이다', /loadCaller\(\{ kind: 'superadmin' \}, \{ tag: 'team', method: 'PATCH' \}\)/.test(TEAM_ROUTE)
  || /kind: 'superadmin'/.test(TEAM_ROUTE))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
