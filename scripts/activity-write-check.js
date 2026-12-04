// 영업 활동 쓰기가 **라우트만** 지나나 (2026-12-04, 보안 2-1 ③).
//
//   node scripts/activity-write-check.js
//
// ── 무엇이 어정쩡했나 ──────────────────────────────────────────────────────
//   `sales_activities` 는 **지우는 길만** 라우트였다(2026-11-30, /api/activity-delete).
//   담기·고치기는 브라우저가 직접 했다 —
//     `components/home/list/CompanyPane.tsx`   담기 · 고치기
//     `hooks/pipeline/useDealDetail.ts`        담기(포캐스트 상세의 한 줄 적기)
//   그래서 **지우는 일은 서버가 판정하는데 고치는 일은 화면이 판정했다.**
//   콘솔에서 같은 토큰으로 남의 활동을 고칠 수 있었다(지울 수는 없었다).
//
// ── 지키는 약속 여섯 ───────────────────────────────────────────────────────
//   ① 화면·훅에 이 표의 **쓰기**가 하나도 없다(읽기는 그대로 둔다).
//   ② 판정은 **공용 함수 하나**다(lib/activityPerm.ts) — 고치기·지우기가 같은
//      규칙이고, 네 사람 치를 scripts/activity-perm-check.js 가 돌린다.
//   ③ 라우트는 화면이 보낸 주인을 믿지 않고 **그 줄을 다시 읽어** 본다.
//   ④ 담을 때 주인이 **재직 중인지** 본다 — 퇴사자에게 붙으면 그 줄은 아무의
//      목록에도 뜨지 않고 조용히 사라진다.
//   ⑤ **고칠 때만** 자국 한 줄(admin_events). 담는 일은 담긴 줄 자체가 기록이다.
//   ⑥ DB 가 한 말을 그대로 뱉지 않는다(lib/apiError.ts 의 dbMessage).
//
// ※ 열쇠 없이 서버 없이 돈다 — 순수 함수를 **실제로 돌리고** 나머지는 글자를 본다.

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
/** 주석을 뺀 사본 — 「이 글자가 없어야 한다」가 제 설명에 걸리지 않게. */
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

const W = load(path.join(ROOT, 'lib/activityWrite.ts'))
const ROUTE = code('app/api/activity/route.ts')
const DEL = code('app/api/activity-delete/route.ts')
const PANE = code('components/home/list/CompanyPane.tsx')
const DEAL = code('hooks/pipeline/useDealDetail.ts')

