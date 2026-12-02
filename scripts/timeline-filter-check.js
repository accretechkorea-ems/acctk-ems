/**
 * 활동 이력 **필터**와 회사 카드 **포캐스트 블록**의 규칙.
 *
 * 여기서 지키는 약속
 *   · 전부 고른 것은 「좁히지 않음」이다 — 칩도 없고 줄도 하나 안 빠진다.
 *   · 아무것도 고르지 않으면 0건이다(전부 고른 것과 같게 보지 않는다).
 *   · 사업장으로 좁히면 사업장 없는 줄이 빠지고, 기간으로 좁히면 날짜 없는 줄이 빠진다.
 *   · 칩을 마지막 하나까지 지우면 그 묶음은 **전부 고른 상태**로 돌아간다(0건으로 떨어지지 않게).
 *   · 포캐스트 블록은 「진행 중」만 센다 — 실주·closed_at 은 빠지고 수주는 남는다.
 */
const load = module.require.bind(module)
const path = load('path')
const fs = load('fs')
const Module = load('module')
const ts = load('typescript')
const ROOT = path.resolve(__dirname, '..')

// '@/…' 를 프로젝트 뿌리로 돌려 주고, .ts 를 그 자리에서 자바스크립트로 바꿔 읽는다
// (다른 하네스와 같은 방식 — scripts/customer-events-check.js).
const origResolve = Module._resolveFilename
Module._resolveFilename = function (request, ...rest) {
  if (request.startsWith('@/')) request = path.join(ROOT, request.slice(2))
  return origResolve.call(this, request, ...rest)
}
require.extensions['.ts'] = (mod, filename) => {
  const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: filename,
  }).outputText
  mod._compile(out, filename)
}

const F = load(path.join(ROOT, 'lib', 'timelineFilter.ts'))
const C = load(path.join(ROOT, 'lib', 'companyForecast.ts'))

let fail = 0
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (ok) console.log(`OK   ${name}  got=${JSON.stringify(got)}`)
  else { fail++; console.error(`FAIL ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`) }
}

/** 참이어야 하는 것 한 줄 — eq 와 같은 장부(fail)를 쓴다. */
const ok = (name, cond) => eq(name, !!cond, true)

// 2026-11-23: 「변경」 종류가 늘었다(화면에서 고친 자국). 기본 필터에서는 꺼져 있다.
const KINDS = ['영업', '서비스', '견적', '의뢰', '포캐스트', '홀딩', '리드', '사건', '변경']
const SITES = [11, 22, 33]
const siteName = id => ({ 11: '제천 1공장', 22: '경주공장', 33: '제천 2공장' })[id] ?? ''
const rows = [
  { kind: '서비스', date: '2026-11-17', siteId: 11 },
  { kind: '서비스', date: '2026-10-16', siteId: 33 },
  { kind: '견적', date: '2026-11-02', siteId: 11 },
  { kind: '영업', date: '2026-09-01', siteId: 22 },
  { kind: '포캐스트', date: '2026-11-18', siteId: 11 },
  { kind: '서비스', date: null, siteId: 22 },      // 날짜 미상 — 옛 이관 자료
  { kind: '사건', date: '2026-08-01', siteId: null }, // 사업장이 없는 줄
]
const avail = { kinds: KINDS, siteIds: SITES }

console.log('── 좁히지 않음 ──')
const all = F.allSelected(KINDS, SITES)
eq('전부 고르면 한 줄도 안 빠진다', F.applyFilter(rows, all, avail).length, rows.length)
eq('전부 고르면 칩이 없다', F.filterChips(all, avail, siteName).length, 0)
eq('종류를 좁혔는가', F.narrowsKind(all, KINDS), false)
eq('사업장을 좁혔는가', F.narrowsSite(all, SITES), false)

console.log('\n── 종류 ──')
const onlyService = { ...all, kinds: ['서비스'] }
eq('서비스만', F.applyFilter(rows, onlyService, avail).length, 3)
eq('칩 하나', F.filterChips(onlyService, avail, siteName).map(c => c.label), ['서비스'])
eq('둘 고르면 둘 다 센다', F.applyFilter(rows, { ...all, kinds: ['서비스', '견적'] }, avail).length, 4)
eq('아무것도 고르지 않으면 0건', F.applyFilter(rows, { ...all, kinds: [] }, avail).length, 0)
eq('종류별 건수', F.countByKind(rows), { 영업: 1, 서비스: 3, 견적: 1, 의뢰: 0, 포캐스트: 1, 홀딩: 0, 리드: 0, 사건: 1, 변경: 0 })

