// 캡처 두 벌을 **픽셀로** 견준다 — 정리가 모양을 바꿨는지 (2026-12-03).
//
//   node scripts/shot-diff.js <전 폴더> <후 폴더>
//
// ── 어떻게 ───────────────────────────────────────────────────────────────────
//   ① 먼저 **바이트**를 견준다. 같은 그림은 같은 PNG 바이트가 된다(같은 chromium,
//      같은 설정이면 deflate 도 같은 결과를 낸다) — 그러면 그 자리에서 「같다」다.
//   ② 다르면 **PNG 를 풀어** 다른 화소 수를 센다. 새 패키지 없이 — zlib 과 손으로 쓴
//      필터 되돌리기만 쓴다(PNG 는 색 8비트·RGB/RGBA·인터레이스 없음만 받는다.
//      chromium 이 그 꼴로 쓴다).
//
// ⚠ 하네스가 아니다 — 캡처 두 벌이 있어야 돈다(이름이 -check.js 가 아니다).

const load = module.require.bind(module)
const fs = load('fs')
const path = load('path')
const zlib = load('zlib')

const A = process.argv[2]
const B = process.argv[3]
if (!A || !B) { console.error('node scripts/shot-diff.js <전> <후>'); process.exit(1) }

/**
 * ── **잡음 바닥** (2026-12-03 실측) ─────────────────────────────────────────
 *
 *   같은 조건으로 **두 번** 떠서 견줘 보니 30장 가운데 **16장이 달랐다** —
 *   0.002~0.040%, 채널 차 ≤ 51. 글꼴 안티앨리어싱과 시각이 들어가는 자리다.
 *   그래서 「한 화소라도 다르면 되돌린다」는 쓸 수 없다. 그 바닥보다 **넉넉히**
 *   위를 문턱으로 둔다 — 0.08%(실측 최대 0.040% 의 두 배).
 *
 *   ⚠ 문턱을 넘지 않아도 **목록에는 적는다**. 무엇이 흔들리는지 눈으로 봐야 한다.
 *
 * ── ⚠ **자료가 흐르면 기준선도 늙는다** (2026-12-04) ──────────────────────
 *
 *   밤새 알림이 쌓여 `/notifications` 가 **6.1%** 달라졌다 — 코드와 무관하다.
 *   같은 빌드로 두 번 떠서 견주면 0장이므로 잡음도 아니다. **살아 있는 자료를**
 *   **그리는 화면은 기준선이 몇 시간만 지나도 못 쓴다.**
 *
 *   그래서 비교는 늘 **그 절 바로 앞에 뜬 기준선**과 한다. 넘은 것이 나오면
 *     ① 그 화면이 내가 손댄 코드와 닿는가
 *     ② 같은 빌드로 두 번 떠도 달라지는가
 *   둘을 보고 가린다 — ①이 아니고 ②가 0이면 **자료가 흐른 것**이다.
 *
 * ── ⚠ **움직이는 중간은 견줄 수 없다** (2026-12-04, 세 번째 한계) ─────────
 *
 *   `repair-dashboard` 가 **0.127%** 로 문턱을 넘었는데 내가 손댄 코드와 닿지
 *   않았다(①). 그리고 **같은 빌드로 두 번 떠도 0.099%** 였다(②) — 자료가 흐른
 *   것도 아니다. 위의 두 갈래로 가려지지 않는 **세 번째 것**이었다.
 *
 *   까닭은 `hooks/useCountUp.ts` 의 카운트업(900ms)이었다. `shot.js` 는 1,200ms
 *   기다리지만, 그 애니메이션은 **조회가 끝난 다음에** 시작하므로 더 늦게 끝난다.
 *   매번 다른 중간 숫자가 찍혔다.
 *
 *   → `shot.js` 가 `reducedMotion: 'reduce'` 로 뜬다. 그 훅은 그 설정을 보면
 *     **즉시 최종값**을 내므로(이미 그 길이 있다) **화면 코드를 하나도 바꾸지
 *     않고** 잡음이 사라졌다. 끈 뒤 같은 빌드 두 번 → **넘은 것 0장**.
 *
 *   ⚠ 그래서 이 비교가 보는 것은 「**다 끝난 뒤의 모양**」이다. 움직임 자체가
 *     바뀌었는지는 **이것으로 알 수 없다** — 애니메이션을 고칠 때는 눈으로 본다.
 */
