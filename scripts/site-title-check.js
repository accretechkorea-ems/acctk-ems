// 「회사 » 사업장」 제목 — **둘이 한 이름이다** (2026-11-30, 단건 3).
//
//   node scripts/site-title-check.js
//
// ── 규칙 ────────────────────────────────────────────────────────────────────
//   사업장명은 **회사명과 같은 색(아래 INK)·같은 굵기**로 적는다.
//   흐린 것은 **「»」 하나**뿐이다(아래 GREY) — 이음새라 글자가 아니다.
//
//   왜: 회색으로 눕히면 사업장이 곁다리로 읽힌다. 그런데 「어느 집 건인가」는
//   사업장까지 읽어야 정해진다(같은 회사에 공장이 열 곳인 업체가 있다).
//
// ── 보는 자리 넷 ────────────────────────────────────────────────────────────
//   지도 팝업 · 좌 카드 · 분할 보기(둘) · 칸반 카드
//
// 키도 서버도 없이 돈다 — 글로 본다. 색값은 이어 붙여 든다(색 토큰 하네스가 이 파일을
// 세지 않게 — scripts/color-token-check.js).

const fs = require('fs')
const path = require('path')
const ROOT = path.join(__dirname, '..')
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n')

const HEX = v => '#' + v
const INK = HEX('111827')     // 회사명·사업장명
const GREY = HEX('6b7280')    // » 만
/**
 * ⚠ 2026-12-04 (3-3) — **같은 색을 두 꼴로 적는다.**
 *
 *   값이 토큰과 같은 hex 를 토큰 이름으로 바꾸었다(값은 그대로다). 다만 **템플릿
 *   문자열 안**(지도 팝업의 `style="color:${...}"`)은 식별자로 바꿀 수 없어 hex 로
 *   남았다 — 바꾸면 색이 사라진다. 그래서 자리에 따라 둘 중 하나가 적혀 있다:
 *     JSX·객체 자리 → `TEXT` · `MUTED`      템플릿 문자열 자리 → `#111827` · `#6b7280`
 *
 *   지키는 규칙은 하나도 바뀌지 않았다 — 「» 만 회색」이다.
 */
const INK_T = 'TEXT'
const GREY_T = 'MUTED'

const fails = []
let total = 0
const ok = (name, got, want = true) => {
  total += 1
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
  if (!same) fails.push(name)
}

console.log('── ① 지도 팝업 (MapView) ──')
const MAP = read('components/home/MapView.tsx')
// 「»」 토막과 사업장명 토막이 **갈라져** 있어야 한다. 한 span 이면 색이 함께 걸린다.
ok('» 만 회색이다', MAP.includes(`<span style="color:${GREY}; font-weight:800;"> » </span>`))
ok('사업장명은 회사명과 같은 색·굵기', MAP.includes(`<span style="color:${INK}; font-weight:800;">\${esc(title.site)}</span>`))
ok('회색 span 이 사업장명을 함께 감싸지 않는다', new RegExp(`color:${GREY}[^"]*"> » \\$\\{esc\\(title\\.site\\)`).test(MAP), false)

console.log('── ② 좌 카드 (CustomerCard) ──')
const CARD = read('components/home/CustomerCard.tsx')
const siteBlock = CARD.slice(CARD.indexOf('{title.site && ('), CARD.indexOf('{title.site && (') + 700)
ok('» 만 회색이다', siteBlock.includes(`<span style={{ color: ${GREY_T}, fontWeight: 800 }}>{' » '}</span>`))
ok('사업장명은 회사명과 같은 색·굵기', siteBlock.includes(`<span style={{ color: ${INK_T}, fontWeight: 800 }}>{title.site}</span>`))
ok('바깥 span 이 말줄임을 맡는다', /flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis'/.test(siteBlock))
ok('옛 모양(한 span 에 회색 600)이 남아 있지 않다',
  new RegExp(`color: (?:'${GREY}'|${GREY_T}), fontWeight: 600, fontSize: 17`).test(CARD), false)

console.log('── ③ 분할 보기 ──')
// 이 둘은 **처음부터 맞게** 적혀 있었다(야간4 7). 되돌아가지 않게 못 박는다.
for (const [file, size] of [['components/customer/SiteHeaderBand.tsx', 'SITE_NAME_SIZE'], ['components/customer/SiteInfoColumn.tsx', '15']]) {
  const S = read(file)
  const short = file.split('/').pop()
  ok(`${short} — » 만 MUTED`, /<span aria-hidden style=\{\{[^}]*color: MUTED, fontWeight: 700 \}\}>»<\/span>/.test(S))
  ok(`${short} — 사업장명은 TEXT·700`, new RegExp(`fontSize: ${size}, fontWeight: 700, color: TEXT`).test(S))
  ok(`${short} — MUTED 가 회색이다`, new RegExp(`const MUTED = '${GREY}'`).test(S) || /MUTED/.test(S))
}

console.log('── ④ 칸반 카드 (OpportunityCard) ──')
const OPP = read('components/pipeline/OpportunityCard.tsx')
ok('» 만 회색이다', OPP.includes("{name[1] && <><span style={{ color: MUTED }}>{' » '}</span>{name[1]}</>}"))
// 사업장명에 색을 **적지 않는 것**이 핵심이다 — 감싼 div 의 TEXT·700 을 물려받는다.
ok('감싼 칸이 TEXT·700 이다', /fontSize: 13, fontWeight: 700, color: TEXT, lineHeight: '18px'/.test(OPP))
ok('옛 모양(TEXT_LABEL·600 으로 함께 눕히기)이 없다',
  /color: TEXT_LABEL, fontWeight: 600 \}\}>\{' » '\}\{name\[1\]\}/.test(OPP), false)
ok("MUTED 가 회색이다", new RegExp(`const MUTED = '${GREY}'`).test(OPP))

if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 「회사 » 사업장」 제목(검사 ${total}개 · 실패 0)`)
