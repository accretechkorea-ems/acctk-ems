/**
 * **목록 엑셀 — 공용 함수 하나** (2026-12-04, 야간 7부-2 [4]).
 *
 * ── 왜 생겼나 ──────────────────────────────────────────────────────────────
 *   2026-12-03 전수 조사(`docs/excel-survey-20261203.md`): 목록·표 화면 **22** 중
 *   내보내기가 **9** 뿐이고, 그 아홉도 **두 틀**이 섞여 있었다 —
 *
 *     A 「보이는 것 전부」  /  /cards  /pipeline  /contact/semi  /showroom
 *     B 「고른 것만」       /sales  /leads  /purchase
 *
 *   B 는 이익률 분석표처럼 한 건씩 펼치는 표라 **틀린 것이 아니라 다른 일**이다.
 *   그래서 B 는 그대로 두고, **새로 넣는 것은 전부 A** 로 한다. A 의 뜻은 하나다 —
 *   **「지금 화면에 걸린 필터·검색 결과 그대로」.** 화면이 거른 줄을 그대로 넘긴다.
 *
 *   엑셀 모듈이 일곱 벌(`lib/*Excel.ts`)인데 **줄 만들기·열 너비·파일 이름이 다
 *   따로**였다. 같은 일을 일곱 번 적어 두면 한 벌만 고쳐지고 나머지는 뒤처진다.
 *   그 세 가지를 여기 한곳에 둔다. 기존 일곱 벌은 **건드리지 않았다**(모양이 바뀐다) —
 *   새로 넣는 자리부터 이 길을 쓴다.
 *
 * ── 지키는 약속 ─────────────────────────────────────────────────────────────
 *   ① **날짜·금액은 숫자형**이다. 글자로 내보내면 엑셀에서 더하거나 정렬할 수 없다.
 *      날짜는 날짜 칸(`yyyy-mm-dd` 서식), 금액은 수 칸(`#,##0`)이다.
 *   ② **열은 화면의 열**이다. 보던 표에 없는 칸을 몰래 더하지 않는다.
 *   ③ 머리줄에 **자동 필터**를 건다 — 받은 사람이 바로 거른다.
 *   ④ 파일 이름에 **걸린 조건과 날짜**를 적는다. 적지 않으면 같은 이름이 쌓인다.
 *   ⑤ 줄 만들기(`listRowsAoA`)는 **순수 함수**다 — 하네스가 실제로 돌려 본다.
 *      파일로 쓰는 일만 브라우저에서 한다(`xlsx` 는 동적 import).
 *
 * ⚠ 값이 `null`·`undefined` 면 **빈 칸**이다. `0` 은 0 으로 쓴다(빈 칸이 아니다) —
 *   「금액 0 원」과 「금액을 모름」은 다른 말이다.
 */

/** 칸의 성격 — 엑셀에서 **무엇으로 쓰이나**를 정한다. */
export type ListExcelKind = 'text' | 'num' | 'money' | 'date'

/** 열 하나. `value` 가 줄에서 값을 꺼낸다. */
export type ListExcelColumn<T> = {
  label: string
  value: (row: T) => string | number | null | undefined
  /** 없으면 `'text'`. */
  kind?: ListExcelKind
  /** 글자 수. 없으면 내용으로 어림잡는다. */
  width?: number
}

/** 엑셀 칸에 들어갈 수 있는 것 — 날짜는 `Date` 로 간다(①). */
export type ListExcelCell = string | number | Date | null

/** `yyyy-mm-dd` 를 **그 지역의 그 날** 0 시로. `new Date('…')` 는 UTC 라 하루 밀린다. */
export function toDateCell(v: unknown): Date | null {
  const s = String(v ?? '').slice(0, 10)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

/**
 * `Date` → **엑셀 날짜 일련번호**(1900 틀, 1899-12-30 = 0).
 *
 * ⚠ 이것을 손으로 짓는 까닭이 있다. `xlsx` 의 `cellDates` 에 `Date` 를 그대로 맡기면
 *   한국에서 **46360.000601851854** 가 나온다 — 0.0006 일 = **52 초**다.
 *   그 52 초는 서울의 1899 년 시차(LMT +8:27:52)에서 온다. 서식이 `yyyy-mm-dd` 라
 *   보이는 날은 맞지만, 받은 사람이 「날짜·시간」으로 서식을 바꾸면 `00:00:52` 가
 *   보이고 두 날짜를 빼면 정수가 아니다. 지역 달력의 해·달·날만 써서 **정수**로 짓는다.
 */
export function excelSerial(d: Date): number {
  const utc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((utc - Date.UTC(1899, 11, 30)) / 86400000)
}

/** 수로 쓸 수 있나. 빈 글자·`null` 은 빈 칸이다(0 이 아니다). */
export function toNumCell(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''))
  return Number.isFinite(n) ? n : null
}

