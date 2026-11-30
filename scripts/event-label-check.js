// 고객 사건 — **모든 종류에 한글 라벨과 한 줄 요약이 있다** (2026-11-30, 단건 2).
//
//   node scripts/event-label-check.js
//
// ── 왜 ──────────────────────────────────────────────────────────────────────
//   `customer_events` 의 줄은 활동 이력에 그대로 선다. 화면이 그 종류를 모르면
//   `lib/customerEventView.ts` 의 default 로 떨어지는데, 2026-11-30 까지 거기서
//   **payload 를 JSON 으로 뱉고** 있었다 — `{"reason":"…","dealer_id":1767,…}`.
//   읽히지도 않고, 칸을 넘치고, 안쪽 값이 그대로 노출된다.
//
//   구멍은 **SQL 이 쓰는 종류**에서 났다. 코드가 쓰는 종류는 CustomerEventType 에
//   적히니 빠질 일이 없지만, `db/*.sql` 이 직접 insert 하는 종류는 그 목록을 지나지
//   않는다(`quote_dealer_moved` 가 그랬다). 그래서 이 하네스는 **SQL 도 읽는다**.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① CustomerEventType 의 모든 종류에 eventLine 의 case 가 있다.
//   ② 묶음 넷(리드·변경·일·포캐스트)에 적힌 종류는 전부 그 타입 안의 값이다.
//   ③ `db/*.sql` 이 customer_events 에 넣는 event_type 도 전부 그 타입 안에 있다.
//   ④ default 는 **JSON 을 뱉지 않는다** — 「기타 · {종류}」다.
//   ⑤ 실제로 **불러 본다** — 요약 글자가 비어 있지 않고 JSON 꼴이 아니다.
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

const { eventLine } = load(path.join(ROOT, 'lib/customerEventView.ts'))
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n')

const EVENTS = read('lib/customerEvents.ts')
const VIEW = read('lib/customerEventView.ts')

const fails = []
let total = 0
const ok = (name, got, want = true) => {
  total += 1
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
  if (!same) fails.push(name)
}

// ── 목록을 읽어 낸다 ────────────────────────────────────────────────────────
/** CustomerEventType 의 값 전부. 마지막 줄(inquiry_created)까지가 그 타입이다. */
const unionOf = () => {
  const s = EVENTS.indexOf('export type CustomerEventType')
  const last = EVENTS.indexOf("| 'quote_dealer_moved'")
  const end = EVENTS.indexOf('\n\n', last > 0 ? last : s)
  return [...new Set([...EVENTS.slice(s, end).matchAll(/'([a-z_]+)'/g)].map(m => m[1]))]
}
/** `export const NAME: … = [ … ]` 안의 값. */
const setOf = name => {
  const i = EVENTS.indexOf(`export const ${name}`)
  const a = EVENTS.indexOf('= [', i)
  const b = EVENTS.indexOf(']', a)
  return [...new Set([...EVENTS.slice(a, b).matchAll(/'([a-z_]+)'/g)].map(m => m[1]))]
}
const UNION = unionOf()
const CASES = [...new Set([...VIEW.matchAll(/case '([a-z_]+)'/g)].map(m => m[1]))]

console.log('── ① 모든 종류에 라벨이 있다 ──')
ok('종류를 읽어 냈다(스무 가지는 넘는다)', UNION.length >= 20)
ok('eventLine 이 모르는 종류가 없다', UNION.filter(t => !CASES.includes(t)), [])
ok('타입에 없는 case 가 없다', CASES.filter(t => !UNION.includes(t)), [])
ok('SQL 이 쓰는 종류도 타입에 있다', UNION.includes('quote_dealer_moved'))

console.log('── ② 묶음 넷은 타입 안의 값만 쓴다 ──')
for (const name of ['LEAD_EVENT_TYPES', 'CHANGE_EVENT_TYPES', 'WORK_EVENT_TYPES', 'FORECAST_EVENT_TYPES']) {
  ok(`${name} 가 타입 밖 값을 쓰지 않는다`, setOf(name).filter(t => !UNION.includes(t)), [])
}
// 어느 묶음에도 없는 종류는 활동 이력에서 「사건」으로 선다 — 줄은 반드시 보인다.
const grouped = new Set([...setOf('LEAD_EVENT_TYPES'), ...setOf('CHANGE_EVENT_TYPES'), ...setOf('WORK_EVENT_TYPES')])
console.log(`     (묶음 밖 → 「사건」으로 서는 종류: ${UNION.filter(t => !grouped.has(t)).join(', ') || '없다'})`)

