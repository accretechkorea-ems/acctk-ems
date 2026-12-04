// **고객사 담당자 등록** — 방식 고르기 · 아홉 칸 · 필수 다섯 (2026-11-25).
//
//   node scripts/contact-form-check.js
//
// 지키는 약속
//   ① 「＋」는 방식을 먼저 묻는다 — 사진으로 읽기 / 직접 입력, 둘뿐이다.
//   ② 칸은 아홉 개다(회사·주소·홈페이지는 사업장 것이라 없다).
//   ③ 필수 다섯은 처음부터 빨강이고, 차면 파랑이다. 휴대폰은 전화로 대신할 수 있다.
//   ④ 다 차기 전에는 저장을 누를 수 없고, 단추에 「필수 N개 남음」이 선다.
//   ⑤ **명함첩과는 잇지 않는다** (2026-12-03) — 담당자 추가는 담당자만 한다.
//   ⑥ 사진은 서버에 남지 않는다.
//   ⑦ 수정 창도 같은 칸·같은 필수 표시를 쓴다.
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

const C = load(path.join(ROOT, 'lib/contactForm.ts'))
const B = load(path.join(ROOT, 'lib/businessCard.ts'))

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
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
/**
 * 주석을 걷은 사본 — 「그 글자가 **없어야 한다**」를 볼 때 쓴다.
 * 걷지 않으면 **까닭을 적은 주석에 제가 걸린다**(2026-12-03 실제로 걸렸다:
 *   useContactCrud 의 설명문에 「명함첩」과 `input_method` 가 들어 있다).
 */
/**
 * 주석을 걷은 사본 — 설명문에 든 글자를 코드로 세지 않는다.
 *
 * ⚠ **CRLF 를 먼저 LF 로 바꾼다**(2026-12-04). `.` 은 `\r` 에 맞지 않아서,
 *   줄끝이 CRLF 인 파일에서는 `//` 주석이 **하나도 걷히지 않았다**. 그래서 같은
 *   저장소를 윈도(체크아웃이 CRLF)와 리눅스(LF)에서 재면 **다른 수**가 나왔고,
 *   GitHub Actions 가 그것으로 죽었다 — 규칙 4 가 여기서는 3, CI 에서는 6.
 *   세 파일(Sidebar·PdfViewerModal·RepairInfoModal)이 「ModalOverlay 를 쓰지
 *   않는다」고 **주석에 적어 둔** 덕에 쓰는 것으로 세어지고 있었다.
 */
const codeOf = (src) => src
  .split('\r\n').join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')
const has = (p) => fs.existsSync(path.join(ROOT, p))

const ADD = read('components/customer/modals/ContactAddModal.tsx')
const EDIT = read('components/customer/modals/ContactEditModal.tsx')
const FIELDS = read('components/customer/modals/ContactFields.tsx')
const CRUD = read('hooks/customer/useContactCrud.ts')
const ROUTE = read('app/api/customer-change/route.ts')
const DETAIL = read('components/customer/CustomerDetailBody.tsx')
const AGENCY = read('components/home/list/AgencyPane.tsx')
const CARDS_PAGE = read('app/cards/page.tsx')
const CARD_FORM = read('components/cards/CardFormModal.tsx')
const SQL_PATH = 'db/contacts_fields_20261125.sql'

console.log('── ① 방식 고르기 ──')
ok('방식을 먼저 묻는다', /useState<'pick' \| 'form'>\('pick'\)/.test(ADD))
ok('방식은 둘뿐이다 — 사진으로 읽기 / 직접 입력',
  ADD.includes('사진으로 읽기') && ADD.includes('직접 입력')
  && !ADD.includes('사진 촬영') && !ADD.includes('여러 장 등록'))
ok('명함 탭과 같은 틀(큰 버튼)', ADD.includes('bigPickButton') && ADD.includes('bigPickHead'))
ok('아이콘은 이모지가 아니라 인라인 SVG',
  /<svg /.test(read('components/customer/modals/pickStyle.tsx'))
  && !/[\u{1F300}-\u{1FAFF}\u{2700}-\u{27BF}\u{2600}-\u{26FF}]/u.test(ADD),
  '이모지가 남아 있다')

