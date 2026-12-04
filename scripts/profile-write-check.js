// 내 프로필 저장 — **대상은 세션이 정한다** (2026-12-04, 낮 5부).
//
//   node scripts/profile-write-check.js
//
// ── 무엇을 지키나 ────────────────────────────────────────────────────────────
//   `engineers` 는 이름·이니셜·**권한**·퇴사일이 사는 표다. 내 정보 화면이 그 표를
//   브라우저에서 직접 고치고 있었고, 고칠 대상(`engineer_id`)도 화면이 들고 있는
//   값이었다. 지금은 `/api/profile` 이 쓰고, 대상은 쿠키에서 나온다.
//
//   그래서 이 검사의 핵심은 두 줄이다:
//     ① 라우트가 몸통의 `engineer_id` 를 **읽지 않는다**(보낼 수 없으니 길이 없다).
//     ② 쓰는 칸이 **일곱으로 고정**이다 — `permission_level`·`role`·`resigned_date`
//        가 이 길로 새면 「내 프로필 저장」이 권한 상승 창구가 된다.
//
// 꼴을 만드는 함수는 순수 함수라 **돌려 본다**. 키 없이, 서버 없이 돈다.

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
const ok = (name, cond, hint) => {
  if (cond) console.log(`OK   ${name}`)
  else { fails++; console.error(`FAIL ${name}${hint ? `  — ${hint}` : ''}`) }
}
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want),
  `got ${JSON.stringify(got)} · want ${JSON.stringify(want)}`)

// 소스 읽기·주석 걷기는 **scripts/lib/source.js 한 곳**이다(줄끝 정규화 포함).
const { readSource: read, sourceOf: code } = load('./lib/source')

const W = load(path.join(ROOT, 'lib/profileWrite.ts'))
const ROUTE = code('app/api/profile/route.ts')
const ROUTE_RAW = read('app/api/profile/route.ts')
const SCREEN = code('app/account/page.tsx')

console.log('── ① 쓰는 칸은 **일곱으로 고정** ──')
{
  const r = W.profilePatch({
    name: '  홍길동 ', initials: ' ab ', tel: ' 010-0000-0000 ',
    profile_image_url: 'profile-20-1.jpg',
    home_address: ' 서울 ', home_lat: '37.5', home_lng: 127,
    // ⚠ 보내서는 안 되는 칸들 — 꼴을 만드는 함수가 **버려야** 한다.
    engineer_id: 999, permission_level: 'superadmin', role: 'super_admin',
    resigned_date: null, teams: '임원', email: 'x@y.z',
  })
  eq('칸 이름 일곱', Object.keys(r.patch).sort(),
    ['home_address', 'home_lat', 'home_lng', 'initials', 'name', 'profile_image_url', 'tel'])
  eq('다듬기도 그대로', r.patch, {
    name: '홍길동', initials: 'AB', tel: '010-0000-0000',
    profile_image_url: 'profile-20-1.jpg',
    home_address: '서울', home_lat: 37.5, home_lng: 127,
  })
}

console.log('── ② 빈 값·주소 없음 ──')
{
  const r = W.profilePatch({ name: '김', initials: '', tel: '', profile_image_url: '', home_address: '' })
  eq('빈 글자는 null', [r.patch.initials, r.patch.tel, r.patch.profile_image_url, r.patch.home_address],
    [null, null, null, null])
  // 주소를 비우면 좌표도 비운다 — 주소 없는 좌표는 쓸모가 없다(화면의 규칙 그대로).
  const r2 = W.profilePatch({ name: '김', home_address: '', home_lat: 37.5, home_lng: 127 })
  eq('주소가 비면 좌표도 null', [r2.patch.home_lat, r2.patch.home_lng], [null, null])
  // 0 은 수다 — 적도·본초자오선을 버리지 않는다.
  const r3 = W.profilePatch({ name: '김', home_address: '어딘가', home_lat: 0, home_lng: 0 })
  eq('0 은 살린다', [r3.patch.home_lat, r3.patch.home_lng], [0, 0])
  // 수가 아니면 null — 글자를 좌표 칸에 넣지 않는다.
  const r4 = W.profilePatch({ name: '김', home_address: '어딘가', home_lat: '아니오', home_lng: null })
  eq('수가 아니면 null', [r4.patch.home_lat, r4.patch.home_lng], [null, null])
}

