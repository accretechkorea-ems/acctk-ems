// 공용 부품이 **정말 무언가를 그리는가** (2026-11-28, 야간5 1-2).
//
//   node scripts/shared-parts-render-check.js
//
// ── 왜 ─────────────────────────────────────────────────────────────────────
//   묶음5 1 에서 공용 부품 넷(툴팁·아이콘 버튼·모달 바닥줄·사이드바)을 한 벌로 묶었다.
//   그 가운데 **둘이 조용히 아무것도 그리지 않았다**:
//     · 툴팁 — 한 번도 뜨지 않았다(묶음5 1 고침에서 캡처로 찾았다).
//     · 모달 바닥줄 — 버튼이 전부 사라졌다(야간4 에서 캡처로 찾았다. 55개 파일).
//   둘 다 **글자 검사로는 멀쩡해 보였다**. 그릴 때만 드러난다.
//
//   그래서 공용 부품은 **react-dom/server 로 그려 보고** 결과가 비어 있지 않은지 센다.
//   「무엇이 보이는가」까지는 못 보지만, **아무것도 안 보이는 일**은 여기서 걸린다.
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
        // 화면 파일은 React 를 import 하지 않는다(Next 기본) — 새 JSX 런타임으로 옮긴다.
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
const h = React.createElement

const fails = []
let total = 0
const ok = (name, got, want = true) => {
  total += 1
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
  if (!same) fails.push(name)
}
/** 그려 본다. 터지면 그 자체가 실패다(빈 글자를 돌려준다). */
const draw = (el) => {
  try { return renderToStaticMarkup(el) } catch (e) { return `__오류__ ${String(e).slice(0, 120)}` }
}

console.log('── ① 아이콘 버튼 한 벌 ──')
const IB = load(path.join(ROOT, 'components/common/IconButton.tsx'))
for (const key of ['EditIconButton', 'AddIconButton', 'DeleteIconButton', 'CloseIconButton', 'CopyIconButton', 'RefreshIconButton']) {
  const C = IB[key]
  if (typeof C !== 'function') { ok(`${key} 가 있다`, false); continue }
  const html = draw(h(C, { onClick: () => {}, label: '시험' }))
  ok(`${key} — 단추가 그려진다`, /<button/.test(html) && !html.startsWith('__오류__'))
  ok(`${key} — 그림(svg)이 들어 있다`, /<svg/.test(html))
}
ok('아이콘 버튼 크기 30', IB.ICON_BUTTON_SIZE, 30)

console.log('── ② 글리프 여덟 ──')
for (const key of ['PencilGlyph', 'PlusGlyph', 'TrashGlyph', 'CloseGlyph', 'CopyGlyph', 'RefreshGlyph', 'DownloadGlyph', 'CheckGlyph']) {
  const C = IB[key]
  if (typeof C !== 'function') { ok(`${key} 가 있다`, false); continue }
  const html = draw(h(C, {}))
  ok(`${key} — 선이 그려진다`, /<svg[\s\S]*<(path|line|polyline|circle|rect|polygon)/.test(html))
}

console.log('── ③ 툴팁 — 평소에는 숨고, 그려도 터지지 않는다 ──')
const TT = load(path.join(ROOT, 'components/common/Tooltip.tsx'))
const Tooltip = TT.default
const tipHtml = draw(h(Tooltip, { label: '고치기' }, h('button', null, '연필')))
ok('감싼 것이 그대로 그려진다', /연필/.test(tipHtml) && !tipHtml.startsWith('__오류__'))
// 말풍선은 **뜰 때** 포털로 나간다 — 처음 그릴 때는 없는 것이 맞다.
ok('처음에는 말풍선이 없다', /고치기/.test(tipHtml), false)

console.log('── ④ 모달 카드 — 머리·본문·바닥 ──')
const MC = load(path.join(ROOT, 'components/common/ModalCard.tsx'))
const card = draw(h(MC.default, {
  title: '제목', closeX: false,
  footer: h(React.Fragment, null, h('button', { key: 'a' }, '취소'), h('button', { key: 'b' }, '저장')),
}, h('div', null, '본문입니다')))
ok('제목이 그려진다', /제목/.test(card))
ok('본문이 그려진다', /본문입니다/.test(card))
ok('바닥줄 버튼 둘이 그려진다', /취소/.test(card) && /저장/.test(card))

