// 보안 — **상 등급 가운데 코드로 닫은 것** (2026-11-28, 야간5 6).
//
//   node scripts/security-hardening-check.js
//
// 지키는 약속
//   ① `download_logs` 에 **브라우저가 직접 쓰지 않는다** — 서버 라우트 하나를 지난다.
//   ② 그 라우트는 로그인을 보고, engineer_id 를 **제가 아는 사람으로** 넣는다
//      (부르는 쪽이 적어 보낸 값을 쓰지 않는다 — 그것이 위조의 길이었다).
//   ③ 기록이 실패해도 **본 일을 막지 않는다**.
//   ④ 견적 PDF 올리기가 **앞머리 네 바이트**(%PDF)를 본다.
//   ⑤ RLS 는 **SQL 파일로만** 간다(적용은 Kevin) — 코드가 표를 끄거나 켜지 않는다.
//   ⑥ 서비스 롤 키가 클라이언트 번들로 새지 않는다.
//
// 키도 서버도 없이 돈다.

const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
const code = s => s.split(/\r?\n/).filter(l => {
  const t = l.trim()
  return !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*')
}).join('\n')

const fails = []
let total = 0
const ok = (name, got, want = true) => {
  total += 1
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
  if (!same) fails.push(name)
}

const walk = (dir, out = []) => {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const full = path.join(dir, name)
    if (fs.statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(name)) out.push(full)
  }
  return out
}
const rel = f => path.relative(ROOT, f).replace(/\\/g, '/')
const ALL = ['app', 'components', 'lib', 'hooks'].flatMap(d => walk(path.join(ROOT, d)))
/** 브라우저에서 도는 파일 — API 라우트가 아닌 것. */
const CLIENT = ALL.filter(f => !rel(f).startsWith('app/api/'))

console.log('── ① 기록을 브라우저가 쓰지 않는다 ──')
const writers = CLIENT.filter(f => /from\('download_logs'\)\s*\n?\s*\.?insert/.test(code(fs.readFileSync(f, 'utf8'))))
ok('브라우저가 download_logs 에 쓰는 자리가 없다', writers.map(rel), [])
// 읽기는 그대로다 — 관리자 화면이 로그 표를 본다.
const readers = CLIENT.filter(f => /from\('download_logs'\)/.test(code(fs.readFileSync(f, 'utf8'))))
ok('읽는 자리는 남아 있다(관리자 화면)', readers.map(rel), ['app/admin/page.tsx'])

