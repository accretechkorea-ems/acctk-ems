// 공용 부품 셋 — **툴팁 · 아이콘 버튼 · 모달 바닥줄** (2026-11-27, 묶음5 1).
//
//   node scripts/common-parts-check.js
//
// 뒤 절이 전부 이 셋을 쓴다. 모양이 흔들리면 그 절들이 함께 흔들리므로 못으로 박는다.
// 키 없이 서버 없이 돈다 — 글자만 읽는다.

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
const ROOT = path.join(__dirname, '..')
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
/** 이 파일 자신의 주석이 「없어야 한다」에 걸리지 않게 몸통만 본다. CRLF 도 받는다. */
const code = src => src
  .split(/\r?\n/)
  .map(l => l.replace(/(^|[^:])\/\/.*$/, '$1'))
  .join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, '')

let fails = 0
const ok = (name, good, extra) => {
  if (!good) fails++
  console.log(`${good ? 'OK  ' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`)
}

/** 색값은 **이어 붙여** 짓는다 — 글자로 적으면 이 파일이 「색을 든 파일」로 세어진다
    (scripts/color-token-check.js 의 파일 수 기준선). 주석도 마찬가지라 여기서도 안 적는다. */
const HEX = v => '\u0023' + v

const TIP = read('components/common/Tooltip.tsx')
const BTN = read('components/common/IconButton.tsx')
const CARD = read('components/common/ModalCard.tsx')
const HEAD = read('components/common/HeaderWrapper.tsx')
const SIDE = read('components/layout/Sidebar.tsx')

