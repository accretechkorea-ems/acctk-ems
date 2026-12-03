// 목록 엑셀 공용 함수가 **약속을 지키나** (2026-12-04, 야간 7부-2 [4]-1).
//
//   node scripts/list-excel-check.js
//
// ── 무엇이 문제였나 ────────────────────────────────────────────────────────
//   엑셀 모듈이 일곱 벌인데 **줄 만들기·열 너비·파일 이름이 다 따로**였다.
//   그리고 목록·표 화면 22 중 내보내기가 **9** 뿐이었다(docs/excel-survey-20261203.md).
//   같은 일을 일곱 번 적어 두면 한 벌만 고쳐지고 나머지는 뒤처진다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① **날짜·금액은 숫자형**이다. 글자로 나가면 엑셀에서 더하거나 정렬할 수 없다.
//   ② 읽을 수 없는 수·날짜는 **빈 칸**이다 — 글자로 흘려보내지 않는다.
//      (한 열에 수와 글자가 섞이면 엑셀이 글자 열로 보고 합계가 조용히 어긋난다)
//   ③ `0` 은 **0 으로 쓴다.** 「금액 0 원」과 「모름」은 다른 말이다.
//   ④ 날짜는 **그 지역의 그 날**이다 — `new Date('2026-12-04')` 는 UTC 라 하루 밀린다.
//   ⑤ 파일 이름에 **걸린 조건과 날짜**가 들어간다.
//   ⑥ 줄 만들기는 **순수 함수**다 — 여기서 실제로 돌린다.
//
// ※ 열쇠 없이 서버 없이 돈다 — 순수 함수를 **실제로 돌리고** 값을 본다.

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

const L = load(path.join(ROOT, 'lib/listExcel.ts'))
const SRC = code('lib/listExcel.ts')

// ── 쓸 줄 — 일부러 험하게 만들었다 ────────────────────────────────────────
const COLS = [
  { label: '회사', value: r => r.company },
  { label: '금액', value: r => r.amount, kind: 'money' },
  { label: '대수', value: r => r.qty, kind: 'num' },
  { label: '등록일', value: r => r.at, kind: 'date' },
]
const ROWS = [
  { company: '가나다전자', amount: 12345678, qty: 3, at: '2026-12-04' },
  { company: null, amount: 0, qty: null, at: null },
  { company: 'B사', amount: '2,500,000', qty: '7', at: '2026-01-31T09:00:00+09:00' },
  { company: 'C사', amount: '미정', qty: '', at: '날짜아님' },
]

console.log('── ① 머리줄과 줄 수 ──')
const aoa = L.listRowsAoA(COLS, ROWS)
eq('머리줄은 열 이름 그대로', aoa[0], ['회사', '금액', '대수', '등록일'])
ok('줄 수 = 머리줄 1 + 자료 4', aoa.length === 5)

console.log('\n── ② 금액·대수는 수다(글자가 아니다) ──')
ok('12345678 은 수다', typeof aoa[1][1] === 'number' && aoa[1][1] === 12345678)
ok('쉼표가 든 글자도 수로 읽는다', aoa[3][1] === 2500000, `got ${JSON.stringify(aoa[3][1])}`)
ok("'7' 도 수로 읽는다", aoa[3][2] === 7)
// ⚠ 이것이 ②의 핵심이다 — 「미정」을 글자로 흘려보내면 그 열이 글자 열이 된다.
ok('읽을 수 없는 금액은 빈 칸이다(「미정」을 그대로 쓰지 않는다)', aoa[4][1] === null,
  `got ${JSON.stringify(aoa[4][1])}`)
ok('빈 글자 대수도 빈 칸이다', aoa[4][2] === null)

console.log('\n── ③ 0 은 0 이다(빈 칸이 아니다) ──')
// 「금액 0 원」과 「금액을 모름」은 다른 말이다. 0 을 빈 칸으로 바꾸면 합계가 맞는데
// 「입력하지 않은 건」을 셀 수 없게 된다.
ok('금액 0 은 숫자 0 으로 간다', aoa[2][1] === 0, `got ${JSON.stringify(aoa[2][1])}`)
ok('없는 대수는 빈 칸이다', aoa[2][2] === null)
ok('없는 글자는 빈 글자다', aoa[2][0] === '')

console.log('\n── ④ 날짜는 Date 이고, 하루 밀리지 않는다 ──')
const d = aoa[1][3]
ok('날짜 칸은 Date 다', d instanceof Date, `got ${typeof d}`)
// ⚠ new Date('2026-12-04') 는 UTC 0시다 — 한국에서 보면 12-04 09:00 이지만,
//   UTC-5 에서 엑셀이 받으면 12-03 이 된다. 그래서 지역 날짜로 짓는다.
ok('2026-12-04 는 12월 4일이다', d.getFullYear() === 2026 && d.getMonth() === 11 && d.getDate() === 4,
  `got ${d && d.toString()}`)
