// 견적 상태 바꾸기가 **라우트만** 지나나 (2026-12-04, 보안 2-1 ②).
//
//   node scripts/quote-status-check.js
//
// ── 무엇이 문제였나 ────────────────────────────────────────────────────────
//   `lib/quoteMutations.ts` 의 `updateQuoteStatus` 가 브라우저에서 `quotes` 를
//   직접 고쳤다. 그래서 짝 파일인 `lib/lostReason.ts` 머리글이 이렇게 적어야 했다 —
//
//     「실주를 적는 길 넷(견적 상태 바꾸기·포캐스트 실주·칸반·상세 모달)은
//       브라우저가 직접 쓴다 — 그 사이에 라우트가 없어서 **400 을 둘 자리가 없다**.
//       네 길을 라우트 뒤로 옮기는 일은 따로 해야 한다.」
//
//   포캐스트 쪽 셋은 2절 ① 에서 옮겼다. **넷째가 이것이다.**
//
// ── ⚠ 이 라우트는 service role 을 쓰지 않는다 ─────────────────────────────
//   남의 견적을 막은 것은 화면이 아니라 **RLS** 였다. 그 정책은 코드에서 읽을 수
//   없고(PostgREST 로 pg_policies 가 보이지 않는다), 대필 건(`created_by ≠
//   engineer_id`)이 실제로 있어 어느 칸 기준인지도 단정할 수 없다. 추측으로 다시
//   쓰면 **좁아지거나 넓어진다** — 둘 다 사고다.
//   그래서 **사용자 토큰**으로 쓴다(`lib/supabase/server.ts`). 넓이가 정확히 같다.
//   이 하네스가 지키는 가장 중요한 줄이 그것이다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① `lib/quoteMutations.ts` 에 `quotes` 쓰기가 **없다**(라우트 하나를 지난다).
//   ② 라우트가 **사용자 토큰**으로 쓴다 — `supabaseAdmin` 으로 쓰지 않는다.
//   ③ 결재 중인 건은 못 바꾼다(조건부 UPDATE · 0행이면 그 뜻).
//   ④ 모르는 상태 글자는 받지 않는다(「유령 상태」를 만들지 않는다).
//   ⑤ 사유는 **고른 글자**로 받아 서버가 번호를 찾는다(보낸 번호를 믿지 않는다).
//   ⑥ 만료일은 **작성일에서 센다** — 보낸 만료일로 기준일 문턱을 넘지 못한다.
//   ⑦ 42703(사유 칸 없음)이면 글자만 적고 **끝까지 간다**.
//
// ※ 열쇠 없이 서버 없이 돈다.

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

const ROUTE = code('app/api/quote-status/route.ts')
const ROUTE_RAW = read('app/api/quote-status/route.ts')
const MUT = code('lib/quoteMutations.ts')
const PANEL = code('components/dashboard/MyQuotesPanel.tsx')
const R = load(path.join(ROOT, 'lib/quoteStatus.ts'))
const LR = load(path.join(ROOT, 'lib/lostReason.ts'))
const POL = load(path.join(ROOT, 'lib/lostReasonPolicy.ts'))

console.log('── ① 공용 함수는 DB 를 직접 만지지 않는다 ──')
/**
 * ⚠ 이것이 그 버그 자신이다 — 「400 을 둘 자리가 없다」가 여기서 왔다.
 */
