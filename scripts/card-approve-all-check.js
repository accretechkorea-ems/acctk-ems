// 명함 **전부 승인** — 빠지지 않고, 두 번 와도 같고, 진행이 보인다 (2026-12-03).
//
//   node scripts/card-approve-all-check.js
//
// ── 무엇이 일어났나 ────────────────────────────────────────────────────────
//   400쪽 묶음에서 「남은 N건 전부 승인」을 눌렀는데 **4건이 대기로 남았다.**
//
//   그 4건은 **제 draft 줄이 없는 대기**였다 —
//     · 「사람 있음으로 바꾸기」로 올린 면 (없음·빈 면 → 대기)
//     · 「합침 풀기」로 홀로 세운 면
//   둘 다 DB 에 줄이 없다. 그래서 —
//     ⓐ 묶음 경로(묶음 id 만 보냄)는 DB 의 draft 만 고르므로 **영원히 못 본다.**
//        그런데 화면은 `wait → approved` 를 전부 찍어 **빠진 것조차 안 보였다.**
//     ⓑ 버린 줄이 있으면 한 줄씩 보내는 길로 갔고, 그 필터에 `r.cardId` 가 있어
//        같은 줄들이 **조용히 빠졌다.** 그 자리가 4건이다.
//
//   그리고 진행 표시가 없었다 — 400건은 몇십 초이고, 그 사이 두 번 눌리면 두 벌 갔다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 번호를 **100개씩** 묶어 보낸다 — 부를 횟수는 ceil(N/100).
//   ② 같은 요청이 **두 번** 와도 결과가 같다(두 번째는 already 로 센다).
//   ③ 내 것이 아닌 번호는 조용히 빠지고 **그 수를 말한다**(skipped).
//   ④ 화면은 **승인된 쪽만** 찍는다. 진행 중에는 단추가 잠긴다.
//
// ※ 열쇠 없이 서버 없이 돈다 — 가르는 규칙은 순수 함수라 **실제로 돌린다**.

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

const C = load(path.join(ROOT, 'lib/cardReview.ts'))
const PAGE = code('app/cards/import/page.tsx')
const ROUTE = code('app/api/cards/import/route.ts')

console.log('── ① 100개씩 — 부를 횟수는 ceil(N/100) ──')
eq('한 묶음에 100건', C.APPROVE_CHUNK, 100)
eq('400건 → 4번', C.chunkCount(400), 4)
eq('401건 → 5번', C.chunkCount(401), 5)
eq('255건 → 3번', C.chunkCount(255), 3)
eq('100건 → 1번', C.chunkCount(100), 1)
eq('0건 → 0번', C.chunkCount(0), 0)
{
  const ids = Array.from({ length: 255 }, (_, i) => i + 1)
  const chunks = C.chunkIds(ids)
  eq('묶음 수', chunks.length, 3)
  eq('묶음마다 크기', chunks.map(c => c.length), [100, 100, 55])
  eq('한 번호도 잃지 않는다', chunks.flat(), ids)
  eq('한 번호도 두 번 가지 않는다', new Set(chunks.flat()).size, 255)
  eq('빈 목록은 묶음도 없다', C.chunkIds([]), [])
}

console.log('\n── ② 두 번 와도 같다 ──')
/**
 * 작은 가게 하나로 라우트의 셈을 흉내 낸다 — `splitForApprove` 는 **라우트가 쓰는
 * 그 함수**다(app/api/cards/import/route.ts). 그래서 이 셈이 곧 그 셈이다.
 */
const makeStore = () => {
  const rows = [
    { card_id: 1, status: 'draft' }, { card_id: 2, status: 'draft' },
    { card_id: 3, status: 'draft' }, { card_id: 4, status: 'active' },
  ]
  return {
    rows,
    /** 라우트 한 번 — 고른 번호를 가르고, draft 만 active 로 바꾼다. */
    call(asked) {
      const split = C.splitForApprove(asked, rows)
      for (const id of split.approve) {
        const r = rows.find(x => x.card_id === id)
        if (r) r.status = 'active'
      }
      return { approved: split.approve.length, already: split.already.length, skipped: split.skipped.length }
    },
  }
}
{
  const store = makeStore()
  const first = store.call([1, 2, 3, 4, 99])
  eq('첫 번째 — 셋 승인 · 하나 이미 · 하나 없음', first, { approved: 3, already: 1, skipped: 1 })
  const after = store.rows.map(r => r.status)
  const second = store.call([1, 2, 3, 4, 99])
  eq('두 번째 — 아무것도 승인하지 않는다', second, { approved: 0, already: 4, skipped: 1 })
  eq('줄의 상태는 그대로다', store.rows.map(r => r.status), after)
  // 화면이 세는 「끝난 건수」는 approved + already 다 — 두 번 눌러도 숫자가 줄지 않는다.
  eq('끝난 건수가 같다', first.approved + first.already, second.approved + second.already)
}

console.log('\n── ③ 내 것이 아닌 번호 ──')
{
  const rows = [{ card_id: 1, status: 'draft' }]
  const s = C.splitForApprove([1, 2, 3], rows)
  eq('하나만 승인', s.approve, [1])
  eq('둘은 조용히 빠진다', s.skipped, [2, 3])
  eq('지워진 줄(상태가 없다)도 빠진다', C.splitForApprove([5], [{ card_id: 5, status: null }]).skipped, [5])
}

