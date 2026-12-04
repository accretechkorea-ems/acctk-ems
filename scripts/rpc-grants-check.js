// 브라우저가 부르는 RPC — **목록이 여섯이고, 조회 파일은 조회뿐이다** (2026-12-04, 낮 4부).
//
//   node scripts/rpc-grants-check.js
//
// ── 무엇을 지키나 ────────────────────────────────────────────────────────────
//   ① `db/rpc_grants_20261204.sql` 은 **[0단계] 조회만** 담는다는 약속이다.
//      그 약속이 깨지면(누가 grant·alter 를 더하면) 「읽으려고 열었다가 DB 를
//      고치는」 파일이 된다. 사람이 아니라 검사가 지킨다.
//
//   ② 구조 규칙 1 은 화면의 `supabase.from(` 을 세고 **`.rpc(` 는 세지 않는다**.
//      그래서 브라우저가 DB 함수를 부르는 길은 어느 수에도 없었다. 그 길이 지금
//      **여섯**이다. 일곱째가 생기면 여기서 막는다 — 새 RPC 는 RLS 를 건너뛸 수
//      있으므로(SECURITY DEFINER) 늘어난 사실을 조용히 지나치면 안 된다.
//
// 파일만 읽는다. DB·키·서버 없이 돈다.

const load = module.require.bind(module)
const path = load('path')
const ROOT = path.join(__dirname, '..')

let fails = 0
const ok = (name, cond, hint) => {
  if (cond) console.log(`OK   ${name}`)
  else { fails++; console.error(`FAIL ${name}${hint ? `  — ${hint}` : ''}`) }
}
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want),
  `got ${JSON.stringify(got)} · want ${JSON.stringify(want)}`)

// 소스 읽기·주석 걷기는 **scripts/lib/source.js 한 곳**이다(줄끝 정규화 포함).
const { readSource: read, sourceOf: code } = load('./lib/source')
const bw = load('./browserWrites')

/** 여섯 — 조회 파일(db/rpc_grants_20261204.sql)이 다루는 목록이다. */
const SIX = [
  'count_inquiries_by_type',
  'create_opportunity_full',
  'create_quote',
  'inquiry_list_extras',
  'mark_log_restocked',
  'search_inquiries',
]

/**
 * 그중 **브라우저가 부르는 것**. 2026-12-04(낮 5부)에 `mark_log_restocked` 가
 * 빠졌다 — 재입고가 /api/inventory-restock 으로 가면서 service role 로만 부른다.
 * 여섯에서는 빼지 않는다: 그 함수의 권한은 **여전히 확인할 거리**다(DEFINER 인데
 * authenticated 에게 execute 가 열려 있으면, 라우트를 지나지 않고도 부를 수 있다).
 */
const FROM_BROWSER = SIX.filter(n => n !== 'mark_log_restocked')

/** 라우트로 간 것 — 여기서 부르는 것이 맞는지 **자리까지** 본다. */
const MOVED = [['mark_log_restocked', 'app/api/inventory-restock/route.ts']]

const SQL_REL = 'db/rpc_grants_20261204.sql'

console.log('── ① 조회 파일은 **조회뿐**이다 ──')
{
  const RAW = read(SQL_REL)
  // SQL 주석(`--` 줄)을 걷는다. 설명문에 적힌 글자를 코드로 읽지 않기 위해서다.
  // 문자열 안의 `--` 까지 가리지는 않는다 — 이 파일에는 그런 것이 없고, 있으면
  // 그때 이 자를 고친다(지금 더 정교하게 만들면 거짓 안심만 늘어난다).
  const body = RAW.split('\n').map(l => l.replace(/--.*$/, '')).join('\n')
  const BANNED = [
    ['create', /\bcreate\s+(or\s+replace\s+)?(function|table|policy|index|view|trigger)\b/i],
    ['alter', /\balter\s+(table|function|policy|role|database)\b/i],
    ['drop', /\bdrop\s+(function|table|policy|index|view|trigger)\b/i],
    ['grant', /\bgrant\s+/i],
    ['revoke', /\brevoke\s+/i],
    ['insert', /\binsert\s+into\b/i],
    ['update', /\bupdate\s+\w/i],
    ['delete', /\bdelete\s+from\b/i],
    ['truncate', /\btruncate\b/i],
  ]
  for (const [what, re] of BANNED) {
    ok(`${what} 문장이 없다`, !re.test(body), `${SQL_REL} 이 DB 를 고치는 파일이 됐다`)
  }
  ok('[0단계] 라고 적혀 있다', /\[0단계\]/.test(RAW))
  ok('바꾸지 않는다고 적어 두었다', /조회뿐|조회만/.test(RAW))
  // 돌리면 번호를 소모하는 것을 **부르지 않는다**고 적어 두었는지.
  ok('견적 번호를 소모하지 않는다고 적었다', /next_quote_seq/.test(RAW) && /소모/.test(RAW))
}

