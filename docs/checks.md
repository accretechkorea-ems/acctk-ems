# 검사 — 무엇이 자동으로 돌고, 무엇을 손으로 돌리는가

```
npm run check     세 가지를 한 번에(아래 CI 와 같은 명령이다)
npx tsc --noEmit  타입 — 0건이어야 한다
npm run lint:ci   경고 수를 기준선과 견준다(lint-baseline.json)
npm test          하네스 전부(scripts/*-check.js)
npm test quote    이름에 'quote' 가 든 하네스만
```

`push`(master)와 모든 PR 에서 **GitHub Actions 가 같은 세 단계를 돈다** —
`.github/workflows/check.yml`. 로컬에서 `npm run check` 가 통과하면 CI 도 통과한다.

## 경고 기준선

지금 경고는 **30건**이고 `lint-baseline.json` 의 `maxWarnings` 가 그 수를 들고 있다
(2026-11-21 에 130 → 32 로, 11-25 에 31, 11-26 에 30 으로 내렸다).
넘으면 CI 가 막는다. **경고를 줄였으면 `lint-baseline.json` 의 `maxWarnings` 를 같이 내린다**
— 내리지 않으면 다시 늘어나도 아무도 모른다(`npm run lint:ci` 가 줄었을 때 그 사실과 새 숫자를
알려 준다). 올리는 일은 없어야 한다. 올리고 싶으면 그 경고를 먼저 보라.

오류(`maxErrors`)는 0 이다 — 하나라도 생기면 어디인지 찍고 막는다.

경고 내역과 「고칠 가치 vs 끄고 말 것」 판단은 `docs/audit-2026-10.md` A4 에 있다.

## 하네스

`scripts/*-check.js` 를 `scripts/run-checks.js` 가 **이름순으로** 돌린다. 지금 **128개**다
(2026-11-28). 목록은 어디에도 적지 않는다 — 파일을 두면 그다음 실행에 들어온다. 하나라도 실패하면 **끝까지 돌린 뒤**
종료 코드 1 로 끝낸다(한 번에 다 보이게).

**이름이 곧 약속이다.** `-check.js` 로 끝나는 파일은 **Supabase 키 없이 도는 순수 함수
시험**이어야 한다. scripts/ 에 있는 다른 것들은 그렇지 않다 —

| 파일 | 왜 하네스가 아닌가 |
|---|---|
| `scripts/perf/measure.ts` · `login.ts` | 운영 DB·Auth 에 붙는다(측정 도구) |
| `scripts/reset-passwords.js` | 비밀번호를 바꾼다 |
| `scripts/gen-service-report-template.js` | 파일을 만든다 |
| `scripts/lint-baseline.js` | eslint 를 돌린다(그래서 `-check.js` 가 아니다) |

CI 가 키 없이 도는 것은 이 선 덕분이다. 하네스가 아닌 도구에 `-check.js` 를 붙이지 마라.

### FK 를 더하는 SQL 은 **같은 커밋에서 임베드를 고친다**

표 A 에서 표 B 로 가는 FK 가 **둘**이 되는 순간, 코드의 `B(…)` 임베드는 전부
PGRST201 로 거절된다 — 그 조회를 쓰는 **화면이 통째로 빈다**. 2026-11-30 하루에
두 번 났다(`created_by → engineers` · `partner_id → customers`).

그래서 **FK 를 더하는 `db/*.sql` 을 쓸 때는 같은 커밋에서 임베드 힌트를 먼저 고친다**:
`B!A_col_fkey(…)`, 별칭이 필요하면 `partner:customers!sales_opportunities_partner_id_fkey(…)`.
`scripts/embed-hint-check.js` 가 그것을 센다 — 저장소 SQL 의 FK 를 세어 모호해진 쌍을
찾고, 힌트 없는 임베드가 하나라도 있으면 막는다.

## 두 종류의 하네스

**ⓐ 글로 보는 것** — 파일을 읽어 「이 글자가 있나」를 센다. 대부분이 이쪽이다.
빠르지만 **그 코드가 실제로 그려지는지는 모른다**.

**ⓑ 그려 보는 것** — `react-dom/server` 의 `renderToStaticMarkup` 으로 부품을 **진짜로
그려 보고** 나온 글자를 센다. 서버도 키도 필요 없다(브라우저가 아니라 node 안에서 그린다).

ⓑ 를 쓰는 이유: 2026-11-27 에 **모달 바닥줄의 버튼이 55개 파일에서 하나도 그려지지 않는**
사고가 있었는데, ⓐ 로는 잡히지 않았다 — 글자는 다 제자리에 있었고 그리기만 실패했다.
**화면에 보이는가**가 약속인 자리는 ⓑ 로 쓴다.

| 하네스 | 무엇을 그려 보나 |
|---|---|
| `modal-footer-render-check.js` | 공용 모달 카드를 바닥줄 네 모양으로 그린다(부르는 자리 68곳 조사 포함) |
| `shared-parts-render-check.js` | 아이콘 버튼 · 글리프 여덟 · 툴팁 · 모달 카드 · 쪽 나누기 · 통계 타일 · 끝난 건 표 |

⚠ **TSX 를 node 에서 돌릴 때의 함정** — `ts.transpileModule` 의 `jsx` 를 `ts.JsxEmit.React`
로 두면 `React.createElement` 가 나오는데, Next 파일은 React 를 import 하지 않으므로
`ReferenceError: React is not defined` 로 떨어진다. **`ts.JsxEmit.ReactJSX`** 를 쓴다
(2026-11-28 에 하네스 83개를 그렇게 고쳤다).

## 손으로 돌리는 것 — 측정 대본

`scripts/*-measure.js` · `*-sweep.js` · `*-capture.js` 는 **하네스가 아니다**. playwright 로
브라우저를 띄우고 `.env.local` 의 시험 계정으로 로그인한다 — **서버가 떠 있어야** 돈다.
이름이 `-check.js` 가 아니므로 `npm test` 에 섞이지 않는다.

| 대본 | 무엇을 재나 | 어디에 붙나 |
|---|---|---|
| `ios-overflow.js` (`npm run ios`) | 폰 폭에서 가로로 넘치는 요소 | 띄운 서버 |
| `night5-phone-sweep.js` | 화면 15개 × 폭 둘 — 넘침 · 16px 미만 입력칸 · 구르는 자리 | `:3101` |
| `night5-sheet-measure.js` | 아래 시트가 키보드를 피하는가(키보드 300px 흉내) | `:3101` |
| `night5-eye-measure.js` | 눈으로 볼 것들 — **지도가 있는 화면은 `:3000`** (카카오 키가 그 포트에만 열려 있다) | `:3000` |
| `bundle-report.js` | 화면마다 처음 받는 자바스크립트 | 빌드 결과(서버 불필요) |
| `perf/measure.ts` (`npm run perf`) | 브라우저 성능 | 운영 DB |

**실측용 서버는 `:3101` 에 따로 띄운다** — `:3000` 은 사람이 쓰는 개발 서버라 건드리지 않는다.

```
NEXT_DIST_DIR=.next-probe npx next build
git checkout -- tsconfig.json          # next build 가 이 파일을 고쳐 쓴다
NEXT_DIST_DIR=.next-probe npx next start -p 3101
```

## CI 에 없는 것

- `next build` — Vercel 이 이미 한다(여기서 또 하면 같은 2분을 두 번 쓴다).
- 브라우저 측정(`npm run perf`) — 운영 DB 에 붙고 자격이 필요하다. 사람이 필요할 때만 돈다
  (`docs/perf/README.md`).
