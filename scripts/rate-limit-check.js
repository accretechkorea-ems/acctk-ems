// 속도 제한 — **공개 라우트가 바깥에 열려 있다** (2026-12-02, 8절 상-2).
//
//   node scripts/rate-limit-check.js
//
// ── 무엇이 문제였나 ──────────────────────────────────────────────────────
//   `/api/lead` 는 이 저장소에서 **유일하게 인증이 없는** 라우트다(대리점 리드 접수 폼).
//   방어선이 허니팟과 값 재검증뿐이라, 주소를 아는 사람은 반복문 하나로
//     ① 리드 표에 쓰레기 줄을 쌓고
//     ② **우리 메일 계정으로** 제가 적은 주소에 「접수 확인」 메일을 계속 보낼 수 있었다.
//
// ── 지금 지키는 것 ───────────────────────────────────────────────────────
//   주소마다 10분에 5번 · 서버 한 대가 하루에 200번. 넘으면 429 + Retry-After.
//   ⚠ 메모리로 센다 — **벽이 아니라 과속방지턱**이다(인스턴스마다 제 카운터).
//
// 셈은 순수 함수라 **돌려 본다**. 키 없이 서버 없이 돈다.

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
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want),
  `got ${JSON.stringify(got)} · want ${JSON.stringify(want)}`)

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
/** 줄 주석을 지운 코드 — 「이 낱말이 없어야 한다」가 **설명**에 걸리지 않게. */
const stripComments = src => src.split(/\r?\n/).map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')
const RL = load(path.join(ROOT, 'lib/rateLimit.ts'))

console.log('── ① 창 하나 ──')
const rule = { limit: 3, windowMs: 1000 }
{
  const b = RL.newBucket()
  eq('첫 번은 통과하고 남은 수를 말한다', RL.hit(b, 'a', rule, 0), { ok: true, remaining: 2 })
  eq('둘째', RL.hit(b, 'a', rule, 10), { ok: true, remaining: 1 })
  eq('셋째', RL.hit(b, 'a', rule, 20), { ok: true, remaining: 0 })
  eq('넷째는 막는다', RL.hit(b, 'a', rule, 30), { ok: false, retryAfter: 1 })
  // **넘친 요청이 창을 늘리지 않는다** — 늘리면 계속 두드리는 쪽이 영영 풀리지 않는다.
  eq('창이 지나면 다시 열린다', RL.hit(b, 'a', rule, 1000), { ok: true, remaining: 2 })
}
{
  const b = RL.newBucket()
  RL.hit(b, 'a', rule, 0); RL.hit(b, 'a', rule, 0); RL.hit(b, 'a', rule, 0)
  eq('열쇠가 다르면 서로 섞이지 않는다', RL.hit(b, 'b', rule, 0), { ok: true, remaining: 2 })
  eq('빈 열쇠도 받는다', RL.hit(b, '', rule, 0).ok, true)
}
{
  // 오래된 열쇠 치우기 — 상한을 넘겼을 때만 돈다(평소에는 공짜다).
  const b = RL.newBucket()
  for (let i = 0; i < 12; i++) RL.hit(b, `k${i}`, rule, 0)
  RL.sweep(b, rule, 5000, 10)
  eq('창이 지난 열쇠를 버린다', b.size, 0)
  for (let i = 0; i < 3; i++) RL.hit(b, `k${i}`, rule, 0)
  RL.sweep(b, rule, 5000, 10)
  eq('상한 아래면 손대지 않는다', b.size, 3)
}

console.log('\n── ② 부르는 쪽의 주소 ──')
const reqOf = h => ({ headers: { get: k => h[k] ?? null } })
eq('x-forwarded-for 의 첫 번째가 그 주소다',
  RL.callerIp(reqOf({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1, 10.0.0.2' })), '203.0.113.9')
eq('없으면 x-real-ip', RL.callerIp(reqOf({ 'x-real-ip': '203.0.113.10' })), '203.0.113.10')
eq('둘 다 없으면 하나로 모인다', RL.callerIp(reqOf({})), 'unknown')

console.log('\n── ③ 공개 라우트가 그 턱을 지난다 ──')
const LEAD = read('app/api/lead/route.ts')
ok('몸통을 읽기 전에 센다', LEAD.indexOf('hit(ipBucket') < LEAD.indexOf('await req.json()'))
ok('주소마다 10분에 다섯 번', /const PER_IP: RateRule = \{ limit: 5, windowMs: 10 \* 60 \* 1000 \}/.test(LEAD))
ok('하루 상한이 있다(메일 계정을 지킨다)', /const PER_DAY: RateRule = \{ limit: 200, windowMs: 24 \* 60 \* 60 \* 1000 \}/.test(LEAD))
ok('넘치면 429 와 Retry-After', /status: 429, headers: \{ 'Retry-After': String\(retryAfter\) \}/.test(LEAD))
ok('하루 상한은 로그를 남긴다', /console\.error\('\[lead\] 속도 제한 — 하루 상한'/.test(LEAD))
// 인증 없는 라우트는 **이 하나**여야 한다 — 늘어나면 여기서 걸린다.
{
  const dir = path.join(ROOT, 'app/api')
  const files = []
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.name === 'route.ts') files.push(p)
    }
  }
  walk(dir)
  const open = files
    // 주석에 적힌 이름에 걸리지 않게 **부르는 꼴**로 본다(lead 의 머리말이 loadCaller 를 말한다).
    .filter(f => !/(loadCaller|loadApiCaller|getUser)\s*\(/.test(stripComments(fs.readFileSync(f, 'utf8'))))
    .map(f => f.replace(/\\/g, '/').replace(/.*app\/api\//, '').replace('/route.ts', ''))
  /**
   * ── 인증 없이 열려 있어도 되는 **셋** ──────────────────────────────────────
   *
   *   lead         공개 리드 폼. 주소마다 속도 제한이 있다(2026-12-03 상-1 에서 넣었다).
   *   lead-delete  410 Gone 만 돌려준다(2026-11-23 에 기능을 걷었다).
   *   login        **로그인 그 자체**다 — 인증을 받기 전에 부르는 길이라 문턱을 둘 수
   *                없다. 그 대신 계정 5회/1분 · 주소 20회/1분 으로 센다
   *                (2026-12-03 보안 2-2, app/api/login/route.ts).
   *
   * ⚠ **이 목록이 늘면 이 하네스가 막는다.** 2026-12-03 에 실제로 막았다 —
   *   /api/login 을 더하자 「둘뿐이다」가 깨졌다. 그것이 이 줄이 하는 일이다.
   */
  eq('인증 없는 라우트는 셋뿐이다', open.sort(), ['lead', 'lead-delete', 'login'])
  ok('lead-delete 는 410 만 돌려준다', /410/.test(read('app/api/lead-delete/route.ts')))
  // 셋 다 **속도 제한**이 있어야 한다 — 인증이 없으면 그것이 유일한 문턱이다.
  ok('공개 리드 폼에 속도 제한이 있다', /rateLimit|newBucket|hit\(/.test(read('app/api/lead/route.ts')))
  ok('로그인에 속도 제한이 있다',
    /PER_EMAIL/.test(read('app/api/login/route.ts')) && /PER_IP/.test(read('app/api/login/route.ts')))
}

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
