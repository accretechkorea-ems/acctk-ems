// **설정 분류표 둘의 쓰기 라우트** (2026-12-04, 2부 2절 ④).
//
//   node scripts/setting-type-check.js
//
// ── 무엇을 지키나 ──────────────────────────────────────────────────────────
//   이 밤에 옮긴 쓰기 중 **처음으로 service role 로 쓰는** 자리다. RLS 가 더 이상
//   막아 주지 않으므로, 막는 일이 전부 코드로 내려왔다. 그래서 세 가지를 센다 —
//
//     ① 요청을 **읽는 규칙**을 실제로 돌린다. 특히 **표 이름을 브라우저에서 받지
//        않는 것**과 `is_system` 을 **어떤 길로도 넣지 못하는 것**.
//     ② 라우트가 그 규칙을 **쓰는지**, 문이 superadmin 인지, 지우기가 자동 종류를
//        먼저 막는지.
//     ③ 두 lib 이 **직접 쓰지 않는지**, 그리고 **화면 글자가 그대로인지** —
//        오류 문구를 실제로 돌려 종전 글자와 맞춰 본다(라우트가 제 말로 바꿔
//        보내면 화면 글자가 바뀐다. 그것이 이 옮기기의 가장 큰 위험이었다).
//
// ※ 열쇠 없이 서버 없이 돈다 — 순수 함수를 돌리고, fetch 는 가짜를 끼운다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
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

const W = load(path.join(ROOT, 'lib/settingTypeWrite.ts'))
const ROUTE = read('app/api/setting-type/route.ts')
const CAT = read('lib/quoteCategories.ts')
const ACT = read('lib/activityTypes.ts')
const POST_SRC = read('lib/settingTypePost.ts')

/** 요청 하나를 읽혀 본다 — 거절이면 글자, 통과면 읽은 것. */
const req = body => W.settingRequest(body)
const errOf = r => ('error' in r ? r.error : null)

