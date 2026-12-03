// 주요 화면을 **헤드리스로 캡처**한다 — 정리 전·후를 픽셀로 견준다 (2026-12-03).
//
//   node scripts/shot.js <나갈 폴더> [포트]
//
// ── 왜 ───────────────────────────────────────────────────────────────────────
//   「기능·모양 불변」을 말로만 지킬 수는 없다. 정리 **전**에 한 벌 떠 두고, 정리 **뒤**에
//   같은 자리를 다시 떠서 다른 픽셀 수를 센다. 다르면 그 커밋을 되돌린다.
//
// ── 어떻게 로그인하나 ────────────────────────────────────────────────────────
//   Supabase 에 **아이디·비번으로 직접** 토큰을 받아(그 길은 라우트를 지나지 않는다)
//   `sb-<ref>-auth-token` 쿠키를 심는다 — 화면의 로그인 창을 거치지 않는다.
//   ⚠ 열쇠·비번은 **어디에도 찍지 않는다**(로그에도, 파일 이름에도).
//
// ⚠ 이 파일은 **하네스가 아니다**(이름이 -check.js 가 아니라 자동 수집에 걸리지 않는다).
//   서버와 열쇠가 있어야 돌기 때문이다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
const ROOT = path.join(__dirname, '..')

const OUT = process.argv[2]
const PORT = process.argv[3] || '3102'
if (!OUT) { console.error('나갈 폴더를 적어라: node scripts/shot.js <폴더> [포트]'); process.exit(1) }

