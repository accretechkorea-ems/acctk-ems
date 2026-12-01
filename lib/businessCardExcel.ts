/**
 * 명함 목록을 엑셀로 (2026-11-23).
 *
 * **걸린 조건 그대로** 내보낸다 — 화면에서 본 줄과 파일의 줄이 같아야 한다.
 * 열에는 등록자 이름·팀·사업부를 함께 낸다(요청) — 「누가 모은 명함인가」를 세려면 필요하다.
 *
 * 줄 만들기(cardRowsAoA)는 순수 함수다 — 하네스가 돌린다. 파일로 쓰는 일만 브라우저에서 한다.
 */

import { EXCEL_COLUMNS, ownerIdOf, type BusinessCard } from './businessCard'

/** 머리글 — EXCEL_COLUMNS 의 차례 그대로. */
export const CARD_EXCEL_HEADER: readonly string[] = EXCEL_COLUMNS.map(c => c.label)

/** 등록일은 목록과 같은 **yy-mm-dd**. */
const day = (v: unknown): string => {
  const d = String(v ?? '').slice(0, 10)
  return d.length === 10 ? d.slice(2) : d
}

/**
 * 줄 묶음 — 머리글 한 줄 + 명함마다 한 줄.
 *
 * `owners` 는 engineer_id → 「이름 직급」이다. **소유자 열은 그 표에서 짓는다** — 줄에는
 * 번호만 있고 이름이 없다(등록자는 그때의 이름이 글자로 박혀 있어 그대로 쓴다).
 * 칸이 아직 없는 명함은 담은 사람이 주인이다(ownerIdOf).
 */
export function cardRowsAoA(
  cards: readonly BusinessCard[],
  _todayIso?: string,
  owners?: ReadonlyMap<number, string>,
): (string | number)[][] {
  const out: (string | number)[][] = [[...CARD_EXCEL_HEADER]]
  for (const c of cards) {
    const row: (string | number)[] = []
    for (const col of EXCEL_COLUMNS) {
      if (col.key === 'owner_name') {
        const id = ownerIdOf(c)
        row.push(id == null ? '' : owners?.get(id) ?? String(c.registered_name ?? ''))
        continue
      }
      const v = (c as unknown as Record<string, unknown>)[col.key]
      row.push(col.key === 'registered_at' ? day(v) : String(v ?? ''))
    }
    out.push(row)
  }
  return out
}

/** 열 너비 — 글자 수로 어림잡는다(고객사 엑셀과 같은 방식). */
export function columnWidths(aoa: (string | number)[][]): { wch: number }[] {
  const cols = aoa[0]?.length ?? 0
  const out: { wch: number }[] = []
  for (let c = 0; c < cols; c++) {
    let w = 8
    for (const r of aoa) {
      const s = String(r[c] ?? '')
      // 한글은 두 칸으로 센다.
      const len = [...s].reduce((n, ch) => n + (/[가-힣]/.test(ch) ? 2 : 1), 0)
      if (len > w) w = len
    }
    out.push({ wch: Math.min(w + 2, 44) })
  }
  return out
}

export function cardExcelFileName(today: string): string {
  return `명함목록_${today.slice(0, 10).replace(/-/g, '')}.xlsx`
}

/**
 * 파일 하나를 내려받는다. 브라우저에서만 부른다(동적 import).
 *
 * 내려받는다 — **화면에 걸린 조건 그대로**다. 받은 `cards` 가 곧 보고 있던 줄이고
 * (쪽 나눔이 없다 — 목록은 한 번에 다 읽어 화면에서 거른다), 파일 이름에도 그 조건을
 * 적는다. 적지 않으면 받아 둔 파일 셋이 똑같은 이름으로 쌓인다.
 */
export async function exportCardXlsx(
  cards: readonly BusinessCard[],
  todayIso: string,
  opts?: { owners?: ReadonlyMap<number, string>; fileName?: string },
): Promise<number> {
  const aoa = cardRowsAoA(cards, todayIso, opts?.owners)
  const XLSX = await import('xlsx')
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = columnWidths(aoa)
  const last = XLSX.utils.encode_cell({ r: aoa.length - 1, c: CARD_EXCEL_HEADER.length - 1 })
  ws['!autofilter'] = { ref: `A1:${last}` }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '명함')
  XLSX.writeFile(wb, opts?.fileName ?? cardExcelFileName(todayIso))
  return aoa.length - 1
}
