// **브라우저에서 도는 코드가 어디고, 거기서 DB 를 어떻게 만지나** — 한 곳 (2026-12-04).
//
//   ⚠ 이름이 `-check.js` 로 끝나지 않는다. 하네스가 아니라 **하네스들이 쓰는 자**다
//     (scripts/run-checks.js 는 `-check.js` 만 찾아 돌린다 — 그 선을 지킨다).
//
//   scripts/arch-check.js        규칙 1 의 수를 센다
//   scripts/browser-writes-check.js  표별로 **아직 브라우저가 쓰는 자리**를 적는다
//
// ── 왜 한 곳인가 ───────────────────────────────────────────────────────────
//   규칙 1 의 자가 **하루에 세 번 틀렸다**(hooks/ 누락 · lib/ 누락 · 변수 이름).
//   세는 규칙이 두 벌이면 네 번째가 난다. 그래서 「어디가 브라우저인가」를 한 번만 정한다.

const fs = require('fs')
const path = require('path')

/** 그 아래의 ts·tsx 전부. node_modules·.next 는 보지 않는다. */
function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue
    const p = path.join(dir, name)
    if (fs.statSync(p).isDirectory()) walk(p, out)
    else if (/\.tsx?$/.test(name)) out.push(p)
  }
  return out
}

const relOf = (ROOT, p) => path.relative(ROOT, p).split(path.sep).join('/')

/** 주석을 걷은 사본 — 설명문에 든 글자를 세지 않는다. */
/**
 * 주석을 걷은 사본 — 설명문에 든 글자를 코드로 세지 않는다.
 *
 * ⚠ **CRLF 를 먼저 LF 로 바꾼다**(2026-12-04). `.` 은 `\r` 에 맞지 않아서,
 *   줄끝이 CRLF 인 파일에서는 `//` 주석이 **하나도 걷히지 않았다**. 그래서 같은
 *   저장소를 윈도(체크아웃이 CRLF)와 리눅스(LF)에서 재면 **다른 수**가 나왔고,
 *   GitHub Actions 가 그것으로 죽었다 — 규칙 4 가 여기서는 3, CI 에서는 6.
 *   세 파일(Sidebar·PdfViewerModal·RepairInfoModal)이 「ModalOverlay 를 쓰지
 *   않는다」고 **주석에 적어 둔** 덕에 쓰는 것으로 세어지고 있었다.
 */
const codeOf = src => src
  .split('\r\n').join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')

/** app·components·lib·hooks 아래의 모든 파일(레포 기준 경로). */
function allFiles(ROOT) {
  return ['app', 'components', 'lib', 'hooks']
    .filter(d => fs.existsSync(path.join(ROOT, d)))
    .flatMap(d => walk(path.join(ROOT, d)))
    .map(p => relOf(ROOT, p))
}

/**
 * **브라우저에서 도는 파일** — 화면에서 import 로 닿는 곳 전부.
 *
 * 폴더 이름으로 가르면 틀린다 — `lib/opportunityCreate.ts` 는 lib 에 있지만 화면이
 * **브라우저 클라이언트를 넘겨서** 부른다. 그래서 import 를 따라간다.
 *
 * ⚠ `import type` 줄은 따라가지 않는다 — 빌드에서 사라지는 줄이라, 따라가면 서버
 *   전용 파일이 「화면」으로 둔갑한다(components/showroom/MyRequests.tsx 가
 *   lib/approval/showroomUsage.ts 의 **타입만** 가져온다).
 */
function browserFiles(ROOT) {
  const exists = p => fs.existsSync(path.join(ROOT, p))
  const resolve = (fromRel, spec) => {
    let base
    if (spec.startsWith('@/')) base = spec.slice(2)
    else if (spec.startsWith('.')) base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec))
    else return null
    for (const cand of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
      if (/\.tsx?$/.test(cand) && exists(cand)) return cand
    }
    return null
  }
  const seen = new Set()
  const stack = allFiles(ROOT).filter(r => /^(app|components|hooks)\//.test(r) && !/^app\/api\//.test(r))
  while (stack.length) {
    const r = stack.pop()
    if (seen.has(r)) continue
    seen.add(r)
    const src = fs.readFileSync(path.join(ROOT, r), 'utf8')
      .split('\n').filter(l => !/^\s*import\s+type\s/.test(l)).join('\n')
    for (const m of src.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const next = resolve(r, m[1])
      if (next && !seen.has(next)) stack.push(next)
    }
  }
  return seen
}

/** 브라우저 코드가 `from(` 을 부르는 자리 수(읽기·쓰기 모두) — 규칙 1 이 세는 그 수. */
const FROM_RE = /\b(?:supabase|sb)\s*\.\s*from\(/g

/**
 * 브라우저 코드가 **쓰는** 자리 전부 — `{ file, line, table, op }`.
 *
 * `.insert(` 를 먼저 찾고 **거꾸로** 가장 가까운 `from('표')` 를 본다. 앞에서부터
 * 토막을 잘라 보는 방식은 한 토막에 쓰기가 여럿일 때 **하나만 세고 만다**(실제로
 * 그렇게 세어 10건을 2건으로 적을 뻔했다).
 */
function writeSites(ROOT) {
  const browser = browserFiles(ROOT)
  const out = []
  for (const r of allFiles(ROOT)) {
    if (/^app\/api\//.test(r) || !browser.has(r)) continue
    const src = codeOf(fs.readFileSync(path.join(ROOT, r), 'utf8'))
    for (const m of src.matchAll(/\.(insert|update|upsert|delete)\(/g)) {
      const before = src.slice(Math.max(0, m.index - 300), m.index)
      const hits = [...before.matchAll(/\b(?:supabase|sb)\s*\.\s*from\(\s*'([a-z_]+)'\s*\)/g)]
      if (!hits.length) continue
      out.push({
        file: r,
        line: src.slice(0, m.index).split('\n').length,
        table: hits[hits.length - 1][1],
        op: m[1],
      })
    }
  }
  return out
}

/** 표별로 묶는다 — `{ 표: [자리…] }`, 많은 차례. */
function byTable(sites) {
  const map = new Map()
  for (const s of sites) {
    if (!map.has(s.table)) map.set(s.table, [])
    map.get(s.table).push(s)
  }
  return [...map.entries()].sort((a, b) => b[1].length - a[1].length)
}

module.exports = { walk, relOf, codeOf, allFiles, browserFiles, writeSites, byTable, FROM_RE }
