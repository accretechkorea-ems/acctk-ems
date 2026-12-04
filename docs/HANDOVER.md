# 인수인계서 (초안) — acctk-ems

> **2026-12-04 작성.** 리포 안에서 **확인할 수 있는 것만** 사실로 적었다.
> 확인할 수 없는 것은 `[확인 필요]` 로 두었다 — 지우지 말고 **채워서** 지운다.
>
> ⚠ **열쇠 값은 이 문서에 하나도 없다.** 키·비밀번호·접속 주소는 적지 않고
> **「어디에 있는지」만** 적는다. 값이 필요하면 아래 「있는 곳」으로 간다.
> 이 문서에 값을 적는 순간 백업·Artifacts·git 역사 전부에 남는다.

---

## 1. 계정·서비스 — 누가 들어갈 수 있나

| 서비스 | 무엇에 쓰나 | 값이 있는 곳 | 접근 권한을 가진 사람 |
|---|---|---|---|
| GitHub `accretechkorea-ems/acctk-ems` | 코드·CI·백업 Artifacts | — | `[ ]` |
| Vercel | 운영 배포·환경변수 | Vercel 프로젝트 → Settings → Environment Variables | `[ ]` |
| Supabase | DB·Auth·Storage | 프로젝트 ref 는 `.env.local` 의 `NEXT_PUBLIC_SUPABASE_URL` 에 있다 | `[ ]` |
| Resend | 알림 메일 | 환경변수 `RESEND_API_KEY` | `[ ]` |
| 한국수출입은행 환율 API | 환율 | 환경변수 `KOREA_EXIM_API_KEY` | `[ ]` |
| Kakao 지도 | 활동 지도 | 환경변수 `NEXT_PUBLIC_KAKAO_JS_KEY` | `[ ]` |
| Anthropic | 명함 읽기 | 환경변수 `ANTHROPIC_API_KEY` | `[ ]` |

**환경변수 — 이름만** (값은 로컬 `.env.local`, 운영은 Vercel 프로젝트 설정에만 있다):
`NEXT_PUBLIC_SUPABASE_URL` · `NEXT_PUBLIC_SUPABASE_ANON_KEY` · `NEXT_PUBLIC_KAKAO_JS_KEY` ·
`KOREA_EXIM_API_KEY` · `SUPABASE_SERVICE_ROLE_KEY` · `RESEND_API_KEY` · `SITE_URL` ·
`NEXT_PUBLIC_IDLE_LOGOUT_MINUTES`(선택) · `ANTHROPIC_API_KEY` ·
`E2E_EMAIL`·`E2E_PASSWORD`(캡처용) · `SUPABASE_ACCESS_TOKEN`(타입 생성용)

**GitHub Actions 시크릿** (저장소 → Settings → Secrets and variables → Actions):
`SUPABASE_DB_URL` — **백업이 이것 없이는 돌지 않는다**(일부러 실패한다).
`BOX_CLIENT_ID`·`BOX_CLIENT_SECRET`·`BOX_FOLDER_ID` — 선택, 없으면 바깥 저장소 올리기를 건너뛴다.

**열쇠를 바꿀 때** — `docs/key-rotation.md`.

---

## 2. 핵심 위치

| 무엇 | 어디 |
|---|---|
| 화면 | `app/**/page.tsx` — 홈 `app/page.tsx`, 실적 현황 `app/sales`, 포캐스트 `app/forecast`, 견적 `app/quote`, 명함 `app/cards` |
| 서버 라우트 | `app/api/**/route.ts` — **79개**. 쓰기는 **여기로 모으는 중**이다(§6) |
| 호출자·권한 | `lib/apiCaller.ts` (누가 불렀나) · `lib/roles.ts` (역할) · `lib/activityPerm.ts` (활동 고치기·지우기) |
| 업무 규칙 | `lib/opportunityWrite.ts` · `lib/lostReasonPolicy.ts` (실주 사유) · `lib/quoteStatus.ts` · `lib/salesForecast.ts` · `lib/accountRules.ts` |
| 세션 | `lib/session/{idle,logout,pause,reasons}.ts` |
| DB 타입 | `lib/db.types.ts` — **손으로 고치지 않는다**. `npx supabase gen types` 가 만든다 |
| 색·치수 | `lib/textTokens.ts` · `lib/radius.ts`(`R`) · `components/common/ui.ts` · `CHART_COLORS` — **새 hex·새 토큰 금지** |
| 공용 부품 | `components/common/` — `ModalCard`·`ModalOverlay`·`IconButton`·`SearchSelect`·`Pager`·`Toast`·`ConfirmDialog`·`MoneyInput` 등 |
| 검사(하네스) | `scripts/*-check.js` **180개** + 러너 `scripts/run-checks.js` + 자 `scripts/browserWrites.js`·`scripts/lib/source.js` |
| 기준선 | `lint-baseline.json`(경고 천장) · `arch-baseline.json`(구조 천장) — **줄였으면 같이 내린다** |
| SQL | `db/*.sql` + 적용 기록 `db/APPLIED.md` |
| 문서 색인 | `docs/ARCHITECTURE.md`(불변 규칙) · `docs/decisions.md`(왜 그렇게 했나) · `docs/checks.md`(검사 목록) · `docs/restore.md`·`docs/복구절차.md`(복구) · `docs/key-rotation.md`(열쇠) · `docs/design/`(화면 시안) |

