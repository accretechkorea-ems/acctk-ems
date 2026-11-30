/**
 * **고객사 화면에 검색칸이 몇 개 보이나** (2026-11-30, 단건 1).
 *
 *   node scripts/dup-search-measure.js --tag=before
 *   node scripts/dup-search-measure.js --tag=after
 *
 * PC(1440)와 폰(390)에서 지도 보기·목록 보기를 열고, **보이는 검색칸을 전부** 적는다.
 *
 * 약속: 고객사 화면의 검색칸은 **패널 머리줄(PanelHeader)에 하나뿐**이다
 * (2026-11-25). 지도 열의 칸(`.sidebar-search`)은 어느 폭에서도 보이지 않는다 —
 * 폰에서는 둘이 위아래로 겹쳤고, PC 에서는 같은 일을 하는 칸이 둘이 된다.
 *
 * 왼쪽 메뉴의 「검색 Ctrl K」는 **다른 것**이다(화면 전체를 찾는 칸) — 세지 않는다.
 *
 * 읽기만 한다. .env.local 의 값은 찍지 않는다.
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const arg = (name, dflt) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : dflt
}
const BASE = arg('base', 'http://localhost:3000')
const TAG = arg('tag', 'after')
const OUT = path.join(ROOT, `docs/dup-search-${TAG}.json`)
const SHOTS = path.join(ROOT, 'docs/screens-single-20261130')

const env = {}
for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim())
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
}

/**
 * 볼 자리 — 폭 × 보기. `회사를_연다` 면 목록 트리의 첫 회사를 눌러 pane 을 띄운다
 * (pane 머리의 ← 는 pane 이 열려야 생긴다).
 */
const SPOTS = [
  ['PC-지도', 1440, 900, '/?view=map', false],
  ['PC-목록', 1440, 900, '/?view=list', false],
  ['PC-회사pane', 1440, 900, '/?view=list', true],
  ['폰-지도', 390, 844, '/?view=map', false],
  ['폰-목록', 390, 844, '/?view=list', false],
  // ⚠ 이 자리가 **고침이 만들 수 있는 위험**을 지킨다 — 폰의 ← 는 목록으로 돌아가는
  //   **유일한 길**이다(고른 것이 있으면 좌 패널이 숨는다). 1 이어야 한다.
  ['폰-회사pane', 390, 844, '/?view=list', true],
]

/**
 * 보이는 입력칸을 전부 모은다 — 어디에 있는 칸인지(지도 열 / 패널 머리줄 / 왼쪽 메뉴)
 * 와 자리를 함께 적는다. 「보인다」는 **폭·높이가 있고 display 가 none 이 아니다**.
 */
const LOOK = `(() => {
  const out = []
  for (const el of document.querySelectorAll('input[placeholder]')) {
    const b = el.getBoundingClientRect()
    if (b.width === 0 || b.height === 0) continue
    const where =
      el.closest('.sidebar-search') ? '지도 열(.sidebar-search)'
      : el.closest('.ems-sidebar, .ems-drawer-wrap') ? '왼쪽 메뉴(전체 검색)'
      : el.closest('.side-panel') ? '패널 머리줄'
      : '그 밖'
    out.push({
      어디: where,
      글귀: el.placeholder,
      자리: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width) },
    })
  }
  out.sort((a, b) => a.자리.y - b.자리.y)
  const 고객사검색 = out.filter(o => o.어디 === '지도 열(.sidebar-search)' || o.어디 === '패널 머리줄')
  // pane 머리의 ← 는 **폰 전용**이다 — 넓은 화면에 보이면 안 된다.
  const back = [...document.querySelectorAll('.pane-back')].filter(el => {
    const b = el.getBoundingClientRect()
    return b.width > 0 && b.height > 0
  }).length
  return { 보이는_입력칸: out, 고객사_검색칸_수: 고객사검색.length, 고객사_검색칸: 고객사검색, 보이는_뒤로단추: back }
})()`

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  await page.getByPlaceholder('아이디').fill(env.E2E_EMAIL)
  await page.getByPlaceholder('비밀번호').fill(env.E2E_PASSWORD)
  await page.getByRole('button', { name: '로그인' }).click()
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 })
  await page.waitForTimeout(1500)
}

;(async () => {
  const { chromium } = require(path.join(ROOT, 'node_modules/playwright'))
  fs.mkdirSync(SHOTS, { recursive: true })
  const browser = await chromium.launch()
  const report = { tag: TAG, at: new Date().toISOString(), base: BASE, 자리: {} }

  for (const [name, w, h, url, openCompany] of SPOTS) {
    const phone = w <= 768
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: phone ? 2 : 1,
      isMobile: phone, hasTouch: phone,
    })
    const page = await ctx.newPage()
    await login(page)
    await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' }).catch(() => {})
    await page.waitForTimeout(6000)
    if (openCompany) {
      // 목록 트리의 **첫 회사 이름**을 누른다 — 그래야 오른쪽 pane 이 열리고 머리에 ← 가 생긴다.
      // 줄 전체(.ems-pick)를 누르면 체크상자에 맞아 고르기만 되고 pane 이 열리지 않는다(실측).
      await page.getByText('금강시스텍', { exact: true }).first()
        .click({ timeout: 10000 }).catch(e => { console.error('  회사를 못 눌렀다: ' + String(e).slice(0, 80)) })
      await page.waitForTimeout(3000)
    }
    const r = await page.evaluate(LOOK).catch(e => ({ 오류: String(e).slice(0, 120) }))
    await page.screenshot({ path: path.join(SHOTS, `search-${name}-${TAG}.png`) })
    report.자리[name] = r
    await ctx.close()
  }

  await browser.close()
  fs.writeFileSync(OUT, JSON.stringify(report, null, 1))

  console.log(`\n| 자리 | 고객사 검색칸 | 어디에 | 보이는 ← |`)
  console.log('|---|--:|---|--:|')
  for (const [name, r] of Object.entries(report.자리)) {
    if (r.오류) { console.log(`| ${name} | 오류 | ${r.오류} | — |`); continue }
    const 어디 = r.고객사_검색칸.map(o => `${o.어디} y=${o.자리.y}`).join(' · ') || '없다'
    const pc = !name.startsWith('폰')
    // PC 에 ← 가 보이면 틀렸고, **폰에서 pane 을 열었는데 ← 가 없어도** 틀렸다(돌아갈 길이 없다).
    const backBad = pc ? r.보이는_뒤로단추 > 0 : (name.endsWith('pane') && r.보이는_뒤로단추 === 0)
    console.log(`| ${name} | ${r.고객사_검색칸_수}${r.고객사_검색칸_수 > 1 ? ' ⚠' : ''} | ${어디} `
      + `| ${r.보이는_뒤로단추}${backBad ? ' ⚠' : ''} |`)
  }
  console.log(`\n저장: ${OUT} · 캡처 ${SHOTS}`)
})().catch(e => { console.error(e); process.exit(1) })
