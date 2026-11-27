// 아이콘 — **한 곳 · 크기 셋 · stroke 2** (2026-11-28, 야간5 7).
//
//   node scripts/icon-unify-check.js
//
// 조사(7-1, docs/icon-audit-20261128.md)에서 본 것:
//   인라인 SVG 114개 · 파일 54개 · 아이콘 라이브러리 **없음**(전부 손수 그린 것)
//   크기가 **열여섯 가지**(10~38) · stroke 가 **일곱 가지**(1.5~3)
//   거기에 그림 이모지(🎯 🗑️ 👥 🏢 📋 …)가 아이콘 자리에 섞여 있었다.
//
// 지키는 약속
//   ① 공용 부품 `components/common/Icon.tsx` 가 있고, 크기는 **셋**(14·16·20)뿐이다.
//   ② stroke 는 **2** 하나다. 색은 글자색을 따른다(currentColor).
//   ③ **그림 이모지를 아이콘 자리에 쓰지 않는다** — 남아 있는 자리는 아래 「둘 뿐」이다.
//   ④ 패키지를 새로 깔지 않았다(lucide-react 미설치 그대로).
//
// 키도 서버도 없이 돈다.

const load = module.require.bind(module)
const path = load('path')
const fs = load('fs')
const ROOT = path.join(__dirname, '..')
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')

const fails = []
let total = 0
const ok = (name, got, want = true) => {
  total += 1
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
  if (!same) fails.push(name)
}

console.log('── ① 공용 부품 ──')
const I = read('components/common/Icon.tsx')
ok('크기 토큰은 셋', /export const ICON_SIZE = \{ sm: 14, md: 16, lg: 20 \} as const/.test(I))
ok('stroke 는 2 하나', /export const ICON_STROKE = 2/.test(I))
ok('색은 글자색을 따른다', /stroke=\{color \?\? 'currentColor'\}/.test(I))
ok('viewBox 는 24 하나', (I.match(/viewBox="0 0 24 24"/g) || []).length, 1)
ok('선 끝·이음은 round', /strokeLinecap="round" strokeLinejoin="round"/.test(I))
ok('글자가 옆에 있으면 두 번 읽히지 않는다(aria-hidden)', /aria-hidden=\{label \? undefined : true\}/.test(I))

console.log('── ② 새 패키지를 깔지 않았다 ──')
const pkg = JSON.parse(read('package.json'))
const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
ok('아이콘 라이브러리가 없다', deps.filter(d => /lucide|heroicons|react-icons|feather|phosphor/i.test(d)), [])

console.log('── ③ 그림 이모지 ──')
const walk = (dir, out = []) => {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const full = path.join(dir, name)
    if (fs.statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(name)) out.push(full)
  }
  return out
}
const rel = f => path.relative(ROOT, f).split(path.sep).join('/')
// 그림 이모지만 본다 — 타이포 기호(✕ … → ＋ ▾ ⋮ ‹ ›)는 **글자**이지 그림이 아니다.
// 그림 이모지 = 그림문자 영역 + 색이 입혀져 나오는 둘(✅ ✏). ✕ ✓ ✎ 같은 **타이포 기호**는
// 글자이지 그림이 아니다 — 디자인 규칙이 막는 것은 「이모지를 아이콘으로」다.
const PICT = /[\u{1F300}-\u{1FAFF}\u{2705}\u{270F}]/u
const hits = []
for (const f of ['app', 'components', 'lib'].flatMap(d => walk(path.join(ROOT, d)))) {
  read(rel(f)).split(/\r?\n/).forEach((line, i) => {
    const t = line.trim()
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return
    if (PICT.test(line)) hits.push(`${rel(f)}:${i + 1}`)
  })
}
/**
 * 남겨 둔 자리 — **고칠 수 없거나 아이콘이 아닌 것**이다.
 *   · `<option>` 안 — HTML 이 option 속에 요소를 두지 못하게 한다. 글자만 들어간다.
 *   · 알림 제목 — 화면 그림이 아니라 **메시지 글자**다(알림 목록·메일에 그대로 실린다).
 *   · `✓` — 타이포 기호다(그림 이모지가 아니다). 단계 번호 자리에 숫자 대신 선다.
 */
const ALLOWED = [
  'app/sales/page.tsx', 'components/dashboard/MyQuotesPanel.tsx',  // <option> 둘씩
  'app/api/purchase-order/route.ts',                               // 알림 제목 다섯
  'app/cards/import/page.tsx', 'app/purchase/page.tsx',            // ✓
]
const bad = hits.filter(h => !ALLOWED.includes(h.split(':')[0]))
ok('아이콘 자리에 그림 이모지가 없다', bad, [])
console.log(`     (남은 자리 ${hits.length}곳 — 전부 위 네 가지 까닭)`)

console.log('── ④ 바꾼 자리 ──')
const ADMIN = read('app/admin/page.tsx')
ok('관리 화면이 공용 아이콘을 쓴다', /import Icon from '@\/components\/common\/Icon'/.test(ADMIN))
ok('카드 머리 열 자리', (ADMIN.match(/<Icon name="\w+" size="lg" \/><\/div>/g) || []).length, 10)
ok('창 제목 여덟 자리', (ADMIN.match(/alignItems: 'center', gap: 7 \}\}><Icon name=/g) || []).length, 8)
ok('fontSize 28 이모지 줄이 남아 있지 않다', /fontSize: 28, marginBottom: 12 \}\}>[^<]/.test(ADMIN), false)
for (const f of ['app/sales/page.tsx', 'components/dashboard/MyQuotesPanel.tsx']) {
  const s = read(f)
  ok(`${f.split('/').pop()} 가 공용 아이콘을 쓴다`, /import Icon from '@\/components\/common\/Icon'/.test(s))
  ok(`${f.split('/').pop()} — 발주서 칸의 두 그림이 SVG 다`,
    /<Icon name="file" size="lg" \/>/.test(s) && /<Icon name="folder" size="lg" \/>/.test(s))
}
ok('실적 표의 메모 표가 SVG 다', /<Icon name="memo" size="sm" label="메모 있음" \/>/.test(read('app/sales/page.tsx')))

if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 아이콘 통일(검사 ${total}개 · 실패 0)`)
