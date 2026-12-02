// 사이드바 — **접힘은 사람이 고르고, 계정별로 남는다** (2026-12-02)
//
//   node scripts/sidebar-check.js
//
// 서버도 키도 없이 돈다. 저장 규칙은 글로, 저장 열쇠와 판정은 **실제로 돌려** 확인한다.
//
// ── 무엇이 틀렸었나 ───────────────────────────────────────────────────────
//   2026-11-27 에 「화면을 옮길 때마다 접는다」를 넣었다. 그러면 고른 접힘이 한 번도
//   남지 않는다 — Ctrl+B 로 펴 두고 다음 메뉴로 가면 다시 접혔고, 저장값
//   (sidebar:collapsed:<engineer_id>)은 화면에 드러날 틈이 없었다.
//
// ── 지키는 약속 ───────────────────────────────────────────────────────────
//   ① **이동은 접힘을 건드리지 않는다.** 레일이 있는 화면에 들어갈 때만 임시로 접는다.
//   ② 손으로 바꾼 것(Ctrl+B·화살표)은 **즉시** 저장된다 — 레일 화면에서도 그렇다.
//   ③ 저장은 **계정별**이다(열쇠에 engineer_id 가 들어간다). 새로고침·다음 로그인·다른
//     메뉴에서도 그 값이 드러난다.
//   ④ 저장이 막힌 브라우저(비공개 모드)에서도 접기 자체는 된다 — 기억만 못 한다.
//   ⑤ 폰(≤768)은 드로어라 이 값과 무관하다.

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