---

## 3. 배포

| 무엇 | 어떻게 |
|---|---|
| 운영 배포 | `master` 에 push 하면 Vercel 이 빌드·배포한다 `[확인 필요 — Vercel 프로젝트 이름·도메인]` |
| 자동 검사 | `.github/workflows/check.yml` — push(master)·PR 때 `tsc` → `npm run lint:ci` → `npm test`. **`next build` 는 넣지 않는다**(Vercel 이 이미 한다) |
| 예약 작업 | `vercel.json` cron — `/api/auto-fail` 을 매일 `0 18 * * *` UTC(= **03:00 KST**)에 부른다 |
| 되돌리기 | Vercel 의 앞 배포로 되돌린다(Promote). 코드는 `git revert` `[확인 필요 — 손으로 해 본 적이 있는가]` |

---

## 4. DB 를 바꿀 때 · 백업

**절차 — 이 순서를 지킨다.**

1. `db/` 에 SQL 파일을 만든다. 머리말에 **무엇을·왜·두 번 돌리면 어떻게 되는지** 적는다.
2. 맨 위에 **`[0단계] 조회 쿼리`** 를 둔다 — 바꾸기 전에 지금 상태를 먼저 본다.
3. 코드는 **칸이 없어도 돌게** 쓴다(에러 `42703` 폴백). SQL 적용과 배포 순서가 어긋나도 화면이 죽지 않는다.
4. **DB 에 돌리는 것은 사람이 한다** — Supabase SQL Editor 에서. 자동으로 돌리는 길은 없다.
5. 돌린 뒤 **`db/APPLIED.md` 에 한 줄 적는다**(파일·적용일·적용한 사람·무엇으로 확인했는지).
   적지 않으면 다음 사람이 머리말로 추측하게 되고, 그 머리말은 **이미 7건이 틀려 있었다**.

**백업** — `.github/workflows/backup.yml`

| 무엇 | 값 |
|---|---|
| 언제 | 매일 **03:00 KST**(`0 18 * * *` UTC) + 손으로(workflow_dispatch) |
| 무엇을 | DB `pg_dump -Fc -Z9` + **같은 때의 코드** `git archive` |
| 어디에 | GitHub Actions Artifacts · **90일**. 바깥 저장소(Box) 단계는 **아직 비어 있다** |
| 필요한 것 | 시크릿 `SUPABASE_DB_URL`. 없으면 **일부러 실패한다** |
| 되돌리는 법 | `docs/restore.md`. **분기에 한 번 연습한다 — 해 보지 않은 백업은 백업이 아니다** |

> **권장 — Supabase CLI 마이그레이션 도입.** 지금은 SQL 을 사람이 콘솔에서 돌리고 결과를
> `db/APPLIED.md` 에 손으로 적는다. `supabase migration` 으로 옮기면 「무엇이 적용됐나」를
> 추측하지 않아도 되고 기록이 틀릴 수 없다. 새 패키지가 아니라 CLI 도입 결정이 필요하다.

---

## 5. 운영 규칙

| 규칙 | 내용 | 어디 |
|---|---|---|
| 역할 | `member` · `admin` · `super_admin` 세 단계. **`super_admin` 은 최소 2명** | `lib/roles.ts` |
| 메뉴 권한 | 팀 단위 `team_permissions`(`has_team_perm`) — 역할과 **따로** 본다 | `lib/roles.ts`·`menu_perm_function.sql`(리포 루트) |
| 활동 고치기·지우기 | **내가 쓴 기록이거나 `admin` 이상** (2026-12-04 통일) | `lib/activityPerm.ts` |
| 비밀번호 | 처음 받은 사람은 `must_change_password` 로 **강제 변경**을 지난다 | `lib/accountRules.ts` |
| 유휴 로그아웃 | **30분**. `NEXT_PUBLIC_IDLE_LOGOUT_MINUTES` 로 줄이거나 끈다 | `lib/session/idle.ts` |
| 실주 사유 | **2026-12-04 부터 강제**. 그날 이후 만료 건을 실패로 바꿀 때 사유를 고르지 않으면 막는다. 실주 경로 **다섯**이 같은 창을 지난다 | `lib/lostReasonPolicy.ts`·`app/api/quote-status/route.ts` |
| 명함 | `business_cards`·`business_card_events` 에 RLS — **로그인한 사람만** 읽는다 | `db/business_cards_20261123.sql` |
| 미로그인 | `anon` 은 **어떤 표도 읽지 못한다**(표 단위 권한부터 없다, 2026-10-23 확인) | `db/APPLIED.md` |
| 화면 규칙 | 색은 토큰만(새 hex 금지) · radius 는 `R` 만 · 이모지 아이콘 금지(인라인 SVG) · `alert()`/`confirm()` 금지(`ConfirmDialog`·`Toast`) | `docs/ARCHITECTURE.md` |
| 견적 번호 | `next_quote_seq` 가 센다 — **시험으로 번호를 소모하지 않는다** | `quote_create_function.sql`(리포 루트) |

