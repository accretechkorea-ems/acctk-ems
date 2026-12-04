/**
 * **좁은 자리의 금액 축약 한 곳** (2026-12-04, Kevin 결정).
 *
 * ── 규칙 ──────────────────────────────────────────────────────────────────
 *
 *     1억 이상    「13.3억」   소수 한 자리(정수면 소수를 떼고 「2억」)
 *     1만 이상    「2,450만」  만 단위 정수 + 쉼표
 *     그 미만      「3,000」    원 단위 쉼표
 *     0            「0」
 *     없음(null)   「-」
 *     음수         부호를 앞에 — 「-13.3억」
 *
 *   **단위 글자 「원」도, 「₩」도 붙이지 않는다.** 금액임은 자리(라벨·축 이름)가
 *   말한다. 붙이면 좁은 칸에서 두 글자를 그냥 버린다.
 *
 * ── 전에는 넷이 따로 있었다 ───────────────────────────────────────────────
 *
 *     components/customer/opportunity.ts  compactKRW  「₩1.5억」「₩8천만」「₩500만」
 *     components/sales/salesChart.tsx     numM        「₩7.5억」「₩8천만」「₩8백만」
 *     app/repair/dashboard/page.tsx       (지역)      「7.5억원」「750만원」
 *     components/dashboard/LostGateModal  (지역)      「750만」(늘 만 단위)
 *
 *   같은 2,450만 원이 화면마다 「₩2,450만」·「₩2백만」·「2,450만원」으로 달리 섰다.
 *   「천만」·「백만」 자리는 아예 여기 없다 — 세 단위(억·만·원)면 규모가 읽힌다.
 *
 * ── ⚠ 판단 필요 — 축약이 **둘** 남는다 ───────────────────────────────────
 *   `lib/forecastBoard.ts` 의 `krwShort` 는 같은 돈을 「13억 3,000만」으로 적는다.
 *   **일이 다르다**:
 *
 *     이 함수      좁은 자리 — 차트 축·막대 라벨·작은 타일. 규모만 보면 된다.
 *     krwShort    규모를 **정확히** 보여야 하는 자리 — 포캐스트 판·카드·열 머리.
 *                 「1.3억」이 1억 3,000만과 1억 2,500만을 같게 보이게 하는 것을
 *                 피한 결정이다(lib/forecastBoard.ts 머리말 · 2026-11-27).
 *
 *   둘을 **한 쪽으로 더 줄일지는 결정이 필요하다.** 짧은 쪽으로 모으면 포캐스트 판이
 *   자릿수를 잃고, 긴 쪽으로 모으면 차트 막대 라벨이 서로 겹친다(11px · 칸 폭 ~60px).
 *   그래서 이 밤에는 **넷을 하나로 줄이는 것까지** 했다.
 *
 * 순수 함수다 — 화면도 DB 도 모른다(scripts/money-format-check.js 가 그대로 돌린다).
 */

/** 쉼표를 찍은 정수. */
const comma = (n: number): string => n.toLocaleString('ko-KR')

/** 소수 한 자리 — 정수면 소수를 뗀다(「2.0억」이 아니라 「2억」). */
const one = (v: number): string => (v % 1 === 0 ? String(v) : v.toFixed(1))

/**
 * 좁은 자리에 적는 금액. **단위 글자를 붙이지 않는다**(위 머리말의 규칙).
 *
 * ⚠ 0 은 「-」가 아니라 **「0」** 이다. 차트의 0 눈금이 「-」로 서면 축이 깨진다.
 *   「없다」와 「0 이다」는 다른 말이고, 모르는 것만 「-」다.
 */
export function formatMoneyShort(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return '-'
  const v = Math.round(Number(n))
  const sign = v < 0 ? '-' : ''
  const abs = Math.abs(v)
  if (abs === 0) return '0'
  // 만 단위로 반올림한 값이 1만 만(= 1억)을 넘으면 **억으로 올려** 적는다.
  //   99,999,999 는 「10,000만」이 아니라 「1억」이다.
  const man = Math.round(abs / 1e4)
  if (abs >= 1e8 || man >= 1e4) return `${sign}${one(Math.round((abs / 1e8) * 10) / 10)}억`
  if (abs >= 1e4) return `${sign}${comma(man)}만`
  return `${sign}${comma(abs)}`
}

/** 호버·툴팁에 적는 **전체 자릿수**. 여기서만 「₩」를 쓴다 — 돈임을 못 알아볼 자리라서다. */
export const formatMoneyFull = (n: number | null | undefined): string =>
  n == null || !Number.isFinite(Number(n)) ? '-' : `₩${comma(Math.round(Number(n)))}`