console.log('\n── ④ 진행 창의 글자 ──')
eq('승인 중', C.progressLabel('approve', 132, 400), '승인 중 132 / 400')
eq('등록 중', C.progressLabel('register', 7, 400), '등록 중 7 / 400')
eq('끝났다', C.progressDoneLabel('approve', 400), '400건 승인')
eq('실패', C.progressFailLabel(4), '4건 실패')
eq('읽는 중이 남았다', C.stillReadingNote(12), '읽는 중 12건은 끝난 뒤 다시 눌러 주세요')

console.log('\n── ⑤ 화면 — 빠지는 줄이 없다 ──')
// ⚠ 이 둘이 4건을 빼먹은 자리다.
ok('전부 승인이 `r.cardId` 로 거르지 않는다',
  !/state === 'wait' && r\.mergedIntoPage == null && r\.cardId/.test(PAGE))
ok('대기를 통째로 찍지 않는다 — **승인된 쪽만** 찍는다',
  !/prev\.map\(r => \(r\.state === 'wait' \? \{ \.\.\.r, state: 'approved' \} : r\)\)/.test(PAGE))
ok('승인된 쪽만 찍는다', /okPages\.has\(r\.page\)/.test(PAGE))
ok('draft 줄이 없는 면은 먼저 세운다', /r\.cardId \?\? await makeDraft\(r\)/.test(PAGE))
ok('묶어 보낸다', /chunkIds\(\[\.\.\.pageOf\.keys\(\)\]\)/.test(PAGE))
ok('묶음마다 번호를 함께 보낸다', /action: 'approve_all', import_batch_id: batchId, card_ids: chunk/.test(PAGE))
ok('읽는 중은 알리고 빼 둔다', /stillReadingNote\(left\)/.test(PAGE))

console.log('\n── ⑥ 두 번 눌리지 않는다 ──')
ok('닫힌 값이 아닌 자물쇠를 쓴다', /const runningRef = useRef\(false\)/.test(PAGE))
ok('전부 승인이 그 자물쇠를 본다', /const approveAll = useCallback\(async[\s\S]{0,120}if \(runningRef\.current\) return/.test(PAGE))
ok('등록도 그 자물쇠를 본다', /const register = async \(\) => \{[\s\S]{0,200}if \(runningRef\.current\) return/.test(PAGE))
ok('두 단추 다 busy 면 잠긴다',
  /disabled=\{busy \|\| tally\.wait === 0\}/.test(PAGE) && /disabled=\{busy\}/.test(PAGE))
ok('누르는 즉시 스피너가 선다', /\{busy && progress\?\.kind === 'approve' && <Spinner \/>\}/.test(PAGE))
ok('등록 단추에도 선다', /\{busy && progress\?\.kind === 'register' && <Spinner \/>\}/.test(PAGE))

console.log('\n── ⑦ 진행 창 — Esc 로 닫히지 않는다 ──')
ok('바깥 클릭·Esc 가 막힌다', /closeOn="none"/.test(PAGE))
ok('안내 층에 선다', /zIndex: Z\.notice/.test(PAGE))
ok('✕ 도 없다', /closeX=\{false\}/.test(PAGE))
ok('실패가 있을 때만 바닥줄이 선다', /const bad = p\.finished && p\.failed > 0/.test(PAGE))
ok('창 안에서 다시 시도한다', /onRetry=\{\(\) => \{ const pages = progress\.retryPages/.test(PAGE))
ok('끝나면 저절로 닫힌다', /setTimeout\(\(\) => setProgress\(null\), 900\)/.test(PAGE))

console.log('\n── ⑧ 라우트 ──')
ok('번호를 받는다', /body\.card_ids/.test(ROUTE))
ok('한 번에 100건까지', /asked\.length > APPROVE_CHUNK/.test(ROUTE))
ok('가르는 규칙은 공용 함수다', /splitForApprove\(asked2, rows\)/.test(ROUTE))
ok('바꾸면서 다시 한 번 draft 인지 본다', /\.eq\('status', STATUS_DRAFT\)/.test(ROUTE))
// ⚠ 자국 400줄을 차례로 넣어 요청 하나가 몇십 초였다. 이제 묶음마다 한 번이다.
ok('자국을 한 번에 넣는다', /logEvents\(drafts\.map\(/.test(ROUTE))
ok('자국을 줄마다 await 하지 않는다', !/for \(const r of data \?\? \[\]\) await logEvent\(/.test(ROUTE))
ok('이미 승인된 수를 돌려준다', /already,/.test(ROUTE))

console.log('\n── ⑨ 남의 줄 번호를 물려받지 않는다 ──')
// 합침·중복 쪽의 card_id 는 **앞 명함 / 이미 있던 명함**의 번호다.
ok('물려받던 자리가 함수로 바뀌었다', /cardId: ownCardId\(p, draft\)/.test(PAGE))
ok("합침·중복은 번호를 들지 않는다", /p\.reason === 'merged' \|\| p\.reason === 'dup'\) return null/.test(PAGE))
ok('옛 자리가 남아 있지 않다', !/draft\?\.card_id \?\? p\.cardId \?\? null/.test(PAGE))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
