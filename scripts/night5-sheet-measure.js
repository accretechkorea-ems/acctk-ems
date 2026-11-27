/**
 * **야간5 2-2 실측** — 폰 시트가 키보드를 피하는가 (2026-11-28).
 *
 *   node scripts/night5-sheet-measure.js --tag=after
 *
 * 헤드리스 브라우저에는 키보드가 없다. 그래서 **visualViewport 를 흉내 낸다** —
 * 높이를 300px 줄이고 resize 를 쏘아, 키보드가 뜬 것과 같은 상태를 만든다.
 * 그 상태에서 시트의 자리와 높이, **검색칸과 목록 줄이 보이는지**를 잰다.
 *
 * 네 자리: 장비 추가(라인업·모델·옵션) · 견적 사명 · 견적 수신인 · 문구함.
 *
 * 읽기만 한다 — 저장 단추는 누르지 않는다. .env.local 의 값은 찍지 않는다.
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const arg = (name, dflt) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : dflt
}
const BASE = arg('base', 'http://localhost:3101')
const TAG = arg('tag', 'after')
const KB = Number(arg('kb', '300'))
const OUT = path.join(ROOT, `docs/night5-sheet-${TAG}.json`)
const SHOTS = path.join(ROOT, 'docs/screens-night5-20261128')

const env = {}
for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim())
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
}

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  await page.getByPlaceholder('아이디').fill(env.E2E_EMAIL)
  await page.getByPlaceholder('비밀번호').fill(env.E2E_PASSWORD)
  await page.getByRole('button', { name: '로그인' }).click()
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 })
  await page.waitForTimeout(1500)
}

/** 키보드를 흉내 낸다 — visualViewport 의 height 를 줄이고 resize 를 쏜다. */
const MOCK_KEYBOARD = kb => `(() => {
  const vv = window.visualViewport
  if (!vv) return '시각 뷰포트가 없다'
  if (!window.__kbMocked) {
    const realH = vv.height
    Object.defineProperty(vv, 'height', { configurable: true, get: () => window.__kbOn ? realH - ${kb} : realH })
    window.__kbMocked = true
  }
  window.__kbOn = true
  window.visualViewport.dispatchEvent(new Event('resize'))
  return 'ok'
})()`
const UNMOCK_KEYBOARD = `(() => {
  window.__kbOn = false
  window.visualViewport?.dispatchEvent(new Event('resize'))
  return 'ok'
})()`

/** 시트의 자리·높이와, 그 안에서 **보이는 것**. */
const SHEET = `(() => {
  const sheet = document.querySelector('[role="dialog"][aria-label]')
  if (!sheet) return { 시트: false }
  const r = sheet.getBoundingClientRect()
  const input = sheet.querySelector('input')
  const ir = input ? input.getBoundingClientRect() : null
  const vv = window.visualViewport
  const visibleBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
  // 목록 줄 — 누를 수 있는 것들 가운데 시트 안에 있고 높이가 있는 것.
  const rows = [...sheet.querySelectorAll('[role="option"], li, button')]
    .filter(el => el.getBoundingClientRect().height > 20)
  const visibleRows = rows.filter(el => {
    const b = el.getBoundingClientRect()
    return b.top >= r.top - 1 && b.bottom <= visibleBottom + 1
  })
  return {
    시트: true,
    창: { innerHeight: window.innerHeight, vvHeight: vv ? Math.round(vv.height) : null, vvOffsetTop: vv ? Math.round(vv.offsetTop) : null },
    자리: { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) },
    보이는_바닥: Math.round(visibleBottom),
    시트가_가려지나: Math.round(r.bottom) > Math.round(visibleBottom) + 1,
    검색칸: ir ? { top: Math.round(ir.top), bottom: Math.round(ir.bottom), 보이나: ir.bottom <= visibleBottom + 1 } : null,
    줄수: rows.length,
    보이는_줄수: visibleRows.length,
  }
})()`

