// 장비 납입 시점 — 네 칸을 **한 규칙으로** 읽고 쓰나 (2026-12-04).
//
//   node scripts/device-install-check.js
//
// ── 무엇을 지키나 ───────────────────────────────────────────────────────────
//   2026-12-04 에 `devices` 에 `install_at`·`install_day_known` 이 생겼고, 옛 두 칸
//   (`install_date` text · `install_year` text)은 **그대로 남는다**. 그래서 한 장비의
//   납입 시점이 **네 칸**에 적혀 있다. 이 하네스가 못 박는 셋 —
//
//     ① 글자  — 날짜까지 아는 줄은 'YYYY-MM-DD', 달까지면 'YYYY-MM',
//               **연도만이면 'YYYY'**(1월이라고 지어내지 않는다)
//     ② 폴백  — `install_at` 이 없으면 **옛 두 칸으로 지금까지와 똑같이** 적는다
//     ③ 쓰기  — 폼이 저장하면 **네 칸을 함께** 적는다. 그리고 수정에서 날짜를
//               건드리지 않았으면 **네 칸을 아예 보내지 않는다**(알던 달이 지워졌다)
//
// ── 왜 ⑧⑨ 처럼 소스를 읽나 ─────────────────────────────────────────────────
//   순수 함수는 돌려서 센다. 그런데 「폼이 그 함수를 쓰고 있나」는 돌려 볼 수가 없다
//   (화면을 띄워야 한다). 그 자리는 소스를 읽는다 — 그리고 **글자 모양이 아니라
//   부르는 줄**을 짚는다(2026-12-04 밤에 내 하네스가 머리말의 글자에 속았다).
//
// ※ 열쇠 없이 서버 없이 돈다.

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

const I = load(path.join(ROOT, 'lib/deviceInstall.ts'))
const { getInstallDisplay, installYearMonthOf, installYearMonth, installSortKey, installFormValue, toInstallWrite } = I
/**
 * ⚠ **주석을 걷고 센다.** 2026-12-04 밤에 같은 덫에 두 번 걸렸다 — 라우트 머리말에
 *   적어 둔 글자를 코드로 세어 「문이 superadmin 이다」가 거짓으로 통과했다.
 *   이 파일에서도 ⑦ 의 「옛 줄이 남아 있지 않다」가 **내가 적은 설명문**에 걸렸다.
 *   설명문에 코드를 적는 일은 앞으로도 있다 — 세는 쪽이 걷는 것이 맞다.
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
const codeOf = src => src
  .split('\r\n').join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')
const read = rel => codeOf(fs.readFileSync(path.join(ROOT, rel), 'utf8'))
const HOOK = read('hooks/customer/useDeviceCrud.ts')
const ROUTE = read('app/api/customer-change/route.ts')
const EDIT = read('components/customer/modals/DeviceEditModal.tsx')
const UTILS = read('components/customer/utils.ts')
const SHOWROOM = read('components/showroom/showroomData.ts')
const SHEETS = read('lib/customerExportSheets.ts')
const EXPORT = read('lib/customerExportData.ts')
const EXCEL = read('lib/customerExcel.ts')

let fails = 0
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}`)
  if (!ok) console.log(`       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
}
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}

// ── 본보기 줄 — **2026-12-04 운영 DB 에 실제로 있는 꼴들**이다 ──────────────
//   전체 1,473 · install_at 있음 1,288 · day_known true 214 · false 1,213 · null 46
const 날짜까지 = { install_at: '2024-03-15T00:00:00+00:00', install_day_known: true, install_date: '2024-03-15', install_year: '2024' }
const 연월 = { install_at: '2016-05-01T00:00:00+00:00', install_day_known: false, install_date: '2016-05', install_year: null }
const 달만 = { install_at: '2016-03-01T00:00:00+00:00', install_day_known: false, install_date: '3', install_year: '2016' }
const 연도만 = { install_at: '2000-01-01T00:00:00+00:00', install_day_known: null, install_date: null, install_year: '2000' }
const 전부빔 = { install_at: null, install_day_known: null, install_date: null, install_year: null }
const 옛달만 = { install_date: '3', install_year: '2016' }
const 옛날짜 = { install_date: '2014-02-01', install_year: '2014' }
const 옛연도만 = { install_date: null, install_year: '1989' }

console.log('── ① 화면 글자 — getInstallDisplay ──')
eq('날짜까지 알면 YYYY-MM-DD', getInstallDisplay(날짜까지), '2024-03-15')
eq('옛 YYYY-MM 꼴은 달까지', getInstallDisplay(연월), '2016-05')
eq('달만(1~12) + 연도는 달까지', getInstallDisplay(달만), '2016-03')
eq('연도만 아는 줄은 **연도만**', getInstallDisplay(연도만), '2000')
eq('아무것도 모르면 -', getInstallDisplay(전부빔), '-')
eq('빈 객체도 -', getInstallDisplay({}), '-')
/**
 * ⚠ **day_known 이 null 이면 false 로 읽는다.** SQL 은 「그 밖이면 false」였는데
 *   적용 뒤 null 인 줄이 46 있었다. null 을 「날짜까지 안다」로 읽으면
 *   **1월 1일을 납입일이라고 적는다** — 그 3줄이 연도만 아는 줄이기 때문이다.
 */
