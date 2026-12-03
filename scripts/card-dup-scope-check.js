// 명함 **중복 판정 범위** — 같은 주인 안에서만 (2026-12-03).
//
//   node scripts/card-dup-scope-check.js
//
// ── 무엇이 일어났나 ────────────────────────────────────────────────────────
//   중복 판정에 **범위가 없었다.** 기존 등록분을 읽는 자리가 이것뿐이었다 —
//
//     .from('business_cards').select('card_id, name, mobile, email')
//     .is('deleted_at', null)          ← 조건이 이것뿐
//     .eq('status', 'active')
//
//   그래서 **누가 올렸든** 같은 사람이면 「중복」이 되어 등록에서 빠졌다. 그런데
//   명함첩은 사람별 인맥 기록이다(lib/businessCardBulk.ts 의 canSeeCard — 「명함은
//   주인의 것이다」). 같은 전시회에서 둘이 같은 사람의 명함을 받는 일은 흔하고,
//   남이 가졌다는 까닭으로 내 기록에서 빠지면 그 기록은 틀린 것이다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 같은 명함을 A·B 두 사람이 올리면 **둘 다 등록**된다.
//   ② 같은 사람이 두 번 올리면 두 번째는 **중복**이다.
//   ③ 같은 묶음 안의 두 장은 **하나만** — 그쪽은 중복이 아니라 **합침**이다.
//   ④ 주인을 바꾸면 **그 주인 기준으로 다시 센다**(양쪽으로 움직인다).
//   ⑤ 주인을 모르면 **아무것도 중복이 아니다** — 모르는 범위를 전체로 넓히지 않는다.
//
// ※ 열쇠 없이 서버 없이 돈다 — 가짜 표 하나로 순수 함수를 **실제로 돌린다**.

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

const D = load(path.join(ROOT, 'lib/cardDupScope.ts'))
const V = load(path.join(ROOT, 'lib/cardReview.ts'))
const BULK = code('app/api/cards/ocr-bulk/route.ts')
const IMPORT = code('app/api/cards/import/route.ts')
const PAGE = code('app/cards/import/page.tsx')

// ── 가짜 business_cards 한 장 ───────────────────────────────────────────────
//   A = 7 김계측 · B = 9 박반도. 같은 사람(홍길동)의 명함을 둘이 따로 갖고 있다.
const TABLE = []
let nextId = 100
/** 라우트가 쓰는 조건을 그대로 적은 가짜 클라이언트. */
const fakeSb = () => ({
  from: () => {
    const state = { activeOnly: false, owner: null, byEngineer: null, withOwner: false }
    const self = {
      select(cols) { state.cols = cols; return self },
      is() { return self },
      eq(col, val) {
        if (col === 'status') state.activeOnly = val === 'active'
        if (col === 'engineer_id') { state.byEngineer = val; state.withOwner = false }
        return self
      },
      or(expr) {
        // owner_engineer_id.eq.N,and(owner_engineer_id.is.null,engineer_id.eq.N)
        const m = /owner_engineer_id\.eq\.(\d+)/.exec(expr)
        state.owner = m ? Number(m[1]) : null
        state.withOwner = true
        return self
      },
      then(res) { return Promise.resolve(self.run()).then(res) },
      run() {
        let rows = TABLE.filter(r => r.deleted_at == null)
        if (state.activeOnly) rows = rows.filter(r => r.status === 'active')
        if (state.withOwner) {
          rows = rows.filter(r => r.owner_engineer_id === state.owner
            || (r.owner_engineer_id == null && r.engineer_id === state.owner))
        } else if (state.byEngineer != null) {
          rows = rows.filter(r => r.engineer_id === state.byEngineer)
        }
        return { data: rows, error: null }
      },
    }
    return self
  },
})

/** 그 주인 이름으로 한 장 담는다 — 중복이면 담지 않고 그 줄을 돌려준다. */
const importOne = async (owner, card) => {
  const list = await D.ownerCards(fakeSb(), owner, { activeOnly: true })
  const hit = D.findDup(list, card)
  if (hit) return { ok: false, reason: 'dup', card_id: hit.card_id, name: hit.name, dup_at: hit.registered_at }
  const id = nextId++
  TABLE.push({
    card_id: id, status: 'active', deleted_at: null,
    engineer_id: owner, owner_engineer_id: owner,
    registered_at: '2026-12-03T01:00:00Z', ...card,
  })
  return { ok: true, card_id: id }
}

