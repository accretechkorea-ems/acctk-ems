// **자동 로그아웃** — 쓰고 있는데 튕기지 않게 (2026-11-27, 묶음5 8).
//
//   node scripts/session-idle-check.js
//
// ── 신고 ──────────────────────────────────────────────────────────────────
//   「사용 중에도 로그아웃된다.」 조사에서 두 갈래가 나왔다:
//
//   ① **활동으로 안 세던 일들** — 듣는 일이 click·keydown·mousemove 셋뿐이었다.
//      긴 표를 **굴려** 읽거나 폰에서 **쓸어 넘기는** 동안에는 30분이 꼬박 흘렀다.
//      게다가 **거품 단계**로 들어서, 가는 길에 stopPropagation 을 부르는 자리를
//      (체크칸·트리 화살표·줄 안의 링크) 눌러 일하는 동안 타이머가 멈추지 않았다.
//
//   ② **미들웨어가 한 번 묻고 쫓아냈다** — `getUser()` 는 Auth 서버에 묻는 망 요청이다.
//      그 한 번이 끊기거나 늦으면 user 가 null 로 오고 바로 /login 으로 보냈다.
//      토큰은 멀쩡한데 **화면을 옮기다** 튕긴다. 화면 전환마다 이 요청이 한 번씩 나간다.
//
// ── 2026-12-03 전수 조사로 옮긴 것 ───────────────────────────────────────
//   규칙(값·사건 목록·판정)이 **lib/session/idle.ts** 로 옮겼다 — 순수 모듈이라
//   하네스가 **실제로 돌려** 본다. 이 파일은 「화면이 그 규칙을 쓰는가」를 보고,
//   판정 표·활동 범위·명함 멈춤은 scripts/idle-logout-check.js 가 본다.
//
// 키 없이 서버 없이 돈다 — 글자만 읽는다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
const ROOT = path.join(__dirname, '..')
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
/** 주석을 뺀 몸통 — 「없어야 한다」가 제 설명에 걸리지 않게. CRLF 도 받는다. */
const code = src => src
  .split(/\r?\n/)
  .map(l => l.replace(/(^|[^:])\/\/.*$/, '$1'))
  .join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, '')

let fails = 0
const ok = (name, good, extra) => {
  if (!good) fails++
  console.log(`${good ? 'OK  ' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`)
}

// 규칙 모듈을 **그대로 돌려** 본다(값이 화면에서 옮겨 갔다).
const ts = load(path.join(ROOT, 'node_modules/typescript'))
const Module = load('module')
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
const IDLE = load(path.join(ROOT, 'lib/session/idle.ts'))

const SM = read('components/common/SessionManager.tsx')
const SMC = code(SM)
const MW = read('middleware.ts')

console.log('── ① 무엇을 활동으로 세나 ──')
ok('누름 — pointerdown(마우스·펜·손가락 한 길)', IDLE.DIRECT_EVENTS.includes('pointerdown'))
ok('키 입력 — keydown', IDLE.DIRECT_EVENTS.includes('keydown'))
ok('터치 — touchstart', IDLE.DIRECT_EVENTS.includes('touchstart'))
// 굴려 읽는 것도 쓰는 것이다. 이것이 빠져 있던 것이 신고의 한 몫이다.
ok('**굴리기 — scroll**', IDLE.THROTTLED_EVENTS.includes('scroll'))
// 2026-12-03 — mousemove → **pointermove**(펜·터치까지 한 길로).
ok('포인터 이동', IDLE.THROTTLED_EVENTS.includes('pointermove'))
ok('탭으로 돌아오기 — visibilitychange', /visibilitychange/.test(SMC))
ok('돌아오면 판정부터 하고 그 뒤에 시계를 되돌린다',
  /check\(\)\s*\r?\n\s*if \(!leavingRef\.current && idleFor\(\) < LIMIT_MS\) touch\(\)/.test(SM))
// 2026-12-03 — **앱의 서버 호출**도 활동이다(명함 OCR 이 30분을 쓴다).
ok('앱의 서버 호출도 센다', IDLE.countsAsActivity('/api/cards/ocr-bulk')
  && /window\.fetch = wrapped/.test(SMC))

console.log('\n── ②. 가려지지 않게 듣는다 ──')
// 거품 단계로 들으면 stopPropagation 한 번에 활동이 사라진다.
ok('**잡는 단계**(capture)로 듣는다', IDLE.CAPTURE_EVENTS.capture === true)
ok('굴리기를 막지 않는다(passive)', IDLE.CAPTURE_EVENTS.passive === true)
ok('붙일 때도 뗄 때도 같은 옵션을 준다 — 안 떼어지면 효과가 쌓인다',
  (SMC.match(/addEventListener\(ev, \w+, CAPTURE_EVENTS\)/g) || []).length === 2
  && (SMC.match(/removeEventListener\(ev, \w+, CAPTURE_EVENTS\)/g) || []).length === 2)
