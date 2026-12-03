# 공격자 관점 보안 전수 조사 (2026-12-02 밤, 8절)

**어떻게 봤나** — 저장소 **정적 분석**(라우트 53개 전수 · lib · 화면)과 `npm audit`,
그리고 `git` 히스토리 검색. 운영에는 **아무 요청도 보내지 않았다**(지시).
로컬 `:3000` 은 사용자의 dev 서버라 읽기만 했다 — 거기서도 공격을 재현하지 않았다.

**못 본 것** — 운영 DB 의 **실제 RLS 정책**. 열쇠가 없고, 조회도 하지 않았다.
그래서 「RLS 가 느슨하면 …」 류는 **전제가 확인되지 않은 채**로 적었고, 확인하는 질의를
항목마다 붙였다(Kevin 이 돌린다). 11-27 조사의 상-1(표 넷)은 **그 뒤에 재어 본 기록**이 있어 중-9 로 내렸다.

| 심각도 | 건수 | 오늘 밤 처리 |
|---|---:|---|
| **상** | 2 | 1건 고침(커밋 `42ad458`) · 1건은 Kevin 판단이 필요해 **방안만** |
| **중** | 9 | 5절에서 처리(이 문서의 표 → `docs/night-20261202.md` 에 결과) |
| **하** | 6 | 표에 적고 두었다 |

---

## ■ 상 — 즉시 악용 가능

### 상-1. `/api/lead` 가 인증 없이 **메일을 보낸다** — ✅ 오늘 밤 고침

| | |
|---|---|
| **심각도** | 상 (바깥에서, 계정 없이) |
| **자리** | `app/api/lead/route.ts` · `lib/leadMail.ts` |
| **공격 시나리오** | 이 저장소에서 **유일하게 인증이 없는** 라우트다(대리점 리드 접수 폼이 부른다). 공격자는 ① `sales_leads` 에 쓰레기 줄을 무한정 쌓고 ② **우리 Resend 계정으로** 제가 적은 주소에 「리드 접수 확인」 메일을 계속 보낸다(수신 주소가 폼의 입력값 `partner_email` 이다). 스팸 발판이 되고 발신 도메인 평판이 깎인다. 사람이 알아채기 전에 메일 계정이 먼저 막힌다 |
| **재현 단계** | ① `POST /api/lead` 에 폼 최소 필수값 + `partner_email` 을 넣는다 ② 같은 요청을 반복문으로 보낸다 ③ (고치기 전) 전부 201, 보낼 때마다 메일 한 통 |
| **수정** | `lib/rateLimit.ts`(새로) — 주소마다 10분 5번 · 서버 한 대 하루 200번, 넘으면 429 + `Retry-After`. 몸통을 읽기 **전에** 센다. 하네스 `rate-limit-check` |
| **남은 한계** | 메모리로 센다 → 인스턴스마다 제 카운터. **벽이 아니라 과속방지턱**이다. 여러 곳에서 나눠 때리면 통과한다 → 로드맵 R-6(WAF) |

### 상-2. `next@16.2.7` — **미들웨어 우회** CVE (critical)

| | |
|---|---|
| **심각도** | 상 (전제가 맞으면 인증 우회) |
| **자리** | `package.json` — `next ^16.2.7`. `npm audit` 가 critical 로 짚는다 |
| **공격 시나리오** | 「App Router + Turbopack + single locale」 조건에서 **미들웨어/프록시를 건너뛰는** 요청을 만들 수 있다고 공지돼 있다. 우리 미들웨어는 로그인·재직·강제 비밀번호 변경을 본다 — 그것을 건너뛰면 보호 화면의 **HTML 껍데기**가 로그인 없이 열린다 |
| **얼마나 나쁜가 (완화)** | 껍데기까지다. **자료는 따로 잠겨 있다** — 모든 API 라우트가 `loadCaller` 로 다시 보고(53개 전수 확인), 화면도 `usePageGuard` 로 다시 보며, DB 는 RLS 가 본다. 그래서 「우회 즉시 정보 유출」은 아니다 |
| **재현 단계** | 공개된 PoC 를 **운영에 쏘지 않았다**. 확인은 로컬에서 `next@16.4.6` 로 올린 뒤 회귀만 본다 |
| **수정** | `npm i next@16.4.6` (+ `npm audit fix` 로 nanoid·ws·zod·source-map-js·brace-expansion) |
| **왜 오늘 밤에 안 했나** | 프레임워크 버전을 올리는 일이라 **빌드가 통과해도 런타임 회귀**가 남을 수 있다(라우팅·캐시·이미지). 사람이 없는 밤에 혼자 올릴 변경이 아니다. Kevin 과 함께 올리고 스모크 테스트를 권한다 |