const HONG = { name: '홍길동', mobile: '010-1111-2222', email: 'hong@acme.co.kr' }

const run = async () => {
  console.log('── ① 같은 명함을 A·B 두 사람이 올린다 — 둘 다 등록 ──')
  /**
   * ⚠ **이 둘이 그 버그 자신이다.** 고치기 전에는 두 번째가 `dup` 으로 빠졌다.
   */
  const a1 = await importOne(7, HONG)
  const b1 = await importOne(9, HONG)
  eq('A 는 담긴다', a1.ok, true)
  eq('B 도 담긴다 (남이 가졌다고 빠지지 않는다)', b1.ok, true)
  eq('표에 두 줄이 선다', TABLE.length, 2)
  eq('주인이 서로 다르다', TABLE.map(r => r.owner_engineer_id), [7, 9])

  console.log('\n── ② 같은 사람이 두 번 올린다 — 두 번째는 중복 ──')
  const a2 = await importOne(7, HONG)
  eq('두 번째는 담기지 않는다', a2.ok, false)
  eq('까닭은 중복', a2.reason, 'dup')
  eq('이미 있던 그 줄을 가리킨다', a2.card_id, a1.card_id)
  eq('언제부터 있었나도 말해 준다', a2.dup_at, '2026-12-03T01:00:00Z')
  eq('표는 늘지 않는다', TABLE.length, 2)

  console.log('\n── ③ 주인을 모르면 아무것도 중복이 아니다 ──')
  eq('주인이 null', await D.ownerCards(fakeSb(), null, { activeOnly: true }), [])
  eq('주인이 0', await D.ownerCards(fakeSb(), 0, { activeOnly: true }), [])
  // ⚠ 모르는 범위를 **전체로 넓히지 않는다** — 그러면 ① 이 다시 깨진다.
  const unknown = await importOne(0, HONG)
  eq('모르는 주인으로는 중복이 되지 않는다', unknown.ok, true)
  TABLE.pop()

  console.log('\n── ④ 주인 칸이 아직 없는 DB — 담은 사람으로 좁힌다 ──')
  {
    // owner_engineer_id 가 없는 표를 흉내 낸다(42703).
    const legacy = {
      from: () => {
        const state = { activeOnly: false, byEngineer: null }
        const self = {
          select() { return self },
          is() { return self },
          eq(col, val) {
            if (col === 'status') state.activeOnly = val === 'active'
            if (col === 'engineer_id') state.byEngineer = val
            return self
          },
          or() { self.failed = true; return self },
          then(res) {
            if (self.failed) return Promise.resolve({ data: null, error: { code: '42703' } }).then(res)
            let rows = TABLE.filter(r => r.deleted_at == null)
            if (state.activeOnly) rows = rows.filter(r => r.status === 'active')
            if (state.byEngineer != null) rows = rows.filter(r => r.engineer_id === state.byEngineer)
            return Promise.resolve({ data: rows, error: null }).then(res)
          },
        }
        return self
      },
    }
    const mine = await D.ownerCards(legacy, 7, { activeOnly: true })
    eq('42703 이면 engineer_id 로 다시 묻는다', mine.map(r => r.card_id), [100])
    ok('적용 전에도 돈다(빈 목록이 아니다)', mine.length === 1)
  }

  console.log('\n── ⑤ 같은 묶음 안의 두 장 — 하나만 (중복이 아니라 합침) ──')
  /**
   * 그 범위는 **전부터 좁았다** — ocr-bulk 의 batchDrafts 가 status=draft + 그 묶음 +
   * 담은 사람으로 고른다. 결과는 `dup` 이 아니라 `merged` 다(한 사람이 한 줄로 선다).
   * 이 절은 그 조건이 그대로 남아 있는지 본다 — 범위를 좁히며 함께 바꾸지 않았는지.
   */
  ok('묶음 안 비교는 그 묶음·그 사람·대기만 본다',
    /\.eq\('status', STATUS_DRAFT\)\s*\.eq\('import_batch_id', batchId\)\s*\.eq\('engineer_id', caller\.engineer_id\)/
      .test(BULK))
  ok('그 결과는 합침이다', /reason: 'merged'/.test(BULK))
  ok('합침은 중복과 다른 줄이다', /findPerson\(batchDrafts, row\)/.test(BULK))

  console.log('\n── ⑥ 열쇠 — 휴대폰 → 이메일. 이름·회사는 보지 않는다 ──')
  eq('휴대폰이 같으면 같은 사람',
    D.findDup([{ card_id: 1, name: 'A', mobile: '010-1-2', email: 'x@a.com', registered_at: null }],
      { mobile: '01012', email: 'y@b.com' })?.card_id, 1)
  eq('휴대폰이 없으면 이메일',
    D.findDup([{ card_id: 2, name: 'A', mobile: null, email: 'Hong@Acme.co.kr', registered_at: null }],
      { mobile: '', email: 'hong@acme.co.kr' })?.card_id, 2)
  eq('이름만 같으면 같은 사람이 아니다',
    D.findDup([{ card_id: 3, name: '홍길동', mobile: '010-9-9', email: 'a@a.com', registered_at: null }],
      { mobile: '010-1-1', email: 'b@b.com' }), null)
  eq('열쇠가 둘 다 없으면 중복이 아니다',
    D.findDup([{ card_id: 4, name: 'A', mobile: null, email: null, registered_at: null }],
      { mobile: null, email: null }), null)

  console.log('\n── ⑦ 사람에게 보이는 글자 ──')
  eq('이름과 날짜', V.dupNote('홍길동', '2026-11-20T05:00:00Z'), '내 명함첩에 이미 있음 — 홍길동 · 2026-11-20 등록')
  eq('날짜를 모르면', V.dupNote('홍길동', null), '내 명함첩에 이미 있음 — 홍길동')
  eq('둘 다 모르면', V.dupNote(null, null), '내 명함첩에 이미 있음')
  ok('중복·대기 둘 다 다시 센다', V.needsDupRecheck('dup') && V.needsDupRecheck('wait'))
  ok('그 밖은 다시 세지 않는다',
    !V.needsDupRecheck('approved') && !V.needsDupRecheck('merged')
    && !V.needsDupRecheck('skipped') && !V.needsDupRecheck('failed'))

  console.log('\n── ⑧ 부르는 자리 ──')
  ok('담기가 주인으로 좁힌다', /ownerCards\(supabaseAdmin, ownerId, \{ activeOnly: asDraft \}\)/.test(BULK))
  ok('주인은 화면이 보내고 없으면 담은 사람이다',
    /Number\(form\.get\('owner_engineer_id'\)\) \|\| Number\(caller\.engineer_id\) \|\| null/.test(BULK))
  // ⚠ 범위 없는 조회가 **없다**. 다시 생기면 여기서 걸린다.
  ok('범위 없는 조회가 사라졌다', !/select\('card_id, name, mobile, email'\)\s*\.is\('deleted_at', null\)/.test(BULK))
  ok('다시 세는 길이 있다', /action === 'dup_check'/.test(IMPORT))
  ok('다시 셀 때도 같은 함수다', /ownerCards\(supabaseAdmin, owner, \{ activeOnly: true \}\)/.test(IMPORT))
  ok('읽기가 보낼 때 주인을 묻는다', /ownerId: \(\) => ownerRef\.current/.test(PAGE))
  ok('주인이 바뀌면 다시 센다', /action: 'dup_check', owner_engineer_id: owner, people/.test(PAGE))
  ok('양쪽으로 움직인다',
    /state: 'dup', cardId: null, dupName: h\.name/.test(PAGE)
    && /r\.state === 'dup' \? \{ \.\.\.r, state: 'wait', dupName: null, dupAt: null \}/.test(PAGE))
  ok('「그래도 등록」이 대기로 올린다', /keepAnyway\.current\.add\(row\.page\)/.test(PAGE))
  ok('그 결정은 다시 뒤집히지 않는다', /!keepAnyway\.current\.has\(r\.page\)/.test(PAGE))
  ok('다시 읽어도 그 대기는 남는다', /state === 'none' \|\| state === 'empty' \|\| state === 'dup'/.test(PAGE))

  console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
  process.exit(fails === 0 ? 0 : 1)
}
run().catch(e => { console.error(e); process.exit(1) })