ok('쏟아지는 일은 10초에 한 번만 적는다', IDLE.THROTTLE_MS === 10 * 1000)

console.log('\n── ③ 여러 탭 ──')
// 한 탭에서 일하면 다른 탭의 타이머도 함께 연장돼야 한다.
ok('활동 시각을 localStorage 로 나눠 쓴다', IDLE.ACTIVITY_KEY === 'lastActivity'
  && /localStorage\.setItem\(ACTIVITY_KEY/.test(SMC))
// 2026-12-03 — 다른 탭의 활동을 **그 자리에서** 받는다(전에는 다음 10초 검사를 기다렸다).
ok('storage 로 바로 따라간다', /window\.addEventListener\('storage', onStorage\)/.test(SMC))
ok('경과도 그 칸에서 읽는다(탭마다 따로 세지 않는다)', /localStorage\.getItem\(ACTIVITY_KEY\)/.test(SMC))
ok('한 탭이 끊기면 다른 탭도 같은 곳으로 간다', /SIGNED_OUT/.test(SMC) && /IDLE_FLAG/.test(SMC))
ok('손으로 한 로그아웃과 가른다(표식 수명)', IDLE.IDLE_FLAG_TTL === 15 * 1000)

console.log('\n── ④ 경고 모달 ──')
// 2026-12-03 — 경고를 1분 전 → **2분 전**으로 당겼다(1분은 자리를 비운 사람이 못 본다).
ok('로그아웃 30분 · 경고 28분', IDLE.DEFAULT_IDLE_MINUTES === 30 && IDLE.WARN_BEFORE_MS === 2 * 60 * 1000)
// 60초마다 보면 경고 구간 한 칸을 통째로 건너뛸 수 있다 — 경고가 안 뜨고 끊긴다.
ok('10초마다 본다(경고가 제 시각에 걸리게)', IDLE.TICK_MS === 10 * 1000)
ok('공용 카드로 띄운다', /<ModalCard/.test(SM) && /<ModalOverlay/.test(SM))
ok('확인 창과 같은 층', /zIndex: Z\.confirm/.test(SM))
ok('글은 「2분 뒤 자동 로그아웃됩니다」', IDLE.warnTitle(2 * 60 * 1000) === '2분 뒤 자동 로그아웃됩니다')
ok('단추는 「계속 사용」 하나', /계속 사용/.test(SM))
ok('바깥을 눌러도 이어 쓴다(누른 것 자체가 활동이다)', /<ModalOverlay onClose=\{touch\}/.test(SM))
// 숨은 탭에서는 모달을 띄워도 아무도 못 본다 — 돌아온 순간에 판정한다.
ok('숨은 탭에서는 판정하지 않는다',
  IDLE.idleVerdict({ idleMs: 99 * 60 * 1000, limitMs: 30 * 60 * 1000, visible: false, paused: false }) === 'ok')

console.log('\n── ⑤ 토큰을 못 물어봤을 때 ──')
ok('미들웨어가 **한 번 더** 묻는다', /let asked = await askUser\(\)/.test(MW)
  && /asked = await askUser\(\)/.test(MW))
ok('곧바로 묻지 않고 쉬었다 묻는다', /AUTH_RETRY_MS = 250/.test(MW) && /setTimeout\(r, AUTH_RETRY_MS\)/.test(MW))
/**
 * 2026-12-03 — **error 를 버리고 있었다.** supabase-js 는 망 오류·5xx 에 예외를 던지지
 * 않고 `{ user: null, error }` 를 준다 — 그래서 와이파이가 한 번 끊기면 멀쩡한 세션이
 * /login 으로 보내졌다. 이제 「못 물어봤다」와 「없는 사람」을 가른다.
 */
ok('망이 끊긴 것은 「없는 사람」이 아니다', /isTransientAuthError\(error\)/.test(MW)
  && /kind: 'unknown'/.test(MW))
ok('못 물어봤으면 그대로 들여보낸다', /if \(unknownWho && !isPublicPath\(pathname\)/.test(MW))
ok('두 번 다 없을 때만 로그인으로 보낸다',
  MW.indexOf('asked = await askUser()') < MW.indexOf('if (!user && !isPublicPath(pathname)'))

console.log(fails === 0 ? '\n전부 통과' : `\n실패 ${fails}건`)
process.exit(fails === 0 ? 0 : 1)