/** 그 파일에 이 표의 **쓰기**가 남아 있나(읽기는 그대로 둔다). */
const writesActivity = src =>
  /from\(\s*'sales_activities'\s*\)[\s\S]{0,300}?\.(insert|update|upsert|delete)\(/.test(src)

console.log('── ① 화면은 이 표에 쓰지 않는다 ──')
ok('업체 화면이 쓰지 않는다 (CompanyPane)', !writesActivity(PANE))
ok('포캐스트 상세가 쓰지 않는다 (useDealDetail)', !writesActivity(DEAL))
ok('둘 다 라우트를 지난다',
  /fetch\('\/api\/activity'/.test(PANE) && /fetch\('\/api\/activity'/.test(DEAL))
// 지우기는 전부터 라우트였다 — 그 길을 건드리지 않았다.
ok('지우기는 그대로 제 라우트다', /fetch\('\/api\/activity-delete'/.test(PANE))
/**
 * ⚠ **어느 코드에도 남아 있지 않은지** 한 번 더 전수로 본다.
 *   위 두 파일만 보면, 뒤에 다른 화면이 같은 쓰기를 새로 적어도 통과한다.
 *   `app/api/` 는 뺀다 — 거기가 쓰는 자리다.
 */
{
  const walk = (dir, out = []) => {
    for (const name of fs.readdirSync(dir)) {
      if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue
      const p = path.join(dir, name)
      if (fs.statSync(p).isDirectory()) walk(p, out)
      else if (/\.tsx?$/.test(name)) out.push(p)
    }
    return out
  }
  const rel = p => path.relative(ROOT, p).split(path.sep).join('/')
  const guilty = ['app', 'components', 'hooks', 'lib']
    .flatMap(d => walk(path.join(ROOT, d)))
    .map(rel)
    .filter(r => !r.startsWith('app/api/'))
    .filter(r => writesActivity(code(r)))
  eq('브라우저 코드 어디에도 쓰기가 없다', guilty, [])
}

/**
 * ── ② 판정 — **scripts/activity-perm-check.js 가 맡는다** (2026-12-04) ──────
 *
 * 판정이 `lib/activityPerm.ts` 로 옮겨 가면서(고치기·지우기가 같은 규칙이 됐다)
 * 네 사람(member 본인·member 타인·admin·super_admin)과 라우트 둘의 403 을 그 하네스가
 * 한자리에서 본다. 여기 두 벌로 두면 **한쪽만 고쳐지는** 날이 온다.
 *
 * 다만 이 파일이 **옛 이름이 돌아오지 않는지**는 본다 — `canWriteActivity` 가 다시
 * 생기면 「내 글 ‖ 슈퍼관리자」 규칙이 조용히 되살아난다.
 */
console.log('\n── ② 판정은 다른 하네스가 — 옛 이름만 막는다 ──')
ok('옛 판정 함수가 되살아나지 않았다', typeof W.canWriteActivity === 'undefined')
ok('옛 말도 남지 않았다', typeof W.ACTIVITY_NOT_MINE === 'undefined')
ok('새 판정을 그대로 받아 쓸 수 있다', typeof W.canEditActivity === 'function')

console.log('\n── ③ 보낸 값을 다듬는다 ──')
const good = { activityDate: '2026-12-04', activityType: '방문미팅', content: '  다녀왔다  ', opportunityId: '12', contactId: 0 }
eq('앞뒤 공백을 턴다', W.activityPatch(good).patch.content, '다녀왔다')
eq('번호는 정수로', W.activityPatch(good).patch.opportunity_id, 12)
// 0·음수·글자는 **번호가 아니다** — null 로 떨어뜨린다(0 을 연결로 읽지 않는다).
eq('0 은 연결이 아니다', W.activityPatch(good).patch.contact_id, null)
eq('날짜가 없으면 까닭', W.activityPatch({ ...good, activityDate: '' }).error, '날짜를 고르세요')
// ⚠ 시각이 붙은 날짜를 받으면 날짜별 셈이 어긋난다.
eq('시각이 붙은 날짜는 안 받는다',
  W.activityPatch({ ...good, activityDate: '2026-12-04T09:00:00Z' }).error, '날짜를 고르세요')
eq('종류가 없으면 까닭', W.activityPatch({ ...good, activityType: '  ' }).error, '활동 종류를 고르세요')
// ⚠ 공백만 적은 줄은 타임라인에 **빈 줄**로 선다 — 전에는 담겼다.
eq('공백만 적은 글은 안 받는다', W.activityPatch({ ...good, content: '   ' }).error, '내용을 적으세요')

console.log('\n── ④ 라우트가 다시 읽어 본다 ──')
ok('로그인한 직원만', /loadCaller\(\{ kind: 'login' \}/.test(ROUTE))
ok('그 줄을 다시 읽는다', /from\('sales_activities'\)[\s\S]{0,200}\.eq\('activity_id', activityId\)/.test(ROUTE))
ok('공용 함수로 판정한다', /canEditActivity\(row, caller\)/.test(ROUTE))
ok('권한 밖이면 403', /return bad\(ACTIVITY_NO_EDIT, 403\)/.test(ROUTE))
// 화면이 보낸 주인으로 판정하지 않는다(규칙 6).
ok('보낸 주인으로 판정하지 않는다', !/body\.engineerId[\s\S]{0,60}canEditActivity/.test(ROUTE))
ok('담을 때 주인이 재직 중인지 본다', /liveEngineer\(sb, ownerId\)/.test(ROUTE))
ok('재직 판정은 두 칸을 본다', /left_at == null && data\.resigned_date == null/.test(ROUTE))
ok('DB 가 한 말을 그대로 뱉지 않는다',
  /dbMessage\(/.test(ROUTE) && !/error: (readErr|error)\.message/.test(ROUTE))

console.log('\n── ⑤ 자국 — 고칠 때만 한 줄 ──')
ok('고치면 적는다', /action: 'activity_edited'/.test(ROUTE))
ok('바뀌기 **전**의 글을 담는다', /before: \{/.test(ROUTE) && /after: \{/.test(ROUTE))
ok('남의 글을 고쳤는지 적는다', /by_author: mine/.test(ROUTE))
ok('누가 했는지는 세션에서 박는다',
  /actorId: caller\.engineer_id/.test(ROUTE) && !/actorId: body\./.test(ROUTE))
/**
 * ⚠ **담는 일에는 자국을 적지 않는다.** 담긴 줄 자체가 기록이고, 사건을 또 적으면
 *   활동 이력에 같은 일이 두 번 선다 — lib/customerEvents.ts 의 머리말이 경계하는
 *   바로 그 일이다(「영업 활동 통계가 부푼다」). 그래서 자국을 부르는 곳이 **하나**다.
 */
eq('자국을 부르는 곳은 하나', (ROUTE.match(/writeAdminEvent\(/g) || []).length, 1)
ok('그 하나가 고치기 쪽이다', ROUTE.indexOf('writeAdminEvent(') > ROUTE.indexOf("action === 'create'"))
ok('기록이 실패해도 일을 되돌리지 않는다', !/if \(logged === 'failed'\) return/.test(ROUTE))
// 지우기 라우트와 **같은 모양**이다(detail 의 by_author).
ok('지우기 라우트도 같은 모양이다', /by_author: mine/.test(DEL))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
