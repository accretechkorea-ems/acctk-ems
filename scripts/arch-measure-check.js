// 규칙 1 의 **자**가 제대로 재나 (2026-12-04, 2절 곁가지 ③).
//
//   node scripts/arch-measure-check.js
//
// ── 왜 생겼나 ──────────────────────────────────────────────────────────────
//   `scripts/arch-check.js` 의 규칙 1(브라우저 코드가 DB 를 직접 만지는 자리 수)이
//   **하루에 세 번 틀렸다.**
//     ① hooks/ 를 안 보고 있었다  ② lib/ 를 안 보고 있었다
//     ③ `sb.from(` 을 「서버 꼴」로 치고 빼고 있었다 — 화면이 브라우저 클라이언트를
//        `sb` 라는 이름으로 넘겨서 부르는 lib 파일이 여럿인데도.
//   셋 다 **재는 쪽이 조용히 틀린** 경우다. 재는 수가 틀리면 그 위에 세운 판단이
//   전부 틀린다(「옮겼다」·「줄었다」가 거짓이 된다). 그래서 **자를 잰다.**
//
// ── 무엇을 보나 ────────────────────────────────────────────────────────────
//   arch-check 의 규칙 1 이 ① 두 꼴을 함께 세는가 ② import 를 따라가 화면을 정하는가
//   ③ `import type` 줄은 따라가지 않는가 ④ `app/api/` 는 빼는가.
//   그리고 **아는 자리 넷**이 실제로 세어지는지 — 이 밤에 구멍을 드러낸 바로 그 파일들.
//
// ※ 열쇠 없이 서버 없이 돈다 — arch-check 를 **실제로 돌려** 그 출력을 읽는다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
const { spawnSync } = load('child_process')
const ROOT = path.join(__dirname, '..')

let fails = 0
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}

const SRC = fs.readFileSync(path.join(ROOT, 'scripts/arch-check.js'), 'utf8')
/** 자는 **한 곳**이다 — arch-check 와 browser-writes-check 가 같은 것을 쓴다. */
const LIB = fs.readFileSync(path.join(ROOT, 'scripts/browserWrites.js'), 'utf8')
const B = require(path.join(ROOT, 'scripts/browserWrites.js'))

console.log('── ① 자의 모양 ──')
ok('두 꼴을 함께 센다', /\(\?:supabase\|sb\)/.test(SRC),
  'supabase.from( 만 세면 lib/opportunityCreate.ts 의 여섯 자리를 놓친다')
ok('「화면이 어디인가」는 한 곳에서 정한다', /browserWrites\.js/.test(SRC) && /function browserFiles/.test(LIB))
// ⚠ 따라가면 안 되는 줄 — 빌드에서 사라진다.
ok('import type 줄은 따라가지 않는다', /import\\s\+type\\s/.test(LIB))
ok('app/api 는 뺀다', /\^app\\\/api\\\//.test(SRC) && /\^app\\\/api\\\//.test(LIB))
ok('씨앗은 화면 셋이다', /\^\(app\|components\|hooks\)\\\//.test(LIB))
// 자가 실제로 그 파일들을 「화면」으로 본다.
{
  const set = B.browserFiles(ROOT)
  ok('lib/opportunityCreate.ts 를 화면으로 본다', set.has('lib/opportunityCreate.ts'))
  ok('lib/approval/showroomUsage.ts 는 서버로 본다', !set.has('lib/approval/showroomUsage.ts'),
    '타입만 가져오는 줄을 따라갔다')
}

console.log('\n── ② 아는 자리가 실제로 세어지나 ──')
// arch-check 를 돌려 「가장 많은 다섯」 줄을 읽는다. 자가 고장 나면 이 목록이 변한다.
const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts/arch-check.js')], { encoding: 'utf8' })
const OUT = String(run.stdout || '')
ok('규칙 1 줄이 있다', /규칙 1 — 화면의 supabase\.from\(/.test(OUT))
// 이 밤에 구멍을 드러낸 파일들 — 셋 다 lib 에 있고, 셋 다 화면이 부른다.
//   (세어지는지만 본다. 수가 줄어 목록에서 빠지는 것은 **좋은 일**이라 수는 묻지 않는다.)
for (const f of ['lib/opportunityCreate.ts', 'lib/customerLastTouch.ts', 'lib/salesAnalyticsLoad.ts']) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8')
  ok(`${f} 는 sb.from( 꼴이다`, /\bsb\s*\.\s*from\(/.test(src))
}
// ⚠ 그리고 그 셋은 **화면이 부른다** — 서버 전용이 아니다.
ok('lib/opportunityCreate.ts 를 화면이 부른다',
  /from '@\/lib\/opportunityCreate'/.test(
    fs.readFileSync(path.join(ROOT, 'components/forecast/OpportunityCreateModal.tsx'), 'utf8')))
ok('그때 넘기는 것이 **브라우저 클라이언트**다',
  /createOpportunity\(supabase,/.test(
    fs.readFileSync(path.join(ROOT, 'components/forecast/OpportunityCreateModal.tsx'), 'utf8')))

console.log('\n── ③ 기준선은 내리는 쪽으로만 ──')
const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'arch-baseline.json'), 'utf8'))
ok('기준선 파일에 규칙 1 이 있다', Number.isFinite(Number(base.screenFromCalls)))
// 올린 적이 있으면 **까닭이 적혀 있어야 한다**(세는 범위를 고친 경우뿐이다).
ok('올린 까닭이 적혀 있다', /세는 범위를 고친/.test(String(base.comment)))
ok('규칙 1 이 지금 기준선 안이다', !/FAIL 규칙 1/.test(OUT), OUT.split('\n').find(l => /규칙 1/.test(l)))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
