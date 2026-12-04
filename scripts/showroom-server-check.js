// 쇼룸 — **라우트에서만 부르는 것은 화면이 닿지 않는 자리에 둔다** (2026-12-04, 낮 5부).
//
//   node scripts/showroom-server-check.js
//
// ── 무엇이 문제였나 ──────────────────────────────────────────────────────────
//   `ensureDeviceConfig`(showroom_devices insert)와 `assertShowroomDevice` 는
//   `lib/showroom.ts` 에 있었고, 머리말에 「라우트(service role)에서만 부른다」고
//   **적어** 두었다. 그런데 그 파일은 화면이 import 한다 — 그래서 세는 자
//   (`scripts/browserWrites.js`)는 그 쓰기를 **브라우저 몫으로 세고 있었다**.
//   주석은 세는 자에게 보이지 않는다.
//
//   둘을 `lib/showroomServer.ts` 로 옮겼다. 이 검사가 지키는 것은 **되돌아가지
//   않는 것**이다 — 화면이 그 모듈을 import 하기 시작하면 「라우트에서만」이 다시
//   약속으로 내려앉는다.
//
// 파일만 읽는다. 키 없이, 서버 없이 돈다.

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

const SERVER_MOD = 'lib/showroomServer.ts'
const MOVED = ['ensureDeviceConfig', 'assertShowroomDevice']

console.log('── ① 둘은 서버 전용 모듈에 있다 ──')
{
  const S = code(SERVER_MOD)
  for (const fn of MOVED) ok(`${fn} 가 거기 있다`, new RegExp(`export async function ${fn}\\b`).test(S))
  // showroom_devices 쓰기는 **여기** 하나뿐이다.
  ok('showroom_devices insert 가 여기 있다', /\.from\('showroom_devices'\)\.insert\(/.test(S))
  ok('왜 갈렸는지 적었다', /세는 자/.test(read(SERVER_MOD)) && /주석은 세는 자에게 보이지 않는다/.test(read(SERVER_MOD)))
}

console.log('── ② 화면이 닿는 파일에는 없다 ──')
{
  const S = code('lib/showroom.ts')
  for (const fn of MOVED) ok(`lib/showroom.ts 에 ${fn} 가 없다`, !new RegExp(`function ${fn}\\b`).test(S))
  ok('showroom_devices 쓰기도 없다', !/\.from\('showroom_devices'\)\s*\n?\s*\.(insert|update|upsert|delete)/.test(S))
  // 떠난 자리에 어디로 갔는지 한 줄 — 다음 사람이 찾는다.
  ok('어디로 갔는지 적어 두었다', /lib\/showroomServer\.ts/.test(read('lib/showroom.ts')))
}

console.log('── ③ 그 모듈을 import 하는 것은 **라우트뿐**이다 ──')
{
  // 「어디가 브라우저인가」는 scripts/browserWrites.js 한 곳이 정한다(import 를 따라간다).
  // browserFiles 는 Set 을 돌려준다 — 배열로 받아 센다.
  const browser = [...bw.browserFiles(ROOT)]
  const leaks = browser.filter(f => /from '@\/lib\/showroomServer'|from '\.\/showroomServer'/.test(code(f)))
  eq('화면에서 닿는 파일', leaks, [])
}

console.log('── ④ 부르는 자리는 세 라우트다 ──')
{
  const CALLERS = [
    'app/api/showroom/devices/route.ts',
    'app/api/showroom/requests/shared.ts',
    'app/api/showroom/usage/route.ts',
  ]
  for (const f of CALLERS) {
    ok(`${f} 가 서버 모듈에서 가져온다`, /from '@\/lib\/showroomServer'/.test(code(f)))
    ok(`${f} 가 옛 자리에서 가져오지 않는다`,
      !new RegExp(`import \\{[^}]*(${MOVED.join('|')})[^}]*\\} from '@/lib/showroom'`).test(code(f)))
  }
}

console.log(fails === 0 ? '\n전부 통과' : `\n실패 ${fails}건`)
process.exit(fails === 0 ? 0 : 1)