console.log('\n── ② 칸 아홉 개 ──')
eq('칸 수', C.CONTACT_FIELDS.length, 9)
eq('차례', C.CONTACT_FIELDS, [
  'name', 'name_en', 'position', 'department', 'mobile', 'phone', 'fax', 'email', 'memo',
])
ok('회사·주소·홈페이지는 없다 — 사업장 것이다',
  !C.CONTACT_FIELDS.includes('company') && !C.CONTACT_FIELDS.includes('address')
  && !C.CONTACT_FIELDS.includes('website'))
ok('아홉 칸 모두 이름이 있다', C.CONTACT_FIELDS.every(f => (C.CONTACT_LABEL[f] ?? '').length > 0))
ok('칸은 명함에도 다 있는 이름이다', C.CONTACT_FIELDS.every(f => B.CARD_FIELDS.includes(f)))
eq('폰 키패드', C.CONTACT_INPUT_TYPE.mobile, 'tel')
ok('두 창이 **같은 칸 한 벌**을 쓴다',
  ADD.includes('<ContactFields') && EDIT.includes('<ContactFields'))
ok('칸을 그리는 곳은 한 곳이다', FIELDS.includes("one('name')") && FIELDS.includes("one('memo', true)"))

console.log('\n── 없는 칸은 SQL 로 더한다 ──')
ok('SQL 파일이 있다', has(SQL_PATH))
eq('새 칸 넷', C.CONTACT_NEW_FIELDS, ['name_en', 'mobile', 'fax', 'memo'])
ok('SQL 이 그 넷을 더한다', (() => {
  const sql = read(SQL_PATH)
  return C.CONTACT_NEW_FIELDS.every(f => new RegExp(`add column if not exists ${f}`, 'i').test(sql))
})())
ok('라우트가 없는 칸을 빼고 담는다', ROUTE.includes('dropMissingContactColumns'))
ok('없는 칸은 42703 으로 알아낸다', /42703/.test(ROUTE))

console.log('\n── ③ 필수 다섯 ──')
eq('필수 칸', C.REQUIRED_CONTACT_FIELDS, ['name', 'position', 'department', 'mobile', 'email'])
const EMPTY = {}
eq('빈 칸은 빨강', C.borderKind(EMPTY, 'name'), 'required')
eq('차면 파랑', C.borderKind({ name: '홍길동' }, 'name'), 'ok')
eq('공백만 적은 것은 빈 것이다', C.borderKind({ name: '   ' }, 'name'), 'required')
eq('필수가 아닌 칸은 보통', C.borderKind({}, 'fax'), 'normal')
ok('휴대폰은 전화로 대신할 수 있다',
  C.isRequiredMet({ phone: '02-000-0000' }, 'mobile') && C.borderKind({ phone: '02-1' }, 'mobile') === 'ok')
ok('둘 다 없으면 못 넘긴다', !C.isRequiredMet({}, 'mobile'))
ok('화면이 빨강·파랑을 그 규칙으로 고른다',
  FIELDS.includes('borderKind(values, f)') && FIELDS.includes("kind === 'required'")
  && FIELDS.includes('BLUE_BORDER'))
eq('빈 필수 칸의 빨강', /const REQUIRED_BORDER = '(#[0-9a-f]{6})'/.exec(FIELDS)?.[1], '#ef4444')
ok('라벨 옆에 별표', C.REQUIRED_MARK === '*' && FIELDS.includes('REQUIRED_MARK'))
ok('필수 칸에만 별표', FIELDS.includes('REQUIRED_CONTACT_FIELDS.includes(f)'))

console.log('\n── ④ 다 차기 전에는 저장할 수 없다 ──')
ok('빈 폼은 저장 금지', !C.canSaveContact({}))
eq('남은 수를 적는다', C.missingLabel({}), '필수 5개 남음')
eq('하나 남으면', C.missingLabel({ name: '홍', position: '과장', department: '영업', mobile: '010' }), '필수 1개 남음')
const FULL = { name: '홍', position: '과장', department: '영업', mobile: '010-0000-0000', email: 'a@b.c' }
ok('다 차면 저장할 수 있다', C.canSaveContact(FULL))
eq('다 차면 글자가 없다', C.missingLabel(FULL), '')
ok('전화만으로도 다 찬 것이다',
  C.canSaveContact({ name: '홍', position: '과장', department: '영업', phone: '02-1', email: 'a@b.c' }))