---

## 6. 해야 할 것 — 우선순위순

| # | 일 | 지금 | 왜 먼저인가 |
|---|---|---|---|
| 1 | **백업을 한 번 되돌려 본다**(복구 연습) | 받기만 하고 **되돌려 본 적이 없다** `[확인 필요]` | 해 보지 않은 백업은 백업이 아니다. 유일한 결격 사유였던 자리다 |
| 2 | 브라우저가 직접 쓰는 DB 를 라우트로 옮긴다 | **12개 표 · 51곳** (`node scripts/browser-writes-check.js`) | 콘솔로 남의 자료를 고치는 길이다. 0 이 된 표부터 `revoke` SQL 을 쓴다 |
| 3 | 브라우저가 부르는 **RPC 다섯**의 권한을 확인한다 | `create_opportunity_full`·`create_quote`·`search_inquiries`·`count_inquiries_by_type`·`inquiry_list_extras` | 하나는 **쓰기**인데 구조 검사가 `.rpc(` 를 **세지 않는다**. 조회 쿼리는 `db/rpc_grants_20261204.sql` 에 있다(여섯을 다룬다 — `mark_log_restocked` 는 2026-12-04 에 라우트로 갔다) — **Kevin 이 돌려 본다** |
| 4 | 바깥 저장소(Box) 백업을 채운다 | 단계만 있고 **코드가 비어 있다** | Artifacts 는 90일이고 GitHub **안**에 있다 |
| 5 | lint 경고를 줄인다 | **89** (`set-state-in-effect` 77 · `exhaustive-deps` 12) | 네 규칙 모두 **효과가 도는 때**를 바꿔야 0 이 된다 — 기능·모양 불변 아래서는 0 으로 못 간다 |
| 6 | 600줄 넘는 파일을 쪼갠다 | **39개** (`arch-baseline.json`) | 고칠 때마다 전부를 읽어야 한다 |
| 7 | 토큰 아닌 색이 남은 파일 | **156개** (인쇄용 PDF·메일 HTML 은 예외) | 색을 한 번에 바꿀 수 없다 |
| 8 | 손수 만든 모달 | **6개** — 사이드바 드로어·뷰어 둘·인쇄용·지도 필터 — 모두 **까닭이 있다** | 0 으로 만들 것이 아니라 **늘지 않게** 막는 값이다 |
| 9 | 미적용 SQL | **1개** `quotes_rejected_backfill.sql` | `UPDATE` 라 두 번 돌리면 결과가 달라진다 |
| 10 | Supabase CLI 마이그레이션 도입 | 안 함 | §4 참고 |

---

## 7. 검사를 돌리는 법 — 다섯 줄

```bash
npm run check                      # 전부 — tsc → lint:ci → arch → 하네스 180개 → build
node scripts/run-checks.js quote   # 이름에 'quote' 가 든 하네스만
npm run arch                       # 구조 네 규칙 (arch-baseline.json 천장)
git -c core.autocrlf=false archive HEAD | tar -x -C <빈 폴더>   # CI 와 같은 줄끝(LF)으로 푼다
env -i PATH="$PATH" HOME="$HOME" CI=1 TZ=UTC node scripts/run-checks.js   # 그 폴더에서
```

> ⚠ 마지막 두 줄이 **CI 재현**이다. 윈도 체크아웃은 CRLF, CI 는 LF 라서 **같은 코드가
> 다른 수를 낸 적이 있다**. `-c core.autocrlf=false` 를 빼면 CRLF 나무가 나와 재현이 안 된다.
> 하네스는 **Supabase 키·서버·브라우저 없이** 돈다 — 키가 필요한 측정 도구(`scripts/perf/*`)는
> 이름으로 갈려서 `npm test` 에 들어가지 않는다.