const TOL_PCT = Number(process.env.SHOT_TOL ?? 0.08)

/** PNG 을 풀어 {w,h,px} — px 는 RGBA 바이트다. 못 풀면 null. */
function decode(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) return null
  let i = 8
  let w = 0, h = 0, bit = 0, color = 0, interlace = 0
  const idat = []
  while (i < buf.length) {
    const len = buf.readUInt32BE(i)
    const type = buf.toString('ascii', i + 4, i + 8)
    const data = buf.subarray(i + 8, i + 8 + len)
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4)
      bit = data[8]; color = data[9]; interlace = data[12]
    } else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
    i += 12 + len
  }
  if (bit !== 8 || interlace !== 0) return null
  const ch = color === 2 ? 3 : color === 6 ? 4 : 0
  if (!ch) return null
  const raw = zlib.inflateSync(Buffer.concat(idat))
  const stride = w * ch
  const px = Buffer.alloc(w * h * 4)
  let prev = Buffer.alloc(stride)
  let p = 0
  for (let y = 0; y < h; y++) {
    const filter = raw[p]; p += 1
    const line = Buffer.from(raw.subarray(p, p + stride)); p += stride
    // PNG 필터 되돌리기 — 0 없음 · 1 좌 · 2 위 · 3 평균 · 4 Paeth.
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? line[x - ch] : 0
      const b = prev[x]
      const c = x >= ch ? prev[x - ch] : 0
      if (filter === 1) line[x] = (line[x] + a) & 0xff
      else if (filter === 2) line[x] = (line[x] + b) & 0xff
      else if (filter === 3) line[x] = (line[x] + ((a + b) >> 1)) & 0xff
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c)
        const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
        line[x] = (line[x] + pred) & 0xff
      }
    }
    for (let x = 0; x < w; x++) {
      px[(y * w + x) * 4 + 0] = line[x * ch + 0]
      px[(y * w + x) * 4 + 1] = line[x * ch + 1]
      px[(y * w + x) * 4 + 2] = line[x * ch + 2]
      px[(y * w + x) * 4 + 3] = ch === 4 ? line[x * ch + 3] : 255
    }
    prev = line
  }
  return { w, h, px }
}

const names = fs.readdirSync(A).filter(f => f.endsWith('.png')).sort()
let same = 0
const diffs = []
const missing = []

for (const n of names) {
  const pa = path.join(A, n), pb = path.join(B, n)
  if (!fs.existsSync(pb)) { missing.push(n); continue }
  const ba = fs.readFileSync(pa), bb = fs.readFileSync(pb)
  if (ba.equals(bb)) { same += 1; continue }
  const da = decode(ba), db = decode(bb)
  if (!da || !db) { diffs.push({ n, note: '풀지 못했다(바이트가 다르다)' }); continue }
  if (da.w !== db.w || da.h !== db.h) { diffs.push({ n, note: `크기가 다르다 ${da.w}×${da.h} → ${db.w}×${db.h}` }); continue }
  let bad = 0
  let maxd = 0
  for (let k = 0; k < da.px.length; k += 4) {
    const d = Math.abs(da.px[k] - db.px[k]) + Math.abs(da.px[k + 1] - db.px[k + 1]) + Math.abs(da.px[k + 2] - db.px[k + 2])
    if (d > 0) { bad += 1; if (d > maxd) maxd = d }
  }
  const total = da.w * da.h
  diffs.push({ n, bad, total, pct: ((bad / total) * 100).toFixed(3), maxd })
}

const over = diffs.filter(d => d.note || Number(d.pct) > TOL_PCT)
console.log(`캡처 ${names.length}장 · 바이트까지 같음 ${same} · 화소가 다름 ${diffs.length}`
  + (missing.length ? ` · 없음 ${missing.length}` : ''))
console.log(`문턱 ${TOL_PCT}% — **넘은 것 ${over.length}장**`
  + (over.length ? '' : ' (모양이 바뀌지 않았다)'))
for (const m of missing) console.log(`  없음  ${m}`)
for (const d of diffs) {
  if (d.note) console.log(`  다름  ${d.n.padEnd(22)} ${d.note}`)
  else console.log(`  다름  ${d.n.padEnd(22)} 화소 ${d.bad}/${d.total} (${d.pct}%) · 가장 큰 차 ${d.maxd}`)
}
process.exit(over.length === 0 && missing.length === 0 ? 0 : 1)
