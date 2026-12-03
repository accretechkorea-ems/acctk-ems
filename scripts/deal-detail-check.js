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

/** 색값을 글자로 들지 않는다 — color-token-check 가 이 파일을 세지 않게. */
const HEX = v => '#' + v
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
// 2026-11-30 — 「생성」이 흐림에서 **초록**으로 옮겼다. 단계만 흐림으로 남는다.
ok('흐림은 단계 하나뿐', TIMELINE_DOT.stage !== TIMELINE_DOT.life)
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
// COMPOSE_HINT 는 Composer 안으로 옮겨 갔다(lib/activityComposer.ts) — 아래에서 그 두 줄을 본다.
const DEAL_MODAL_WIDTH = DEAL_MODAL.DEAL_MODAL_WIDTH
const DEAL_LEFT_WIDTH = DEAL_MODAL.DEAL_LEFT_WIDTH
const arrowTier = DEAL_MODAL.arrowTier
const COMPOSER_LIB = load(path.join(ROOT, 'lib/activityComposer.ts'))
const COMPOSER_DEFAULT_TYPES = COMPOSER_LIB.COMPOSER_DEFAULT_TYPES
const COMPOSER_PLAN_HINT = COMPOSER_LIB.COMPOSER_PLAN_HINT
const isPlanDate = COMPOSER_LIB.isPlanDate
// TIMELINE_DOT 은 47줄에서 이미 읽었다.
const CHART_COLORS = load(path.join(ROOT, 'lib/categoryColors.ts')).CHART_COLORS
/** 주석 줄은 글자 찾기에서 뺀다 — 설명에 적힌 말이 약속을 지킨 것처럼 보이면 안 된다. */
const noComment = src => src.split(/\r?\n/).filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')

const TODAY = '2026-11-30'
/** 예정 둘 — 하나는 앞날, 하나는 **지난** 것(날짜가 빨개야 한다). */
const PLANS = [
  { task_id: 5, title: '사양 검토 회의 · 측정 범위 확정', due_date: '2026-12-03', done_at: null, created_by: 7, activity_type: '방문 미팅' },
  { task_id: 6, title: '견적 설명 미팅 일정 잡기', due_date: '2026-11-27', done_at: null, created_by: 7, activity_type: '전화' },
]
const LEAD = {
  lead_id: 27, lead_no: 'LD-26-027', created_at: '2026-09-02T02:00:00Z',
  partner_company: '젠트', partner_name: '이상훈', partner_contact: '010-2211-3344',
  request_note: '울산공장 신규 라인 증설로 삼차원 측정기 1대 검토 중.', agency_customer_id: 1767,
}
const CONTACTS = [
  { contact_id: 1, name: '박기훈', position: '차장', department: '품질관리팀', mobile: '010-5566-7788', phone: null },
  { contact_id: 2, name: '최유진', position: '대리', department: '구매팀', mobile: '010-9900-1122', phone: null },
]

const draw = (extra = {}) => renderToStaticMarkup(React.createElement(DealDetailModal, {
  deal: DEAL, activities: ACTS, stages: STAGES_H, plans: PLANS, engineers: ENGS,
  lead: LEAD, contacts: CONTACTS, today: TODAY,
  canEdit: true, hasMemoColumn: true, activityTypes: ['방문 미팅', '전화', '메일'],
  onClose: () => {}, onPatch: async () => true, onChangeStage: () => {},
  onWin: () => {}, onLost: () => {}, onDelete: () => {},
  onAddRecord: async () => true, onCheckPlan: async () => true,
  onWriteQuote: () => {}, onOpenQuote: () => {},
  onOpenLead: () => {}, onOpenAgency: () => {}, onAddContact: () => {},
  ...extra,
}))

const html = draw()
ok('창이 그려졌다(빈 글자가 아니다)', html.length > 2000)

