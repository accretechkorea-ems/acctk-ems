// 임베드에 **FK 이름이 박혀 있나** — PGRST201 재발 방지 (2026-11-30)
//
//   node scripts/embed-hint-check.js
//
// ── 무슨 일이 두 번 있었나 ──────────────────────────────────────────────────
//   ① 11-30 아침 — sales_opportunities 에 `created_by → engineers` 가 생기자
//      engineers 로 가는 길이 둘이 되어, `engineers(name, position)` 임베드가
//      **PGRST201** 로 거절됐다. 포캐스트 화면이 통째로 비었다.
//   ② 11-30 저녁 — db/opportunity_create_rpc_20261130.sql 이 `partner_id → customers`
//      를 더하자 **똑같은 일**이 customers 임베드에서 났다.
//
//   둘 다 「FK 를 하나 더 달았다」는 한 가지 원인이다. 사람이 기억해서 막을 일이 아니다.
//
// ── 이 하네스가 하는 일 ─────────────────────────────────────────────────────
//   ⓐ 저장소의 SQL(db/*.sql · 루트 *.sql)에서 「표 A → 표 B」 FK 를 전부 뽑는다.
//   ⓑ 한 쌍 (A, B) 에 FK 가 **둘 이상**이면 그 임베드는 **모호**하다.
//   ⓒ 코드에서 `.from('A')` … `.select('… B(…) …')` 를 찾아, 모호한 B 가 **힌트 없이**
//      들어 있으면 실패한다. 바른 꼴: `B!A_col_fkey(…)` · 별칭이 필요하면
//      `partner:customers!sales_opportunities_partner_id_fkey(…)`.
//
//   지금 저장소에서 **0건**이어야 통과다.
//
// ── 저장소 밖에서 만들어진 FK ───────────────────────────────────────────────
//   오래된 표(customers · sales_opportunities · quotes …)는 Supabase 화면에서 만들어져
//   **어느 SQL 파일에도 없다**. 그 FK 를 모르면 ⓑ 가 「FK 하나뿐」으로 잘못 세고, 바로
//   이번 사고를 놓친다. 그래서 **운영 DB 에서 읽어 확인한 것**만 아래 KNOWN_FK 에 적어
//   둔다(2026-11-30 PostgREST 오류 메시지의 details 로 확인). 새 FK 를 SQL 로 더할 때는
//   여기 적을 필요가 없다 — ⓐ 가 읽는다.
//
// ── 한계 ────────────────────────────────────────────────────────────────────
//   select 문자열이 **변수 하나로** 통째로 넘어가는 자리(`.select(COLS)`)는 보지 못한다.
//   템플릿 안에 끼운 조각(`${CUSTOMER_NAME_SELECT}`)은 그 자리의 깊이로 세므로 괜찮다.

const fs = require('fs')
const path = require('path')
const ROOT = path.join(__dirname, '..')

let fails = 0
const ok = (name, cond, hint) => {
  if (cond) console.log(`OK   ${name}`)
  else { fails++; console.error(`FAIL ${name}${hint ? `  — ${hint}` : ''}`) }
}

// ── ⓐ SQL 에서 FK 뽑기 ─────────────────────────────────────────────────────
/** 「A → B」 가 몇 개인가. 열쇠는 `A→B`. */
const fkCount = new Map()
/** 그 FK 가 어디서 왔나 — 실패 메시지에 적는다. */
const fkWhere = new Map()

const addFk = (a, b, where) => {
  if (!a || !b || a === b) return
  const key = `${a}→${b}`
  fkCount.set(key, (fkCount.get(key) ?? 0) + 1)
  fkWhere.set(key, [...(fkWhere.get(key) ?? []), where])
}

/**
 * 운영 DB 에 있지만 저장소 SQL 에는 없는 FK. 위 머리말 참고 —
 * 2026-11-30 PostgREST 의 PGRST201 details 로 확인한 것만 적는다.
 */
const KNOWN_FK = [
  ['sales_opportunities', 'customers', 'customer_id (DB 확인 2026-11-30)'],
  ['sales_opportunities', 'engineers', 'engineer_id (DB 확인 2026-11-30)'],
  ['sales_opportunities', 'engineers', 'created_by (DB 확인 2026-11-30)'],
  ['quotes', 'customers', 'customer_id (DB 확인 2026-11-30)'],
  ['quotes', 'customers', 'dealer_id (DB 확인 2026-11-30)'],
]
for (const [a, b, w] of KNOWN_FK) addFk(a, b, w)

