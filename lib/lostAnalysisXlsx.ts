/**
 * **실주 분석 파일을 만든다** — exceljs 로 시트를 쓰고, **zip 안에 차트를 끼워 넣는다**
 * (2026-12-04, 야간 7부-2 [4]-5).
 *
 * 규칙·수식·자리 계산은 전부 `lib/lostAnalysisTemplate.ts` 에 있다(순수 함수).
 * 이 파일은 그것을 **파일로 굳히는** 일만 한다.
 *
 * ── 두 토막이다 ────────────────────────────────────────────────────────────
 *   ① exceljs — 시트 둘, 수식, 드롭다운(데이터 유효성), 열 너비, 서식.
 *   ② jszip   — ①이 뱉은 `.xlsx`(=zip)를 열어 **차트 부품을 더하고** 다시 묶는다.
 *               exceljs 는 차트를 쓸 줄 모른다(그 라이브러리가 스스로 적어 두었다).
 *
 * ── ⚠ jszip 은 간접 의존이다 ───────────────────────────────────────────────
 *   `lib/lostAnalysisTemplate.ts` 머리글에 까닭을 적었다. **이 파일 하나만** jszip 을
 *   부른다 — `scripts/lost-analysis-check.js` 가 다른 곳에서 부르면 걸리게 막는다.
 *
 * ── ⚠ 사람이 한 번 열어 봐야 한다 ──────────────────────────────────────────
 *   하네스는 zip 안에 부품이 **있고 XML 이 읽히는지**까지만 본다. 「엑셀이 고치라는
 *   창을 띄우지 않는지」는 엑셀을 열어야 안다. 그래서 이 길은 **시범**이다.
 *
 * node 에서도 돈다(브라우저 전용이 아니다) — 그래서 하네스가 **진짜 파일을 만들어** 본다.
 */

import {
  DATA_SHEET, VIEW_SHEET, LOST_DATA_HEAD, PERIOD_CELLS, PERIOD_PLAIN,
  countifsFormula, headIndex, layoutBlocks, lostDataAoA, periodOptions,
  sumifsFormula, type GroupBlock, type LostRow,
} from './lostAnalysisTemplate'
import { excelSerial, toDateCell } from './listExcel'

// ── XML 조각 ────────────────────────────────────────────────────────────────

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const NS_C = 'http://schemas.openxmlformats.org/drawingml/2006/chart'
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const NS_XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing'

/** XML 글자 안에 들어갈 값 — `&`·`<`·`>` 를 바꾼다(회사 이름에 `&` 가 있다). */
export const xmlText = (s: string): string =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 수식 안의 시트 이름은 **늘 따옴표로 감싼다** — 한글·공백이 섞여도 안전하다. */
const sheetRef = (sheet: string, ref: string): string => `'${sheet.replace(/'/g, "''")}'!${ref}`

/**
 * 막대 차트 하나. 이름 칸을 가로축, 건수 칸을 값으로 삼는다.
 *
 * ⚠ 축 번호(axId)는 **차트마다 달라야 한다.** 세 차트가 같은 번호를 쓰면 엑셀이
 *   「고쳐야 한다」고 묻는다 — 그래서 차트 번호로 지어 준다.
 */
export function barChartXml(opts: {
  title: string
  /** 이름 칸 범위 — 「'분석'!$A$7:$A$12」. */
  catRef: string
  /** 값 칸 범위. */
  valRef: string
  /** 계열 이름 칸. */
  serRef: string
  /** 1,2,3… — 축 번호를 가른다. */
  index: number
}): string {
  const catAx = 100000000 + opts.index * 2
  const valAx = catAx + 1
  return [
    XML_HEAD,
    `<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}">`,
    '<c:chart>',
    '<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r>',
    `<a:t>${xmlText(opts.title)}</a:t>`,
    '</a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>',
    '<c:autoTitleDeleted val="0"/>',
    '<c:plotArea><c:layout/>',
    '<c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/>',
    '<c:ser><c:idx val="0"/><c:order val="0"/>',
    `<c:tx><c:strRef><c:f>${xmlText(opts.serRef)}</c:f></c:strRef></c:tx>`,
    `<c:cat><c:strRef><c:f>${xmlText(opts.catRef)}</c:f></c:strRef></c:cat>`,
    `<c:val><c:numRef><c:f>${xmlText(opts.valRef)}</c:f></c:numRef></c:val>`,
    '</c:ser>',
    '<c:gapWidth val="60"/>',
    `<c:axId val="${catAx}"/><c:axId val="${valAx}"/>`,
    '</c:barChart>',
    `<c:catAx><c:axId val="${catAx}"/><c:scaling><c:orientation val="minMax"/></c:scaling>`,
    `<c:delete val="0"/><c:axPos val="l"/><c:crossAx val="${valAx}"/></c:catAx>`,
    `<c:valAx><c:axId val="${valAx}"/><c:scaling><c:orientation val="minMax"/></c:scaling>`,
    `<c:delete val="0"/><c:axPos val="b"/><c:crossAx val="${catAx}"/></c:valAx>`,
    '</c:plotArea>',
    '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>',
    '</c:chart>',
    '</c:chartSpace>',
  ].join('')
}