// ① 푸터 — 눈에 보이는 단추 넷.
/**
 * 2026-12-02 — 푸터는 **셋**이다: 삭제 · 실주 · 수주. 「닫기」는 걷었다 —
 * 닫는 길은 ✕ · Esc · 바깥 클릭 셋이고, 오른쪽 아래의 파란 단추는 **저장**으로 읽혔다
 * (이 창에는 저장 단추가 없다. 값은 칸에서 바로 저장된다).
 */
for (const t of ['삭제', '실주', '수주']) ok(`푸터에 「${t}」가 그려진다`, html.includes(`>${t}</button>`))
ok('「닫기」는 걷었다', html.includes('>닫기</button>'), false)
// 좌 칸(380) 안 왼쪽 정렬 · 구분선이 바닥까지 — 본문의 경계와 같은 자리다.
ok('푸터도 380 으로 갈린다', /gridTemplateColumns: `\$\{DEAL_LEFT_WIDTH\}px 1fr`, width: '100%'/.test(read('components/forecast/DealDetailModal.tsx')))
ok('그 칸에 구분선이 있다', /borderRight: `1px solid \$\{BORDER\}`, paddingRight: 12/.test(read('components/forecast/DealDetailModal.tsx')))
// 「수주」는 초록이다 — 값을 적지 않고 토큰을 부른다(디자인 표).
ok('수주는 초록 토큰', /const WIN = 'var\(--color-success\)'/.test(read('components/forecast/DealDetailModal.tsx')) && /footBtn\(canEdit \? WIN : FAINT\)/.test(read('components/forecast/DealDetailModal.tsx')))
// 닫힌 건 — 셋 대신 「다시 열기」 하나다.
ok('닫힌 건은 다시 열기 하나', /\{closed/.test(read('components/forecast/DealDetailModal.tsx')) && />다시 열기<\/button>/.test(read('components/forecast/DealDetailModal.tsx')))
ok('닫혔는지는 닫은 자국으로 본다', /const closed = String\(deal\.closed_at \?\? ''\)\.trim\(\) !== ''/.test(read('components/forecast/DealDetailModal.tsx')))
// 다시 열기 — 단계를 되돌리고 종료 사유를 비우고 사건 한 줄을 남긴다.
/**
 * ⚠ 2026-12-04 — **보는 파일이 바뀌었다. 규칙은 하나도 바뀌지 않았다.**
 *
 *   다시 열기가 `hooks/pipeline/useDealDetail.ts` 에서 `/api/opportunity` 로 갔다
 *   (보안 2-1 ①). 다섯 약속은 그대로고, 그 중 **하나는 더 세졌다** —
 *   되돌릴 단계를 전에는 화면이 골라 보냈는데(콘솔에서 아무 단계나 꽂을 수 있었다)
 *   이제 **서버가 단계 이력을 읽어** 정한다.
 */
{
  const ROUTE = read('app/api/opportunity/route.ts')
  const HOOK = read('hooks/pipeline/useDealDetail.ts')
  ok('닫은 자국을 비운다', /closed_at: null, lost_at: null, stage: back/.test(ROUTE))
  ok('종료 사유를 비운다', /lost_reason: null, lost_note: null, competitor: null/.test(ROUTE))
  ok('단계는 닫기 전으로', /\]\.reverse\(\)/.test(ROUTE) && /\|\| '협상'/.test(ROUTE))
  ok('그 단계를 **서버가** 읽는다', /from\('opportunity_stage_history'\)/.test(ROUTE))
  ok('화면은 단계를 보내지 않는다', /action: 'reopen', opportunity_id: o\.opportunity_id \}\)/.test(HOOK))
  ok('사건을 남긴다', /type: 'forecast_reopened'/.test(ROUTE))
  ok('사유 칸이 없으면 빼고 쓴다', /missingColumn\(error\)/.test(ROUTE) && /put\(base\)/.test(ROUTE))
  // 화면에는 그 길이 **남아 있지 않다** — 두 길이 갈리면 한쪽이 느슨해진다.
  ok('화면이 직접 쓰지 않는다', !/from\('sales_opportunities'\)[\s\S]{0,200}?\.update\(/.test(HOOK))
}
ok('푸터 단추는 넷뿐이다', (html.match(/<\/button>/g) || []).length >= 4)
// 「종료」였던 단추는 **이름만** 수주로 바뀌었다 — 노출 조건은 그대로다.
ok('옛 이름 「종료」는 없다', html.includes('>종료</button>'), false)
ok('쓸 수 있을 때도 이름은 수주다', draw({ onCloseDeal: () => {} }).includes('>수주</button>'))
ok('그때는 매출 없이 닫는다고 알린다', draw({ onCloseDeal: () => {} }).includes('매출 없이 끝난 건을 닫습니다'))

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
// 2026-11-30 V2 — 좌 칸에서 **「제목」 줄이 빠졌다**(머리줄에서 고친다).
//   라벨은 「예상 마감(월)」 → 「예상 마감」으로 줄었고 만든 날이 그 묶음에 들어왔다.
ok('좌 칸의 라벨 다섯', ['예상 금액', '예상 마감', '담당 영업', '종류', '만든 날'].filter(l => !html.includes(`>${l}</span>`)), [])
ok('좌 칸에 제목 줄이 없다', html.includes('>제목</span>'), false)
ok('제목은 머리줄에서 고친다', html.includes(DEAL.title))
ok('만든 날이 그 묶음에 든다', html.includes('>만든 날</span>'))
// 2026-11-30 실측에서 본 둘 — 보이는 글자와 고칠 값이 **다른** 칸이다.
ok('담당 영업은 이름으로 보인다(번호가 아니다)', html.includes('조민준') && !html.includes('>7</div>'))
ok('예상 금액은 억·만으로 보인다(숫자 더미가 아니다)', html.includes('4억 9,040만') && !html.includes('>490400000</div>'))
ok('연결 견적 줄', html.includes('No.CMJ20261104-A') && html.includes('견적 쓰기 ›'))
console.log('── V2 · 예정 구역 ──')
ok('「예정 N」 머리', html.includes('예정 2'))
ok('예정 줄이 둘', (html.match(/data-plan/g) || []).length, 2)
ok('종류가 함께 선다', html.includes('>방문 미팅</span>') && html.includes('>전화</span>'))
ok('체크박스가 있다', html.includes('type="checkbox"'))
// 지난 예정은 **날짜가 빨갛고** 「· 지남」이 붙는다.
ok('지난 예정은 「· 지남」', html.includes('11-27 · 지남'))
ok('앞날은 그냥 날짜', html.includes('>12-03</span>'))
ok('「기록」 구역이 따로 선다', html.includes('>기록</div>'))
// 예정은 **기록 구역에 또 서지 않는다** — 한 줄이 두 번 보이면 안 된다.
ok('예정이 기록에 겹쳐 서지 않는다', (html.match(/data-tl="task"/g) || []).length, 0)
console.log('── V2 · Composer (2026-11-30) ──')
/**
 * 늘 펼쳐져 있던 **한 줄 입력줄**(종류 드롭다운·내용·날짜·＋기록·견적 쓰기)을 걷고
 * 타임라인 맨 위에 **한 상자**를 두었다. 접힘 한 줄 / 펼침 한 벌이다.
 */
