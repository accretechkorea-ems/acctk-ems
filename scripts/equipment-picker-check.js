// 장비 라인업 / 모델명 / 옵션 — **목록이 무엇을 보여 주는가** (2026-11-28, 야간5 3).
//
//   node scripts/equipment-picker-check.js
//
// ── 무엇이 잘못됐나 ───────────────────────────────────────────────────────
//   신고: 「라인업 목록에 14 14 14… 만 줄줄이 나온다」.
//   조회로 본 것(2026-11-28, 운영 읽기만):
//     라인업 18 · 모델 75 · 옵션 543
//     모델 이름은 **맨 숫자**다 — 「35」·「40」·「45」·「200」·「300」.
//       라인업을 고르기 전에는 75개를 통째로 늘어놓아 **숫자만 줄줄이** 보였고,
//       같은 숫자가 겹쳤다(「200」 5회 · 「300」 4회).
//     옵션은 543줄인데 **고유한 이름은 60개**다 — 「DX2-12」가 16번, 「SD2-22」가 16번.
//       고르면 그 이름이 칸에 들어갈 뿐이라 같은 줄 열여섯 개는 아무 뜻이 없다.
//     라인업 이름은 겹치지 않았고(중복 0) 라벨도 「이름 + 모델 수」로 맞았다 —
//       **라인업 목록 자체는 멀쩡하다**. 신고가 가리킨 것은 그 아래 두 칸이다.
//
// 지키는 약속
//   ① 라인업을 고르기 전 모델에는 **어느 라인업 것인지**가 붙는다.
//   ② 라인업을 고른 뒤에는 맨 이름이다(그 안에서 이름이 겹치지 않는다).
//   ③ 모델을 고르기 전 옵션은 **이름이 같으면 한 줄**이다.
//   ④ 모델을 고른 뒤에는 그 모델의 옵션만이다.
//   ⑤ 검색은 이름 **부분 일치**다(대소문자 가리지 않는다).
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

const E = load(path.join(ROOT, 'lib/equipmentMaster.ts'))
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')

const fails = []
let total = 0
const ok = (name, got, want = true) => {
  total += 1
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
  if (!same) fails.push(name)
}

/** 운영 자료를 본뜬 보기 — 이름이 맨 숫자이고 옵션 이름이 겹친다. */
const cfg = (id, name) => ({ id, name })
const MASTER = {
  empty: false,
  lineups: [
    { id: 1, name: 'HANDYSURF+', line: '80', models: [
      { id: 11, name: '35', configs: [cfg(101, 'DX2-12'), cfg(102, 'SD2-22')] },
      { id: 12, name: '40', configs: [cfg(103, 'DX2-12'), cfg(104, 'PH C6')] },
    ] },
    { id: 2, name: 'SURFCOM NEX', line: '80', models: [
      { id: 21, name: '200', configs: [cfg(201, 'DX2-12'), cfg(202, 'SD2-22')] },
      { id: 22, name: '300', configs: [cfg(203, 'RDS XXT')] },
    ] },
    { id: 3, name: 'RONDCOM NEX', line: '80', models: [
      { id: 31, name: '200', configs: [cfg(301, 'SD2-22')] },
    ] },
  ],
}

console.log('── ① 라인업을 고르기 전 모델 ──')
const all = E.modelsFor(MASTER, null)
ok('모델이 다 나온다', all.length, 5)
ok('이름만으로는 겹친다(그래서 라인업을 붙인다)', all.map(m => m.name), ['35', '40', '200', '300', '200'])
ok('어느 라인업 것인지 붙는다',
  all.map(m => `${m.name}·${m.lineupName}`),
  ['35·HANDYSURF+', '40·HANDYSURF+', '200·SURFCOM NEX', '300·SURFCOM NEX', '200·RONDCOM NEX'])

console.log('── ② 라인업을 고른 뒤 ──')
const inLineup = E.modelsFor(MASTER, MASTER.lineups[1])
ok('그 라인업 것만', inLineup.map(m => m.name), ['200', '300'])
ok('라인업 이름은 붙이지 않는다(바로 왼쪽 칸에 있다)', inLineup.every(m => m.lineupName === undefined))

console.log('── ③ 모델을 고르기 전 옵션 ──')
const everyModel = MASTER.lineups.flatMap(l => l.models)
const cfgs = E.configsFor(everyModel, null)
ok('이름이 같으면 한 줄로 접는다', cfgs.map(c => c.name), ['DX2-12', 'SD2-22', 'PH C6', 'RDS XXT'])
ok('접기 전에는 여덟 줄이었다(2+2+2+1+1)', everyModel.flatMap(m => m.configs).length, 8)

console.log('── ④ 모델을 고른 뒤 옵션 ──')
ok('그 모델 것만', E.configsFor(everyModel, MASTER.lineups[1].models[0]).map(c => c.name), ['DX2-12', 'SD2-22'])
ok('옵션이 없는 모델은 빈 목록', E.configsFor(everyModel, { id: 99, name: 'x', configs: [] }), [])

console.log('── ⑤ 검색 ──')
ok('부분 일치', E.filterByQuery(MASTER.lineups, 'nex').map(l => l.name), ['SURFCOM NEX', 'RONDCOM NEX'])
ok('대소문자를 가리지 않는다', E.filterByQuery(MASTER.lineups, 'SURF').map(l => l.name), ['HANDYSURF+', 'SURFCOM NEX'])
ok('비면 전부', E.filterByQuery(MASTER.lineups, '  ').length, 3)

console.log('── ⑥ 화면이 그 규칙을 쓴다 ──')
const P = read('components/customer/modals/EquipmentPicker.tsx')
ok('모델 목록이 공용 함수에서 온다', /const models = modelsFor\(master, lu\)/.test(P))
ok('옵션 목록도', /const configs = configsFor\(/.test(P))
ok('제 손으로 flatMap 하지 않는다', /const configs: MasterConfig\[\] = mo \? mo\.configs : models\.flatMap/.test(P), false)
ok('라인업 이름을 작게 붙인다', /\{m\.lineupName && \(/.test(P))
ok('라인업 줄은 종전대로 「이름 + 모델 수」', /\{l\.name\}[\s\S]{0,180}\{l\.models\.length\}/.test(P))

if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 장비 고르개 목록(검사 ${total}개 · 실패 0)`)
