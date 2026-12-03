// 불변 규칙을 **기계로** 지킨다 — docs/ARCHITECTURE.md 의 1·2·3·8 (2026-12-03).
//
//   node scripts/arch-check.js
//
// ── 왜 이 넷인가 ─────────────────────────────────────────────────────────────
//   품질 평가(docs/quality-20261203.md)가 재어 본 것 — 토큰·공용 조회·공용 부품은
//   **잘 만들어져 있는데 복제본에 밀린다**. 규칙을 글로만 두면 그 복제가 계속 는다.
//   그래서 세는 자리를 넷만 골라 **늘지 않게** 막는다.
//
//     1  화면·컴포넌트의 supabase.from( 줄     → 자료 접근 계층이 없다
//     2  DB 타입 생성본이 있나                  → 칸 이름 오타가 런타임에야 드러난다
//     3  직접 hex 가 있는 파일                  → 토큰을 바꿔도 따라오지 않는다
//     8  600줄 넘는 파일                        → 고칠 때 다른 구역을 깨뜨렸는지 모른다
//
// ── 오늘은 「늘지 않게」만이다 ───────────────────────────────────────────────
//   0 으로 만드는 일은 규칙 1·2 를 먼저 깐 뒤에 해야 안전하다. 줄였으면
//   `arch-baseline.json` 의 수도 **같이 내린다** — 올리는 일은 없어야 한다.
//
// ※ 열쇠 없이 서버 없이 돈다 — 글자만 센다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
const ROOT = path.join(__dirname, '..')

const baseline = JSON.parse(fs.readFileSync(path.join(ROOT, 'arch-baseline.json'), 'utf8'))

/** 그 아래의 ts·tsx 전부. node_modules·.next 는 보지 않는다. */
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

const rel = p => path.relative(ROOT, p).split(path.sep).join('/')

/**
 * ── **생성본은 세지 않는다** (2026-12-04) ─────────────────────────────────
 *
 *   `lib/db.types.ts` 는 `npx supabase gen types` 가 만든다 — 5,172줄이고 사람이
 *   고치지 않는다. 규칙 8(600줄)·규칙 3(hex)은 **사람이 건사하는 파일**에 대한
 *   약속이므로 생성본에는 걸지 않는다.
 *   ⚠ 대신 규칙 2 가 **그 파일이 있는지**를 본다 — 지우면 그쪽이 걸린다.
 */
const GENERATED = new Set(['lib/db.types.ts'])
const FILES = ['app', 'components', 'lib', 'hooks']
  .filter(d => fs.existsSync(path.join(ROOT, d)))
  .flatMap(d => walk(path.join(ROOT, d)))

/** 주석을 걷은 사본 — 설명문에 든 글자를 세지 않는다. */
const codeOf = src => src
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')

let fails = 0
const rows = []

/** 하나를 센다. 기준선보다 많으면 실패. */
function gauge(key, label, count, worst) {
  const max = Number(baseline[key])
  const ok = Number.isFinite(max) ? count <= max : false
  if (!ok) fails += 1
  rows.push({ key, label, count, max, ok, worst })
}

/**
 * **브라우저에서 도는 파일** — 화면에서 import 로 닿는 곳 전부 (2026-12-04 ③).
 *
 * 규칙 1 이 「화면이 DB 를 직접 만지나」를 재려면 **어디가 화면인지**를 먼저 알아야
 * 한다. 폴더 이름으로 가르면 틀린다 — `lib/opportunityCreate.ts` 는 lib 에 있지만
 * 브라우저가 **브라우저 클라이언트를 넘겨서** 부른다.
 *
 * 그래서 import 를 따라간다. 씨앗은 `app/`(api 제외)·`components/`·`hooks/` 전부이고,
 * 거기서 닿는 `lib/*` 도 브라우저 코드다. `app/api/` 에서만 닿는 lib 파일은 서버다.
 */
