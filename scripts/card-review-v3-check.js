// 명함 검토 **V3** — 머리줄 하나 · 칩 필터 · 하단 바 제거 · 떠나면 사라진다 (2026-12-03).
//
//   node scripts/card-review-v3-check.js
//
// 시안: docs/design/card-review-v3.html
//
// ── 무엇을 바꿨나 ──────────────────────────────────────────────────────────
//   ① **셋으로 흩어진 머리를 하나로.** 좌 목록 머리(파일명·진행) · 하단 바(집계·단추) ·
//     목록 위 띠(검토 대기 N장)가 따로 있었다. 화면을 처음 본 사람이 어디를 봐야
//     하는지 알 수 없었다. 머리줄 하나로 모으고 **하단 바를 없앴다.**
//   ② **집계를 누를 수 있게.** 259쪽에서 실패가 106장 나왔을 때 그 106장을 찾는 길이
//     없었다 — 목록은 쪽 순서로 259줄이다. 숫자를 칩으로 만들면 그 수가 곧 길이 된다.
//   ③ **「이어서」를 걷었다.** 떠나도 draft 가 남아 이어 볼 수 있었는데, 쪽 이미지는
//     메모리뿐이라 글자만 보며 검토해야 했고 아무도 치우지 않아 **쌓이기만 했다.**
//     이제 떠나면 묻고 지운다. 옛 draft 는 db/cards_draft_cleanup_20261203.sql.
//
// ※ 열쇠 없이 서버 없이 돈다 — 글자와 순수 함수만 본다.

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

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
const code = p => read(p)
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')