ok('추가 창의 단추가 그 규칙으로 막힌다',
  ADD.includes('!canSaveContact(form)') && ADD.includes('disabled={blocked || isSaving}')
  && ADD.includes("{isSaving ? '저장 중...' : (left || '저장')}"))
ok('수정 창도 같다',
  EDIT.includes('!canSaveContact(form)') && EDIT.includes('disabled={blocked || isSaving}'))

console.log('\n── ⑤ 명함첩과는 잇지 않는다 (2026-12-03) ──')
/**
 * ── 무엇이 있었나 ───────────────────────────────────────────────────────────
 *   담당자를 더하고 나면 「명함첩에도 등록할까요?」를 묻고, 예라고 하면 같은 값을
 *   명함 한 장으로 복사했다(`input_method: 'contact'`). 그 길을 **걷었다** —
 *   담당자 추가는 담당자만, 명함 등록은 명함만 한다(지시).
 *
 * ── 이 절이 지키는 것 ───────────────────────────────────────────────────────
 *   담당자 추가 흐름이 **명함을 만들지 않는다**. 글자도, 변환 함수도, 호출도 없다.
 *
 * ⚠ 읽는 쪽은 **그대로 둔다** — DB 에 그 방식으로 담긴 옛 줄이 있다. 목록에서
 *   빼면 그 명함의 방식 칸이 빈칸이 된다(DB 는 건드리지 않는다는 지시와 짝이다).
 */
ok('담당자 훅이 명함 라우트를 부르지 않는다', !/api\/business-card/.test(CRUD))
ok('「명함첩에도」를 묻지 않는다', !/명함첩/.test(codeOf(CRUD)) && !/COPY_TO_CARDS/.test(CRUD))
ok('복사 함수가 없다', !/copyToCards/.test(CRUD))
ok("방식 꼬리표를 보내지 않는다",
  !/CONTACT_INPUT_METHOD/.test(CRUD) && !/input_method/.test(codeOf(CRUD)))
ok('회사·주소 밑값(site)을 받지 않는다', !/site\?:/.test(CRUD) && !/site:/.test(CRUD))
// 글자·변환 함수도 모듈에서 사라졌다 — 되살리려면 이 하네스가 먼저 걸린다.
ok('글자 셋이 없다',
  C.COPY_TO_CARDS_TITLE === undefined && C.COPY_TO_CARDS_MESSAGE === undefined
  && C.CONTACT_INPUT_METHOD === undefined)