const d2 = aoa[3][3]
ok('시간이 붙어 있어도 앞 10글자만 본다', d2 instanceof Date && d2.getMonth() === 0 && d2.getDate() === 31)
ok('날짜가 아니면 빈 칸이다', aoa[4][3] === null)
ok('없는 날짜도 빈 칸이다', aoa[2][3] === null)

console.log('\n── ④-2 엑셀 일련번호는 **정수**다 ──')
// ⚠ 실제로 겪은 일이다. `xlsx` 의 cellDates 에 Date 를 맡기면 한국에서
//   46360.000601851854 가 나온다 — 0.0006 일 = **52 초**다. 그 52 초는 서울의
//   1899 년 시차(LMT +8:27:52)에서 온다. 서식이 yyyy-mm-dd 라 보이는 날은 맞지만,
//   받은 사람이 「날짜·시간」 서식으로 바꾸면 00:00:52 가 보이고 날짜를 빼면
//   정수가 아니다. 그래서 일련번호를 손으로 짓는다.
eq('2026-12-04 = 46360', L.excelSerial(new Date(2026, 11, 4)), 46360)
eq('1899-12-30 = 0 (1900 틀의 기준)', L.excelSerial(new Date(1899, 11, 30)), 0)
ok('정수다(소수가 붙지 않는다)', Number.isInteger(L.excelSerial(new Date(2026, 11, 4))))
eq('하루 차는 1 이다',
  L.excelSerial(new Date(2026, 11, 5)) - L.excelSerial(new Date(2026, 11, 4)), 1)
ok('파일로 쓸 때 Date 를 일련번호로 바꾼다', /c instanceof Date \? excelSerial\(c\)/.test(SRC))
ok('cellDates 에 맡기지 않는다', !/cellDates/.test(SRC))

console.log('\n── ⑤ 열 너비 — 한글은 두 칸 ──')
const w = L.listColumnWidths(COLS, aoa)
ok('열 수만큼 나온다', w.length === 4)
ok('가장 긴 한글 회사명이 너비를 끌어올린다', w[0].wch >= 12, `got ${w[0].wch}`)
ok('너비에 상한이 있다(44)', w.every(x => x.wch <= 44))
const w2 = L.listColumnWidths([{ label: 'x', value: r => r, width: 30 }], [['x'], ['짧다']])
eq('width 를 준 열은 그 값이다', w2, [{ wch: 30 }])

console.log('\n── ⑥ 파일 이름에 조건과 날짜가 들어간다 ──')
eq('조건이 있으면 넣는다', L.listExcelFileName('활동이력', '2026-12-04', '김과장'),
  '활동이력_김과장_20261204.xlsx')
eq('조건이 없으면 뺀다', L.listExcelFileName('활동이력', '2026-12-04'), '활동이력_20261204.xlsx')
eq('null 도 뺀다', L.listExcelFileName('활동이력', '2026-12-04', null), '활동이력_20261204.xlsx')
// 파일 이름에 쓸 수 없는 글자(\ / : * ? " < > |)가 조건에 섞여 들어오면 저장이 실패한다.
eq('쓸 수 없는 글자는 밑줄로', L.listExcelFileName('의뢰', '2026-12-04', '본사/수리'),
  '의뢰_본사_수리_20261204.xlsx')

console.log('\n── ⑦ 서식 표 ──')
eq('금액은 #,##0', L.NUM_FORMAT.money, '#,##0')
eq('날짜는 yyyy-mm-dd', L.NUM_FORMAT.date, 'yyyy-mm-dd')
ok('글자에는 서식을 주지 않는다', L.NUM_FORMAT.text === null)

console.log('\n── ⑧ 빈 목록은 파일을 만들지 않는다 ──')
// 빈 파일을 받으면 「내보내기가 고장났나」를 먼저 의심한다. 0 을 돌려주고 끝낸다.
ok('줄이 없으면 바로 0 을 돌려준다', /if \(opts\.rows\.length === 0\) return 0/.test(SRC))

console.log('\n── ⑨ 공용 부품·동적 import ──')
ok('xlsx 는 동적 import 다(첫 화면 짐을 늘리지 않는다)', /await import\('xlsx'\)/.test(SRC))
ok('머리줄에 자동 필터를 건다', /!autofilter/.test(SRC))
// 「고른 것만」 틀 셋(/sales·/leads·/purchase)은 **그대로 둔다** — 다른 일이다.
ok('왜 A 틀만 쓰는지 적어 두었다', /고른 것만/.test(read('lib/listExcel.ts')))

