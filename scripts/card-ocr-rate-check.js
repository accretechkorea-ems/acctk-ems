// 명함 OCR — **요청이 몰리면 기다린다** (2026-12-03).
//
//   node scripts/card-ocr-rate-check.js
//
// ── 무엇이 문제였나 ────────────────────────────────────────────────────────
//   ① 모델 쪽 429·529 가 **실패**로 떨어졌다. lib/cardOcrServer.ts 의 catch 가 모든
//      오류를 `'api'` 로 접었고, 화면의 사다리는 **우리 라우트의 429** 만 기다렸다.
//      조직 속도 한도(분당 입력 토큰 2,000,000)에 닿으면 몇 초만 기다리면 차례가
//      오는데, 그 쪽들이 「읽지 못함」이 되어 사람이 손으로 찾아 눌러야 했다.
//   ② 사다리가 1·2·4초 **세 번**이었다. 여러 사람이 동시에 읽으면 모자랐다.
//   ③ 기다리는 동안 **아무 표시가 없었다** — 멈춘 줄 알고 새로 올리게 된다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 429·529·overloaded 는 **대기**다(실패가 아니다).
//   ② `Retry-After` 가 오면 **그대로** 따른다. 없으면 2·4·8·16·30초.
//   ③ **열 번**까지, 한 쪽에 **누적 3분**까지. 그 뒤에만 실패(까닭 `rate`).
//   ④ 기다리는 동안 그 줄에 「잠시 대기 중」이 뜬다.
//   ⑤ SDK 의 자동 재시도는 **꺼 둔다** — 두 곳에서 기다리면 셈이 어긋난다.
//
// ※ 열쇠 없이 서버 없이 돈다 — 사다리는 순수 함수라 **실제로 돌린다**.

const load = module.require.bind(module)
const path = load('path')
const fs = load('fs')
const Module = load('module')
const ROOT = path.join(__dirname, '..')
const ts = load(path.join(ROOT, 'node_modules/typescript'))

for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (mod, filename) => {
    const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
        esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX,
      }, fileName: filename,
    }).outputText
    /**
     * ⚠ `import.meta.url` 이 남아 있으면 node 가 그 파일을 **ES 모듈로 본다**
     *   (`exports is not defined`). lib/cardBulkRead.ts 가 pdf.js 일꾼의 자리를
     *   그것으로 적는다 — 여기서는 그 함수를 부르지 않으므로 빈 글자로 바꾼다.
     */
    mod._compile(out.replace(/import\.meta\.url/g, "''"), filename)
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

/**
 * cardBulkRead 는 'use client' 이고 document 를 쓴다 — 그래도 **불러올 수는** 있다
 * (그 함수를 부르지 않으면 document 를 만지지 않는다). 사다리만 꺼내 쓴다.
 */
const B = load(path.join(ROOT, 'lib/cardBulkRead.ts'))
const S = load(path.join(ROOT, 'lib/cardOcrServer.ts'))
const V = load(path.join(ROOT, 'lib/cardReview.ts'))
const BULK = code('app/api/cards/ocr-bulk/route.ts')
const ONE = code('app/api/cards/ocr/route.ts')
const SRV = code('lib/cardOcrServer.ts')
const READ = code('lib/cardBulkRead.ts')
const PAGE = code('app/cards/import/page.tsx')

console.log('── ① 무엇이 대기인가 ──')
ok('429 는 대기', B.shouldWaitAndRetry({ status: 429 }))
ok('529 도 대기 (모델이 바쁘다)', B.shouldWaitAndRetry({ status: 529 }))
ok("까닭 rate 도 대기", B.shouldWaitAndRetry({ reason: 'rate' }))
ok("까닭 too_many 도 대기", B.shouldWaitAndRetry({ reason: 'too_many' }))
ok("까닭 overloaded 도 대기", B.shouldWaitAndRetry({ reason: 'overloaded' }))
// 그 밖은 대기가 아니다 — 기다려도 달라지지 않는다.
ok('500 은 대기가 아니다', !B.shouldWaitAndRetry({ status: 500 }))
ok('읽지 못한 것(parse)은 대기가 아니다', !B.shouldWaitAndRetry({ reason: 'parse' }))
ok('빈 응답도 대기가 아니다', !B.shouldWaitAndRetry({}))

