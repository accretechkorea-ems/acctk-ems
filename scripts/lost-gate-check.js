// 홈 **만료 건 처리 창** — 기준일 뒤 건만, 사유 없이는 못 넘어간다 (2026-12-03).
//
//   node scripts/lost-gate-check.js
//
// ── 왜 ───────────────────────────────────────────────────────────────────────
//   docs/analytics-data-20261203.md: `quotes.lost_reason_id` 가 238건 중 **2건**,
//   `competitor` 는 **0%**. 목록에 「사유 대기」를 적어 두는 것으로는 아무도 적지 않았다.
//   그래서 홈을 덮는다 — 아침에 한 번 지나가는 자리다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 기준일 **전**에 만료된 건은 대상이 **아니다**(소급하지 않는다).
//   ② 미입력이 0 이면 창이 **뜨지 않는다**.
//   ③ 사유 없는 실주는 **저장되지 않는다** — 네 길이 함께 쓰는 창이 막는다.
//   ④ 연장은 **날짜와 사유 둘 다** 받는다.
//   ⑤ 자동 만료는 기준일 뒤 건을 **실패로 바꾸지 않는다**(「만료·사유 대기」로 둔다).
//   ⑥ 창은 Esc·바깥 클릭으로 닫히지 않고, 전부 처리하면 스스로 닫힌다.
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

const G = load(path.join(ROOT, 'lib/homeLostGate.ts'))
const L = load(path.join(ROOT, 'lib/lostReason.ts'))
const P = load(path.join(ROOT, 'lib/lostReasonPolicy.ts'))
const ROUTE = code('app/api/lost-gate/route.ts')
const AUTO = code('app/api/auto-fail/route.ts')
const MODAL = code('components/dashboard/LostGateModal.tsx')
const LOSTMODAL = code('components/forecast/LostModal.tsx')
const HOME = code('app/page.tsx')
const PIPE = code('app/pipeline/page.tsx')
const OPP = code('components/forecast/OpportunityCreateModal.tsx')

/** 표가 있는 DB — reason_id 가 실제로 붙어 있다. */
const REASONS = [
  { reason_id: 1, label: '가격', sort: 10, active: true, requires_note: false, requires_competitor: false },
  { reason_id: 4, label: '경쟁사', sort: 20, active: true, requires_note: false, requires_competitor: true },
  { reason_id: 8, label: '기타', sort: 80, active: true, requires_note: true, requires_competitor: false },
]
const TODAY = '2026-12-10'
const NOW = '2026-12-10T09:00:00+09:00'

console.log('── ① 기준일 전 건은 대상이 아니다 ──')
/**
 * ⚠ 이것이 이 회차의 가장 중요한 약속이다. 옛 건까지 소급하면 사람이 수백 건을 한꺼번에
 *   떠안고, 기억에 없는 건에 아무 사유나 고르게 된다 — 통계가 더 나빠진다.
 */
ok('견적 유효기간이 11월이면 대상 아님',
  !G.inGate({ kind: 'quote', expiry: '2026-11-20' }))
ok('포캐스트 마감이 8월이면 대상 아님',
  !G.inGate({ kind: 'opp', expiry: '2026-08-19' }))
ok('기준일 당일 만료는 대상', G.inGate({ kind: 'quote', expiry: '2026-12-04' }))
ok('그 뒤도 대상', G.inGate({ kind: 'opp', expiry: '2027-01-31' }))
// ⓒ(이미 실주인데 사유 없음)는 **실주한 날**로 가린다.
ok('옛날에 실주된 건은 대상 아님',
  !G.inGate({ kind: 'lost', expiry: '2026-12-20', lostAt: '2026-09-01' }))
ok('기준일 뒤 실주된 건은 대상',
  G.inGate({ kind: 'lost', expiry: '2026-09-01', lostAt: '2026-12-05' }))
ok('날짜를 모르면 대상 아님', !G.inGate({ kind: 'quote' }) && !G.inGate({ kind: 'lost' }))