/** 차트 셋을 분석 시트 위에 앉히는 그림판. 왼쪽 표를 가리지 않게 E열부터 둔다. */
export function drawingXml(count: number): string {
  const anchors: string[] = []
  for (let i = 0; i < count; i++) {
    const top = i * 19
    anchors.push([
      '<xdr:twoCellAnchor>',
      `<xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${top + 4}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`,
      `<xdr:to><xdr:col>14</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${top + 21}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>`,
      '<xdr:graphicFrame macro="">',
      `<xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>`,
      '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>',
      `<a:graphic><a:graphicData uri="${NS_C}">`,
      `<c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="rId${i + 1}"/>`,
      '</a:graphicData></a:graphic>',
      '</xdr:graphicFrame>',
      '<xdr:clientData/>',
      '</xdr:twoCellAnchor>',
    ].join(''))
  }
  return `${XML_HEAD}<xdr:wsDr xmlns:xdr="${NS_XDR}" xmlns:a="${NS_A}" xmlns:r="${NS_R}">${anchors.join('')}</xdr:wsDr>`
}

/** 그림판 → 차트들. */
export function drawingRelsXml(count: number): string {
  const rels: string[] = []
  for (let i = 0; i < count; i++) {
    rels.push(`<Relationship Id="rId${i + 1}" Type="${NS_R}/chart" Target="../charts/chart${i + 1}.xml"/>`)
  }
  return `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`
}

// ── zip 손질 ────────────────────────────────────────────────────────────────

/**
 * `[Content_Types].xml` 에 부품 종류를 더한다. **이미 있으면 더하지 않는다** —
 * 같은 PartName 이 두 번 적히면 엑셀이 파일을 거절한다.
 */
export function addContentTypes(xml: string, count: number): string {
  const adds: string[] = []
  for (let i = 0; i < count; i++) {
    const p = `/xl/charts/chart${i + 1}.xml`
    if (!xml.includes(`PartName="${p}"`)) {
      adds.push(`<Override PartName="${p}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`)
    }
  }
  if (!xml.includes('PartName="/xl/drawings/drawing1.xml"')) {
    adds.push('<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>')
  }
  if (adds.length === 0) return xml
  return xml.replace('</Types>', `${adds.join('')}</Types>`)
}

/** 다음으로 쓸 수 있는 관계 번호 — 이미 쓰인 rIdN 중 가장 큰 것 + 1. */
export function nextRelId(xml: string): string {
  let max = 0
  for (const m of xml.matchAll(/Id="rId(\d+)"/g)) max = Math.max(max, Number(m[1]))
  return `rId${max + 1}`
}

/** 그 시트의 rels 에 그림판을 잇는다. rels 가 없으면 만든다. */
export function sheetRelsXml(existing: string | null, relId: string): string {
  const rel = `<Relationship Id="${relId}" Type="${NS_R}/drawing" Target="../drawings/drawing1.xml"/>`
  if (!existing) {
    return `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel}</Relationships>`
  }
  return existing.replace('</Relationships>', `${rel}</Relationships>`)
}

/**
 * 시트 XML 끝에 `<drawing r:id="…"/>` 를 넣는다.
 *
 * ⚠ **차례가 있는 자리다.** `<drawing>` 은 시트의 거의 끝에 선다(pageSetup·headerFooter
 *   뒤). `</worksheet>` 바로 앞에 넣으면 그 차례를 지킨다 — exceljs 는 그 뒤에 오는
 *   부품(legacyDrawing·tableParts)을 쓰지 않는다.
 */