console.log('\n── ② 서버가 429·529 를 대기로 접는다 ──')
/** Anthropic SDK 가 던지는 오류를 흉내 낸다 — status 와 머리줄만 본다. */
const apiErr = (status, headers, type) => ({
  status, headers, error: type ? { error: { type } } : undefined,
})
eq('429 + Retry-After 7', S.rateWait(apiErr(429, { 'retry-after': '7' })), { status: 429, retryAfterSec: 7 })
eq('529 는 Retry-After 가 없다', S.rateWait(apiErr(529, {})), { status: 529, retryAfterSec: null })
eq('overloaded_error 는 status 없이도 잡는다',
  S.rateWait(apiErr(undefined, {}, 'overloaded_error')), { status: 429, retryAfterSec: null })
eq('rate_limit_error 도', S.rateWait(apiErr(undefined, {}, 'rate_limit_error')), { status: 429, retryAfterSec: null })
eq('400 은 대기가 아니다', S.rateWait(apiErr(400, {})), null)
eq('500 도 대기가 아니다', S.rateWait(apiErr(500, {})), null)
eq('오류가 아닌 것', S.rateWait(null), null)
// Headers 객체(get 메서드)로 와도 읽는다.
eq('Headers 꼴도 읽는다',
  S.retryAfterOf({ get: k => (k === 'retry-after' ? '12' : null) }), 12)
eq('숫자가 아니면 null', S.retryAfterOf({ 'retry-after': 'Mon, 1 Jan' }), null)
eq('0 이면 null', S.retryAfterOf({ 'retry-after': '0' }), null)

console.log('\n── ③ 얼마나 기다리나 ──')
eq('사다리', [...B.RATE_BACKOFF_MS], [2000, 4000, 8000, 16000, 30000])
eq('열 번까지', B.RATE_RETRIES, 10)
eq('누적 3분', B.RATE_WAIT_BUDGET_MS, 180000)
eq('1번째 2초', B.waitMsFor(1), 2000)
eq('2번째 4초', B.waitMsFor(2), 4000)
eq('5번째 30초', B.waitMsFor(5), 30000)
eq('그 뒤로도 30초', B.waitMsFor(9), 30000)
// Retry-After 가 오면 **그대로** — 사다리를 무시한다(서버가 더 많이 안다).
eq('Retry-After 7초면 7초', B.waitMsFor(1, 7), 7000)
eq('Retry-After 가 사다리를 이긴다', B.waitMsFor(5, 3), 3000)
eq('터무니없이 길면 한 번에 60초까지', B.waitMsFor(1, 600), 60000)

console.log('\n── ④ 429 를 모의한다 — 재시도 뒤 성공으로 기록 ──')
/**
 * 가짜 서버 하나로 사다리를 **실제로 돌린다**. 429 를 세 번 주고 네 번째에 성공한다.
 * 기다린 시간은 더하기만 하고 **실제로 멎지는 않는다**(하네스는 빨라야 한다).
 */
const runLadder = (plan) => {
  let waited = 0
  let spentMs = 0
  const slept = []
  for (let i = 0; i < 100; i++) {
    const step = plan[Math.min(i, plan.length - 1)]
    if (step.ok) return { ok: true, tries: i + 1, waited, spentMs, slept }
    const next = B.nextWait({ waited, spentMs, retryAfterSec: step.retryAfter ?? null })
    if (!next.wait) return { ok: false, tries: i + 1, waited, spentMs, slept }
    waited += 1
    spentMs += next.ms
    slept.push(next.ms)
  }
  throw new Error('끝나지 않는다')
}
{
  const r = runLadder([{}, {}, {}, { ok: true }])
  eq('네 번째에 성공한다', r.ok, true)
  eq('세 번 기다렸다', r.waited, 3)
  eq('기다린 시간', r.slept, [2000, 4000, 8000])
  eq('누적', r.spentMs, 14000)
}
{
  // Retry-After 를 주면 그 값대로 — 사다리가 아니다.
  const r = runLadder([{ retryAfter: 5 }, { retryAfter: 5 }, { ok: true }])
  eq('Retry-After 를 지킨다', r.slept, [5000, 5000])
}