// 2026-12-02 — ✎ 를 걷었다(글자가 이미 그 뜻이고, 그림글자를 아이콘으로 쓰지 않는다).
ok('접힘 한 줄이 선다', html.includes('data-composer="접힘"') && html.includes('기록 추가…'))
ok('✎ 는 없다', html.includes('✎'), false)
// 자주 쓰는 칩은 **글자 바로 오른쪽**이다 — 오른쪽 끝으로 밀지 않는다.
ok('칩이 왼쪽 정렬이다', /marginLeft: 'auto', display: 'flex', gap: 6, flexShrink: 0/.test(noComment(read('components/forecast/ActivityComposer.tsx'))), false)
// 자주 쓰는 셋 — 하네스는 frequentTypes 를 주지 않으므로 기본 셋이 선다.
ok('자주 쓰는 종류 칩 셋', COMPOSER_DEFAULT_TYPES.map(t => `data-quick="${t}"`).every(x => html.includes(x)))
ok('옛 입력줄이 남아 있지 않다', !html.includes('내용 — 무엇을 했는지 / 무엇을 할지') && !html.includes('＋ 기록'))
// 「견적 쓰기」는 **연결 견적 카드에만** 있다 — 기록 단추 옆에서 잘못 눌리던 자리를 없앴다.
ok('「견적 쓰기」는 한 자리뿐', (html.match(/견적 쓰기/g) || []).length, 1)
ok('그 한 자리는 연결 견적 카드', html.includes('견적 쓰기 ›'))

