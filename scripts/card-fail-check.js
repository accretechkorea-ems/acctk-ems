// 명함 묶음 — **읽지 못한 면은 승인이 아니다** (2026-12-03, 255쪽 실측).
//
//   node scripts/card-fail-check.js
//
// ── 무엇이 일어났나 ────────────────────────────────────────────────────────
//   255쪽 PDF 를 읽었더니 100쪽 즈음부터 「읽지 못함」이 수십 장 이어지고, 그 줄들이
//   사람이 누른 적 없는데 **상태가 「승인」**이었다(승인 168 · 대기 46).
//
//   원인은 둘이 겹쳤다 —
//     ① **비용 턱.** 어제(12-02) 넣은 턱이 「사람당 시간당 60번」이었는데, 화면은
//        `FACES_PER_REQUEST = 1` 로 **쪽마다 한 번** 부른다. 255쪽이면 255번이라
//        61번째부터 전부 429 였다(그 주석은 「묶음마다 한 번」이라 적고 있었다 — 틀렸다).
//     ② **상태 판정의 폴백.** 검토 화면의 사다리 끝이 `: 'approved'` 였다. 읽기 실패의
//        까닭(api·parse·rate…)은 그 사다리에 없으므로 **읽지도 못한 면이 전부 승인**이 됐다.
//
//   ⚠ 빈 면이 **실제로 담기지는 않았다** — 실패한 쪽에는 draft 줄이 아예 없어
//     approve_all 이 집을 것이 없다. 거짓말을 한 것은 **숫자와 상태**다(그리고 그 때문에
//     사람이 「등록 (승인 168건)」을 믿고 눌렀다).
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 읽기 실패는 **절대 승인이 되지 않는다.** 모르는 까닭도 실패다(폴백을 뒤집었다).
//   ② 실패는 따로 세고(하단 「실패 N」), 까닭과 **할 일**을 말한다.
//   ③ 429 는 **기다렸다 다시** 보낸다(최대 3번). 그래도 안 되면 「다시 읽기」가 있다.
//   ④ 승인은 **되돌릴 수 있다**(승인 취소 · 전부 취소).
//   ⑤ 턱은 남기되 **500쪽 한 벌이 닿지 않는 값**이다.
//
// ※ 이 파일은 **열쇠 없이** 돈다 — 글자와 순수 함수만 본다.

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

const V = load(path.join(ROOT, 'lib/cardReview.ts'))
const B = load(path.join(ROOT, 'lib/businessCardBulk.ts'))
const RD = load(path.join(ROOT, 'lib/cardBulkRead.ts'))
const RL = load(path.join(ROOT, 'lib/rateLimit.ts'))
const PAGE = code('app/cards/import/page.tsx')
const OCR = code('app/api/cards/ocr-bulk/route.ts')
const IMP = code('app/api/cards/import/route.ts')

