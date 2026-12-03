// 코드가 **있는 칸만** 부르나 — 생성본과 견준다 (2026-12-04).
//
//   node scripts/db-columns-check.js
//
// ── 왜 ───────────────────────────────────────────────────────────────────────
//   `lib/db.types.ts` 가 생기기 전에는 칸 이름 오타가 **런타임에야** 드러났다.
//   2026-12-03 조사에서 `devices.kind`·`customers.business`·`customers.group_kind` 가
//   **없는 칸**임이 밝혀졌는데(docs/analytics-data-20261203.md), 코드가 그 이름으로
//   조회했다면 타입 검사는 그대로 통과했을 것이다 — `select()` 에 **글자**를 넘기기 때문이다.
//
//   이 하네스가 그 자리를 막는다: 소스의 `.from('표').select('칸, 칸, …')` 를 모아
//   **생성본에 그 칸이 있나**를 본다.
//
// ── 무엇을 보고 무엇을 넘기나 ───────────────────────────────────────────────
//   본다   — `from('표')` 과 같은 사슬에 있는 `select('…')` 의 **맨 칸 이름**들
//   넘긴다 — 임베드(`customers(...)`)·별칭(`a:b`)·집계(`count`)·`*`·글자 안의 공백,
//            그리고 `select(변수)` 처럼 **글자가 아닌** 것(알 수 없다)
//
// ※ 열쇠 없이 서버 없이 돈다 — 글자만 센다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
const ROOT = path.join(__dirname, '..')

// ── 생성본에서 {표 → 칸 집합} ──────────────────────────────────────────────
const dts = fs.readFileSync(path.join(ROOT, 'lib/db.types.ts'), 'utf8')
/**
 * 생성본의 꼴 —
 *   public: { Tables: { 표이름: { Row: { 칸: 꼴 … }, Insert: …
 * `Row` 블록만 읽는다(Insert·Update 는 같은 칸이고 선택성만 다르다).
 */
function schemaOf(src) {
  const out = new Map()
  const re = /^ {6}(\w+): \{$/gm
  let m
  while ((m = re.exec(src))) {
    const table = m[1]
    const rowAt = src.indexOf('        Row: {', m.index)
    if (rowAt < 0) continue
    const end = src.indexOf('\n        }', rowAt)
    if (end < 0) continue
    const body = src.slice(rowAt, end)
    const cols = new Set(
      [...body.matchAll(/^ {10}(\w+)(\??):/gm)].map(x => x[1]),
    )
    if (cols.size > 0) out.set(table, cols)
  }
  return out
}
const SCHEMA = schemaOf(dts)

// ── 소스에서 (표, 칸들) 짝을 모은다 ────────────────────────────────────────
function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue
    const p = path.join(dir, name)
    const st = fs.statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (/\.tsx?$/.test(name)) out.push(p)
  }
  return out
}
const FILES = ['app', 'components', 'lib', 'hooks']
  .filter(d => fs.existsSync(path.join(ROOT, d)))
  .flatMap(d => walk(path.join(ROOT, d)))

/** 주석을 걷은 사본 — 설명문에 든 글자를 세지 않는다. */
const codeOf = src => src
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')

/**
 * `select('…')` 의 글자에서 **맨 칸 이름**만 뽑는다.
 * 임베드는 괄호째 걷고(`customers(a,b)`), 별칭은 뒤쪽을 쓰고(`별칭:칸`),
 * 집계·`*`·빈 토막은 버린다.
 */
