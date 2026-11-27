/**
 * **야간5 5 눈 확인** — 야간 4부가 실제로 그렇게 보이는가 (2026-11-28).
 *
 *   node scripts/night5-eye-measure.js --tag=after
 *
 * ⚠ **:3000 에 붙는다** — 사용자가 띄워 둔 개발 서버다. 카카오 지도 키가 그 포트에만
 *   열려 있어(야간4 6 에서 :3101 은 지도가 빈 칸이었다) 핀 팝업을 보려면 여기여야 한다.
 *   **서버를 끄거나 다시 띄우지 않는다. 읽기만 한다.**
 *
 * 보는 것
 *   5-1 지도 핀 팝업(회사 » 사업장 · 단추 둘 · 1곳이면 회사 보기 숨김) · 좌 카드 ·
 *       「사업장 상세」→ 분할 화면(트리 자동 펼침·선택·가운데) · ← 지도 복귀
 *   5-2 단계 이력 표가 적용된 뒤 — 활동 이력의 「포캐스트 생성 · 그때 단계」 ·
 *       끝난 건 표의 단계 요약·실주 사유 · 세그먼트 전환
 *   5-3 하나무역 — 대리점 1767 이 어느 탭에 있나 · 5건 견적이 깨지지 않나
 *
 * 저장·삭제 단추는 누르지 않는다. .env.local 의 값은 찍지 않는다.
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
const OUT = path.join(ROOT, `docs/night5-eye-${TAG}.json`)
const SHOTS = path.join(ROOT, 'docs/screens-night5-20261128')

const env = {}
for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim())
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
}

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3500)
  await page.getByPlaceholder('아이디').fill(env.E2E_EMAIL)
  await page.getByPlaceholder('비밀번호').fill(env.E2E_PASSWORD)
  await page.getByRole('button', { name: '로그인' }).click()
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 40000 })
  await page.waitForTimeout(2500)
}

const POPUP = `(() => {
  const slot = document.querySelector('.overlay-detail')
  if (!slot) return { 팝업: false }
  const card = slot.closest('div[style*="296px"]') || slot.parentElement?.parentElement
  const t = card ? (card.textContent || '').replace(/\\s+/g, ' ').trim() : ''
  return {
    팝업: true,
    단추: [...slot.querySelectorAll('button')].map(b => (b.textContent || '').trim()),
    회사링크: (document.querySelector('.overlay-company') || {}).textContent ?? null,
    글자: t.slice(0, 120),
    출발지: [...(card?.querySelector('.overlay-nav')?.children ?? [])].map(a => (a.textContent || '').trim()),
  }
})()`

const TREE = `(() => {
  const row = document.querySelector('[data-site-row="on"]')
  if (!row) return { 고른줄: false }
  const r = row.getBoundingClientRect()
  const panel = document.querySelector('.side-panel')
  const p = panel ? panel.getBoundingClientRect() : null
  return {
    고른줄: true, 글자: (row.textContent || '').trim().slice(0, 30),
    바탕: getComputedStyle(row).backgroundColor,
    패널안에_보인다: p ? (r.top >= p.top - 1 && r.bottom <= p.bottom + 1) : null,
  }
})()`

;(async () => {
  const { chromium } = require(path.join(ROOT, 'node_modules/playwright'))
  fs.mkdirSync(SHOTS, { recursive: true })
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const report = { tag: TAG, at: new Date().toISOString(), base: BASE }
  await login(page)

  // ── 5-1 지도 ───────────────────────────────────────────────────────────
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(10000)
  report.지도 = { 지도가_떴나: await page.evaluate(`document.querySelectorAll('img').length > 0`) }
  await page.screenshot({ path: path.join(SHOTS, `eye-map-${TAG}.png`) })

  // 핀 하나 — 카카오 마커는 img 다. 여러 번 눌러 본다(클러스터면 확대된다).
  for (let i = 0; i < 6; i++) {
    if (await page.evaluate(`!!document.querySelector('.overlay-detail')`)) break
    const marker = page.locator('#map img, .map img, img[src*="marker"], img[src*="daumcdn"]').nth(i)
    await marker.click({ timeout: 4000, force: true }).catch(() => {})
    await page.waitForTimeout(2000)
  }
  report.지도.팝업 = await page.evaluate(POPUP)
  await page.screenshot({ path: path.join(SHOTS, `eye-map-popup-${TAG}.png`) })

  // 「사업장 상세」 — 분할 화면으로
  if (report.지도.팝업?.팝업) {
    const b = page.getByRole('button', { name: '사업장 상세' }).first()
    if (await b.isVisible().catch(() => false)) {
      await b.click()
      await page.waitForTimeout(7000)
      report.분할화면 = {
        주소: await page.evaluate('location.pathname + location.search'),
        트리: await page.evaluate(TREE),
        상세가_열렸나: await page.evaluate(`!!document.querySelector('.home-grid.detail-open')`),
      }
      await page.screenshot({ path: path.join(SHOTS, `eye-split-${TAG}.png`) })
      // ← 로 지도 복귀
      const back = page.getByRole('button', { name: '이전 화면으로' }).first()
      if (await back.isVisible().catch(() => false)) {
        await back.click(); await page.waitForTimeout(4000)
        report.지도복귀 = {
          주소: await page.evaluate('location.pathname + location.search'),
          지도보기인가: await page.evaluate(`!document.querySelector('.home-grid.detail-open') && document.querySelectorAll('img').length > 0`),
        }
        await page.screenshot({ path: path.join(SHOTS, `eye-back-to-map-${TAG}.png`) })
      }
    }
  }

  // ── 5-2 포캐스트 ───────────────────────────────────────────────────────
  await page.goto(`${BASE}/pipeline`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(8000)
  const seg = {}
  for (const label of ['진행 중', '수주', '실주', '전체']) {
    const btn = page.getByRole('button', { name: new RegExp(`^${label}`) }).first()
    if (!(await btn.isVisible().catch(() => false))) { seg[label] = '단추 없음'; continue }
    await btn.click(); await page.waitForTimeout(1600)
    seg[label] = await page.evaluate(`(() => {
      const t = document.querySelector('table')
      if (!t) return { 표: false, 칸반: true }
      const rows = [...t.querySelectorAll('tbody tr')]
      return {
        표: true, 줄수: rows.length,
        // 단계 이력 칸(4번째)과 종료·사유 칸(5번째)을 그대로 읽는다.
        보기: rows.slice(0, 3).map(tr => {
          const td = [...tr.querySelectorAll('td')]
          return { 회사: (td[0]?.textContent || '').trim().slice(0, 24), 이력: (td[3]?.textContent || '').trim().slice(0, 60), 종료: (td[4]?.textContent || '').trim().slice(0, 40) }
        }),
      }
    })()`)
    if (label !== '진행 중') await page.screenshot({ path: path.join(SHOTS, `eye-forecast-${label.replace(/\s/g, '')}-${TAG}.png`) })
  }
  report.포캐스트 = seg

  // 활동 이력 — 「포캐스트 생성 · 그때 단계」
  await page.goto(`${BASE}/?view=list&company=1525`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(8000)
  report.활동이력 = await page.evaluate(`(() => {
    const rows = [...document.querySelectorAll('div')]
      .map(d => (d.textContent || '').replace(/\\s+/g, ' ').trim())
      .filter(t => /^포캐스트 · /.test(t) && t.length < 80)
    return rows.slice(0, 6)
  })()`)
  await page.screenshot({ path: path.join(SHOTS, `eye-timeline-${TAG}.png`) })

  // ── 5-3 하나무역 ───────────────────────────────────────────────────────
  await page.goto(`${BASE}/?view=list`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(7000)
  report.하나무역 = await page.evaluate(`(() => {
    const txt = document.body.innerText
    const tabs = [...document.querySelectorAll('button')].map(b => (b.textContent || '').trim()).filter(t => /회사|대리점/.test(t) && t.length < 12)
    return { 탭: tabs.slice(0, 4), 회사탭에_하나무역이_보이나: /하나무역/.test(txt) }
  })()`)
  await page.screenshot({ path: path.join(SHOTS, `eye-hanamuyeok-${TAG}.png`) })

  await ctx.close()
  await browser.close()
  fs.writeFileSync(OUT, JSON.stringify(report, null, 1))
  console.log(JSON.stringify(report, null, 1))
  console.log('\n저장: ' + OUT)
})().catch(e => { console.error(e); process.exit(1) })
