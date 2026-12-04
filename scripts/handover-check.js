// 인수인계서 — **값이 새지 않고, 수가 늙지 않는다** (2026-12-04, 낮 2부).
//
//   node scripts/handover-check.js
//
// ── 왜 검사가 붙나 ───────────────────────────────────────────────────────────
//   `docs/HANDOVER.md` 는 「열쇠가 **어디에 있는지**」만 적는 문서다. 이 문서의
//   위험은 하나뿐이다 — 다음 사람이 편하라고 **값을 채워 넣는 것**. 한 번 적히면
//   백업·Artifacts·git 역사 전부에 남고, 열쇠를 바꾸는 수밖에 없다(docs/key-rotation.md).
//   그래서 값이 들어오면 **CI 가 막는다**.
//
//   둘째 위험은 조용한 늙음이다. 「해야 할 것」의 수(경고 108·표 18개·600줄 39개…)는
//   기준선·자가 재는 값이라 **고치면 어긋난다**. 어긋나면 여기서 알려 준다 —
//   문서가 틀린 수를 들고 다니면 다음 사람이 그 수로 판단한다.
//
// 파일만 읽는다. 키 없이, 서버 없이 돈다.

const load = module.require.bind(module)
const path = load('path')
const fs = load('fs')
const ROOT = path.join(__dirname, '..')

let fails = 0
const ok = (name, cond, hint) => {
  if (cond) console.log(`OK   ${name}`)
  else { fails++; console.error(`FAIL ${name}${hint ? `  — ${hint}` : ''}`) }
}
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want),
  `got ${JSON.stringify(got)} · want ${JSON.stringify(want)}`)

// 소스 읽기·주석 걷기는 **scripts/lib/source.js 한 곳**이다(줄끝 정규화 포함).
const { readSource: read } = load('./lib/source')

const REL = 'docs/HANDOVER.md'
ok('인수인계서가 있다', fs.existsSync(path.join(ROOT, REL)), `${REL} 가 없다`)
if (!fs.existsSync(path.join(ROOT, REL))) process.exit(1)
const DOC = read(REL)

console.log('── ① 일곱 절이 다 있다 ──')
// 절이 빠지면 인수인계가 아니라 메모다. 제목 글자가 아니라 **번호**로 센다.
for (const n of [1, 2, 3, 4, 5, 6, 7]) {
  ok(`${n}절`, new RegExp(`^## ${n}\\. `, 'm').test(DOC))
}

console.log('── ② 열쇠 값이 **한 줄도** 없다 ──')
/**
 * 꼴로 막는다 — 이름이 아니라 **값의 생김새**다. 이름은 적어야 하고(어디를 볼지
 * 알려 주는 것이 이 문서의 일) 값은 적어서는 안 된다.
 */
const LEAKS = [
  ['JWT (supabase anon·service role)', /eyJ[A-Za-z0-9_-]{10,}/],
  ['Anthropic 키', /sk-ant-[A-Za-z0-9_-]{8,}/],
  ['Supabase 개인 토큰', /\bsbp_[A-Za-z0-9]{16,}/],
  ['Resend 키', /\bre_[A-Za-z0-9]{16,}/],
  ['DB 접속 주소', /postgres(ql)?:\/\/[^\s`]+/],
  ['Supabase 프로젝트 주소', /https:\/\/[a-z0-9]{12,}\.supabase\.co/],
]
for (const [what, re] of LEAKS) ok(`${what} 가 없다`, !re.test(DOC), `${REL} 에 값이 적혔다`)

// 이름 뒤에 값이 붙은 줄(`NAME=...`)이 없다 — 목록은 **이름만**이다.
const SECRETS = [
  'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'ANTHROPIC_API_KEY',
  'RESEND_API_KEY', 'KOREA_EXIM_API_KEY', 'SUPABASE_ACCESS_TOKEN', 'SUPABASE_DB_URL',
  'E2E_PASSWORD', 'INITIAL_PASSWORD', 'NEXT_PUBLIC_KAKAO_JS_KEY', 'NEXT_PUBLIC_SUPABASE_URL',
]
const assigned = SECRETS.filter(n => new RegExp(`${n}\\s*[=:]\\s*\\S`).test(DOC))
eq('이름 뒤에 값이 붙은 줄이 없다', assigned, [])
// 값을 적지 않는다는 **약속 자체**가 문서에 남아 있어야 한다 — 다음 사람이 읽는다.
ok('값을 적지 않는다고 적혀 있다', /적지 않/.test(DOC) && /어디에 있는지/.test(DOC))

console.log('── ③ 가리킨 파일이 **실제로 있다** ──')
/**
 * 인수인계서의 쓸모는 전부 「거기를 보라」다. 그 길이 끊기면 문서가 아니다.
 * 패턴(`*`·`{}`·`<>`)은 센 다음 뺀다 — 가리키는 것이 한 파일이 아니다.
 */
const cited = [...new Set((DOC.match(/`[^`\n]+\.(?:ts|tsx|js|json|sql|md|yml)`/g) || [])
  .map(s => s.slice(1, -1))
  .filter(s => !/[*{}<>\s]/.test(s)))]