let fails = 0
const eq = (name, got, want) => {
  const good = JSON.stringify(got) === JSON.stringify(want)
  if (!good) fails++
  console.log(`${good ? 'OK  ' : 'FAIL'} ${name}`)
  if (!good) console.log(`       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
}
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')

const WRAP = read('components/common/HeaderWrapper.tsx')
const SIDE = read('components/layout/Sidebar.tsx')
const RAIL = load(path.join(ROOT, 'lib/railPaths.ts'))
const MENU = load(path.join(ROOT, 'lib/menuPerms.ts'))

console.log('\n── ① 코드가 접거나 펴는 길은 **0건** ──')
/**
 * **자동 변경 호출 0건** (2026-12-02).
 *
 * 세 가지가 있었다 — ① 메뉴를 옮길 때마다 접음 ② 레일 화면 진입 시 접음
 * ③ 그 둘을 담던 임시 값(tempCollapsed)이 저장값을 가림. 어느 쪽이든 사람이 고른
 * 값이 드러날 틈이 없었다. 전부 걷었다 — `setCollapsed` 를 부르는 자리는 **둘**뿐이다:
 *   · toggle (접기/펴기 단추 · Ctrl+B)
 *   · 계정이 확인될 때 **그 계정의 저장값**을 입히는 한 번
 * 아래는 그 수를 **세어** 본다 — 한 줄이 더 생기면 걸린다.
 */
{
  const calls = (WRAP.match(/setCollapsed\(/g) ?? []).length
  eq('setCollapsed 호출은 둘뿐이다(토글 · 저장값 입히기)', calls, 2)
  ok('토글이 그중 하나다', /const toggle = \(\) => \{[\s\S]{0,200}setCollapsed\(next\)/.test(WRAP))
  ok('나머지 하나는 저장값을 입히는 자리다', /else if \(mine !== collapsed\) setCollapsed\(mine\)/.test(WRAP))
}
// 임시 값·레일 판정·첫 이동 깃발 — 자취가 남아 있지 않다.
ok('임시 값이 없다', !/tempCollapsed/.test(WRAP.split(/\r?\n/).filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n')))
ok('레일 판정을 보지 않는다', !/hasInnerRail/.test(WRAP))
ok('첫 이동만 건너뛰던 깃발이 없다', !/firstPath/.test(WRAP))
// 경로가 바뀔 때 접힘을 건드리는 효과가 없다 — pathname 은 공개 경로 판정에만 쓴다.
ok('경로 효과가 없다', !/\}, \[pathname\]\)/.test(WRAP))
ok('폭 변화·모달로도 바뀌지 않는다', !/resize|ResizeObserver|matchMedia/.test(WRAP))
ok('걷었다는 것을 적어 두었다', /2026-12-02/.test(WRAP) && /전부 걷었다/.test(WRAP))

console.log('\n── ② 손으로 바꾸면 즉시 저장 ──')
// 레일 화면에서 저장을 건너뛰던 줄이 없다 — 「이렇게 쓰겠다」는 뜻을 버리지 않는다.
ok('저장을 건너뛰는 자리가 없다', !/if \(wide\) return/.test(WRAP) && !/\bwide\b/.test(WRAP))
ok('토글이 계정 열쇠에 쓴다', /writeFlag\(keyOf\(engineerId\), next\)/.test(WRAP))
ok('직전 값도 함께 쓴다(첫 페인트용)', /writeFlag\(LAST_KEY, next\)/.test(WRAP))
// 저장값이 **유일한 기준**이다 — 그릴 때 다른 값을 섞지 않는다.
ok('그리는 값이 저장값 하나다', /const shown = collapsed/.test(WRAP))
// Ctrl+B(⌘B)·Ctrl+\ 둘 다 받는다.
ok('Ctrl+B 와 Ctrl+\\ 를 받는다', /k !== 'b' && k !== '\\\\'/.test(WRAP))
ok('입력 중에는 먹지 않는다', /isTyping\(e\.target\)/.test(WRAP))
// 화살표(사이드바 아래 단추)도 같은 함수를 지난다.
ok('화살표도 같은 함수를 지난다', /onToggle=\{toggle\}/.test(WRAP) && /onToggle/.test(SIDE))

console.log('\n── ③ 저장은 계정별 ──')
// 열쇠에 engineer_id 가 들어간다 — 같은 컴퓨터를 여러 사람이 쓰는 현장이 있다.
ok('열쇠에 번호가 들어간다', /sidebar:collapsed:\$\{engineerId\}/.test(WRAP))
ok('계정이 확인되면 그 계정 값으로 맞춘다', /readFlag\(keyOf\(engineerId\)\)/.test(WRAP))
ok('저장된 적이 없으면 지금 값을 그 계정 값으로 둔다',
  /if \(mine === null\) writeFlag\(keyOf\(engineerId\), collapsed\)/.test(WRAP))
// 새로고침 — 첫 페인트는 직전 값으로 그리고(깜빡임 방지), 계정이 확인되면 계정 값으로 맞춘다.
ok('새로고침 뒤에도 저장값으로 시작한다', /useState\(\(\) => readFlag\(LAST_KEY\) \?\? false\)/.test(WRAP))
// 저장이 막혀도 접기는 된다.
ok('저장 실패를 삼킨다', /catch \{ \/\* 저장 못 해도 접기는 동작한다 \*\/ \}/.test(WRAP))
// DB 설정 칸은 아직 없다 — 그 사실을 적어 두었다(생기면 그때 맞춘다).
ok('설정 칸이 없다는 것을 적어 두었다', /engineers 에는 설정 칸이 없다/.test(WRAP))

console.log('\n── ④ 레일 화면도 사이드바를 건드리지 않는다 ──')
// 목록 자체는 남아 있다(화면 안 레일을 그리는 쪽이 쓴다) — 사이드바가 보지 않을 뿐이다.
ok('목록은 그대로 있다', RAIL.hasInnerRail('/approval') === true && RAIL.hasInnerRail('/dashboard') === false)
ok('사이드바는 그 목록을 들여오지 않는다', !/^import .*railPaths/m.test(WRAP))

console.log('\n── ⑤ 폰은 드로어 — 이 값과 무관하다 ──')
ok('폰 경계는 한 곳에', /const MOBILE_MAX = 768/.test(WRAP))
ok('폰 껍데기 규칙은 globals.css 에 있다고 적어 두었다', /app\/globals\.css/.test(WRAP))
ok('드로어는 따로 열고 닫는다', /ems-drawer-wrap/.test(WRAP) && /drawerOpen/.test(SIDE))

console.log('\n── ⑥ 묶음 접힘도 계정별 ──')
// 메뉴 묶음(고객·영업…)의 접힘은 따로 저장한다 — 같은 규칙(계정별 열쇠)이다.
eq('묶음 접힘 열쇠에도 번호가 들어간다', MENU.menuGroupsStorageKey(7), 'sidebar:menugroups:7')
ok('계정이 확인된 뒤에 입힌다', /setCollapsedGroups\(readCollapsedMenuGroups\(engineerId\)\)/.test(SIDE))
eq('묶음 이름은 표에서 온다', MENU.MENU_GROUPS.length > 0, true)

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