console.log('── ② 그 파일이 여섯을 다 다룬다 ──')
{
  const RAW = read(SQL_REL)
  const missing = SIX.filter(n => !RAW.includes(n))
  eq('빠진 함수', missing, [])
}

console.log('── ③ 브라우저가 부르는 RPC 는 그 다섯뿐이다 ──')
{
  // 「어디가 브라우저인가」는 scripts/browserWrites.js 한 곳이 정한다 —
  // 폴더 이름이 아니라 import 를 따라간다(규칙 1 이 하루에 세 번 틀린 자리다).
  const files = bw.browserFiles(ROOT)
  const found = new Map()
  for (const f of files) {
    const src = code(f)
    for (const m of src.matchAll(/\.rpc\(\s*'([a-z0-9_]+)'/g)) {
      if (!found.has(m[1])) found.set(m[1], [])
      found.get(m[1]).push(f)
    }
    for (const m of src.matchAll(/\.rpc\(\s*"([a-z0-9_]+)"/g)) {
      if (!found.has(m[1])) found.set(m[1], [])
      found.get(m[1]).push(f)
    }
  }
  const names = [...found.keys()].sort()
  eq('부르는 RPC 이름', names, FROM_BROWSER)
  ok('다섯을 세었다', names.length === FROM_BROWSER.length, `${names.length}개`)
  // 어느 파일에서 부르는지도 적어 둔다 — 보고가 이 목록을 베낀다.
  for (const n of names) console.log(`     ${n} ← ${[...new Set(found.get(n))].join(', ')}`)

  // 옮긴 것은 **그 라우트에서** 부른다. 「브라우저에 없다」만 보면, 아무 데서도
  // 부르지 않게 되었을 때도 통과한다 — 그러면 재입고가 조용히 깃발을 잃는다.
  for (const [name, rel] of MOVED) {
    ok(`${name} 는 ${rel} 에서 부른다`, code(rel).includes(`.rpc('${name}'`))
    ok(`${name} 는 브라우저에 없다`, !found.has(name))
  }
}

console.log('── ④ 쓰기 RPC 둘은 **권한을 보는지** 리포에 적혀 있다 ──')
{
  // DB 를 보지 않고도 지킬 수 있는 것: 「본문이 누구인지 보는가」를 적어 둔 SQL 이
  // 리포에 있고, 그 내용이 서로 어긋나지 않는 것.
  const CQ = read('db/create_quote_current.sql')
  ok('create_quote 는 내가 누구인지 본다', /current_engineer_id\(\)/.test(CQ))
  ok('create_quote 는 팀 권한을 본다', /has_team_perm\('quote'\)/.test(CQ))
  ok('create_quote 는 남의 이름으로 쓰는 것을 가른다', /has_team_perm\('sales_mgmt'\)/.test(CQ))

  const OPP = read('db/opportunity_create_rpc_20261130.sql')
  ok('create_opportunity_full 은 DEFINER 다', /security definer/i.test(OPP))
  // ⚠ 이것은 「없는 것이 맞다」가 아니다 — **아직 없다**는 사실을 고정해 두는 줄이다.
  //   본문에 검사를 넣는 커밋에서 이 줄이 실패하고, 그때 ④ 를 「본다」로 고친다.
  const body = OPP.slice(OPP.indexOf('create or replace function public.create_opportunity_full'))
  ok('create_opportunity_full 은 **아직** 권한을 보지 않는다(알고 있다)',
    !/has_team_perm|current_engineer_id/.test(body),
    '본문에 검사가 생겼다 — 좋은 일이다. 이 줄과 db/rpc_grants_20261204.sql 의 표를 고쳐라')
  ok('그 사실이 조회 파일에 적혀 있다', /보지 않는다/.test(read(SQL_REL)))
}

console.log(fails === 0 ? '\n전부 통과' : `\n실패 ${fails}건`)
process.exit(fails === 0 ? 0 : 1)
