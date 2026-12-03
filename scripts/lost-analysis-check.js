// 실주 분석 템플릿 — **진짜 파일을 만들어** 안을 들여다본다 (2026-12-04, 야간 7부-2 [4]-5).
//
//   node scripts/lost-analysis-check.js
//
// ── 무엇이 다른가 ──────────────────────────────────────────────────────────
//   지금 엑셀 여덟 벌은 전부 「처음부터 줄을 적는다」. 그 길로는 **차트를 넣을 수 없다** —
//   `exceljs@4.4.0` 에 차트 xform 이 없고, 그 라이브러리가 스스로 적어 두었다
//   (`lib/xlsx/xform/book/workbook-xform.js:177`):
//       // As we don't have the infrastructure to support chartsheets,
//   그래서 이 하나만 **zip 안에 부품을 끼워 넣는 길**로 만든다(1부가 시험해 둔 길).
//
// ── 여기서 재는 것 / 재지 못하는 것 ────────────────────────────────────────
//   잰다   — 부품이 zip 안에 있나 · XML 이 파서로 읽히나 · 수식이 가리키는 칸이 맞나 ·
//            날짜가 하루 밀리지 않았나 · 드롭다운이 붙었나 · 다시 읽히나.
//   ⚠ 못 잰다 — **엑셀이 「고쳐야 한다」고 묻지 않는지.** 그것은 엑셀을 열어야 안다.
//              그래서 이 길은 **시범**이고 보고서에 「사람이 한 번 열어 볼 것」으로 적는다.
//
// ※ 열쇠 없이 서버 없이 돈다 — exceljs·jszip 은 node 에서도 돈다.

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

const T = load(path.join(ROOT, 'lib/lostAnalysisTemplate.ts'))
const X = load(path.join(ROOT, 'lib/lostAnalysisXlsx.ts'))

const ROWS = [
  { company: '가나다전자', site: '본사', owner: '홍길동 책임', team: '80CS', product: '측정실 증설', amount: 490406000, createdAt: '2026-09-01', lostAt: '2026-11-24', lastStage: '협상', reason: '가격', competitor: 'ZEISS', quoteNos: 'Q-1' },
  { company: 'B사 & 자회사', site: '창원', owner: '김선임', team: '20영업', product: '게이지', amount: 12000000, createdAt: '2026-10-01', lostAt: '2026-11-02', lastStage: '견적제출', reason: '납기', competitor: '', quoteNos: 'Q-2' },
  { company: 'C사', site: '', owner: '', team: '', product: '앰프', amount: 3000000, createdAt: '2026-08-01', lostAt: '2026-10-15', lastStage: '협상', reason: '', competitor: 'Mitutoyo', quoteNos: '' },
]

console.log('── ① 데이터 시트 — 실주일 내림차순 ──')
const aoa = T.lostDataAoA(ROWS)
eq('머리줄', aoa[0].slice(0, 6), ['회사', '사업장', '담당자', '팀', '품명', '금액'])
eq('줄 수', aoa.length, 4)
eq('최근 실주가 위', aoa.slice(1).map(r => r[0]), ['가나다전자', 'B사 & 자회사', 'C사'])
eq('실주일 열 번호', T.headIndex('실주일'), 7)
eq('금액은 축약하지 않는다', aoa[1][5], 490406000)

console.log('\n── ② 묶음 자리 — 빈 묶음도 자리를 남긴다 ──')
const blocks = T.layoutBlocks(ROWS)
eq('세 묶음', blocks.map(b => b.title), ['사유별', '경쟁사별', '마지막 단계별'])
eq('첫 묶음', [blocks[0].titleRow, blocks[0].headRow, blocks[0].firstRow, blocks[0].lastRow], [5, 6, 7, 9])
eq('둘째 묶음', [blocks[1].titleRow, blocks[1].firstRow, blocks[1].lastRow], [12, 14, 16])
eq('셋째 묶음', [blocks[2].titleRow, blocks[2].firstRow, blocks[2].lastRow], [19, 21, 22])
// 비어 있는 값은 하나로 묶어 **맨 뒤**에 둔다 — 「아직 안 적었다」가 한 칸으로 보인다.
eq('사유 이름들', blocks[0].labels, ['가격', '납기', '(미입력)'])
eq('경쟁사 이름들', blocks[1].labels, ['Mitutoyo', 'ZEISS', '(미입력)'])
// ⚠ 값이 하나도 없는 묶음도 **한 줄은 남긴다** — 자리가 사라지면 아래 묶음이 밀려
//   올라가 차트가 엉뚱한 칸을 가리킨다.
const empty = T.layoutBlocks([])
eq('자료가 없어도 자리는 남는다', [empty[0].firstRow, empty[0].lastRow], [5 + 2, 5 + 2])
eq('그래도 세 묶음이다', empty.length, 3)