let fails = 0
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}
const eq = (name, got, want) => {
  const good = JSON.stringify(got) === JSON.stringify(want)
  if (!good) fails++
  console.log(`${good ? 'OK  ' : 'FAIL'} ${name}`)
  if (!good) console.log(`       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
}

const V = load(path.join(ROOT, 'lib/cardReview.ts'))
const PAGE = code('app/cards/import/page.tsx')
const PAGE_RAW = read('app/cards/import/page.tsx')
const CARDS = code('app/cards/page.tsx')

console.log('── ① 머리줄 하나 · 하단 바 없음 ──')
ok('시안이 저장소에 있다', fs.existsSync(path.join(ROOT, 'docs/design/card-review-v3.html')))
ok('머리줄이 56 높이로 선다', /\.\.\.card, height: 56, flexShrink: 0/.test(PAGE))
ok('파일명이 머리줄에 있다', /\{fileName \|\| '검토 대기'\}/.test(PAGE))
ok('진행 막대가 있다', /width: `\$\{totalPages > 0 \? Math\.round\(\(readDone \/ totalPages\) \* 100\) : 0\}%`/.test(PAGE))
ok('막대 폭은 시안대로 160', /width: 160, height: 6, flexShrink: 0/.test(PAGE))
/** ⚠ 하단 바가 돌아오면 머리줄과 둘이 같은 일을 한다 — 그 자리를 못 박는다. */
ok('하단 바가 **없다**', !/\{\/\* 하단 바 \*\/\}/.test(PAGE_RAW) && !/tallyLabel\(/.test(PAGE),
  '집계는 칩이 되었고 단추는 머리줄로 올라갔다')
ok('「이 묶음 버리기」가 없다', !/이 묶음 버리기/.test(PAGE))
// 단추 셋은 머리줄에 있다 — 등록이 맨 오른쪽, 명함 주인이 그 **왼쪽**이다.
{
  const iRetry = PAGE.indexOf('retryAllLabel(tally.failed)')
  const iAll = PAGE.indexOf('approveAllLabel(tally.wait)')
  const iOwner = PAGE.indexOf('명함 주인')
  const iReg = PAGE.indexOf('registerLabel(tally.approved)')
  ok('넷이 다 있다', [iRetry, iAll, iOwner, iReg].every(i => i > 0))
  ok('실패 다시 읽기 → 전부 승인 → 명함 주인 → 등록 차례다',
    iRetry < iAll && iAll < iOwner && iOwner < iReg)
}
ok('읽기 비용도 머리줄에 있다', /costLabel\(session\.usage\)/.test(PAGE))
ok('멈추기·이어서 읽기는 그대로다', /\{PAUSE_LABEL\}/.test(PAGE) && /\{RESUME_LABEL\}/.test(PAGE),
  '같은 탭 안에서 읽기를 멈추는 길은 **걷은 「이어서」와 다른 것**이다')

console.log('\n── ② 상태 칩 = 필터 ──')
eq('칩 여섯', [...V.CHIP_STATES], ['approved', 'wait', 'failed', 'none', 'skipped', 'merged'])
ok('칩마다 글자가 있다', V.CHIP_STATES.every(c => typeof V.REVIEW_LABEL[c] === 'string'))
{
  const t = V.tallyOf([
    'approved', 'approved', 'wait', 'failed', 'failed', 'failed',
    'none', 'empty', 'skipped', 'merged', 'merged',
  ])
  eq('승인 칩', V.chipCount(t, 'approved'), 2)
  eq('대기 칩', V.chipCount(t, 'wait'), 1)
  eq('실패 칩', V.chipCount(t, 'failed'), 3)
  // 「없음」 칩은 빈 면도 센다 — 하단 집계가 그렇게 세고 있었다(같은 규칙을 지킨다).
  eq('없음 칩은 빈 면도 센다', V.chipCount(t, 'none'), 2)
  eq('버림 칩', V.chipCount(t, 'skipped'), 1)
  eq('합침 칩', V.chipCount(t, 'merged'), 2)
}
/**
 * ⚠ **칩의 수와 목록 줄 수가 같아야 한다.** 다르면 「106」을 누르고 90줄이 보인다 —
 *   그 순간 필터가 거짓말을 한다. 그래서 상태 묶음을 만들어 **둘을 함께 센다.**
 */
{
  const states = [
    'approved', 'wait', 'reading', 'failed', 'failed', 'none', 'empty',
    'skipped', 'merged', 'dup', 'approved',
  ]
  // 집계는 「읽는 중」을 대기로 센다(종전 규칙) — 칩도 같아야 한다.
  const t = V.tallyOf(states.map(s => (s === 'reading' ? 'wait' : s)))
  for (const chip of V.CHIP_STATES) {
    const shown = states.filter(s => V.matchesChip(s, chip)).length
    eq(`${V.REVIEW_LABEL[chip]} — 칩의 수 = 목록 줄 수`, shown, V.chipCount(t, chip))
  }
  // 칩이 없으면 전부 보인다.
  eq('칩을 고르지 않으면 전부', states.filter(s => V.matchesChip(s, null)).length, states.length)
  // 「읽는 중」은 대기 칩에 든다.
  ok('읽는 중은 대기 칩에 든다', V.matchesChip('reading', 'wait') && !V.matchesChip('reading', 'none'))
}
ok('화면이 칩으로 거른다', /standing\.filter\(\(\{ r \}\) => matchesChip\(r\.state, chip\)\)/.test(PAGE))
ok('다시 누르면 전체', /setChip\(prev => \(prev === c \? null : c\)\)/.test(PAGE))
/** 집계는 **칩과 무관**해야 한다 — 누른 순간 그 칩의 수가 전체가 되면 안 된다. */
ok('집계는 칩 밖에서 센다', /tallyOf\(standing\.map/.test(PAGE) && !/tallyOf\(visible\.map/.test(PAGE))
ok('고른 칩에 링이 선다', /outline: on \? `2px solid \$\{BLUE\}`/.test(PAGE))
ok('그 칩이 비면 그렇다고 말한다', /칩을 다시 눌러 전체를 봅니다/.test(PAGE))

console.log('\n── ③ 목록 줄 — 40px 두 줄 ──')
eq('줄 높이', V.ROW_HEIGHT, 40)
ok('화면이 그 높이를 쓴다', /height: ROW_HEIGHT/.test(PAGE))
eq('둘째 줄 — 직급 · 이메일',
  V.rowSubLabel({ state: 'wait', position: 'TL', email: 'yw.lee@sk.com' }), 'TL · yw.lee@sk.com')
eq('하나만 있으면 하나만', V.rowSubLabel({ state: 'wait', position: '책임' }), '책임')
eq('둘 다 없으면 빈 글자', V.rowSubLabel({ state: 'wait' }), '')
eq('읽는 중은 빈 글자', V.rowSubLabel({ state: 'reading', position: 'TL' }), '')
// 실패 줄은 둘째 줄에 **까닭과 할 일**이 선다.
eq('실패 줄은 까닭 + 할 일',
  V.rowSubLabel({ state: 'failed', failReason: '요청이 몰렸습니다' }), '요청이 몰렸습니다 — 다시 읽기')
eq('까닭을 모르면 할 일만', V.rowSubLabel({ state: 'failed' }), '다시 읽기')
ok('빈 줄도 높이를 지킨다', /minHeight: 14/.test(PAGE) && /\|\| '\\u00a0'/.test(PAGE),
  '줄마다 높이가 다르면 눈이 목록을 훑지 못한다')
ok('실패 줄은 붉은 바탕', /failed \? BADGE\.failed\.bg/.test(PAGE))
ok('실패 줄의 글자도 붉다', /color: failed \? DANGER/.test(PAGE))

console.log('\n── ④ 우측 패널 — 승인·버림은 읽기 전용 ──')
ok('읽기 전용 13칸이 있다', /function LockedFields/.test(PAGE))
ok('정말 못 고친다', /readOnly tabIndex=\{-1\}/.test(PAGE))
ok('승인 띠가 있다', /승인한 명함입니다 — 값은 잠겨 있습니다/.test(PAGE))
ok('그 띠에서 되돌린다', /\{UNAPPROVE_LABEL\} → 대기/.test(PAGE))
ok('버림 띠도 있다', /버린 명함입니다 — 등록되지 않습니다/.test(PAGE))
ok('버림 띠에서 되살린다', /\{RESTORE_ONE_LABEL\}/.test(PAGE))
ok('실패 면은 까닭 + 다시 읽기', /\{failHint\(cur\.reason\)\}/.test(PAGE) && /\{RETRY_ONE_LABEL\}/.test(PAGE))
ok('없음 면은 「사람 있음으로 바꾸기」가 그대로다', /\{MAKE_PERSON_LABEL\}/.test(PAGE))
ok('지금 쪽의 상태 뱃지가 선다', /\{REVIEW_LABEL\[cur\.state\]\}<\/span>/.test(PAGE))

console.log('\n── ⑤ 우측 하단 — 이전 | 버리기 | 승인 → 다음 ──')
{
  const iPrev = PAGE.indexOf('‹ 이전')
  const iDrop = PAGE.indexOf('{DISCARD_ONE_LABEL}')
  const iNext = PAGE.indexOf('승인 → 다음')
  ok('셋이 다 있다', [iPrev, iDrop, iNext].every(i => i > 0))
  ok('이전 → 버리기 → 승인 차례다', iPrev < iDrop && iDrop < iNext)
}
ok('버리기가 **가운데**다(양쪽에 빈 칸)',
  (PAGE.slice(PAGE.indexOf('‹ 이전'), PAGE.indexOf('승인 → 다음')).match(/<span style=\{\{ flex: 1 \}\} \/>/g) || []).length === 2)
ok('승인한 면에서는 「다음」', /\{NEXT_ONLY_LABEL\} ›/.test(PAGE))

console.log('\n── ⑥ 「이어서」를 걷었다 · 떠나면 사라진다 ──')
ok('명함첩에 검토 대기 띠가 없다', !/pendingBannerLabel/.test(CARDS) && !/검토 대기 N장/.test(CARDS))
ok('명함첩에 「이어서」가 없다', !/cards\/import\?batch=/.test(CARDS))
ok('명함첩에서 대기를 버리는 길도 없다', !/discardDrafts/.test(CARDS))
eq('떠날 때 묻는 말', V.leaveQuestion(46), '검토 중인 46건이 사라집니다. 나갈까요?')
eq('단추 글자', [V.LEAVE_CONFIRM_LABEL, V.LEAVE_CANCEL_LABEL], ['나가기', '검토 계속'])
ok('떠날 때 묻는다', /message: leaveQuestion\(pending\)/.test(PAGE))
ok('떠나며 그 묶음의 draft 를 지운다',
  /action: 'discard', import_batch_id: batchId/.test(PAGE) && /if \(purge && batchId\)/.test(PAGE))
ok('지우지 못해도 떠난다', /clearSession\(\)/.test(PAGE) && /router\.push\('\/cards'\)/.test(PAGE))
ok('등록을 끝낸 뒤에는 묻지 않는다', /await leave\(\{ ask: false \}\)/.test(PAGE))
ok('표가 없어 못 열었으면 지우지도 않는다', /leave\(\{ ask: false, purge: false \}\)/.test(PAGE))
ok('탭을 닫을 때도 막는다', /beforeunload/.test(PAGE) && /e\.returnValue = ''/.test(PAGE))
ok('떠나는 중에는 두 번 묻지 않는다', /if \(leavingRef\.current \|\| tally\.wait === 0\) return/.test(PAGE))
// 옛 draft 를 치우는 SQL.
{
  const SQL = read('db/cards_draft_cleanup_20261203.sql')
  ok('SQL 이 있다', SQL.length > 0)
  ok("draft 만 지운다", /delete from public\.business_cards\s*\n\s*where status = 'draft';/.test(SQL))
  ok('승인된 줄은 건드리지 않는다', !/status = 'active'/.test(SQL.replace(/^--.*$/gm, '')))
  ok('[0단계] 조회 넷', /\[0단계\]/.test(SQL) && (SQL.match(/^select /gm) || []).length >= 4)
  ok('트랜잭션 안에서 지운다', /^begin;/m.test(SQL) && /^commit;/m.test(SQL))
  ok('한 묶음만 지우는 길도 적어 두었다', /\[2단계\]/.test(SQL) && /import_batch_id = '여기에-묶음-id'/.test(SQL))
  ok('스키마를 깨운다', /notify pgrst, 'reload schema'/.test(SQL))
}

console.log('\n── ⑦ 새 색·새 토큰 없음 ──')
/**
 * 머리줄·칩·띠의 색은 **이미 있던 값**이다 — BADGE(이 화면의 상태색)와 공용 토큰.
 * 새 hex 를 들이지 않았는지 **바뀐 자리에서** 센다.
 */
{
  const hexes = [...PAGE_RAW.matchAll(/#[0-9a-fA-F]{3,6}/g)].map(m => m[0].toLowerCase())
  const allowed = new Set([
    '#dcfce7', '#166534', '#fee2e2', '#b91c1c', '#e0e7ff', '#3730a3', '#fef3c7', '#92400e',
    '#1f2937', '#fff',
  ])
  const unknown = [...new Set(hexes)].filter(h => !allowed.has(h))
  eq('새 hex 가 없다', unknown, [])
}
ok('칩 색은 상태색을 그대로 쓴다', /const tone = BADGE\[c\]/.test(PAGE))
ok('링은 공용 파랑', /2px solid \$\{BLUE\}/.test(PAGE))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