/** 자리 넷 — 각각 「어떻게 거기까지 가는가」. */
const SPOTS = [
  {
    name: '장비 추가 — 라인업',
    go: async page => {
      await page.goto(`${BASE}/?view=list&site=776`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(6000)
      const add = page.getByText('장비 추가').first()
      if (!(await add.isVisible().catch(() => false))) return '장비 추가를 찾지 못함'
      await add.click(); await page.waitForTimeout(2500)
      const pick = page.getByPlaceholder(/라인업|제조사|검색/).first()
      if (!(await pick.isVisible().catch(() => false))) return '라인업 칸을 찾지 못함'
      await pick.click(); await page.waitForTimeout(1200)
      return null
    },
  },
  {
    name: '견적 — 사명',
    go: async page => {
      await page.goto(`${BASE}/quote`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(7000)
      // 사명 칸은 **분류·양식을 고른 뒤에** 열린다(화면이 그렇게 안내한다).
      // 고르기만 한다 — 저장하지 않으므로 견적 번호를 쓰지 않는다.
      const sels = page.locator('select')
      for (let i = 0; i < Math.min(2, await sels.count()); i++) {
        await sels.nth(i).selectOption({ index: 1 }).catch(() => {})
        await page.waitForTimeout(600)
      }
      const pick = page.getByPlaceholder('업체·대리점 검색 (사전 등록 필요)').first()
      if ((await pick.count()) === 0) return '사명 칸을 찾지 못함'
      await pick.scrollIntoViewIfNeeded().catch(() => {})
      await page.waitForTimeout(400)
      await pick.focus().catch(() => {})
      await pick.click({ timeout: 5000 }).catch(() => {})
      await pick.fill('가').catch(() => {})
      await page.waitForTimeout(2200)
      return null
    },
  },
  {
    name: '견적 — E.U(최종 사용 업체)',
    go: async page => {
      await page.goto(`${BASE}/quote`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(7000)
      const pick = page.getByPlaceholder('최종 사용 업체 검색 (사전 등록 필요)').first()
      if ((await pick.count()) === 0) return 'E.U 칸을 찾지 못함 — 대리점을 골라야 열리는 칸이다'
      await pick.scrollIntoViewIfNeeded().catch(() => {})
      await page.waitForTimeout(400)
      await pick.focus().catch(() => {})
      await pick.click({ timeout: 5000 }).catch(() => {})
      await pick.fill('가').catch(() => {})
      await page.waitForTimeout(2200)
      return null
    },
  },
  {
    name: '문구함',
    go: async page => {
      // 문구 고르개는 **서비스 기록 추가** 창 안에 있다
      // (components/customer/modals/ServiceAddModal.tsx).
      await page.goto(`${BASE}/?view=list&site=776`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(6500)
      const add = page.getByText('서비스 레포트').first()
      if (!(await add.isVisible().catch(() => false))) return '서비스 레포트를 찾지 못함'
      await add.click(); await page.waitForTimeout(2500)
      const b = page.getByRole('button', { name: /문구/ }).first()
      if (!(await b.isVisible().catch(() => false))) return '문구함 단추를 찾지 못함'
      await b.click(); await page.waitForTimeout(1800)
      return null
    },
  },
]

;(async () => {
  const { chromium } = require(path.join(ROOT, 'node_modules/playwright'))
  fs.mkdirSync(SHOTS, { recursive: true })
  const browser = await chromium.launch()
  const report = { tag: TAG, at: new Date().toISOString(), base: BASE, 키보드: KB, 자리: {} }

  for (const spot of SPOTS) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const page = await ctx.newPage()
    await login(page)
    const why = await spot.go(page).catch(e => String(e).slice(0, 120))
    if (why) { report.자리[spot.name] = { 못_열었다: why }; await ctx.close(); continue }

    const one = {}
    one.키보드_없이 = await page.evaluate(SHEET)
    await page.evaluate(MOCK_KEYBOARD(KB))
    await page.waitForTimeout(700)
    one.키보드_뜸 = await page.evaluate(SHEET)
    await page.screenshot({ path: path.join(SHOTS, `sheet-${spot.name.replace(/[^가-힣A-Za-z]/g, '')}-${TAG}.png`) })
    await page.evaluate(UNMOCK_KEYBOARD)
    await page.waitForTimeout(600)
    one.키보드_내려감 = await page.evaluate(SHEET)
    report.자리[spot.name] = one
    await ctx.close()
  }

  await browser.close()
  fs.writeFileSync(OUT, JSON.stringify(report, null, 1))
  console.log(JSON.stringify(report, null, 1))
  console.log('\n저장: ' + OUT)
})().catch(e => { console.error(e); process.exit(1) })
