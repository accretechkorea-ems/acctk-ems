// 명함 — **대리 등록 · 소유자 · 필터 반영 엑셀** (2026-12-01)
//
//   node scripts/card-owner-check.js
//
// ── 무엇이 바뀌었나 ─────────────────────────────────────────────────────
//   명함 한 줄이 아는 사람이 **둘**이 됐다.
//     engineer_id        담은 사람(등록자) — 자동이고 바뀌지 않는다
//     owner_engineer_id  명함 주인(소유자) — 고르고, 나중에 옮긴다
//   남의 명함을 대신 담는 일이 잦아서다(비서가 임원 것을, 전시회 뒤 한 사람이 묶음을).
//
// 지키는 약속
//   ① 주인의 **기본값은 나**다 — 등록 경로 어디서나.
//   ② 남의 이름으로 담으면 **한 번 묻는다**.
//   ③ 필터와 엑셀은 **같은 조건**을 본다 — 화면에서 본 줄과 파일의 줄이 같다.
//   ④ 칸이 아직 없어도 돈다(42703) — 담기고, 보이고, 고르는 칸만 숨는다.
//   ⑤ 소유자 변경은 **super_admin 만**(2026-12-02. 전에는 주인·등록자·admin 셋이었다).
//   ⑥ **명함은 주인의 것이다**(2026-12-02) — 목록·검색·상세·엑셀·수정·삭제가 다
//     owner_engineer_id = 나 뿐이다. 대신 담아 준 사람도 승인 뒤로는 못 본다.
//     super_admin 만 전체를 본다. admin 도 제 것만이다(사업부 범위가 아니다).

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

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
const C = load(path.join(ROOT, 'lib/businessCard.ts'))
const Q = load(path.join(ROOT, 'lib/businessCardQuery.ts'))
const X = load(path.join(ROOT, 'lib/businessCardExcel.ts'))
const B = load(path.join(ROOT, 'lib/businessCardBulk.ts'))

const SQL = read('db/cards_owner_20261201.sql')
const PAGE = read('app/cards/page.tsx')
const FORM = read('components/cards/CardFormModal.tsx')
const REVIEW = read('app/cards/import/page.tsx')
const ROUTE = read('app/api/cards/owner/route.ts')
const CREATE = read('app/api/business-card/route.ts')

console.log('\n── ① 소유자 칸 ──')
ok('SQL 은 칸 하나 + 지난 줄 채우기 + 알림',
  /add column if not exists owner_engineer_id integer references public\.engineers/.test(SQL)
  && /set owner_engineer_id = engineer_id/.test(SQL)
  && /notify pgrst, 'reload schema'/.test(SQL))
ok('지난 줄은 **비어 있는 것만** 채운다(재실행 안전)', /where owner_engineer_id is null/.test(SQL))
ok('[0단계] 조회가 있다', /information_schema\.columns/.test(SQL) && /\[0단계\]/.test(SQL))
// 이 표에는 created_by 가 없다 — 뜻이 같은 칸(engineer_id)으로 채운다고 적어 두었다.
ok('created_by 가 없다는 것을 적어 두었다', /created_by/.test(SQL) && /engineer_id/.test(SQL))

// 칸이 아직 없으면 **담은 사람이 주인**이다 — 그때는 둘이 늘 같았다.
eq('칸이 있으면 그 값', C.ownerIdOf({ owner_engineer_id: 9, engineer_id: 4 }), 9)
eq('칸이 없으면 담은 사람', C.ownerIdOf({ engineer_id: 4 }), 4)
eq('둘 다 없으면 없음', C.ownerIdOf({}), null)
eq('사람 한 명을 적는 한 가지 모양', C.personLabel({ name: '권재원', position: '책임' }), '권재원 책임')
eq('직급이 없으면 이름만', C.personLabel({ name: '권재원' }), '권재원')

console.log('\n── ② 기본값은 나 · 남이면 한 번 묻는다 ──')
eq('빈 폼의 주인은 비어 있다(화면이 나로 채운다)', C.EMPTY_CARD_FORM.owner_engineer_id, null)
ok('등록 창은 나를 기본값으로 세운다', FORM.includes('owner_engineer_id: meId ?? null'))
ok('고르는 칸이 있다', FORM.includes('명함 주인') && FORM.includes('bc-owner'))
eq('묻는 말', C.proxyCreateQuestion('권재원 책임', 12), '권재원 책임 이름으로 12건 등록합니다')
ok('한 장 등록에서 묻는다',
  PAGE.includes('proxyCreateQuestion(') && /owner !== Number\(me\?\.engineer_id \?\? 0\)/.test(PAGE))
