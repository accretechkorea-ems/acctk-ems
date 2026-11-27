/**
 * **페이지마다 처음 받는 자바스크립트**가 얼마인가 (2026-11-28, 야간5 9-1).
 *
 *   NEXT_DIST_DIR=.next-probe npx next build
 *   node scripts/bundle-report.js --dist=.next-probe
 *
 * ── 왜 손으로 세나 ────────────────────────────────────────────────────────
 *   Next 16 + Turbopack 은 빌드 끝에 **크기 표를 찍지 않는다**(옛 webpack 빌드에는
 *   「First Load JS」 열이 있었다). `app-build-manifest.json` 도 만들지 않는다.
 *
 *   대신 미리 그려 둔 **HTML 이 그 페이지가 부르는 조각을 그대로 적고 있다**
 *   (`.next/server/app/<경로>.html` 의 `<script src="/_next/static/…">`).
 *   그것을 모아 파일 크기를 더한다 — 그 페이지를 처음 열 때 받는 양이다.
 *
 *   숫자는 **gzip 전 바이트**다. 실제로 받는 양은 보통 그 1/3 쯤이다 —
 *   페이지끼리 견주는 데 쓰고 절대값으로 읽지 않는다.
 *
 * 읽기만 한다 — 빌드 결과를 세기만 한다.
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const arg = (name, dflt) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : dflt
}
const DIST = path.join(ROOT, arg('dist', '.next'))
const APP = path.join(DIST, 'server', 'app')
const LIMIT = Number(arg('limit', '300'))

if (!fs.existsSync(APP)) {
  console.error(`빌드 결과가 없다: ${APP}`)
  console.error('먼저 빌드한다 — NEXT_DIST_DIR=.next-probe npx next build')
  process.exit(1)
}

/** 미리 그려 둔 html 전부 — 파일 이름이 곧 경로다. */
const walk = (dir, out = []) => {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    if (fs.statSync(full).isDirectory()) walk(full, out)
    else if (name.endsWith('.html')) out.push(full)
  }
  return out
}
const kb = n => Math.round(n / 1024)
const sizeOf = rel => {
  try { return fs.statSync(path.join(DIST, rel.replace(/^\/_next\//, ''))).size } catch { return 0 }
}

const rows = []
for (const html of walk(APP)) {
  const route = '/' + path.relative(APP, html).replace(/\\/g, '/').replace(/\.html$/, '').replace(/^index$/, '')
  if (route.startsWith('/_')) continue
  const src = fs.readFileSync(html, 'utf8')
  const files = [...new Set([...src.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.js)"/g)].map(m => m[1]))]
  if (files.length === 0) continue
  rows.push({ route, files, bytes: files.reduce((s, f) => s + sizeOf(f), 0) })
}
if (rows.length === 0) { console.error('조각을 하나도 못 찾았다 — 빌드 꼴이 바뀌었을 수 있다'); process.exit(1) }

/** 모든 화면이 함께 받는 조각 — 「공통」으로 따로 센다. */
const counts = new Map()
for (const r of rows) for (const f of r.files) counts.set(f, (counts.get(f) ?? 0) + 1)
const shared = new Set([...counts].filter(([, n]) => n === rows.length).map(([f]) => f))
const sharedBytes = [...shared].reduce((s, f) => s + sizeOf(f), 0)

for (const r of rows) {
  r.own = r.files.filter(f => !shared.has(f))
  r.ownBytes = r.own.reduce((s, f) => s + sizeOf(f), 0)
}
rows.sort((a, b) => b.bytes - a.bytes)

console.log(`# 페이지별 처음 받는 자바스크립트 (${arg('dist', '.next')} · gzip 전)\n`)
console.log(`화면 **${rows.length}개** · 모두가 함께 받는 **공통 ${kb(sharedBytes)}KB**\n`)
console.log('| 화면 | 처음 받는 양 | 그 화면 것 | 조각 수 |')
console.log('|---|--:|--:|--:|')
for (const r of rows) {
  console.log(`| \`${r.route}\`${kb(r.bytes) >= LIMIT ? ' ⚠' : ''} | ${kb(r.bytes)}KB | ${kb(r.ownBytes)}KB | ${r.files.length} |`)
}

const over = rows.filter(r => kb(r.bytes) >= LIMIT)
console.log(`\n${LIMIT}KB 를 넘는 화면: **${over.length}개**\n`)
if (over.length > 0) {
  console.log('| 화면 | 그 화면에서 가장 큰 조각 다섯 |\n|---|---|')
  for (const r of over) {
    const big = r.own.map(f => ({ f, b: sizeOf(f) })).sort((a, b) => b.b - a.b).slice(0, 5)
    console.log(`| \`${r.route}\` | ${big.map(x => `${kb(x.b)}KB`).join(' · ')} |`)
  }
}
