// 하네스 전부 돌리기 — `npm test` 가 부르는 러너.
//
//   node scripts/run-checks.js            전부
//   node scripts/run-checks.js quote      이름에 'quote' 가 든 것만
//
// 목록을 손으로 적지 않는다 — `scripts/*-check.js` 를 찾아서 **이름순**으로 돌린다.
// 하네스를 새로 더하면 파일만 두면 되고, 여기를 고칠 일은 없다.
//
// 왜 이름이 `-check.js` 로 끝나는 것만인가 — scripts/ 에는 한 번 쓰는 도구
// (reset-passwords·gen-service-report-template)와 **키가 필요한 측정 도구**(perf/*)도 있다.
// 그것들은 CI 에서 돌려서는 안 된다(운영 DB·Auth 에 붙는다). 하네스는 순수 함수만
// 시험하므로 Supabase 키 없이 어디서나 돈다 — 그 선을 파일 이름으로 지킨다.
//
// 그러므로 **이름이 곧 약속이다.** 하네스가 아닌 도구에는 `-check.js` 를 붙이지 마라
// (경고 기준선 검사를 lint-baseline.js 라 부르는 이유다 — 처음에 lint-check.js 로 두었더니
//  여기에 끌려 들어와 npm test 가 eslint 를 30초 더 돌렸다).
//
// 하나라도 실패하면 **끝까지 돌린 뒤** 종료 코드 1 로 끝낸다(한 번에 다 보이게).
//
// ── 무엇을 찍나 (2026-12-04) ───────────────────────────────────────────────
//   하나 돌 때마다 **그 자리에서 한 줄**을 적는다 — 이름 · 결과 · 초.
//
//     통과   device-install-check.js      0.4초
//     건너뜀 something-check.js           0.1초  (까닭)
//     실패   arch-check.js                0.3초  (종료 코드 1)
//
//   까닭 — GitHub Actions 가 죽었는데 로그를 못 받으면 **어디서 죽었는지조차** 알 수
//   없었다. 하네스가 찍는 OK/FAIL 줄은 그대로 보여 주고(아래 `.stdout` 을 그대로
//   흘린다), 그 아래에 한 줄 요약을 붙인다. 끝에 전체 요약을 다시 적는다.
//
// ── 「건너뜀」 — CI 에서 못 도는 전제가 있는 하네스 ─────────────────────────
//   원칙은 그대로다: 하네스는 **열쇠도 서버도 브라우저도 없이** 돈다. 그래도 그런
//   전제가 꼭 필요한 검사를 두어야 한다면, CI 에서 **죽지 말고 건너뛴다** —
//
//     if (process.env.CI) {
//       console.log('건너뜀: 띄워 둔 서버(3100)가 있어야 잰다 — CI 에서는 돌지 않는다')
//       process.exit(0)
//     }
//
//   종료 코드는 **0** 이고(실패가 아니다), 러너는 그 `건너뜀:` 줄을 보고 결과를
//   「건너뜀」으로 적는다. Secrets 를 Actions 에 올려서 푸는 길은 **쓰지 않는다**.
//
//   ⚠ 2026-12-04 현재 **건너뛰는 하네스는 하나도 없다.** Actions 가 죽은 까닭은
//     전제가 아니라 **줄끝**이었다(CRLF 인 파일에서 주석이 걷히지 않아 규칙 4 가
//     여기서는 3, 리눅스에서는 6 이었다 — arch-baseline.json 의 ⚠⚠⚠⚠ 참고).
//     그러니 이 길은 **아직 아무도 쓰지 않는 비상구**다. 쓰기 전에 「정말 CI 에서
//     돌 수 없는가」를 먼저 의심해라 — 거의 언제나 돌 수 있다.

// eslint 의 no-require-imports 는 맨 require() 를 센다. 이 파일은 node 로 직접 돌리는
// CJS 스크립트라 모듈을 그렇게 불러올 수밖에 없다 — 하네스(scripts/*-check.js)와 같이
// 한 번만 묶어 두고 그것만 쓴다.
const load = module.require.bind(module)
const { spawnSync } = load('child_process')
const { readdirSync } = load('fs')
const { join } = load('path')

const DIR = join(__dirname)
const filter = (process.argv[2] ?? '').toLowerCase()

const files = readdirSync(DIR)
  .filter(f => f.endsWith('-check.js'))
  .filter(f => !filter || f.toLowerCase().includes(filter))
  .sort()

if (files.length === 0) {
  console.error(filter ? `scripts/*-check.js 중 '${filter}' 에 맞는 것이 없다` : 'scripts/*-check.js 가 하나도 없다')
  process.exit(1)
}

const pad = (s, n) => String(s).padEnd(n)
const secs = ms => `${(ms / 1000).toFixed(1)}초`
const results = []
const t0 = Date.now()

for (const f of files) {
  const started = Date.now()
  /**
   * 출력을 **받아서 그대로 흘린다**(stdio: 'inherit' 이 아니다).
   * 하네스가 찍는 OK/FAIL 줄은 그대로 보여야 하고, 러너는 그 안의 `건너뜀:` 을
   * 읽어야 하므로 둘 다 하려면 받아서 다시 찍는 수밖에 없다.
   */
  const r = spawnSync(process.execPath, [join(DIR, f)], { encoding: 'utf8', maxBuffer: 1 << 26 })
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`
  process.stdout.write(out)

  const skipped = r.status === 0 && /^건너뜀:/m.test(out)
  const why = skipped ? (/^건너뜀:\s*(.*)$/m.exec(out)?.[1] ?? '').trim() : ''
  const state = r.status !== 0 ? '실패' : skipped ? '건너뜀' : '통과'
  const ms = Date.now() - started
  results.push({ f, state, ms, status: r.status, why })

  const tail = state === '실패' ? `  (종료 코드 ${r.status})` : why ? `  (${why})` : ''
  console.log(`\n${pad(state, 4)}  ${pad(f, 34)} ${secs(ms).padStart(7)}${tail}\n`)
}

console.log('─'.repeat(60))
for (const r of results) {
  const tail = r.state === '실패' ? `  (종료 코드 ${r.status})` : r.why ? `  (${r.why})` : ''
  console.log(`${pad(r.state, 4)}  ${pad(r.f, 34)} ${secs(r.ms).padStart(7)}${tail}`)
}
const bad = results.filter(r => r.state === '실패')
const skip = results.filter(r => r.state === '건너뜀')
console.log('─'.repeat(60))
console.log(
  `하네스 ${results.length}개 · 통과 ${results.length - bad.length - skip.length}`
  + ` · 건너뜀 ${skip.length} · 실패 ${bad.length} · ${secs(Date.now() - t0)}`,
)
if (bad.length) {
  console.error(`\n실패: ${bad.map(r => r.f).join(', ')}`)
  process.exit(1)
}
