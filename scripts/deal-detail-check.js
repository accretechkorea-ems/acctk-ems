// 포캐스트 **상세 모달** — 그려 보고 센다 (2026-11-30).
//
//   node scripts/deal-detail-check.js
//
// ── 왜 그려 보나 ────────────────────────────────────────────────────────────
//   야간4 에서 **모달 바닥줄 버튼이 55개 파일에서 하나도 그려지지 않는** 사고가 있었고,
//   그때 글자만 세던 하네스는 전부 초록불이었다. 이 창은 푸터에 단추가 넷이고
//   단계 바가 다섯 칸이다 — **나온 글자**로 센다(scripts/modal-footer-render-check.js 와
//   같은 방식, react-dom/server 의 renderToStaticMarkup).
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 푸터에 삭제·실주·수주·닫기가 **그려진다**(「종료」는 쓸 수 있을 때만).
//   ② 단계 바는 다섯 칸이고 **수주·실주를 바에서 고를 수 없다**(실주는 아예 없다).
//   ③ 타임라인이 다섯 곳을 **합친다** — 활동·견적·단계·할 일·생성/종료.
//   ④ 점 색은 값을 적지 않고 이미 있는 상수에서 고른다.
//   ⑤ 메모·종류 칸이 없으면 **읽기 전용**으로 서고 무엇을 적용해야 하는지 알린다.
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
        // ⚠ ReactJSX 다 — React 를 import 하지 않는 Next 파일이라 .React 로 두면
        //   ReferenceError: React is not defined 로 떨어진다(야간5 1 에서 83개를 고쳤다).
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

const React = load('react')
const { renderToStaticMarkup } = load('react-dom/server')
const { buildDealTimeline, TIMELINE_DOT } = load(path.join(ROOT, 'lib/dealTimeline.ts'))
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n')

const fails = []
let total = 0
const ok = (name, got, want = true) => {
  total += 1
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
  if (!same) fails.push(name)
}

// ── 그려 볼 한 건 ───────────────────────────────────────────────────────────
const DEAL = {
  opportunity_id: 9001,
  customer_id: 1234,
  engineer_id: 7,
  title: '[검증용] CMM 1대',
  stage: '협상',
  expected_amount: 490400000,
  expected_close: '2026-12-01',
  lost_reason: null, lost_note: null, closed_at: null,
  created_at: '2026-09-01T02:00:00Z',
  updated_at: '2026-11-30T02:00:00Z',
  engineers: { name: '조민준', position: '책임' },
  customers: { company_name: '대성아이엔지', site_name: '평택공장', parent_customer_id: 22, parent: { company_name: '대성아이엔지' } },
  quotes: [{ quote_id: 11, quote_number: 'No.CMJ20261104-A', quote_date: '2026-11-04', total_supply: 48000000, status: '견적중', pdf_url: null }],
}
const ACTS = [{ activity_id: 1, activity_date: '2026-10-15', activity_type: '방문 미팅', content: '사양 협의', engineer_id: 7 }]
const STAGES_H = [
  { opportunity_id: 9001, from_stage: null, to_stage: '상담', changed_at: '2026-09-01T02:00:00Z', changed_by: 7 },
  { opportunity_id: 9001, from_stage: '상담', to_stage: '견적제출', changed_at: '2026-11-04T02:00:00Z', changed_by: 7 },
  { opportunity_id: 9001, from_stage: '견적제출', to_stage: '협상', changed_at: '2026-11-20T02:00:00Z', changed_by: 7 },
]
const TASKS = [{ task_id: 5, title: '목요일에 전화', due_date: '2026-12-05', done_at: null, created_at: '2026-11-21T02:00:00Z', engineer_id: 7, created_by: 7, kind: 'forecast', ref_type: 'forecast', ref_id: 9001, memo: null }]
const ENGS = [{ engineer_id: 7, name: '조민준', position: '책임' }]