// 여러 장 검토 화면은 **묶음 전체**에 한 번만 — 마흔 쪽을 마흔 번 고르게 하지 않는다.
ok('검토 화면은 하단에 한 번만', REVIEW.includes('명함 주인') && REVIEW.includes('ownerId'))
ok('그 묶음 전체에 걸린다', /import_batch_id: batchId, owner_engineer_id: ownerId/.test(REVIEW))
ok('검토 화면도 남이면 묻는다', REVIEW.includes('proxyCreateQuestion(who, tally.approved)'))
ok('담은 사람은 그대로 남는다', /snap/.test(CREATE) && /owner_engineer_id: owner/.test(CREATE))

console.log('\n── ③ 필터 → 엑셀, 같은 조건 ──')
eq('기본 소유자는 나', Q.EMPTY_FILTER.owner, 'me')
eq('기본값은 주소에 적지 않는다', Q.queryFromFilter(Q.EMPTY_FILTER), '')
eq('전체는 주소에 적는다', Q.queryFromFilter({ ...Q.EMPTY_FILTER, owner: 'all' }), '?own=all')
eq('사람도 주소에 적는다', Q.queryFromFilter({ ...Q.EMPTY_FILTER, owner: 7 }), '?own=7')
eq('주소를 다시 읽으면 같은 값', Q.filterFromQuery(new URLSearchParams('own=7')).owner, 7)
eq('깨진 값은 나로 떨어진다', Q.filterFromQuery(new URLSearchParams('own=zzz')).owner, 'me')

/** 명함 넷 — 주인이 서로 다르다(3번은 칸이 없어 담은 사람이 주인이다). */
const CARDS = [
  { card_id: 1, name: 'ㄱ', division: '계측', registered_at: '2026-11-20', engineer_id: 4, owner_engineer_id: 4 },
  { card_id: 2, name: 'ㄴ', division: '계측', registered_at: '2026-11-21', engineer_id: 4, owner_engineer_id: 9 },
  { card_id: 3, name: 'ㄷ', division: '계측', registered_at: '2026-10-02', engineer_id: 9 },
  { card_id: 4, name: 'ㄹ', division: '계측', registered_at: '2026-11-22', engineer_id: 7, owner_engineer_id: 4 },
]
const ALLOW = ['계측']
/** 거른 번호들. seesAll 을 적지 않으면 **제 것만** 본다(기본값이 그렇다). */
const ids = (f, seesAll) =>
  Q.applyCardFilter(CARDS, { ...Q.EMPTY_FILTER, ...f }, ALLOW, 4, seesAll).map(c => c.card_id)
eq('기본(나=4)은 내 것만', ids({}), [1, 4])
eq('super admin 의 전체', ids({ owner: 'all' }, true), [1, 2, 3, 4])
eq('super admin 은 남의 것도 고를 수 있다', ids({ owner: 9 }, true), [2, 3])
// 등록자 조건은 **담은 사람**을 본다 — 대리 등록을 찾는 칸이다.
eq('등록자로 찾으면 대리 등록이 나온다', ids({ owner: 'all', engineerId: 7 }, true), [4])

// 엑셀은 **받은 줄 그대로**다 — 화면이 거른 줄을 그대로 넘긴다.
const SHOWN = Q.applyCardFilter(CARDS, { ...Q.EMPTY_FILTER, owner: 'all' }, ALLOW, 4, true)
const OWNERS = new Map([[4, '권재원 책임'], [9, '홍길동 선임'], [7, '임꺽정 수석']])
const aoa = X.cardRowsAoA(SHOWN, '2026-12-01', OWNERS)
eq('줄 수 = 머리글 + 거른 줄', aoa.length, SHOWN.length + 1)
const head = aoa[0]
ok('소유자·등록자 열이 둘 다 있다', head.includes('소유자') && head.includes('등록자'))
const ownerCol = head.indexOf('소유자')
eq('소유자 열의 값', [aoa[1][ownerCol], aoa[2][ownerCol], aoa[3][ownerCol]],
  ['권재원 책임', '홍길동 선임', '홍길동 선임'])
ok('화면이 쓰는 줄과 같은 줄을 넘긴다', PAGE.includes('exportCardXlsx(shown, today, {'))
ok('소유자 이름표를 함께 넘긴다', PAGE.includes('owners: peopleLabel'))