console.log('── ③ 이름이 없으면 꼴을 만들지 않는다 ──')
{
  for (const v of ['', '   ', null, undefined, 42]) {
    const r = W.profilePatch({ name: v })
    ok(`이름 ${JSON.stringify(v)} 는 거절`, 'code' in r && r.code === W.PROFILE_NAME_REQUIRED)
  }
}

console.log('── ④ 라우트는 몸통의 engineer_id 를 **읽지 않는다** ──')
{
  // 이 한 줄이 이 일의 전부다. body 에서 번호를 받으면 남의 행을 고치는 길이 생긴다.
  ok('몸통에서 번호를 꺼내지 않는다', !/body[.[]\s*['"]?engineer_id/.test(ROUTE),
    'body 의 engineer_id 를 읽기 시작했다 — 남의 행을 고치는 길이다')
  ok('세션의 번호로 쓴다', /\.eq\('engineer_id', caller\.engineer_id\)/.test(ROUTE))
  ok('쓰는 표는 engineers 하나다', (ROUTE.match(/\.from\('engineers'\)/g) || []).length >= 1)
  // 권한 칸이 이 길로 새지 않는지 — 라우트 코드에 그 낱말이 **없어야** 한다.
  // ⚠ **칸 이름이 아니라 칸을 쓰는 꼴**(`이름:`)로 센다. resigned_date 는 이니셜 겹침을
  //   볼 때 **읽는다**(select) — 읽기는 막을 일이 아니고, 막아야 하는 것은 쓰기다.
  for (const col of ['permission_level', 'role', 'resigned_date', 'teams', 'position', 'email', 'office']) {
    ok(`${col} 을 쓰지 않는다`, !new RegExp(col + '\s*:').test(ROUTE),
      '권한 칸이 내 프로필 저장으로 새면 권한 상승 창구다')
  }
  ok('왜 그런지 적었다', /관리자 화면의 일/.test(ROUTE_RAW) && /update-engineer/.test(ROUTE_RAW))
}

console.log('── ⑤ 겹친 이니셜 — 쓰기 전에 보고, 글자는 하나다 ──')
{
  ok('쓰기 전에 본다', ROUTE.indexOf("isInitialsTaken") < ROUTE.indexOf(".update(patch)"))
  ok('조회가 실패하면 막는다', /peerErr/.test(ROUTE) && /return NextResponse/.test(ROUTE))
  ok('23505 도 같은 글자로', /isInitialsUniqueViolation/.test(ROUTE) && /INITIALS_TAKEN_MESSAGE/.test(ROUTE))
  ok('화면이 그 낱말로 글자를 고른다', /PROFILE_INITIALS_TAKEN/.test(SCREEN) && /INITIALS_TAKEN_MESSAGE/.test(SCREEN))
}

console.log('── ⑥ 화면은 더 이상 그 표를 쓰지 않는다 ──')
{
  const writes = [...SCREEN.matchAll(/\.from\('engineers'\)\s*\n?\s*\.(insert|update|delete|upsert)/g)]
  eq('화면의 engineers 쓰기', writes.map(m => m[1]), [])
  ok('라우트를 부른다', /fetch\('\/api\/profile'/.test(SCREEN))
  // 사진 올리기·지오코딩은 **화면에 남는다** — 순서를 바꾸면 고아 사진이 생긴다.
  ok('사진 올리기는 화면에 남는다', /storage\s*\n?\s*\.from\(PROFILE_BUCKET\)/.test(SCREEN))
  // 올리는 자리(.upload)보다 겹침 검사가 **앞**에 있어야 고아 사진이 남지 않는다.
  ok('이니셜을 사진보다 먼저 본다', SCREEN.indexOf('isInitialsTaken') < SCREEN.indexOf('.upload('))
}

console.log(fails === 0 ? '\n전부 통과' : `\n실패 ${fails}건`)
process.exit(fails === 0 ? 0 : 1)