console.log('\n── ⑤ 열 번·3분을 넘기면 **그때야** 실패 ──')
{
  // 끝까지 429 — 2+4+8+16+30+30+30+30+30+30 = 210초 > 180초라 **시간**이 먼저 끊는다.
  const r = runLadder([{}])
  eq('실패로 끝난다', r.ok, false)
  eq('누적이 3분을 넘지 않는다', r.spentMs, 180000)
  ok('열 번을 다 쓰지는 않았다 (시간이 먼저다)', r.waited < B.RATE_RETRIES, `${r.waited}번`)
  // 마지막 기다림은 **남은 몫만큼**으로 깎인다.
  eq('마지막은 남은 몫만큼', r.slept[r.slept.length - 1], 180000 - (2000 + 4000 + 8000 + 16000 + 30000 * 4))
}
{
  // Retry-After 1초만 계속 오면 **횟수**가 먼저 끊는다(10초로는 3분을 못 쓴다).
  const r = runLadder([{ retryAfter: 1 }])
  eq('열 번에서 끊긴다', r.waited, 10)
  eq('실패', r.ok, false)
  eq('누적 10초', r.spentMs, 10000)
}
eq('천장을 넘겨 부르면 더 기다리지 않는다',
  B.nextWait({ waited: 10, spentMs: 0 }), { wait: false })
eq('시간을 다 썼으면 더 기다리지 않는다',
  B.nextWait({ waited: 0, spentMs: 180000 }), { wait: false })

console.log('\n── ⑥ 쪽당 토큰과 분당 쪽수 (2026-12-03 실측) ──')
eq('조직 분당 요청', S.RATE_LIMIT_RPM, 4000)
eq('조직 분당 입력 토큰', S.RATE_LIMIT_ITPM, 2000000)
eq('쪽당 토큰 — PDF 그대로 (지금 보내는 꼴)', S.TOKENS_PER_PAGE, 4118)
eq('분당 쪽수', S.pagesPerMinute(S.TOKENS_PER_PAGE), 485)
// 요청 수 한도가 걸리는 것은 쪽당 토큰이 500 아래로 내려갈 때뿐이다 — 그런 일은 없다.
eq('요청 한도가 천장일 때', S.pagesPerMinute(100), 4000)
/**
 * 쪽을 1,200px 그림으로 줄이면 3,567 토큰(분당 560쪽)이 된다 — **지금은 쓰지 않는다**.
 * 13%뿐이고 정확도를 재어 보지 못해 되돌렸다. 숫자만 남겨 둔다.
 */
eq('줄였을 때의 숫자(참고)', S.TOKENS_PER_PAGE_SHRUNK, 3567)
eq('줄였을 때의 분당 쪽수(참고)', S.pagesPerMinute(S.TOKENS_PER_PAGE_SHRUNK), 560)

console.log('\n── ⑦ 보내는 꼴 — 쪽은 PDF 그대로 ──')
/**
 * ⚠ **쪽을 그림으로 줄이는 길은 걷었다**(2026-12-03 되돌림). 13%만 줄고, 모델이 보는
 *   그림을 사람이 보는 것과 다르게 만드는 값이 더 컸다 — 정확도를 재어 보지 못했다.
 *   다시 넣으려면 그때 이 절을 함께 바꾼다.
 */