console.log('\n── ③ 수식 ──')
// ⚠ DATEVALUE 가 없으면 **조용히 0 이 된다** — 날짜 칸을 글자와 견주기 때문이다.
const f = T.countifsFormula('실주 사유', '$A$7', '가격', '$B$2', '$B$3')
ok('기간은 DATEVALUE 로 잇는다', /DATEVALUE\(\$B\$2\)/.test(f) && /DATEVALUE\(\$B\$3\)/.test(f), f)
ok('묶는 열은 실주 사유(J)다', /데이터!J:J,\$A\$7/.test(f), f)
ok('기간 열은 실주일(H)이다', /데이터!H:H/.test(f), f)
// ⚠ COUNTIFS(…, "(미입력)") 는 **아무것도 세지 않는다** — 그 글자가 자료에 없다.
const fb = T.countifsFormula('실주 사유', '$A$9', T.BLANK_LABEL, '$B$2', '$B$3')
ok('(미입력) 줄은 **빈 칸**을 센다', /데이터!J:J,"",/.test(fb), fb)
const sf = T.sumifsFormula('실주 사유', '$A$7', '가격', '$B$2', '$B$3')
ok('금액은 SUMIFS 다', /^SUMIFS\(데이터!F:F,데이터!J:J,\$A\$7,/.test(sf), sf)
// ⚠ $ 가 하나면 베껴 쓰는 순간 기간이 엉뚱한 칸을 가리킨다.
eq('기간 칸은 둘 다 절대 참조', [T.PERIOD_CELLS.from, T.PERIOD_CELLS.to], ['$B$2', '$B$3'])
eq('드롭다운을 거는 자리는 $ 없는 이름', [T.PERIOD_PLAIN.from, T.PERIOD_PLAIN.to], ['B2', 'B3'])

console.log('\n── ④ 기간 보기 — **달이 아니라 날짜** ──')
// 달(「2026-11」)을 넣으면 끝 칸에서 그 달이 통째로 빠진다.
eq('시작은 그 달 1일', T.periodOptions(ROWS, 'from'), ['2026-11-01', '2026-10-01'])
eq('끝은 그 달 말일', T.periodOptions(ROWS, 'to'), ['2026-11-30', '2026-10-31'])
eq('실주일이 없으면 빼고 센다', T.periodOptions([{ ...ROWS[0], lostAt: '' }], 'from'), [])

console.log('\n── ⑤ 차트가 가리키는 칸 ──')
const refs = X.chartRefsOf(blocks)
eq('세 장', refs.length, 3)
eq('첫 장의 이름 칸', refs[0].catRef, "'분석'!$A$7:$A$9")
eq('첫 장의 값 칸', refs[0].valRef, "'분석'!$B$7:$B$9")
eq('계열 이름은 머리줄', refs[0].serRef, "'분석'!$B$6")
eq('셋째 장', refs[2].catRef, "'분석'!$A$21:$A$22")
// 시트 이름은 늘 따옴표로 감싼다 — 한글·공백이 섞여도 안전하다.
ok('시트 이름을 따옴표로 감쌌다', refs.every(r => r.catRef.startsWith("'")))

console.log('\n── ⑥ XML 이 파서로 읽히나 ──')
const { SaxesParser } = load(path.join(ROOT, 'node_modules/saxes'))
const parses = xml => {
  let bad = null
  const p = new SaxesParser({ xmlns: true })
  p.on('error', e => { bad = bad ?? e.message })
  p.write(xml).close()
  return bad
}
for (let i = 0; i < 3; i++) {
  const e = parses(X.barChartXml({ ...refs[i], index: i + 1 }))
  ok(`차트 ${i + 1} 이 읽힌다`, e === null, e)
}
ok('그림판이 읽힌다', parses(X.drawingXml(3)) === null)
ok('그림판 관계가 읽힌다', parses(X.drawingRelsXml(3)) === null)
// ⚠ 축 번호가 겹치면 엑셀이 「고쳐야 한다」고 묻는다.
const axIds = [0, 1, 2].flatMap(i =>
  [...X.barChartXml({ ...refs[i], index: i + 1 }).matchAll(/<c:axId val="(\d+)"\/>/g)].map(m => m[1]))
eq('축 번호가 차트마다 다르다', new Set(axIds).size, 6)
// 회사 이름에 `&` 가 있다 — 그대로 흘리면 XML 이 깨진다.
eq('글자를 XML 로 감싼다', X.xmlText('B사 & <자회사>'), 'B사 &amp; &lt;자회사&gt;')

console.log('\n── ⑦ zip 손질 ──')
const ct = '<?xml version="1.0"?><Types><Default Extension="xml" ContentType="application/xml"/></Types>'
const ct2 = X.addContentTypes(ct, 3)
ok('차트 셋이 들어간다', (ct2.match(/drawingml\.chart\+xml/g) || []).length === 3)
ok('그림판도 들어간다', /PartName="\/xl\/drawings\/drawing1\.xml"/.test(ct2))
// ⚠ 같은 PartName 이 두 번 적히면 엑셀이 파일을 **거절**한다.
eq('두 번 넣어도 늘지 않는다',
  (X.addContentTypes(ct2, 3).match(/drawingml\.chart\+xml/g) || []).length, 3)
eq('빈 rels 의 다음 번호는 rId1', X.nextRelId(''), 'rId1')
eq('이미 rId3 까지 있으면 rId4', X.nextRelId('Id="rId1" Id="rId3"'), 'rId4')
const sheet = '<worksheet><sheetData/><pageMargins/></worksheet>'
ok('drawing 은 </worksheet> 바로 앞', /<drawing r:id="rId9"\/><\/worksheet>$/.test(X.addDrawingToSheet(sheet, 'rId9')))
eq('이미 있으면 더하지 않는다',
  X.addDrawingToSheet('<worksheet><drawing r:id="rId1"/></worksheet>', 'rId9'),
  '<worksheet><drawing r:id="rId1"/></worksheet>')
// 시트 파일 이름을 **찾는다** — sheet2.xml 이라고 박지 않는다(시트를 더하면 틀어진다).
const WBX = '<workbook><sheets><sheet name="데이터" sheetId="1" r:id="rId1"/><sheet name="분석" sheetId="2" r:id="rId2"/></sheets></workbook>'
const WBR = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>'
eq('분석 시트의 파일을 찾는다', X.sheetPathOf(WBX, WBR, '분석'), 'xl/worksheets/sheet2.xml')
eq('없는 이름이면 null', X.sheetPathOf(WBX, WBR, '없는시트'), null)

console.log('\n── ⑧ ⚠ jszip 은 **이 파일 하나만** 부른다 ──')
// package.json 에 없는 간접 의존이다(exceljs 가 들고 온다). exceljs 가 판을 바꾸면
// 말없이 깨진다 — 퍼지지 않게 막는다. 시범을 벗어나는 날 직접 의존으로 올린다.
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const r = `${dir}/${e.name}`
    if (e.isDirectory()) { if (!['node_modules', '.next', '.git'].includes(e.name)) walk(r, out) }
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(r)
  }
  return out
}
const callers = ['app', 'components', 'hooks', 'lib']
  .flatMap(d => walk(d))
  .filter(p => /['"]jszip['"]/.test(code(p)))
eq('jszip 을 부르는 파일은 하나다', callers, ['lib/lostAnalysisXlsx.ts'])
ok('package.json 에는 **아직** 없다 — 그것이 지금의 약속이다',
  !/"jszip"/.test(read('package.json')))
ok('그 빚을 파일 머리글에 적었다', /간접 의존/.test(read('lib/lostAnalysisXlsx.ts')))
ok('exceljs 가 차트를 못 쓴다는 근거도 적었다',
  /chartsheets/.test(read('lib/lostAnalysisTemplate.ts')))

console.log('\n── ⑨ 화면 ──')
const PAGE = code('app/pipeline/page.tsx')
ok('팝오버에 「실주 분석(시범)」이 있다', /실주 분석\(시범\) 내려받기/.test(PAGE))
// 자료를 두 번 모으지 않는다 — 모으는 일이 길고(조회 둘) 베끼면 한쪽만 고쳐진다.
ok('통계용과 **같은 자료**에서 나온다', /const runStatsExport = async \(mode: 'stats' \| 'lost' = 'stats'\)/.test(PAGE))
ok('실주한 건만 고른다', /all\.filter\(r => r\.result === '실주'\)/.test(PAGE))
ok('만드는 쪽은 바이트만 돌려준다(내려받기는 화면 일)', /buildLostAnalysisBytes\(lost\)/.test(PAGE))
ok('그 무거운 모듈은 누를 때 부른다', /await import\('@\/lib\/lostAnalysisXlsx'\)/.test(PAGE))
ok('실주가 없으면 말한다', /그 기간에 실주한 건이 없습니다/.test(PAGE))

console.log('\n── ⑩ **진짜 파일**을 만들어 본다 ──')
const run = async () => {
  const bytes = await X.buildLostAnalysisBytes(ROWS)
  ok('바이트가 나온다', bytes.length > 4000, `${bytes.length}B`)
  const JSZip = load(path.join(ROOT, 'node_modules/jszip'))
  const zip = await JSZip.loadAsync(bytes)
  const has = p => !!zip.file(p)
  ok('차트 셋이 들어 있다', has('xl/charts/chart1.xml') && has('xl/charts/chart2.xml') && has('xl/charts/chart3.xml'))
  ok('그림판과 그 관계가 들어 있다',
    has('xl/drawings/drawing1.xml') && has('xl/drawings/_rels/drawing1.xml.rels'))

  const wbx = await zip.file('xl/workbook.xml').async('string')
  const wbr = await zip.file('xl/_rels/workbook.xml.rels').async('string')
  const sp = X.sheetPathOf(wbx, wbr, '분석')
  ok('분석 시트를 찾았다', !!sp, String(sp))
  const sx = await zip.file(sp).async('string')
  ok('그 시트에 그림판이 붙었다', /<drawing r:id="rId\d+"\/><\/worksheet>/.test(sx.trim()))
  ok('그 시트의 관계 파일이 있다', has(sp.replace(/([^/]+)$/, '_rels/$1.rels')))
  // 드롭다운 둘(시작일·종료일).
  eq('드롭다운이 둘이다', (sx.match(/<dataValidation /g) || []).length, 2)
  const fs8 = sx.match(/<f>[^<]*COUNTIFS[^<]*<\/f>/g) || []
  // 사유 3 + 경쟁사 3 + 단계 2 = 8.
  eq('COUNTIFS 가 여덟 칸', fs8.length, 8)
  ok('빈 칸을 세는 수식이 있다', fs8.some(f => /,&quot;&quot;,/.test(f)))

  // ⚠ 4-1 에서 겪은 병이 여기서도 났다 — exceljs 에 Date 를 그대로 주면 한국에서
  //   하루가 당겨진다(46349.625 = 11-23 15:00). 일련번호로 넘겨 고쳤다.
  const XLSX = load(path.join(ROOT, 'node_modules/xlsx'))
  const tmp = path.join(ROOT, '.tmp-lost-check.xlsx')
  fs.writeFileSync(tmp, Buffer.from(bytes))
  try {
    const wb2 = XLSX.readFile(tmp, { cellNF: true })
    eq('시트 둘', wb2.SheetNames, ['데이터', '분석'])
    const h2 = wb2.Sheets['데이터'].H2
    eq('실주일이 하루 밀리지 않았다', [h2.t, h2.v, h2.w], ['n', 46350, '2026-11-24'])
    ok('날짜가 **정수**다(시각이 붙지 않았다)', Number.isInteger(h2.v), String(h2.v))
    const ExcelJS = load(path.join(ROOT, 'node_modules/exceljs'))
    const wb3 = new ExcelJS.Workbook()
    await wb3.xlsx.readFile(tmp)
    eq('차트를 끼운 뒤에도 exceljs 가 다시 읽는다', wb3.worksheets.map(w => w.name), ['데이터', '분석'])
  } finally {
    fs.unlinkSync(tmp)
  }

  console.log('\n⚠ 여기까지다 — **엑셀이 「고쳐야 한다」고 묻지 않는지는 재지 못한다.**')
  console.log('   사람이 한 번 열어 봐야 한다(보고서의 「Kevin 아침에 할 것」).')
  console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
  process.exit(fails === 0 ? 0 : 1)
}
run().catch(e => { console.error('터졌다', e); process.exit(1) })