console.log('\n── ② 미입력이 0 이면 창이 없다 ──')
eq('빈 목록은 빈 목록', G.mergeLinked([]), [])
ok('전부 처리됐나 — 빈 목록은 참이 아니다', !G.allDone(new Set(), []))
// 화면도 그렇게 그린다 — 줄이 0 이면 창을 만들지 않는다.
ok('홈이 줄 수를 보고 그린다', /gate\.rows\.length > 0 && \(/.test(HOME))
ok('홈이 그 훅을 쓴다', /const gate = useLostGate\(me\?\.engineer_id \?\? null\)/.test(HOME))
// 조회가 실패하면 **덮지 않는다** — 장애가 사람을 막지 않는다.
ok('조회 실패에 홈을 잠그지 않는다 (라우트)', /ok: true, rows: \[\], failed: true/.test(ROUTE))
ok('조회 실패에 홈을 잠그지 않는다 (훅)',
  /if \(!json\?\.ok \|\| json\.failed \|\| dead\) return/.test(code('hooks/dashboard/useLostGate.ts')))

console.log('\n── ③ 이어진 것은 한 줄 ──')
{
  const rows = [
    { kind: 'opp', opportunityId: 30, quoteId: null, title: '형상 측정기', expiry: '2026-12-10', engineerId: 4 },
    { kind: 'quote', opportunityId: 30, quoteId: 210, title: 'No.A', expiry: '2026-12-11', engineerId: 4 },
    { kind: 'quote', opportunityId: null, quoteId: 211, title: 'No.B', expiry: '2026-12-12', engineerId: 4 },
  ]
  const merged = G.mergeLinked(rows)
  eq('셋이 둘로 줄어든다', merged.length, 2)
  eq('남는 줄은 포캐스트 쪽', merged[0].kind, 'opp')
  eq('그 줄이 견적 번호를 함께 든다', merged[0].quoteId, 210)
  eq('이어지지 않은 견적은 그대로', merged[1].quoteId, 211)
  // 열쇠는 갈래·번호로 만든다 — 같은 줄이 두 번 세어지지 않는다.
  ok('열쇠가 겹치지 않는다', G.gateKey(merged[0]) !== G.gateKey(merged[1]))
}

console.log('\n── ④ 사유 없는 실주는 저장되지 않는다 ──')
const form = (over = {}) => ({ label: '', note: '', competitor: '', lostAt: '2026-12-10', ...over })
eq('고르지 않으면 막는다',
  G.gateBlockedReason({ what: 'lost', lost: form() }, REASONS, TODAY), '실주 사유를 고르세요')
eq('목록에 없는 글자도 막는다',
  G.gateBlockedReason({ what: 'lost', lost: form({ label: '그냥' }) }, REASONS, TODAY), '목록에 없는 사유입니다')
eq('「경쟁사」는 회사 이름을 받는다',
  G.gateBlockedReason({ what: 'lost', lost: form({ label: '경쟁사' }) }, REASONS, TODAY), '어느 경쟁사인지 적어주세요')
eq('「기타」는 설명을 받는다',
  G.gateBlockedReason({ what: 'lost', lost: form({ label: '기타' }) }, REASONS, TODAY), '「기타」는 설명을 적어주세요')
eq('다 채우면 통과',
  G.gateBlockedReason({ what: 'lost', lost: form({ label: '가격' }) }, REASONS, TODAY), null)

console.log('\n   — 공용 문턱(lostSaveBlocked) — 네 길이 함께 쓴다 —')
/**
 * ⚠ 실주를 적는 길 넷(칸반 실주·칸반 종료·견적 실패·상세 모달)은 저장을 **브라우저에서
 *   직접** 한다(supabase.from(...).update). 사이에 라우트가 없어 400 을 둘 자리가 없다 —
 *   그래서 그 넷이 함께 쓰는 **실주 창**이 문턱이다.
 */
eq('기준일 뒤 건 + 표 있음 + id 없음 → 막는다',
  L.lostSaveBlocked(form({ label: '없는사유' }), REASONS, { expiry: '2026-12-20' }, NOW),
  '목록에 없는 사유입니다')
eq('기준일 뒤 건 + 제대로 고름 → 통과',
  L.lostSaveBlocked(form({ label: '가격' }), REASONS, { expiry: '2026-12-20' }, NOW), null)
// 표가 아직 없는 DB(reason_id 가 모두 0)에서는 글자만으로 넘어간다 — 적용 전에 막지 않는다.
eq('표가 없으면 글자만으로 통과',
  L.lostSaveBlocked(form({ label: '가격' }), L.FALLBACK_REASONS, { expiry: '2026-12-20' }, NOW), null)
// 기준일 전에 실주 처리했다면(그때의 기록을 다시 돌려 보면) 막지 않는다.
eq('기준일 전 저장은 막지 않는다',
  L.lostSaveBlocked(form({ label: '가격' }), REASONS, { expiry: '2026-08-19', changingNow: true },
    '2026-11-30T10:00:00+09:00'), null)
eq('그때도 종전 규칙은 본다',
  L.lostSaveBlocked(form(), REASONS, { expiry: '2026-08-19', changingNow: true },
    '2026-11-30T10:00:00+09:00'), '실주 사유를 고르세요')

console.log('\n── ⑤ 연장은 날짜와 사유 둘 다 ──')
const ext = (over = {}) => ({ what: 'extend', until: '', note: '', ...over })
eq('날짜가 없으면 막는다', G.gateBlockedReason(ext(), REASONS, TODAY), '새 기한을 고르세요')
eq('꼴이 틀려도 막는다', G.gateBlockedReason(ext({ until: '2026-12' }), REASONS, TODAY), '새 기한을 고르세요')
eq('오늘이면 막는다', G.gateBlockedReason(ext({ until: TODAY, note: 'x' }), REASONS, TODAY), '새 기한은 오늘보다 뒤여야 합니다')
eq('어제면 막는다', G.gateBlockedReason(ext({ until: '2026-12-01', note: 'x' }), REASONS, TODAY), '새 기한은 오늘보다 뒤여야 합니다')
eq('사유가 없으면 막는다', G.gateBlockedReason(ext({ until: '2027-01-31' }), REASONS, TODAY), '연장 사유를 적어주세요')
eq('공백만이면 막는다', G.gateBlockedReason(ext({ until: '2027-01-31', note: '   ' }), REASONS, TODAY), '연장 사유를 적어주세요')
eq('둘 다 있으면 통과', G.gateBlockedReason(ext({ until: '2027-01-31', note: '예산 대기' }), REASONS, TODAY), null)
// 이미 실주된 줄(ⓒ)은 연장할 것이 없다.
ok('실주 줄에는 연장이 없다', !G.canExtend('lost') && G.canExtend('opp') && G.canExtend('quote'))

console.log('\n── ⑥ 자동 만료 — 기준일 뒤는 실패로 바꾸지 않는다 ──')
/**
 * ⚠ 전에는 유효기간이 지나면 모두 '실패' + '유효기간 만료' 였다. 그 글자는 **사유가
 *   아니다** — 그래서 실주 분석에 쓸 값이 하나도 쌓이지 않았다. 이제 기준일 뒤 건은
 *   '견적중' 으로 그대로 두고, 「유효기간 지남 + 견적중」이 「만료·사유 대기」가 된다.
 *   **새 상태값을 만들지 않았다**(status CHECK 를 건드리지 않는 길이다).
 */
ok('기준일로 가른다', /enforcedDate\(quoteExpiryOf\(q\)\)/.test(AUTO))
ok('기준일 뒤는 바꾸지 않는다', /const ids = expired\.filter\(q => !enforcedDate\(quoteExpiryOf\(q\)\)\)/.test(AUTO))
ok('그 수를 로그에 남긴다', /사유 대기로 둔다/.test(read('app/api/auto-fail/route.ts')))
ok('새 상태값을 만들지 않았다',
  !/만료·사유 대기/.test(code('lib/quoteStatus.ts')) && !/만료.?사유/.test(code('app/api/auto-fail/route.ts')))
// 그 줄은 모달의 ⓑ 가 받는다 — 「견적중 + 유효기간 지남」.
ok('모달이 그 줄을 받는다', /row\.status === PENDING_STATUS && expired/.test(ROUTE))

console.log('\n── ⑦ 창은 닫히지 않는다 ──')
ok('Esc·바깥 클릭이 막힌다', /closeOn="none"/.test(MODAL))
ok('✕ 도 없다', /closeX=\{false\}/.test(MODAL))
ok('안내 층에 선다', /zIndex: Z\.notice/.test(MODAL))
ok('전부 처리되면 닫는다', /if \(allDone\(next, rows\)\) onClosed\(\)/.test(MODAL))
ok('하단에 남은 수를 적는다', /remainLabel\(done\.size, rows\.length\)/.test(MODAL))
ok('처리한 줄은 흐려지고 ✓ 가 선다', /opacity: finished \? 0\.55 : 1/.test(MODAL))
eq('남은 수 글자', G.remainLabel(3, 10), '남은 7 / 10')
eq('다 하면 0', G.remainLabel(10, 10), '남은 0 / 10')
ok('왜 막히는지 적는다', /ENFORCE_NOTE/.test(MODAL))

console.log('\n── ⑧ 라우트가 다시 본다 ──')
ok('내 담당만 센다', /\.eq\('engineer_id', engineerId\)/.test(ROUTE))
ok('저장도 내 건만', /\.eq\('engineer_id', me\)/.test(ROUTE))
ok('판정을 서버가 다시 한다', /gateBlockedReason\(answer, reasons, today\)/.test(ROUTE))
ok('사유 id 가 안 붙으면 400', /return bad\(REASON_REQUIRED\)/.test(ROUTE))
ok('기준일 뒤인지 본다', /enforcedNow\(\)/.test(ROUTE))
ok('연장은 이력에 한 줄 남긴다', /기한 연장 → \$\{until\}/.test(read('app/api/lost-gate/route.ts')))
ok('기록이 일을 막지 않는다', /단계 이력을 남기지 못했다/.test(read('app/api/lost-gate/route.ts')))
// 칸이 아직 없는 DB 에서도 돈다.
ok('사유 칸 폴백이 있다', /missingColumn\(error\)/.test(ROUTE))

console.log('\n── ⑨ 실주 창이 문턱이다 ──')
ok('창이 공용 문턱을 쓴다', /lostSaveBlocked\(form, reasons, \{ expiry/.test(LOSTMODAL))
ok('옛 함수를 직접 쓰지 않는다', !/lostBlockedReason\(form, reasons\)/.test(LOSTMODAL))
ok('칸반이 만료일을 넘긴다', /expiry=\{lostTarget\.opp\.expected_close \?\? null\}/.test(PIPE))
eq('막는 말', P.REASON_REQUIRED, '실주 사유를 먼저 골라 주세요')

console.log('\n── ⑩ 입력률 — 경고만, 막지 않는다 ──')
/**
 * ⚠ **견적 쪽은 이미 막혀 있다.** app/quote/page.tsx 의 `inputsLocked` 가 분류·양식을
 *   고르기 전에는 그 아래 입력을 전부 잠근다 — 그래서 더 약한 경고를 덧붙이지 않았다
 *   (64%·61% 가 비어 있는 것은 그 문턱이 생기기 **전**에 쓴 옛 견적들이다).
 */
ok('견적은 분류·양식을 고르기 전에 잠긴다',
  /const inputsLocked = categoryMissing \|\| formMissing/.test(code('app/quote/page.tsx')))
ok('그 둘을 확정에서도 본다',
  /category: categoryMissing \? '견적 분류를 선택해주세요' : null/.test(code('app/quote/page.tsx')))
// 포캐스트의 사업 칸은 **경고만** 한다 — 짐작으로 채우는 자리라 막으면 아무거나 고른다.
eq('사업 경고 글자', load(path.join(ROOT, 'lib/opportunityCreate.ts')).BUSINESS_HINT,
  '사업(20/80)을 고르지 않았습니다 — 분석에서 빠집니다')
ok('창이 그 말을 띄운다',
  /const bizWarning = business\.trim\(\) === '' \? BUSINESS_HINT : null/.test(OPP))
ok('경고는 바닥줄에 선다', /\{bizWarning\}/.test(OPP))
// ⚠ **막지 않는다** — 저장 단추는 busy 만 본다.
ok('사업이 비어도 저장은 막히지 않는다',
  !/blocked[\s\S]{0,40}business/.test(OPP) && /disabled=\{busy\}/.test(OPP))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