// ═══════════════════════════════════════════════════════════════════════════
// 화면별 열 — 실제로 줄을 만들어 본다 (4-2)
// ═══════════════════════════════════════════════════════════════════════════

const C = load(path.join(ROOT, 'lib/listExcelColumns.ts'))
const labels = cols => cols.map(c => c.label)
const cell = (cols, row, label) => {
  const col = cols.find(c => c.label === label)
  if (!col) throw new Error(`열 없음: ${label}`)
  return L.listRowsAoA([col], [row])[1][0]
}

console.log('\n── ⑩ 활동 현황 — 사람이 줄, 활동 종류가 열 ──')
// ⚠ 종류 목록은 **고정이 아니다.** activity_types 표에서 오고 옛 종류도 뒤에 붙는다.
//   그래서 열을 받아서 만든다 — 여기에 종류 이름을 적어 두면 관리 화면에서 종류를
//   더한 날 엑셀만 뒤처진다.
const ACT_TYPES = ['방문', '전화', '설치']
const ACT = C.activityExcelColumns(ACT_TYPES)
eq('열 = 이름·직급·팀 + 종류 + 합계', labels(ACT),
  ['이름', '직급', '팀', '방문', '전화', '설치', '합계'])
const actRow = {
  engineer: { name: '홍길동', position: '책임', teams: '영업1팀' },
  counts: { 방문: 3, 전화: 0 },
  total: 3,
}
eq('센 값이 없는 종류는 0 이다(빈 칸이 아니다)', cell(ACT, actRow, '설치'), 0)
eq('0 은 0 으로 간다', cell(ACT, actRow, '전화'), 0)
eq('합계도 수다', cell(ACT, actRow, '합계'), 3)
ok('종류를 늘리면 열도 늘어난다', C.activityExcelColumns([...ACT_TYPES, '교육']).length === ACT.length + 1)

console.log('\n── ⑪ 홀딩 현황 — 경과일이 **수**다 ──')
eq('열 차례', labels(C.HOLDING_COLUMNS),
  ['업체', '장비', '제목', '담당', '시작일', '해제일', '경과일', '최근 메모', '메모일'])
const hold = {
  holding_id: 1,
  customers: { company_name: '가나다전자' },
  devices: { device_name: 'E-TS', device_name2: '4182' },
  title: '센서 교체 대기',
  engineers: { name: '김선임' },
  started_at: '2026-11-01',
  resolved_at: '2026-11-21',
  holding_notes: [
    { content: '부품 입고 대기', created_at: '2026-11-05T09:00:00+09:00' },
    { content: '교체 완료', created_at: '2026-11-20T09:00:00+09:00' },
  ],
}
eq('장비는 두 이름을 붙인다(화면의 deviceLabel)', cell(C.HOLDING_COLUMNS, hold, '장비'), 'E-TS 4182')
// ⚠ 화면은 「20일 만에 해제」라고 읽어 준다. 엑셀에서는 그 값으로 **정렬**해야
//   「무엇이 가장 오래 멈춰 있나」가 나오므로 수로 담는다.
eq('경과일은 수다', cell(C.HOLDING_COLUMNS, hold, '경과일'), 20)
eq('가장 최근 메모를 고른다', cell(C.HOLDING_COLUMNS, hold, '최근 메모'), '교체 완료')
ok('메모일은 날짜 칸이다', cell(C.HOLDING_COLUMNS, hold, '메모일') instanceof Date)
const open = { ...hold, resolved_at: null, holding_notes: [] }
eq('해제 전이면 해제일은 빈 칸', cell(C.HOLDING_COLUMNS, open, '해제일'), null)
eq('메모가 없으면 빈 글자', cell(C.HOLDING_COLUMNS, open, '최근 메모'), '')

console.log('\n── ⑫ 의뢰 — 회신은 글자가 아니라 **수**다 ──')
const EX = {
  'a-1': {
    inquiry_id: 'a-1', last_body: '본사 회신 대기 중', last_file_name: '견적.pdf',
    reply_count: 3, reply_file_count: 2, last_reply_date: '2026-11-28',
  },
}
const INQ = C.inquiryExcelColumns(EX)
eq('열 차례', labels(INQ),
  ['번호', '종류', '업체명', '내용', '회신 건수', '회신 첨부', '최근 회신일', '상태', '담당자', '발행일'])
