// 모달 바닥줄이 **정말 그려지는가** — 조각을 render 해서 본다 (2026-11-28, 야간5 1-1).
//
//   node scripts/modal-footer-render-check.js
//
// ── 왜 또 만드나 ───────────────────────────────────────────────────────────
//   scripts/modal-footer-check.js 는 **판정 한 줄**(isSlots)을 떼어 돌린다. 그것만으로는
//   「그 판정을 지나 실제로 버튼이 DOM 에 들어갔는가」를 보지 못한다. 2026-11-27~28 사이에
//   바닥줄이 통째로 비어 있던 동안에도 그 파일은 없었고, 있었더라도 판정만 봤다면
//   같은 실수를 또 놓쳤을 것이다.
//
//   이 대본은 **ModalCard 를 react-dom/server 로 실제로 그린다.** 바닥줄을 주는 네 가지
//   모양을 모두 넣어 보고, 그려진 HTML 안에 버튼 글자와 높이(34)가 있는지 센다.
//
// ── 화면 55곳을 다 열지 않는 까닭 ─────────────────────────────────────────
//   모달마다 열리는 길이 다르고(권한·자료·여러 단계) 열려면 운영 자료가 필요하다.
//   대신 **부르는 쪽이 넘기는 모양**을 전수로 모아, 그 모양마다 ModalCard 가 버튼을
//   그리는지 본다 — 모양이 네 가지뿐이라 이쪽이 더 촘촘하다.
//
// 지키는 약속
//   ① 조각(<>…</>) · 요소 하나 · 배열 · 슬롯({left,right}) 네 모양 모두 **버튼이 그려진다**.
//   ② 바닥줄 버튼 높이는 34(MODAL_BTN_H)이고 공용 버튼 스타일이 그 값을 쓴다.
//   ③ 확인 창(ConfirmDialog)도 같은 길을 지난다.
//   ④ 부르는 쪽이 넘기는 모양이 **그 넷 밖**이 아니다.
//   ⑤ 바닥줄을 주지 않으면 바닥줄 자체를 그리지 않는다(빈 띠가 남지 않게).
//
// 키도 서버도 없이 돈다.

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
        // 새 JSX 런타임으로 옮긴다 — 화면 파일은 React 를 import 하지 않는다(Next 기본).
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

const React = load(path.join(ROOT, 'node_modules/react'))
const { renderToStaticMarkup } = load(path.join(ROOT, 'node_modules/react-dom/server'))
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')

const MC = load(path.join(ROOT, 'components/common/ModalCard.tsx'))
const ModalCard = MC.default

const fails = []
let total = 0
const ok = (name, got, want = true) => {
  total += 1
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
  if (!same) fails.push(name)
}

const h = React.createElement
/** 바닥줄에 들어갈 버튼 한 벌 — 글자로 찾을 수 있게 또렷한 이름을 쓴다. */
const cancelBtn = h('button', { key: 'c', type: 'button', style: { height: MC.MODAL_BTN_H } }, '취소')
const saveBtn = h('button', { key: 's', type: 'button', style: { height: MC.MODAL_BTN_H } }, '저장')
const deleteBtn = h('button', { key: 'd', type: 'button', style: { height: MC.MODAL_BTN_H } }, '삭제')

const draw = footer => renderToStaticMarkup(
  h(ModalCard, { title: '시험', footer, closeX: false }, h('div', null, '본문')),
)

console.log('── ① 네 모양 모두 버튼이 그려진다 ──')
const shapes = [
  ['조각 <>…</>', h(React.Fragment, null, cancelBtn, saveBtn), ['취소', '저장']],
  ['요소 하나', saveBtn, ['저장']],
  ['배열', [cancelBtn, saveBtn], ['취소', '저장']],
  ['슬롯 {left,right}', { left: deleteBtn, right: h(React.Fragment, null, cancelBtn, saveBtn) }, ['삭제', '취소', '저장']],
  ['슬롯 — 오른쪽만', { right: saveBtn }, ['저장']],
]
for (const [name, footer, words] of shapes) {
  const html = draw(footer)
  ok(`${name} — 버튼 글자가 다 있다`, words.every(w => html.includes(`>${w}</button>`)))
  ok(`${name} — 바닥줄 칸이 있다`, /padding:14px 22px 18px/.test(html.replace(/\s/g, ' ')) || html.includes('padding:14px'))
}