ok('가리킨 파일이 열 개는 넘는다', cited.length >= 10, `${cited.length}개`)
const missing = cited.filter(f => !fs.existsSync(path.join(ROOT, f)))
eq('없는 파일을 가리키지 않는다', missing, [])

console.log('── ④ 적어 둔 수가 **지금 수와 같다** ──')
/**
 * 기준선·자가 재는 값을 문서가 베껴 적는다. 베낀 수는 늙는다 —
 * 그래서 여기서 **같은지** 본다. 줄이면 두 곳을 같이 내린다.
 */
const lintBase = JSON.parse(read('lint-baseline.json'))
const archBase = JSON.parse(read('arch-baseline.json'))
const bw = load('./browserWrites')
const harness = fs.readdirSync(path.join(ROOT, 'scripts')).filter(f => /-check\.js$/.test(f)).length

// 문서가 적은 수를 **문맥째로** 찾는다(아무 자리의 108 이 아니다).
const numAfter = (re) => { const m = DOC.match(re); return m ? Number(m[1]) : null }
eq('경고 수', numAfter(/lint 경고를 줄인다 \| \*\*(\d+)\*\*/), lintBase.maxWarnings)
eq('600줄 넘는 파일 수', numAfter(/600줄 넘는 파일을 쪼갠다 \| \*\*(\d+)개\*\*/), archBase.bigFiles)
eq('토큰 아닌 색 파일 수', numAfter(/토큰 아닌 색이 남은 파일 \| \*\*(\d+)개\*\*/), archBase.hexFiles)
eq('손수 만든 모달 수', numAfter(/손수 만든 모달 \| \*\*(\d+)개\*\*/), archBase.handRolledModals)
eq('하네스 수', numAfter(/\*\*(\d+)개\*\* \+ 러너/), harness)

// 브라우저 쓰기는 **자에게 직접 묻는다** — 기준선이 아니라 지금 코드다.
{
  const files = bw.browserFiles(ROOT)
  const sites = bw.writeSites(ROOT, files)
  const tables = new Set(sites.map(s => s.table)).size
  eq('브라우저가 직접 쓰는 표 수', numAfter(/\*\*(\d+)개 표 · \d+곳\*\*/), tables)
  eq('브라우저가 직접 쓰는 자리 수', numAfter(/\*\*\d+개 표 · (\d+)곳\*\*/), sites.length)
}

console.log('── ⑤ 돌리는 법이 **다섯 줄**이다 ──')
// 다섯 줄이라고 적었으면 다섯 줄이어야 한다. 늘면 아무도 안 읽는다.
{
  const block = (DOC.match(/```bash\n([\s\S]*?)```/) || [, ''])[1]
  const lines = block.split('\n').filter(l => l.trim() !== '')
  eq('다섯 줄', lines.length, 5)
  // CI 재현은 **줄끝을 고정해서** 푼다 — 이 깃발이 빠지면 재현이 안 된다.
  ok('줄끝 깃발이 적혀 있다', /core\.autocrlf=false/.test(block))
  ok('키 없이 돈다고 적혀 있다', /키·서버·브라우저 없이|키 없이/.test(DOC))
}

console.log(fails === 0 ? '\n전부 통과' : `\n실패 ${fails}건`)
process.exit(fails === 0 ? 0 : 1)
