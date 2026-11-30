/**
 * 포캐스트 **상세 모달 실측** — [검증용] 한 건으로 끝까지 걸어 본다 (2026-11-30).
 *
 *   node scripts/deal-detail-measure.js
 *
 * ── 무엇을 하나 ─────────────────────────────────────────────────────────────
 *   0  [검증용] 포캐스트 **하나**를 만든다(제목이 「[검증용]」으로 시작한다).
 *   1  칸반에서 그 카드를 눌러 상세를 연다
 *   2  제목을 **그 자리에서** 고친다(포커스 아웃 저장)
 *   3  단계를 **두 번** 옮긴다(사양검토 → 견적제출)
 *   4  활동 한 줄을 담는다
 *   5  할 일 한 줄을 담는다
 *   6  타임라인 줄 수를 센다(기대: 생성1 + 단계2 + 활동1 + 할일1 = 5)
 *   7  실주(사유)로 닫는다
 *   8  **지운다** — 만든 id 를 전부 되돌린다
 *
 * ── 운영을 건드리지 않는다 ──────────────────────────────────────────────────
 *   · 만드는 줄은 **내가 만든 것 하나**뿐이고 제목에 [검증용] 이 박힌다.
 *   · 지울 때는 **id 로만** 지운다. 끝에 남은 것이 있으면 그 id 를 찍는다.
 *   · 못 지우면 db/cleanup_night5_20261128.sql 꼴로 적어 남긴다(아래 출력).
 *   · .env.local 의 값은 어디에도 찍지 않는다.
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const arg = (name, dflt) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : dflt
}
const BASE = arg('base', 'http://localhost:3000')
const SHOTS = path.join(ROOT, 'docs/screens-deal-20261130')
const OUT = path.join(ROOT, 'docs/deal-detail-measure.json')
const MARK = '[검증용]'

const env = {}
for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim())
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
}
const URL = env.NEXT_PUBLIC_SUPABASE_URL
const KEY = env.SUPABASE_SERVICE_ROLE_KEY
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }

const rest = async (p, init) => {
  const r = await fetch(`${URL}/rest/v1/${p}`, { ...init, headers: { ...H, ...(init?.headers ?? {}) } })
  const t = await r.text()
  return { status: r.status, body: t ? JSON.parse(t) : null }
}

/** 만든 줄 — 끝에 이 목록을 그대로 되돌린다. */
const made = { opportunity: [], activity: [], task: [], stage_history: [], events: [] }

