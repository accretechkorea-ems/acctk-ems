// 장비를 **다른 사업장으로** 옮긴다 (2026-11-30, 단건 1).
//
//   node scripts/device-move-check.js
//
// 지키는 약속
//   ① 라우트에 device-move 가 있고, **같은 회사 안**으로만 옮긴다.
//   ② 걸린 기록을 함께 옮긴다 — 표 목록이 야간3 의 전수 표(docs/lk-devices-20261127.md ⑤)와 같다.
//   ③ 사건을 **양쪽 사업장에** 남긴다(device_edited · mode 'moved').
//   ④ 창은 고를 곳이 **둘 이상일 때만** 드롭다운을 세운다.
//   ⑤ 옮기기는 칸 저장 **뒤**에 돈다.
//
// 키도 서버도 없이 돈다 — 글로 본다.

const fs = require('fs')
const path = require('path')
const ROOT = path.join(__dirname, '..')
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n')

const ROUTE = read('app/api/customer-change/route.ts')
const MODAL = read('components/customer/modals/DeviceEditModal.tsx')
const CRUD = read('hooks/customer/useDeviceCrud.ts')
const HOOK = read('hooks/customer/useCustomerDetail.ts')
const VIEW = read('lib/customerEventView.ts')

const fails = []
let total = 0
const ok = (name, got, want = true) => {
  total += 1
  const same = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${same ? 'OK  ' : 'FAIL'} ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
  if (!same) fails.push(name)
}

/** device-move 갈래의 본문만 떼어 본다. */
const i = ROUTE.indexOf("if (action === 'device-move')")
const block = i < 0 ? '' : ROUTE.slice(i, ROUTE.indexOf("if (action === 'device-dispose'", i))

console.log('── ① 같은 회사 안으로만 ──')
ok('라우트에 device-move 가 있다', i > 0)
ok('두 줄을 DB 에서 읽는다(화면 값을 믿지 않는다)', /from\('customers'\)[\s\S]{0,200}parent_customer_id/.test(block))
ok('부모가 다르면 막는다', /parent_customer_id\) !== Number\(src\.parent_customer_id\)/.test(block))
ok('회사 줄에는 두지 않는다', /dst\.is_parent/.test(block))
ok('지워진 사업장으로는 못 옮긴다', /dst\.deleted_at/.test(block))
ok('단독 사업장은 옮길 곳이 없다', /src\?\.parent_customer_id == null/.test(block))
ok('제자리면 아무것도 하지 않는다', /from === to/.test(block))

console.log('── ② 걸린 기록도 함께 ──')
// 야간3 전수 표에서 「device_id 와 사업장 칸을 **둘 다** 가진 표」가 셋이다.
const FOLLOW = ['service_history', 'inquiries', 'showroom_usage']
const listed = (/for \(const table of \[([^\]]+)\]/.exec(block) || [])[1] ?? ''
ok('함께 옮기는 표가 셋이다', FOLLOW.filter(t => !listed.includes(`'${t}'`)), [])
ok('그 셋 말고는 없다', (listed.match(/'/g) || []).length / 2, FOLLOW.length)
// 장비로 걸리지 않는 표를 끌고 가면 안 된다.
for (const t of ['repairs', 'quote_items', 'showroom_devices']) {
  ok(`${t} 는 건드리지 않는다`, listed.includes(`'${t}'`), false)
}
ok('떠나는 사업장 줄만 옮긴다', /\.eq\('device_id', id\)\.eq\('customer_id', from\)/.test(block))
ok('표가 없는 DB 는 그 표만 건너뛴다', /'42P01'[\s\S]{0,200}continue/.test(block))

console.log('── ③ 사건은 양쪽에 ──')
ok("mode 는 'moved'", /mode: 'moved'/.test(block))
ok('양쪽 사업장에 적는다', /event\(from, 'device_edited', payload\)[\s\S]{0,80}event\(to, 'device_edited', payload\)/.test(block))
ok('note 가 「장비 이동 A → B」 꼴', /장비 이동 \$\{siteOf\(src\)\} → \$\{siteOf\(dst\)\}/.test(block))
// 라벨은 단건 2 에서 이미 둔 것을 그대로 쓴다 — 여기서 새로 만들지 않는다.
ok('화면이 그 모양을 안다', /if \(p\.mode === 'moved'\)/.test(VIEW) && /label: '장비 이동'/.test(VIEW))

console.log('── ④ 창 ──')
ok('고를 곳이 둘 이상일 때만 선다', /pickableSites\.length > 1 &&/.test(MODAL))
ok('기본값은 지금 사업장', /value=\{moveTo \?\? currentSiteId \?\? ''\}/.test(MODAL))
ok('제자리로 되돌리면 null 이다', /next === currentSiteId \? null : next/.test(MODAL))
ok('바꾼 것도 「고친 것」으로 센다(닫을 때 묻는다)', /\|\| moveTo !== null/.test(MODAL))
ok('창을 다시 열면 비운다', /setMoveTo\(null\)/.test(MODAL))
ok('목록은 같은 회사 사업장이다', /siblingSites/.test(HOOK) && /parent_customer_id', parentId/.test(HOOK))
ok('회사 줄·단독 사업장은 빈 목록', (HOOK.match(/setSiblingSites\(\[\]\)/g) || []).length >= 2)

console.log('── ⑤ 저장 뒤에 옮긴다 ──')
const edit = CRUD.slice(CRUD.indexOf('const handleUpdateDevice'), CRUD.indexOf('toast.success(movedNote'))
ok("device-edit 이 device-move 보다 앞선다",
  edit.indexOf("action: 'device-edit'") > 0 && edit.indexOf("action: 'device-edit'") < edit.indexOf("action: 'device-move'"))
ok('제자리면 부르지 않는다', /moveTo != null && moveTo !== customerId/.test(CRUD))
ok('실패하면 멈춘다', /if \(!m\.ok\) throw new Error\(m\.error\)/.test(CRUD))

if (fails.length > 0) {
  console.error('\n실패:')
  for (const f of fails) console.error('  · ' + f)
  process.exit(1)
}
console.log(`\n통과 — 장비 사업장 이동(검사 ${total}개 · 실패 0)`)
