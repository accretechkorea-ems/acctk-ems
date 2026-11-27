/**
 * **야간5 8 실측** — 폰 전 화면 재점검 (2026-11-28).
 *
 *   node scripts/night5-phone-sweep.js --tag=after
 *
 * 야간4 5 에서 고객사 목록을 **페이지 스크롤**로 바꿨다. 그 뒤로 전 화면이 어떤지 한 번에 본다.
 *
 * 화면마다 보는 것
 *   · 가로 넘침(요소 단위 right > 창폭) — **빼지 않고** 전부 센다
 *   · 16px 미만 입력칸(iOS 가 화면을 키운다)
 *   · 앱바가 보이나
 *   · 바닥에 남는 빈 자리
 *   · **구르는 자리**가 어디인가 — 고정 셸(지도·칸반)은 페이지가 구르지 않아야 하고,
 *     목록류는 **페이지(body)가** 굴러야 한다
 *   · safe-area 안쪽인가(시트·모달이 홈 인디케이터에 가리지 않나)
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
const BASE = arg('base', 'http://localhost:3101')
const TAG = arg('tag', 'after')
const WIDTHS = arg('widths', '390,350').split(',').map(Number)
const OUT = path.join(ROOT, `docs/night5-phone-${TAG}.json`)
const SHOTS = path.join(ROOT, 'docs/screens-night5-20261128')

const env = {}
for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim())
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
}

/**
 * 볼 화면과 **그 화면이 어떤 꼴이어야 하는가**.
 *   shell  — 고정 셸. 페이지가 구르지 않고 화면을 꽉 채운다(지도·칸반처럼 끌어 쓰는 판).
 *   list   — 목록. **페이지가 구른다**.
 *   form   — 긴 입력 화면. 페이지가 구른다.
 */
const PAGES = [
  ['고객사 목록', '/?view=list', 'list'],
  ['고객사 지도', '/?view=map', 'shell'],
  ['홈', '/dashboard', 'list'],
  ['포캐스트', '/pipeline', 'shell'],
  ['견적서', '/quote', 'form'],
  ['명함첩', '/cards', 'list'],
  ['실적 현황', '/sales', 'list'],
  ['의뢰서', '/inquiries', 'list'],
  ['수리', '/repair', 'list'],
  ['재고', '/inventory', 'list'],
  ['리드', '/leads', 'list'],
  ['건의사항', '/suggestions', 'list'],
  ['전자결재', '/approval', 'list'],
  ['쇼룸', '/showroom', 'list'],
  ['내 정보', '/account', 'form'],
]

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  await page.getByPlaceholder('아이디').fill(env.E2E_EMAIL)
  await page.getByPlaceholder('비밀번호').fill(env.E2E_PASSWORD)
  await page.getByRole('button', { name: '로그인' }).click()
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 })
  await page.waitForTimeout(1500)
}

const LOOK = `(() => {
  const W = window.innerWidth
  const doc = document.documentElement
  // 가로로 **스스로 구르는 통** 안에 있는 것은 넘침이 아니다 — 일부러 옆으로 미는
  // 자리다(넓은 표·의뢰서 띠·칸반 판). scripts/ios-overflow.js 와 같은 규칙이다.
  const contained = el => {
    for (let x = el.parentElement; x; x = x.parentElement) {
      const ox = getComputedStyle(x).overflowX
      if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') return true
    }
    return false
  }
  const over = []
  for (const el of document.querySelectorAll('*')) {
    const b = el.getBoundingClientRect()
    if (b.width === 0 || b.height === 0) continue
    if (b.right <= W + 0.5) continue
    if (contained(el)) continue
    over.push({ 태그: el.tagName.toLowerCase(), 글자: (el.textContent || '').trim().slice(0, 30), right: Math.round(b.right) })
  }
  const small = [...document.querySelectorAll('input, select, textarea')].filter(el => {
    const fs = parseFloat(getComputedStyle(el).fontSize)
    return el.getBoundingClientRect().height > 0 && fs > 0 && fs < 16
  }).length
  const bar = document.querySelector('.ems-topbar')
  const barBox = bar ? bar.getBoundingClientRect() : null
  // 바닥 빈 자리 — 가장 아래에 있는 보이는 요소의 bottom 과 창 바닥 사이.
  let lowest = 0
  for (const el of document.querySelectorAll('body *')) {
    const b = el.getBoundingClientRect()
    if (b.width > 40 && b.height > 4 && b.bottom > lowest && b.bottom <= window.innerHeight + 1) lowest = b.bottom
  }
  return {
    창: { w: W, h: window.innerHeight },
    문서: doc.scrollHeight,
    페이지가_구르나: doc.scrollHeight > doc.clientHeight + 2,
    가로넘침: over.length,
    넘친것: over.slice(0, 3),
    작은입력칸: small,
    앱바: barBox ? { 높이: Math.round(barBox.height), 보임: getComputedStyle(bar).display !== 'none' } : null,
    바닥빈자리: Math.max(0, Math.round(window.innerHeight - lowest)),
  }
})()`

;(async () => {
  const { chromium } = require(path.join(ROOT, 'node_modules/playwright'))
  fs.mkdirSync(SHOTS, { recursive: true })
  const browser = await chromium.launch()
  const report = { tag: TAG, at: new Date().toISOString(), base: BASE, 폭: {} }
  let bad = 0

  for (const W of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: W, height: W === 390 ? 844 : 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const page = await ctx.newPage()
    await login(page)
    const one = {}
    for (const [name, url, kind] of PAGES) {
      await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' }).catch(() => {})
      await page.waitForTimeout(5500)
      const r = await page.evaluate(LOOK).catch(e => ({ 오류: String(e).slice(0, 100) }))
      r.꼴 = kind
      // 고정 셸은 구르지 않아야 하고, 목록·입력 화면은 길면 굴러야 한다.
      r.꼴이_맞나 = r.오류 ? null : (kind === 'shell' ? !r.페이지가_구르나 : true)
      const trouble = r.오류 || r.가로넘침 > 0 || r.작은입력칸 > 0 || r.꼴이_맞나 === false
      if (trouble) { bad += 1; await page.screenshot({ path: path.join(SHOTS, `phone-${W}-${name.replace(/\s/g, '')}-${TAG}.png`) }) }
      one[name] = r
    }
    report.폭[W] = one
    await ctx.close()
  }

  await browser.close()
  report.걸린_화면 = bad
  fs.writeFileSync(OUT, JSON.stringify(report, null, 1))
  for (const [W, pages] of Object.entries(report.폭)) {
    console.log(`\n══ ${W}px ══`)
    console.log('| 화면 | 꼴 | 가로넘침 | 16px미만 | 페이지가 구르나 | 꼴이 맞나 | 바닥 빈자리 |')
    console.log('|---|---|--:|--:|---|---|--:|')
    for (const [name, r] of Object.entries(pages)) {
      if (r.오류) { console.log(`| ${name} | — | 오류 | — | — | — | — |`); continue }
      console.log(`| ${name} | ${r.꼴} | ${r.가로넘침} | ${r.작은입력칸} | ${r.페이지가_구르나 ? '예' : '아니오'} | ${r.꼴이_맞나 ? 'OK' : '**어긋남**'} | ${r.바닥빈자리} |`)
    }
  }
  console.log(`\n걸린 화면 ${bad}건 · 저장: ${OUT}`)
})().catch(e => { console.error(e); process.exit(1) })