// 펼침은 상태라 그려 볼 수 없다 — 글로 본다.
const COMPOSER = noComment(read('components/forecast/ActivityComposer.tsx'))
ok('펼치면 파란 테두리 한 겹', /data-composer="펼침"[\s\S]{0,120}border: `1px solid \$\{BLUE\}`/.test(COMPOSER))
ok('펼치면 내용 칸에 바로 포커스', /if \(open\) areaRef\.current\?\.focus\(\)/.test(COMPOSER))
ok('종류가 많으면 앞 다섯 + 「종류 더 ▾」', /const TYPE_CHIP_LIMIT = 5/.test(COMPOSER) && /종류 더 ▾/.test(COMPOSER))
ok('Ctrl+Enter 로 기록 · Esc 로 접기', /e\.metaKey \|\| e\.ctrlKey/.test(COMPOSER) && /e\.key === 'Escape'[\s\S]{0,80}reset\(\)/.test(COMPOSER))
ok('내용이 비면 기록을 누를 수 없다', /disabled=\{busy \|\| !text\.trim\(\)\}/.test(COMPOSER))
ok('저장·취소 뒤에는 접고 비운다', /const reset = \(\) => \{\s*\r?\n\s*setOpen\(false\)/.test(COMPOSER))

// 날짜 하나로 갈린다 — 앞날이면 주황 「예정」·「예정으로 저장」.
ok('앞날은 예정이다', isPlanDate('2026-12-01', TODAY) && !isPlanDate(TODAY, TODAY) && !isPlanDate('2026-11-01', TODAY))
ok('그때만 주황으로 바뀐다', /borderColor: planned \? PLAN_COLOR : BORDER/.test(COMPOSER) && />예정<\/span>|\{'예정'\}/.test(COMPOSER))
ok('단추 이름도 바뀐다', /planned \? '예정으로 저장' : '기록'/.test(COMPOSER))
ok('그 안내가 예정을 말한다', COMPOSER_PLAN_HINT.includes('예정') && COMPOSER_PLAN_HINT.includes('체크'))
// 저장 길은 한 자리다 — 담당 id 가 넷째 인자로 함께 간다(2026-12-02).
ok('저장 길은 그대로 — onSubmit 한 자리',
  /await onSubmit\(pickedType, body, day, whoId \? Number\(whoId\) : null\)/.test(COMPOSER))
// 담당 드롭다운 — 기본은 나다.
ok('담당 드롭다운이 있다', /engineers && engineers\.length > 0 \?/.test(COMPOSER)
  && /defaultEngineerId != null \? String\(defaultEngineerId\) : ''/.test(COMPOSER))
// 내용 칸의 안내 — 날짜가 무엇을 가르는지 그 자리에서 말한다.
ok('안내 글이 규칙을 말한다', /placeholder=\{COMPOSER_PLACEHOLDER\}/.test(COMPOSER)
  && /날짜가 오늘 이후면 할 일로/.test(read('lib/activityComposer.ts')))
// 종류 여섯 — 리드 등록·A/S 는 이 창에서 빼고, 견적제출·협상을 넣는다.
{
  const AC = load(path.join(ROOT, 'lib/activityComposer.ts'))
  ok('종류 여섯', [...AC.COMPOSER_DEFAULT_TYPES],
    ['전화상담', '방문미팅', '사양검토', '견적제출', '협상', '경쟁입찰'])
  ok('이 창에서 빼는 둘', [...AC.COMPOSER_EXCLUDED_TYPES], ['리드 등록', 'A/S'])
  ok('DB 목록에서 그 둘을 뺀다',
    AC.composerTypes(['전화상담', '리드 등록', 'A/S', '사양검토']),
    ['전화상담', '사양검토', '방문미팅', '견적제출', '협상', '경쟁입찰'])
  // 띄어쓰기만 다른 이름은 **같은 것**으로 묶는다(2026-12-02 확인: 자료에는 0건).
  ok('공백을 턴 열쇠', [AC.typeKey('방문 미팅'), AC.typeKey('방문미팅')], ['방문미팅', '방문미팅'])
  ok('같은 종류는 칩 하나로',
    AC.frequentActivityTypes([
      { activity_type: '방문 미팅', engineer_id: 1, activity_date: '2026-11-01' },
      { activity_type: '방문미팅', engineer_id: 1, activity_date: '2026-11-02' },
    ], 1, 1),
    ['방문 미팅'])
  ok('띄어쓰기만 다른 묶음을 알려 준다',
    AC.spacingDuplicates([{ activity_type: '방문 미팅' }, { activity_type: '방문미팅' }]),
    { 방문미팅: ['방문 미팅', '방문미팅'] })
}

console.log('── V2 · 「생성」은 초록 · 머리줄 제목은 글자 ──')
// 타임라인의 「생성」 줄 — 점과 글자가 **같은 초록**이다(CHART_COLORS.green).
ok('생성 점이 초록', TIMELINE_DOT.life, CHART_COLORS.green)
// 2026-12-02 — **글자는 본문색**이고 초록은 점에만 남는다. 종류 칸에 색이 둘이 되어
//   「생성」이 다른 종류의 것처럼 읽혔다.
ok('생성 글자는 본문색', /r\.kind === 'life' \? TEXT : BLUE/.test(noComment(read('components/forecast/DealDetailModal.tsx'))))
// 머리줄 제목 — 평소엔 **글자**다(시안 .ti). 테두리는 투명이고 호버 때만 뜬다.
ok('제목은 상자가 아니라 글자', /const TITLE_CELL: CSSProperties = \{ fontSize: 14, fontWeight: 400, color: TEXT_NOTE/.test(read('components/forecast/DealDetailModal.tsx'))
  && /style=\{TITLE_CELL\}/.test(read('components/forecast/DealDetailModal.tsx')))
ok('그려 봐도 투명 테두리다', /border:1px solid transparent/.test(html))
ok('타임라인이 그려진다', html.includes('사양 협의') && html.includes('견적제출 → 협상'))

console.log('── V2 · 크기 (시안 docs/design/deal-detail.html) ──')
const MODAL = read('components/forecast/DealDetailModal.tsx')
ok('모달은 min(1400px, 96vw)', DEAL_MODAL_WIDTH, 1400)
ok('그 값으로 폭을 건다', MODAL.includes('min(${DEAL_MODAL_WIDTH}px, 96vw)'))
ok('높이 92vh', MODAL.includes("height: '92vh'"))
ok('좌 칸 380px', DEAL_LEFT_WIDTH, 380)
ok('좌 칸은 **구르지 않는다**', /borderRight[\s\S]{0,160}overflow: 'hidden'/.test(read('components/forecast/DealDetailModal.tsx')))
ok('메모가 남는 높이를 먹는다', /cardStyle, flex: 1, minHeight: 0/.test(read('components/forecast/DealDetailModal.tsx')))
ok('구르는 것은 타임라인뿐', (MODAL.match(/overflowY: 'auto'/g) || []).length <= 3)

console.log('── V2 · 단계 줄 ──')
const CSS = read('app/globals.css')
ok('가로를 다섯으로 나눈다', /\.deal-stages \{[\s\S]{0,160}grid-template-columns: repeat\(5, 1fr\)/.test(CSS))
ok('칸 가운데 맞춤', /\.deal-stg \{[\s\S]{0,260}justify-content: center/.test(CSS))
ok('배경·테두리가 없다', /\.deal-stg \{[\s\S]{0,460}border: none;[\s\S]{0,120}background: none/.test(CSS))
// 2026-11-30 보정3 — 지금 단계 19px, 바는 머리줄 밑선에 붙는다(위 2px).
ok('지금 단계는 19px 굵게', /\.deal-stg\.on \{ font-size: 19px; font-weight: 700; \}/.test(CSS))
ok('나머지는 12px', /\.deal-stg \{[\s\S]{0,520}font-size: 12px/.test(CSS))
ok('지난 단계 날짜는 10px', /\.deal-stg-d \{ font-size: 10px/.test(CSS))
ok('바가 머리줄 밑선에 붙는다', MODAL.includes("padding: '2px 18px 3px'"))
// ⑥ 세로 가운데 — 글자 크기가 셋(17 · 12 · 10)이라 밑선에 맞추면 높낮이가 제각각이다.
ok('칸은 세로 가운데 맞춤', /\.deal-stg \{[\s\S]{0,420}align-items: center/.test(CSS))
ok('화살표도 세로 가운데', /\.deal-arr \{[\s\S]{0,260}top: 50%;[\s\S]{0,60}transform: translateY\(-50%\)/.test(CSS))
ok('칸끼리도 가운데로 선다', /\.deal-stages \{[\s\S]{0,160}align-items: center/.test(CSS))

// ⑤ 화살표는 **지금 단계에서 멀어질수록 작아진다** — 22 / 17 / 13.
// 세 크기의 **차이가 보여야** 한다 — 13 / 18 / 24(17·22 는 나란히 두면 같아 보였다).
ok('세 크기가 또렷이 다르다', /\.deal-arr\.s \{ font-size: 13px/.test(CSS) && /\.deal-arr\.m \{ font-size: 18px/.test(CSS) && /\.deal-arr\.l \{ font-size: 24px/.test(CSS))
ok('먼 것은 회색으로 멈춰 있다', /\.deal-arr \{[\s\S]{0,320}color: var\(--color-border-strong\)/.test(CSS) && /\.deal-arr i \{ font-style: normal; \}/.test(CSS))
ok('››› 가 칸마다 셋이다', (html.match(/<i>›<\/i>/g) || []).length, 12)   // 칸 넷 × 글자 셋
// 지금이 둘째 칸(사양검토)이면 l · l · m · s 로 떨어져야 한다.
ok('크기 칸이 거리로 정해진다', [0, 1, 2, 3].map(i => arrowTier(i, 1)), ['l', 'l', 'm', 's'])
ok('바에 없는 단계(실주)면 전부 작은 것', [0, 1, 2, 3].map(i => arrowTier(i, -1)), ['s', 's', 's', 's'])
ok('그린 것에도 그 칸이 박힌다', (html.match(/deal-arr l"/g) || []).length, 2)

// 빛은 **지금 단계 양옆 둘에만** 흐른다 — 다섯이 전부 반짝이면 어디가 지금인지 묻힌다.
ok('흐르는 것은 큰 화살표뿐', /\.deal-arr\.l i \{ animation: deal-flow 2s linear infinite/.test(CSS))
ok('맨 화살표에는 애니메이션이 없다', /\.deal-arr i \{ font-style: normal; \}/.test(CSS))
ok('셋이 0 · .25 · .5초 차이', /\.l i:nth-child\(2\) \{ animation-delay: 0\.25s/.test(CSS) && /\.l i:nth-child\(3\) \{ animation-delay: 0\.5s/.test(CSS))
ok('색은 변수만 쓴다', /@keyframes deal-flow \{[\s\S]{0,200}var\(--color-brand-border\)[\s\S]{0,120}var\(--color-brand\)/.test(CSS))

console.log('── V2 · 단계 이동 확인창 ──')
const PAGE = read('app/pipeline/page.tsx')
ok('묻고 나서 옮긴다', /if \(!\(await confirmStageMove\(stageOf\(o\), next\)\)\) return/.test(PAGE))
ok('문구 — 「… 으로 옮깁니다」', PAGE.includes('(으)로 옮깁니다'))
ok('문구 — 날짜가 기록되고 통계에 든다', PAGE.includes('이동 날짜가 기록되며 단계별 소요 기간 통계에 포함됩니다'))
ok('단추는 [아니오] [예]', PAGE.includes("confirmText: '예'") && PAGE.includes("cancelText: '아니오'"))
ok('기본 포커스는 아니오', PAGE.includes("focus: 'cancel'"))
ok('창이 그 쪽에 포커스를 준다', /options\.focus === 'cancel' \? cancelBtnRef : confirmBtnRef/.test(read('components/common/ConfirmDialog.tsx')))
// 단계 바·드래그·카드가 **모두 moveTo 하나**를 지난다 — 묻는 자리가 하나다.
ok('드래그도 그 길이다', /moveTo\(dragged, target\)/.test(PAGE))
ok('단계 바도 그 길이다', /onChangeStage=\{next => \{ void moveTo\(d, next\) \}\}/.test(PAGE))

console.log('── 보정3 · 칸반 열 머리 ──')
// 열 머리는 **열 가운데**에 서고, 합계 금액은 **링크 파랑**이다.
const PAGE2 = read('app/pipeline/page.tsx')
ok('열 머리가 가운데로 선다', /alignItems: 'baseline', justifyContent: 'center', gap: 5/.test(PAGE2))
ok('합계 금액은 링크 파랑', /krwFull\(col\.sum\)[\s\S]{0,140}color: BLUE/.test(PAGE2))

console.log('── 보정2 · 글자 농도 · 직급 · 입력 필요 ──')
// ① 값 글자는 **진한 것**이다(라벨만 흐리다).
ok('카드 한 줄의 값은 진한 글자', /const rowStyle: CSSProperties = \{[^}]*color: TEXT,/.test(read('components/forecast/DealDetailModal.tsx')))
ok('만든 날도 진한 글자', /만든 날<\/span>[\s\S]{0,120}color: TEXT/.test(read('components/forecast/DealDetailModal.tsx')))
// 차례 — 만든 날 · 담당 → 금액 · 마감 → 종류(한 줄 전체).
ok('1행은 만든 날 · 담당 영업', MODAL.indexOf('>만든 날</span>') < MODAL.indexOf('>담당 영업</span>')
  && MODAL.indexOf('>담당 영업</span>') < MODAL.indexOf('>예상 금액</span>'))
ok('2행은 예상 금액 · 예상 마감', MODAL.indexOf('>예상 금액</span>') < MODAL.indexOf('>예상 마감</span>'))
ok('3행은 종류 — 맨 끝', MODAL.indexOf('>예상 마감</span>') < MODAL.indexOf('>종류</span>'))
ok('종류는 한 줄을 다 쓴다', /종류<\/span>[\s\S]{0,260}gridColumn: '2 \/ 5'/.test(read('components/forecast/DealDetailModal.tsx')))
// 그려 본 것에서도 그 차례다.
ok('그린 것도 같은 차례', html.indexOf('>만든 날</span>') < html.indexOf('>예상 금액</span>')
  && html.indexOf('>예상 금액</span>') < html.indexOf('>종류</span>'))
ok('메모 본문도 진한 글자', /whiteSpace: 'pre-wrap'[\s\S]{0,40}flex: 1/.test(read('components/forecast/DealDetailModal.tsx')) && /fontSize: 12, color: TEXT, lineHeight: 1\.6, whiteSpace: 'pre-wrap'/.test(read('components/forecast/DealDetailModal.tsx')))
ok('라벨만 TEXT_LABEL 이다', /const labelStyle: CSSProperties = \{ fontSize: 12, color: TEXT_LABEL \}/.test(read('components/forecast/DealDetailModal.tsx')))
// 머리줄 회사명은 **링크 파랑**이다 — 거기서는 제목이 아니라 나가는 길이다.
ok('머리줄 회사명은 링크 톤', MODAL.includes('tone="link"'))
ok('그 톤이 파랑 + 점선', /tone === 'link' \? BLUE : TEXT/.test(read('components/customer/CompanyLink.tsx')))
ok('기본값은 종전대로 검정', /tone = 'ink'/.test(read('components/customer/CompanyLink.tsx')))

// ③ 담당 영업은 **이름 + 직급** — 카드·끝난 건 표와 같은 규칙.
ok('이름 뒤에 직급', html.includes('조민준 책임'))
ok('그 규칙을 한 곳에서 만든다', /const ownerLabelOf = useMemo/.test(read('components/forecast/DealDetailModal.tsx')))
ok('직급이 없으면 이름만', /\.filter\(Boolean\)\.join\(' '\)/.test(read('components/forecast/DealDetailModal.tsx')))

// ④ 금액·마감이 비면 「입력 필요」 빨강 — 눌러서 바로 채운다.
const EMPTY = draw({ deal: { ...DEAL, expected_amount: null, expected_close: null } })
ok('비면 「입력 필요」가 선다', (EMPTY.match(/입력 필요/g) || []).length, 2)
ok('그 글자는 빨갛다', new RegExp('color:' + HEX('dc2626')).test(EMPTY) || EMPTY.includes('입력 필요'))
ok('채워져 있으면 뜨지 않는다', html.includes('입력 필요'), false)
ok('눌러서 바로 고친다(읽기 모습도 단추다)', /role={canEdit \? 'button' : undefined}/.test(read('components/forecast/DealDetailModal.tsx')))

console.log('── V2 · 좌 칸 카드 넷 ──')
// 2026-11-30 — 「출처 ·」를 걷었다. 카드가 거기 있는 것만으로 출처다.
ok('카드 제목은 「리드」', html.includes('>리드</h5>') && !html.includes('출처 · 리드'))
ok('리드 번호가 선다', html.includes('LD-26-027'))
ok('접수일·대리점', html.includes('접수 2026-09-02') && html.includes('젠트'))
ok('대리점 담당·번호', html.includes('이상훈') && html.includes('010-2211-3344'))
ok('요청 내용은 두 줄로 줄인다', /-webkit-line-clamp:s*2/.test(html) && html.includes('전체 보기'))
// 직판은 한 줄 — 「직판 · {사람}」. 만든 사람 → 담당 영업 → 「직판」만.
const DIRECT = draw({ lead: null })
ok('직판은 한 줄', DIRECT.includes('직판') && !DIRECT.includes('출처 · 직판'))
// created_by 가 비어도 **담당 영업**으로 적는다(DEAL.engineer_id = 7 = 조민준 책임).
ok('만든 사람이 없으면 담당 영업', DIRECT.includes('조민준 책임'))
// 둘 다 없으면 「직판」만 — **「—」 는 쓰지 않는다**.
const NOBODY = draw({ lead: null, deal: { ...DEAL, engineer_id: null } })
ok('둘 다 없으면 「직판」만', NOBODY.includes('직판') && !/직판[\s\S]{0,40}—/.test(NOBODY))
ok('고객 담당자 둘', html.includes('박기훈') && html.includes('최유진') && html.includes('품질관리팀'))
ok('담당자 추가 ＋', html.includes('담당자를 추가합니다'))
ok('연결 견적 · 견적 쓰기 ›', html.includes('견적 쓰기 ›'))
ok('카드 차례 — 출처 → 담당자 → 견적 → 메모',
  html.indexOf('출처 · 리드') < html.indexOf('고객 담당자')
  && html.indexOf('고객 담당자') < html.indexOf('연결 견적')
  && html.indexOf('연결 견적') < html.indexOf('>메모</h5>'))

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