const browserFiles = (() => {
  const seen = new Set()
  const stack = FILES.map(rel).filter(r => /^(app|components|hooks)\//.test(r) && !/^app\/api\//.test(r))
  const exists = p => fs.existsSync(path.join(ROOT, p))
  /** `@/lib/x` · `./x` · `../x` → 레포 안 경로(확장자를 붙여 가며 찾는다). */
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
  while (stack.length) {
    const r = stack.pop()
    if (seen.has(r)) continue
    seen.add(r)
    /**
     * ⚠ **타입만 가져오는 줄은 따라가지 않는다.** `import type { X } from '…'` 는
     *   빌드에서 사라진다 — 그 줄을 따라가면 서버 전용 파일이 「브라우저 코드」가 된다
     *   (components/showroom/MyRequests.tsx 가 lib/approval/showroomUsage.ts 의 **타입만**
     *    가져온다. 따라갔더니 그 파일의 쓰기 10자리가 화면 몫으로 세어졌다).
     */
    const src = fs.readFileSync(path.join(ROOT, r), 'utf8')
      .split('\n').filter(l => !/^\s*import\s+type\s/.test(l)).join('\n')
    for (const m of src.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const next = resolve(r, m[1])
      if (next && !seen.has(next)) stack.push(next)
    }
  }
  return seen
})()

// ── 규칙 1 — 브라우저에서 도는 코드가 DB 를 직접 만진다 ────────────────────
{
  let n = 0
  const worst = []
  for (const f of FILES) {
    const r = rel(f)
    /**
     * ⚠ **세는 범위를 세 번 고쳤다.** 같은 구멍을 세 번 만났다 —
     *
     *   2026-12-04 ① hooks/ 가 빠져 있었다. useOpportunityCrud.ts 가 아홉 자리에서
     *     직접 쓰고 있었는데 그 자리를 라우트로 옮겨도 이 수가 **128 그대로**였다.
     *   2026-12-04 ② lib/ 도 빠져 있었다. lib/quoteMutations.ts 의 쓰기를 라우트로
     *     옮겼는데 이번에도 수가 **꿈쩍하지 않았다**(219 그대로).
     *   2026-12-04 ③ **변수 이름으로 갈라 놓고 있었다.** `supabase.from(` 만 세고
     *     `sb.from(` 은 「서버 전용 파일의 꼴」이라고 적어 두었는데, 그것이 틀렸다 —
     *     `lib/opportunityCreate.ts` 는 화면이 **브라우저 클라이언트를 sb 로 넘겨서**
     *     부른다(components/forecast/OpportunityCreateModal.tsx:433). 업체·담당자를
     *     만드는 쓰기 여섯 자리가 **한 번도 세어지지 않았다.**
     *
     *   셋 다 「옮겼는데 수가 안 변한다」 또는 「있는데 안 보인다」로 드러났다 —
     *   **측정이 일을 못 보고 있다는 표**다. 코드를 보기 전에 세는 자리를 의심한다.
     *
     * 이제 **import 로 화면에 닿는 파일**에서 `supabase.from(` 과 `sb.from(` 을 함께
     * 센다. `app/api/` 에서만 닿는 lib 파일(adminEvents·quoteDelete 등)은 서버라 빠진다.
     */
    if (!/^(app|components|hooks|lib)\//.test(r)) continue
    if (/^app\/api\//.test(r)) continue
    if (!browserFiles.has(r)) continue
    const hits = (codeOf(fs.readFileSync(f, 'utf8')).match(/\b(?:supabase|sb)\s*\.\s*from\(/g) || []).length
    if (hits > 0) { n += hits; worst.push([r, hits]) }
  }
  worst.sort((a, b) => b[1] - a[1])
  gauge('screenFromCalls', '규칙 1 — 화면의 supabase.from(', n, worst.slice(0, 5))
}

// ── 규칙 2 — DB 타입 생성본 ────────────────────────────────────────────────
//   `supabase gen types` 가 만든 파일이 있나. 있으면 0, 없으면 1(= 아직 빚이다).
{
  const CANDIDATES = ['lib/db.types.ts', 'lib/database.types.ts', 'lib/supabase/database.types.ts', 'types/database.types.ts']
  const found = CANDIDATES.find(c => fs.existsSync(path.join(ROOT, c))) ?? null
  gauge('missingDbTypes', '규칙 2 — DB 타입 생성본이 없다', found ? 0 : 1, found ? [[found, 1]] : [])
}

// ── 규칙 3 — 직접 hex 가 있는 파일 ─────────────────────────────────────────
//   토큰을 **정하는** 파일은 뺀다(거기가 값이 사는 자리다).
{
  const TOKEN_FILES = new Set([
    'lib/textTokens.ts', 'components/common/ui.ts', 'lib/radius.ts',
    'lib/categoryColors.ts', 'lib/chartColors.ts',
  ])
  let n = 0
  const worst = []
  for (const f of FILES) {
    const r = rel(f)
    if (TOKEN_FILES.has(r) || GENERATED.has(r)) continue
    const hits = (codeOf(fs.readFileSync(f, 'utf8')).match(/#[0-9a-fA-F]{3,8}\b/g) || []).length
    if (hits > 0) { n += 1; worst.push([r, hits]) }
  }
  worst.sort((a, b) => b[1] - a[1])
  gauge('hexFiles', '규칙 3 — 직접 hex 가 있는 파일', n, worst.slice(0, 5))
}

// ── 규칙 4 — 공용 부품을 쓰지 않는 **손으로 쓴 모달** ──────────────────────
//
//   ⚠ 1부는 이것을 `position: 'fixed'` **파일 수**로 셌고 13 이라 적었다.
//     그 수는 모달을 세지 않는다 — 토스트·툴팁·팝오버·지도 필터·사이드바·뷰어가
//     모두 fixed 를 쓴다. 13 중 **6 은 이미 ModalCard/ModalOverlay 를 쓴다**.
//
//   그래서 모달의 표를 셋으로 좁혔다 —
//     ① position: 'fixed'   ② 화면 전체를 덮는 막(inset: 0)   ③ 공용 부품을 안 쓴다
//   ②가 가른다: 막이 있으면 「뒤를 막고 떠 있는 것」이고 그것이 모달이다.
//   토스트·툴팁·팝오버는 막이 없다.
//
//   `components/common/` 은 **뺀다** — 거기가 부품이 사는 자리다(규칙 3 이 토큰
//   파일을 빼는 것과 같은 태도다).
{
  const MODAL_PARTS = /ModalCard|ModalOverlay/
  let n = 0
  const worst = []
  for (const f of FILES) {
    const r = rel(f)
    if (!/\.tsx$/.test(r)) continue
    if (r.startsWith('components/common/')) continue
    const src = codeOf(fs.readFileSync(f, 'utf8'))
    if (!/position:\s*'fixed'/.test(src)) continue
    if (!/inset: 0/.test(src)) continue
    if (MODAL_PARTS.test(src)) continue
    n += 1
    worst.push([r, (src.match(/position:\s*'fixed'/g) || []).length])
  }
  worst.sort((a, b) => b[1] - a[1])
  gauge('handRolledModals', '규칙 4 — 공용 부품 없는 손수 모달', n, worst)
}

// ── 규칙 8 — 600줄 넘는 파일 ───────────────────────────────────────────────
{
  const LIMIT = 600
  const over = []
  for (const f of FILES) {
    if (GENERATED.has(rel(f))) continue
    const lines = fs.readFileSync(f, 'utf8').split('\n').length
    if (lines > LIMIT) over.push([rel(f), lines])
  }
  over.sort((a, b) => b[1] - a[1])
  gauge('bigFiles', `규칙 8 — ${LIMIT}줄 넘는 파일`, over.length, over.slice(0, 5))
}

// ── 적는다 ─────────────────────────────────────────────────────────────────
console.log('불변 규칙 — 기준선 견주기 (docs/ARCHITECTURE.md)\n')
for (const r of rows) {
  const mark = r.ok ? 'OK  ' : 'FAIL'
  const cmp = r.count === r.max ? '=' : r.count < r.max ? '↓' : '↑'
  console.log(`${mark} ${r.label.padEnd(34)} ${String(r.count).padStart(5)} ${cmp} 기준선 ${r.max}`)
  for (const [f, n] of r.worst) console.log(`       ${String(n).padStart(5)}  ${f}`)
}

const less = rows.filter(r => r.count < r.max)
if (less.length > 0) {
  console.log('\n줄었다 — arch-baseline.json 의 수도 **같이 내려라**:')
  for (const r of less) console.log(`  "${r.key}": ${r.count},   (지금 ${r.max})`)
}

console.log(fails === 0 ? '\n기준선 안이다' : `\n${fails}건이 기준선을 넘었다 — 늘린 자리를 되돌려라`)
process.exit(fails === 0 ? 0 : 1)