### ~~상-3~~ → **중-9**. 표 넷의 RLS — **바깥에는 이미 닫혀 있다**

> **고쳐 적는다 (조사 중 발견).** 처음에 상으로 적었다가 `db/APPLIED.md:193` 에서
> **이미 재어 본 기록**을 찾았다 — 「anon 키로(로그인 없이) 네 표를 읽으면 **401**」.
> 「누구나 읽는다」는 전제가 **사실이 아니다**. 남은 위험은 **로그인한 사람끼리**이고
> (남의 알림을 읽고 남의 건의를 고친다), 그것은 중이다. SQL 은 이미 쓰여 있다
> (`db/rls_four_tables_20261128.sql`, 미적용) — **적용만 하면 된다**.

| | |
|---|---|
| **심각도** | ~~상~~ → **중** (바깥은 401, 안쪽은 열려 있다) |
| **자리** | `notifications` · `holding_notes` · `inventory_items` · `suggestions` — 저장소의 어느 `*.sql` 에도 `enable row level security` 가 없다(11-27 조사 상-1, **그대로**) |
| **공격 시나리오** | **로그인한** 직원이 제 access token 으로 PostgREST 를 직접 불러 남의 알림을 읽고, 남의 건의를 고치거나 지우고, 재고를 바꾼다. 화면에는 그 길이 없지만 키와 토큰은 브라우저에 있다 |
| **재현 단계** | ① 로그인한 탭의 콘솔에서 access token 을 꺼낸다 ② `curl "$URL/rest/v1/notifications?select=*&engineer_id=eq.<남의 번호>" -H "apikey: $ANON" -H "Authorization: Bearer <token>"` ③ 줄이 내려오면 열린 것이다. **운영에 쏘지 않았다** (로그인 없이 같은 요청은 **401** — 2026-11-28 에 재어 본 기록이 `db/APPLIED.md:193` 에 있다) |
| **먼저 할 일(조회만)** | `select relname, relrowsecurity, relforcerowsecurity from pg_class where relname in ('notifications','holding_notes','inventory_items','suggestions');`<br>`select tablename, policyname, cmd, qual from pg_policies where schemaname='public' and tablename in (...);` |
| **수정** | 꺼져 있으면 표마다 「본인 것만」 정책 + 쓰기는 라우트로. ⚠ 화면이 이 표들을 **직접** 쓰고 있어(중-5) 정책과 화면을 **한 묶음**으로 바꿔야 한다 |

---

## ■ 중 — 5절에서 처리

