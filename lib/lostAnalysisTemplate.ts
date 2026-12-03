/**
 * **실주 분석 엑셀 — 템플릿 방식 시범 하나** (2026-12-04, 야간 7부-2 [4]-5).
 *
 * ── 왜 이것만 다른 길인가 ──────────────────────────────────────────────────
 *   지금 엑셀 여덟 벌은 전부 「처음부터 만든다」 — 줄을 적어 내려받는다. 그 길로는
 *   **차트를 넣을 수 없다.** `exceljs@4.4.0` 에 차트 xform 이 아예 없고, 그 라이브러리가
 *   스스로 적어 두었다(`lib/xlsx/xform/book/workbook-xform.js:177`):
 *
 *       // As we don't have the infrastructure to support chartsheets,
 *
 *   1부가 시험해 본 다른 길이 **zip 안의 부품을 갈아 끼우는 것**이다(2026-12-03 조사).
 *   `.xlsx` 는 zip 이고, 손대지 않은 부품은 **그대로 간다** — 그래서 차트·피벗·조건부
 *   서식이 산다. 이 파일이 그 길의 **시범 하나**다.
 *
 * ── ⚠ jszip 은 **빚이다**. 알고 쓴다 ───────────────────────────────────────
 *   `jszip` 은 `package.json` 에 없다. `exceljs` 의 **간접 의존**으로 node_modules 에
 *   들어와 있을 뿐이다(지금 jszip 을 의존하는 패키지는 exceljs 하나뿐이다).
 *   exceljs 가 올라가며 jszip 을 버리거나 다른 판으로 바꾸면 **이 파일이 말없이 깨진다** —
 *   package.json 에 적혀 있지 않으니 아무도 그 연결을 모른다.
 *
 *   이번 밤의 지시가 「간접 의존을 써도 된다(package.json 직접 추가 금지)」라서 그대로
 *   간다. 다만 **시범에서 벗어나는 날**(두 번째 화면이 이 길을 쓰는 날) 가장 먼저 할 일은
 *   `jszip` 을 직접 의존으로 올리는 것이다. `scripts/lost-analysis-check.js` 가
 *   **이 파일 말고 다른 곳에서 jszip 을 부르면 걸리게** 막아 둔다.
 *
 * ── 무엇이 들어 있나 ───────────────────────────────────────────────────────
 *   시트 둘이다.
 *     ① 「데이터」 — 실주한 건 한 줄씩. 피벗·필터를 돌릴 바탕이다.
 *     ② 「분석」   — 드롭다운 하나(기간)와 **COUNTIFS 세 묶음**(사유별·경쟁사별·
 *                    마지막 단계별), 그리고 그 셋을 그린 **막대 차트 셋**.
 *   ②의 수식은 ①을 가리킨다 — 데이터가 바뀌면 분석이 따라 바뀐다(값을 박지 않는다).
 *
 * ── ⚠ 사람이 한 번 열어 봐야 한다 ──────────────────────────────────────────
 *   하네스는 zip 안의 부품이 **있고 XML 이 읽히는지**까지만 본다. 「엑셀이 고치라는
 *   창을 띄우지 않는지」는 **엑셀을 열어야** 안다. 여기서는 그것을 확인할 수 없다 —
 *   그래서 이 길은 **시범**이고, 보고서에 「사람이 한 번 열어 볼 것」으로 적는다.
 */

/** 데이터 시트의 열 — 순서가 곧 머리줄이다. */
export const LOST_DATA_HEAD = [
  '회사', '사업장', '담당자', '팀', '품명', '금액',
  '생성일', '실주일', '마지막 단계', '실주 사유', '경쟁사', '연결 견적 번호',
] as const

/** 데이터 시트 한 줄. 통계용 엑셀(StatsRow)에서 실주 건만 골라 옮겨 온 모양이다. */
export type LostRow = {
  company: string
  site: string
  owner: string
  team: string
  product: string
  /** 원 단위 — 축약하지 않는다(COUNTIFS·SUMIFS 가 돌 자료다). */
  amount: number
  createdAt: string
  lostAt: string
  lastStage: string
  reason: string
  competitor: string
  quoteNos: string
}

export const lostRowCells = (r: LostRow): (string | number)[] => [
  r.company, r.site, r.owner, r.team, r.product, r.amount,
  r.createdAt, r.lostAt, r.lastStage, r.reason, r.competitor, r.quoteNos,
]

/** 머리줄 + 줄들. 실주일 **내림차순**(최근이 위). 실주일이 없는 건은 뒤로. */
export function lostDataAoA(rows: readonly LostRow[]): (string | number)[][] {
  const sorted = [...rows].sort((a, b) => {
    if (a.lostAt !== b.lostAt) return (a.lostAt || '0') < (b.lostAt || '0') ? 1 : -1
    return a.company < b.company ? -1 : 1
  })
  return [[...LOST_DATA_HEAD], ...sorted.map(lostRowCells)]
}