console.log('\n── 사업장 ──')
const onlySite11 = { ...all, siteIds: [11] }
eq('제천 1공장만', F.applyFilter(rows, onlySite11, avail).length, 3)
eq('사업장 없는 줄은 빠진다', F.applyFilter(rows, onlySite11, avail).some(r => r.siteId == null), false)
eq('사업장별 건수', [...F.countBySite(rows).entries()].sort(), [[11, 3], [22, 2], [33, 1]])
eq('칩 이름은 사업장명', F.filterChips(onlySite11, avail, siteName).map(c => c.label), ['제천 1공장'])

console.log('\n── 기간 ──')
eq('11월만', F.applyFilter(rows, { ...all, from: '2026-11-01', to: '2026-11-30' }, avail).length, 3)
eq('날짜 없는 줄은 빠진다',
  F.applyFilter(rows, { ...all, from: '2000-01-01', to: '2099-12-31' }, avail).length, rows.length - 1)
eq('시작만', F.applyFilter(rows, { ...all, from: '2026-11-01' }, avail).length, 3)
eq('종료만', F.applyFilter(rows, { ...all, to: '2026-09-30' }, avail).length, 2)
eq('기간 칩 글자', F.filterChips({ ...all, from: '2026-01-01' }, avail, siteName)[0].label, '2026-01-01 이후')

console.log('\n── 겹쳐 고르기 ──')
const both = { ...all, kinds: ['서비스'], siteIds: [11] }
eq('서비스 + 제천 1공장', F.applyFilter(rows, both, avail).length, 1)
eq('칩 둘', F.filterChips(both, avail, siteName).map(c => c.label), ['서비스', '제천 1공장'])

console.log('\n── 칩 지우기 ──')
const chips = F.filterChips(both, avail, siteName)
const afterKind = F.dropChip(both, chips[0], avail)
eq('종류 칩을 지우면 종류는 전부로', F.narrowsKind(afterKind, KINDS), false)
eq('사업장은 그대로 좁혀 있다', F.narrowsSite(afterKind, SITES), true)
const afterSite = F.dropChip(both, chips[1], avail)
eq('사업장 칩을 지우면 사업장은 전부로', F.narrowsSite(afterSite, SITES), false)
eq('기간 칩을 지우면 기간이 빈다',
  F.dropChip({ ...all, from: '2026-01-01', to: '2026-12-31' }, { key: 'period', label: '', drop: { period: true } }, avail).from, '')

console.log('\n── 포캐스트 줄 — 생성·종료 둘뿐 ──')
// 영업 기회 한 건은 활동 이력에 **두 줄**을 낼 수 있다: 만든 날, 끝난 날.
// 전에는 「고침」 줄(updated_at)이 하나 더 있었다 — 제목·금액만 고쳐도 올라가는 시각이라
// 활동이 아닌데 줄로 섰다(2026-11-22 에 걷었다). 집계·필터는 줄을 세므로 함께 맞는다.
const TL = fs.readFileSync(path.join(ROOT, 'components', 'customer', 'ActivityTimeline.tsx'), 'utf8')
const read0 = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const code = TL.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
eq('포캐스트 줄에 updated_at 을 쓰지 않는다', /updated_at/.test(code), false)
eq('「고침」 꼬리표가 없다', /고침/.test(code), false)
eq('만든 줄이 있다', code.includes('key: `op-${o.opportunity_id}`'), true)
eq('종료 줄이 있다', code.includes('key: `op-${o.opportunity_id}-cl`'), true)
eq('고침 줄은 없다', code.includes('-up`'), false)