eq('day_known 이 null 이면 날짜까지로 읽지 않는다',
  getInstallDisplay({ ...날짜까지, install_day_known: null }), '2024-03')
eq('day_known 이 false 면 날짜가 있어도 날짜까지로 읽지 않는다',
  getInstallDisplay({ ...날짜까지, install_day_known: false }), '2024-03')

console.log('\n── ② 폴백 — install_at 이 없으면 **지금까지와 글자 하나 같게** ──')
eq('옛 달만 + 연도', getInstallDisplay(옛달만), '2016 - 3')
eq('옛 날짜(연도로 시작하면 날짜만)', getInstallDisplay(옛날짜), '2014-02-01')
eq('옛 연도만', getInstallDisplay(옛연도만), '1989')
eq('옛 날짜만', getInstallDisplay({ install_date: '2014-02-01' }), '2014-02-01')
eq('공백 한 칸은 없는 것으로', getInstallDisplay({ install_date: ' ', install_year: ' ' }), '-')
ok('그 셈이 **옛 코드와 같다**(components/customer/utils.ts 에서 옮겨 온 네 줄)',
  getInstallDisplay(옛달만) === '2016 - 3'
  && getInstallDisplay({ install_year: '2016', install_date: '2016-05' }) === '2016-05')

console.log('\n── ③ 폼의 날짜 칸 — installFormValue ──')
eq('날짜까지 아는 줄만 날짜 칸에 들어간다', installFormValue(날짜까지), '2024-03-15')
eq('달까지만 아는 줄은 **빈 칸**', installFormValue(달만), '')
eq('연도만 아는 줄도 빈 칸', installFormValue(연도만), '')
eq('모르면 빈 칸', installFormValue(전부빔), '')
eq('폴백 — 옛 칸이 온전한 날짜면 그 날짜', installFormValue(옛날짜), '2014-02-01')
eq('폴백 — 옛 칸이 달 하나면 빈 칸', installFormValue(옛달만), '')

console.log('\n── ④ 저장 — toInstallWrite 는 **네 칸**을 만든다 ──')
eq('날짜를 고르면 네 칸', toInstallWrite('2026-12-04'), {
  install_at: '2026-12-04T00:00:00+00:00', install_day_known: true,
  install_date: '2026-12-04', install_year: '2026',
})
eq('빈 값이면 네 칸을 다 비운다', toInstallWrite(''), {
  install_at: null, install_day_known: null, install_date: null, install_year: null,
})
eq('날짜 꼴이 아니면 비운다', toInstallWrite('2026-12'), {
  install_at: null, install_day_known: null, install_date: null, install_year: null,
})
eq('null 도 비운다', toInstallWrite(null), {
  install_at: null, install_day_known: null, install_date: null, install_year: null,
})
ok('옛 칸의 꼴을 바꾸지 않는다 — install_date 는 YYYY-MM-DD, install_year 는 네 자리',
  toInstallWrite('2026-12-04').install_date === '2026-12-04'
  && toInstallWrite('2026-12-04').install_year === '2026')
ok('install_at 은 **UTC 자정** — 이관 SQL 이 넣은 값과 같은 꼴이다',
  /T00:00:00\+00:00$/.test(String(toInstallWrite('2026-12-04').install_at)),
  '꼴이 다르면 옛 줄과 새 줄이 한 자리에서 정렬되지 않는다')
ok('적은 것을 그대로 다시 읽는다(왕복)',
  getInstallDisplay(toInstallWrite('2026-12-04')) === '2026-12-04')

console.log('\n── ⑤ 엑셀의 연·월 — installYearMonthOf ──')
eq('날짜까지', installYearMonthOf(날짜까지), { year: 2024, month: 3 })
eq('달까지', installYearMonthOf(달만), { year: 2016, month: 3 })
eq('**연도만 아는 줄의 월은 비운다**', installYearMonthOf(연도만), { year: 2000, month: '' })
eq('모르면 둘 다 빈 값', installYearMonthOf(전부빔), { year: '', month: '' })
eq('폴백 — 옛 두 칸', installYearMonthOf(옛달만), { year: 2016, month: 3 })
eq('옛 셈은 그대로 쓸 수 있다(이름을 옮겼을 뿐)', installYearMonth('2016', '3'), { year: 2016, month: 3 })
ok('lib/customerExcel.ts 가 그 이름을 **다시 내보낸다**(부르는 자리를 건드리지 않았다)',
  EXCEL.includes('export { installYearMonth }'),
  'scripts/customer-excel-check.js 와 lib/customerExportSheets.ts 가 그 이름을 쓴다')

