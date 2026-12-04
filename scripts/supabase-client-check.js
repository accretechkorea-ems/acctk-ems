// 브라우저 손잡이는 **한 덩어리**다 — 효과가 도는 횟수가 거기에 걸려 있다 (2026-12-04, 낮 3-3).
//
//   node scripts/supabase-client-check.js
//
// ── 무엇을 지키나 ────────────────────────────────────────────────────────────
//   화면 79곳이 몸에서 `const supabase = createClient()` 를 적는다. 그것이 매 렌더
//   **새 것**이면, `supabase` 를 의존 목록에 넣은 효과가 쉬지 않고 돈다. 3-3 에서
//   다섯 자리의 `react-hooks/exhaustive-deps` 를 푼 근거가 바로 「바뀌지 않는다」다.
//
//   ⚠ 전에는 `@supabase/ssr` 의 `createBrowserClient` 가 **제 안에** 캐시한 하나를
//     돌려주고 있었다(브라우저일 때만). 그 위에 효과 횟수를 얹으면 판이 올라가는 날
//     조용히 깨진다 — 그래서 `lib/supabase/client.ts` 가 **제 손으로** 붙든다.
//     이 검사는 그 붙듦이 살아 있는지만 본다.
//
// 키 없이 돈다 — 가짜 주소·가짜 키로 손잡이를 만들어 본다(망에 나가지 않는다).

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

// 소스 읽기·주석 걷기는 **scripts/lib/source.js 한 곳**이다(줄끝 정규화 포함).
const { readSource: read, sourceOf: code } = load('./lib/source')

console.log('── ① 우리 파일이 **제 손으로** 붙든다 ──')
{
  const C = code('lib/supabase/client.ts')
  ok('붙들어 두는 자리가 있다', /let cached/.test(C))
  ok('있으면 그것을 돌려준다', /if \(cached\) return cached/.test(C))
  // 남의 집 캐시에 기대지 않는다는 **까닭**이 적혀 있어야 한다 — 지우면 다음 사람이 되돌린다.
  const RAW = read('lib/supabase/client.ts')
  ok('왜 붙드는지 적었다', /한 덩어리/.test(RAW) && /exhaustive-deps/.test(RAW))
}

console.log('── ② 두 번 불러도 **같은 것**이다 ──')
{
  // 가짜 값으로 만들어 본다. 만들기만 할 뿐 망에 나가지 않는다.
  const before = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY }
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://check.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'check-anon-key'
  try {
    const { createClient } = load(path.join(ROOT, 'lib/supabase/client.ts'))
    const a = createClient()
    const b = createClient()
    ok('첫 번에 손잡이가 나온다', a != null && typeof a.from === 'function')
    ok('두 번째도 **같은** 손잡이다', a === b, '매 렌더 새 것이면 supabase 를 의존하는 효과가 쉬지 않고 돈다')
  } catch (e) {
    ok('손잡이를 만들 수 있다', false, String(e && e.message).slice(0, 120))
  } finally {
    if (before.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = before.url
    if (before.key === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = before.key
  }
}

console.log('── ③ 만드는 자리는 그 파일 하나다 ──')
{
  // 다른 데서 createBrowserClient 를 직접 부르면 붙듦이 뚫린다(두 덩어리가 된다).
  const walk = (dir, out = []) => {
    for (const name of fs.readdirSync(dir)) {
      if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue
      const p = path.join(dir, name)
      if (fs.statSync(p).isDirectory()) walk(p, out)
      else if (/\.tsx?$/.test(name)) out.push(p)
    }
    return out
  }
  const all = ['app', 'components', 'lib', 'hooks']
    .map(d => path.join(ROOT, d)).filter(p => fs.existsSync(p)).flatMap(p => walk(p))
    .map(p => path.relative(ROOT, p).split(path.sep).join('/'))
  const callers = all.filter(f => /createBrowserClient\(/.test(code(f)))
  eq('createBrowserClient 를 부르는 파일', callers, ['lib/supabase/client.ts'])
}

console.log('── ④ setErrors 는 useState 가 준 손잡이다 ──')
{
  // 3-3 에서 다섯 자리의 의존 목록에 setErrors 를 넣은 근거다. useCallback 으로
  // 바뀌면 의존이 생겨 바뀔 수 있으므로, **useState 에서 바로 나오는 것**을 지킨다.
  const F = code('components/common/fieldErrors.tsx')
  ok('useState 에서 바로 나온다', /const \[errors, setErrors\] = useState/.test(F))
  ok('그대로 돌려준다', /return \{ errors, setErrors/.test(F))
}

console.log('── ⑤ 3-3 에서 채운 열 자리가 그대로다 ──')
{
  // 되돌아가면 경고가 다시 생기므로 기준선(byRule)이 먼저 막는다. 여기서는
  // **왜 넣어도 되는지** 적힌 한 줄이 남아 있는지를 본다(까닭이 사라지면 다음 사람이 뺀다).
  const SB = [
    'app/account/page.tsx', 'app/quote/page.tsx', 'app/sales/page.tsx',
  ]
  for (const f of SB) ok(`${f} 가 까닭을 적었다`, /한 덩어리다\(lib\/supabase\/client\.ts\)|한 덩어리\(lib\/supabase\/client\.ts\)/.test(read(f)))
  const SE = [
    'components/customer/modals/CustomerEditModal.tsx',
    'components/customer/modals/DeviceEditModal.tsx',
    'components/customer/modals/ServiceAddModal.tsx',
    'components/customer/modals/ServiceEditModal.tsx',
    'components/repair/RepairEditModal.tsx',
  ]
  for (const f of SE) {
    ok(`${f} 가 setErrors 를 목록에 넣었다`, /setErrors\]\)/.test(code(f)))
  }
}

console.log(fails === 0 ? '\n전부 통과' : `\n실패 ${fails}건`)
process.exit(fails === 0 ? 0 : 1)