// 두 줄짜리 포캐스트 한 건이 집계·필터에 어떻게 잡히는가.
const fcRows = [
  { kind: '포캐스트', date: '2026-03-02', siteId: 11 },  // 만든 날
  { kind: '포캐스트', date: '2026-09-09', siteId: 11 },  // 끝난 날
  { kind: '서비스', date: '2026-05-05', siteId: 11 },
]
eq('종류별 건수 — 포캐스트 2', F.countByKind(fcRows).포캐스트, 2)
eq('활동 이력 N — 좁히지 않으면 셋', F.applyFilter(fcRows, F.allSelected(KINDS, SITES), avail).length, 3)
eq('포캐스트만 고르면 둘', F.applyFilter(fcRows, { ...F.allSelected(KINDS, SITES), kinds: ['포캐스트'] }, avail).length, 2)
eq('기간으로 끝난 날만 남기면 하나',
  F.applyFilter(fcRows, { ...F.allSelected(KINDS, SITES), from: '2026-06-01', to: '2026-12-31' }, avail)
    .filter(r => r.kind === '포캐스트').length, 1)
console.log('\n── 포캐스트 블록 ──')
const op = (id, stage, amount, close, closedAt) => ({
  opportunity_id: id, customer_id: 11, engineer_id: 1, title: `건 ${id}`, stage,
  expected_amount: amount, expected_close: close, lost_reason: null, lost_note: null,
  closed_at: closedAt ?? null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  engineers: { name: '양정모', position: '책임' },
})
const ops = [
  op(1, '상담', 85000000, '2027-03-31'),
  op(2, '견적제출', 40000000, '2026-12-31'),
  op(3, '실주', 99000000, '2026-12-31'),            // 끝난 건
  op(4, '수주', 10000000, '2026-11-30'),            // 수주는 아직 진행 중
  op(5, '협상', 70000000, '2026-10-31', '2026-10-31T00:00:00Z'), // closed_at 이 찍힌 건
]
const block = C.companyForecast({ opportunities: ops, siteName: () => '제천 1공장' })
eq('진행 중만 센다', block.count, 3)
eq('합계도 진행 중만', block.total, 85000000 + 40000000 + 10000000)
eq('금액 큰 순', block.lines.map(l => l.id), [1, 2, 4])
eq('예정 시기는 달로', block.lines[0].when, '2027 3월')
eq('담당자는 이름 직급', block.lines[0].owner, '양정모 책임')
eq('줄 수는 limit 만큼', C.companyForecast({ opportunities: ops, limit: 2 }).lines.length, 2)
eq('진행 중이 없으면 빈 블록', C.companyForecast({ opportunities: [op(9, '실주', 1, '2026-01-31')] }), { count: 0, total: 0, lines: [] })
eq('예정 시기가 비면 빈 글자', C.whenLabel(null), '')
eq('이상한 값도 빈 글자', C.whenLabel('2026-13-31'), '')

console.log('\\n── 활동 이력 행의 ✎ ──')
/**
 * 2026-11-30 — ✎ 는 **호버·포커스 때만 보이고 자리는 늘 차지한다**.
 * 감췄다 그리면 나타나는 순간 줄이 밀려 목록이 들썩이므로, 고정 폭 자리를 비워 두고
 * **보이기만** 껐다 켠다(.row-act — opacity 0 → 1, 120ms). 크기는 줄 안 한 벌인 24.
 * 툴팁은 IconButton 이 스스로 감싼다(공용 Tooltip).
 */