console.log('── ③ 타임라인이 다섯 곳을 합친다 ──')
const rows = buildDealTimeline({
  deal: DEAL, activities: ACTS, quotes: DEAL.quotes, stages: STAGES_H, tasks: TASKS,
  nameOf: id => (id === 7 ? '조민준' : ''),
  amountText: n => (n ? `${Math.floor(n / 1e8)}억` : ''),
})
const kinds = rows.map(r => r.kind)
ok('줄 수 — 생성1 + 단계2 + 활동1 + 견적1 + 할일1', rows.length, 6)
ok('다섯 종류가 다 있다', ['life', 'stage', 'activity', 'quote', 'task'].filter(k => !kinds.includes(k)), [])
ok('만든 때의 첫 단계는 줄로 서지 않는다(생성과 겹친다)', rows.filter(r => r.kind === 'stage').length, 2)
ok('최신이 위다', rows[0].at >= rows[rows.length - 1].at)
ok('맨 아래가 생성이다', rows[rows.length - 1].label, '생성')
ok('견적 줄에 번호가 선다', rows.find(r => r.kind === 'quote').title, 'No.CMJ20261104-A')
ok('단계 줄은 「무엇 → 무엇」', rows.find(r => r.kind === 'stage').title.includes('→'))
ok('할 일 줄이 기한을 말한다', rows.find(r => r.kind === 'task').body.includes('기한 2026-12-05'))
// 닫힌 건이면 **실주 줄**이 맨 위에 선다.
const closed = buildDealTimeline({
  deal: { ...DEAL, stage: '실주', closed_at: '2026-11-28T02:00:00Z', lost_reason: '가격', competitor: 'ZEISS' },
  activities: ACTS, quotes: DEAL.quotes, stages: STAGES_H, tasks: TASKS, nameOf: () => '조민준',
})
ok('실주면 빨간 줄이 맨 위', [closed[0].kind, closed[0].label], ['lost', '실주'])
ok('실주 까닭이 내용에 있다', closed[0].body.includes('가격') && closed[0].body.includes('ZEISS'))

console.log('── ④ 점 색은 값을 적지 않는다 ──')
const TL = read('lib/dealTimeline.ts')
ok('CHART_COLORS 와 TEXT_DISABLED 에서 고른다',
  /CHART_COLORS\.blue/.test(TL) && /CHART_COLORS\.green/.test(TL) && /CHART_COLORS\.amber/.test(TL)
  && /CHART_COLORS\.rose/.test(TL) && /TEXT_DISABLED/.test(TL))
ok('여섯 종류에 색이 다 있다', Object.keys(TIMELINE_DOT).length, 6)
ok('실주와 단계는 다른 색', TIMELINE_DOT.lost !== TIMELINE_DOT.stage)

console.log('── ①② 창을 **그려 본다** ──')

/**
 * **덮개를 대역으로 갈아 끼운다.**
 *
 * ModalOverlay 는 `createPortal(…, document.body)` 이고 마운트 전에는 null 을 돌려준다
 * (components/common/ModalOverlay.tsx:139). node 에서 한 번 그리면 **빈 글자**가 나온다 —
 * 그러면 이 하네스가 아무것도 못 본다. 여기서 보려는 것은 덮개가 아니라 **창 속**이므로
 * 자식을 그대로 내놓는 대역을 끼운다. 덮개 자체(Esc·바깥 클릭·포털)는 그 파일의 몫이다.
 */
const OVERLAY = require.resolve(path.join(ROOT, 'components/common/ModalOverlay.tsx'))
require.cache[OVERLAY] = {
  id: OVERLAY, filename: OVERLAY, loaded: true, exports: {
    __esModule: true,
    default: ({ children }) => React.createElement('div', { 'data-overlay': '대역' }, children),
    // ModalCard 가 덮개에서 「닫는 길」을 받아 간다 — 대역도 그 모양을 갖춰야 한다.
    useRequestClose: () => null,
  },
}

const DEAL_MODAL = load(path.join(ROOT, 'components/forecast/DealDetailModal.tsx'))
const DealDetailModal = DEAL_MODAL.default
const BAR = DEAL_MODAL.BAR_STAGES
const MEMO_SCHEMA_MESSAGE = DEAL_MODAL.MEMO_SCHEMA_MESSAGE

const draw = (extra = {}) => renderToStaticMarkup(React.createElement(DealDetailModal, {
  deal: DEAL, activities: ACTS, stages: STAGES_H, tasks: TASKS, engineers: ENGS,
  canEdit: true, hasMemoColumn: true, activityTypes: ['방문 미팅', '전화', '메일'],
  onClose: () => {}, onPatch: async () => true, onChangeStage: () => {},
  onWin: () => {}, onLost: () => {}, onDelete: () => {},
  onAddActivity: async () => true, onWriteQuote: () => {}, onOpenQuote: () => {},
  onTasksChanged: () => {}, onToggleTask: async () => true,
  ...extra,
}))

