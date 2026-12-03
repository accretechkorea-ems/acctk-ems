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

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