// 위 110줄에서 이미 읽어 둔 그 파일이다 — 다시 읽지 않는다.
const CSS2 = fs.readFileSync(path.join(ROOT, 'app/globals.css'), 'utf8')
ok('조건부로 그렸다 지웠다 하지 않는다', !/item[.]onEdit && hovered/.test(TL))
ok('기본은 안 보인다 — .row-act 를 두른다', /className="row-act"/.test(TL))
ok('호버·포커스 때 보인다(120ms)', /\.row-act \{[\s\S]{0,80}opacity: 0;[\s\S]{0,80}transition: opacity 120ms/.test(CSS2) && /\.tl-row:hover \.row-act/.test(CSS2) && /\.tl-row:focus-within \.row-act/.test(CSS2))
ok('줄이 그 이름을 쓴다', /className="tl-row"/.test(TL))
ok('폭은 고정 — 보이든 안 보이든 그대로', /const ICON_SLOT = ICON_BUTTON_SM/.test(TL) && /width: ICON_SLOT, height: ICON_SLOT/.test(TL))
ok('크기는 24(줄 안 한 벌)', /<EditIconButton size="sm"/.test(TL))
ok('겹쳐 띄우던 절대 자리를 걷었다', !/position: 'absolute', top: 6, right: 4/.test(TL))
ok('툴팁 글은 그대로다', TL.includes('label=' + String.fromCharCode(34) + '영업 기록 수정' + String.fromCharCode(34)))
ok('✎ 의 눌림이 줄로 번지지 않는다', /onClick={e => e[.]stopPropagation[(][)]}/.test(TL))
ok('행 호버 회색 띠는 그대로', /onMouseEnter={e => { if [(]clickable[)]/.test(TL))
console.log('\n── 작성자 — 종류마다 어느 칸을 보는가 (2026-12-02) ──')
/**
 * ── 무엇이 틀렸었나 ───────────────────────────────────────────────────
 *   활동 이력은 여덟 군데에서 오고 표마다 작성자 칸 이름이 다르다(engineer_id ·
 *   created_by · actor_engineer_id). 화면이 종류마다 따로 적다 보니 **적지 않은 종류는
 *   빈 칸으로** 섰다 — 의뢰서 줄은 owner 가 빈 글자였고, 사건 줄은 「배정된 사람」이
 *   작성자 자리에 앉았다.
 *
 * ── 지금 지키는 것 ───────────────────────────────────────────────────
 *   매핑 표가 **한 곳**(lib/timelineAuthor.ts)이고, 종류 아홉이 모두 칸을 지정한다.
 *   못 찾으면 **빈 글자**다 — 「-」·「—」를 적지 않는다.
 */
const A = load(path.join(ROOT, 'lib', 'timelineAuthor.ts'))

// 필터의 종류 아홉이 모두 표에 있다 — 하나라도 빠지면 그 줄이 빈 칸으로 선다.
eq('종류마다 작성자 칸이 지정돼 있다',
  KINDS.filter(k => (A.TIMELINE_AUTHOR_FIELDS[k] ?? []).length === 0), [])
eq('포캐스트 타임라인 종류도 다 있다',
  ['activity', 'quote', 'task', 'stage', 'lost', 'life'].filter(k => (A.DEAL_AUTHOR_FIELDS[k] ?? []).length === 0), [])

// 칸을 차례로 본다 — 먼저 적은 것이 이긴다.
eq('의뢰서는 만든 사람', A.authorIdOf('의뢰', { created_by: 7, requested_by: 9 }), 7)
eq('만든 사람이 없으면 시킨 사람', A.authorIdOf('의뢰', { requested_by: 9 }), 9)
eq('사건은 그 일을 한 사람', A.authorIdOf('사건', { actor_engineer_id: 4 }), 4)
eq('단계는 옮긴 사람', A.dealAuthorId('stage', { changed_by: 5 }), 5)
eq('아무 칸도 없으면 없음', A.authorIdOf('사건', { payload: {} }), null)
eq('0 이나 음수는 사람이 아니다', A.authorIdOf('견적', { engineer_id: 0 }), null)

// 글자 — 「이름 직급」, 직급이 없으면 이름만. 못 찾으면 **빈 글자**다.
eq('이름 직급', A.personLabelOf({ name: '홍길동', position: '책임' }), '홍길동 책임')
eq('직급이 없으면 이름만', A.personLabelOf({ name: '홍길동' }), '홍길동')
eq('사람이 없으면 빈 글자', A.personLabelOf(null), '')
eq('조인해 온 사람이 정본이다',
  A.timelineAuthor('견적', { engineer_id: 9 }, () => '김철수 선임', { name: '홍길동', position: '책임' }),
  '홍길동 책임')
eq('조인이 없으면 번호로 찾는다',
  A.timelineAuthor('의뢰', { created_by: 7 }, (id) => (id === 7 ? '임꺽정 수석' : ''), null),
  '임꺽정 수석')
eq('아무것도 없으면 빈 글자', A.timelineAuthor('사건', {}, () => '아무개', null), '')

// 화면 — 의뢰서 줄과 사건 줄이 그 표를 지난다.
ok('의뢰서 줄에 작성자가 선다', /owner: timelineAuthor\('의뢰'/.test(TL))
ok('사건 줄은 그 일을 한 사람을 쓴다', /owner: timelineAuthor\('사건'/.test(TL))
ok('빈 칸에 「-」를 적지 않는다', !/return h\.visitor \?\? '-'/.test(TL))
// 포캐스트 모달도 같은 표를 쓰고, 작성자를 **날짜 아래 오른쪽**에 적는다.
{
  const DEAL = fs.readFileSync(path.join(ROOT, 'lib', 'dealTimeline.ts'), 'utf8')
  const MODAL = fs.readFileSync(path.join(ROOT, 'components', 'forecast', 'DealDetailModal.tsx'), 'utf8')
  ok('포캐스트 타임라인도 표를 지난다', /dealAuthorId\(kind, row/.test(DEAL) && !/nameOf\(deal\.engineer_id\)/.test(DEAL))
  ok('작성자가 날짜 아래 오른쪽이다', /\{r\.who && <span style=\{\{ marginLeft: 'auto'/.test(MODAL))
}

console.log('\n── 자동 필터 금지 (2026-12-02) ──')
/**
 * 들어온 길이 필터를 넣던 두 자리를 걷었다 —
 *   initialSiteIds  사업장 화면에서 ← 로 돌아오면 그 사업장 칩을 켜 둠(「화성공장 ✕」).
 *   forecastOnlyAt  회사 카드의 「전체 보기」가 종류를 포캐스트만으로 맞춤.
 * 사람이 걸지 않은 조건이 서 있으면 목록이 거짓말을 한다 — 「왜 몇 건밖에 없지」가 그것이다.
 * 필터는 **사람이 필터 창에서 건 것만**이고, 처음은 늘 전체다.
 */
ok('진입 경로가 넣던 prop 이 없다', /initialSiteIds|forecastOnlyAt/.test(TL), false)
{
  const PANE = fs.readFileSync(path.join(ROOT, 'components', 'home', 'list', 'CompanyPane.tsx'), 'utf8')
  ok('넘기던 쪽에도 없다', /initialSiteIds|forecastOnlyAt|focusSiteId/.test(PANE), false)
}
// 처음 상태는 **전부 고른 것**이다(기본으로 꺼 두는 「변경」만 빼고).
{
  const base = F.allSelected(['영업', '견적', '변경'], [11, 22])
  eq('처음은 전체', [base.kinds, base.siteIds, base.businesses, base.from, base.to],
    [['영업', '견적'], [11, 22], ['20', '80'], '', ''])
}

console.log('\n── 사업(20 · 80) — 판정은 한 곳에서 (2026-12-02) ──')
/**
 * 한 사업장에 20(계측)과 80(반도체) 일이 함께 쌓인다. 가려 볼 수 없으면 눈으로 훑어야 한다.
 *   견적                         견적 종류(quotes.form_kind).
 *   서비스·수리·의뢰·포캐스트·리드  연결 장비의 계열(lib/equipmentMaster).
 *   어느 쪽도 아닌 줄              **둘 다**에 보인다 — 한쪽으로 접으면 다른 쪽에서 사라진다.
 */
const B = load(path.join(ROOT, 'lib', 'timelineBusiness.ts'))
eq('사업 둘', [...B.BUSINESSES], ['20', '80'])
// 견적 종류 — 2026-12-02 읽기 확인: general20 · equip80 · parts80 · null 넷이다.
eq('general20 → 20', B.businessOfFormKind('general20'), '20')
eq('equip80 → 80', B.businessOfFormKind('equip80'), '80')
eq('parts80 → 80', B.businessOfFormKind('parts80'), '80')
eq('모르는 값은 둘 다', B.businessOfFormKind(null), null)
// 장비 이름 — 마스터에 걸리면 그 계열, 걸리지 않으면 20(마스터는 80 장비만 담는다).
{
  const master = { empty: false, lineups: [
    { id: 1, name: 'SURFCOM', line: '80', models: [{ id: 11, name: 'SURFCOM NEX 030', configs: [] }] },
    { id: 2, name: 'CMM', line: '20', models: [] },
  ] }
  eq('계열 이름으로 걸린다', B.businessOfDeviceName('SURFCOM 1800', master), '80')
  // 「SURFCOM」과 「SURFCOM NEX 030」이 둘 다 걸리면 **긴 쪽**이 맞다.
  eq('긴 이름이 이긴다', B.businessOfDeviceName('SURFCOM NEX-030', master), '80')
  eq('20 계열이면 20', B.businessOfDeviceName('CMM 500', master), '20')
  eq('마스터에 없으면 20', B.businessOfDeviceName('어떤 장비', master), '20')
  eq('이름이 없으면 둘 다', B.businessOfDeviceName('', master), null)
  // 마스터를 못 읽었으면 판정하지 않는다 — 전부 20 으로 접으면 80 줄이 사라진다.
  eq('마스터가 비면 둘 다', B.businessOfDeviceName('SURFCOM', { empty: true, lineups: [] }), null)
}
// 거르기 — 둘 다면 안 걸리고, 모르는 줄은 늘 든다.
ok('둘 다면 안 걸린다', B.inBusiness({ business: '20' }, ['20', '80']))
ok('고른 쪽만 든다', B.inBusiness({ business: '80' }, ['80']) && !B.inBusiness({ business: '20' }, ['80']))
ok('모르는 줄은 늘 든다', B.inBusiness({ business: null }, ['80']))
ok('좁혔는지', B.narrowsBusiness(['80']) && !B.narrowsBusiness(['20', '80']))
// 건수 — 모르는 줄은 **둘 다에 센다**(어느 쪽을 골라도 보이기 때문이다).
eq('사업별 건수', B.countByBusiness([{ business: '20' }, { business: '80' }, { business: null }]),
  { '20': 2, '80': 2 })

// 필터가 그 판정을 지난다.
{
  const rows = [
    { kind: '견적', date: '2026-11-01', siteId: 11, business: '20' },
    { kind: '서비스', date: '2026-11-02', siteId: 11, business: '80' },
    { kind: '사건', date: '2026-11-03', siteId: 11, business: null },
  ]
  const avail = { kinds: ['견적', '서비스', '사건'], siteIds: [11] }
  const pick = (businesses) => F.applyFilter(rows, { ...F.allSelected(avail.kinds, avail.siteIds), businesses }, avail).map(r => r.kind)
  eq('둘 다 — 셋 그대로', pick(['20', '80']), ['견적', '서비스', '사건'])
  eq('80 만 — 서비스와 사건', pick(['80']), ['서비스', '사건'])
  eq('20 만 — 견적과 사건', pick(['20']), ['견적', '사건'])
}
// 칩 — 둘 다면 칩이 없고, 좁히면 고른 것만 선다. 마지막 칩을 지우면 둘 다로 돌아간다.
{
  const avail = { kinds: ['견적'], siteIds: [] }
  const f = { ...F.allSelected(avail.kinds, avail.siteIds), businesses: ['80'] }
  const chips = F.filterChips(f, avail, () => '')
  eq('사업 칩이 선다', chips.filter(c => c.key.startsWith('biz:')).map(c => c.label), ['80'])
  eq('둘 다면 칩이 없다', F.filterChips({ ...f, businesses: ['20', '80'] }, avail, () => '').filter(c => c.key.startsWith('biz:')), [])
  const back = F.dropChip(f, chips.find(c => c.key === 'biz:80'), avail)
  eq('마지막 칩을 지우면 둘 다', back.businesses, ['20', '80'])
}
// 화면 — 필터 창에 「사업」 줄이 서고, 줄마다 사업이 매겨진다.
ok('필터 창에 사업 줄', /사업$/m.test(read0('components/customer/TimelineFilterModal.tsx'))
  && /BUSINESSES\.map\(b =>/.test(read0('components/customer/TimelineFilterModal.tsx')))
ok('견적 줄은 견적 종류로', /business: businessOfFormKind\(/.test(TL))
ok('서비스·홀딩·의뢰 줄은 장비 계열로', (TL.match(/business: bizOfDevice\(/g) ?? []).length >= 3)
ok('사건·변경·리드는 둘 다', /business: null,/.test(TL))

console.log('\n── 포캐스트의 사업 칸 (2026-12-02) ──')
/**
 * 포캐스트 줄에는 장비도 견적 종류도 없다 — 판정할 거리가 없어 **칸**으로 들고 있는다
 * (db/opportunity_business_20261202.sql). 사람이 고르지 않으면 걸려 있는 것에서 짐작한다.
 */
const FB = load(path.join(ROOT, 'lib', 'forecastBusiness.ts'))
{
  const master = { empty: false, lineups: [{ id: 1, name: 'SURFCOM', line: '80', models: [] }] }
  // ① 연결 견적의 종류가 가장 세다.
  eq('견적이 20 하나면 20', FB.guessBusiness({ formKinds: ['general20'] }, master), '20')
  eq('견적이 80 둘이면 80', FB.guessBusiness({ formKinds: ['equip80', 'parts80'] }, master), '80')
  // 둘이 섞였으면 **짐작하지 않는다** — 반을 맞히는 것보다 비우는 쪽이 낫다.
  eq('섞였으면 비운다', FB.guessBusiness({ formKinds: ['general20', 'equip80'] }, master), null)
  // ② 견적이 없으면 이름으로.
  eq('이름으로 짐작한다', FB.guessBusiness({ names: ['SURFCOM NEX 030'] }, master), '80')
  eq('짐작할 거리가 없으면 비운다', FB.guessBusiness({ names: [''] }, master), null)
  // 견적이 이름보다 세다.
  eq('견적이 이름을 이긴다', FB.guessBusiness({ formKinds: ['general20'], names: ['SURFCOM'] }, master), '20')
}
eq('받은 값을 사업으로 읽는다', [FB.toBusiness('20'), FB.toBusiness('80'), FB.toBusiness('90'), FB.toBusiness(null)],
  ['20', '80', null, null])
ok('칸 없음을 알아본다', FB.businessColumnMissing({ code: '42703' }) && FB.businessColumnMissing({ code: 'PGRST204' })
  && !FB.businessColumnMissing({ code: '23505' }))

// SQL — 값 둘 + null 허용 + [0단계] + 알림.
{
  const SQL = read0('db/opportunity_business_20261202.sql')
  ok('칸 하나를 더한다', /add column if not exists business text/.test(SQL))
  ok('값은 둘뿐이고 null 을 허용한다', /check \(business is null or business in \('20', '80'\)\)/.test(SQL))
  ok('[0단계] 조회가 있다', /\[0단계\]/.test(SQL) && /information_schema\.columns/.test(SQL))
  ok('스키마를 깨운다', /notify pgrst, 'reload schema'/.test(SQL))
  // 백필은 기본으로 돌리지 않는다 — 짐작을 사실로 굳히지 않는다.
  ok('백필은 주석이다', /백필은 하지 않는다/.test(SQL) && /--   update public\.sales_opportunities/.test(SQL))
  ok('APPLIED.md 에 적어 두었다', /opportunity_business_20261202\.sql/.test(read0('db/APPLIED.md')))
}
// 화면 — 등록 창·상세 모달·칸반 카드.
{
  const CREATE = read0('components/forecast/OpportunityCreateModal.tsx')
  const DETAIL = read0('components/forecast/DealDetailModal.tsx')
  const CARD = read0('components/pipeline/OpportunityCard.tsx')
  ok('등록 창에 드롭다운', /<Lb>사업<\/Lb>/.test(CREATE) && /BUSINESSES\.map\(b =>/.test(CREATE))
  ok('등록 창이 짐작해 채운다', /guessBusiness\(\{ names: \[kind, title, requestNote\] \}, bizMaster\)/.test(CREATE))
  // 한 번 손대면 더 짐작하지 않는다 — 고른 것을 되돌리지 않는다.
  ok('고른 뒤에는 짐작하지 않는다', /if \(businessTouched\) return/.test(CREATE))
  ok('상세 모달에 드롭다운', /<span style=\{labelStyle\}>사업<\/span>/.test(DETAIL))
  // 칸이 아직 없으면 그 줄을 세우지 않는다(골라도 담기지 않는 칸을 보여 주지 않는다).
  ok('칸이 없으면 줄이 서지 않는다', /\{hasBusinessColumn && \(<>/.test(DETAIL))
  ok('칸반 카드에 작은 칩', /\{business && \(/.test(CARD) && /borderRadius: R\.pill, background: NEUTRAL_BG/.test(CARD))
}

if (fail > 0) { console.error(`\n실패 ${fail}건`); process.exit(1) }
console.log('\n모두 통과')
