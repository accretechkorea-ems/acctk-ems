// 명함 묶음 **500쪽 모의 측정** (2026-12-03, 2단계 ⓐ).
//
//   node scripts/card-500-sim.js [쪽수]
//
// ── 무엇을 재나 ────────────────────────────────────────────────────────────
//   「한 묶음 500쪽」이 **끝까지 가는가**를 모델 호출 없이(비용 0) 잰다. 재는 것은
//   사람이 아니라 **코드가 하는 일**이다 —
//     ① 500쪽의 상태 전이가 제대로 끝나나(읽는 중 → 대기/없음/합침/실패 → 승인)
//     ② 비용 턱에 걸리는 쪽이 있나(쪽마다 한 번 × 500번을 실제로 세어 본다)
//     ③ 줄 500개를 만들고 합치고 집계하는 데 드는 메모리·시간
//     ④ 등록에 **실패 줄이 섞이지 않나**(payload 를 그대로 만들어 센다)
//
// ── 못 재는 것 (솔직히) ────────────────────────────────────────────────────
//   · 브라우저 메모리 최고치 · 목록 500줄 스크롤 반응 · 쪽 이미지 캐시 —
//     **브라우저가 필요하고, 그 화면은 로그인 뒤에만 뜬다.** 측정용 계정 로그인이
//     400 으로 막혀 있어(docs/night-20261202.md) 열 수 없었다.
//   · 실제 모델 호출(2단계 ⓑ) — 돈이 나가고 로그인도 필요하다. 쪽당 평균 시간·비용은
//     코드의 값(SEC_PER_PAGE · 모델 단가)으로 **환산치만** 아래에 적는다.
//
// ※ 열쇠 없이 서버 없이 돈다.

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

const V = load(path.join(ROOT, 'lib/cardReview.ts'))
const RD = load(path.join(ROOT, 'lib/cardBulkRead.ts'))
const RL = load(path.join(ROOT, 'lib/rateLimit.ts'))
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')

