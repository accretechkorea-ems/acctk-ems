// 명함 **등록자·사업부** — 어느 길로 담아도 비지 않는다 (2026-12-03).
//
//   node scripts/card-registrar-check.js
//
// ── 무엇이 일어났나 ────────────────────────────────────────────────────────
//   400쪽 묶음을 등록했더니 **4건만** 등록자가 비고 사업부가 「계측」으로 들어갔다.
//   명함 주인은 PSG(반도체) 사람이었다.
//
//   까닭은 **담는 길이 둘**이었다는 것이다 —
//     · /api/cards/ocr-bulk          snapshotOf(caller, division) 로 네 칸을 다 적었다
//     · /api/cards/import create_draft  `engineer_id` **하나만** 적었다
//
//   create_draft 는 「사람 있음으로 바꾸기」·「합침 풀기」로 올라온 면을 세우는 길이다.
//   거기서 빠진 칸은 DB 기본값이 됐다 —
//     registered_name·registered_team·registered_div → null  (목록의 등록자가 `-`)
//     division                                      → '계측' (not null default)
//     input_method                                  → 'manual'
//
//   한 칸을 두 곳에서 적으면 반드시 어긋난다. 이제 **lib/cardRegistrar.ts 하나**다.
//
// ── 지키는 약속 ─────────────────────────────────────────────────────────────
//   ① 등록자 네 칸은 **늘 찬다**. 호출자에게 engineer_id 가 없으면 **400**.
//   ② 사업부는 **주인의 팀**을 따른다(teams.division 경유).
//   ③ 전사(ALL) 팀·팀 없음이면 화면이 고른 값을 받는다 — 없으면 400.
//      조용히 '계측' 으로 떨어지는 길은 **없다**.
//   ④ 승인할 때는 그 줄에 적힌 사업부를 **그대로 둔다**(사람이 고른 값을 덮지 않는다).
//
// ※ 열쇠 없이 서버 없이 돈다 — 팀 읽기를 함수로 받으므로 순수 함수를 **실제로 돌린다**.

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
/** 주석을 걷은 소스 — 「없어야 한다」를 설명하는 주석에 제가 걸리지 않게. */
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

const G = load(path.join(ROOT, 'lib/cardRegistrar.ts'))
const IMPORT = code('app/api/cards/import/route.ts')
const BULK = code('app/api/cards/ocr-bulk/route.ts')
const OWNER = code('app/api/cards/owner/route.ts')

// ── 사람 넷과 그 팀 ─────────────────────────────────────────────────────────
//   4  권재원  경영지원(ALL 전사)  — 두 사업부를 오간다
//   7  김계측  MEA 팀
//   9  박반도  SEM 팀             — 이번 묶음의 **주인**
//  11  팀없음  (teams 가 비었다)
const TEAM_DIVISION = { 4: 'ALL', 7: 'MEA', 9: 'SEM', 11: null }
let asked = []
const reader = async id => { asked.push(id); return TEAM_DIVISION[id] ?? null }

const KWON = { engineer_id: 4, name: '권재원', teams: '경영지원' }
const GYE = { engineer_id: 7, name: '김계측', teams: 'MEA팀' }
const NOBODY = { engineer_id: 0, name: '없음', teams: null }