console.log('\n── ⑥ 줄 순서 — 이른 것부터, 모르는 것은 뒤로 ──')
const 순서 = [전부빔, 날짜까지, 옛달만, 연도만, 연월, 옛연도만]
  .slice().sort((a, b) => installSortKey(a) - installSortKey(b))
  .map(getInstallDisplay)
eq('1989 … 2024 … 모르는 것 맨 뒤', 순서,
  ['1989', '2000', '2016 - 3', '2016-05', '2024-03-15', '-'])
ok('모르는 줄은 **가장 뒤**다', installSortKey(전부빔) === Number.MAX_SAFE_INTEGER)
ok('글자 순이 아니다 — 2026 이 9월보다 뒤에 서지 않는다',
  installSortKey({ install_at: '2026-01-01T00:00:00+00:00', install_day_known: true, install_date: '2026-01-01' })
  > installSortKey(옛달만),
  '옛 칸은 글자 순으로 서서 "9" 가 "2026" 보다 컸다')
ok('같은 달이면 날짜가 순서를 가른다',
  installSortKey({ install_at: '2024-03-15T00:00:00+00:00', install_day_known: true, install_date: '2024-03-15' })
  > installSortKey({ install_at: '2024-03-01T00:00:00+00:00', install_day_known: true, install_date: '2024-03-01' }))
ok('엑셀 둘이 **같은 함수**로 센다',
  EXCEL.includes('installSortKey(a) - installSortKey(b)')
  && EXPORT.includes('installSortKey(a) - installSortKey(b)'),
  '전에는 같은 셈이 두 파일에 베껴져 있었다')

console.log('\n── ⑦ 쓰는 자리 — 네 칸을 함께 보낸다 ──')
ok('장비 폼(추가·수정)이 toInstallWrite 로 담는다',
  HOOK.includes('...toInstallWrite(form.install_date),'),
  '옛 칸만 적으면 둘이 어긋난다')
ok('옛 `install_date: form.install_date || null` 은 남아 있지 않다',
  !HOOK.includes('install_date: form.install_date'),
  '두 자리에서 적으면 한쪽이 다른 쪽을 덮는다')
ok('시운전 전환(라우트)도 toInstallWrite 로 담는다',
  ROUTE.includes('...toInstallWrite(installDate),'))
ok('시운전 전환은 설치 예정월을 비운다(종전 그대로)',
  ROUTE.includes('install_due_month: null,'))

console.log('\n── ⑧ 수정에서 **건드리지 않은 날짜는 보내지 않는다** ──')
/**
 * 달까지만 아는 줄(1,213줄)은 날짜 칸이 **빈 채로** 열린다 — 그대로 저장하면
 * 알던 달이 지워졌다. 폼의 시작값과 같으면 네 칸을 빼고 보낸다.
 * (그 함수는 화면 파일 안에 있어 돌려 볼 수 없다 — 부르는 줄을 짚는다.)
 */
ok('수정 창의 시작값은 installFormValue 다', EDIT.includes('install_date: installFormValue(d),'))
ok('옛 `install_date: d.install_date ?? \'\'` 는 남아 있지 않다',
  !EDIT.includes("install_date: d.install_date ?? ''"),
  '달 하나가 들어 있던 줄이 빈 날짜 칸으로 열려 그대로 지워졌다')
ok('달까지만 아는 줄은 **아는 값을 옆에 적어 준다**',
  EDIT.includes('getInstallDisplay(device)') && EDIT.includes('비워 두면 그대로 둡니다'),
  '빈 칸만 보여 주면 「없다」로 읽힌다')
ok('수정 저장이 dropUntouchedInstall 을 **지난다**',
  HOOK.includes('patch: dropUntouchedInstall(devicePatch('))
ok('그 함수가 네 칸을 **다** 뺀다',
  HOOK.includes("for (const f of ['install_at', 'install_day_known', 'install_date', 'install_year']) delete out[f]"))
ok('시작값과 같을 때만 뺀다',
  HOOK.includes('if (form.install_date !== installFormValue(before)) return patch'),
  '늘 빼면 날짜를 **고칠 수가 없다**')
eq('빈 칸으로 열리고 빈 칸 그대로면 「그대로」다', installFormValue(달만), '')
ok('일부러 비웠을 때는 비운다 — 그때는 시작값과 달라진다',
  installFormValue(날짜까지) !== '',
  '날짜까지 아는 줄은 값이 들어 있으므로 비우면 달라진 것이다')