console.log('── ① 표 이름은 **브라우저에서 받지 않는다** ──')
{
  // 허용 목록에 없는 낱말은 거절이다.
  ok('모르는 kind 는 거절', errOf(req({ kind: 'engineers', action: 'add' })) != null)
  ok('빈 kind 는 거절', errOf(req({ action: 'add' })) != null)
  /**
   * ❗ 가장 중요한 줄. 표 이름을 **그대로 실어 보내도** 그것이 쓰이지 않아야 한다.
   *   service role 로 쓰기 때문에, 이것이 새면 아무 표나 고치는 길이 열린다.
   */
  const r = req({
    kind: 'quoteCategory', action: 'rename', code: 'BCT', label: '가',
    table: 'engineers', from: 'engineers',
  })
  eq('보낸 table 은 무시된다(실제 표는 허용 목록이 정한다)', r.spec.table, 'quote_categories')
  /**
   * ❗ 글자만 보면 속는다. 처음 쓴 이 구역은 **「.from( 의 인자가 spec.table 이다」**
   *   만 봤는데, 일부러 깨 보니(scratchpad 의 tamper) 라우트가
   *   `const spec = { ...made.spec, table: String(body.table) }` 로 바꿔치기해도
   *   `.from(spec.table)` 이라 **그대로 통과했다**. 글자가 아니라 **그 객체 자체**를
   *   봐야 한다 — 허용 목록의 그 객체여야 하고, 얼어 있어야 한다.
   */
  ok('spec 은 허용 목록의 **그 객체 그대로**다', r.spec === W.SETTING_TABLES.quoteCategory,
    '베낀 객체를 들려 보내면 중간에서 표 이름을 바꿀 수 있다')
  ok('허용 목록이 얼어 있다', Object.isFrozen(W.SETTING_TABLES)
    && Object.values(W.SETTING_TABLES).every(s => Object.isFrozen(s)),
    'Readonly 는 빌드가 끝나면 사라지는 약속이다')
  ok('라우트가 spec 을 made 에서 **그대로** 꺼낸다',
    /const { spec, action, code, patch, order } = made/.test(ROUTE)
    && !/...s*made.spec/.test(ROUTE) && !/specs*=s*{/.test(ROUTE),
    '베껴 쓰면 그 사이에 표 이름이 바뀔 수 있다 — tamper 가 실제로 그렇게 뚫었다')
  eq('허용 목록은 둘뿐이다', Object.keys(W.SETTING_TABLES).sort(), ['activityType', 'quoteCategory'])
  eq('그 둘이 가리키는 표',
    Object.values(W.SETTING_TABLES).map(s => s.table).sort(),
    ['activity_types', 'quote_categories'])
  // 라우트 코드 쪽 — 몸통의 글자가 .from() 에 닿는 길이 없어야 한다.
  ok('라우트가 body 를 .from() 에 넣지 않는다',
    !/\.from\(\s*(body|b)\b/.test(ROUTE) && !/\.from\(\s*String\(/.test(ROUTE),
    'spec.table 만 .from() 에 들어가야 한다')
  eq('라우트의 .from( 인자는 spec.table 뿐',
    // 머리말에 글로 적은 `.from()`(인자 없음)은 센 값에서 뺀다 — 쓰지 못하는 꼴이다.
    [...new Set([...ROUTE.matchAll(/\.from\(([^)]*)\)/g)]
      .map(m => m[1].trim()).filter(a => a !== ''))],
    ['spec.table'])
}

console.log('\n── ② 표마다 할 수 있는 일이 다르다 ──')
{
  // 견적 분류에는 **지우기가 없다**(세 표가 그 code 를 참조한다).
  ok('분류는 지울 수 없다', errOf(req({ kind: 'quoteCategory', action: 'delete', code: 'BCT' })) != null,
    '분류를 지우면 과거 견적의 분류가 사라진다')
  ok('분류에 remote 가 없다', errOf(req({ kind: 'quoteCategory', action: 'remote', code: 'BCT' })) != null)
  // 활동 종류에는 둘 다 있다.
  ok('활동 종류는 지울 수 있다',
    errOf(req({ kind: 'activityType', action: 'delete', code: 'VISIT' })) == null)
  ok('활동 종류는 remote 가 있다',
    errOf(req({ kind: 'activityType', action: 'remote', code: 'VISIT', is_remote: true })) == null)
  ok('모르는 action 은 거절', errOf(req({ kind: 'activityType', action: 'drop' })) != null)
}

console.log('\n── ③ `is_system` 은 **어떤 길로도** 들어가지 않는다 ──')
{
  /**
   * 자동으로 남는 종류인지는 시드가 정한다(「리드 등록」). 화면에 그 단추가 없고,
   * 몸통에 실어 보내도 들어가면 안 된다 — `patch` 는 규칙이 **새로 만드는 객체**이고
   * 받은 객체를 펼치지 않는다. 그 사실을 네 길에서 모두 확인한다.
   */
  const paths = [
    ['add', { kind: 'activityType', action: 'add', code: 'X1', label: '가', sort_order: 10, is_system: true }],
    ['rename', { kind: 'activityType', action: 'rename', code: 'X1', label: '가', is_system: true }],
    ['active', { kind: 'activityType', action: 'active', code: 'X1', is_active: true, is_system: true }],
    ['remote', { kind: 'activityType', action: 'remote', code: 'X1', is_remote: true, is_system: true }],
  ]
  for (const [what, body] of paths) {
    const r = req(body)
    ok(`${what} 의 patch 에 is_system 이 없다`, !('is_system' in r.patch),
      `지금 ${JSON.stringify(r.patch)}`)
  }
  // 라우트가 지우기에서 그 칸을 **읽어서** 막는다.
  ok('라우트가 지우기 전에 is_system 을 읽는다', /select\('code, is_system'\)/.test(ROUTE))
  ok('그 줄이면 403 으로 막는다',
    /SETTING_SYSTEM_LOCKED[\s\S]{0,80}status: 403/.test(ROUTE), '막는 코드가 403 이어야 한다')
}

console.log('\n── ④ 값 검사 — 코드·이름·순서 ──')
{
  const add = (over) => req({ kind: 'quoteCategory', action: 'add', code: 'ABC', label: '가', sort_order: 10, ...over })
  ok('소문자 코드는 거절', errOf(add({ code: 'abc' })) != null)
  ok('빈칸 섞인 코드는 거절', errOf(add({ code: 'A B' })) != null)
  ok('빈 이름은 거절', errOf(add({ label: '   ' })) != null)
  ok('순서가 정수가 아니면 거절', errOf(add({ sort_order: 1.5 })) != null)
  ok('순서가 음수면 거절', errOf(add({ sort_order: -1 })) != null)
  eq('이름의 앞뒤 빈칸은 깎는다', add({ label: '  가 나  ' }).patch.label, '가 나')
  eq('코드의 앞뒤 빈칸도 깎는다', add({ code: ' ABC ' }).patch.code, 'ABC')
  // 한 줄을 가리키는 일에는 code 가 반드시 있어야 한다.
  ok('code 없이 이름을 바꿀 수 없다',
    errOf(req({ kind: 'quoteCategory', action: 'rename', label: '가' })) != null)
  // 켜고 끄기는 **보낸 값이 true 일 때만** true 다('false' 글자에 속지 않는다).
  eq('is_active 는 true 만 true', req({ kind: 'quoteCategory', action: 'active', code: 'A', is_active: 'false' }).patch,
    { is_active: false })
}

console.log('\n── ⑤ 순서 바꾸기 ──')
{
  const r = rows => req({ kind: 'quoteCategory', action: 'reorder', order: rows })
  ok('빈 목록은 거절', errOf(r([])) != null)
  ok('목록이 없으면 거절', errOf(req({ kind: 'quoteCategory', action: 'reorder' })) != null)
  ok('같은 코드가 두 번이면 거절',
    errOf(r([{ code: 'A', sort_order: 10 }, { code: 'A', sort_order: 20 }])) != null,
    '무엇이 마지막 값인지 알 수 없다')
  ok('코드가 틀리면 거절', errOf(r([{ code: 'a', sort_order: 10 }])) != null)
  ok('순서가 틀리면 거절', errOf(r([{ code: 'A', sort_order: 'x' }])) != null)
  eq('통과하면 줄만 남는다', r([{ code: 'A', sort_order: 10 }, { code: 'B', sort_order: 20 }]).order,
    [{ code: 'A', sort_order: 10 }, { code: 'B', sort_order: 20 }])
}

console.log('\n── ⑥ 문은 **superadmin** 이다 ──')
{
  /**
   * ⚠ **머리말을 세지 않는다.** 처음 쓴 이 줄은 정규식으로 그 글자를 찾았는데,
   *   라우트 **머리말에도 같은 글자가 적혀 있어서** 문을 login 으로 낮춰도 통과했다
   *   (일부러 깨 보고 알았다). 부르는 줄은 뒤에 쉼표와 여는 중괄호가 붙는다 —
   *   그 꼴로 짚는다. 이 밤 여덟째 같은 교훈이다: 생김새를 외운 검사는 깨진다.
   */
  ok("라우트가 { kind: 'superadmin' } 으로 **부른다**",
    ROUTE.includes("loadCaller({ kind: 'superadmin' }, {"),
    '로그인만으로 열면 누구나 분류를 바꾼다')
  // 몸통을 **읽은 뒤**에 문을 지난다 — 모르는 요청에 호출자 조회를 낭비하지 않는다.
  ok('값 검사가 문보다 앞이다',
    // ⚠ 머리말에도 `loadCaller(` 가 글로 적혀 있다 — **부르는 줄**을 짚어 센다.
    ROUTE.indexOf('settingRequest(body)')
      < ROUTE.indexOf("loadCaller({ kind: 'superadmin' }, {"))
  // service role 로 쓴다(RLS 가 없다) — 그 사실이 코드에 보여야 한다.
  ok('쓰기는 loadCaller 가 준 sb 로 한다', /const \{ sb \} = auth/.test(ROUTE))
  ok('라우트가 제 클라이언트를 또 만들지 않는다', !/createClient\(/.test(ROUTE))
}

console.log('\n── ⑦ 두 lib 은 **더 이상 직접 쓰지 않는다** ──')
{
  for (const [name, src, table] of [
    ['lib/quoteCategories.ts', CAT, 'quote_categories'],
    ['lib/activityTypes.ts', ACT, 'activity_types'],
  ]) {
    const writes = [...src.matchAll(new RegExp(`from\\('${table}'\\)[\\s\\S]{0,40}?\\.(insert|update|delete|upsert)\\(`, 'g'))]
    eq(`${name} 에 직접 쓰기가 없다`, writes.length, 0)
    ok(`${name} 은 라우트로 보낸다`, /postSettingType\(/.test(src))
    // 읽기는 그대로여야 한다 — 읽기까지 라우트로 보내면 캐시 한 벌이 헛돈다.
    ok(`${name} 은 읽기를 그대로 한다`, new RegExp(`from\\('${table}'\\)[\\s\\S]{0,40}?\\.select\\(`).test(src))
  }
  // 쓰임새 셈(sales_activities head+count)은 읽기다 — 그대로 남아 있어야 한다.
  ok('쓰임새 셈은 그대로다', /from\('sales_activities'\)[\s\S]{0,80}head: true/.test(ACT))
}

console.log('\n── ⑧ **화면 글자가 그대로인가** — 실제로 돌려 본다 ──')
{
  /**
   * ❗ 이 옮기기의 가장 큰 위험이 글자였다. 라우트가 제 말(lib/apiError.ts 의
   *   한 문장)로 바꿔 보내면 「이미 있는 코드입니다」가 「이미 같은 값이 있습니다」로
   *   바뀐다 — 모양은 멀쩡한데 **말이 달라지는** 변화다. 그래서 라우트는 **낱말**을
   *   함께 보내고 글자는 lib 이 고른다. 두 매핑을 그대로 돌려 확인한다.
   */
  const C = load(path.join(ROOT, 'lib/quoteCategories.ts'))
  const A = load(path.join(ROOT, 'lib/activityTypes.ts'))
  eq('분류 42501', C.categoryErrorMessage({ code: '42501' }),
    '권한이 없습니다. 분류는 슈퍼관리자만 바꿀 수 있습니다')
  eq('분류 23505', C.categoryErrorMessage({ code: '23505' }), '이미 있는 코드입니다')
  eq('분류 23503', C.categoryErrorMessage({ code: '23503' }), '다른 자료가 쓰고 있는 분류입니다')
  eq('종류 42501', A.typeErrorMessage({ code: '42501' }),
    '권한이 없습니다. 활동 종류는 슈퍼관리자만 바꿀 수 있습니다')
  eq('종류 23505', A.typeErrorMessage({ code: '23505' }), '이미 있는 코드나 이름입니다')
  eq('종류 23503', A.typeErrorMessage({ code: '23503' }), '활동 기록이 쓰고 있는 종류입니다')
  // 모르는 낱말이면 **라우트가 보낸 문장**이 쓰인다(DB 가 한 말이 아니다).
  eq('모르는 낱말은 보낸 문장을 쓴다',
    A.typeErrorMessage({ code: 'NOT_FOUND', message: '활동 종류를 찾지 못했습니다' }),
    '활동 종류를 찾지 못했습니다')
  /**
   * ❗ 그리고 **라우트가 그 낱말을 보내는지**. 이 줄도 깨 보고 나서 더했다 —
   *   라우트에서 `code` 를 빼도 위 매핑 시험은 전부 통과했다(매핑은 순수 함수라
   *   라우트를 모른다). 낱말이 안 오면 아는 낱말이 하나도 없어 **모든 오류가
   *   라우트의 한 문장**으로 보인다 — 「이미 있는 코드입니다」가 사라진다.
   */
  ok('라우트의 DB 오류가 낱말을 함께 보낸다',
    ROUTE.includes("code: err?.code ?? ''"),
    '낱말이 안 오면 아는 낱말이 하나도 없어 모든 오류가 한 문장으로 보인다')
  ok('「찾지 못했다」도 낱말을 보낸다', /code: SETTING_NOT_FOUND/.test(ROUTE))
  ok('「자동 종류」도 낱말을 보낸다', /code: SETTING_SYSTEM_LOCKED/.test(ROUTE))
  // 두 lib 이 그 낱말을 **실제로 넘기는지**(글자만 넘기면 위 매핑이 헛돈다).
  for (const [name, src] of [['분류', CAT], ['종류', ACT]]) {
    const n = (src.match(/\{ code: res\.code, message: res\.message \}/g) ?? []).length
    ok(`${name} 이 낱말과 문장을 함께 넘긴다 (${n}곳)`, n >= 4)
  }
}

console.log('\n── ⑨ 문에 막힌 것은 **영어로 보이지 않는다** ──')
{
  /**
   * `loadCaller` 가 막으면 몸통이 `{ error: 'Forbidden' }` 이다(라우트 72곳이 그
   * 글자라 바꿀 수 없다). 그 영어가 화면에 뜨면 안 되므로 보내는 쪽이 **낱말이 비어
   * 있는 401·403 을 42501 로** 바꾼다. 가짜 fetch 를 끼워 실제로 돌려 본다.
   */
  const P = load(path.join(ROOT, 'lib/settingTypePost.ts'))
  const A = load(path.join(ROOT, 'lib/activityTypes.ts'))
  const withFetch = async (impl, body) => {
    const was = global.fetch
    global.fetch = impl
    try { return await P.postSettingType(body ?? { kind: 'activityType', action: 'delete', code: 'X' }) }
    finally { global.fetch = was }
  }
  const res = (status, json) => async () => ({
    ok: status >= 200 && status < 300, status, json: async () => json,
  })

  const run = async () => {
    eq('403(낱말 없음) → 42501',
      (await withFetch(res(403, { error: 'Forbidden' }))).code, '42501')
    eq('401(낱말 없음) → 42501',
      (await withFetch(res(401, { error: 'Unauthorized' }))).code, '42501')
    // 그 글자를 lib 에 넣으면 **한글 권한 문구**가 된다.
    const fail403 = await withFetch(res(403, { error: 'Forbidden' }))
    eq('그 낱말이 한글 문구가 된다',
      A.typeErrorMessage({ code: fail403.code, message: fail403.message }),
      '권한이 없습니다. 활동 종류는 슈퍼관리자만 바꿀 수 있습니다')
    // 낱말이 **있는** 403(자동 종류 지우기)은 바꾸지 않는다 — 제 글자가 떠야 한다.
    const locked = await withFetch(res(403, { error: '자동으로 남는 종류는 지울 수 없습니다', code: 'SYSTEM_LOCKED' }))
    eq('낱말이 있는 403 은 그대로', locked.code, 'SYSTEM_LOCKED')
    eq('그 글자가 그대로 뜬다',
      A.typeErrorMessage({ code: locked.code, message: locked.message }),
      '자동으로 남는 종류는 지울 수 없습니다')
    // 연결이 끊긴 것은 **DB 가 거절한 것과 다른 일**이다.
    const offline = await withFetch(async () => { throw new Error('net') })
    eq('연결 실패는 제 글자', offline.message, '저장하지 못했습니다 — 연결을 확인해주세요')
    eq('통과하면 ok', (await withFetch(res(200, { ok: true }))).ok, true)
    // 보내는 쪽이 **그 라우트 하나**만 부른다.
    eq('부르는 곳은 /api/setting-type 하나',
      [...new Set([...POST_SRC.matchAll(/fetch\('([^']+)'/g)].map(m => m[1]))], ['/api/setting-type'])
  }

  run().then(() => {
    console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
    process.exit(fails === 0 ? 0 : 1)
  }).catch(e => {
    console.log('FAIL 터졌다 — ' + String(e && e.message).slice(0, 200))
    process.exit(1)
  })
}