console.log('── ① 읽기 실패는 승인이 아니다 ──')
/**
 * ⚠ **이 표가 이 파일의 핵심이다.** 판정을 순수 함수로 꺼냈으므로 **실제로 돌려** 본다.
 *   사다리의 끝이 'approved' 였던 그 자리를 모든 까닭으로 훑는다.
 */
{
  const st = (reason, extra = {}) => V.stateForPage({
    read: true, hasDraft: false, merged: false, reason, ...extra,
  })
  // 읽기 실패 — 전부 'failed' 여야 한다. 하나라도 'approved' 면 그 버그가 돌아온 것이다.
  for (const r of ['api', 'parse', 'rate', 'too_many', 'too_big', 'bad_type', 'no_key', 'no_file', 'save', 'schema']) {
    eq(`${r} → 실패`, st(r), 'failed')
  }
  // 아는 까닭 — 종전 그대로다.
  eq('dup → 중복', st('dup'), 'dup')
  eq('empty → 빈 면', st('empty'), 'empty')
  eq('no_person → 없음', st('no_person'), 'none')
  eq('orphan_back → 없음', st('orphan_back'), 'none')
  // 승인은 **까닭이 아예 없을 때만**이다(승인하면 draft 에서 빠진다).
  eq('까닭이 없으면 승인', st(null), 'approved')
  eq('빈 글자도 승인', st(''), 'approved')
  // ⚠ **모르는 까닭은 실패**다 — 새 까닭이 생겨도 승인으로 새지 않는다.
  eq('모르는 까닭은 실패', st('뭔가_새로_생긴_까닭'), 'failed')
  // 앞단 — 읽는 중·대기·합침.
  eq('아직 안 읽었으면 읽는 중', V.stateForPage({ read: false, hasDraft: false, merged: false, reason: null }), 'reading')
  eq('대기 줄이 있으면 대기', V.stateForPage({ read: true, hasDraft: true, merged: false, reason: null }), 'wait')
  eq('합쳐졌으면 합침', V.stateForPage({ read: true, hasDraft: false, merged: true, reason: null }), 'merged')
  // 대기가 **먼저**다 — 담긴 줄은 까닭이 있어도 대기다(예: 뒷면 합침 뒤 그 줄).
  eq('대기가 까닭보다 먼저', V.stateForPage({ read: true, hasDraft: true, merged: false, reason: 'api' }), 'wait')
}
ok('화면이 그 함수로 판정한다', /const state: RowState = stateForPage\(\{/.test(PAGE))
ok("폴백 'approved' 가 사라졌다", !/: 'approved'\s*$/m.test(PAGE),
  '사다리 끝의 그 한 줄이 이번 버그였다')
eq('실패 까닭 묶음', [...V.FAIL_REASONS], [
  'no_key', 'no_file', 'too_big', 'bad_type', 'parse', 'api', 'save', 'schema', 'rate', 'too_many',
  // 2026-12-03 — 등록자·사업부를 정하지 못했다. 조용히 「계측」으로 떨어뜨리던
  //   자리를 400 으로 바꿨다(lib/cardRegistrar.ts).
  'registrar',
])
ok('그 까닭들이 BulkReason 에 다 있다',
  V.FAIL_REASONS.every(r => typeof B.BULK_REASON_LABEL[r] === 'string' && B.BULK_REASON_LABEL[r].length > 0),
  "라우트가 돌려주는 'rate'·'too_many' 가 타입에 없어 글자도 없었다")

console.log('\n── ② 실패는 따로 세고, 할 일을 말한다 ──')
eq('뱃지 글자', V.REVIEW_LABEL.failed, '실패')
{
  const t = V.tallyOf(['approved', 'wait', 'failed', 'failed', 'skipped', 'none'])
  eq('실패를 따로 센다', t.failed, 2)
  eq('실패가 승인에 들지 않는다', t.approved, 1)
  ok('하단에 실패가 선다', V.tallyLabel(t).includes('실패 2'))
  // 평소(실패 0)에는 적지 않는다 — 없는 칸을 보여 주지 않는다.
  ok('실패 0 이면 적지 않는다', !V.tallyLabel(V.tallyOf(['approved'])).includes('실패'))
}
eq('좌 목록은 까닭까지', V.rowLabel({ state: 'failed', failReason: '요청이 몰렸습니다' }),
  '읽지 못함 — 요청이 몰렸습니다')
eq('까닭을 모르면 한 글자', V.rowLabel({ state: 'failed' }), '읽지 못함')
// 사람이 **무엇을 해야 하나** — 까닭마다 한 마디.
ok('요청 한도', V.failHint('rate').includes('요청 한도') && V.failHint('rate').includes('다시 읽기'))
ok('너무 큼', V.failHint('too_big').includes('너무 큽니다'))
ok('읽기 오류', V.failHint('api').includes('읽기 오류'))
ok('글자를 못 읽음', V.failHint('parse').includes('글자를 읽지 못했습니다'))
ok('모르는 까닭에도 한 마디', V.failHint('zzz').includes('읽지 못했습니다'))
ok('우측 패널이 그 한 마디를 띄운다', /\{failHint\(cur\.reason\)\}/.test(PAGE))
ok('줄이 까닭을 들고 다닌다', /reason: string \| null/.test(PAGE))

console.log('\n── ③ 등록 대상에서 빠진다 ──')
/**
 * 실패 줄은 **담긴 적이 없다**(draft 가 없다). 그래도 코드로 못 박아 둔다 —
 * 「승인 전부」와 「등록」이 보는 묶음에 실패가 섞이지 않는지.
 */
// 2026-12-03 — `&& r.cardId` 가 **빠졌다**. 그 조건이 draft 줄 없는 대기를 조용히
//   빼먹었다(「사람 있음으로 바꾸기」·「합침 풀기」로 올라온 면 — 400쪽에서 4건).
//   그 면은 이제 승인할 때 제 줄을 먼저 세운다(makeDraft).
ok("전부 승인은 'wait' 만 고른다",
  /r\.state === 'wait' && r\.mergedIntoPage == null && \(pick == null/.test(PAGE)
  && !/r\.mergedIntoPage == null && r\.cardId\)/.test(PAGE))
ok('승인 단추는 대기에서만 눌린다', /disabled=\{busy \|\| cur\?\.state !== 'wait'\} onClick=\{\(\) => void approve\(\)\}/.test(PAGE))
ok("승인 함수도 대기만 받는다", /if \(!row \|\| row\.state !== 'wait' \|\| busy\) return/.test(PAGE))
ok('라우트의 전부 승인은 draft 만 본다', /\.eq\('status', STATUS_DRAFT\)/.test(IMP))
// 실패 줄도 **버릴 수 있다** — 묶음에서 빼고 싶을 수 있다.
ok('실패도 버릴 수 있다', V.canDiscard('failed', false))
ok('실패는 승인 상태로 갈 수 없다', !V.canMakePerson('failed'))

console.log('\n── ④ 429 는 기다렸다 다시 (백오프) ──')
/**
 * 2026-12-03 2차 — **사다리를 길게 바꿨다.** 429 는 우리 비용 턱만의 일이 아니고
 *   조직 속도 한도(분당 입력 토큰 2,000,000)에 닿아도 온다. 1·2·4초 세 번으로는
 *   모자라 읽히지 않은 쪽을 사람이 손으로 찾아 눌러야 했다.
 *   자세한 것은 scripts/card-ocr-rate-check.js · docs/card-ocr-throughput.md.
 */
eq('열 번까지', RD.RATE_RETRIES, 10)
eq('2·4·8·16·30초', [...RD.RATE_BACKOFF_MS], [2000, 4000, 8000, 16000, 30000])
eq('한 쪽에 누적 3분까지', RD.RATE_WAIT_BUDGET_MS, 180000)
ok('429 면 기다린다', RD.shouldWaitAndRetry({ status: 429 }))
ok("까닭이 rate 여도 기다린다", RD.shouldWaitAndRetry({ reason: 'rate' }))
ok('그 밖은 기다리지 않는다',
  !RD.shouldWaitAndRetry({ status: 500 }) && !RD.shouldWaitAndRetry({ reason: 'api' })
  && !RD.shouldWaitAndRetry({}))
eq('첫 번째 기다림', RD.waitMsFor(1), 2000)
eq('두 번째', RD.waitMsFor(2), 4000)
eq('세 번째', RD.waitMsFor(3), 8000)
eq('서버가 말해 주면 그것', RD.waitMsFor(1, 7), 7000)
eq('터무니없이 길면 천장', RD.waitMsFor(1, 9999), RD.RATE_WAIT_MAX_MS)
// 횟수와 누적 시간을 **함께** 보는 자리가 nextWait 다(둘 중 하나라도 넘으면 끝).
ok('읽기 루프가 그 길을 쓴다',
  /shouldWaitAndRetry\(\{ status: res\.status, reason: json\?\.reason \}\)/.test(code('lib/cardBulkRead.ts'))
  && /nextWait\(\{ waited, spentMs, retryAfterSec: told \}\)/.test(code('lib/cardBulkRead.ts')))
ok('기다린 바퀴는 실패로 세지 않는다', /attempt -= 1/.test(code('lib/cardBulkRead.ts')))

console.log('\n── ⑤ 다시 읽기 · 승인 취소 ──')
eq('단추 글자', [V.RETRY_ONE_LABEL, V.UNAPPROVE_LABEL, V.UNAPPROVE_ALL_LABEL, V.NEXT_ONLY_LABEL],
  ['다시 읽기', '승인 취소', '승인 전부 취소', '다음'])
eq('하단 글자', V.retryAllLabel(12), '실패 12건 다시 읽기')
ok('물어보는 말', V.unapproveAllQuestion(168).includes('168건') && V.unapproveAllQuestion(168).includes('명함첩에서 빠집니다'))
ok('그 줄만 다시 읽는다', /const retryOne = useCallback/.test(PAGE) && /retryPages\(\[row\.page\]\)/.test(PAGE))
ok('실패 전부 다시 읽는다', /const retryAllFailed = useCallback/.test(PAGE)
  && /rows\.filter\(r => r\.state === 'failed'\)\.map\(r => r\.page\)/.test(PAGE))
ok('다시 읽으면 그 쪽을 안 읽은 것으로', /markPageUnread\(pg\)/.test(PAGE)
  && /export function markPageUnread/.test(code('lib/cardImportSession.ts')))
ok('쪽을 뽑을 법이 없으면 알려 준다', /toast\.error\(LOST_SOURCE_NOTE\)/.test(PAGE))
ok('승인 취소가 있다', /action: 'unapprove'/.test(PAGE) && /action === 'unapprove'/.test(IMP))
ok('전부 취소도 있다', /action: 'unapprove_all'/.test(PAGE) && /action === 'unapprove_all'/.test(IMP))
ok('한 번 묻는다', /unapproveAllQuestion\(tally\.approved\)/.test(PAGE) && /variant: 'danger'/.test(PAGE))
// 서버 — **내 묶음의 승인된 줄만** 되돌린다.
ok('내 묶음만 되돌린다',
  /\.eq\('import_batch_id', batchId\)[\s\S]{0,200}\.eq\('engineer_id', caller\.engineer_id\)[\s\S]{0,120}\.eq\('status', STATUS_ACTIVE\)/.test(IMP))
ok('값은 그대로 둔다(status 만 바꾼다)', /\.update\(\{ status: STATUS_DRAFT \}\)/.test(IMP))
ok('승인한 면은 값이 보인다(읽기 전용)', /function LockedFields/.test(PAGE) && /readOnly tabIndex=\{-1\}/.test(PAGE))
// 2026-12-03 V3 — 버림 면도 **띠 + 읽기 전용 칸**이다(흐리기는 0.6).
ok('버린 면도 값이 보인다', /cur\.state === 'skipped'/.test(PAGE)
  && /버린 명함입니다 — 등록되지 않습니다/.test(PAGE) && /opacity: 0\.6/.test(PAGE))
ok('이미 승인한 면의 주 단추는 「다음」', /\{NEXT_ONLY_LABEL\} ›/.test(PAGE))

console.log('\n── ⑥ 턱 — 500쪽 한 벌이 닿지 않는다 ──')
/**
 * ⚠ 어제 턱의 주석은 「묶음마다 한 번」이라 적고 있었다. **쪽마다 한 번**이다.
 *   그 한 줄의 오해가 255쪽을 망쳤다 — 그래서 여기서 **수로** 못 박는다.
 */
eq('한 요청에 한 면', RD.FACES_PER_REQUEST, 1)
{
  const num = (name) => {
    const m = OCR.match(new RegExp(`${name}: RateRule = \\{ limit: (\\d+), windowMs: ([^}]+)\\}`))
    if (!m) return null
    return { limit: Number(m[1]), windowMs: Function(`return ${m[2]}`)() }
  }
  const perMin = num('PER_MIN')
  const perHour = num('PER_HOUR')
  const perBatch = num('PER_BATCH')
  ok('분당 속도 턱이 있다', !!perMin && perMin.windowMs === 60 * 1000)
  ok('사람당 시간당은 넉넉하다', !!perHour && perHour.limit >= 500,
    '쪽마다 한 번이라 500쪽 한 벌이 500번이다')
  ok('묶음당 천장이 있다', !!perBatch && perBatch.limit >= 500)
  // 500쪽을 **차례로** 읽을 때 분당 자연 속도는 60 / 3.5 ≈ 17 번이다.
  const natural = Math.ceil(60 / V.SEC_PER_PAGE)
  ok(`분당 턱이 자연 속도의 2배를 넘는다 (자연 ${natural}/분 · 턱 ${perMin && perMin.limit}/분)`,
    !!perMin && perMin.limit >= natural * 2)
  // 500쪽 한 벌이 어느 턱에도 닿지 않는다.
  ok(`500쪽 한 벌이 시간당 턱 안이다 (500 ≤ ${perHour && perHour.limit})`, !!perHour && perHour.limit >= 500)
  ok(`500쪽 한 벌이 묶음 턱 안이다 (500 ≤ ${perBatch && perBatch.limit})`, !!perBatch && perBatch.limit >= 500)
}
ok("걸리면 까닭이 'rate' 다(실패가 아니라 기다림)", /reason: 'rate' as const/.test(OCR))
ok('Retry-After 를 준다', /'Retry-After': String\(q\.retryAfter\)/.test(OCR))
ok('묶음 id 로도 센다', /hit\(batchBucket, batchId, PER_BATCH, at\)/.test(OCR))
// 턱 자체가 도는지 — 순수 모듈을 그대로 돌려 본다.
{
  const bucket = RL.newBucket()
  const rule = { limit: 3, windowMs: 1000 }
  const r = [1, 2, 3, 4].map(i => RL.hit(bucket, 'k', rule, 1000 + i))
  eq('셋까지 통과하고 넷째가 막힌다', r.map(x => x.ok), [true, true, true, false])
  ok('막힐 때 기다릴 초를 말해 준다', r[3].retryAfter > 0)
}

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