const iq = {
  id: 'a-1', inquiry_no: 'HQ-26-062', title: '가나다전자', status: 'drafting',
  inquiry_type: 'hq_repair', issued_date: '2026-11-20',
  owner_name: '홍길동', owner_position: '책임',
}
eq('내용은 본문이 먼저다(화면의 contentPreview)', cell(INQ, iq, '내용'), '본사 회신 대기 중')
// 화면은 「회신 3」 뱃지다 — 엑셀에서는 셀 수 있어야 하므로 수로 가른다.
eq('회신 건수는 수', cell(INQ, iq, '회신 건수'), 3)
eq('회신 첨부도 수', cell(INQ, iq, '회신 첨부'), 2)
ok('최근 회신일은 날짜 칸', cell(INQ, iq, '최근 회신일') instanceof Date)
eq('담당자는 이름+직급', cell(INQ, iq, '담당자'), '홍길동 책임')
const iq2 = { ...iq, id: 'none', title: null }
eq('extras 가 없으면 내용은 빈 글자', cell(INQ, iq2, '내용'), '')
eq('회신이 없으면 0 이다', cell(INQ, iq2, '회신 건수'), 0)
eq('최근 회신일은 빈 칸', cell(INQ, iq2, '최근 회신일'), null)

// ═══════════════════════════════════════════════════════════════════════════
// 화면이 **거른 줄 그대로** 넘기나
// ═══════════════════════════════════════════════════════════════════════════

const ACT_PAGE = code('app/activity/page.tsx')
const HOLD_PAGE = code('app/holdings/page.tsx')
const INQ_PAGE = code('app/inquiries/page.tsx')

console.log('\n── ⑬ 공용 부품으로 같은 자리에 선다 ──')
for (const [name, src] of [['활동', ACT_PAGE], ['홀딩', HOLD_PAGE], ['의뢰', INQ_PAGE]]) {
  ok(`${name} — 공용 ⬇ 단추다(제 손으로 만들지 않았다)`, /<ExcelIconButton/.test(src))
  ok(`${name} — 공용 내보내기 함수를 쓴다`, /exportListXlsx\(\{/.test(src))
  ok(`${name} — 열은 lib 에서 온다`, /from '@\/lib\/listExcelColumns'/.test(src))
}

console.log('\n── ⑭ 내보내는 것이 「지금 보고 있는 것」이다 ──')
// A 틀 — 「보이는 것 전부」. 고른 것만 내보내는 B 틀(/sales·/leads·/purchase)과 다르다.
ok('활동 — 걸러진 목록을 넘긴다(rows 전체가 아니다)', /rows: filteredRows,/.test(ACT_PAGE))
ok('활동 — 종류 목록도 화면 것 그대로', /activityExcelColumns\(typeList\)/.test(ACT_PAGE))
ok('홀딩 — 탭·검색이 걸린 목록을 넘긴다', /columns: HOLDING_COLUMNS,\s*rows,/.test(HOLD_PAGE))
ok('홀딩 — 파일 이름에 탭과 검색어를 적는다', /note: \[tab, search\.trim\(\)\]/.test(HOLD_PAGE))

console.log('\n── ⑮ ⚠ 쪽을 나누는 목록은 **전부 다시 묻는다** ──')
// 이것이 이 절에서 가장 틀리기 쉬운 자리다. 의뢰 목록은 서버가 50건씩 끊어 준다.
// 화면의 rows 를 그대로 내보내면 「50건 받았는데 141건이라 쓰여 있다」가 되고,
// 받은 사람은 그 차이를 알 길이 없다.
ok('의뢰 — 화면의 rows 를 그대로 넘기지 않는다', !/rows: rows,|rows: list,/.test(INQ_PAGE))
ok('의뢰 — 같은 조건으로 다시 묻는다', /rpc\('search_inquiries',[\s\S]{0,220}p_limit: EXPORT_MAX/.test(INQ_PAGE))
ok('의뢰 — 첫 쪽부터다', /p_offset: 0,/.test(INQ_PAGE))
ok('의뢰 — 내용·회신도 전부의 id 로 다시 받는다',
  /inquiry_list_extras', \{ p_ids: all\.map\(r => r\.id\) \}/.test(INQ_PAGE))
// 말없이 자르면 숫자가 틀린 파일이 돌아다닌다.
ok('의뢰 — 상한에 닿으면 잘렸다고 말한다', /all\.length >= EXPORT_MAX/.test(INQ_PAGE))
ok('의뢰 — 내용·회신 조회가 실패해도 목록은 나간다',
  /if \(ex\.error\) console\.error/.test(INQ_PAGE))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