console.log('── ② 서버 라우트 ──')
const ROUTE = read('app/api/download-log/route.ts')
ok('로그인을 본다', /loadCaller\(\{ kind: 'login' \}/.test(ROUTE))
ok('engineer_id 는 **서버가** 넣는다', /engineer_id: caller\.engineer_id \?\? null,/.test(ROUTE))
ok('부르는 쪽이 적어 보낸 engineerId 를 쓰지 않는다', /r\.engineerId/.test(ROUTE), false)
ok('action 은 아는 셋만', /new Set\(\['view', 'download', 'excel_export'\]\)/.test(ROUTE))
ok('한 번에 받는 줄 수를 묶는다', /rows\.length > 200/.test(ROUTE))
ok('긴 글자는 자른다', /const cut = /.test(ROUTE))

console.log('── ③ 실패해도 막지 않는다 ──')
ok('라우트는 표가 없어도 ok 를 돌려준다', /console\.warn\('\[download-log\][\s\S]{0,160}ok: true, written: 0/.test(ROUTE))
const LIB = read('lib/downloadLog.ts')
ok('부르는 쪽도 조용히 삼킨다', /catch \(e\) \{[\s\S]{0,160}return false/.test(LIB))

console.log('── ④ PDF 앞머리 ──')
const BACKFILL = read('app/api/quote-backfill/route.ts')
ok('%PDF 네 바이트를 본다',
  /head\[0\] === 0x25 && head\[1\] === 0x50 && head\[2\] === 0x44 && head\[3\] === 0x46/.test(BACKFILL))
ok('이름만 보고 넘기지 않는다', /내용이 PDF 가 아닙니다/.test(BACKFILL))
ok('크기 제한은 그대로', /const PDF_MAX = 20 \* 1024 \* 1024/.test(BACKFILL))

console.log('── ⑤ RLS 는 SQL 로만 ──')
const SQL = read('db/rls_four_tables_20261128.sql')
ok('네 표를 다룬다',
  ['notifications', 'holding_notes', 'inventory_items', 'suggestions'].every(t => new RegExp(`alter table public\\.${t} enable row level security`).test(SQL)))
ok('머리에 0단계 조회', SQL.indexOf('[0' + '단계]') < SQL.indexOf('begin;'))
ok('트랜잭션이다', /\bbegin;/.test(SQL) && /\bcommit;/.test(SQL))
ok('재실행 안전(drop policy if exists)', (SQL.match(/drop policy if exists/g) || []).length >= 10)
ok('알림은 **내 것만** 읽는다', /create policy notifications_select[\s\S]{0,160}engineer_id = public\.current_engineer_id\(\)/.test(SQL))
// 브라우저가 **남에게** 알림을 만든다 — 그 길을 막으면 결재 차례 알림이 끊긴다.
ok('알림 쓰기는 전원이다(남에게 보내야 한다)', /create policy notifications_insert[\s\S]{0,140}with check \(true\)/.test(SQL))
ok('건의는 글쓴이만 고친다', /create policy suggestions_update[\s\S]{0,200}engineer_id = public\.current_engineer_id\(\)/.test(SQL))
ok('스키마를 다시 읽힌다', /notify pgrst, 'reload schema';/.test(SQL))
// 코드는 RLS 를 켜지도 끄지도 않는다 — SQL 한 곳이다.
const rlsInCode = ALL.filter(f => /enable row level security/i.test(fs.readFileSync(f, 'utf8')))
ok('코드가 RLS 를 켜지 않는다', rlsInCode.map(rel), [])

console.log('── ⑥ 서비스 롤 키 ──')
// 키 이름을 적어도 되는 곳은 **한 곳**이다 — lib/supabase/admin.ts(서버 전용 입구).
// 2026-10-23 조사에서 「56곳에 흩어진 것」이 약점으로 꼽혀 그리로 모았다.
const ALLOWED_KEY_FILE = 'lib/supabase/admin.ts'
const leaked = CLIENT.filter(f => rel(f) !== ALLOWED_KEY_FILE && /SUPABASE_SERVICE_ROLE_KEY/.test(fs.readFileSync(f, 'utf8')))
ok('그 한 곳 말고는 키 이름이 없다', leaked.map(rel), [])
// 더 중요한 것 — **브라우저에서 도는 파일이 그 입구를 가져가지 않는다**.
// 가져가는 순간 번들에 들어가고, 번들은 누구나 읽는다.
const clientImports = CLIENT.filter(f => {
  const src = fs.readFileSync(f, 'utf8')
  // 지시문은 **파일 첫 줄**에 있어야 듣는다 — 주석 속 글자에 걸리지 않게 첫 줄만 본다
  // (lib/teamPermsServer.ts 가 주석에 그 글자를 적고 있어 한 번 헛걸렸다).
  const first = (src.split(/\r?\n/).find(l => l.trim().length > 0) ?? '').trim()
  const isClient = /^['"]use client['"]/.test(first)
  return isClient && /from '@\/lib\/supabase\/admin'/.test(src)
})
ok('클라이언트 파일이 서버 입구를 가져가지 않는다', clientImports.map(rel), [])
ok('nosniff 머리글이 있다', /'X-Content-Type-Options', value: 'nosniff'/.test(read('next.config.ts')))

if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 보안 상급 수정(검사 ${total}개 · 실패 0)`)