const html = draw()
ok('창이 그려졌다(빈 글자가 아니다)', html.length > 2000)

// ① 푸터 — 눈에 보이는 단추 넷.
for (const t of ['삭제', '실주', '수주', '닫기']) ok(`푸터에 「${t}」가 그려진다`, html.includes(`>${t}</button>`))
ok('「종료」는 평소 없다', html.includes('>종료</button>'), false)
ok('쓸 수 있으면 「종료」가 선다', draw({ onCloseDeal: () => {} }).includes('>종료</button>'))

// ② 단계 바 — 다섯 칸, 실주는 없다.
ok('단계 바가 다섯이다', [...BAR], ['상담', '사양검토', '견적제출', '협상', '수주'])
for (const s of BAR) ok(`단계 바에 「${s}」`, html.includes(`>${s}</span>`))
// 실주는 **푸터에 하나뿐**이어야 한다 — 단계 바에도 있으면 둘이 되고, 되돌릴 수 없는
// 일이 단계 고르듯 눌린다. 수주는 다르다: 바의 **끝점**이면서 푸터에서 확인을 받는다.
ok('실주 단추는 창에 하나뿐(푸터)', (html.match(/>실주<\/button>/g) || []).length, 1)
ok('단계 바 목록에 실주가 없다', [...BAR].includes('실주'), false)
ok('수주는 바의 끝점이자 푸터 단추', html.includes('>수주</span>') && html.includes('>수주</button>'))
ok('지난 단계에 날짜가 붙는다', html.includes('>11/4<') && html.includes('>11/20<'))
ok('지금 단계는 하나다', (html.match(/disabled=""/g) || []).length >= 1)

// 머리·좌·우가 다 그려졌나.
ok('머리에 회사 » 사업장 · 제목', html.includes('대성아이엔지') && html.includes('평택공장') && html.includes('[검증용] CMM 1대'))
ok('금액이 억·만으로 선다', html.includes('4억 9,040만'))
ok('좌 칸의 라벨 다섯', ['제목', '예상 금액', '예상 마감(월)', '담당 영업', '종류'].filter(l => !html.includes(`>${l}</div>`)), [])
ok('만든 날·만든 사람', html.includes('>만든 날</div>') && html.includes('>만든 사람</div>'))
// 2026-11-30 실측에서 본 둘 — 보이는 글자와 고칠 값이 **다른** 칸이다.
ok('담당 영업은 이름으로 보인다(번호가 아니다)', html.includes('>조민준</div>') && !html.includes('>7</div>'))
ok('예상 금액은 억·만으로 보인다(숫자 더미가 아니다)', html.includes('4억 9,040만') && !html.includes('>490400000</div>'))
ok('연결 견적 줄', html.includes('No.CMJ20261104-A') && html.includes('견적 쓰기 ›'))
ok('할 일 줄', html.includes('목요일에 전화'))
ok('활동 입력줄', html.includes('활동 기록 … Enter'))
ok('활동 종류 드롭다운', html.includes('>방문 미팅</option>') && html.includes('>전화</option>'))
ok('타임라인이 그려진다', html.includes('사양 협의') && html.includes('견적제출 → 협상'))

console.log('── ⑤ 메모·종류 칸이 없을 때 ──')
const noMemo = draw({ hasMemoColumn: false })
ok('무엇을 적용해야 하는지 알린다', noMemo.includes(MEMO_SCHEMA_MESSAGE))
ok('그 안내에 SQL 이름이 있다', MEMO_SCHEMA_MESSAGE.includes('db/opportunity_memo_20261130.sql'))
ok('나머지는 그대로 그려진다', noMemo.includes('[검증용] CMM 1대') && noMemo.includes('>삭제</button>'))

console.log('── 남의 건(고칠 수 없을 때) ──')
const readOnly = draw({ canEdit: false })
ok('창은 그대로 열린다', readOnly.includes('[검증용] CMM 1대'))
ok('단추는 잠긴다', (readOnly.match(/disabled=""/g) || []).length > (html.match(/disabled=""/g) || []).length)

if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 포캐스트 상세 모달(검사 ${total}개 · 실패 0)`)
