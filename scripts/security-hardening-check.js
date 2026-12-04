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

// 순수 규칙은 **돌려 본다** — 글자만 보면 「고친 척」도 통과한다(2026-12-02, 5절).
const Module = require('module')
const ts = require(path.join(ROOT, 'node_modules/typescript'))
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

console.log('── ⑦ 중·하 묶음 (2026-12-02, 5절) ──')
// 하-1 — X-XSS-Protection 은 **뗐다**. 요즘 브라우저는 무시하고 옛 브라우저에서는
//   그 필터 자체가 취약점이 된 적이 있다. 막는 일은 CSP 가 한다.
ok('X-XSS-Protection 을 보내지 않는다', /X-XSS-Protection/.test(code(read('next.config.ts'))), false)
ok('CSP 는 그대로 있다', /Content-Security-Policy/.test(read('next.config.ts')))

// 중-2 — PostgREST 의 or 은 **쉼표로 조건을 가른다**. 검색어를 그대로 끼우면 조건이 는다.
{
  const CS = read('lib/companySearch.ts')
  ok('검색어를 따옴표로 감싼다', /export function orValue/.test(CS) && /return `"%\$\{q\}%"`/.test(CS))
  // 같은 자리가 lib/nameEn.ts 에도 있었다 — 둘 다 그 하나를 쓴다.
  ok('영문명 쪽도 같은 규칙을 쓴다', /const v = orValue\(q\)/.test(read('lib/nameEn.ts')))
  ok('두 함수가 그 하나를 쓴다',
    (CS.match(/const v = orValue\(query\)/g) || []).length === 2)
  // 주석에 **옛 모양**을 적어 두었다 — 설명에 걸리지 않게 주석을 빼고 본다.
  ok('날것으로 끼우는 자리가 없다', /ilike\.%\$\{q\}%/.test(code(CS)), false)
  // 값으로도 본다 — 쉼표가 조건을 가르지 못한다.
  const S = require(path.join(ROOT, 'lib/companySearch.ts'))
  const out = S.companySearchOr('a,deleted_at.not.is.null', false)
  ok('쉼표를 넣어도 조건은 둘이다', out.split('.ilike.').length - 1, 2)
  ok('따옴표·역슬래시를 덮는다', S.orValue('a' + String.fromCharCode(34) + String.fromCharCode(92)),
    '"%a' + String.fromCharCode(92) + String.fromCharCode(34) + String.fromCharCode(92) + String.fromCharCode(92) + '%"')
}

// 중-1 — customer-change 는 **로그인만** 보고 있었다(쓰기 action 스물, service role).
{
  const CC = read('app/api/customer-change/route.ts')
  ok('영역 권한을 묻는다', /canViewCustomers\(who\)/.test(CC) && /loadTeamPerms\(\{ fresh: true \}\)/.test(CC))
  ok('견적·포캐스트 묶음은 따로 센다', /const DEAL_ACTIONS = new Set\(\['forecast-sync', 'quote-forecast-link', 'log-event'\]\)/.test(CC))
  ok('막으면 403', /return forbidden\(\)/.test(CC) && /status: 403/.test(CC))
  ok('문턱이 action 을 읽은 **뒤**, 일을 하기 **전**이다',
    CC.indexOf('const allowed = DEAL_ACTIONS') > CC.indexOf("const action = String(body.action")
    && CC.indexOf('const allowed = DEAL_ACTIONS') < CC.indexOf("if (action === 'site-status'"))
}

