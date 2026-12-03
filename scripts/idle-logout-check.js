// 자동 로그아웃 — **사용 중에는 끊기지 않는다** (2026-12-03 전수 조사).
//
//   node scripts/idle-logout-check.js
//
// ── 무엇이 잘못돼 있었나 (셋) ───────────────────────────────────────────────
//   ① **명함 묶음 읽기가 활동으로 세어지지 않았다.** 500쪽이면 30분 전후가 걸리는데
//     (lib/cardReview.ts 의 SEC_PER_PAGE 3.5초 × 500 = 29분) 그동안 사람은 진행 줄을
//     보고만 있고 일은 `fetch('/api/cards/ocr-bulk')` 가 한다. DOM 사건만 듣고 있었으므로
//     **읽는 동안 한도가 흘렀다.** 검토 상태는 메모리뿐이라 통째로 사라졌다.
//   ② **미들웨어가 `getUser()` 의 error 를 버렸다.** supabase-js 는 망 오류·5xx 에
//     예외를 던지지 않고 `{ user: null, error }` 를 준다 — 와이파이가 한 번 끊기면
//     **멀쩡한 세션이 /login 으로** 보내졌다.
//   ③ **redirect 가 갱신된 쿠키를 버렸다.** `getUser()` 는 만료된 access token 을 그
//     자리에서 갱신하고 새 쿠키를 `supabaseResponse` 에 심는데, 보내는 자리들은
//     `NextResponse.redirect(url)` 로 **새 응답**을 만들어 그 쿠키를 잃었다. Supabase 는
//     refresh token 을 쓸 때마다 **회전**시키므로, 새 쿠키를 못 받은 브라우저는 이미 써
//     버린 토큰을 들고 있다가 다음 갱신에서 거절당한다 — 세션이 그 자리에서 죽는다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 사유 없이 로그아웃하지 않는다. /login 으로 보내는 길은 공용 함수뿐이다.
//   ② 활동으로 세는 것 여섯 — 그 목록을 못 박는다. 폴링은 **세지 않는다**(세면 세션이 영원해진다).
//   ③ 명함 읽기·검토 화면에서는 타이머가 **멈춘다**.
//   ④ 못 물어본 것과 없는 사람을 가린다. 보낼 때는 쿠키를 싣고 간다.
//
// ※ 이 파일은 **열쇠 없이** 돈다(하네스 규칙) — 글자와 순수 함수만 본다.

const load = module.require.bind(module)
const path = load('path')
const fs = load('fs')
const Module = load('module')
const ROOT = path.join(__dirname, '..')
const ts = load(path.join(ROOT, 'node_modules/typescript'))

for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (mod, filename) => {
    mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
        esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX,
      }, fileName: filename,
    }).outputText, filename)
  }
}
const origResolve = Module._resolveFilename
Module._resolveFilename = function (req, ...rest) {
  if (req.startsWith('@/')) req = path.join(ROOT, req.slice(2))
  return origResolve.call(this, req, ...rest)
}

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
/** 주석을 걷은 글 — 「여기 쓰지 마라」를 적어 둔 주석이 검사에 걸리지 않게. */
const code = p => read(p)
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')