// 파일 이름 — 무엇을 거른 파일인지 이름만 보고 안다.
eq('소유자 + 달', Q.cardFileName({ ...Q.EMPTY_FILTER, from: '2026-11-01', to: '2026-11-30' }, '2026-12-01', '권재원'),
  '명함_권재원_2026-11.xlsx')
eq('전체면 전체라고 적는다', Q.cardFileName({ ...Q.EMPTY_FILTER, owner: 'all' }, '2026-12-01', null),
  '명함_전체_2026-12-01.xlsx')
ok('파일 이름에 못 쓰는 글자는 턴다', !/[\\/:*?"<>|]/.test(Q.cardFileName({ ...Q.EMPTY_FILTER, q: 'a/b:c' }, '2026-12-01', '권/재원').replace('.xlsx', '')))

console.log('\n── ③-ⓑ 기간 고르기 ──')
eq('이번 달', Q.periodRange('month', '2026-12-01'), { from: '2026-12-01', to: '2026-12-01' })
eq('이번 분기(달력 분기)', Q.periodRange('quarter', '2026-11-20'), { from: '2026-10-01', to: '2026-11-20' })
// FY 는 **4월 시작**이다 — 실적 현황과 같은 함수를 쓴다(lib/forecast.ts 의 fiscalYearOfMonth).
eq('FY(4월 시작)', Q.periodRange('fy', '2026-11-20'), { from: '2026-04-01', to: '2026-11-20' })
// 1~3월은 **전년도** 회계연도다 — 1월에 열어도 지난 4월부터 보인다.
eq('1~3월은 전년도 FY', Q.periodRange('fy', '2027-02-10'), { from: '2026-04-01', to: '2027-02-10' })
ok('규칙을 두 번 적지 않는다', /fiscalYearOfMonth/.test(read('lib/businessCardQuery.ts')))
eq('전체는 열려 있다', Q.periodRange('all', '2026-11-20'), { from: '', to: '' })
eq('직접은 적은 날짜 그대로',
  Q.periodRange('custom', '2026-11-20', { from: '2026-03-01', to: '2026-03-31' }),
  { from: '2026-03-01', to: '2026-03-31' })
ok('고르는 칸이 있다', read('components/cards/CardFilterModal.tsx').includes('PERIOD_LABEL[k]'))

console.log('\n── ④ 칸이 없어도 돈다 ──')
ok('칸 없음을 알아본다', C.ownerColumnMissing({ code: '42703' }) && C.ownerColumnMissing({ code: 'PGRST204' })
  && !C.ownerColumnMissing({ code: '23505' }))
ok('목록은 그 칸을 뺀 조회로 내려간다', /owner_engineer_id`,/.test(PAGE) && /42703/.test(PAGE))
ok('담을 때 그 칸만 빼고 다시', /ownerColumnMissing\(error\)/.test(CREATE) && /put\(method, false\)/.test(CREATE))
ok('고르는 칸을 숨긴다', /ownerReady/.test(PAGE) && /ownerReady !== false/.test(FORM))
ok('라우트는 무엇을 돌려야 하는지 말한다', /OWNER_SCHEMA_MESSAGE/.test(ROUTE) && /cards_owner_20261201\.sql/.test(ROUTE))

console.log('\n── ⑤ 소유자 변경 — super admin 뿐 ──')
/**
 * 2026-12-02 — 셋에서 **하나**로 줄였다(지금 주인 · 담은 사람 · admin → super_admin).
 * 주인을 옮기는 일은 남의 인맥을 제 것으로 끌어오는 길이기도 하다. 집계가 곧 실적이다.
 */
const SUPER = { engineer_id: 1, role: 'super_admin' }
const ME = { engineer_id: 4, role: 'member' }
ok('super admin 은 옮긴다', B.canChangeCardOwner(SUPER))
// 옛 깃발만 있는 사람은 **admin 으로** 읽힌다(lib/permissions.ts 의 rawRole — 아무도 권한을
//   더 얻지 않는 쪽으로 떨어진다). 그래서 옮기지 못한다 — engineers.role 이 정본이다.
ok('옛 깃발만 있으면 못 옮긴다(admin 으로 읽힌다)',
  !B.canChangeCardOwner({ engineer_id: 1, permission_level: 'superadmin' }))
ok('주인 본인도 못 옮긴다', !B.canChangeCardOwner({ engineer_id: 9, role: 'member' }))
ok('등록자도 못 옮긴다', !B.canChangeCardOwner({ engineer_id: 7, role: 'member' }))
ok('admin 도 못 옮긴다', !B.canChangeCardOwner({ engineer_id: 2, role: 'admin' }))
ok('남은 못 옮긴다', !B.canChangeCardOwner(ME))
ok('로그인 전에는 못 옮긴다', !B.canChangeCardOwner(null))
// 화면이 단추를 숨기는 것으로 끝내지 않는다 — 라우트가 들어오자마자 한 번 더 묻는다.
ok('라우트가 다시 판정한다', /canChangeCardOwner\(caller\)/.test(ROUTE)
  && /명함 주인을 옮길 수 있는 사람이 아닙니다/.test(ROUTE))
ok('화면도 그 판정으로 단추를 감춘다', /canChangeCardOwner\(me\)/.test(PAGE))
ok('권한 밖은 조용히 빼고 수를 돌려준다', /skipped/.test(ROUTE))
ok('자국을 남긴다', /EVENT_OWNER/.test(ROUTE) && B.EVENT_OWNER === 'card_owner_changed')
ok('목록에 일괄 단추가 있다', PAGE.includes('소유자 변경'))

console.log('\n── ⑥ 명함은 주인의 것이다 (2026-12-02) ──')
/**
 * 지키는 것 셋.
 *   ① member 는 남의 명함을 **0건** 본다 — 조건을 다 지우고 own=all 을 적어도 그렇다.
 *   ② **대신 담아 준 사람도 0건**이다 — 등록 직후 확인 화면까지만 보고, 승인된 뒤에는
 *     주인이 아니므로 목록에 서지 않는다(그 화면은 draft 를 engineer_id 로 읽는다).
 *   ③ super_admin 만 전체다. admin 도 제 것만 — 사업부 범위가 아니다.
 * 그리고 라우트가 **줄을 다시 읽어** 같은 규칙으로 한 번 더 판정한다(화면을 믿지 않는다).
 */
const MEMBER = { engineer_id: 4, role: 'member' }
const ADMIN_U = { engineer_id: 5, role: 'admin' }
const SUPER_U = { engineer_id: 1, role: 'super_admin' }

// ─ 범위 판정 한 곳(canSeeCard = canEditCard = canDeleteCard) ─
ok('제 명함은 본다', B.canSeeCard(MEMBER, { engineer_id: 7, owner_engineer_id: 4 }))
ok('남의 명함은 못 본다', !B.canSeeCard(MEMBER, { engineer_id: 7, owner_engineer_id: 9 }))
// **대신 담아 준 줄** — 담은 사람은 나지만 주인이 남이다. 못 본다.
ok('대리 등록한 줄도 못 본다', !B.canSeeCard(MEMBER, { engineer_id: 4, owner_engineer_id: 9 }))
// 칸이 아직 없는 줄은 담은 사람이 주인이다 — 그때는 둘이 늘 같았다.
ok('칸이 없으면 담은 사람이 주인', B.canSeeCard(MEMBER, { engineer_id: 4 }))
ok('admin 도 제 것만', !B.canSeeCard(ADMIN_U, { engineer_id: 7, owner_engineer_id: 9 }))
ok('super admin 은 전부', B.canSeeCard(SUPER_U, { engineer_id: 7, owner_engineer_id: 9 }))
ok('로그인 전에는 아무것도', !B.canSeeCard(null, { engineer_id: 4, owner_engineer_id: 4 }))
ok('번호가 없으면 아무것도', !B.canSeeCard({ role: 'member' }, { engineer_id: 4, owner_engineer_id: 4 }))
// 고치기·지우기가 **보는 범위와 같은 함수**다 — 두 규칙으로 갈리지 않는다.
ok('고치기·지우기가 같은 규칙이다',
  B.canEditCard === B.canSeeCard
  && B.canDeleteCard(MEMBER, { engineer_id: 4, owner_engineer_id: 9 }) === false
  && B.canDeleteCard(MEMBER, { engineer_id: 7, owner_engineer_id: 4 }) === true)

// ─ 목록 — member 에게 남의 명함은 0건 ─
/** 넷 가운데 4번 사람이 주인인 것은 1·4 다. 2는 남의 것, 3은 남이 담은 것. */
eq('조건을 다 지워도 내 것만', ids({}), [1, 4])
// 주소를 손으로 고쳐 own=all 을 적어도 그렇다 — **범위가 조건보다 먼저**다.
eq('own=all 을 적어도 내 것만', ids({ owner: 'all' }), [1, 4])
eq('own=9 로 남을 골라도 0건', ids({ owner: 9 }), [])
eq('검색어로도 남의 것은 나오지 않는다', ids({ owner: 'all', q: 'ㄴ' }), [])
// 대리 등록자(4번이 담고 주인은 9번인 2번 줄)는 목록에 서지 않는다.
ok('대리 등록한 줄은 목록에 없다', !ids({ owner: 'all' }).includes(2))
eq('super admin 은 전체', ids({ owner: 'all' }, true), [1, 2, 3, 4])

// ─ 화면 ─
// 「내 명함 / 전체」 토글은 super admin 에게만 선다.
ok('토글은 super admin 에게만', /\{seesAllCards && \(/.test(PAGE)
  && /const seesAllCards = isSuperRole\(me\)/.test(PAGE))
// 거르는 데도, 미리 세는 데도 같은 값을 넘긴다 — 창에서 본 수와 목록의 수가 어긋나지 않는다.
ok('거르기와 미리 세기에 같은 값을 넘긴다',
  /applyCardFilter\(rows, filter, allowed, me\?\.engineer_id \?\? null, seesAllCards\)/.test(PAGE)
  && /applyCardFilter\(rows, next, allowed, me\?\.engineer_id \?\? null, seesAllCards\)/.test(PAGE))
// 「명함 주인」 고르기도 super admin 에게만 — 그 밖의 사람에게는 고를 사람을 주지 않는다.
ok('필터 창의 주인 고르기도 super admin 에게만', /people: seesAllCards \? people : \[\]/.test(PAGE))
// 읽는 것부터 좁힌다 — 화면에서 거르는 것만으로는 남의 줄이 브라우저까지 내려온다.
ok('조회 자체에 범위를 얹는다', /\$\{OWNER_COLUMN\}\.eq\.\$\{myId\},engineer_id\.eq\.\$\{myId\}/.test(PAGE)
  && /q\.eq\('engineer_id', myId\)/.test(PAGE))

// ─ 라우트가 다시 판정한다 ─
const DEL = read('app/api/cards/delete/route.ts')
ok('단건 고치기·지우기 라우트가 줄마다 묻는다', /canEditCard\(caller, before\)/.test(CREATE))
// 「권한이 없습니다」로 답하지 않는다 — 그 명함이 있다는 것까지 알려 주게 된다.
ok('범위 밖은 「찾지 못했습니다」로 돌려준다', /범위 밖/.test(CREATE))
// 지우기가 슈퍼관리자 문이 아니라 **줄마다의 범위**로 바뀌었다.
ok('단건 라우트는 로그인으로 들이고 줄에서 가른다',
  !/kind: 'superadmin'/.test(CREATE) && /kind: 'login'/.test(CREATE))
ok('여러 장 지우기도 주인 칸까지 읽는다',
  /owner_engineer_id/.test(DEL) && /canDeleteCard\(caller, r\)/.test(DEL))
ok('그 칸이 없는 DB 에서는 빼고 한 번 더 읽는다', /ownerColumnMissing\(readErr\)/.test(DEL))

// ─ RLS ─
const RLS = read('db/cards_rls_20261202.sql')
ok('정책을 주인 기준으로 바꾼다',
  /drop policy if exists "business_cards_select_authenticated"/.test(RLS)
  && /create policy "business_cards_select_owner"/.test(RLS)
  && /coalesce\(business_cards\.owner_engineer_id, business_cards\.engineer_id\) = public\.my_engineer_id\(\)/.test(RLS)
  && /public\.i_am_super_admin\(\)/.test(RLS))
ok('[0단계] 로 지금 정책을 먼저 본다', /\[0단계\]/.test(RLS) && /pg_policies/.test(RLS))
ok('되돌리는 길을 적어 두었다', /using \(true\)/.test(RLS))
// 역할이 먼저고, 그 칸이 없으면 옛 깃발이다 — 코드와 같은 순서다.
ok('판정 순서가 코드와 같다', /to_jsonb\(e\) ->> 'role'/.test(RLS) && /permission_level/.test(RLS))
ok('쓰기 정책은 두지 않는다', /INSERT·UPDATE·DELETE 정책은 종전대로 두지 않는다/.test(RLS))
ok('APPLIED.md 에 적어 두었다', /cards_rls_20261202\.sql/.test(read('db/APPLIED.md')))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
