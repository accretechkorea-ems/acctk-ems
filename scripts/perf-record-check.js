// **마지막으로 잰 수치가 나빠지지 않았나** (2026-12-04, 3절 3-8).
//
//   node scripts/perf-record-check.js            천장과 견준다
//   node scripts/perf-record-check.js --list      구간을 전부 적는다
//
// ── 이 하네스가 보는 것과 **보지 못하는 것** ────────────────────────────────
//   ⚠ 이것은 **지금 느린지**를 재지 않는다. `npm run perf` 가 **적어 둔 수치**를 읽는다.
//     재는 일은 브라우저·로그인·운영 자료가 필요하고, 하네스는 열쇠 없이 서버 없이 돌아야 한다.
//     그래서 나누었다 — **재는 것은 사람이**, **나빠졌나 보는 것은 기계가**.
//   그 말은, 이 하네스가 통과한다고 지금 빠른 것이 아니라는 뜻이다.
//   **잰 날이 오래되면 그것부터 말한다**(아래 ④).
//
// ── 왜 생겼나 ───────────────────────────────────────────────────────────────
//   1부는 「성능은 손대지 못했다. ⚠ 그 전에 무엇이 느린지 **재는 일이 없다**」라고 적었다.
//   **그 말이 틀렸다.** 재는 틀이 이미 있었다 — `npm run perf`(Playwright, 화면 21개 +
//   탭·모달, 읽기 전용·safeClick). 없던 것은 틀이 아니라 **최근 수치**였다:
//   마지막 기록이 2026-10-23 이었다(여섯 주 전). 그래서 이 밤에 다시 쟀고,
//   그 수치가 되돌아가지 않게 여기에 천장을 적는다.
//
// ※ 열쇠 없이 서버 없이 돈다 — docs/perf/*.json 을 읽는다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
const ROOT = path.join(__dirname, '..')
const PERF_DIR = path.join(ROOT, 'docs', 'perf')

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

// ── 가장 최근의 **전체** 기록 ──────────────────────────────────────────────
// `-only-`·`-login` 은 일부만 돈 것이다 — 천장을 그것으로 재면 안 돈 화면이 빠진다.
const files = fs.existsSync(PERF_DIR)
  ? fs.readdirSync(PERF_DIR).filter(f => /^\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(f)).sort()
  : []
if (files.length === 0) {
  console.log('FAIL 전체 기록이 하나도 없다 — `npm run perf` 를 한 번 돌려라')
  process.exit(1)
}
const newest = files[files.length - 1]
const run = JSON.parse(fs.readFileSync(path.join(PERF_DIR, newest), 'utf8'))

/** 한 화면의 구간들(화면 열기 · 탭 · 모달)을 한 줄씩 펴 놓는다. */
const segs = []
for (const r of run.results ?? []) {
  for (const s of [r.main, ...(r.tabs ?? []), ...(r.modals ?? [])]) {
    if (!s) continue
    segs.push({
      label: `${r.label} / ${s.label ?? '?'}`,
      ok: s.ok === true,
      // 까닭은 **note** 에 적힌다(`why` 는 measure.ts 안의 이름이다 — 여기서 한 번 틀렸다).
      why: s.note ?? s.why ?? '',
      net: Number(s.networkMs ?? 0),
      dups: (s.dups ?? []).length,
      serial: Number(s.serial ?? 0),
      js: Number(s.jsKB ?? 0),
    })
  }
}

console.log(`── ${newest} · ${run.meta?.when ?? '?'} · 구간 ${segs.length}개 ──`)
if (process.argv.includes('--list')) {
  for (const s of segs) {
    console.log(`  ${s.ok ? ' ' : '!'} ${String(s.net).padStart(5)}ms  js ${String(s.js).padStart(4)}KB  직렬 ${s.serial}  ${s.label}${s.ok ? '' : `  (${s.why})`}`)
  }
}

console.log('\n── ① 중복 조회는 **0** 이다 ──')
// 같은 조회를 두 번 쏘는 것은 느린 것보다 **고치기 쉬운** 종류다. 지금 0 이니 0 으로 지킨다.
{
  const guilty = segs.filter(s => s.dups > 0).map(s => `${s.label} ${s.dups}`)
  eq('어느 구간에도 중복이 없다', guilty, [])
}

console.log('\n── ② 네트워크 완료 · 새 JS 는 늘지 않는다 ──')
/**
 * 천장. **지금 잰 수치보다 조금 위**에 둔다 — 같은 화면도 돌릴 때마다 흔들리기 때문이다
 * (운영 자료를 보는 실측이라 서버 사정이 섞인다). 줄였으면 같이 내린다.
 */