ok('변환 함수가 없다', C.cardPatchFromContact === undefined)
// 넘기던 두 화면도 그 밑값을 보내지 않는다.
ok('사업장 화면이 밑값을 보내지 않는다',
  /useContactCrud\(\{ customerId, fetchDetail: refreshAll \}\)/.test(DETAIL)
  && !/site: \{ company/.test(DETAIL))
ok('대리점 화면도 같다', !/site: \{ company/.test(AGENCY))

// ── 읽는 쪽은 그대로다 — 옛 줄의 방식 글자가 사라지지 않는다 ──
ok("옛 줄의 방식 글자는 남아 있다",
  B.INPUT_METHODS.includes('contact') && String(B.METHOD_LABEL.contact ?? '').length > 0)
ok('DB 의 CHECK 도 그대로다', /'contact'/.test(read(SQL_PATH)))

// ── 반대 방향은 **애초에 없었다** ──
//   명함 화면에 담당자 만들기·연결 단추도, 고객사·사업장 링크도 없었다.
//   명함은 회사명을 **글자로만** 들고 있다(customer_id·site_id 칸이 없다).
ok('명함 목록에 담당자 단추가 없다', !/담당자/.test(CARDS_PAGE))
ok('명함 창에 고객사·사업장 링크가 없다',
  !/customer_id|site_id|contact_id/.test(CARD_FORM))
ok('명함 표에 담당자 참조 칸이 없다', !/contact_id/.test(read('db/business_cards_20261123.sql')))

console.log('\n── ⑥ 사진은 남지 않는다 ──')
ok('명함과 같은 길로 읽는다', ADD.includes("from '@/components/cards/useCardOcr'"))
ok('줄여서 한 번 보낸다', read('components/cards/useCardOcr.ts').includes('MAX_EDGE'))
ok('올리는 자리도 저장하는 자리도 없다',
  !/storage\.from|\.upload\(/.test(ADD) && !/storage\.from|\.upload\(/.test(read('app/api/cards/ocr/route.ts')))
ok('사람이 적은 칸은 덮지 않는다', ADD.includes("next[f].trim() === ''"))
ok('읽은 칸임을 알려 준다', ADD.includes('OCR_NOTICE'))
ok('못 읽어도 직접 입력으로 이어진다', ADD.includes("ocr.phase === 'error'"))

console.log('\n── ⑦ 수정 창도 같다 ──')
ok('수정 창이 아홉 칸을 담아 연다', EDIT.includes('for (const f of CONTACT_FIELDS)'))
ok('삭제 단추는 권한이 있을 때만', EDIT.includes('{onDelete && ('))
ok('고친 것이 있으면 닫기 전에 묻는다', EDIT.includes('confirmClose dirty={dirty}'))
ok('라우트가 수정에도 같은 칸을 받는다',
  ROUTE.includes("action === 'contact-edit'") || ROUTE.includes("'contact-edit'"))

console.log('\n── ⑧ 브라우저는 담당자를 **직접 넣지 않는다** (2026-12-04, 2절 ③) ──')
/**
 * 전에는 네 자리가 제각각이었다 — 상세 화면만 라우트를 지나고, 파이프라인 화면·
 * 포캐스트 만들기 창·포캐스트 만들기 흐름은 **브라우저에서 바로 insert** 했다.
 * 그래서 그 셋에는 흰 목록도, 없는 칸 되돌이길(contacts_fields SQL 전)도, 사건
 * 한 줄도 없었고, 담기는 칸이 자리마다 갈렸다(phone·email vs mobile).
 */
{
  const walk = (dir, out = []) => {
    for (const name of fs.readdirSync(dir)) {
      if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue
      const p = path.join(dir, name)
      if (fs.statSync(p).isDirectory()) walk(p, out)
      else if (/\.tsx?$/.test(name)) out.push(p)
    }
    return out
  }
  const rel = p => path.relative(ROOT, p).split(path.sep).join('/')
  const writes = src =>
    /from\(\s*'contacts'\s*\)[\s\S]{0,300}?\.(insert|update|upsert|delete)\(/.test(codeOf(src))
  const guilty = ['app', 'components', 'hooks', 'lib']
    .flatMap(d => walk(path.join(ROOT, d))).map(rel)
    .filter(r => !r.startsWith('app/api/'))
    .filter(r => writes(read(r)))
  eq('브라우저 코드 어디에도 contacts 쓰기가 없다', guilty, [])
}
// 세 자리가 모두 같은 라우트·같은 칸 모양을 쓴다.
for (const [what, file] of [
  ['파이프라인 화면', 'app/pipeline/page.tsx'],
  ['포캐스트 만들기 창', 'components/forecast/OpportunityCreateModal.tsx'],
  ['포캐스트 만들기 흐름', 'lib/opportunityCreate.ts'],
  ['업체 등록 흐름', 'lib/addCustomer.ts'],
]) {
  const src = read(file)
  ok(`${what} — 라우트로 담는다`, /action: 'contact-add'/.test(src))
  ok(`${what} — 칸 모양은 lib 것을 쓴다`, /contactPatch\(/.test(src))
}
// ⚠ 칸 한 벌은 **한 곳**이다 — 훅 안에 숨어 있던 것을 lib 으로 올렸다.
ok('칸 한 벌은 lib 에 있다', /export function contactPatch\(/.test(read('lib/contactForm.ts')))
ok('훅은 그것을 가져다 쓴다', /import \{ contactPatch \} from '@\/lib\/contactForm'/.test(CRUD))
eq('이름만은 빈 글자로도 보낸다(라우트가 막는 자리다)', C.contactPatch({ name: '  ' }).name, '')
eq('나머지 빈 칸은 null', C.contactPatch({ name: '김', position: '  ' }).position, null)
eq('칸은 아홉 그대로', Object.keys(C.contactPatch({ name: '김' })).length, C.CONTACT_FIELDS.length)

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