const sqlFiles = [
  ...fs.readdirSync(path.join(ROOT, 'db')).filter(f => f.endsWith('.sql')).map(f => `db/${f}`),
  ...fs.readdirSync(ROOT).filter(f => f.endsWith('.sql')),
]
const bare = t => String(t).replace(/^public\./, '').replace(/["']/g, '')
for (const rel of sqlFiles) {
  const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8')
  // 주석을 걷는다 — 설명에 적힌 references 를 FK 로 세면 안 된다.
  const sql = raw.split(/\r?\n/).filter(l => !/^\s*--/.test(l)).join('\n')
  for (const stmt of sql.split(';')) {
    const m = /\b(?:create\s+table(?:\s+if\s+not\s+exists)?|alter\s+table(?:\s+only)?)\s+([a-z_."]+)/i.exec(stmt)
    if (!m) continue
    const a = bare(m[1])
    for (const r of stmt.matchAll(/\breferences\s+([a-z_."]+)\s*\(/gi)) addFk(a, bare(r[1]), rel)
  }
}

const ambiguous = new Map()
for (const [key, n] of fkCount) if (n >= 2) ambiguous.set(key, n)

console.log('\n── ① 임베드가 모호해진 쌍 ──')
for (const [key, n] of [...ambiguous].sort()) {
  console.log(`     ${key} — FK ${n}개 (${(fkWhere.get(key) ?? []).join(' · ')})`)
}
ok('모호한 쌍을 찾아낸다(없으면 이 하네스가 할 일이 없다)', ambiguous.size > 0)

// ── ⓒ 코드 훑기 ────────────────────────────────────────────────────────────
const SKIP_DIR = new Set(['node_modules', '.next', '.next-perf', '.git'])
const files = []
const walk = d => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) walk(path.join(d, e.name)); continue }
    if (/\.(ts|tsx)$/.test(e.name)) files.push(path.join(d, e.name))
  }
}
for (const d of ['app', 'components', 'hooks', 'lib']) walk(path.join(ROOT, d))

/** `.select(` 뒤에 바로 오는 문자열 하나를 꺼낸다. 없으면 null. */
function selectArg(text, from) {
  let i = from
  while (i < text.length && /\s/.test(text[i])) i++
  const q = text[i]
  if (q !== "'" && q !== '"' && q !== '`') return null
  let out = ''
  for (i++; i < text.length; i++) {
    const c = text[i]
    if (c === '\\') { out += text[i + 1] ?? ''; i++; continue }
    if (c === q) return out
    out += c
  }
  return null
}

/** select 문자열의 **맨 바깥 임베드** 이름들. 중첩(B 안의 C)은 B 의 몫이라 세지 않는다. */
function topEmbeds(sel) {
  const out = []
  let depth = 0
  let word = ''
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i]
    if (c === '(') {
      if (depth === 0 && word.trim()) out.push(word.trim())
      depth++
      word = ''
      continue
    }
    if (c === ')') { depth = Math.max(0, depth - 1); word = ''; continue }
    if (depth > 0) continue
    if (c === ',') { word = ''; continue }
    word += c
  }
  return out
}

const offenders = []
for (const f of files) {
  const rel = path.relative(ROOT, f).split(path.sep).join('/')
  const text = fs.readFileSync(f, 'utf8')
  for (const m of text.matchAll(/\.from\(\s*['"]([a-z_]+)['"]\s*\)/g)) {
    const a = m[1]
    const tail = text.slice(m.index, m.index + 900)
    const si = tail.indexOf('.select(')
    if (si < 0) continue
    const sel = selectArg(text, m.index + si + '.select('.length)
    if (!sel) continue
    for (const raw of topEmbeds(sel)) {
      // `별칭:표` · `표!제약` 둘 다 올 수 있다.
      const afterAlias = raw.includes(':') ? raw.slice(raw.indexOf(':') + 1) : raw
      if (afterAlias.includes('!')) continue                 // 힌트가 박혀 있다
      const b = afterAlias.trim()
      if (!/^[a-z_]+$/.test(b)) continue                     // 칸 이름으로 거는 임베드(parent:parent_customer_id)
      if (ambiguous.has(`${a}→${b}`)) {
        offenders.push(`${rel} :: from('${a}') … ${b}(…) — 힌트가 없다`)
      }
    }
  }
}

console.log('\n── ② 힌트 없는 임베드 ──')
for (const o of offenders) console.error(`     ${o}`)
ok('힌트 없는 임베드 0건', offenders.length === 0, `${offenders.length}건`)

console.log('\n── ③ 규칙이 적혀 있다 ──')
const DOC = fs.readFileSync(path.join(ROOT, 'docs/checks.md'), 'utf8')
ok('FK 를 더하는 SQL 은 같은 커밋에서 임베드를 고친다',
  /FK[\s\S]{0,80}같은 커밋[\s\S]{0,80}임베드/.test(DOC))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