// ── 분석 시트 ───────────────────────────────────────────────────────────────

/**
 * 세 묶음 — 각각 「무엇으로 묶나」와 데이터 시트의 **몇 번째 열**인가.
 * 열 글자는 `LOST_DATA_HEAD` 에서 **계산한다** — 열 차례를 바꿔도 수식이 따라온다.
 */
export const LOST_GROUPS = [
  { key: 'reason', title: '사유별', head: '실주 사유' },
  { key: 'competitor', title: '경쟁사별', head: '경쟁사' },
  { key: 'stage', title: '마지막 단계별', head: '마지막 단계' },
] as const

export type LostGroupKey = (typeof LOST_GROUPS)[number]['key']

/** 0 → A, 25 → Z, 26 → AA. */
export function colLetter(index0: number): string {
  let n = index0 + 1
  let out = ''
  while (n > 0) {
    const r = (n - 1) % 26
    out = String.fromCharCode(65 + r) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

/** 그 머리글이 데이터 시트의 몇 번째 열인가 — 못 찾으면 -1. */
export const headIndex = (head: string): number =>
  (LOST_DATA_HEAD as readonly string[]).indexOf(head)

/** 데이터 시트 이름. 수식 안에 들어가므로 한 곳에서만 정한다. */
export const DATA_SHEET = '데이터'
export const VIEW_SHEET = '분석'

/**
 * 묶는 칸의 **조건**. 이름 칸을 그대로 가리키되, 「(미입력)」 줄만은 빈 칸을 센다.
 *
 * ⚠ `COUNTIFS(…, "(미입력)")` 는 **아무것도 세지 않는다** — 그 글자가 자료에 없기
 *   때문이다. 비어 있는 것을 세려면 조건이 `""` 여야 한다. 화면에는 「(미입력)」이라
 *   적혀 있어 사람이 읽기 좋고, 수식은 빈 칸을 센다.
 */
export const criteriaOf = (labelCell: string, label: string): string =>
  label === BLANK_LABEL ? '""' : labelCell

/**
 * 기간 조건 두 토막 — `">="&DATEVALUE($B$2)` 꼴.
 *
 * ⚠ **DATEVALUE 를 씌우는 까닭이 있다.** 데이터 시트의 날짜는 **진짜 날짜 칸**이다
 *   (lib/listExcel.ts 의 약속 ① 과 같다 — 글자로 두면 엑셀에서 더하거나 정렬할 수
 *   없다). 그런데 드롭다운이 주는 값은 **글자**다. 날짜 칸을 글자와 견주면 엑셀은
 *   아무것도 세지 않는다 — 조용히 0 이 된다. DATEVALUE 가 그 사이를 잇는다.
 */
const periodTerms = (dateCol: string, from: string, to: string): string =>
  `${DATA_SHEET}!${dateCol}:${dateCol},">="&DATEVALUE(${from}),`
  + `${DATA_SHEET}!${dateCol}:${dateCol},"<="&DATEVALUE(${to})`

/**
 * 한 칸의 COUNTIFS 수식 — 그 이름이면서 기간 안에 드는 줄이 몇 건인가.
 *
 *   COUNTIFS(데이터!J:J,$A7,데이터!H:H,">="&DATEVALUE($B$2),데이터!H:H,"<="&DATEVALUE($B$3))
 */
export function countifsFormula(head: string, labelCell: string, label: string, from: string, to: string): string {
  const i = headIndex(head)
  if (i < 0) throw new Error(`데이터 시트에 없는 열: ${head}`)
  const g = colLetter(i)
  const d = colLetter(headIndex('실주일'))
  return `COUNTIFS(${DATA_SHEET}!${g}:${g},${criteriaOf(labelCell, label)},${periodTerms(d, from, to)})`
}

/** 그 묶음의 **합계 금액** — 건수 옆에 선다(「건수는 적은데 금액이 큰 사유」가 보인다). */
export function sumifsFormula(head: string, labelCell: string, label: string, from: string, to: string): string {
  const i = headIndex(head)
  if (i < 0) throw new Error(`데이터 시트에 없는 열: ${head}`)
  const g = colLetter(i)
  const d = colLetter(headIndex('실주일'))
  const amt = colLetter(headIndex('금액'))
  return `SUMIFS(${DATA_SHEET}!${amt}:${amt},${DATA_SHEET}!${g}:${g},${criteriaOf(labelCell, label)},`
    + `${periodTerms(d, from, to)})`
}

/** 묶음 하나가 분석 시트에서 차지하는 자리. 줄 번호는 1부터 센다(엑셀과 같게). */
export type GroupBlock = {
  key: LostGroupKey
  title: string
  head: string
  /** 제목 줄. */
  titleRow: number
  /** 머리줄(이름 · 건수 · 금액). */
  headRow: number
  /** 첫 자료 줄. */
  firstRow: number
  /** 마지막 자료 줄. */
  lastRow: number
  /** 그 묶음에 설 이름들(데이터에서 뽑은 값 — 빈 값은 「(미입력)」). */
  labels: string[]
}

/** 비어 있는 값의 이름 — 「아직 안 적었다」를 한 칸으로 보이게 한다. */
export const BLANK_LABEL = '(미입력)'

/** 그 열에 실제로 나온 값들. 빈 값은 하나로 묶어 맨 뒤에 둔다. */
export function labelsOf(rows: readonly LostRow[], key: LostGroupKey): string[] {
  const pick = (r: LostRow) =>
    key === 'reason' ? r.reason : key === 'competitor' ? r.competitor : r.lastStage
  const seen = new Set<string>()
  let hasBlank = false
  for (const r of rows) {
    const v = String(pick(r) ?? '').trim()
    if (!v) { hasBlank = true; continue }
    seen.add(v)
  }
  const out = [...seen].sort((a, b) => a.localeCompare(b, 'ko'))
  if (hasBlank) out.push(BLANK_LABEL)
  return out
}

/** 첫 묶음이 시작하는 줄 — 위 두 줄은 기간 칸이다. */
const FIRST_BLOCK_ROW = 5
/** 묶음 사이에 비워 두는 줄. */
const BLOCK_GAP = 2

/**
 * 세 묶음의 자리를 잡는다. **순수 계산이다** — 하네스가 줄 번호를 그대로 본다.
 * 값이 하나도 없는 묶음도 **자리는 남긴다**(한 줄짜리 빈 칸) — 자리가 사라지면
 * 아래 묶음이 밀려 올라가 차트가 엉뚱한 칸을 가리킨다.
 */
export function layoutBlocks(rows: readonly LostRow[]): GroupBlock[] {
  const out: GroupBlock[] = []
  let row = FIRST_BLOCK_ROW
  for (const g of LOST_GROUPS) {
    const labels = labelsOf(rows, g.key)
    const titleRow = row
    const headRow = row + 1
    const firstRow = row + 2
    const lastRow = firstRow + Math.max(labels.length, 1) - 1
    out.push({ key: g.key, title: g.title, head: g.head, titleRow, headRow, firstRow, lastRow, labels })
    row = lastRow + 1 + BLOCK_GAP
  }
  return out
}

/** 기간 두 칸의 자리 — 드롭다운이 붙는 곳이다. */
/**
 * 기간 두 칸의 자리 — 드롭다운이 붙는 곳이다.
 *
 * ⚠ **$ 를 둘 다 박는다**(`$B$2`). 처음에 `$B2` 로 적었더니 열만 고정되고 **줄이**
 *   **따라 움직이는** 자리가 되었다 — 지금은 수식을 베껴 쓰지 않아 탈이 안 났지만,
 *   사람이 한 줄 복사하는 순간 기간이 엉뚱한 칸을 가리킨다.
 */
export const PERIOD_CELLS = { from: '$B$2', to: '$B$3' } as const
/** 드롭다운을 거는 자리($ 없는 이름). */
export const PERIOD_PLAIN = { from: 'B2', to: 'B3' } as const

/**
 * 기간 드롭다운의 보기 — **날짜**다(달이 아니다).
 *
 * ⚠ 달(「2026-11」)을 넣으면 DATEVALUE 가 읽지 못하거나 그 달 1일로 읽는다 —
 *   끝 칸에서는 그 달이 통째로 빠진다. 그래서 시작 칸에는 **그 달 1일**,
 *   끝 칸에는 **그 달 말일**을 넣는다.
 * 실주일이 없는 건은 뺀다. 최근이 먼저다.
 */
export function periodOptions(rows: readonly LostRow[], side: 'from' | 'to'): string[] {
  const months = new Set<string>()
  for (const r of rows) {
    const m = String(r.lostAt ?? '').slice(0, 7)
    if (/^\d{4}-\d{2}$/.test(m)) months.add(m)
  }
  const sorted = [...months].sort().reverse()
  if (side === 'from') return sorted.map(m => `${m}-01`)
  return sorted.map(m => {
    const [y, mm] = m.split('-').map(Number)
    const last = new Date(y, mm, 0).getDate()
    return `${m}-${String(last).padStart(2, '0')}`
  })
}

/** 파일 이름 — 「실주분석_{기간}_{yyyymmdd}.xlsx」. */
export function lostAnalysisFileName(periodLabel: string, today: string): string {
  const ymd = String(today).slice(0, 10).replace(/-/g, '')
  const safe = String(periodLabel).replace(/[\\/:*?"<>|\s]/g, '')
  return `실주분석_${safe}_${ymd}.xlsx`
}
