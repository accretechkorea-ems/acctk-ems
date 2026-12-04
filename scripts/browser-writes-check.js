// **브라우저가 아직 직접 쓰는 표** — 전수 명세 (2026-12-04, 보안 2-1).
//
//   node scripts/browser-writes-check.js            표별 수만
//   node scripts/browser-writes-check.js --list     자리까지 전부
//
// ── 왜 생겼나 ──────────────────────────────────────────────────────────────
//   1부가 「17표」라고 적었는데 그 수의 **출처가 사람의 grep** 이었다. 그 뒤로
//   규칙 1 의 자가 세 번 틀렸고(hooks/ · lib/ · 변수 이름), 그때마다 「몇 표가
//   남았나」가 바뀌었다. 사람이 세는 한 또 틀린다 — **기계가 세고 적는다.**
//
// ── 그리고 이 하네스는 **사고를 막는다** ───────────────────────────────────
//   `db/browser_write_revoke_20261204.sql` 은 옮긴 표의 쓰기 정책을 걷는 SQL 이다.
//   **아직 브라우저가 쓰는 표를 거기 적으면 그 화면이 통째로 멈춘다.**
//   그래서 그 파일이 생기는 순간부터, 거기 적힌 표는 **여기서 0 이어야** 한다.
//   (지금은 그 파일이 없다 — 없으면 그 검사는 건너뛰고 그 사실을 적는다.)
//
// ※ 열쇠 없이 서버 없이 돈다 — 글자만 센다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
const ROOT = path.join(__dirname, '..')
const B = load(path.join(__dirname, 'browserWrites.js'))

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

const sites = B.writeSites(ROOT)
const groups = B.byTable(sites)
const countOf = t => (groups.find(([k]) => k === t)?.[1] ?? []).length

console.log(`── 브라우저가 아직 직접 쓰는 표 ${groups.length}개 · 자리 ${sites.length}곳 ──`)
for (const [table, rows] of groups) {
  console.log(`  ${String(rows.length).padStart(3)}  ${table}`)
  if (process.argv.includes('--list')) {
    for (const s of rows) console.log(`         ${s.file}:${s.line} ${s.op}`)
  }
}

console.log('\n── ① 옮긴 표는 **0 이어야 한다** ──')
/**
 * 옮긴 표와 그 날. 하나를 옮기면 여기 한 줄을 더한다 —
 * 「옮겼다」는 말이 **기계로 지켜지는** 자리는 여기뿐이다.
 */
const MOVED = [
  ['sales_opportunities 쓰기(포캐스트 고치기)', 'sales_opportunities', 1],
  ['sales_activities (영업 활동)', 'sales_activities', 0],
  ['contacts (고객 담당자)', 'contacts', 0],
  ['tasks (할 일)', 'tasks', 0],
  ['exchange_rate (환율 캐시)', 'exchange_rate', 0],
  ['quote_categories (견적 분류)', 'quote_categories', 0],
  ['activity_types (영업활동 종류)', 'activity_types', 0],
  ['engineers (내 프로필)', 'engineers', 0],
  // ⚠ 옮긴 것이 아니라 **세는 자리를 고친 것**이다 — 라우트에서만 부르는 둘을
  //   lib/showroomServer.ts 로 옮겨 화면에서 닿지 않게 했다(scripts/showroom-server-check.js).
  ['showroom_devices (쇼룸 장비 설정)', 'showroom_devices', 0],
  ['notifications (알림 읽음)', 'notifications', 0],
]
for (const [what, table, allowed] of MOVED) {
  const n = countOf(table)
  ok(`${what} — 브라우저 쓰기 ${allowed}건`, n === allowed,
    `지금 ${n}건: ${(groups.find(([k]) => k === table)?.[1] ?? []).map(s => `${s.file}:${s.line}`).join(', ')}`)
}
/**
 * ⚠⚠ `sales_opportunities` 가 **0 이 아니다.** 2절 ① 은 「이제 0 건」이라고 적었는데,
 *   그때 센 것이 `supabase.from(` 뿐이라 `lib/opportunityCreate.ts` 의
 *   `sb.from('sales_opportunities').insert(` **한 자리를 못 봤다**.
 *   그 자리는 RPC(`create_opportunity_full`)가 없는 DB 를 위한 **되돌이길**이다 —
 *   RPC 가 적용돼 있으면 돌지 않는다. 그래도 **권한은 열려 있다**(콘솔에서 쓸 수 있다).
 *   그래서 1 을 「아는 빚」으로 적어 둔다 — 0 으로 고치면 이 줄도 0 으로 바꾼다.
 */

console.log('\n── ② 늘지 않는다 ──')
// 기준선은 arch-baseline.json 과 같은 자리에 두지 않는다 — 저쪽은 **읽기까지** 센다.
// 2026-12-04 (2절 ④): 74 → 64 · 20 → 18. 분류표 둘을 /api/setting-type 으로 보냈다.
// **줄였으면 이 값도 같이 내린다** — 내리지 않으면 되돌아가도 통과한다.
const MAX_SITES = 58
const MAX_TABLES = 15
ok(`쓰는 자리 ${sites.length} ≤ ${MAX_SITES}`, sites.length <= MAX_SITES,
  '새 화면이 브라우저에서 직접 쓰기 시작했다 — 라우트로 보내라')
ok(`쓰는 표 ${groups.length} ≤ ${MAX_TABLES}`, groups.length <= MAX_TABLES,
  '새 표가 브라우저 쓰기 목록에 들어왔다')

console.log('\n── ③ revoke SQL 은 **0 인 표만** 적는다 ──')
{
  const SQL_PATH = 'db/browser_write_revoke_20261204.sql'
  if (!fs.existsSync(path.join(ROOT, SQL_PATH))) {
    // 아직 없다 — 그 사실 자체를 적어 둔다(「썼는데 안 돌렸다」와 가리려고).
    ok('그 SQL 은 아직 없다(옮긴 표가 다 모인 뒤에 쓴다)', true)
  } else {
    const sql = fs.readFileSync(path.join(ROOT, SQL_PATH), 'utf8')
    const named = [...sql.matchAll(/\bon table public\.([a-z_]+)/g)].map(m => m[1])
    eq('그 SQL 이 표를 적고 있다', named.length > 0, true)
    const risky = [...new Set(named)].filter(t => countOf(t) > 0)
    eq('아직 브라우저가 쓰는 표는 적혀 있지 않다', risky, [])
  }
}

console.log('\n── ④ 자는 한 곳이다 ──')
ok('arch-check 도 같은 자를 쓴다',
  /browserWrites\.js/.test(fs.readFileSync(path.join(ROOT, 'scripts/arch-check.js'), 'utf8')))
// 쓰기를 **거꾸로** 찾는다 — 앞에서 토막을 자르면 한 토막의 쓰기 여럿을 하나로 센다.
ok('쓰기는 거꾸로 찾아 센다',
  /거꾸로/.test(fs.readFileSync(path.join(ROOT, 'scripts/browserWrites.js'), 'utf8')))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