export function addDrawingToSheet(xml: string, relId: string): string {
  if (/<drawing\s/.test(xml)) return xml
  return xml.replace('</worksheet>', `<drawing r:id="${relId}"/></worksheet>`)
}

/** `xl/workbook.xml` 과 그 rels 로 **그 이름의 시트가 어느 파일인지** 찾는다. */
export function sheetPathOf(workbookXml: string, relsXml: string, name: string): string | null {
  const m = new RegExp(`<sheet[^>]*name="${name}"[^>]*r:id="(rId\\d+)"`).exec(workbookXml)
    ?? new RegExp(`<sheet[^>]*r:id="(rId\\d+)"[^>]*name="${name}"`).exec(workbookXml)
  if (!m) return null
  const t = new RegExp(`Id="${m[1]}"[^>]*Target="([^"]+)"`).exec(relsXml)
    ?? new RegExp(`Target="([^"]+)"[^>]*Id="${m[1]}"`).exec(relsXml)
  if (!t) return null
  const target = t[1].replace(/^\//, '')
  return target.startsWith('xl/') ? target : `xl/${target}`
}

// ── 만든다 ──────────────────────────────────────────────────────────────────

/** 분석 시트에 적을 차트 셋의 가리키는 자리. */
export function chartRefsOf(blocks: readonly GroupBlock[]): {
  title: string; catRef: string; valRef: string; serRef: string
}[] {
  return blocks.map(b => ({
    title: `${b.title} 실주 건수`,
    catRef: sheetRef(VIEW_SHEET, `$A$${b.firstRow}:$A$${b.lastRow}`),
    valRef: sheetRef(VIEW_SHEET, `$B$${b.firstRow}:$B$${b.lastRow}`),
    serRef: sheetRef(VIEW_SHEET, `$B$${b.headRow}`),
  }))
}

/**
 * 파일 한 벌을 만들어 바이트로 돌려준다. **node 에서도 돈다** — 하네스가 이것을 돌려
 * 진짜 zip 을 열어 본다.
 */
export async function buildLostAnalysisBytes(rows: readonly LostRow[]): Promise<Uint8Array> {
  const ExcelJS = (await import('exceljs')).default ?? (await import('exceljs'))
  const wb = new ExcelJS.Workbook()

  // ── ① 데이터 시트 ──
  const data = wb.addWorksheet(DATA_SHEET)
  const aoa = lostDataAoA(rows)
  data.addRow([...LOST_DATA_HEAD])
  const dateCols = new Set([headIndex('생성일'), headIndex('실주일')])
  const amtCol = headIndex('금액')
  for (const r of aoa.slice(1)) {
    const cells = r.map((v, i) => {
      // 날짜는 **진짜 날짜 칸**이다(lib/listExcel.ts 의 약속 ①). 분석 시트가 DATEVALUE 로 잇는다.
      //
      // ⚠ **`Date` 를 그대로 주면 안 된다.** 여기서 실제로 틀렸던 자리다 —
      //   `new Date(2026,10,24)` 를 exceljs 에 넘겼더니 파일에 **46349.625**(= 11-23
      //   15:00)가 들어갔다. exceljs 가 지역 시각을 UTC 로 바꿔 적기 때문이고, 한국에서는
      //   **날짜가 하루 당겨진다.** 4-1 에서 xlsx 를 고친 것과 **같은 병**이다.
      //   그래서 일련번호를 손수 지어 넘긴다(lib/listExcel.ts 의 excelSerial).
      if (dateCols.has(i)) {
        const d = toDateCell(v)
        return d ? excelSerial(d) : null
      }
      return v
    })
    data.addRow(cells)
  }
  data.getRow(1).font = { bold: true }
  data.columns.forEach((c, i) => {
    c.width = i === headIndex('품명') ? 30 : 14
    if (dateCols.has(i)) c.numFmt = 'yyyy-mm-dd'
    if (i === amtCol) c.numFmt = '#,##0'
  })
  data.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(aoa.length, 2), column: LOST_DATA_HEAD.length },
  }

  // ── ② 분석 시트 ──
  const view = wb.addWorksheet(VIEW_SHEET)
  view.getCell('A1').value = '실주 분석'
  view.getCell('A1').font = { bold: true, size: 14 }
  view.getCell('A2').value = '시작일'
  view.getCell('A3').value = '종료일'
  const from = periodOptions(rows, 'from')
  const to = periodOptions(rows, 'to')
  // 기본값은 **가장 넓게** — 열자마자 비어 보이지 않게 한다.
  view.getCell(PERIOD_PLAIN.from).value = from[from.length - 1] ?? '2000-01-01'
  view.getCell(PERIOD_PLAIN.to).value = to[0] ?? '2099-12-31'
  for (const [cell, list] of [[PERIOD_PLAIN.from, from], [PERIOD_PLAIN.to, to]] as const) {
    if (list.length === 0) continue
    view.getCell(cell).dataValidation = {
      type: 'list', allowBlank: false,
      formulae: [`"${list.join(',')}"`],
      showErrorMessage: true,
      error: '목록에서 고르거나 yyyy-mm-dd 로 적어 주세요',
    }
  }

  const blocks = layoutBlocks(rows)
  for (const b of blocks) {
    view.getCell(`A${b.titleRow}`).value = b.title
    view.getCell(`A${b.titleRow}`).font = { bold: true }
    view.getCell(`A${b.headRow}`).value = b.head
    view.getCell(`B${b.headRow}`).value = '건수'
    view.getCell(`C${b.headRow}`).value = '금액'
    view.getRow(b.headRow).font = { bold: true }
    const labels = b.labels.length > 0 ? b.labels : ['']
    labels.forEach((label, i) => {
      const row = b.firstRow + i
      const labelCell = `$A$${row}`
      view.getCell(`A${row}`).value = label
      if (!label) return
      view.getCell(`B${row}`).value = {
        formula: countifsFormula(b.head, labelCell, label, PERIOD_CELLS.from, PERIOD_CELLS.to),
      }
      view.getCell(`C${row}`).value = {
        formula: sumifsFormula(b.head, labelCell, label, PERIOD_CELLS.from, PERIOD_CELLS.to),
      }
      view.getCell(`C${row}`).numFmt = '#,##0'
    })
  }
  view.getColumn(1).width = 22
  view.getColumn(2).width = 8
  view.getColumn(3).width = 16

  const bytes = new Uint8Array(await wb.xlsx.writeBuffer() as ArrayBuffer)

  // ── ③ 차트를 zip 안에 끼운다 ──
  return injectCharts(bytes, chartRefsOf(blocks))
}