console.log('── ③ db/*.sql 이 넣는 종류도 빠짐없이 ──')
const sqlTypes = new Set()
for (const name of fs.readdirSync(path.join(ROOT, 'db')).filter(f => f.endsWith('.sql'))) {
  const sql = read(`db/${name}`)
  // `insert into … customer_events (…)` 뒤에 오는 글자 값들 가운데 event_type 꼴을 집는다.
  for (const m of sql.matchAll(/insert\s+into\s+(?:public\.)?customer_events[\s\S]{0,900}?;/gi)) {
    for (const q of m[0].matchAll(/'([a-z][a-z_]{4,})'/g)) {
      // 주석 줄(-- …)에 적힌 것은 세지 않는다.
      const lineStart = m[0].lastIndexOf('\n', q.index) + 1
      if (m[0].slice(lineStart, q.index).trimStart().startsWith('--')) continue
      sqlTypes.add(q[1])
    }
  }
}
// customer_events 에 넣는 문장 안의 글자 가운데, **종류 자리에 올 수 있는 것**만 견준다 —
// payload 의 열쇠 이름(reason·doc 등)은 jsonb_build_object 안에 있어 걸러 낸다.
const sqlEventTypes = [...sqlTypes].filter(t => UNION.includes(t) || /_(moved|changed|created|deleted|restored|edited|merged|linked|closed|requested)$/.test(t))
console.log(`     SQL 이 쓰는 종류: ${sqlEventTypes.join(', ') || '없다'}`)
ok('그 종류가 전부 타입 안에 있다', sqlEventTypes.filter(t => !UNION.includes(t)), [])
ok('전부 라벨이 있다', sqlEventTypes.filter(t => !CASES.includes(t)), [])

console.log('── ④ default 는 JSON 을 뱉지 않는다 ──')
// 주석은 걷고 본다 — 머리말이 「전에는 JSON.stringify 였다」고 적고 있다.
const noComment = s => s.split('\n').filter(l => {
  const t = l.trim()
  return !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*')
}).join('\n')
const tail = noComment(VIEW.slice(VIEW.lastIndexOf('default:')))
ok('JSON.stringify 가 없다', /JSON\.stringify/.test(tail), false)
ok('「기타」로 적는다', /label: '기타'/.test(tail))
ok('종류 이름을 제목에 둔다', /title: e\.event_type/.test(tail))

console.log('── ⑤ 실제로 불러 본다 ──')
const line = (type, payload) => eventLine({ id: 1, customer_id: 1, event_type: type, occurred_at: '2026-11-30', actor_engineer_id: null, payload })
const looksJson = s => /^[[{]/.test(String(s).trim())

// 모든 종류를 **빈 payload 로** 불러도 라벨이 서고 JSON 이 새지 않는다.
const emptyBad = UNION.filter(t => {
  const l = line(t, {})
  return !l.label || looksJson(l.label) || looksJson(l.body) || looksJson(l.title)
})
ok('빈 payload 로도 모든 종류가 라벨을 갖는다', emptyBad, [])

// 모르는 종류 — 「기타 · {종류}」.
const unknown = line('something_new_20261201', { dealer_id: 7, doc: 'docs/x.md' })
ok('모르는 종류의 라벨', unknown.label, '기타')
ok('모르는 종류의 제목은 종류 이름', unknown.title, 'something_new_20261201')
ok('payload 가 JSON 으로 새지 않는다', unknown.body, '')
ok('사람이 쓴 글은 꺼내 보여 준다', line('something_new', { reason: '까닭입니다' }).body, '까닭입니다')

// 견적 이관 — 「견적 5건 대리점 이관 · CMJ20261104-A 외 4」.
const moved = line('quote_dealer_moved', {
  reason: '사명 칸에 대리점 자신이 들어가 있던 견적을 대리점 칸으로 옮김',
  dealer_id: 1767,
  quotes: [
    { quote_id: 11, quote_number: 'CMJ20261104-A' }, { quote_id: 12, quote_number: 'CMJ20261104-B' },
    { quote_id: 13, quote_number: 'CMJ20261105-A' }, { quote_id: 14, quote_number: 'CMJ20261106-A' },
    { quote_id: 15, quote_number: 'CMJ20261110-A' },
  ],
})
ok('견적 이관 라벨', moved.label, '견적 이관')
ok('견적 이관 제목 — 첫째 외 N', moved.title, 'CMJ20261104-A 외 4')
ok('견적 이관 내용에 건수가 있다', moved.body.startsWith('견적 5건을 대리점 칸으로 옮겼습니다'))
ok('한 건이면 「외 N」을 붙이지 않는다',
  line('quote_dealer_moved', { quotes: [{ quote_number: 'CMJ20261104-A' }] }).title, 'CMJ20261104-A')

// 장비 — 추가 · 이동 · 수정 세 갈래.
ok('장비 추가', line('device_edited', { mode: 'add', device: 'SURFCOM' }).label, '장비 추가')
ok('장비 이동 라벨', line('device_edited', { mode: 'moved', device_id: 9, note: '장비 이동 L1 → 본딩1실' }).label, '장비 이동')
ok('장비 이동 내용이 note 를 쓴다',
  line('device_edited', { mode: 'moved', device_id: 9, note: '장비 이동 L1 → 본딩1실' }).body, '장비 이동 L1 → 본딩1실')
ok('장비 이동 제목은 번호로 떨어진다',
  line('device_edited', { mode: 'moved', device_id: 9, note: 'x' }).title, '#9')
ok('장비 수정은 종전대로', line('device_edited', { device: 'A', changes: [{ label: '상태', before: '가', after: '나' }] }).body, '상태 가 → 나')

if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 사건 라벨 전수(검사 ${total}개 · 실패 0 · 종류 ${UNION.length}가지)`)
