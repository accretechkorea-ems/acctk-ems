// 실주 사유 **강제 기준일** — 그 전 건은 건드리지 않는다 (2026-12-03).
//
//   node scripts/lost-enforce-check.js
//
// ── 왜 기준일인가 ──────────────────────────────────────────────────────────
//   docs/analytics-data-20261203.md 가 재어 본 것: `quotes.lost_reason_id` 가
//   **238건 중 2건(0.8%)**, `competitor` 는 **0%** 다. 실주 분석 탭 전체가 그 칸에
//   달려 있는데 안내만으로는 아무도 적지 않았다 — 그래서 **필수**로 바꾼다.
//
//   다만 옛 건까지 소급하면 사람이 수백 건을 한꺼번에 떠안고, 기억에 없는 건에 아무
//   사유나 고르게 된다(통계가 더 나빠진다). 기준일이 그 자리를 가른다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 기준일은 **2026-12-04 00:00 KST** 한 곳에만 적혀 있다.
//   ② 만료일이 기준일 **당일 포함** 이후면 강제 대상이다.
//   ③ 그 전에 만료된 건은 **대상이 아니다** — 날짜가 없거나 꼴이 틀려도 아니다.
//   ④ 옛 건을 **지금 실주로 바꾸면** 그때는 받는다(changingNow).
//
// ※ 열쇠 없이 서버 없이 돈다 — 순수 함수를 **실제로 돌린다**.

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

const P = load(path.join(ROOT, 'lib/lostReasonPolicy.ts'))
const R = load(path.join(ROOT, 'lib/lostReason.ts'))

console.log('── ① 기준일은 한 곳이다 ──')
eq('시각', P.ENFORCE_FROM, '2026-12-04T00:00:00+09:00')
eq('날짜', P.ENFORCE_FROM_DATE, '2026-12-04')
ok('옛 건을 세는 이름이 있다', String(P.OLD_PENDING_LABEL ?? '').length > 0)
eq('옛 건 이름', P.OLD_PENDING_LABEL, '사유 미입력(구)')
ok('왜 막히는지 한 줄로 말한다', /2026-12-04/.test(P.ENFORCE_NOTE) && /해당 없/.test(P.ENFORCE_NOTE))

console.log('\n── ② 만료일로 가른다 — 당일은 포함 ──')
ok('기준일 당일은 대상이다', P.enforcedDate('2026-12-04'))
ok('그 뒤도 대상이다', P.enforcedDate('2026-12-31') && P.enforcedDate('2027-01-01'))
ok('하루 전은 대상이 아니다', !P.enforcedDate('2026-12-03'))
ok('한참 전도 아니다', !P.enforcedDate('2026-08-19') && !P.enforcedDate('2024-03-21'))
// 시각이 붙어 와도 앞 열 글자만 본다(timestamptz 칸을 그대로 넘겨도 된다).
ok('시각이 붙어도 날짜만 본다',
  P.enforcedDate('2026-12-04T09:30:00+09:00') && !P.enforcedDate('2026-12-03T23:59:59+09:00'))
console.log('   — 모르는 값은 막지 않는다 —')
ok('빈 값', !P.enforcedDate(''))
ok('null·undefined', !P.enforcedDate(null) && !P.enforcedDate(undefined))
ok('꼴이 틀린 글자', !P.enforcedDate('2026-12') && !P.enforcedDate('내일') && !P.enforcedDate(' '))

console.log('\n── ③ 지금 실주로 바꾸는 것인가 ──')
ok('기준일 이후면 참', P.enforcedNow('2026-12-04T00:00:00+09:00'))
ok('그 뒤도 참', P.enforcedNow('2026-12-05T10:00:00+09:00'))
ok('1초 전은 거짓', !P.enforcedNow('2026-12-03T23:59:59+09:00'))
ok('모르는 값은 거짓', !P.enforcedNow('내일'))
/**
 * ⚠ **인수 없이 부르면 「지금」을 본다 — 그 값을 하네스가 못 박지 않는다.**
 *   기준일(2026-12-04)은 이 하네스를 쓴 날(2026-12-03)의 **다음 날**이다. 「참이어야
 *   한다」고 적으면 오늘은 실패하고 내일부터 통과한다 — 날짜가 지나가면 뒤집히는
 *   약속은 하네스에 둘 것이 아니다. 대신 **같은 뜻인지**만 본다.
 */
ok('인수 없이 부르면 지금을 본다', P.enforcedNow() === P.enforcedNow(Date.now()))
ok('지금과 기준일의 앞뒤가 한 가지로 정해진다',
  P.enforcedNow() === (Date.now() >= new Date(P.ENFORCE_FROM).getTime()))

console.log('\n── ④ 둘을 함께 보는 자리 ──')
const at = '2026-12-10T10:00:00+09:00'
ok('만료일이 기준일 뒤 → 대상',
  P.enforcedFor({ expiry: '2026-12-20' }, at))
ok('만료일이 전 → 대상 아님',
  !P.enforcedFor({ expiry: '2026-11-20' }, at))
/**
 * ⚠ 이것이 「옛 건을 지금 실주로 바꾸는」 경우다. 만료는 옛날이지만 **사람이 지금
 *   누르고 있으므로** 그때는 사유를 받는다 — 기억이 살아 있는 자리다.
 */
ok('옛 건이라도 지금 실주 처리면 대상',
  P.enforcedFor({ expiry: '2026-08-19', changingNow: true }, at))
ok('기준일 전에 실주 처리했다면 아니다',
  !P.enforcedFor({ expiry: '2026-08-19', changingNow: true }, '2026-11-30T10:00:00+09:00'))
ok('만료일도 없고 지금도 아니면 아니다',
  !P.enforcedFor({}, at))

console.log('\n── ⑤ 종전 규칙과 어긋나지 않는다 ──')
// 「사유 대기」 판정은 그대로다 — 기준일은 **막을지**만 정한다(세는 일은 종전 그대로).
ok('사유가 있으면 대기가 아니다', !R.isReasonPending({ lost_reason_id: 3 }))
ok('비었으면 대기다', R.isReasonPending({}))
ok('「유효기간 만료」는 사유가 아니다', R.isReasonPending({ fail_reason: R.NOT_A_REASON }))
ok('막는 까닭은 한 번에 하나다',
  R.lostBlockedReason({ label: '', note: '', competitor: '', lostAt: '2026-12-04' }, R.FALLBACK_REASONS)
  === '실주 사유를 고르세요')
// 머리글이 **뒤집힌 사실**을 적어 두었다 — 다음 사람이 「막지 않는다」만 읽고 되돌리지 않게.
ok('종전 방침이 뒤집혔음을 적어 두었다',
  /막는 쪽/.test(read('lib/lostReason.ts')) && /lostReasonPolicy/.test(read('lib/lostReason.ts')))
ok('기준일 글자는 정책 파일에만 있다',
  !/2026-12-04/.test(code('lib/lostReason.ts')))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