/** 이미 만들어진 `.xlsx` 바이트에 차트 부품을 더한다. */
export async function injectCharts(
  bytes: Uint8Array,
  charts: readonly { title: string; catRef: string; valRef: string; serRef: string }[],
): Promise<Uint8Array> {
  if (charts.length === 0) return bytes
  // ⚠ 간접 의존이다 — 머리글의 까닭을 읽을 것. 이 파일 **하나만** 부른다.
  const JSZip = (await import('jszip')).default ?? (await import('jszip'))
  const zip = await JSZip.loadAsync(bytes)

  const read = async (p: string): Promise<string | null> => {
    const f = zip.file(p)
    return f ? f.async('string') : null
  }

  const workbookXml = await read('xl/workbook.xml')
  const wbRels = await read('xl/_rels/workbook.xml.rels')
  const types = await read('[Content_Types].xml')
  if (!workbookXml || !wbRels || !types) return bytes

  const sheetPath = sheetPathOf(workbookXml, wbRels, VIEW_SHEET)
  if (!sheetPath) return bytes
  const sheetXml = await read(sheetPath)
  if (!sheetXml) return bytes

  charts.forEach((c, i) => {
    zip.file(`xl/charts/chart${i + 1}.xml`, barChartXml({ ...c, index: i + 1 }))
  })
  zip.file('xl/drawings/drawing1.xml', drawingXml(charts.length))
  zip.file('xl/drawings/_rels/drawing1.xml.rels', drawingRelsXml(charts.length))

  const relsPath = sheetPath.replace(/([^/]+)$/, '_rels/$1.rels')
  const existing = await read(relsPath)
  const relId = nextRelId(existing ?? '')
  zip.file(relsPath, sheetRelsXml(existing, relId))
  zip.file(sheetPath, addDrawingToSheet(sheetXml, relId))
  zip.file('[Content_Types].xml', addContentTypes(types, charts.length))

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