| # | 항목 | 자리 | 공격 시나리오 · 재현 | 수정안 |
|---|---|---|---|---|
| **중-1** | `/api/customer-change` 가 **로그인만** 묻는다 | `app/api/customer-change/route.ts:143` | 쓰기 action 이 **20가지**(회사·사업장·담당자·장비 수정, 장비 폐기, 수리 완료, 포캐스트 연결)인데 문턱은 `kind: 'login'` 뿐이고, 쓰기는 service role 이라 **RLS 를 지나지 않는다**. 고객 메뉴가 없는 직원도 아무 회사·장비를 id 만 알면 고친다. 재현: 로그인 뒤 `POST /api/customer-change {action:'company-edit', customerId:<남의 id>, patch:{…}}` | action 묶음마다 영역 권한을 요구한다(`canViewCustomers` 등). **화면은 이미 메뉴 권한을 묻는데 라우트만 열려 있다** — 그 둘을 맞춘다 |
| **중-2** | PostgREST **or 필터 주입** | `lib/companySearch.ts:124·132` | 검색어가 `company_name.ilike.%${q}%` 로 **그대로** 끼워진다. `q` 에 쉼표를 넣으면 or 목록이 늘어난다 — 예: `a,deleted_at.not.is.null` 로 **지운 줄까지** 긁는다. 표를 넘지는 못하고 RLS 도 그대로지만, 화면이 좁혀 둔 범위를 깬다. 재현: 고객사 검색칸에 `a,deleted_at.not.is.null` | 값을 큰따옴표로 감싸고 `"`·`\` 를 이스케이프하거나, `q` 에서 `,().:` 를 지운다. 두 함수가 한곳이라 고칠 자리는 둘뿐 |
| **중-3** | OCR 라우트 **비용 무제한** | `app/api/cards/ocr`·`ocr-bulk` | 로그인한 사람(또는 훔친 세션)이 반복문으로 부르면 Anthropic 요금이 그대로 나간다. bulk 는 한 번에 여러 장이다. 재현: 같은 이미지를 1,000번 POST | `lib/rateLimit.ts` 를 사람(engineer_id)마다 걸고, 하루 장수 상한을 둔다 |
| **중-4** | 클라이언트가 **직접 쓰는 표 17개** | `sales_opportunities`(8) · `repairs`(6) · `service_history`(5) · `sales_targets`(3) · `quotes`(3) · `inventory_items`(3) · `holding_notes`(3) … | anon 키 + RLS 가 느슨하면 콘솔에서 남의 줄을 고친다. **11-27 의 상-2(기록표 셋)는 이미 라우트 뒤로 갔다** — `audit_log`·`approval_history`·`download_logs` 는 목록에서 사라졌다 | 돈·단계를 바꾸는 것부터(`quotes`·`sales_targets`·`sales_opportunities`) 라우트 뒤로. 그 전에 중-9 의 조회로 RLS 를 확인 |
| **중-5** | 공지 이미지가 **공개 버킷** | `app/api/notice/route.ts:59` | `getPublicUrl` 로 만든 주소를 DB 에 넣는다 — 주소만 알면 로그인 없이 열린다. 사내 공지 이미지라 큰 비밀은 아니지만, 다른 버킷은 전부 서명 URL 로 옮겼다(`lib/storagePath.ts`) | 공지도 서명 URL 로. 지난 줄은 읽을 때 경로로 바꿔 받는 길이 이미 있다 |
| **중-6** | 의존성 **high 8건** | `npm audit` | `xlsx`(프로토타입 오염·ReDoS, **고칠 판이 없다**) · `sharp`/`postcss`(next 를 올리면 함께) · `nanoid`·`ws`·`zod`·`source-map-js`·`brace-expansion`(`npm audit fix` 로 끝) | `npm audit fix` 는 바로. `xlsx` 는 **읽는 자리**를 확인했다 — `XLSX.read` 는 `app/inventory/page.tsx:363`·`app/repair/page.tsx:386` **브라우저에서 제가 고른 파일**을 읽을 때뿐이다(서버는 파싱하지 않는다). 남을 해치지 못하므로 **하**로 내린다. 서버에서 업로드 파일을 파싱하게 되는 날 **상**이 된다 |
| **중-7** | 라우트가 **DB 오류 메시지를 그대로** 돌려준다 | `app/api/**` 34곳 (`error: xxxErr.message`) | 표·칸 이름·제약 이름이 공격자에게 그대로 간다(`duplicate key value violates unique constraint "quotes_quote_number_key"`). 바로 뚫리지는 않지만 구조를 알려 준다 | 사람에게는 정해진 글자, 자세한 것은 `console.error` 로만 |
| **중-8** | 임시 비밀번호 **다시 보기** 10분 창 | `lib/tempPasswordNotice.ts` | 초기화한 임시 비밀번호를 10분 동안 다시 볼 수 있다. super_admin·admin 만이고 화면에만 있지만, 그 10분 안에 자리를 비우면 어깨너머로 샌다 | 그대로 두되(운영 편의) 「다시 보기」를 누른 것도 `admin_events` 에 남긴다 |

---

## ■ 하 — 적어 두고 둔다

| # | 항목 | 자리 | 왜 하인가 |
|---|---|---|---|
| 하-1 | `X-XSS-Protection: 1; mode=block` 이 남아 있다 | `next.config.ts` | 요즘 브라우저는 무시한다. 옛 브라우저에서는 **오히려** 취약점이 된 적이 있다 — 떼는 것이 낫다 |
| 하-2 | cron 비밀 비교가 상수시간이 아니다 | `lib/apiCaller.ts:213` | `given !== \`Bearer ${secret}\`` — 네트워크 너머의 타이밍으로 32바이트를 맞추는 일은 현실적이지 않다 |
| 하-3 | `/debug/viewport` | `app/debug/viewport/page.tsx` | 로그인해야 열리고 **읽기만** 한다(화면 치수). 메뉴에는 없다 |
| 하-4 | `xlsx` 파싱 | 위 중-6 | 제가 고른 파일을 제 브라우저에서 읽는다 |
| 하-5 | 에러 바운더리·스택 | 프로덕션 빌드 | Next 가 프로덕션에서 스택을 숨긴다. dev 서버(:3000)만 보인다 |
| 하-6 | `NEXT_PUBLIC_*` 넷 | `SUPABASE_URL`·`ANON_KEY`·`KAKAO_JS_KEY`·`SITE_URL` | 전부 **공개되어야 도는** 값이다. 비밀은 없다. git 히스토리에도 JWT·`sk-ant-` 문자열이 없고 `.env*` 가 커밋된 적이 없다(전 커밋 검색) |

---

## ① 인증·세션 — 본 것

| 항목 | 판정 | 근거 |
|---|---|---|
| 라우트 전수 | 좋다 | 53개 중 **인증이 없는 것은 둘**(`lead` — 공개 폼, `lead-delete` — 410 Gone). 하네스 `rate-limit-check` 가 이 수를 못 박는다 |
| cron | 좋다 | `Authorization: Bearer <CRON_SECRET>` 이고, 비밀이 **없으면 거절**한다(fail-closed) |
| 임시 비밀번호 · must_change | 좋다 | 플래그는 **본인 세션으로만** 끈다(`/api/account/password-changed` 가 `caller.engineer_id` 로 고정 — 몸통에서 id 를 받지 않는다) |
| 미들웨어 | 좋다 | `getUser()` 를 한 번 더 묻고, 조회가 실패해도 **쫓아내지 않는다**(fail-open 이 아니라 「판정 불가 시 통과 후 화면이 다시 판정」) |
| 무활동 로그아웃 | 좋다 | 30분 · 1분 전 경고 · 탭 공유 |

## ② 권한 우회·IDOR — 본 것

라우트 몸통에서 남의 id 를 받는 자리를 전수로 봤다. **대부분 소유·권한을 다시 본다** —
`task`(내 것 또는 상급자) · `cards/*`(주인) · `approval/*`(열람 판정 함수) · `quote-pdf`
(`quotePdfAccess`) · `purchase-order`(발주 메뉴 또는 작성자) · `snippets`(주인·공용).
**구멍은 중-1 하나**다(`customer-change`).

승격 길 — `role` 을 바꾸는 라우트는 `/api/update-engineer` 하나이고 `kind: 'superadmin'` 이다.
「super admin 둘」 규칙은 **DB 트리거**로도 걸려 있어(`db/teams_division_roles_20261201.sql`)
라우트를 우회해도 내려가지 않는다. admin → 다른 사업부는 `adminDivisionOf` 하나로 판정하고
그 함수는 전사(ALL)·모름을 null 로 떨어뜨린다(2026-12-02 묶음).

## ③ RLS·DB

중-9 참조. 그 밖에 `security definer` 함수는 여섯이고(`my_engineer_id`·`i_am_super_admin`·
`my_division_code`·`i_am_division_admin`·`engineer_in_my_division`·`merge_customer_sites`)
전부 `set search_path = public` 이 박혀 있다 — definer 함수의 고전적인 함정은 피했다.
동적 SQL(`execute format`)은 `db/admin_division_scope_20261202.sql` 의 정책 다시 세우기
한 곳뿐이고 `%I` 로 식별자를 감싼다(값이 아니라 **이름**만 끼운다).

## ④ 입력·업로드

| 자리 | 판정 |
|---|---|
| 이미지 | 좋다 — 선언 MIME + **앞머리 바이트** + 크기 (`lib/imageUpload.ts`) |
| PDF(발주서·사후 실적) | 좋다 — `%PDF` 네 바이트를 본다(`purchase-order:97`, `quote-backfill:74`. 11-27 의 중 하나는 **고쳐져 있었다**) |
| XSS | 좋다 — `dangerouslySetInnerHTML` **0곳**. PDF 는 react-pdf(HTML 아님), 메일 HTML 은 `escapeHtml` 을 지난다(`lib/leadMail.ts:110`) |
| 검색어 | 중-2 |

## ⑤ 비용·가용성

OCR(중-3) · 공개 폼(상-1, 고침) · 환율 API(`/api/exchange-rate`, 로그인 필요 + 하루 캐시라 하).
로그인 무차별 대입은 **Supabase Auth** 가 받는다 — 우리 코드에 로그인 라우트가 없다(그쪽
레이트 리밋을 쓴다). 대량 조회는 RLS 범위 안이라 「내가 볼 수 있는 것을 빨리 긁는」 수준이다.

## ⑥ 노출

하-6 참조. 헤더는 좋다 — `nosniff`(11-27 권고가 반영돼 있다) · `X-Frame-Options: DENY` ·
HSTS 2년 preload · CSP `default-src 'self'` 에서 자리마다 좁힘(`scripts/csp-check.js` 가 지킨다).
다운로드는 **서명 URL**이 기본이고(만료 있음) 공개 URL 은 공지 이미지 하나다(중-5).

## ⑦ 의존성

중-6 · 상-2.

## ⑧ 감사 추적

`admin_events` 는 **쓰기 정책이 없다**(service role 만) — 기록하는 주체가 지울 수 없는
모양이다. 다만 **표가 아직 미적용**이다(`db/admin_events_20261127.sql`, 11-27 상-3 그대로).
적용 전에는 비밀번호 초기화·역할 변경·삭제 복구가 **서버 로그 한 줄**로만 남고, 로그는
돌아가며 지워진다. 코드는 이미 전부 돌고 있다 — **적용만 하면 된다.**

---

## ■ 「강력한 보안 체계」 로드맵 — 우선순위와 규모

| # | 할 일 | 왜 | 규모 | 비고 |
|---:|---|---|---|---|
| **R-1** | `admin_events` 적용 + 「다시 보기」·역할 변경까지 전부 기록 | 지금은 관리자 행위를 **나중에 물을 수 없다**. 모든 보안의 바닥이다 | 반나절 (SQL 은 이미 있다) | 중-8·중-9 와 한 묶음 |
| **R-2** | RLS 실제 상태 점검 → 표마다 정책 + 클라이언트 쓰기 걷기 | anon 키는 공개다. **DB 가 마지막 벽**인데 그 벽의 상태를 모른다 | 2~3일 (표 17개 × 정책 + 화면 고치기) | 중-9 → 중-4 차례 |
| **R-3** | 라우트 문턱 표 한 장 (action → 필요한 권한) | 지금은 라우트마다 손으로 적는다. 한 장으로 모으면 빠진 곳이 **눈에 보인다** | 2일 | 중-1 이 그 첫 줄 |
| **R-4** | 레이트 리밋을 **공용**으로 (OCR·메일·내보내기·로그인 실패) | 비용이 나가는 길이 늘고 있다 | 1일 (`lib/rateLimit.ts` 를 넓히면 된다) | 메모리 → Upstash/DB 로 올릴 때 다시 |
| **R-5** | 키 회전 절차 문서 + 분기 1회 | 유출을 **가정**해야 한다. 지금은 회전해 본 적이 없다 | 반나절 + 분기마다 1시간 | service role·ANON·ANTHROPIC·RESEND·CRON |
| **R-6** | 앞단 WAF·국가 제한 (Vercel/Cloudflare) | 공개 폼·로그인은 결국 **앞단에서** 막는 것이 맞다. 한국 밖 접근을 끊으면 공격면이 크게 준다 | 1일 (설정) | 상-1 의 진짜 벽 |
| **R-7** | 2FA (Supabase Auth MFA) | 비밀번호 하나가 전부다. super_admin 부터 | 2~3일 (화면·복구 코드) | 전원 강제는 그 뒤 |
| **R-8** | 세션 정책 (만료·동시 로그인·기기 목록) | 지금은 무활동 30분뿐. 「내 계정 어디서 열려 있나」를 볼 길이 없다 | 2일 | |
| **R-9** | 모니터링·침입 알림 (실패 로그인·429·403 급증) | 지금은 **아무도 보지 않는다**. 로그가 있어도 사람이 안 보면 없는 것과 같다 | 2일 (Vercel 로그 드레인 + 슬랙/메일) | R-4 와 함께 |
| **R-10** | 백업·복구 리허설 | 랜섬·실수 삭제. Supabase PITR 이 **켜져 있는지**조차 확인하지 않았다 | 반나절 확인 + 분기 1회 리허설 | 소프트 삭제(2절)와 짝 |

차례는 **R-1 → R-2 → R-4 → R-6 → R-3 → R-9 → R-7 → R-10 → R-5 → R-8** 을 권한다.
앞의 넷은 「지금 열려 있을 수 있는 것」을 닫는 일이고, 뒤는 「다음에 열리는 것을 막는」 일이다.

---

## ■ 「하」 6건 — **처리 결과** (2026-12-03 밤, 7부 2-3)

전부 다시 보았다. **둘은 고쳤고(하나는 이미 고쳐져 있었다), 넷은 고치지 않는 쪽이 맞다** —
그 까닭을 여기 남긴다. 「적어 두고 둔다」가 「잊는다」가 되지 않게.

| # | 처리 | 무엇을 했나 / 왜 안 했나 |
|---|---|---|
| **하-1** | ✅ **이미 고쳐져 있었다** | `X-XSS-Protection` 은 **2026-12-02 에 뗐다**. `next.config.ts:6` 에 「뗐다」는 주석과 까닭이 적혀 있다 — 이 문서를 쓸 때 그것을 못 보고 미처리로 적었다. **문서가 뒤처진 것**이다. |
| **하-2** | ✅ **고쳤다** | cron 비밀 비교를 **상수 시간**으로. `given !== \`Bearer ${secret}\`` → `sameSecret()`(node `crypto.timingSafeEqual`, 새 패키지 없음). 길이가 다르면 `timingSafeEqual` 이 **던지므로** 먼저 길이를 본다(길이는 헤더에서 어차피 보이는 값이다). `lib/apiCaller.ts` |
| **하-3** | 📌 **둔다** | `/debug/viewport` 는 로그인해야 열리고 **화면 치수만** 보여 준다 — 자료가 하나도 지나가지 않는다. super_admin 으로 좁히는 것을 생각해 봤지만 **그러면 쓸모가 사라진다**: 「/debug/viewport 에 뭐라고 나오나요」는 지원하는 사람이 **일반 사용자**에게 묻는 말이다. 메뉴에 없고 자료가 없으므로 둔다. |
| **하-4** | 📌 **둔다** | `xlsx` 파싱은 **제가 고른 파일을 제 브라우저에서** 읽는다. 남이 보낸 파일을 서버에서 여는 길이 없다. 라이브러리에 권고가 떠 있지만(`npm audit` high, 고칠 판이 없다) 그 전제가 우리에게 없다. ⚠ **남이 올린 엑셀을 서버에서 읽는 기능이 생기면 그날 다시 본다.** |
| **하-5** | 📌 **둔다 — 다만 한 줄 못 박는다** | Next 는 프로덕션에서 스택을 숨긴다. 보이는 것은 **dev 서버(:3000)뿐**이다. → **그 서버를 localhost 밖으로 열지 않는다.** `next dev` 는 기본으로 `0.0.0.0` 에 묶이므로 같은 망에서는 보인다 — 사무실 망에서 쓸 때는 `--hostname 127.0.0.1` 을 붙인다. |
| **하-6** | 📌 **둔다 — 공개되어야 도는 값이다** | `NEXT_PUBLIC_SUPABASE_URL`·`ANON_KEY`·`KAKAO_JS_KEY`·`SITE_URL` 넷은 브라우저에 내려가야 돈다. 비밀이 아니다. ⚠ **다만 `ANON_KEY` 가 공개 값이라는 사실이 다른 곳에서 문제가 된다** — 로그인 문턱(2-2)이 그 키로 우회된다. 그 한계를 `app/api/login/route.ts` 머리글에 적었고, 진짜 벽은 **Supabase 대시보드의 Rate Limits** 다. |

### 「하」에서 배운 것

**문서가 코드보다 늦는다.** 하-1 은 이미 고쳐져 있었는데 미처리로 적혀 있었고,
미적용 SQL 기록도 네 건이 틀렸다(`docs/sql-pending-20261203.md`). 조사 문서는 쓴 날의
사진이다 — **다시 볼 때마다 코드를 먼저 읽어야 한다.**