console.log('\n── ⑨ 라우트 — 흰 목록·사건·없는 칸 ──')
ok('흰 목록에 한 쌍을 더해 거른다',
  ROUTE.includes('pick(body.patch as Record<string, unknown>, { ...DEVICE_COLUMNS, ...DEVICE_INSTALL_PAIR })'))
ok('**사건의 변경 목록에는 넣지 않는다** — DEVICE_COLUMNS 에 두지 않았다',
  !/const DEVICE_COLUMNS[^}]*install_at/s.test(ROUTE),
  '장비마다 사건에 두 줄이 더 붙는다 — 납입일 한 줄이 이미 적는다')
ok('사건은 DEVICE_COLUMNS 로 센다(종전 그대로)',
  ROUTE.includes('fieldChanges(before as Record<string, unknown>, patch, DEVICE_COLUMNS)'))
ok('없는 칸은 **따로 묻는다** — master_pending 하나로 둘 다 판정하지 않는다',
  ROUTE.includes("await sb.from('devices').select('install_at').limit(1)")
  && ROUTE.includes("const DEVICE_INSTALL_NEW: readonly string[] = ['install_at', 'install_day_known']"),
  '한쪽이 있고 다른 쪽이 없을 수 있다')
ok('그 판정이 42703·PGRST204·PGRST205 셋을 본다',
  /installNewKnown = !\(error != null && \(error\.code === '42703' \|\| error\.code === 'PGRST204' \|\| error\.code === 'PGRST205'\)\)/.test(ROUTE))
ok('두 벌을 따로 뺀다',
  ROUTE.includes('if (!deviceNewKnown) for (const f of DEVICE_NEW) delete out[f]')
  && ROUTE.includes('if (!installNewKnown) for (const f of DEVICE_INSTALL_NEW) delete out[f]'))
ok('옛 셋의 목록은 글자 그대로다(scripts/device-owner-check.js 가 그 줄을 본다)',
  ROUTE.includes("const DEVICE_NEW: readonly string[] = ['master_pending', 'install_due_month', 'created_by']"))

console.log('\n── ⑩ 읽는 자리 — 조회에 들어갔나, 폴백이 있나 ──')
ok('고객사 상세는 select(*) 라 그대로 들어온다',
  read('hooks/customer/useCustomerDetail.ts').includes("supabase.from('devices').select('*')"))
ok('내보내기 조회도 select(*) 다', EXPORT.includes(".select('*')"))
ok('쇼룸 조회가 두 칸을 더 부른다',
  SHOWROOM.includes('const DEVICE_COLUMNS = `${DEVICE_COLUMNS_OLD}, install_at, install_day_known`'))
ok('쇼룸은 칸이 없으면 **옛 칸으로 한 번 더** 부른다',
  SHOWROOM.includes('for (const columns of [DEVICE_COLUMNS, DEVICE_COLUMNS_OLD])')
  && SHOWROOM.includes("if (devErr.code !== '42703'"),
  '한 칸 때문에 쇼룸 장비 목록이 통째로 비면 안 된다')
/**
 * 되돌이길을 **한 자리에서** 돈다 — `.from(` 을 두 번 적으면 화면의 조회 수가 늘어난다
 * (scripts/arch-check.js 규칙 1 은 글자를 센다. 2026-12-04 기준 289 가 기준선이다).
 * 쇼룸의 다섯은 사무실·장비·엔지니어·기록·기록 엔지니어다.
 */
ok('쇼룸의 `.from(` 은 **다섯 그대로**다(장비 되돌이길이 수를 늘리지 않았다)',
  (SHOWROOM.match(/\b(?:supabase|sb)\s*\.\s*from\(/g) || []).length === 5,
  'scripts/arch-check.js 규칙 1 이 그 수를 센다')
ok('옛 양식 엑셀의 임베딩에도 두 칸이 있다',
  EXCEL.includes('install_at, install_day_known, deleted_at, status'))

console.log('\n── ⑪ 글자는 **한 곳**에서 나온다 ──')
ok('장비 탭·쇼룸 카드가 쓰는 getInstallDisplay 가 lib 것을 부른다',
  UTILS.includes("import { getInstallDisplay as installDisplay } from '@/lib/deviceInstall'")
  && UTILS.includes('return installDisplay(device)'))
ok('옛 네 줄짜리 셈이 화면 파일에 남아 있지 않다',
  !UTILS.includes('const rawYear = device.install_year'),
  '두 곳에 두면 한쪽만 고쳐진다')
ok('엑셀 칸도 같은 규칙을 지난다',
  SHEETS.includes('const day = installFormValue(row)') && SHEETS.includes('installYearMonthOf(row)'))
ok('엑셀은 모를 때 **빈 칸**이다(화면은 -)',
  SHEETS.includes("if (ym.year === '') return ''"),
  "엑셀에 '-' 를 적으면 걸러 보기가 어려워진다")

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
