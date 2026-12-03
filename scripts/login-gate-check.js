// 로그인 **문턱** — 무차별 대입을 늦춘다 (2026-12-03, 보안 2-2).
//
//   node scripts/login-gate-check.js
//
// ── 무엇이 없었나 ───────────────────────────────────────────────────────────
//   `/login` 화면이 `supabase.auth.signInWithPassword` 를 **브라우저에서 바로** 불렀다.
//   그 길에는 우리 코드가 없어서 **몇 번 틀렸는지 셀 자리가 아예 없었다.**
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 화면은 `/api/login` 을 지난다(Supabase 를 직접 부르지 않는다).
//   ② 계정 5회/1분 · 주소 20회/1분. 넘으면 **Supabase 를 부르지도 않는다**.
//   ③ 틀린 까닭을 가려 주지 않는다 — 「없는 계정」과 「틀린 비번」이 같은 한 줄이다.
//   ④ 맞으면 **센 것을 지운다**(잊었다 떠올린 사람이 갇히지 않게).
//   ⑤ 비밀번호를 로그에 찍지 않는다. 계정은 앞 두 글자만.
//   ⑥ 응답에는 **토큰 둘만** — 쿠키는 브라우저가 심는다(setSession).
//
// ── ⚠ 이 문턱이 막지 **못하는** 것 ─────────────────────────────────────────
//   anon 키는 공개 값이다 — 공격자는 우리 화면을 건너뛰고 Supabase 를 직접 두드린다.
//   그쪽은 Supabase 대시보드(Authentication → Rate Limits)로 막는다. 그 사실이
//   라우트 머리글에 적혀 있는지도 여기서 본다.
//
// ※ 열쇠 없이 서버 없이 돈다 — 글자와 순수 함수만 본다.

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

const G = load(path.join(ROOT, 'lib/loginGate.ts'))
const R = load(path.join(ROOT, 'lib/rateLimit.ts'))
const ROUTE = code('app/api/login/route.ts')
const ROUTE_RAW = read('app/api/login/route.ts')
const PAGE = code('app/login/page.tsx')

console.log('── ① 화면은 라우트를 지난다 ──')
ok('화면이 /api/login 을 부른다', /fetch\('\/api\/login'/.test(PAGE))
// ⚠ 이것이 그 버그 자신이다 — 전에는 이 한 줄이 브라우저에서 Supabase 로 바로 갔다.
ok('화면이 Supabase 로 바로 로그인하지 않는다', !/signInWithPassword/.test(PAGE))
ok('쿠키는 브라우저가 심는다', /supabase\.auth\.setSession\(\{/.test(PAGE))
ok('라우트가 쿠키를 심지 않는다', !/cookies\(\)/.test(ROUTE) && !/Set-Cookie/.test(ROUTE))

console.log('\n── ② 몇 번·얼마나 ──')
eq('안내에 쓰는 횟수', G.LOGIN_TRIES, 5)
ok('계정은 5회 / 1분', /PER_EMAIL: RateRule = \{ limit: 5, windowMs: 60 \* 1000 \}/.test(ROUTE))
ok('주소는 20회 / 1분', /PER_IP: RateRule = \{ limit: 20, windowMs: 60 \* 1000 \}/.test(ROUTE))
/**
 * 문턱에 걸리면 **Supabase 를 부르지도 않는다** — 걸린 뒤에 돌려주는 자리가
 * fetch 보다 **위**에 있어야 한다. 그 차례를 글자 자리로 본다.
 */
{
  const gate = ROUTE.indexOf('if (blocked)')
  const call = ROUTE.indexOf('auth/v1/token')
  ok('막혔으면 Supabase 를 부르지 않는다', gate > 0 && call > gate)
}
eq('1분 안쪽은 초로 말한다', G.loginWaitMessage(59), '비밀번호를 5번 넘게 틀렸습니다 — 59초 뒤에 다시 시도해 주세요.')
eq('1분이 넘으면 분으로', G.loginWaitMessage(90), '비밀번호를 5번 넘게 틀렸습니다 — 2분 뒤에 다시 시도해 주세요.')
eq('0 이어도 1초로', G.loginWaitMessage(0), '비밀번호를 5번 넘게 틀렸습니다 — 1초 뒤에 다시 시도해 주세요.')

console.log('\n── ③ 세는 규칙을 실제로 돌린다 ──')
/**
 * `lib/rateLimit.ts` 를 그대로 돌려 「5회까지 통과하고 6회째 막힌다」를 본다.
 * 라우트가 쓰는 그 함수다 — 모양만 보지 않는다.
 */
{
  const bucket = R.newBucket()
  const rule = { limit: 5, windowMs: 60 * 1000 }
  const t0 = 1_000_000
  const got = []
  for (let i = 1; i <= 7; i++) got.push(R.hit(bucket, 'a@b.c', rule, t0).ok)
  eq('다섯 번 통과하고 그 뒤 막힌다', got, [true, true, true, true, true, false, false])
  // 1분이 지나면 다시 센다.
  eq('창이 지나면 풀린다', R.hit(bucket, 'a@b.c', rule, t0 + 61_000).ok, true)
  // 다른 계정은 영향이 없다.
  eq('계정마다 따로 센다', R.hit(bucket, 'other@b.c', rule, t0).ok, true)
}
ok('맞으면 센 것을 지운다',
  /emailBucket\.delete\(email\)/.test(ROUTE) && /ipBucket\.delete\(ip\)/.test(ROUTE))

console.log('\n── ④ 까닭을 가려 주지 않는다 ──')
eq('틀렸을 때의 한 줄', G.LOGIN_FAIL_MESSAGE, '아이디 또는 비밀번호가 올바르지 않습니다.')
// 「그 계정은 없다」를 따로 말하면 계정이 있는지 없는지 알려 주는 일이 된다(계정 열거).
ok('없는 계정과 틀린 비번이 같은 말이다',
  !/없는 계정|계정이 없습니다|가입되지/.test(ROUTE))
ok('화면도 그 말을 그대로 쓴다', /setError\(got\?\.error \?\? LOGIN_FAIL_MESSAGE\)/.test(PAGE))

console.log('\n── ⑤ 비밀번호를 남기지 않는다 ──')
ok('로그에 password 를 넣지 않는다', !/console\.[a-z]+\([^)]*password/.test(ROUTE))
ok('계정은 앞 두 글자만', /email\.slice\(0, 2\)/.test(ROUTE))
ok('응답에 토큰 둘만 있다',
  /access_token: session\.access_token/.test(ROUTE)
  && /refresh_token: session\.refresh_token/.test(ROUTE)
  && !/user: session\.user/.test(ROUTE))

console.log('\n── ⑥ 막지 못하는 것을 적어 두었다 ──')
/**
 * ⚠ 이 절이 가장 중요하다. anon 키가 공개 값이라 **이 문턱은 우회된다** —
 *   그 사실이 라우트 머리글에 적혀 있지 않으면, 다음 사람은 「막아 두었다」고 믿는다.
 */
ok('anon 키가 공개 값임을 적었다', /공개 값/.test(ROUTE_RAW))
ok('Supabase 쪽 설정을 가리킨다', /Rate Limits/.test(ROUTE_RAW))
ok('무엇을 하는 것인지 셋으로 적었다', /우리 화면을 쓰는/.test(ROUTE_RAW))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
