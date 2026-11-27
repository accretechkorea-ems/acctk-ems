// 폰 시트가 **키보드를 피하는가** (2026-11-28, 야간5 2-1).
//
//   node scripts/sheet-viewport-check.js
//
// 지키는 약속
//   ① 키보드가 없으면 **종전 그대로** — 바닥에 붙고(bottom 0) 높이는 화면의 70%.
//   ② 키보드가 뜨면 **가린 높이만큼 띄운다**.
//   ③ 키보드가 떠도 **검색칸 + 목록 세 줄**(72 + 44×3 = 204)은 남긴다.
//   ④ 그만큼도 남길 수 없을 만큼 좁으면 **있는 만큼** 쓴다(음수로 가지 않는다).
//   ⑤ 시각 뷰포트가 위로 밀린 양(offsetTop)도 함께 뺀다.
//   ⑥ 화면이 이벤트를 **걸고 푼다**(resize·scroll·orientationchange).
//
// 키도 서버도 없이 돈다 — 순수 함수를 그대로 돌린다.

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

const V = load(path.join(ROOT, 'lib/sheetViewport.ts'))
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')

const fails = []
let total = 0
const ok = (name, got, want = true) => {
  total += 1
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
  if (!same) fails.push(name)
}

const 꼭보여야 = V.SHEET_HEAD_H + V.SHEET_ROW_H * V.SHEET_MIN_ROWS

console.log('── ① 키보드가 없을 때 ──')
ok('390×844 — 바닥에 붙는다',
  V.sheetBox({ layoutHeight: 844, vvHeight: 844, vvOffsetTop: 0 }),
  { bottom: 0, maxHeight: Math.min(Math.round(844 * 0.7), 844 - 12), keyboardInset: 0 })
ok('visualViewport 가 없는 브라우저도 같다',
  V.sheetBox({ layoutHeight: 760, vvHeight: 760, vvOffsetTop: 0 }).bottom, 0)
// 주소창이 접히는 순간 레이아웃이 시각보다 **작아** 보일 때가 있다 — 음수로 가지 않는다.
ok('가린 높이가 음수면 0', V.keyboardInsetOf({ layoutHeight: 800, vvHeight: 844, vvOffsetTop: 0 }), 0)

console.log('── ② 키보드 300px ──')
const kb = V.sheetBox({ layoutHeight: 844, vvHeight: 544, vvOffsetTop: 0 })
ok('가린 높이 300 만큼 띄운다', kb.bottom, 300)
ok('높이가 보이는 영역 안이다', kb.maxHeight <= 544 - V.SHEET_TOP_GAP, true)
ok('검색칸 + 세 줄은 남는다', kb.maxHeight >= 꼭보여야, true)
// 시트 위끝이 화면 위로 솟지 않는다 — 띄운 높이 + 시트 높이 ≤ 레이아웃 높이.
ok('시트가 화면 밖으로 솟지 않는다', kb.bottom + kb.maxHeight <= 844, true)

console.log('── ③ 시각 뷰포트가 위로 밀렸을 때 ──')
const pushed = V.sheetBox({ layoutHeight: 844, vvHeight: 544, vvOffsetTop: 80 })
ok('offsetTop 도 함께 뺀다', pushed.bottom, 220)
ok('그래도 화면 안이다', pushed.bottom + pushed.maxHeight <= 844, true)

console.log('── ④ 아주 좁을 때 ──')
// 작은 기기에서 키보드가 크면 세 줄도 못 남긴다 — 있는 만큼 쓰고 음수로 가지 않는다.
const tiny = V.sheetBox({ layoutHeight: 568, vvHeight: 200, vvOffsetTop: 0 })
ok('있는 만큼만 쓴다', tiny.maxHeight, 200 - V.SHEET_TOP_GAP)
ok('음수가 아니다', tiny.maxHeight >= 0, true)
ok('그래도 띄우기는 한다', tiny.bottom, 368)

console.log('── ⑤ 값 넷 ──')
ok('머리 높이 72', V.SHEET_HEAD_H, 72)
ok('줄 높이 44', V.SHEET_ROW_H, 44)
ok('꼭 보여야 하는 줄 3', V.SHEET_MIN_ROWS, 3)
ok('위 숨구멍 12', V.SHEET_TOP_GAP, 12)

console.log('── ⑥ 화면이 쓰는 법 ──')
const SS = read('components/common/SearchSelect.tsx')
ok('시트가 그 함수를 쓴다', /const box = useSheetBox\(true\)/.test(SS))
ok('가린 만큼 띄운다', /bottom: box\.keyboardInset,/.test(SS))
ok('높이를 보이는 영역 안으로 자른다', /maxHeight: box\.maxHeight > 0 \? box\.maxHeight : '70dvh'/.test(SS))
ok('resize·scroll 을 건다', /vv\?\.addEventListener\('resize', measure\)/.test(SS) && /vv\?\.addEventListener\('scroll', measure\)/.test(SS))
ok('**푼다**', /vv\?\.removeEventListener\('resize', measure\)/.test(SS) && /vv\?\.removeEventListener\('scroll', measure\)/.test(SS))
ok('화면 돌리기도 본다', /orientationchange/.test(SS))
// 키보드가 뜨는 동안 resize 가 수십 번 온다 — 같은 값이면 다시 그리지 않는다.
ok('같은 값이면 다시 그리지 않는다', /prev\.bottom === next\.bottom && prev\.maxHeight === next\.maxHeight \? prev : next/.test(SS))
ok('키보드가 떠 있으면 홈 인디케이터 여백을 두지 않는다',
  /paddingBottom: box\.keyboardInset > 0 \? 0 : 'env\(safe-area-inset-bottom, 0px\)'/.test(SS))
ok('검색칸 글자는 16px 그대로(iOS 확대 막기)', /fontSize: 16, color: TEXT, background: CARD_BG/.test(SS))

if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 폰 시트가 키보드를 피한다(검사 ${total}개 · 실패 0)`)