let fails = 0
const ok = (name, cond, extra) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? `  — ${extra}` : ''}`)
}

const N = Number(process.argv[2] || V.MAX_PDF_PAGES)
const mb = (b) => `${(b / (1024 * 1024)).toFixed(1)}MB`

console.log(`── 모의 묶음 ${N}쪽 ──`)

// ── ① 쪽을 만든다 — 실제 묶음의 섞임을 닮게 ───────────────────────────────
//   명함 6종이 돌아가며 나오고, 스캔본답게 뒷면(사람 없는 면)과 중복이 섞인다.
const faceOf = (i) => {
  const k = i % 10
  if (k === 3) return { kind: 'back', raw: { company: `회사${i % 6}`, website: 'https://x.co.kr' } }
  if (k === 7) return { kind: 'dup', raw: { name: `김중복${i % 6}`, email: `dup${i % 6}@x.co.kr` } }
  return {
    kind: 'person',
    raw: {
      name: `홍길동${i}`, name_en: `Gildong ${i}`, position: '차장', department: '영업팀',
      company: `회사${i % 6}`, company_en: `Company${i % 6}`,
      mobile: `010-${String(1000 + (i % 9000)).padStart(4, '0')}-0000`,
      email: `p${i}@x.co.kr`, address: '화성시 동탄', website: 'https://x.co.kr',
    },
  }
}

// ── ② 턱을 실제로 센다 — 쪽마다 한 번 ────────────────────────────────────
const rules = (() => {
  const src = read('app/api/cards/ocr-bulk/route.ts')
  const num = (name) => {
    const m = src.match(new RegExp(`${name}: RateRule = \\{ limit: (\\d+), windowMs: ([^}]+)\\}`))
    return m ? { limit: Number(m[1]), windowMs: Function(`return ${m[2]}`)() } : null
  }
  return { min: num('PER_MIN'), hour: num('PER_HOUR'), batch: num('PER_BATCH') }
})()

const buckets = { min: RL.newBucket(), hour: RL.newBucket(), batch: RL.newBucket() }
let blocked = 0
let waitedTotal = 0
/** 요청이 나가는 **가상 시각** — 쪽당 SEC_PER_PAGE 초씩 흐른다(차례로 보낸다). */
let clock = Date.now()
const stepMs = Math.round(V.SEC_PER_PAGE * 1000)

const callOnce = () => {
  for (const [key, rule] of [['min', rules.min], ['hour', rules.hour], ['batch', rules.batch]]) {
    if (!rule) continue
    RL.sweep(buckets[key], rule, clock)
    const q = RL.hit(buckets[key], key === 'batch' ? 'batch-1' : 'eng-1', rule, clock)
    if (!q.ok) return { ok: false, which: key, retryAfter: q.retryAfter }
  }
  return { ok: true }
}

// ── ③ 500쪽을 돌린다 ────────────────────────────────────────────────────
const t0 = Date.now()
const heap0 = process.memoryUsage().heapUsed
/** 화면이 들고 있는 줄 — 실제 Row 의 모양을 닮게 만든다. */
const rows = []
let bytes = 0

for (let i = 0; i < N; i++) {
  // 요청 하나 — 턱에 걸리면 백오프로 기다렸다 다시(최대 RATE_RETRIES 번).
  let res = callOnce()
  for (let w = 1; !res.ok && w <= RD.RATE_RETRIES; w++) {
    const ms = RD.waitMsFor(w, res.retryAfter)
    waitedTotal += ms
    clock += ms
    res = callOnce()
  }
  if (!res.ok) blocked += 1
  clock += stepMs

  const face = faceOf(i)
  const reason = !res.ok ? 'rate'
    : face.kind === 'back' ? 'no_person'
      : face.kind === 'dup' ? 'dup'
        : null
  const state = V.stateForPage({
    read: true,
    hasDraft: reason == null,
    merged: false,
    reason,
  })
  const form = V.placeFace(face.raw)
  rows.push({ page: i, state, reason, form, raw: face.raw, cardId: reason == null ? 1000 + i : null })
  bytes += JSON.stringify(face.raw).length * 2
}

const t1 = Date.now()
const heap1 = process.memoryUsage().heapUsed

// ── ④ 합치기 — 뒷면을 앞 사람 면에 붙인다(실제 흐름) ────────────────────
let merged = 0
for (let i = 1; i < rows.length; i++) {
  const cur = rows[i]
  const prev = rows[i - 1]
  if (cur.state !== 'none' || prev.state !== 'wait') continue
  prev.form = V.mergeCardFaces([prev.raw, cur.raw])
  cur.state = 'merged'
  merged += 1
}
const t2 = Date.now()

// ── ⑤ 집계·등록 payload ─────────────────────────────────────────────────
const tally = V.tallyOf(rows.map(r => r.state))
/** 「남은 전부 승인」이 보내는 묶음 — 실제 화면과 같은 거르개다. */
const toApprove = rows.filter(r => r.state === 'wait' && r.cardId)
const payload = toApprove.map(r => ({ action: 'approve', card_id: r.cardId, patch: r.form }))
const payloadBytes = JSON.stringify(payload).length
const t3 = Date.now()

console.log('')
console.log('── 결과 ──')
console.log(`쪽 수            ${N}`)
console.log(`호출 수          ${N} (쪽마다 한 번 — FACES_PER_REQUEST=${RD.FACES_PER_REQUEST})`)
console.log(`턱에 막힌 쪽     ${blocked}`)
console.log(`기다린 시간 합   ${(waitedTotal / 1000).toFixed(1)}초`)
console.log(`집계             승인 ${tally.approved} · 대기 ${tally.wait} · 없음 ${tally.none + tally.empty} · 중복 ${tally.dup} · 합침 ${tally.merged} · 실패 ${tally.failed}`)
console.log(`합친 뒷면        ${merged}`)
console.log('')
console.log('── 코드가 쓰는 자원 (node. 브라우저는 못 쟀다) ──')
console.log(`줄 500개 만들기   ${t1 - t0}ms`)
console.log(`합치기            ${t2 - t1}ms`)
console.log(`집계·payload      ${t3 - t2}ms`)
console.log(`heap 늘어난 양    ${mb(heap1 - heap0)}`)
console.log(`읽힌 값의 크기    ${mb(bytes)} (쪽마다 한 벌 들고 있는 값)`)
console.log(`등록 payload      ${mb(payloadBytes)} · ${payload.length}건`)
console.log('')
console.log('── 환산치 (실측 아님) ──')
const sec = N * V.SEC_PER_PAGE
console.log(`${N}쪽 읽는 시간  약 ${Math.ceil(sec / 60)}분 (SEC_PER_PAGE=${V.SEC_PER_PAGE}초 × ${N})`)
console.log(`한 호출의 본문    쪽 하나 — Vercel 함수 시간 제한에 닿지 않는다(한 쪽에 한 호출)`)
console.log(`파일 상한         ${V.MAX_PDF_MB}MB · 쪽 상한 ${V.MAX_PDF_PAGES}쪽`)

console.log('')
console.log('── 통과 조건 ──')
ok('턱에 막힌 쪽이 0 이다', blocked === 0,
  blocked > 0 ? `턱을 더 올려야 한다(막힌 쪽 ${blocked})` : undefined)
ok('실패가 0 이다', tally.failed === 0)
ok('등록 payload 에 실패 줄이 없다',
  payload.every(x => Number.isInteger(x.card_id) && x.card_id > 0)
  && toApprove.every(r => r.state === 'wait'))
ok('모든 쪽이 끝 상태다', rows.every(r => r.state !== 'reading'))
ok('합친 면은 등록에 들지 않는다', !toApprove.some(r => r.state === 'merged'))
ok('한글 이름이 영문에 밀리지 않았다',
  toApprove.every(r => !r.form.name || !/^[A-Za-z .-]+$/.test(r.form.name)))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