console.log('── ① 팀 사업부 — 전사는 null 이다 ──')
const run = async () => {
  eq('MEA 팀 → 계측', await G.teamDivisionFor(reader, 7), '계측')
  eq('SEM 팀 → 반도체', await G.teamDivisionFor(reader, 9), '반도체')
  // ⚠ 여기가 이번 버그의 씨앗이다 — toDivision 은 ALL 을 **계측으로 접는다**.
  //   그 접힌 값을 쓰면 전사 팀 사람이 담는 모든 명함이 계측이 된다.
  eq('전사(ALL) → null (계측으로 접지 않는다)', await G.teamDivisionFor(reader, 4), null)
  eq('팀이 없으면 null', await G.teamDivisionFor(reader, 11), null)
  eq('번호가 없으면 묻지도 않는다', await G.teamDivisionFor(reader, null), null)

  console.log('\n── ② 등록자 네 칸은 늘 찬다 ──')
  const mine = await G.registrarFill(reader, GYE, { inputMethod: 'bulk' })
  ok('담는 길 — 오류가 아니다', !('error' in mine))
  eq('네 칸 + 사업부 + 담은 방식', mine.fill, {
    engineer_id: 7, registered_name: '김계측', registered_team: 'MEA팀', registered_div: '계측',
    division: '계측', input_method: 'bulk',
  })
  ok('비는 칸이 하나도 없다',
    Object.values(mine.fill).every(v => v !== null && v !== undefined && v !== ''))

  console.log('\n── ③ 사업부는 **주인의 팀**을 따른다 (이번 버그) ──')
  // 권재원(전사)이 박반도(SEM) 이름으로 담는다 — 주인의 팀이 이긴다.
  const forOwner = await G.registrarFill(reader, KWON, { ownerEngineerId: 9, inputMethod: 'bulk' })
  eq('주인이 SEM 이면 반도체', forOwner.fill.division, '반도체')
  eq('등록자는 그대로 담은 사람', forOwner.fill.engineer_id, 4)
  eq('registered_div 도 짝이 맞는다', forOwner.fill.registered_div, '반도체')
  // 주인이 계측 팀이면 계측이다 — 화면이 반도체를 보내도 주인이 이긴다.
  const forMea = await G.registrarFill(reader, KWON, { ownerEngineerId: 7, clientDivision: '반도체' })
  eq('주인이 MEA 면 계측 (화면 값보다 주인이 먼저)', forMea.fill.division, '계측')

  console.log('\n── ④ 전사 팀·팀 없음 — 화면이 고른 값을 받는다 ──')
  const allTeam = await G.registrarFill(reader, KWON, { clientDivision: '반도체' })
  eq('전사 팀이 반도체를 고르면 반도체', allTeam.fill.division, '반도체')
  const noTeam = await G.registrarFill(reader, { engineer_id: 11, name: '팀없음', teams: '' }, {
    clientDivision: '계측',
  })
  eq('팀이 없어도 고른 값이 있으면 담는다', noTeam.fill.division, '계측')

  console.log('\n── ⑤ 모를 때는 **400** — 조용히 계측이 되지 않는다 ──')
  const noDiv = await G.registrarFill(reader, KWON, {})
  eq('전사 팀 + 고른 값 없음 → 오류', noDiv.error, G.NO_DIVISION)
  const bogus = await G.registrarFill(reader, KWON, { clientDivision: '우주' })
  eq('모르는 글자는 받지 않는다', bogus.error, G.NO_DIVISION)
  const noMe = await G.registrarFill(reader, NOBODY, { clientDivision: '계측' })
  eq('등록자를 모르면 오류', noMe.error, G.NO_REGISTRAR)
  const noCaller = await G.registrarFill(reader, null, { clientDivision: '계측' })
  eq('호출자가 아예 없어도 오류', noCaller.error, G.NO_REGISTRAR)

  console.log('\n── ⑥ 승인할 때는 그 줄의 사업부를 그대로 둔다 ──')
  // 계측 팀 사람이 **반도체 줄**을 승인한다 — 그 줄의 값을 덮지 않는다.
  const onApprove = await G.registrarFill(reader, GYE, { rowDivision: '반도체' })
  eq('줄이 반도체면 반도체', onApprove.fill.division, '반도체')
  eq('그래도 등록자는 승인한 사람', onApprove.fill.engineer_id, 7)
  ok('승인에는 담은 방식이 없다(그 줄의 값을 그대로 둔다)',
    onApprove.fill.input_method === undefined)

  console.log('\n── ⑦ 같은 사람은 **한 번만** 묻는다 (400건 승인) ──')
  // 가짜 클라이언트로 **묻는 횟수를 센다.** 400건 승인이 400번 묻지 않게 하는 자리다.
  let hits = 0
  const once = G.teamDivisionReader({
    from: table => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            hits += 1
            return { data: table === 'engineers' ? { teams: 'MEA팀' } : { division: 'MEA' } }
          },
        }),
      }),
    }),
  })
  eq('첫 번째는 두 번 묻는다(사람 → 팀)', [await once(7), hits], ['MEA', 2])
  await once(7); await once(7); await once(7)
  eq('그 뒤로는 묻지 않는다', hits, 2)
  // registrarFill 도 같다 — **주인을 찾으면 나는 묻지 않는다.**
  asked = []
  await G.registrarFill(reader, KWON, { ownerEngineerId: 9 })
  eq('주인을 찾으면 나는 묻지 않는다', asked, [9])

  console.log('\n── ⑧ 부르는 자리 — 담는 길 셋이 모두 이 함수를 지난다 ──')
  ok('create_draft 가 쓴다', /registrarFill\(divisionReader, caller, \{/.test(IMPORT))
  ok('단건 승인이 쓴다', /registrarFill\(divisionReader, caller, \{ rowDivision: row\.division \}\)/.test(IMPORT))
  ok('전부 승인이 쓴다', /registrarFill\(divisionReader, caller, \{ rowDivision: div \}\)/.test(IMPORT))
  ok('여러 장 담기가 쓴다', /registrarFill\(teamDivisionReader\(supabaseAdmin\), caller, \{/.test(BULK))
  ok('주인을 옮기면 사업부도 따라간다', /teamDivisionFor\(teamDivisionReader\(supabaseAdmin\), owner\)/.test(OWNER))

  console.log('\n── ⑨ 조용한 기본값이 **없다** ──')
  // ⚠ 이 둘이 버그의 몸통이었다. 다시 생기면 여기서 걸린다.
  ok("담기에 `: '계측'` 기본값이 없다", !/\?\s*String\(form\.get\('division'\)\)\s*:\s*'계측'/.test(BULK))
  ok('create_draft 가 engineer_id 만 적지 않는다',
    !/status: STATUS_DRAFT,\s*engineer_id: caller\.engineer_id,\s*import_batch_id/.test(IMPORT))
  ok('승인이 화면이 보낸 사업부를 쓰지 않는다', !/patch\.division = body\.division/.test(IMPORT))

  console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
  process.exit(fails === 0 ? 0 : 1)
}
run().catch(e => { console.error(e); process.exit(1) })