/**
 * 머리줄 한 줄 + 줄마다 한 줄. **순수 함수다.**
 *
 * 칸의 성격대로 꼴을 맞춘다 — 날짜는 `Date`, 수·금액은 `number`, 나머지는 글자.
 * 성격이 `num`·`money`·`date` 인데 **읽을 수 없는 값**이면 빈 칸으로 둔다.
 * ⚠ 읽을 수 없는 값을 **글자로 흘려보내지 않는다** — 한 열에 수와 글자가 섞이면
 *   엑셀이 그 열을 글자 열로 보고 정렬·합계가 조용히 어긋난다.
 */
export function listRowsAoA<T>(
  columns: readonly ListExcelColumn<T>[],
  rows: readonly T[],
): ListExcelCell[][] {
  const out: ListExcelCell[][] = [columns.map(c => c.label)]
  for (const row of rows) {
    out.push(columns.map(col => {
      const v = col.value(row)
      switch (col.kind) {
        case 'date': return toDateCell(v)
        case 'num':
        case 'money': return toNumCell(v)
        default: return v === null || v === undefined ? '' : String(v)
      }
    }))
  }
  return out
}

/** 열 너비 — 글자 수로 어림잡는다(한글은 두 칸). `width` 를 준 열은 그 값이다. */
export function listColumnWidths<T>(
  columns: readonly ListExcelColumn<T>[],
  aoa: readonly ListExcelCell[][],
): { wch: number }[] {
  return columns.map((col, c) => {
    if (col.width) return { wch: col.width }
    let w = 8
    for (const r of aoa) {
      const cell = r[c]
      const s = cell instanceof Date ? '2026-12-04' : String(cell ?? '')
      const len = [...s].reduce((n, ch) => n + (/[가-힣]/.test(ch) ? 2 : 1), 0)
      if (len > w) w = len
    }
    return { wch: Math.min(w + 2, 44) }
  })
}

/** 칸 성격 → 엑셀 서식. 글자는 서식을 주지 않는다. */
export const NUM_FORMAT: Readonly<Record<ListExcelKind, string | null>> = {
  text: null,
  num: '0',
  money: '#,##0',
  date: 'yyyy-mm-dd',
}

/**
 * 파일 이름 — `<무엇>_<조건>_<yyyymmdd>.xlsx`.
 *
 * 조건(`note`)은 걸린 필터를 짧게 적은 말이다(「미완료」·「김과장」·「11월」).
 * 없으면 뺀다. 파일 이름에 쓸 수 없는 글자는 밑줄로 바꾼다.
 */
export function listExcelFileName(base: string, todayIso: string, note?: string | null): string {
  const day = String(todayIso ?? '').slice(0, 10).replace(/-/g, '')
  const safe = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_').trim()
  const parts = [safe(base), note ? safe(note) : '', day].filter(Boolean)
  return `${parts.join('_')}.xlsx`
}

/**
 * 파일 하나를 내려받는다. **브라우저에서만** 부른다.
 *
 * 돌려주는 수는 **머리줄을 뺀 줄 수**다 — 부르는 쪽이 「N건 받았습니다」를 적을 수 있게.
 * 줄이 없으면 아무것도 쓰지 않고 0 을 돌려준다(빈 파일을 만들지 않는다).
 */
export async function exportListXlsx<T>(opts: {
  /** 시트 이름 겸 파일 이름의 앞머리. */
  base: string
  columns: readonly ListExcelColumn<T>[]
  /** **화면이 거른 줄 그대로.** */
  rows: readonly T[]
  todayIso: string
  /** 걸린 조건을 짧게. 파일 이름에 들어간다. */
  note?: string | null
  /** 시트 이름을 따로 두고 싶을 때만. */
  sheet?: string
  fileName?: string
}): Promise<number> {
  if (opts.rows.length === 0) return 0
  const aoa = listRowsAoA(opts.columns, opts.rows)
  const XLSX = await import('xlsx')
  // ⚠ `Date` 를 `xlsx` 에 맡기지 않고 **일련번호로 바꿔** 넘긴다(excelSerial 의 주석).
  const flat = aoa.map(r => r.map(c => (c instanceof Date ? excelSerial(c) : c)))
  const ws = XLSX.utils.aoa_to_sheet(flat as unknown[][])

  // 칸 성격대로 서식을 입힌다 — 머리줄(0)은 건너뛴다.
  for (let c = 0; c < opts.columns.length; c++) {
    const z = NUM_FORMAT[opts.columns[c].kind ?? 'text']
    if (!z) continue
    for (let r = 1; r < aoa.length; r++) {
      const ref = XLSX.utils.encode_cell({ r, c })
      const cell = ws[ref] as { t?: string; z?: string } | undefined
      if (cell && cell.t === 'n') cell.z = z
    }
  }

  ws['!cols'] = listColumnWidths(opts.columns, aoa)
  ws['!autofilter'] = {
    ref: `A1:${XLSX.utils.encode_cell({ r: aoa.length - 1, c: opts.columns.length - 1 })}`,
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, (opts.sheet ?? opts.base).slice(0, 31))
  XLSX.writeFile(wb, opts.fileName ?? listExcelFileName(opts.base, opts.todayIso, opts.note))
  return aoa.length - 1
}
