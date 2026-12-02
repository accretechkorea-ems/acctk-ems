// 비밀번호 **초기화** — 권한 · 임시값 · 강제 변경 (2026-11-26).
//
//   node scripts/reset-password-check.js
//
// 서버도 키도 없이 돈다. 임시값 만들기는 **순수 모듈**이라 여기서 실제로 돌려 본다
// (lib/tempPassword.ts). 라우트·화면·미들웨어는 글로 확인한다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 관리자만 부른다 — 직원 계정을 다루는 자리와 **같은 판정**이다.
//   ② 임시값은 **서버가** 만든다. 영문 대소문자 + 숫자 10자, 헷갈리는 0·O·1·l 은 없다.
//   ③ 임시값은 **응답에만** 있다 — DB 에도 로그에도 남기지 않는다.
//   ④ 초기화하면 must_change_password 가 켜지고, 미들웨어가 그 사람을 새 비밀번호 화면으로
//     보낸다. 새 비밀번호를 저장하면 꺼진다.
//   ⑤ 칸이 아직 없어도 **초기화는 된다**(표식만 건너뛴다. 떠밀기도 없다).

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

let fails = 0
const eq = (name, got, want) => {
  const good = JSON.stringify(got) === JSON.stringify(want)
  if (!good) fails++
  console.log(`${good ? 'OK  ' : 'FAIL'} ${name}`)
  if (!good) console.log(`       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
}
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')

const T = load(path.join(ROOT, 'lib/tempPassword.ts'))
const A = load(path.join(ROOT, 'lib/accountRules.ts'))

console.log('── ① 임시 비밀번호 ──')
eq('길이 10', T.TEMP_PASSWORD_LENGTH, 10)
eq('헷갈리는 넷을 뺀다', [...T.TEMP_PASSWORD_BANNED], ['0', 'O', '1', 'l'])
eq('쓸 수 있는 글자는 58자', T.TEMP_PASSWORD_ALPHABET.length, 58)
for (const bad of T.TEMP_PASSWORD_BANNED) {
  ok(`  '${bad}' 는 글자 집합에 없다`, !T.TEMP_PASSWORD_ALPHABET.includes(bad))
}
ok('영문 대소문자와 숫자만', /^[A-Za-z2-9]+$/.test(T.TEMP_PASSWORD_ALPHABET))
// 실제로 많이 만들어 본다 — 길이·글자·중복을 한 번에 본다.
const made = Array.from({ length: 400 }, () => T.makeTempPassword())
ok('만든 값이 모두 10자', made.every(p => p.length === 10))
ok('만든 값에 금지 글자가 하나도 없다',
  made.every(p => [...T.TEMP_PASSWORD_BANNED].every(b => !p.includes(b))))
ok('400개가 모두 다르다(같은 값이 나오지 않는다)', new Set(made).size === 400)
ok('기준 길이를 넘는다(로그인 규칙과 어긋나지 않는다)',
  T.TEMP_PASSWORD_LENGTH >= A.PASSWORD_MIN, `${T.TEMP_PASSWORD_LENGTH} < ${A.PASSWORD_MIN}`)
// 치우치지 않는가 — 바이트를 0..255 로 돌려주면 모든 글자가 고르게 나와야 한다.
{
  let i = 0
  const seq = n => Uint8Array.from({ length: n }, () => i++ % 256)
  const s = T.makeTempPassword(seq, 2000)
  const count = new Map()
  for (const ch of s) count.set(ch, (count.get(ch) ?? 0) + 1)
  const vals = [...count.values()]
  ok('모든 글자가 나온다(버리는 값이 글자를 가리지 않는다)', count.size === 58, `${count.size}자`)
  ok('치우치지 않는다(가장 많은 글자와 적은 글자 차이 ≤ 1)',
    Math.max(...vals) - Math.min(...vals) <= 1, `${Math.min(...vals)}~${Math.max(...vals)}`)
}

console.log('\n── ② 라우트 ──')
const ROUTE = read('app/api/admin/reset-password/route.ts')
ok('관리자만 부른다', /loadCaller\(\{ kind: 'superadmin' \}/.test(ROUTE))
ok('service role 로 바꾼다', /sb\.auth\.admin\.updateUserById\(user\.id, \{ password: tempPassword \}\)/.test(ROUTE))
ok('임시값은 **서버가** 만든다', /makeTempPassword\(\)/.test(ROUTE)
  && /from '@\/lib\/tempPassword'/.test(ROUTE))
ok('임시값을 **응답으로만** 돌려준다', /tempPassword,/.test(ROUTE))
// DB 로 가는 글(`.update({…})` · `.insert({…})`) 안에 임시값이 들어가지 않는 것을 본다.
{
  const writes = [...ROUTE.matchAll(/\.(update|insert|upsert)\(\{[\s\S]{0,300}?\}\)/g)].map(m => m[0])
  ok(`DB 로 가는 글 ${writes.length}곳 어디에도 임시값이 없다`,
    writes.length > 0 && writes.every(w => !/tempPassword/.test(w)))
}
// 로그 줄에 값이 들어가지 않는 것을 **글자로** 본다.
{
  const logs = [...ROUTE.matchAll(/console\.(log|warn|error)\([\s\S]{0,400}?\n\s*\}\)/g)].map(m => m[0])
  ok(`로그 ${logs.length}줄 어디에도 임시값이 없다`, logs.every(l => !/tempPassword/.test(l)))
}
ok('누가·누구를·언제를 남긴다',
  /by: caller\.engineer_id/.test(ROUTE) && /target: engineerId/.test(ROUTE) && /at: new Date\(\)/.test(ROUTE))
ok('표식을 켠다', /update\(\{ must_change_password: true \}\)/.test(ROUTE))
ok('칸이 없으면 초기화만 하고 지나간다', /schemaMissing\(flagErr\.code\)/.test(ROUTE) && /forced = false/.test(ROUTE))
ok('직원·계정을 못 찾으면 404', /status: 404/.test(ROUTE))
ok('직원 번호가 이상하면 400', /Number\.isInteger\(engineerId\)/.test(ROUTE) && /status: 400/.test(ROUTE))

console.log('\n── ③ 화면 ──')
const BTN = read('components/admin/ResetPasswordButton.tsx')
const ADMIN = read('app/admin/page.tsx')
// 2026-12-01 — 표의 열이던 것이 **고치는 창 안**으로 옮겼다(표가 가로로 넘쳐 사업부·역할이 밀려 났다).
ok('직원 창 안에 선다', /<ResetPasswordButton/.test(ADMIN) && ADMIN.includes('engineerId={editEngineer.engineer_id}'))
ok('확인창 문구가 지시 그대로다',
  /의 비밀번호를 초기화합니다\. 임시 비밀번호는 한 번만 표시됩니다\./.test(BTN))
ok('공용 확인창을 쓴다(alert 아님)', /useConfirm\(\)/.test(BTN) && !/\balert\(/.test(BTN))
// 2026-12-02 — 안내 창이 **단추에서 떨어져 나갔다**(모달이 닫혀도 남아야 해서다).
//   그 내용은 이제 components/admin/TempPasswordModal.tsx 가 들고 있다. 아래 ⑥ 묶음이
//   층과 상태를 보고, 여기서는 **창의 내용**이 그대로 옮겨 갔는지만 본다.
const SHOW = read('components/admin/TempPasswordModal.tsx')
ok('공용 모달 부품을 쓴다', /<ModalCard/.test(SHOW) && /<ModalOverlay/.test(SHOW))
ok('값을 큰 글씨로 보여 준다', /fontSize: 24/.test(SHOW))
ok('복사 단추가 있다', /navigator\.clipboard\.writeText/.test(SHOW) && /복사/.test(SHOW))
ok('복사가 막히면 알려 준다(글자는 화면에 남는다)', /복사하지 못했습니다/.test(SHOW))
// 닫으면 창은 닫히고 값은 **10분**만 남는다(그 뒤에는 우리도 꺼내 줄 수 없다).
ok('닫는 길이 상태 한 곳을 지난다', /closeTempPassword\(\)/.test(SHOW))
ok('10분 안에 한 번 더 볼 수 있다고 적어 둔다', /분 안에<\/b>/.test(SHOW) && /다시 보기/.test(SHOW))
ok('그 뒤에는 못 본다고 적어 둔다', /다시 볼 수 없습니다/.test(SHOW) && /저장하지 않습니다/.test(SHOW))
ok('칸이 없을 때를 화면이 말한다', /must_change_password_20261126\.sql/.test(SHOW))

console.log('\n── ④ 강제 변경 ──')
const MW = read('middleware.ts')
const PAGE = read('app/account/change-password/page.tsx')
eq('그 화면 주소는 한 곳에 적는다', A.CHANGE_PASSWORD_PATH, '/account/change-password')
ok('미들웨어가 표식을 읽는다', /select\('resigned_date, must_change_password'\)/.test(MW))
ok('표식이 켜져 있으면 그리로 보낸다',
  /if \(mustChange && pathname !== CHANGE_PASSWORD_PATH\)/.test(MW))
ok('그 화면 자신은 보내지 않는다(무한 이동 금지)', /pathname !== CHANGE_PASSWORD_PATH/.test(MW))
ok('칸이 없으면 떠밀지 않는다(42703 폴백)',
  /error\.code === '42703'/.test(MW) && /resigned_date'\)/.test(MW))
ok('재직 판정은 그대로다', /isResigned\(data\)/.test(MW))
ok('화면이 있다', fs.existsSync(path.join(ROOT, 'app/account/change-password/page.tsx')))
ok('길이 규칙은 기존 것을 그대로 쓴다',
  /isPasswordLongEnough/.test(PAGE) && /PASSWORD_SHORT_MESSAGE/.test(PAGE))
ok('두 번 적게 해 오타를 막는다', /일치하지 않습니다/.test(PAGE))
ok('지금 비밀번호는 묻지 않는다(임시값으로 이미 들어와 있다)', !/현재 비밀번호/.test(PAGE))

console.log('\n── ④-ⓑ 표식 해제 → 이동 (2026-12-02) ──')
/**
 * **멈춤이 없다.**
 *
 * engineers 는 열 단위로 권한을 주는 표라 화면에서 must_change_password 를 고치면
 * 42501 로 거절된다. 전에는 그 실패를 로그로만 남기고 홈으로 옮겼고, 표식이 그대로라
 * 미들웨어가 다시 이 화면으로 돌려보내 「이동 중…」에서 섰다. 이제는 ① 서버가 끄고
 * ② 성공 응답을 받은 뒤 ③ 새 토큰을 받고 ④ 통째로 옮긴다. 못 끄면 **로그인 화면**으로
 * 보낸다 — 세워 두지 않는다.
 */
const CLEAR = read('app/api/account/password-changed/route.ts')
eq('끄는 자리는 한 곳에 적는다', A.CLEAR_FLAG_PATH, '/api/account/password-changed')
ok('화면은 더 이상 그 칸을 직접 고치지 않는다', !/\.update\(\{ must_change_password/.test(PAGE))
ok('라우트가 service role 로 끈다',
  /update\(\{ must_change_password: false \}\)/.test(CLEAR)
  && /loadCaller\(\{ kind: 'login' \}/.test(CLEAR))
// 남의 표식을 끄는 길을 열지 않는다 — 몸통에서 번호를 받지 않는다.
ok('본인 행만 끈다', /\.eq\('engineer_id', caller\.engineer_id\)/.test(CLEAR)
  && !/req\.json\(\)/.test(CLEAR))
ok('칸이 없으면 성공으로 돌려준다(끌 것이 없다)',
  /schemaMissing\(error\.code\)/.test(CLEAR) && /cleared: false/.test(CLEAR))
ok('그 밖의 실패는 500 으로 알린다', /status: 500/.test(CLEAR))
// 순서 — 끄기 → 새 토큰 → 이동. 글자가 놓인 차례로 본다.
{
  const iClear = PAGE.indexOf(`fetch(CLEAR_FLAG_PATH`)
  const iCheck = PAGE.indexOf(`if (!cleared)`)
  const iFresh = PAGE.indexOf(`refreshSession()`)
  const iGo = PAGE.indexOf(`window.location.replace('/dashboard')`)
  ok('넷이 다 있다', [iClear, iCheck, iFresh, iGo].every(i => i > 0))
  ok('끄기 → 확인 → 새 토큰 → 이동 순서다', iClear < iCheck && iCheck < iFresh && iFresh < iGo)
}
// 화면 안 이동이 아니라 **통째로** 옮긴다 — 미들웨어가 되돌려보낼 때 멈춘 것처럼 보인다.
ok('통째로 옮긴다(router.replace 가 아니다)',
  /window\.location\.replace\('\/dashboard'\)/.test(PAGE) && !/router\.replace/.test(PAGE))
// 실패 — 비밀번호는 이미 바뀌었다. 그 사실을 적고 로그인으로 보낸다.
const P = load(path.join(ROOT, 'app/account/change-password/page.tsx'))
eq('실패 안내는 지시 그대로다', P.RELOGIN_MESSAGE, '바뀌었습니다. 다시 로그인해 주세요')
ok('실패하면 로그인 화면으로 보낸다',
  /setNotice\('relogin'\)/.test(PAGE)
  && /signOut\(\)/.test(PAGE)
  && /window\.location\.replace\('\/login'\)/.test(PAGE))
// 로그아웃을 먼저 한다 — 표식이 켜진 채 /login 으로 가면 미들웨어가 다시 떠민다.
{
  const iOut = PAGE.indexOf(`signOut()`)
  const iLogin = PAGE.indexOf(`window.location.replace('/login')`)
  ok('로그아웃 뒤에 로그인 화면으로', iOut > 0 && iLogin > iOut)
}
ok('멈추지 않는다(끝까지 가는 길이 둘 다 있다)',
  /window\.location\.replace\('\/dashboard'\)/.test(PAGE)
  && /window\.location\.replace\('\/login'\)/.test(PAGE))

console.log('\n── ⑤ SQL ──')
const SQL = read('db/must_change_password_20261126.sql')
ok('칸을 더한다', /add column if not exists must_change_password boolean not null default false/.test(SQL))
ok('스키마를 깨운다', /notify pgrst, 'reload schema'/.test(SQL))
// 함정을 적어 두었다 — 이 칸에 grant update 를 주는 길로 가지 않는다.
ok('열 권한 함정을 적어 두었다', /42501/.test(SQL) && /grant update \(must_change_password\)/.test(SQL))
ok('APPLIED.md 에 적어 두었다', /must_change_password_20261126\.sql/.test(read('db/APPLIED.md')))

console.log('\n── ⑥ 안내 창은 모달 **밖**에, 모달 **위**에 (2026-12-02) ──')
/**
 * ── 무엇이 틀렸었나 ───────────────────────────────────────────────────
 *   안내 창을 「비밀번호 초기화」 단추가 제 안에서 그렸다. 그 단추는 직원 ✎ **창 안**에
 *   있어서 두 가지가 났다 —
 *     ① ✎ 창은 Z.subModal(10010) 인데 안내 창은 기본값 Z.modal(10000) 이라 뒤에 깔렸다.
 *     ② 「취소」·「저장」으로 ✎ 창을 닫으면 단추가 사라지면서 **값도 함께 사라졌다.**
 *
 * ── 지금 지키는 것 ───────────────────────────────────────────────────
 *   값은 모달 밖(lib/tempPasswordNotice.ts), 창은 화면 뿌리(TempPasswordModal),
 *   층은 Z.notice — 서브모달 **위**, 확인 창 **아래**. 10분 안에는 다시 볼 수 있다.
 */
const N = load(path.join(ROOT, 'lib/tempPasswordNotice.ts'))
const Zt = load(path.join(ROOT, 'lib/zIndex.ts')).Z
const NOTICE = read('components/admin/TempPasswordModal.tsx')
const BTN2 = read('components/admin/ResetPasswordButton.tsx')

// ─ 층 ─
ok('안내 층이 서브모달 위, 확인 창 아래', Zt.subModal < Zt.notice && Zt.notice < Zt.confirm)
ok('안내 창이 그 층을 쓴다', /zIndex: Z\.notice/.test(NOTICE))
// 공용 부품으로 띄운다 — ModalOverlay 가 body 로 포털한다(조상의 transform 에 잘리지 않는다).
ok('공용 카드·공용 바탕을 쓴다', /<ModalCard/.test(NOTICE) && /<ModalOverlay/.test(NOTICE))
ok('바탕이 body 로 포털한다', /createPortal\(overlay, document\.body\)/.test(read('components/common/ModalOverlay.tsx')))

// ─ 모달이 닫혀도 남는다 ─
// 단추는 더 이상 창을 그리지 않는다 — 값을 모듈 상태에 넣을 뿐이다.
ok('단추 안에 창이 없다', !/<ModalOverlay/.test(BTN2) && /showTempPassword\(/.test(BTN2))
// 창은 **모든 모달 바깥**에서 한 번만 선다.
ok('화면 뿌리에 한 번 선다', /<TempPasswordModal \/>/.test(ADMIN)
  && ADMIN.split('<TempPasswordModal').length === 2)
// 값은 어디에도 저장하지 않는다 — 브라우저 메모리에만 있다.
ok('저장소에 쓰지 않는다',
  !/localStorage|sessionStorage|document\.cookie/.test(read('lib/tempPasswordNotice.ts'))
  && !/localStorage/.test(NOTICE) && !/localStorage/.test(BTN2))

// ─ 상태 — 실제로 돌려 본다 ─
{
  N.resetTempPasswordStore()
  const t0 = 1_000_000
  N.showTempPassword({ engineerId: 7, name: '홍길동', password: 'Ab3dEf7hJk', forced: true }, t0)
  ok('띄우면 떠 있다', N.readTempPassword()?.engineerId === 7)
  // 「닫기」 — 창은 닫히지만 **값은 남는다**(다시 보기).
  N.closeTempPassword()
  ok('닫으면 창만 닫힌다', N.readTempPassword() === null)
  ok('10분 안에는 남아 있다', N.lastTempPassword(7, t0 + 9 * 60_000) != null)
  ok('10분이 지나면 못 본다', N.lastTempPassword(7, t0 + 11 * 60_000) === null)
  ok('남의 것은 못 본다', N.lastTempPassword(8, t0) === null)
  // 다시 보기 — 같은 값이 다시 뜬다.
  ok('다시 보기가 된다', N.revealTempPassword(7, t0 + 60_000) === true && N.readTempPassword()?.password === 'Ab3dEf7hJk')
  ok('10분 뒤에는 다시 보기도 안 된다',
    N.revealTempPassword(7, t0 + 11 * 60_000) === false)
  // 아예 버리면 둘 다 없다.
  N.forgetTempPassword()
  ok('버리면 아무것도 없다', N.readTempPassword() === null && N.lastTempPassword(7, t0) === null)
  N.resetTempPasswordStore()
}
eq('다시 보기 글자', N.REVEAL_LABEL, '마지막 임시 비밀번호 다시 보기')
eq('다시 보는 동안은 10분', N.TEMP_PASSWORD_REVEAL_MS, 10 * 60 * 1000)
// 다시 보기는 super admin·admin 만 — 화면이 그 판정을 넘긴다.
ok('다시 보기는 super admin·admin 만',
  /canReveal=\{isSuper \|\| roleOf\(currentEngineer\) === 'admin'\}/.test(ADMIN)
  && /canReveal = false/.test(BTN2))

// ─ 같은 구조가 다른 데 남아 있지 않다 ─
/**
 * 모달 **안에서** 열리는 창이 층을 적지 않으면 같은 일이 난다. 2026-12-02 에 저장소를
 * 훑어 그 모양을 하나 더 찾았다 — 내 견적 창(MyQuoteCard) 안의 실주 사유(LostModal).
 * 그쪽도 층을 적어 두었다.
 */
ok('실주 사유 창도 층을 적는다', /zIndex: Z\.subModal/.test(read('components/forecast/LostModal.tsx')))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