console.log('── ⑤ 쪽 넘김(Pager) ──')
try {
  const P = load(path.join(ROOT, 'components/common/Pager.tsx'))
  // 쪽 넘김은 **총 건수**를 받는다(쪽 수가 아니다) — size 로 나눠 쪽을 센다.
  const pg = draw(h(P.default, { page: 2, total: 97, onChange: () => {} }))
  ok('쪽 넘김이 그려진다', /<button/.test(pg) && !pg.startsWith('__오류__'))
} catch (e) {
  ok('쪽 넘김을 읽을 수 있다', String(e).slice(0, 80), 'ok')
}

console.log('── ⑥ 요약 타일 ──')
const Tile = load(path.join(ROOT, 'components/sales/StatTile.tsx')).default
const tile = draw(h(Tile, { label: '견적 제출', value: '14억 3,900만', sub: '46건' }))
ok('라벨·값·보조 줄이 다 그려진다', /견적 제출/.test(tile) && /14억/.test(tile) && /46건/.test(tile))

console.log('── ⑦ 끝난 건 표 ──')
const CT = load(path.join(ROOT, 'components/pipeline/ClosedTable.tsx')).default
const rows = [{
  opportunity_id: 1, customer_id: 2, engineer_id: 3, title: '측정실 증설', stage: '실주',
  expected_amount: 81000000, expected_close: null, lost_reason: '가격', lost_note: null,
  competitor: 'ZEISS', closed_at: '2026-11-24T00:00:00Z', created_at: '2026-09-01T00:00:00Z',
  updated_at: '2026-11-24T00:00:00Z', engineers: { name: '박상욱', position: '책임' },
  customers: { company_name: '네오오토', site_name: '예산4공장', parent: { company_name: '네오오토' } },
}]
const tableHtml = draw(h(CT, { rows, stageHistories: new Map(), onOpen: () => {}, emptyText: '없다' }))
ok('줄이 그려진다', /측정실 증설/.test(tableHtml) && /네오오토/.test(tableHtml))
ok('종료·사유·경쟁사가 한 칸에', /실주 · 가격 · ZEISS/.test(tableHtml))
ok('「열기」가 있다', /열기/.test(tableHtml))
const emptyHtml = draw(h(CT, { rows: [], stageHistories: new Map(), onOpen: () => {}, emptyText: '끝난 건이 없습니다' }))
ok('비면 안내만', /끝난 건이 없습니다/.test(emptyHtml) && !/<table/.test(emptyHtml))

console.log('── 아이콘 버튼의 size 프롭 ──')
/**
 * 2026-11-30 — 줄 안 버튼 한 벌을 **'sm'** 하나로 못 박았다(24×24 · 글리프 14).
 * 전에는 자리마다 size={24}·{22} 를 손으로 적었고 글리프는 round(size × 비율)로
 * 떨어져 13·12 가 됐다 — 같은 ✎ 가 화면마다 조금씩 달랐다.
 * 숫자로 준 자리는 **종전 그대로** 돌아야 한다(이미 그렇게 적어 둔 곳들이 있다).
 */
// 위에서 이미 읽어 둔 그 모듈이다.
ok('기본은 30 그대로', IB.btnPx(undefined), 30)
ok(String.fromCharCode(39)+'sm'+String.fromCharCode(39)+' 은 24', IB.btnPx('sm'), 24)
ok('숫자도 그대로 받는다', IB.btnPx(22), 22)
ok(String.fromCharCode(39)+'sm'+String.fromCharCode(39)+' 의 글리프는 14 로 못 박힌다', IB.glyphPx('sm', 0.53), 14)
ok('숫자는 종전 비율 그대로', [IB.glyphPx(undefined, 0.53), IB.glyphPx(22, 0.53)], [16, 12])
ok('줄 안 한 벌 상수가 있다', IB.ICON_BUTTON_SM, 24)
if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 공용 부품이 정말 그려진다(검사 ${total}개 · 실패 0)`)