/**
 * 중-3 — 모델을 부르는 길은 **돈이 나간다**. 턱을 둔다.
 *
 * ⚠ 2026-12-03 — 묶음 쪽(ocr-bulk)의 턱을 **고쳤다.** 어제 적은 「사람당 시간당 60」은
 *   「묶음마다 한 번」을 전제했는데 **쪽마다 한 번**이다(FACES_PER_REQUEST=1). 255쪽
 *   실측에서 195쪽이 429 로 막혔고 그 줄들이 「승인」으로 찍혔다. 이제 **분당 속도 +
 *   묶음당 천장 + 넉넉한 시간당**이고, 500쪽 한 벌이 어느 턱에도 닿지 않는다
 *   (scripts/card-fail-check.js ⑥ 이 그 수를 센다).
 */
{
  const ONE = read('app/api/cards/ocr/route.ts')
  ok('cards/ocr — 사람마다 센다', /hit\(bucket, String\(caller\.engineer_id \?\? caller\.email\), PER_HOUR/.test(ONE))
  const BULK = read('app/api/cards/ocr-bulk/route.ts')
  ok('cards/ocr-bulk — 사람마다 센다', /\['사람당', bucket, PER_HOUR, who\]/.test(BULK))
  ok('cards/ocr-bulk — 분당 속도도 센다', /\['분당', minBucket, PER_MIN, who\]/.test(BULK))
  ok('cards/ocr-bulk — 묶음당 천장도 센다', /hit\(batchBucket, batchId, PER_BATCH, at\)/.test(BULK))
  for (const [name, SRC] of [['cards/ocr', ONE], ['cards/ocr-bulk', BULK]]) {
    ok(`${name} — 넘치면 429`, /status: 429/.test(SRC))
    ok(`${name} — 모델을 부르기 전에 센다`, SRC.indexOf('hit(') < SRC.indexOf('ANTHROPIC_API_KEY'))
  }
}

// 중-7 — DB 가 한 말을 그대로 돌려주지 않는다(표·칸·제약 이름이 그대로 갔다).
{
  const leaks = []
  for (const f of ALL) {
    if (!/app[\\/]api[\\/]/.test(f)) continue
    const src = fs.readFileSync(f, 'utf8')
    // **DB 오류 객체**의 message 만 본다 — 규칙 설명(verdict.message 류)은 사람에게 쓴 글자다
    //   (「먼저 회수하세요」처럼 다음 걸음을 알려 준다. 그것까지 덮으면 쓸모가 사라진다).
    if (/error:\s*\w*([Ee]rr|[Ee]rror)\w*\.message\b/.test(src)) leaks.push(rel(f))
  }
  ok('라우트가 DB 메시지를 그대로 돌려주지 않는다', leaks, [])
  const AE = read('lib/apiError.ts')
  ok('아는 까닭은 사람의 말로', /'23505': '이미 같은 값이 있습니다'/.test(AE))
  ok('모르는 것은 한 문장으로 덮는다', /export const DB_FALLBACK/.test(AE))
  ok('자세한 것은 로그로만', /console\.error\(`\[\$\{tag\}\] DB 오류`/.test(AE))
}

// 5절 — teams·engineers 쓰기는 **라우트만**. SQL 초안이 그 못을 박는다(적용은 Kevin).
{
  const SQL2 = read('db/teams_engineers_write_rls_20261203.sql')
  ok('두 표(+메뉴 체크)를 다룬다',
    ['teams', 'engineers', 'team_permissions'].every(t => new RegExp(`alter table public\\.${t} enable row level security`).test(SQL2)))
  // 읽기는 전원, 쓰기는 **「내 정보」의 제 줄 하나**뿐이다(그 밖은 라우트가 한다).
  ok('읽기 정책은 전원', /for select to authenticated using \(true\)/.test(SQL2))
  ok('쓰기 정책은 engineers 의 제 줄 하나뿐',
    (SQL2.match(/for (insert|update|delete) to authenticated/g) || []), ['for update to authenticated'])
  ok('머리에 0단계 조회', SQL2.indexOf('[0' + '단계]') < SQL2.indexOf('begin;'))
  ok('초안은 주석으로 묶여 있다', SQL2.indexOf('/*') < SQL2.indexOf('begin;'))
  // 열 권한은 **보고 나서** 거둔다 — engineers 의 update 를 통째로 거두면 「내 정보」가 멈춘다.
  ok('열 권한 줄은 주석이다', /-- revoke insert, delete on public\.engineers/.test(SQL2)
    && /-- {3}revoke update \(role\) on public\.engineers/.test(SQL2))
  // 코드 쪽 — 브라우저가 두 표를 쓰는 자리는 이제 **0** 이다.
  //   2026-12-04(낮 5-1): 마지막 하나였던 「내 정보」가 /api/profile 로 갔다. 거기서는
  //   고칠 번호를 **몸통에서 받지 않는다**(쿠키의 caller.engineer_id 로만 쓴다) —
  //   「제 줄만」이 코드의 모양이 아니라 **구조**다(scripts/profile-write-check.js).
  //   다시 생기면 여기서 걸린다 — 늘릴 때는 라우트로 가는 것이 맞다.
  const writers = CLIENT.filter(f => /from\('(teams|engineers)'\)[\s\S]{0,80}\.(insert|update|delete|upsert)\(/
    .test(fs.readFileSync(f, 'utf8')))
  ok('브라우저가 두 표를 쓰는 자리는 없다', writers.map(rel), [])
  ok('내 프로필은 라우트가 쓴다', /fetch\('\/api\/profile'/.test(read('app/account/page.tsx')))
  // ⚠ 위 SQL 초안의 engineers_update_self 정책은 **그대로 둔다**. 이제 그 길로 쓰는 코드는
  //   없지만 열 권한이 아직 열려 있어 콘솔로는 쓸 수 있다 — 정책은 한 벌 더인 셈이다.
  ok('SQL 이 그 길을 정책으로 좁힌다', /create policy engineers_update_self/.test(SQL2)
    && /using \(engineer_id = public\.current_engineer_id\(\)\)/.test(SQL2))
}

if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 보안 상급 수정(검사 ${total}개 · 실패 0)`)