function columnsOf(sel) {
  let s = sel
  // 임베드 괄호를 안쪽부터 걷는다.
  for (let i = 0; i < 8; i++) {
    const next = s.replace(/\w+\s*(?:!\w+)?\([^()]*\)/g, '')
    if (next === s) break
    s = next
  }
  return s.split(',')
    .map(t => t.trim())
    .filter(Boolean)
    .map(t => (t.includes(':') ? t.slice(t.indexOf(':') + 1).trim() : t))
    .map(t => t.replace(/^\.\.\./, '').trim())
    .filter(t => t && t !== '*' && !/[(){}$`\s]/.test(t) && !/^count$/.test(t))
}

/** `.from('표')` 과 같은 사슬의 `.select('글자')` 를 짝지어 모은다. */
function pairsOf(src) {
  const out = []
  const re = /\.from\(\s*'([a-z_0-9]+)'\s*\)([\s\S]{0,400})/g
  let m
  while ((m = re.exec(src))) {
    const table = m[1]
    const tail = m[2]
    // 그 사슬 안의 첫 select 만 본다(다음 .from 이 나오면 멈춘다).
    const stop = tail.indexOf('.from(')
    const scope = stop >= 0 ? tail.slice(0, stop) : tail
    const sel = /\.select\(\s*'([^']*)'/.exec(scope)
    if (sel) out.push({ table, sel: sel[1] })
  }
  return out
}

let fails = 0
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}

console.log('생성본 — 표·뷰', SCHEMA.size, '개\n')

// ── ① 없는 표를 부르나 ─────────────────────────────────────────────────────
/**
 * ── **일부러 묻는 탐지는 뺀다** ───────────────────────────────────────────
 *
 *   「그 칸이 DB 에 있나」를 42703 으로 묻는 자리가 있다(적용 전에도 돌게 하는 사다리).
 *   그 조회는 **없는 칸을 일부러** 부르므로 여기서 세면 안 된다.
 *
 *   ⚠ 2026-12-04 — `quotes.dealer_stock` 이 그 하나다. 그런데 재어 보니 그 칸이
 *     **정말 없다**: db/quotes_dealer_stock_20261130.sql 이 APPLIED.md 에 「12-01
 *     적용」으로 적혀 있는데 운영 DB 에 없다(42703). **기록이 틀렸다** —
 *     docs/sql-pending-20261203.md 가 찾은 네 건에 이어지는 **다섯째**다.
 *     그래서 이 목록은 「탐지라서 뺀다」가 아니라 **「아직 없는 칸이라 뺀다」**이고,
 *     Kevin 이 그 SQL 을 돌리면 **이 줄을 지워야 한다**(하네스가 알려 준다).
 */
const PROBES = new Set(['quotes.dealer_stock'])

const badTables = new Map()
const badCols = new Map()
let checked = 0
for (const f of FILES) {
  const rel = path.relative(ROOT, f).split(path.sep).join('/')
  const src = codeOf(fs.readFileSync(f, 'utf8'))
  for (const { table, sel } of pairsOf(src)) {
    const cols = SCHEMA.get(table)
    if (!cols) {
      // auth 스키마(`auth.users`)나 생성본에 없는 것 — 표 이름만 모아 둔다.
      const list = badTables.get(table) ?? []
      list.push(rel)
      badTables.set(table, list)
      continue
    }
    for (const c of columnsOf(sel)) {
      checked += 1
      if (!cols.has(c)) {
        if (PROBES.has(`${table}.${c}`)) continue
        const key = `${table}.${c}`
        const list = badCols.get(key) ?? []
        list.push(rel)
        badCols.set(key, list)
      }
    }
  }
}

console.log('── ① 생성본에 없는 표를 부르는 자리 ──')
ok(`없는 표 ${badTables.size}개`, badTables.size === 0,
  [...badTables].map(([t, fs2]) => `${t} (${[...new Set(fs2)].join(', ')})`).join(' · '))

console.log(`\n── ② 없는 칸을 부르는 자리 (칸 ${checked}개를 봤다) ──`)
ok(`없는 칸 ${badCols.size}개`, badCols.size === 0,
  [...badCols].map(([k, fs2]) => `${k} (${[...new Set(fs2)].join(', ')})`).join(' · '))
if (badCols.size > 0) {
  for (const [k, fs2] of badCols) console.log(`       ${k.padEnd(40)} ${[...new Set(fs2)].join(', ')}`)
}

// ── ③ 생성본이 쓸 만한가 ───────────────────────────────────────────────────
console.log('\n── ③ 생성본 ──')
ok('Database 꼴을 내보낸다', /export type Database = \{/.test(dts))
ok('public 스키마가 있다', SCHEMA.has('quotes') && SCHEMA.has('customers'))
ok('손으로 고친 흔적이 없다(머리글이 생성본 그대로다)',
  /instead of createClient<Database/.test(dts))
// 2026-12-03 조사에서 **없는 칸**으로 밝혀진 셋 — 생성본도 그렇게 말해야 한다.
ok('devices.kind 는 없다', !SCHEMA.get('devices')?.has('kind'))
ok('customers.business 는 없다', !SCHEMA.get('customers')?.has('business'))
ok('customers.group_kind 는 없다', !SCHEMA.get('customers')?.has('group_kind'))
ok('sales_opportunities.business 는 **있다**', !!SCHEMA.get('sales_opportunities')?.has('business'))
ok('quote_items.group_kind 는 **있다**', !!SCHEMA.get('quote_items')?.has('group_kind'))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