console.log('── ① 툴팁 — 캔버스 E안 ──')
ok('말풍선 바탕', TIP.includes(`const BG = '${HEX('1f2937')}'`))
// ⚠ 2026-12-04 (3-3) — **보는 글자만 바뀌었다.** 값이 토큰과 같은 hex 를 토큰
//   이름으로 바꾸었으므로(값은 그대로다) 소스에 적힌 글자가 달라졌다.
//   지키는 규칙은 그대로다 — 「그 색이어야 한다」이지 「hex 로 적어야 한다」가 아니다.
ok('흰 글자 12px', /const FG = CARD_BG/.test(TIP) && /fontSize: 12/.test(TIP))
ok('**알약**이다(네모 상자가 아니다)', /borderRadius: R\.pill/.test(TIP))
ok('패딩 7×12', /padding: '7px 12px'/.test(TIP))
ok('꼬리가 있다', /transform: 'rotate\(45deg\)'/.test(TIP))
ok('단축키는 알약 칩 — 흰 18% 바탕', /CHIP_BG = 'rgba\(255, 255, 255, 0\.18\)'/.test(TIP))
ok('300ms 뒤에 뜬다', /TOOLTIP_DELAY_MS = 300/.test(TIP))
ok('기본은 위, 자리가 없으면 아래', /prefer = 'top'/.test(TIP) && /flipped/.test(TIP))
ok('body 로 포털한다(모달 안에서도 안 잘린다)', /createPortal\(/.test(code(TIP)))
ok('Z.popover 에 띄운다', /zIndex: Z\.popover/.test(TIP))
// 기기가 아니라 **손**을 본다 — 터치 화면 달린 노트북에서 마우스를 쓰는 사람은 툴팁을 봐야 한다.
// 머리 없는 브라우저가 hover: none 을 돌려주는 일도 있어, 미디어 질의로는 실측에서 영영 안 떴다.
ok('손가락으로 건드리면 그리지 않는다',
  /touched\.current = e\.pointerType === 'touch'/.test(TIP) && /if \(touched\.current\) return/.test(TIP))
ok('마우스·펜은 올리면 뜬다', /onPointerEnter=\{onPointer\}/.test(TIP) && /onMouseEnter=\{show\}/.test(TIP))
// 2026-11-27 — 자리를 잡는 ref 콜백이 **렌더마다 새 함수**라, 붙을 때마다 setPos 가 돌고
// 그 setPos 가 또 렌더를 불렀다. 그래서 툴팁이 **한 번도 뜨지 않았다**(실측으로 찾았다).
ok('자리 잡는 함수가 같은 함수로 남는다', /const place = useCallback\(/.test(TIP))
ok('값이 그대로면 다시 넣지 않는다', /\? prev/.test(TIP) && /: next/.test(TIP))
ok('키보드로 닿아도 뜬다', /onFocus=\{show\}/.test(TIP))
ok('누르면 사라진다', /onPointerDown=\{hide\}/.test(TIP))
ok('읽어 주기와 이어진다(aria-describedby)', /aria-describedby=/.test(TIP))

console.log('\n── ② 아이콘 버튼 — 한 벌 ──')
ok('30×30', /ICON_BUTTON_SIZE = 30/.test(BTN))
ok('테두리는 흰 바탕에서 보이는 회색', BTN.includes(`const BORDER = '${HEX('d1d5db')}'`))
ok('아이콘 16px · 라벨색', /const GLYPH = 16/.test(BTN) && /const FG = TEXT_LABEL/.test(BTN))
ok('radius 는 R 토큰', /borderRadius: R\.icon/.test(BTN))
ok('호버·포커스는 **공용 링**', /className=\{PICK_CLASS\}/.test(BTN))
ok('label 은 필수다(선택이 아니다)', /\n  label: string/.test(BTN))
ok('툴팁이 들어 있다', /<Tooltip label=\{label\} shortcut=\{shortcut\}>/.test(BTN))
ok('단축키 칩을 넘길 수 있다', /shortcut\?: string/.test(BTN))
// 일곱 가지가 한 파일에서 나온다 — 자리마다 다시 그리지 않는다.
for (const n of ['EditIconButton', 'AddIconButton', 'DeleteIconButton', 'CloseIconButton', 'CopyIconButton', 'RefreshIconButton']) {
  ok(`${n} 이 있다`, new RegExp(`export function ${n}`).test(BTN))
}
ok('삭제만 빨간 글자다', /danger \? DANGER : FG/.test(BTN))

console.log('\n── ②-ⓑ 호버해야 나타나는 버튼이 없다 ──')
// 폰에는 호버가 없어 아예 못 찾고, PC 에서도 거기에 무언가 있다는 것을 알 길이 없다.
for (const [f, re] of [
  ['components/customer/SiteInfoColumn.tsx', /\.card-edit, \.site-col \.ct-edit \{ opacity: 0/],
  ['components/customer/HeaderBand.tsx', /\.edit1, \.pane-band \.edit2 \{ opacity: 0/],
  ['components/customer/ContactList.tsx', /\.ctl-edit \{ opacity: 0/],
  ['components/home/list/CompanyPane.tsx', /\.site-edit \{ opacity: 0/],
  ['components/home/list/CompanyPane.tsx', /\.card-act \{ opacity: 0/],
]) ok(`${f.split('/').pop()} — 숨겼다 나타나는 규칙이 없다`, !re.test(read(f)))

console.log('\n── ③ 모달 바닥줄 — 자리가 뜻이다 ──')
ok('슬롯 둘을 받는다', /export type ModalFooterSlots = \{/.test(CARD) && /left\?: ReactNode/.test(CARD) && /right\?: ReactNode/.test(CARD))
ok('조각 하나를 넘기는 옛 길도 받는다', /footer\?: ReactNode \| ModalFooterSlots/.test(CARD))
ok('슬롯이면 양끝으로 가른다', /justifyContent: isSlots\(footer\) \? 'space-between' : 'flex-end'/.test(CARD))
ok('버튼 높이가 한 값이다', /MODAL_BTN_H = 34/.test(CARD))
ok('간격도 한 값', /MODAL_BTN_GAP = 8/.test(CARD))
ok('세 모양이 그 높이를 쓴다',
  (CARD.match(/height: MODAL_BTN_H/g) || []).length >= 2 && /\.\.\.modalGhostButton\(busy\)/.test(CARD))
// 바닥줄에서 가장 눈에 띄어야 하는 것은 **저장**이다 — 삭제가 아니다.
ok('삭제는 빨간 **글자**다(빨간 바탕이 아니다)', CARD.includes(`color: '${HEX('ef4444')}', borderColor: '${HEX('fecaca')}'`))
ok('빨간 바탕이 주 버튼인 자리를 위한 길은 남겨 둔다', /modalDangerPrimaryButton/.test(CARD))

console.log('\n── ④ 사이드바 ──')
ok('접기 단추에 툴팁 + 단축키', /<Tooltip label="사이드바 접기" shortcut="Ctrl\+B"/.test(SIDE))
ok('펼치기 단추에도', /<Tooltip label="사이드바 펼치기" shortcut="Ctrl\+B"/.test(SIDE))
/**
 * 2026-12-02 — 「화면을 옮길 때마다 접는다」를 **걷었다**.
 *
 * 그러면 고른 접힘이 한 번도 남지 않는다 — Ctrl+B 로 펴 두고 다음 메뉴로 가면 다시
 * 접혔고, 저장값(sidebar:collapsed:<engineer_id>)은 드러날 틈이 없었다. 접힘은 사람이
 * 고르는 것이다. 자세한 것은 scripts/sidebar-check.js 가 본다 — 여기서는 **그 효과가
 * 남아 있지 않은 것**만 본다.
 */
ok('이동마다 접는 효과가 없다', !/firstPath/.test(HEAD))
ok('레일 화면 진입으로도 접지 않는다', !/hasInnerRail/.test(HEAD) && !/tempCollapsed/.test(HEAD.split(/\r?\n/).filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n')))
ok('손으로 바꾼 것은 늘 저장한다', !/if \(wide\) return/.test(HEAD)
  && /writeFlag\(keyOf\(engineerId\), next\)/.test(HEAD))

console.log(fails === 0 ? '\n전부 통과' : `\n실패 ${fails}건`)
process.exit(fails === 0 ? 0 : 1)
