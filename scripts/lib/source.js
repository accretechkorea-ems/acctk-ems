// 하네스가 **소스를 읽는 한 곳** (2026-12-04).
//
//   const { readSource, stripComments, sourceOf } = require('./lib/source')
//
// ── 왜 생겼나 ──────────────────────────────────────────────────────────────
//   하네스 마흔 개가 **제각기** 똑같은 세 줄을 들고 있었다.
//
//     const code = p => read(p)
//       .replace(/\/\*[\s\S]*?\*\//g, ' ')
//       .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')
//
//   2026-12-04 에 그 세 줄이 **CI 를 죽였다.** 줄 주석을 지우는 `.` 는 `\r` 에 걸리지
//   않는다 — git 저장본은 LF 인데 Windows 작업본은 CRLF 라서, 리눅스에서만 `//` 주석이
//   살아남아 검사가 **제 설명문을 코드로 셌다**(scripts/arch-check.js 규칙 4).
//   다섯 개를 손으로 고쳤는데, 손으로 고치는 한 서른다섯 개가 남는다.
//
//   그래서 **읽는 일을 한 곳으로** 모은다. 여기 한 줄을 고치면 전부가 따라온다.
//   (scripts/harness-exit-check.js 가 「제 손으로 주석을 지우는 하네스」를 막는다.)
//
// ── 규칙 ───────────────────────────────────────────────────────────────────
//   ① **읽을 때 줄끝을 고른다** — `\r\n` 은 `\n` 이다. 기계마다 다른 수가 나오지 않게.
//   ② 주석은 **묶음(/* *\/) 먼저, 줄(//) 나중**이다. 거꾸로 하면
//      `/* … // … *\/` 의 닫는 `*\/` 가 먼저 잘려 묶음이 열린 채 남는다.
//   ③ `//` 앞 글자가 `:` 면 지우지 않는다 — `https://` 를 주석으로 보지 않으려는 것이다.
//      ⚠ 이 자는 거칠다. 따옴표 안의 `//` 도 지운다(예: `split('//')`). 지금껏 그래서
//      난 사고는 없고, 제대로 하려면 토크나이저가 필요하다 — **알고 쓰는 거칢**이다.

const fs = require('fs')
const path = require('path')

/** 저장소 뿌리 — 이 파일은 scripts/lib/ 에 있다. */
const ROOT = path.join(__dirname, '..', '..')

/** 줄끝을 고른 원문. **주석은 그대로** 둔다(설명까지 봐야 하는 검사가 있다). */
const readSource = rel => fs.readFileSync(path.isAbsolute(rel) ? rel : path.join(ROOT, rel), 'utf8')
  .split('\r\n').join('\n')

/** 주석을 걷은 글. 글자를 받는다 — 이미 읽어 둔 소스에도 쓸 수 있게. */
const stripComments = src => String(src)
  .split('\r\n').join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')

/** 읽어서 주석까지 걷은 글 — 하네스가 가장 많이 쓰는 모양이다. */
const sourceOf = rel => stripComments(readSource(rel))

module.exports = { ROOT, readSource, stripComments, sourceOf }