ok('쪽은 뽑은 그대로 보낸다', /const f = await pieceFile\(p\)/.test(READ))
ok('보내는 길에 축소가 끼지 않는다', !/forModel/.test(READ))
ok('사진 줄이기는 그대로 있다', /export async function shrink/.test(READ))
eq('사진 긴 변', B.MAX_EDGE, 1200)
eq('사진 JPEG 품질', B.QUALITY, 0.8)
// 그리는 함수는 **남아 있다** — 정확도를 재어 본 뒤에 다시 꺼내 쓴다.
ok('그리는 함수는 남아 있다', /export async function pdfPageToImage/.test(code('lib/pdfToImage.ts')))
ok('못 그리면 원본을 돌려준다', /\} catch \{\s*return file\s*\}/.test(code('lib/pdfToImage.ts')))
/**
 * ⚠ pdf.js 를 쓰는 자리는 **cardBulkRead 밖**에 있어야 한다. `import.meta` 가 그
 *   파일에 들어오면 node 가 ES 모듈로 보아, 이 모듈을 불러오는 하네스 셋이
 *   `exports is not defined` 로 깨진다(2026-12-03 실제로 깨졌다).
 *   그래서 **되돌린 뒤에도 이 분리는 그대로 둔다.**
 */
ok('읽기 모듈에 import.meta 가 없다', !/import\.meta/.test(code('lib/cardBulkRead.ts')))
ok('그리는 자리는 제 파일에 있다', /import\.meta\.url/.test(code('lib/pdfToImage.ts')))
ok('뷰어는 PDF 그대로 본다(사람이 대조하는 자리다)', /blob\?\.type === 'application\/pdf'/.test(PAGE))

console.log('\n── ⑧ 부르는 자리 ──')
ok('SDK 의 자동 재시도를 끈다', /new Anthropic\(\{ apiKey, maxRetries: 0 \}\)/.test(SRV))
ok("서버가 429·529 를 rate 로 접는다", /const wait = rateWait\(e\)/.test(SRV)
  && /reason: 'rate', usage, retryAfterSec: wait\.retryAfterSec/.test(SRV))
ok('묶음 라우트가 전부 429 면 담지 않고 기다리라 한다',
  /const rateOnly = read\.length > 0 && read\.every\(r => !r\.ok && r\.reason === 'rate'\)/.test(BULK))
ok('Retry-After 머리줄을 붙인다', /'Retry-After': String\(after\)/.test(BULK) && /'Retry-After': String\(after\)/.test(ONE))
ok('한 장 라우트도 429 를 돌려준다', /rate: 429/.test(ONE))
ok('화면이 Retry-After 를 읽는다', /res\.headers\.get\('retry-after'\)/.test(READ))
ok('사다리가 횟수와 시간을 함께 본다', /nextWait\(\{ waited, spentMs, retryAfterSec: told \}\)/.test(READ))
ok('기다림은 실패로 세지 않는다', /attempt -= 1/.test(READ))
ok('다 쓰면 까닭은 rate 다', /reason: 'rate' as BulkReason/.test(READ))

console.log('\n── ⑨ 사람에게 보이는 글자 ──')
eq('첫 대기', V.waitingLabel(1, 2), '잠시 대기 중 — 2초 뒤 다시')
eq('세 번째 대기', V.waitingLabel(3, 8), '잠시 대기 중 — 8초 뒤 다시 (3번째)')
ok('화면이 그 줄에 적는다', /waitPages\.has\(r\.page\)/.test(PAGE) && /waitingLabel\(/.test(PAGE))
ok('읽기에 그 알림을 건다', /onWait: w => setWaitPages\(/.test(PAGE))
ok('다 쓰면 표시를 지운다', /if \(w\.gaveUp \|\| w\.waitMs <= 0\) next\.delete\(w\.pageBase\)/.test(PAGE))
ok('읽히면 표시를 지운다', /if \(!prev\.has\(r\.page\)\) return prev/.test(PAGE))
// 그 까닭이 실패 목록에도 글자로 있어야 한다(「읽지 못함 — …」).
ok('실패로 남을 때 할 말이 있다', typeof V.FAIL_HINT.rate === 'string' && V.FAIL_HINT.rate.length > 0)

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