let fails = 0
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}
const eq = (name, got, want) => {
  const good = JSON.stringify(got) === JSON.stringify(want)
  if (!good) fails++
  console.log(`${good ? 'OK  ' : 'FAIL'} ${name}`)
  if (!good) console.log(`       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
}

const IDLE = load(path.join(ROOT, 'lib/session/idle.ts'))
const REASONS = load(path.join(ROOT, 'lib/session/reasons.ts'))
const SESS = code('components/common/SessionManager.tsx')
const MW = code('middleware.ts')
const MIN = 60 * 1000

console.log('── ① 사유 없이 끊지 않는다 ──')
eq('사유는 일곱', [...REASONS.LOGOUT_REASONS], [
  'idle', 'refresh_invalid', 'user', 'remote_signed_out', 'forced_password',
  'resigned', 'no_session',
])
ok('사유마다 글자가 있다',
  REASONS.LOGOUT_REASONS.every(r => typeof REASONS.LOGOUT_REASON_TEXT[r] === 'string'
    && REASONS.LOGOUT_REASON_TEXT[r].length > 0))
eq('로그인 주소에 사유가 붙는다', REASONS.loginPathFor('idle'), '/login?reason=idle')
ok('아무 글자나 사유로 받지 않는다',
  REASONS.isLogoutReason('idle') && !REASONS.isLogoutReason('zzz') && !REASONS.isLogoutReason(null))

/**
 * ⚠ **이 검사가 이 파일의 핵심이다** — 저장소 전체에서 「사유 없이 /login 으로 보내는 줄」을
 *   센다. 0 이어야 한다. 끊는 길은 lib/session/logout.ts 하나뿐이고, 그 함수는 사유를
 *   **반드시** 받는다(타입이 막는다).
 */
{
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
    if (e.name === 'node_modules' || e.name.startsWith('.')) return []
    const full = path.join(d, e.name)
    return e.isDirectory() ? walk(full) : (/\.(ts|tsx)$/.test(e.name) ? [full] : [])
  })
  const files = [
    ...walk(path.join(ROOT, 'app')), ...walk(path.join(ROOT, 'components')),
    ...walk(path.join(ROOT, 'lib')), ...walk(path.join(ROOT, 'hooks')),
    path.join(ROOT, 'middleware.ts'),
  ]
  /** 사유를 붙이는 길 — 이 둘만 허락한다. */
  const allowed = [
    'lib/session/logout.ts',       // 공용 함수 자신
    'lib/session/reasons.ts',      // 주소를 만드는 자리
  ]
  const offenders = []
  for (const f of files) {
    const rel = path.relative(ROOT, f).replace(/\\/g, '/')
    if (allowed.includes(rel)) continue
    const src = code(rel)
    // 로그인 화면으로 보내는 모든 모양 — 주소를 손으로 적은 자리를 찾는다.
    const lines = src.split('\n')
    lines.forEach((l, i) => {
      const goes = /(location\.(replace|assign|href)|router\.(replace|push)|NextResponse\.redirect)/.test(l)
      const toLogin = /['"`]\/login/.test(l)
      if (goes && toLogin) offenders.push(`${rel}:${i + 1}`)
      // 미들웨어는 주소를 변수로 만든다 — pathname = '/login' 도 센다.
      if (/pathname\s*=\s*['"`]\/login['"`]/.test(l)) offenders.push(`${rel}:${i + 1}`)
    })
  }
  eq('사유 없이 /login 으로 보내는 줄', offenders, [])
}
ok('사이드바는 사람이 눌렀다고 적는다', /logout\(supabase, 'user'\)/.test(code('components/layout/Sidebar.tsx')))
ok('무활동은 idle 로 적는다', /logout\(supabase, 'idle'\)/.test(SESS))
ok('다른 창에서 끊긴 것은 따로 적는다', /recordLogout\('remote_signed_out'/.test(SESS))
ok('되살아난 화면은 no_session', /recordLogout\('no_session'/.test(code('lib/session/logout.ts')))

console.log('\n── ② 떠나기 전에 적어 둔다(로그인 화면이 보여 준다) ──')
eq('적는 자리', REASONS.LAST_LOGOUT_KEY, 'ems.lastLogout')
{
  const now = 1_700_000_000_000
  const row = { reason: 'idle', at: now - 1000, from: '/cards/import' }
  eq('읽어 낸다', REASONS.parseLastLogout(JSON.stringify(row), now), row)
  ok('하루가 지나면 버린다',
    REASONS.parseLastLogout(JSON.stringify({ ...row, at: now - 25 * 60 * MIN * 60 }), now) === null)
  ok('모양이 틀리면 버린다', REASONS.parseLastLogout('{', now) === null
    && REASONS.parseLastLogout(JSON.stringify({ reason: 'zzz', at: now }), now) === null
    && REASONS.parseLastLogout(JSON.stringify({ reason: 'idle' }), now) === null)
  // 한 줄 글자 — 사유·시각이 함께 선다.
  const label = REASONS.lastLogoutLabel({ reason: 'idle', at: now, from: '/sales' })
  ok('사유와 시각이 함께 선다', label.includes('활동이 없어') && /\d\d-\d\d \d\d:\d\d/.test(label))
  // 저장 안 한 일이 있었으면 그 사실을 덧붙인다.
  const held = REASONS.lastLogoutLabel({ reason: 'remote_signed_out', at: now, from: '/cards/import', held: ['cards-review'] })
  ok('저장 안 한 일을 알려 준다', held.includes(REASONS.HELD_WORK_NOTE))
}
ok('로그인 화면이 그 한 줄을 그린다', /<LastLogoutNote \/>/.test(read('app/login/page.tsx')))
ok('서버 몫의 답을 따로 받는다(수화가 어긋나지 않게)',
  /useSyncExternalStore/.test(read('components/auth/LastLogoutNote.tsx')))
ok('색은 토큰이다(새 색 없음)', /TEXT_DISABLED/.test(read('components/auth/LastLogoutNote.tsx')))

console.log('\n── ③ 활동으로 세는 것 여섯 ──')
eq('바로 기록하는 셋', [...IDLE.DIRECT_EVENTS], ['pointerdown', 'keydown', 'touchstart'])
eq('10초에 한 번 기록하는 둘', [...IDLE.THROTTLED_EVENTS], ['scroll', 'pointermove'])
ok('잡는 단계로 듣는다(stopPropagation 에 가려지지 않게)',
  IDLE.CAPTURE_EVENTS.capture === true && IDLE.CAPTURE_EVENTS.passive === true)
ok('화면이 그 목록을 그대로 쓴다',
  /for \(const ev of DIRECT_EVENTS\) window\.addEventListener\(ev, touch, CAPTURE_EVENTS\)/.test(SESS)
  && /for \(const ev of THROTTLED_EVENTS\) window\.addEventListener\(ev, throttled, CAPTURE_EVENTS\)/.test(SESS))
ok('탭으로 돌아온 것도 활동이다', /visibilitychange/.test(SESS) && /if \(!leavingRef\.current && idleFor\(\) < LIMIT_MS\) touch\(\)/.test(SESS))
ok('다른 탭의 활동을 그 자리에서 받는다(storage)',
  /e\.key !== ACTIVITY_KEY/.test(SESS) && /window\.addEventListener\('storage', onStorage\)/.test(SESS))
eq('활동 시각은 탭이 공유한다', IDLE.ACTIVITY_KEY, 'lastActivity')

console.log('\n── ③-ⓑ 앱의 **서버 호출**도 활동이다 (이번 조사의 핵심) ──')
/**
 * 명함 OCR 은 `fetch('/api/cards/ocr-bulk')` 로 나간다. 그것을 세지 않아 읽는 중에 끊겼다.
 * 한 자리에서 세려고 window.fetch 를 한 겹 감싼다 — 호출하는 자리가 100곳이 넘는다.
 */
ok('명함 읽기는 그 주소로 나간다', /fetch\('\/api\/cards\/ocr-bulk'/.test(code('lib/cardBulkRead.ts')))
ok('그 호출을 활동으로 센다', IDLE.countsAsActivity('/api/cards/ocr-bulk'))
ok('같은 출처 /api 만 센다',
  !IDLE.countsAsActivity('https://xxx.supabase.co/rest/v1/quotes')
  && !IDLE.countsAsActivity('https://open.er-api.com/v6/latest/USD')
  && !IDLE.countsAsActivity('/dashboard'))
/**
 * ⚠⚠ 폴링을 세면 **세션이 영원해진다.** 사이드바 배지가 60초마다 결재 미결함을 읽는다
 *    (lib/appData/approvalInbox.ts → lib/appData/polledStore.ts). 화면을 켜 둔 것만으로
 *    타이머가 끝없이 밀리면 무활동 로그아웃이 사실상 사라진다.
 */
ok('폴링은 세지 않는다', !IDLE.countsAsActivity('/api/approval?box=inbox'))
ok('기록만 남기는 호출도 세지 않는다',
  !IDLE.countsAsActivity('/api/download-log') && !IDLE.countsAsActivity('/api/customer-event'))
// 지금 도는 폴링이 그 목록에 **있는지** 센다 — 새 폴링을 만들며 빠뜨리지 않게.
{
  const inbox = code('lib/appData/approvalInbox.ts')
  const url = (inbox.match(/fetch\('([^']+)'/) || [])[1] || ''
  ok(`도는 폴링이 목록에 있다 (${url})`, url !== '' && !IDLE.countsAsActivity(url),
    'lib/session/idle.ts 의 BACKGROUND_PATHS 에 한 줄 더해야 한다')
}
ok('성공한 호출만 센다', /if \(res\.ok && countsAsActivity\(url\)\) touch\(\)/.test(SESS))
ok('감싼 것을 떼어 낼 때 되돌린다', /if \(window\.fetch === wrapped\) window\.fetch = original/.test(SESS))

console.log('\n── ④ 판정 — 28분 경고 · 30분 로그아웃 ──')
eq('기본 한도 30분', IDLE.DEFAULT_IDLE_MINUTES, 30)
eq('경고는 2분 전', IDLE.WARN_BEFORE_MS, 2 * MIN)
eq('10초마다 시각을 견준다', IDLE.TICK_MS, 10 * 1000)
ok('setTimeout 으로 한 번에 걸지 않는다(백그라운드 스로틀)',
  /setInterval\(check, TICK_MS\)/.test(SESS) && !/setTimeout\([^)]*IDLE/.test(SESS))
// 판정 표 — 30분 한도에서 분 단위로 훑는다. **실제로 돌려** 본다.
{
  const limit = 30 * MIN
  const at = (min, extra = {}) => IDLE.idleVerdict({
    idleMs: min * MIN, limitMs: limit, visible: true, paused: false, ...extra,
  })
  eq('0분 — 아무 일 없다', at(0), 'ok')
  eq('27분 — 아직 조용하다', at(27), 'ok')
  eq('28분 — 경고', at(28), 'warn')
  eq('29분 — 경고', at(29), 'warn')
  eq('30분 — 로그아웃', at(30), 'logout')
  eq('45분 — 로그아웃', at(45), 'logout')
  // 숨은 탭에서는 **아무것도 하지 않는다** — 경고를 보여 줄 수 없다(2026-10-28 에 겪었다).
  eq('숨은 탭 29분 — 아무 일 없다', at(29, { visible: false }), 'ok')
  eq('숨은 탭 45분 — 아무 일 없다', at(45, { visible: false }), 'ok')
  // 멈춰 둔 화면(명함) — 한도를 한참 넘겨도 끊지 않는다.
  eq('명함 검토 중 45분 — 끊지 않는다', at(45, { paused: true }), 'ok')
  eq('명함 검토 중 29분 — 경고도 없다', at(29, { paused: true }), 'ok')
}
// 끄기 스위치.
eq('환경변수 이름', IDLE.IDLE_MINUTES_ENV, 'NEXT_PUBLIC_IDLE_LOGOUT_MINUTES')
eq('없으면 30분', IDLE.idleMinutes(undefined), 30)
eq('빈 글자도 30분', IDLE.idleMinutes(''), 30)
eq('2 면 2분', IDLE.idleMinutes('2'), 2)
eq('0 이면 끈다', IDLE.idleMinutes('0'), 0)
eq('이상한 값은 기본값', IDLE.idleMinutes('abc'), 30)
eq('음수도 기본값', IDLE.idleMinutes('-5'), 30)
ok('꺼져 있으면 끊지 않는다',
  IDLE.isIdleOff(0) && IDLE.idleVerdict({ idleMs: 99 * MIN, limitMs: 0, visible: true, paused: false }) === 'ok')
ok('.env.example 에 이름만 있다', /^NEXT_PUBLIC_IDLE_LOGOUT_MINUTES=\s*$/m.test(read('.env.example')))
// 경고창 글자 — 남은 시간이 적힌다.
eq('2분 남았다', IDLE.warnTitle(2 * MIN), '2분 뒤 자동 로그아웃됩니다')
eq('1분 남았다', IDLE.warnTitle(1 * MIN), '1분 뒤 자동 로그아웃됩니다')
eq('곧', IDLE.warnTitle(0), '곧 뒤 자동 로그아웃됩니다')
eq('본문은 한도를 말한다', IDLE.warnBody(30 * MIN), '30분 동안 활동이 없었습니다. 계속 사용하시겠습니까?')
eq('단추 글자', IDLE.KEEP_USING_LABEL, '계속 사용')
ok('경고창은 공용 카드·공용 층이다', /<ModalCard/.test(SESS) && /zIndex: Z\.confirm/.test(SESS))
ok('「계속 사용」이 활동을 적는다', /onClick=\{touch\}/.test(SESS))

console.log('\n── ⑤ 명함 화면에서는 타이머가 멈춘다 ──')
const PAUSE = load(path.join(ROOT, 'lib/session/pause.ts'))
PAUSE.releaseAllIdleHolds()
ok('처음에는 돌고 있다', !PAUSE.isIdleHeld())
{
  const release = PAUSE.holdIdleTimer('t1')
  ok('잡으면 멈춘다', PAUSE.isIdleHeld())
  const release2 = PAUSE.holdIdleTimer('t2')
  eq('둘이 잡고 있다', PAUSE.idleHolders(), ['t1', 't2'])
  release()
  ok('하나 풀어도 멈춘 상태다', PAUSE.isIdleHeld())
  release2()
  ok('전부 풀면 다시 돈다', !PAUSE.isIdleHeld())
  // 같은 이름으로 두 번 잡아도 한 번으로 센다(엄격 모드에서 효과가 두 번 돈다).
  const a = PAUSE.holdIdleTimer('same')
  PAUSE.holdIdleTimer('same')
  a()
  ok('같은 이름은 한 번으로 센다', !PAUSE.isIdleHeld())
}
ok('검토 화면이 잡는다', /holdIdleTimer\('cards-review'\)/.test(code('app/cards/import/page.tsx')))
ok('등록 창도 잡는다', /holdIdleTimer\('cards-import-modal'\)/.test(code('components/cards/BulkImportModal.tsx')))
ok('판정이 멈춤을 본다', /paused: isIdleHeld\(\)/.test(SESS))
ok('풀리면 바로 다시 센다', /onIdleHoldChange\(check\)/.test(SESS))
ok('끊길 때 잡고 있던 자리를 적는다', /const held = idleHolders\(\)/.test(code('lib/session/logout.ts')))

console.log('\n── ⑥ 토큰 — 못 물어본 것과 없는 사람을 가린다 ──')
ok('망 오류는 「못 물어봤다」다',
  REASONS.isTransientAuthError({ name: 'AuthRetryableFetchError' })
  && REASONS.isTransientAuthError({ status: 0 })
  && REASONS.isTransientAuthError({ status: 500 })
  && REASONS.isTransientAuthError({ status: 429 })
  && REASONS.isTransientAuthError({ message: 'Failed to fetch' })
  && REASONS.isTransientAuthError({ message: 'fetch failed' }))
ok('토큰이 무효인 것은 「없는 사람」이다',
  !REASONS.isTransientAuthError({ status: 400, message: 'Invalid Refresh Token: Already Used' })
  && !REASONS.isTransientAuthError({ status: 401 })
  && !REASONS.isTransientAuthError({ code: 'invalid_grant' })
  && !REASONS.isTransientAuthError({ message: 'refresh_token_not_found' }))
ok('모르면 없는 사람으로 본다(정말 끝난 세션을 들여보내지 않는다)',
  !REASONS.isTransientAuthError(null) && !REASONS.isTransientAuthError({})
  && !REASONS.isTransientAuthError({ message: '뭔가 다른 일' }))
ok('미들웨어가 error 를 본다', /const \{ data, error \} = await supabase\.auth\.getUser\(\)/.test(MW)
  && /isTransientAuthError\(error\)/.test(MW))
ok('못 물어봤으면 그대로 들여보낸다', /if \(unknownWho && !isPublicPath\(pathname\)/.test(MW)
  && /return supabaseResponse/.test(MW))
ok('한 번 더 묻는 것은 못 물어봤을 때만', /if \(asked\.kind === 'unknown'\) \{/.test(MW))
/**
 * ⚠ 갱신된 쿠키를 **싣고 간다.** 이것이 빠지면 회전된 refresh token 을 잃어
 *   한 시간 뒤에 세션이 죽는다(이 파일 머리말 ③).
 */
ok('보내는 길은 쿠키를 싣는다', /function redirectKeepingCookies\(/.test(MW)
  && /for \(const c of carry\.cookies\.getAll\(\)\) res\.cookies\.set\(c\)/.test(MW))
// 맨손 redirect 는 **그 함수 안에 한 번**뿐이다. 다른 자리에 또 생기면 쿠키를 잃는다.
{
  const n = (MW.match(/NextResponse\.redirect\(url\)/g) || []).length
  ok(`맨손 redirect 는 그 함수 안의 한 번뿐이다 (${n})`, n === 1,
    'redirectKeepingCookies 로 보내야 갱신된 쿠키를 잃지 않는다')
}
{
  const n = (MW.match(/redirectKeepingCookies\(request, supabaseResponse/g) || []).length
  ok(`보내는 자리 넷이 다 그 길이다 (${n})`, n === 4)
}
// 401 한 번에 끊지 않는다 — 저장소 전체에서 센다.
{
  const files = ['lib/apiCaller.ts', 'lib/customerChange.ts', 'lib/appData/me.ts',
    'lib/quoteMutations.ts', 'lib/semiContact/index.ts']
  const bad = files.filter(f => /401[\s\S]{0,200}(signOut|logout\()/.test(code(f)))
  eq('401 을 받고 바로 끊는 곳', bad, [])
}

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
