// 하네스가 **실패를 말할 수 있나** (2026-12-04, 2절 ③ 곁가지).
//
//   node scripts/harness-exit-check.js
//
// ── 왜 생겼나 ──────────────────────────────────────────────────────────────
//   `scripts/forecast-link-check.js` 가 **두 줄 실패한 채로 하루를 지났다.**
//   코드를 옮기면서 깨진 것인데 아무도 몰랐다 — 그 파일이 실패를 **글자로만**
//   적고 `process.exit` 을 부르지 않아서, 러너(scripts/run-checks.js)가
//   종료 코드 0 을 받고 **늘 통과로 셌기** 때문이다.
//
//   러너는 **통과·실패를 종료 코드로만** 센다(그것이 맞다 — 글자를 읽어 판정하면
//   또 다른 규약이 는다).
//
//   ⚠ 2026-12-04 에 **글자를 하나 읽기 시작했다** — 종료 코드 0 인 하네스가
//     `건너뜀:` 으로 시작하는 줄을 찍었으면 결과를 「건너뜀」으로 적는다(CI 에서 못 도는
//     전제가 있는 검사용 비상구다. 지금 쓰는 하네스는 **하나도 없다**).
//     그래도 **실패는 종료 코드가 정한다** — 0 이 아니면 무슨 글자를 찍든 실패다.
//     아래 검사가 그 선을 지킨다.
//   그러니 **실패를 종료 코드로 말하는 일은 하네스 쪽 약속**이고, 약속이면 기계로 지킨다.
//
// ── 무엇을 보나 ────────────────────────────────────────────────────────────
//   `scripts/*-check.js` 전부에 **1 로 끝날 수 있는 길**이 있는가.
//
// ⚠ **한계를 적어 둔다.** 이 검사는 그 줄이 **있는지**만 본다 — 실제로 불리는지까지는
//   보지 못한다(그걸 보려면 하네스마다 일부러 깨뜨려 돌려 봐야 하고, 162번이다).
//   그래도 이 밤에 실제로 난 사고는 「줄이 아예 없었다」였고, 그것은 잡는다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
const DIR = __dirname

let fails = 0
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}

const files = fs.readdirSync(DIR)
  .filter(f => f.endsWith('-check.js') && f !== path.basename(__filename))
  .sort()

console.log(`── 하네스 ${files.length}개 — 실패를 종료 코드로 말하나 ──`)

// 소스 읽기·주석 걷기는 **scripts/lib/source.js 한 곳**이다(줄끝 정규화 포함).
const { stripComments } = load('./lib/source')

/** 1 로 끝날 수 있는 길. 모양은 여러 가지라 **1 이 나올 수 있는가**만 본다. */
const canFail = src => /process\s*\.\s*exit\s*\(\s*(1\b|[^)]*\?\s*0\s*:\s*1\s*)\)/.test(stripComments(src))

const mute = []
for (const f of files) {
  if (!canFail(fs.readFileSync(path.join(DIR, f), 'utf8'))) mute.push(f)
}
ok(`전부 1 로 끝날 수 있다${mute.length ? ` — 못 하는 것 ${mute.length}개` : ''}`,
  mute.length === 0, mute.join(', '))

// 러너 쪽 약속도 함께 지킨다 — **종료 코드로** 판정하고, 하나라도 실패하면 1 이다.
const RUNNER = fs.readFileSync(path.join(DIR, 'run-checks.js'), 'utf8')
ok('러너는 종료 코드로 센다', /r\.status === 0/.test(RUNNER))
ok('하나라도 실패하면 러너도 1 이다', /if \(bad\.length\) \{[\s\S]{0,200}process\.exit\(1\)/.test(RUNNER))
// 「건너뜀」은 **종료 코드 0 일 때만**이다 — 죽은 하네스가 글자 한 줄로 살아나면 안 된다.
ok('건너뜀은 종료 코드 0 일 때만이다', /const skipped = r\.status === 0 && /.test(RUNNER))
ok('실패는 종료 코드가 정한다', /const state = r\.status !== 0 \? '실패'/.test(RUNNER))
// 목록을 손으로 적지 않는다 — 새 하네스가 조용히 빠지지 않게.
ok('하네스 목록은 찾아서 만든다', /readdirSync\(DIR\)[\s\S]{0,120}endsWith\('-check\.js'\)/.test(RUNNER))

/**
 * ── 소스 읽기는 **한 곳**이다 (2026-12-04) ────────────────────────────────
 *
 * 하네스 마흔 개가 제각기 같은 주석 제거 정규식을 들고 있었고, 그 한 줄이 CI 를
 * 죽였다(줄 주석의 `.` 가 `\r` 에 걸리지 않아 CRLF 파일에서 주석이 살아남았다).
 * 다섯 개를 손으로 고쳐 봤자 서른다섯이 남는다 — 그래서 `scripts/lib/source.js`
 * 하나로 모았다. **제 손으로 주석을 지우는 하네스는 실패**다.
 *
 * ⚠ 자신은 예외다(이 줄에 그 정규식의 글자가 들어 있어서다) — 그래서 주석을 걷은
 *   글에서 찾는다. 공용 자(scripts/lib/source.js)도 하네스가 아니라 걸리지 않는다.
 */
const OWN_STRIPPER = /\(\^\|\[\^:\]\)\\\/\\\//
const rolled = files.filter(f => OWN_STRIPPER.test(stripComments(fs.readFileSync(path.join(DIR, f), 'utf8'))))
ok(`제 손으로 주석을 지우는 하네스가 없다${rolled.length ? ` — ${rolled.length}개` : ''}`,
  rolled.length === 0, `${rolled.join(', ')} — scripts/lib/source.js 의 stripComments·sourceOf 를 써라`)
// 공용 자가 **줄끝을 먼저 고르는지**도 본다. 그 한 줄이 빠지면 CI 가 또 죽는다.
const SRC = fs.readFileSync(path.join(DIR, 'lib', 'source.js'), 'utf8')
ok('공용 자가 줄끝을 먼저 고른다', /split\('\\r\\n'\)\.join\('\\n'\)/.test(SRC))
ok('공용 자는 묶음 주석을 먼저 걷는다',
  SRC.indexOf('\\/\\*[\\s\\S]*?\\*\\/') < SRC.indexOf('(^|[^:])\\/\\/'))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