const NET_CEILING = 1400     // 2026-12-04 최대 1,082ms(쇼룸)
const JS_CEILING = 600       // 2026-12-04 최대 551KB(견적서 — @react-pdf 는 **이미** 떼어 두었다)
const SERIAL_CEILING = 6     // 2026-12-04 최대 5(활동 현황)
for (const [what, key, cap, unit] of [
  ['네트워크 완료', 'net', NET_CEILING, 'ms'],
  ['새 JS', 'js', JS_CEILING, 'KB'],
  ['직렬(앞 요청이 끝난 뒤 시작)', 'serial', SERIAL_CEILING, '개'],
]) {
  const over = segs.filter(s => s[key] > cap).map(s => `${s.label} ${s[key]}${unit}`)
  const worst = segs.reduce((m, s) => (s[key] > m[key] ? s : m), segs[0])
  ok(`${what} ${cap}${unit} 이하 — 지금 최대 ${worst[key]}${unit}(${worst.label})`, over.length === 0,
    `넘은 것: ${over.join(' · ')}`)
}

console.log('\n── ③ 못 들어간 구간 ──')
/**
 * ⚠ 0 으로 둘 수 없다. 2026-12-04 기록에서 셋이 못 들어갔고, **그중 둘은 자료·권한 문제**다 —
 *   「내 실적」 카드는 `me && inSalesStats(me)` 일 때만 그려지고, `/sales` 의 담당자 카드는
 *   `getViewScope(currentEngineer) !== 'self'` 일 때만 그려진다. E2E 계정이 그 조건에
 *   들지 않으면 **누를 것이 화면에 없다** — 코드가 깨진 것이 아니다.
 *   (2026-10-23 기록에서는 둘 다 들어갔다. 그 사이에 계정 쪽이 바뀐 듯한데, 권한·자료는
 *    이 밤에 손대지 않는다 — docs/night-20261203.md 에 「Kevin 이 눈으로 볼 것」으로 적었다.)
 * 셋째는 고객사 상세다(목록 첫 줄 누르기).
 */
const MAX_UNREACHED = 3
{
  const bad = segs.filter(s => !s.ok)
  console.log(`       못 들어간 것 ${bad.length}개`)
  for (const s of bad) console.log(`         ${s.label} — ${s.why}`)
  ok(`못 들어간 구간이 ${MAX_UNREACHED}개 이하다`, bad.length <= MAX_UNREACHED,
    '재는 자가 또 깨졌다 — 화면이 아니라 scripts/perf/screens.ts 를 먼저 보라')
}

console.log('\n── ④ **잰 날**이 너무 오래되지 않았나 ──')
// 수치가 좋아도 **여섯 주 전 수치**라면 아무것도 지켜 주지 않는다. 그 일이 실제로 있었다.
{
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(newest)
  const when = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  // ⚠ 파일 이름의 날짜는 **그 날 0시(UTC)** 로 읽힌다. KST 로 그 날 아침에 돌리면
  //   Date.now() 가 그보다 **앞**이라 음수가 나왔다(처음 돌릴 때 「-1일 전」이 찍혔다).
  const days = Math.max(0, Math.floor((Date.now() - when) / 86400000))
  const MAX_DAYS = 90
  console.log(`       마지막 전체 실측 ${days}일 전 (${newest})`)
  ok(`${MAX_DAYS}일 안에 잰 수치다`, days <= MAX_DAYS,
    'PERF_URL=http://localhost:<포트> npm run perf — 운영과 같은 next start 로 돌려라')
}

console.log('\n── ⑤ 재는 자 자체가 성해야 한다 ──')
{
  const screens = fs.readFileSync(path.join(ROOT, 'scripts/perf/screens.ts'), 'utf8')
  // 2026-12-02 에 그 머리줄이 바뀌어 모달 둘이 「열리지 않음」으로 적혔다. 다시는 그 글자를 안 쓴다.
  ok('없어진 글자(「월별 실적」)를 더 이상 기다리지 않는다', !/expect: '월별 실적'/.test(screens),
    'components/sales/EngineerChartModal.tsx 의 머리줄은 `{spanTitle(span)} 실적` 이다')
  // 기다리는 글자는 **화면에 정말 있는** 글자여야 한다 — 「목표 수주」는 기간을 어떻게 골라도 있다.
  ok('기다리는 글자가 화면에 있다',
    /목표 수주/.test(fs.readFileSync(path.join(ROOT, 'components/sales/EngineerChartModal.tsx'), 'utf8')))
  ok('재는 틀은 읽기 전용이다(금지어를 지난다)', /safeClick/.test(fs.readFileSync(path.join(ROOT, 'scripts/perf/measure.ts'), 'utf8')))
}

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