console.log('── ② 높이 34 ──')
ok('MODAL_BTN_H 가 34', MC.MODAL_BTN_H, 34)
ok('버튼 사이 간격 8', MC.MODAL_BTN_GAP, 8)
for (const [key, maker] of [['회색', MC.modalGhostButton], ['주 버튼', MC.modalPrimaryButton], ['위험', MC.modalDangerButton]]) {
  if (typeof maker !== 'function' && typeof maker !== 'object') { ok(`${key} 버튼 스타일이 있다`, false); continue }
  const st = typeof maker === 'function' ? maker() : maker
  ok(`${key} 버튼 높이가 34`, st.height, MC.MODAL_BTN_H)
}

console.log('── ③ 바닥줄을 안 주면 그리지 않는다 ──')
const bare = renderToStaticMarkup(h(ModalCard, { title: '시험', closeX: false }, h('div', null, '본문')))
ok('빈 바닥 띠가 남지 않는다', /padding:14px/.test(bare), false)

console.log('── ④ 확인 창도 같은 길 ──')
const CONFIRM = read('components/common/ConfirmDialog.tsx')
ok('확인 창이 ModalCard 를 쓴다', /<ModalCard/.test(CONFIRM))
ok('확인 창도 바닥줄을 넘긴다', /footer=\{/.test(CONFIRM))

console.log('── ⑤ 부르는 쪽의 모양이 넷 밖이 아니다 ──')
const walk = (dir, out = []) => {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const full = path.join(dir, name)
    if (fs.statSync(full).isDirectory()) walk(full, out)
    else if (name.endsWith('.tsx')) out.push(full)
  }
  return out
}
const files = [...walk(path.join(ROOT, 'app')), ...walk(path.join(ROOT, 'components'))]
const sites = []
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8')
  const rel = path.relative(ROOT, f).replace(/\\/g, '/')
  if (rel === 'components/common/ModalCard.tsx') continue
  src.split(/\r?\n/).forEach((line, i) => {
    const m = /footer=\{(.)/.exec(line)
    if (m) sites.push({ rel, line: i + 1, head: m[1] })
  })
}
// 받는 모양: `<`(조각·요소) · `{`(슬롯) · `(`·영문자(식 — 그 안에서 위 둘로 간다)
const bad = sites.filter(s => !/[<{(a-zA-Z]/.test(s.head))
ok('모양이 넷 밖인 자리가 없다', bad.map(s => `${s.rel}:${s.line}`), [])
ok('바닥줄을 주는 자리가 쉰 곳을 넘는다', sites.length > 50, true)
console.log(`     (지금 ${sites.length}곳 · 파일 ${new Set(sites.map(s => s.rel)).size}개)`)

console.log('\n── 영업 활동 수정 창 — 바닥줄 셋 ──')
/**
 * 2026-11-30 — 그 창에 **삭제**가 생겼다(왼쪽 끝). 조각 하나였던 바닥줄을 슬롯 둘로
 * 바꿨으니, **셋이 다 그려지는지** 여기서 한 번 본다.
 *   왼쪽  삭제(빨강·되돌릴 수 없는 일)   오른쪽  취소 · 저장
 * 삭제는 `canDelete` 일 때만 선다 — 꺼져 있으면 왼쪽 자리는 비고 나머지 둘은 그대로다.
 */
/**
 * **덮개를 대역으로 갈아 끼운다** — ModalOverlay 는 `createPortal` 이고 마운트 전에는
 * null 을 돌려준다(components/common/ModalOverlay.tsx). node 에서 한 번 그리면 빈 글자가
 * 나와 아무것도 못 본다. 여기서 보려는 것은 덮개가 아니라 **바닥줄**이다.
 * ModalCard 가 덮개에서 「닫는 길」을 받아 가므로 그 모양도 갖춘다.
 */
const OVERLAY = require.resolve(path.join(ROOT, 'components/common/ModalOverlay.tsx'))
require.cache[OVERLAY] = {
  id: OVERLAY, filename: OVERLAY, loaded: true, exports: {
    __esModule: true,
    default: ({ children }) => h('div', { 'data-overlay': '대역' }, children),
    useRequestClose: () => null,
  },
}
const ACT = load(path.join(ROOT, 'components/customer/modals/SalesActivityModal.tsx'))
const drawAct = (canDelete) => renderToStaticMarkup(h(ACT.default, {
  isOpen: true, activity: null, contacts: [], opportunities: [], isSaving: false, canDelete,
  onClose: () => {}, onSave: () => {}, onDelete: () => {},
}))
const actOn = drawAct(true)
ok('삭제가 그려진다', actOn.includes('>삭제</button>'))
ok('취소·저장도 함께 그려진다', actOn.includes('>취소</button>') && actOn.includes('저장'))
ok('지울 수 없으면 삭제만 빠진다', (() => { const off = drawAct(false); return !off.includes('>삭제</button>') && off.includes('>취소</button>') })())

if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 모달 바닥줄이 정말 그려진다(검사 ${total}개 · 실패 0)`)