ok('quotes 쓰기가 없다',
  !/from\(\s*'quotes'\s*\)[\s\S]{0,200}?\.(insert|update|upsert|delete)\(/.test(MUT))
ok('브라우저 클라이언트를 부르지 않는다', !/createClient\(\)/.test(MUT))
ok('라우트 하나를 지난다', /fetch\('\/api\/quote-status'/.test(MUT))
// 실패는 throw 로 알린다 — 호출부 넷이 그것에 기대고 있다(toast 를 띄운다).
ok('실패는 throw 로 알린다', /throw new Error\(json\?\.error/.test(MUT))
ok('연결이 끊긴 때도 throw', /if \(!res\) throw new Error\(/.test(MUT))

console.log('\n── ② ⚠ 사용자 토큰으로 쓴다 (넓이를 바꾸지 않는다) ──')
/**
 * ⚠⚠ 이 절의 **가장 중요한 줄**이다. service role 로 바꾸면 RLS 가 사라지고,
 *   남의 견적을 막던 것이 **아무것도 남지 않는다**. 그때 403 을 손으로 다시 쓰면
 *   RLS 보다 좁거나 넓어진다(그 정책을 읽을 수 없으므로 맞출 방법이 없다).
 */
ok('사용자 클라이언트를 만든다', /const sb = await createServerClient\(\)/.test(ROUTE))
ok("'@/lib/supabase/server' 에서 온다",
  /import \{ createClient as createServerClient \} from '@\/lib\/supabase\/server'/.test(ROUTE))
ok('쓰기는 그 클라이언트로 한다', /const run = \(patch: Record<string, unknown>\) => sb/.test(ROUTE))
ok('읽기도 같은 클라이언트로 한다', /const \{ data: row, error: readErr \} = await sb/.test(ROUTE))
// service role 은 **포캐스트 맞추기에만** 쓴다 — 그 표는 남의 것일 수 있다.
ok('service role 은 포캐스트 맞추기에만', /syncForecastOf\(supabaseAdmin, quoteId\)/.test(ROUTE))
ok('quotes 를 service role 로 쓰지 않는다',
  !/supabaseAdmin[\s\S]{0,120}?from\(\s*'quotes'\s*\)[\s\S]{0,120}?\.(insert|update|delete)\(/.test(ROUTE))
// 「없다」와 「못 쓴다」를 가려 주지 않는다 — 번호를 떠보는 길을 막는다.
ok('읽지 못하면 403 한 가지', /return bad\('그 견적을 바꿀 수 없습니다', 403\)/.test(ROUTE))
ok('404 는 쓰지 않는다', !/404/.test(ROUTE))

console.log('\n── ③ 결재 중인 건은 못 바꾼다 ──')
eq('그 상태의 이름', R.APPROVAL_STATUS, '결재중')
ok('조건부 UPDATE 로 둔다', /\.neq\('status', APPROVAL_STATUS\)/.test(ROUTE))
ok('바뀐 줄을 세어 본다', /\.select\('quote_id'\)/.test(ROUTE))
ok('0행이면 그 뜻으로 알린다', /if \(!data \|\| data\.length === 0\)/.test(ROUTE))
// 읽은 값으로도 한 번 본다 — 조건부 UPDATE 보다 먼저 걸러 말이 분명해진다.
ok('읽은 값으로도 본다', /if \(String\(row\.status \?\? ''\) === APPROVAL_STATUS\) return bad\(IN_APPROVAL\)/.test(ROUTE))
ok('결재 상태로 바꾸는 길은 없다', /if \(status === APPROVAL_STATUS\) return bad\(/.test(ROUTE))

console.log('\n── ④ 모르는 상태 글자는 받지 않는다 ──')
/**
 * ⚠ 전에는 브라우저가 `update({ status: 보낸글자 })` 를 그대로 했다. 목록에 없는
 *   상태가 생기면 그 건은 **어느 화면에서도 걸러지지 않는다**(유령 상태).
 */
ok('아는 상태만 받는다',
  /if \(!\(QUOTE_STATUSES as readonly string\[\]\)\.includes\(status\)\) return bad\(/.test(ROUTE))
ok('그 목록이 정본이다', Array.isArray(R.QUOTE_STATUSES) && R.QUOTE_STATUSES.length > 0)
ok('실패·취소요청이 그 안에 있다',
  R.QUOTE_STATUSES.includes(R.FAIL_STATUS) && R.QUOTE_STATUSES.includes('취소요청'))

console.log('\n── ⑤ 사유는 **고른 글자**로 받는다 (번호를 믿지 않는다) ──')
ok('글자를 form 으로 모은다', /label: String\(\(body\.lost as Record<string, unknown> \| null\)\?\.lost_reason/.test(ROUTE))
ok('서버가 번호를 찾는다', /const p = lostPatch\(form, reasons\)/.test(ROUTE))
ok('그 번호를 쓴다', /lost_reason_id: p\.lost_reason_id/.test(ROUTE))
// 실제로 돌려 본다 — 목록에 없는 글자는 **번호가 비고**, 그러면 문턱에 걸린다.
{
  const reasons = [...LR.FALLBACK_REASONS]
  const good = reasons[0]?.label ?? ''
  const pGood = LR.lostPatch({ label: good, note: '', competitor: '', lostAt: '2026-12-04' }, reasons)
  const pBad = LR.lostPatch({ label: '없는사유', note: '', competitor: '', lostAt: '2026-12-04' }, reasons)
  ok('목록에 있는 글자는 글자가 남는다', pGood.lost_reason === good)
  ok('목록에 없는 글자는 번호가 빈다', pBad.lost_reason_id == null)
  ok('그러면 막는다', LR.lostBlockedReason(
    { label: '없는사유', note: '', competitor: '', lostAt: '2026-12-04' }, reasons) !== null)
}
// 실주 **시점**은 서버가 정한다 — 과거로 적어 분석을 비틀 수 없게.
ok('실주 시점은 서버 시각', /lost_at: new Date\(\)\.toISOString\(\)/.test(ROUTE))
// 실패가 아닌 상태로 바꿀 때는 실주 칸을 **받지 않는다**.
ok('실패일 때만 실주 칸을 쓴다', /if \(status === FAIL_STATUS\) \{/.test(ROUTE))
ok('그 밖에는 null 이다', /let lost: Record<string, unknown> \| null = null/.test(ROUTE))
// 화면도 글자를 **버리지 않는다**(전에는 세 칸만 뽑아 글자를 잃었다).
ok('화면이 글자를 함께 보낸다', /lost_reason: patch\.lost_reason, lost_reason_id: patch\.lost_reason_id/.test(PANEL))
ok('공용 함수의 꼴에도 그 칸이 있다', /lost_reason\?: string/.test(MUT))

console.log('\n── ⑥ 만료일은 **작성일에서 센다** ──')
/**
 * ⚠ 보낸 만료일을 믿으면 옛 날짜를 적어 기준일 문턱을 넘을 수 있다.
 */
ok('작성일에서 센다', /quoteExpiry\(String\(row\.quote_date \?\? ''\)\.slice\(0, 10\)\)/.test(ROUTE))
ok('그 줄을 조회로 읽는다', /select\('quote_id, quote_number, status, quote_date/.test(ROUTE))
eq('그 셈은 공용 함수다', R.quoteExpiry('2026-12-04'), '2027-01-03')
// 기준일 규칙은 **한 곳**이다.
eq('기준일', POL.ENFORCE_FROM_DATE, '2026-12-04')
ok('기준일 판정은 공용 함수', /enforcedFor\(when\)/.test(ROUTE))

console.log('\n── ⑦ ⚠ 문턱은 아직 전면이 아니다 — 켤 수 없는 화면이 있다 ──')
/**
 * ⚠⚠ `app/sales/page.tsx`(실적 현황)에는 **사유 고르는 창이 없다**. 지금 켜면
 *   2026-12-04 이후 작성된 견적을 그 화면에서 실패로 **못 바꾼다**.
 *   12-03 의 「실주 경로 전부 400」이 그 화면에는 닿지 않았고, 이 일에서 드러났다.
 *   창을 붙이는 커밋에서 `ENFORCE_HERE` 를 `true` 로 바꾼다.
 *
 * ※ 이 검사는 **스위치가 있다는 것**과 **왜 꺼져 있는지 적혀 있는 것**을 지킨다.
 *   `true` 로 바뀌어도 통과한다 — 그때는 아래 「창이 없다」 줄이 실패해 알려 준다.
 */
ok('스위치가 한 줄로 있다', /const ENFORCE_HERE = (false|true)/.test(ROUTE))
ok('왜 꺼져 있는지 적었다', /실적 현황/.test(ROUTE_RAW) && /사유 고르는 창이 없/.test(ROUTE_RAW))
ok('사유를 보낸 요청은 **지금도** 막힌다', /if \(sent \|\| \(ENFORCE_HERE && enforcedFor\(when\)\)\)/.test(ROUTE))
{
  // 그 화면에 창이 생기면 이 줄이 실패한다 — 그때 스위치를 켜라는 신호다.
  const SALES = read('app/sales/page.tsx')
  const hasModal = /LostModal/.test(SALES)
  const on = /const ENFORCE_HERE = true/.test(ROUTE)
  ok('창이 없으면 스위치도 꺼져 있다', hasModal === on,
    hasModal ? 'app/sales 에 창이 생겼다 — ENFORCE_HERE 를 true 로 켜라'
      : 'ENFORCE_HERE 가 켜졌는데 app/sales 에는 창이 없다 — 그 화면의 실패 처리가 죽는다')
}

console.log('\n── ⑧ 사유 칸이 아직 없는 DB 에서도 끝까지 간다 ──')
ok('42703 을 보고 글자만 적는다', /if \(error && lost && oppMissingColumn\(error\)\)/.test(ROUTE))
ok('그때 다시 쓴다', /\(\{ data, error \} = await run\(base\)\)/.test(ROUTE))
ok('판정은 공용 함수다', /oppMissingColumn/.test(ROUTE))
// 사유 표가 아예 없어도 같은 여덟 줄로 돈다.
ok('표가 없으면 글자 목록으로', /return \[\.\.\.FALLBACK_REASONS\]/.test(ROUTE))
ok('그 목록이 비어 있지 않다', LR.FALLBACK_REASONS.length >= 8)

console.log('\n── ⑨ 사유를 어느 칸에 남기나 — 규칙은 그대로 ──')
ok("'취소요청' 은 delete_reason", /\? \{ delete_reason: reason \|\| null \}/.test(ROUTE))
ok('그 밖은 fail_reason', /: \{ fail_reason: reason \|\| null, delete_reason: null \}/.test(ROUTE))
// 두 벌이 생기지 않게 **공용 함수 쪽에서는 지웠다**.
ok('공용 함수에 두 벌이 없다', !/const reasonPatch = /.test(MUT))
ok('옮긴 사실을 적었다', /app\/api\/quote-status\/route\.ts.{0,40}옮겼다/.test(read('lib/quoteMutations.ts')))

console.log('\n── ⑩ 포캐스트 맞추기는 일을 막지 않는다 ──')
ok('맞추기를 그 자리에서 한다', /await syncForecastOf\(supabaseAdmin, quoteId\)/.test(ROUTE))
ok('실패해도 넘어간다', /catch \(e\) \{[\s\S]{0,120}forecast sync failed/.test(ROUTE))
// ※ 호출 자리를 본다 — 이름만 보면 **import 줄**이 먼저 잡힌다.
ok('상태 변경 **뒤**에 한다', ROUTE.indexOf('data.length === 0') < ROUTE.indexOf('syncForecastOf(supabaseAdmin'))

console.log('\n── ⑪ 왜 옮겼는지 적어 두었다 ──')
ok('라우트 머리글이 까닭을 적었다', /400 을 둘 자리가/.test(ROUTE_RAW))
ok('넓이를 바꾸지 않은 까닭도 적었다', /RLS 가 그대로 적용된다/.test(ROUTE_RAW))
ok('공용 함수도 그 사실을 적었다', /라우트를 지난다/.test(read('lib/quoteMutations.ts')))

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