;(async () => {
  if (!URL || !KEY) { console.log('SKIP — 키가 없다'); return }

  // ── 0. 어느 사업장·누구로 ─────────────────────────────────────────────
  const me = await rest(`engineers?email=eq.${encodeURIComponent(env.E2E_EMAIL)}&select=engineer_id,name`)
  const engineerId = me.body?.[0]?.engineer_id
  if (!engineerId) { console.error('시험 계정을 찾지 못했다'); process.exit(1) }
  const site = await rest('customers?is_parent=eq.false&deleted_at=is.null&parent_customer_id=not.is.null&select=customer_id,company_name,site_name&limit=1')
  const customerId = site.body?.[0]?.customer_id
  if (!customerId) { console.error('사업장을 찾지 못했다'); process.exit(1) }

  const ins = await rest('sales_opportunities', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      customer_id: customerId, engineer_id: engineerId,
      title: `${MARK} 상세 모달 확인`, stage: '상담',
      expected_amount: 12340000, expected_close: '2026-12-01',
    }),
  })
  const oppId = ins.body?.[0]?.opportunity_id
  if (!oppId) { console.error('만들지 못했다', ins.status, ins.body); process.exit(1) }
  made.opportunity.push(oppId)
  console.log(`0  [검증용] 포캐스트 ${oppId} 를 만들었다 (사업장 ${customerId} · 담당 ${engineerId})`)

  const report = { at: new Date().toISOString(), base: BASE, opportunity_id: oppId, 단계: {} }
  /** 지금 DB 에 있는 제목 — 카드를 찾을 때 쓴다(고치기가 실패해도 뒤 단계가 돈다). */
  let currentTitle = `${MARK} 상세 모달 확인`
  fs.mkdirSync(SHOTS, { recursive: true })

  const { chromium } = require(path.join(ROOT, 'node_modules/playwright'))
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()

  try {
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2500)
    await page.getByPlaceholder('아이디').fill(env.E2E_EMAIL)
    await page.getByPlaceholder('비밀번호').fill(env.E2E_PASSWORD)
    await page.getByRole('button', { name: '로그인' }).click()
    await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 })

    await page.goto(`${BASE}/pipeline`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(6000)

    // ── 1. 카드를 눌러 연다 ──────────────────────────────────────────────
    await page.getByText(currentTitle).first().click()
    await page.waitForTimeout(2500)
    const opened = await page.locator('text=예상 마감(월)').count()
    report.단계['1 열기'] = { 좌칸이_떴나: opened > 0 }
    await page.screenshot({ path: path.join(SHOTS, 'deal-01-open.png') })
    console.log(`1  열었다 — 좌 칸 ${opened > 0 ? 'OK' : '안 보임'}`)

    /**
     * 좌 칸의 「제목」 값 — **라벨 바로 다음 칸**으로 집는다.
     * 역할·이름(getByRole('button', { name }))으로 집으면 머리줄의 같은 글자와 헷갈린다.
     */
    const fieldAfter = label => page.locator(`div:text-is("${label}")`).locator('xpath=following-sibling::div[1]').first()
    const titleValue = fieldAfter('제목')

    // ── 2. 제목을 그 자리에서 고친다 ─────────────────────────────────────
    await titleValue.click().catch(e => console.error('  제목 칸을 못 눌렀다', String(e).slice(0, 60)))
    await page.waitForTimeout(800)
    // 누르면 그 자리가 input 이 된다 — 좌 칸의 **첫 input** 이 그것이다.
    const box = page.locator('div:text-is("제목")').locator('xpath=following::input[1]').first()
    await box.fill(`${MARK} 제목 고침`).catch(async () => {
      // 자리를 못 집으면 키보드로 — 포커스는 창이 이미 줬다.
      await page.keyboard.press('Control+a')
      await page.keyboard.type(`${MARK} 제목 고침`)
    })
    await page.keyboard.press('Enter')
    await page.waitForTimeout(2500)
    const after2 = await rest(`sales_opportunities?opportunity_id=eq.${oppId}&select=title`)
    // 뒤 단계는 **지금 DB 에 있는 이름**으로 카드를 찾는다 — 고치기가 실패해도 멈추지 않는다.
    currentTitle = after2.body?.[0]?.title ?? currentTitle
    report.단계['2 제목 인라인 편집'] = {
      저장된_제목: currentTitle,
      고쳐졌나: currentTitle === `${MARK} 제목 고침`,
    }
    console.log(`2  제목 → ${currentTitle}${currentTitle === `${MARK} 제목 고침` ? ' (고쳐졌다)' : ' (그대로 — 못 고쳤다)'}`)

    // ── 3. 단계 두 번 ───────────────────────────────────────────────────
    for (const s of ['사양검토', '견적제출']) {
      await page.getByRole('button', { name: new RegExp(`^${s}`) }).first().click().catch(e => console.error('  단계 클릭 실패', String(e).slice(0, 60)))
      await page.waitForTimeout(3000)
    }
    const after3 = await rest(`sales_opportunities?opportunity_id=eq.${oppId}&select=stage`)
    const hist = await rest(`opportunity_stage_history?opportunity_id=eq.${oppId}&select=id,from_stage,to_stage&order=changed_at`)
    for (const h of hist.body ?? []) made.stage_history.push(h.id)
    report.단계['3 단계 두 번'] = {
      지금_단계: after3.body?.[0]?.stage ?? null,
      이력: (hist.body ?? []).map(h => `${h.from_stage ?? '(없음)'} → ${h.to_stage}`),
    }
    console.log(`3  단계 → ${after3.body?.[0]?.stage} · 이력 ${(hist.body ?? []).length}줄`)

    // ── 4. 활동 한 줄 ───────────────────────────────────────────────────
    await page.getByPlaceholder('활동 기록 … Enter').fill(`${MARK} 사양 협의했습니다`)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(3000)
    const acts = await rest(`sales_activities?opportunity_id=eq.${oppId}&select=activity_id,activity_type,content`)
    for (const a of acts.body ?? []) made.activity.push(a.activity_id)
    report.단계['4 활동'] = { 담긴_수: (acts.body ?? []).length, 종류: acts.body?.[0]?.activity_type ?? null }
    console.log(`4  활동 ${(acts.body ?? []).length}건 (${acts.body?.[0]?.activity_type})`)

    // ── 5. 할 일 한 줄 ──────────────────────────────────────────────────
    await page.getByRole('button', { name: '＋ 할 일' }).first().click().catch(() => {})
    await page.waitForTimeout(1500)
    await page.getByPlaceholder('ex. 구매팀 가격 협의 · 발주서 수령 확인')
      .fill(`${MARK} 목요일에 전화`)
      .catch(e => console.error('  할 일 칸을 못 찾았다', String(e).slice(0, 60)))
    await page.getByRole('button', { name: '담기' }).first().click()
      .catch(e => console.error('  담기를 못 눌렀다', String(e).slice(0, 60)))
    await page.waitForTimeout(3000)
    const tsk = await rest(`tasks?ref_type=eq.forecast&ref_id=eq.${oppId}&select=task_id,title`)
    for (const t of tsk.body ?? []) made.task.push(t.task_id)
    report.단계['5 할 일'] = { 담긴_수: (tsk.body ?? []).length }
    console.log(`5  할 일 ${(tsk.body ?? []).length}건`)

    // ── 6. 타임라인 줄 수 ───────────────────────────────────────────────
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(6000)
    await page.getByText(currentTitle).first().click().catch(e => console.error('  카드를 못 눌렀다', String(e).slice(0, 60)))
    await page.waitForTimeout(3000)
    const lines = await page.evaluate(() =>
      [...document.querySelectorAll('[data-tl]')].map(el =>
        `${el.getAttribute('data-tl')} · ${(el.textContent ?? '').trim().slice(0, 50)}`))
    report.단계['6 타임라인'] = { 줄수: lines.length, 보기: lines }
    await page.screenshot({ path: path.join(SHOTS, 'deal-02-timeline.png') })
    console.log(`6  타임라인 ${lines.length}줄`)
    for (const l of lines) console.log(`     ${l}`)

    // ── 7. 실주 ─────────────────────────────────────────────────────────
    // ⚠ 「실주」라는 글자는 화면에 **둘**이다 — 끝난 건 세그먼트와 모달 푸터.
    //   뒤에 그려지는 쪽(모달)을 집는다.
    const lostBtn = page.locator('button:text-is("실주")').last()
    const n = await page.locator('button:text-is("실주")').count()
    const dis = n > 0 ? await lostBtn.isDisabled() : null
    console.log('   실주 단추 ' + n + '개 · 잠김 ' + dis)
    await lostBtn.click()
      .catch(e => console.error('  실주를 못 눌렀다', String(e).slice(0, 80)))
    await page.waitForTimeout(1800)
    const lostOpen = await page.getByPlaceholder('사유 고르기').count()
    if (lostOpen === 0) console.error('  실주 창이 뜨지 않았다')
    // 사유는 공용 콤보박스다 — 눌러서 첫 줄을 고른다(목록은 lost_reasons 가 준다).
    await page.getByPlaceholder('사유 고르기').click().catch(() => {})
    await page.waitForTimeout(900)
    await page.locator('[role="option"], li').first().click().catch(async () => {
      await page.getByPlaceholder('사유 고르기').fill('기타')
      await page.waitForTimeout(600)
      await page.keyboard.press('Enter')
    })
    await page.waitForTimeout(800)
    await page.getByRole('button', { name: '실주 처리' }).click()
      .catch(e => console.error('  실주 처리를 못 눌렀다', String(e).slice(0, 60)))
    await page.waitForTimeout(3500)
    const after7 = await rest(`sales_opportunities?opportunity_id=eq.${oppId}&select=stage,closed_at,lost_reason`)
    report.단계['7 실주'] = after7.body?.[0] ?? null
    console.log(`7  실주 → ${JSON.stringify(after7.body?.[0] ?? {})}`)
  } catch (e) {
    console.error('실측 중 오류', String(e).slice(0, 200))
    report.오류 = String(e).slice(0, 200)
  } finally {
    await page.screenshot({ path: path.join(SHOTS, 'deal-99-last.png') }).catch(() => {})
    await browser.close()
  }

  // ── 8. 되돌린다 — **id 로만** ──────────────────────────────────────────
  console.log('\n8  지운다 (id 로만)')
  // 사건은 **두 꼴**로 남는다 — payload 에 opportunity_id 를 담는 것(단계)과
  // title 만 담는 것(생성·종료). 둘 다 집지 않으면 종료 줄이 남는다(2026-11-30 실측에서 하나 남았다).
  const byId = await rest(`customer_events?payload->>opportunity_id=eq.${oppId}&select=id`)
  const byTitle = await rest(`customer_events?payload->>title=like.*${encodeURIComponent(MARK)}*&select=id`)
  for (const e of [...(byId.body ?? []), ...(byTitle.body ?? [])]) {
    if (!made.events.includes(e.id)) made.events.push(e.id)
  }
  const del = async (table, col, ids) => {
    if (ids.length === 0) return { status: 204, left: 0 }
    const r = await rest(`${table}?${col}=in.(${ids.join(',')})`, { method: 'DELETE' })
    const back = await rest(`${table}?${col}=in.(${ids.join(',')})&select=${col}`)
    return { status: r.status, left: (back.body ?? []).length }
  }
  const cleanup = {
    customer_events: await del('customer_events', 'id', made.events),
    tasks: await del('tasks', 'task_id', made.task),
    sales_activities: await del('sales_activities', 'activity_id', made.activity),
    opportunity_stage_history: await del('opportunity_stage_history', 'id', made.stage_history),
    sales_opportunities: await del('sales_opportunities', 'opportunity_id', made.opportunity),
  }
  report.만든_id = made
  report.지운_결과 = cleanup
  const left = Object.entries(cleanup).filter(([, v]) => v.left > 0)
  for (const [t, v] of Object.entries(cleanup)) console.log(`   ${t.padEnd(26)} 남은 줄 ${v.left}`)
  if (left.length > 0) {
    console.log('\n⚠ 못 지운 것이 있다 — 아래를 db/cleanup_*.sql 로 남긴다:')
    for (const [t] of left) console.log(`   delete from public.${t} where …;`)
  } else {
    console.log('   → 남은 것 없음. 장부에 적을 id: ' + JSON.stringify(made))
  }

  fs.writeFileSync(OUT, JSON.stringify(report, null, 1))
  console.log(`\n저장: ${OUT} · 캡처 ${SHOTS}`)
})().catch(e => { console.error(e); process.exit(1) })