/** .env.local 에서 값 하나. 돌려주기만 하고 찍지 않는다. */
const env = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8')
const g = k => (new RegExp(`^${k}=(.*)$`, 'm').exec(env) || [])[1]?.trim().replace(/^["']|["']$/g, '')

const URL_BASE = `http://127.0.0.1:${PORT}`
const SB = g('NEXT_PUBLIC_SUPABASE_URL')
const ANON = g('NEXT_PUBLIC_SUPABASE_ANON_KEY')
const EMAIL = g('E2E_EMAIL')
const PW = g('E2E_PASSWORD')

/**
 * 뜨는 자리 — **주요 화면 30개**. 조회가 도는 화면은 네트워크가 잠잠해질 때까지 기다린다.
 * 모달은 주소로 열 수 없는 것이 많아 목록·표 화면을 중심으로 골랐다.
 */
const PAGES = [
  ['home', '/'],
  ['home-list', '/?view=list'],
  ['dashboard', '/dashboard'],
  ['dashboard-80', '/dashboard/80'],
  ['quote', '/quote'],
  ['sales', '/sales'],
  ['pipeline', '/pipeline'],
  ['pipeline-won', '/pipeline?view=won'],
  ['pipeline-lost', '/pipeline?view=lost'],
  ['pipeline-all', '/pipeline?view=all'],
  ['leads', '/leads'],
  ['lead', '/lead'],
  ['cards', '/cards'],
  ['activity', '/activity'],
  ['repair', '/repair'],
  ['repair-dashboard', '/repair/dashboard'],
  ['purchase', '/purchase'],
  ['inventory', '/inventory'],
  ['holdings', '/holdings'],
  ['inquiries', '/inquiries'],
  ['showroom', '/showroom'],
  ['approval', '/approval'],
  ['notifications', '/notifications'],
  ['suggestions', '/suggestions'],
  ['admin', '/admin'],
  ['account', '/account'],
  ['account-pw', '/account/change-password'],
  ['contact-semi', '/contact/semi'],
  ['login', '/login'],
  ['viewport', '/debug/viewport'],
]

const main = async () => {
  const { chromium } = load(path.join(ROOT, 'node_modules/playwright'))
  fs.mkdirSync(OUT, { recursive: true })

  // ── 토큰을 받아 쿠키로 심는다 ──
  const res = await fetch(`${SB}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PW }),
  })
  if (!res.ok) { console.error('로그인 실패 — HTTP', res.status); process.exit(2) }
  const session = await res.json()
  const ref = new URL(SB).hostname.split('.')[0]

  const browser = await chromium.launch()
  /**
   * ⚠ **움직임을 끈다**(`reducedMotion: reduce`, 2026-12-04).
   *
   *   2절 ② 의 비교에서 `repair-dashboard.png` 가 0.127% 로 문턱(0.08%)을 넘었다.
   *   그 화면은 내가 손댄 코드와 닿지 않는데, **같은 빌드로 두 번 떠도 0.099%** 였다 —
   *   `hooks/useCountUp.ts` 의 카운트업(900ms)이 아래 1,200ms 대기 **뒤에도** 돌고
   *   있었다(조회가 끝난 다음에 시작하므로 늦게 끝난다).
   *
   *   그 훅은 `prefers-reduced-motion: reduce` 를 보면 **즉시 최종값**을 낸다 —
   *   이미 그 길이 있다. 그래서 **화면 코드를 하나도 바꾸지 않고** 캡처 쪽에서만
   *   켠다. recharts 의 등장 애니메이션도 같이 가라앉는다.
   *
   * ⚠ 이것은 **사람이 보는 모양이 아니다**(사람에게는 숫자가 올라간다). 캡처 비교는
   *   「끝난 뒤의 모양」만 견준다 — 움직이는 중간을 견주면 아무것도 말할 수 없다.
   *
   * ⚠ 이 줄을 켜면 **옛 기준선은 못 쓴다**(움직임이 있던 때 찍은 것이다).
   *   켠 뒤 처음 한 번은 기준선을 다시 떠야 한다.
   */
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
  })
  /**
   * @supabase/ssr 가 읽는 쿠키 꼴 — `base64-` 를 머리에 붙인 JSON 한 덩어리다.
   * 길면 `.0`·`.1` 로 쪼개 넣지만, 토큰 한 벌은 한 쿠키에 들어간다.
   */
  const payload = Buffer.from(JSON.stringify({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + Number(session.expires_in ?? 3600),
    expires_in: Number(session.expires_in ?? 3600),
    token_type: 'bearer',
    user: session.user,
  })).toString('base64')
  await ctx.addCookies([{
    name: `sb-${ref}-auth-token`, value: `base64-${payload}`,
    domain: '127.0.0.1', path: '/', httpOnly: false, secure: false, sameSite: 'Lax',
  }])

  const page = await ctx.newPage()
  // 화면 오류를 함께 모은다 — 캡처가 같아도 콘솔이 깨졌으면 알아야 한다.
  const errors = []
  page.on('pageerror', e => errors.push(String(e.message).slice(0, 160)))

  let done = 0
  for (const [name, url] of PAGES) {
    try {
      await page.goto(URL_BASE + url, { waitUntil: 'networkidle', timeout: 25000 })
    } catch {
      // 조회가 길어 networkidle 이 안 와도 **그 자리에서** 뜬다(비교는 둘 다 같은 조건이다).
      try { await page.goto(URL_BASE + url, { waitUntil: 'domcontentloaded', timeout: 20000 }) } catch { /* 못 열었다 */ }
    }
    // 애니메이션(모달 150ms·인디케이터 250ms)이 끝나길 기다린다.
    await page.waitForTimeout(1200)
    await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false })
    done += 1
    console.log(`  ${String(done).padStart(2)} ${name}`)
  }
  await browser.close()
  fs.writeFileSync(path.join(OUT, '_errors.txt'), errors.join('\n'))
  console.log(`캡처 ${done}장 · 화면 오류 ${errors.length}건 → ${OUT}`)
  /**
   * ⚠ **화면 오류가 쏟아지면 그 캡처는 못 쓴다 — 크게 말한다**(2026-12-04).
   *
   *   3-3 에서 이 함정에 빠졌다. 앞 절의 서버가 **같은 포트에 그대로 떠 있었고**,
   *   새 `next start` 는 EADDRINUSE 로 조용히 죽었다. 그 사이 `npm run build` 가
   *   `.next` 를 덮어써서, 살아 있던 옛 서버가 **없는 청크를 가리켰다** —
   *   30장 중 28장이 70~84% 달라졌다. 코드가 아니라 **포트** 때문이었다.
   *
   *   그때 「화면 오류 29건」이 조용한 한 줄로 지나갔다. 이제 눈에 띄게 적는다 —
   *   **비교하기 전에** 포트와 서버를 먼저 의심하라는 표다.
   */
  if (errors.length > 3) {
    console.log('')
    console.log(`⚠⚠ 화면 오류가 ${errors.length}건이다 — **이 캡처는 비교에 쓸 수 없다.**`)
    console.log('   흔한 까닭: 그 포트에 **앞 절의 서버가 아직 떠 있다**(새 next start 가')
    console.log('   EADDRINUSE 로 죽고, 옛 서버가 덮어쓰인 .next 의 없는 청크를 가리킨다).')
    console.log('   포트를 비우고 새로 띄운 뒤 다시 떠라. _errors.txt 에 자세한 것이 있다.')
  }
}
main().catch(e => { console.error('실패:', e?.message ?? e); process.exit(1) })
