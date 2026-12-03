# 자동 로그아웃 전수 조사 — 2026-12-03

「사용 중인데 30분 전에 경고 없이 튕긴다」를 조사했다. **원인은 셋이고 둘은 타이머가
아니었다.** 가장 아픈 것은 명함 묶음 읽기였다.

> ⚠ **[1단계] 재현 실측은 하지 못했다.** 측정용 E2E 계정 로그인이 400 으로 막혀 있다
> (`docs/night-20261202.md` 의 「건너뛴 것」). 로그인이 필요한 여섯 시나리오는 전부
> **재현 안 됨**이고, 그 대신 ① 소스로 경로를 짚고 ② 판정을 **순수 함수로 꺼내 하네스가
> 실제로 돌리게** 했다. 아래 [1단계] 표에 무엇이 측정이고 무엇이 추론인지 적었다.

---

## [0단계] A — /login 으로 보내는 모든 길 (고치기 전)

| # | 파일:줄 | 조건 | 사유 | 고친 뒤 |
|---|---|---|:-:|---|
| A1 | `components/common/SessionManager.tsx:113` | 무활동 30분(보이는 탭) | `idle` | `logout(supabase,'idle')` |
| A2 | `components/common/SessionManager.tsx:205` | 다른 탭 `SIGNED_OUT` + 15초 안의 무활동 표식 | idle 로 **뭉갰다** | `remote_signed_out` 으로 따로 적는다 |
| A3 | `components/layout/Sidebar.tsx:479` | 사람이 눌렀다 | **없음** | `user` |
| A4 | `lib/auth/logout.ts:144` | bfcache 로 되살아났고 세션이 없다 | **없음** | `no_session` · **오류면 그대로 둔다** |
| A5 | `app/account/change-password/page.tsx:115` | 표식을 못 껐다 | **없음** | `refresh_invalid` |
| A6 | `app/login/page.tsx:71` | 로그인 직후 퇴사 판정 | (화면이 글자로 알린다) | 그대로 |
| A7 | `middleware.ts:72` | `!user` + 보호 경로 | **없음** | `no_session` + **쿠키를 싣고** |
| A8 | `middleware.ts:126` | 퇴사(`resigned_date`) | `resigned` | 그대로 + **쿠키를 싣고** |
| A9 | `middleware.ts:136` | 비밀번호 강제 변경 | (변경 화면으로) | 그대로 + **쿠키를 싣고** |

**사유가 붙던 자리는 둘(A1·A8)뿐이었다.** 나머지 일곱은 아무 말 없이 로그인 화면이었다 —
그래서 신고를 받아도 어느 길로 끊겼는지 알 수 없었다.

## [0단계] B — 미사용 타이머

| 항목 | 조사 결과(고치기 전) |
|---|---|
| 위치 | `components/common/SessionManager.tsx`(앱 뿌리의 `layout.tsx` 에 한 번 꽂혀 있다) |
| 활동 사건 | `pointerdown`·`keydown`·`touchstart`(바로) · `scroll`·`mousemove`(10초 스로틀) · `visibilitychange`(복귀). **잡는 단계**(capture)로 듣는다 |
| **빠진 것** | **앱의 서버 호출** — 명함 OCR 이 여기 걸린다(아래 F) |
| 타이머 방식 | `setInterval(check, 10초)` + `Date.now() - lastActivity` **견주기**. 백그라운드 스로틀에 안전하다(이미 올바른 방식이었다) |
| 백그라운드 탭 | **아무것도 하지 않는다**(`visibilityState !== 'visible'` 이면 즉시 return). 돌아온 순간에 한 번에 판정 |
| 다중 탭 공유 | `localStorage.lastActivity` 로 **공유**. 다만 **그 자리에서 받지 않고** 다음 10초 검사를 기다렸다 |
| 경고창 | 있다. **로그아웃 1분 전**(`WARN_MS = 29분`), 공용 `ModalCard` + `Z.confirm`, 단추 하나(「계속 사용」) |

## [0단계] C — Supabase 클라이언트

| 항목 | 결과 |
|---|---|
| `autoRefreshToken` | **true**(브라우저에서 켜진다 — `@supabase/ssr@0.9.0` 의 `createBrowserClient` 가 정한다) |
| `persistSession` | **true** |
| `detectSessionInUrl` | **true** |
| 저장 위치 | **쿠키**(`sb-<project>-auth-token`, base64url) |
| `onAuthStateChange` | **`SIGNED_OUT` 하나만** 듣는다(SessionManager). `TOKEN_REFRESHED`·`USER_UPDATED` 는 **아무도 듣지 않는다** — 들을 일이 없어 그대로 둔다 |
| 클라이언트 수 | `createClient()` 호출 **103회 · 82파일**. ⚠ 그런데 **인스턴스는 하나**다 — `createBrowserClient` 가 브라우저에서 **싱글턴**이다(`cachedBrowserClient`, 소스로 확인). 「여러 GoTrueClient 가 서로 갱신을 다툰다」는 **해당 없음** |
| storage 키 충돌 | 없다(키가 하나다) |

## [0단계] D — 401 처리

**401 한 번에 로그아웃하는 곳은 하나도 없다.** 저장소 전체를 훑었다 —
`lib/apiCaller.ts` 는 401·403 을 **만드는** 쪽이고, 받는 쪽(`lib/customerChange.ts` ·
`lib/quoteMutations.ts` · `lib/semiContact/index.ts` · `lib/appData/me.ts`)은 전부
**글자로 보여 주기만** 한다. fetch 래퍼는 **없었다**(자리마다 직접 부른다).

> 그래서 「401 → 먼저 refresh 1회 → 재요청」은 **넣지 않았다.** 아래 「다르게 둔 곳」 참조.

## [0단계] E — 미들웨어 ⚠ **여기 둘이 진짜 원인이었다**

```ts
  const askUser = async () => {
    try {
      const { data } = await supabase.auth.getUser()   // ← error 를 버린다
      return data.user
    } catch { return null }
  }
```

**E-1 · 망 오류를 「없는 사람」으로 봤다.** supabase-js 는 망 오류·5xx 에 **예외를 던지지
않는다** — `{ user: null, error }` 를 돌려준다. 그 error 를 버리고 `user === null` 만 보았으니,
**와이파이가 한 번 끊기거나 Auth 가 한 번 500 을 주면 멀쩡한 세션이 /login 으로** 보내졌다.
250ms 재시도가 있었지만 두 번 다 실패하면 끝이다.

**E-2 · redirect 가 갱신된 쿠키를 버렸다.** `getUser()` 는 만료된 access token 을 **그 자리에서
갱신**하고 새 쿠키를 `setAll` 로 `supabaseResponse` 에 심는다. 그런데 보내는 자리 넷은 전부
`NextResponse.redirect(url)` 로 **새 응답**을 만들어 그 쿠키를 잃었다. Supabase 는 refresh
token 을 쓸 때마다 **회전**시키므로, 새 쿠키를 못 받은 브라우저는 **이미 써 버린 토큰**을
들고 있다가 다음 갱신에서 거절당한다(`Invalid Refresh Token: Already Used`) —
**세션이 그 자리에서 죽는다.**

> ⚠ 이 길은 **오늘(12-03) 넣은 비밀번호 강제 변경 때문에 상시화되기 직전이었다.** 깃발이
> 켜진 사람은 화면을 옮길 때마다 A9 를 지난다. 전원에게 깃발을 켜는 SQL 과 함께 나갔다면
> **모두가 한 시간마다 세션을 잃었다.**

**백그라운드 탭 1시간 뒤 복귀** — 유력 후보로 지목된 경로다. 조사 결과 **access token 만료
자체로는 끊기지 않는다**(복귀 시 첫 요청에서 `getUser()` 가 갱신한다). 끊기는 것은 그
요청이 **redirect 로 끝날 때**(E-2)이거나 **그 순간 망이 흔들릴 때**(E-1)다.

## [0단계] F — 명함 검토 화면 ⚠ **신고의 본체**

| 항목 | 결과 |
|---|---|
| OCR 호출 | `lib/cardBulkRead.ts:244` — `fetch('/api/cards/ocr-bulk', …)`. **활동으로 세지 않았다** |
| 걸리는 시간 | 쪽당 3.5초(`SEC_PER_PAGE`) → **300장 ≈ 17.5분 · 500장 ≈ 29분** |
| 그동안 사람은 | 진행 줄을 **보고만 있다**. 마우스·키보드를 건드리지 않는다 |
| 검토 상태 저장 | `lib/cardImportSession.ts:78` — **`let session` 모듈 변수**(메모리뿐). 쪽 이미지·합치기·버리기가 그 탭에만 있다 |

**그래서 이렇게 된다** — 500쪽을 걸고 자리를 비우면, 읽기가 끝나기 **전에** 30분이 차서
로그아웃되고 **읽은 것·검토한 것이 통째로 사라진다.** 300장이면 17.5분을 읽고, 이어서
검토하는 동안(쪽을 들여다보다 한 번 누르는 일) 또 조용해져 같은 일이 난다.

---

## [1단계] 재현 — 무엇을 재고 무엇을 못 쟀나

| # | 시나리오 | 결과 | 어느 경로인가 |
|---|---|---|---|
| 1 | 2분으로 줄여 ①아무것도 안 함 ②마우스 ③키 ④스크롤 ⑤서버 호출만 | **재현 안 됨**(로그인 불가) | — |
| 2 | 탭 둘 — A 방치 · B 사용 | **재현 안 됨** | — |
| 3 | access token 만료(refresh 는 유효) | **재현 안 됨** | — |
| 4 | refresh token 훼손 | **재현 안 됨** | — |
| 5 | 네트워크 10초 차단 후 복구 | **재현 안 됨** | — |
| 6 | 백그라운드 → 복귀 직후 첫 요청 | **재현 안 됨** | — |

**대신 한 것** — 판정을 전부 순수 함수로 꺼내(`lib/session/idle.ts`) 하네스가 **실제로
돌린다**. 시각만 넘기므로 30분을 기다릴 필요가 없다:

| 재어 본 것 | 결과 |
|---|---|
| 30분 한도에서 0·27·28·29·30·45분 | `ok` · `ok` · **warn** · warn · **logout** · logout |
| 숨은 탭 29분 · 45분 | `ok` · `ok`(끊지 않는다) |
| 명함 검토 중 29분 · 45분 | `ok` · `ok`(**끊지 않는다**) |
| 환경변수 없음·빈 값·`2`·`0`·`abc`·`-5` | 30 · 30 · 2 · **0(끈다)** · 30 · 30 |
| `/api/cards/ocr-bulk` | **활동으로 센다** |
| `/api/approval?box=inbox`(60초 폴링) | **세지 않는다**(세면 세션이 영원해진다) |
| Supabase REST · 환율 API · `/dashboard` | 세지 않는다 |
| 망 오류(`AuthRetryableFetchError`·0·429·500·`Failed to fetch`) | **「못 물어봤다」** |
| `Already Used` · 401 · `invalid_grant` | **「없는 사람」** |

시나리오 1-⑤(「서버 호출만 있을 때 연장되나」)는 그 가운데 **`countsAsActivity` 로 재었다** —
실제 브라우저에서 돌린 것은 아니다.

---

## 실제 원인 — 한 줄씩

1. **명함 OCR 이 활동으로 세어지지 않았다.** 300~500장을 읽는 17~29분이 「쉰 시간」으로
   세어져 읽는 도중에 끊겼고, 검토 상태는 메모리뿐이라 함께 사라졌다. (F)
2. **미들웨어가 `getUser()` 의 error 를 버렸다.** 망이 한 번 끊기면 멀쩡한 세션이 로그인
   화면으로 갔다. (E-1)
3. **redirect 가 갱신된 쿠키를 버렸다.** 회전된 refresh token 을 잃어 다음 갱신에서
   세션이 죽었다 — 12-03 의 강제 변경과 겹치면 전원에게 상시화됐을 것이다. (E-2)
4. (작은 것) 경고가 **1분 전**이라 자리를 비운 사람이 못 봤고, 다른 탭의 활동을 **그
   자리에서 받지 않아** 옆 창에서 일하는 중에 이 창에 경고가 떴다. (B)
5. (작은 것) 사유가 **둘뿐**이라 어느 길로 끊겼는지 알 수 없었다. (A)

---

## 고친 파일

| 파일 | 무엇 |
|---|---|
| `lib/session/reasons.ts`(새) | 사유 일곱 · 글자 · 기록(`ems.lastLogout`) · 「못 물어봤나」 판정. **순수**(미들웨어도 쓴다) |
| `lib/session/logout.ts`(새, `lib/auth/logout.ts` 를 대신한다) | `logout(supabase, reason)` — **사유 필수**. 끊는 방법은 종전 그대로 |
| `lib/session/idle.ts`(새) | 한도·경고 2분·활동 목록·`countsAsActivity`·`idleVerdict`. **순수** |
| `lib/session/pause.ts`(새) | `holdIdleTimer(who)` — 명함 화면이 타이머를 멈춘다 |
| `components/common/SessionManager.tsx` | 판정을 모듈로, **fetch 한 겹**, storage 이벤트, 2분 경고, 끄기 스위치 |
| `middleware.ts` | `redirectKeepingCookies` 넷 · 「못 물어봤다」 구분 |
| `components/auth/LastLogoutNote.tsx`(새) | 로그인 화면 아래 「사유 · 시각 · 화면」 한 줄 |
| `app/login/page.tsx` | 그 한 줄을 그린다 |
| `components/layout/Sidebar.tsx` · `app/account/change-password/page.tsx` | 사유를 붙여 부른다 |
| `app/cards/import/page.tsx` · `components/cards/BulkImportModal.tsx` | `holdIdleTimer` |
| `.env.example` | `NEXT_PUBLIC_IDLE_LOGOUT_MINUTES`(이름만) |
| `scripts/idle-logout-check.js`(새) · `session-idle-check.js` · `logout-check.js` · `reset-password-check.js` | 하네스 |

---

## [3단계] 재검증

| 검사 | 결과 |
|---|---|
| **사유 없이 `/login` 으로 보내는 줄** (저장소 전체 훑기) | **0** |
| 판정 표(28분 경고 · 30분 로그아웃 · 숨은 탭 · 멈춤) | 전부 통과 |
| 명함 화면에서 타이머 정지 | 통과(겹쳐 잡기·같은 이름 두 번도) |
| 활동 목록 고정 · 폴링 제외 | 통과(**도는 폴링이 제외 목록에 있는지**까지 센다) |
| 미들웨어 — 쿠키 보존 넷 · 망 오류 구분 | 통과(맨손 redirect 는 그 함수 안의 한 번뿐) |
| `npm run check` | 오류 0 · 경고 30(기준선 30) · 하네스 **144개 전부** |

**다시 재야 하는 것** — [1단계] 여섯 시나리오는 E2E 계정 비밀번호를 맞춰 주면 바로
돌릴 수 있다(`NEXT_PUBLIC_IDLE_LOGOUT_MINUTES=2` 로 두고 재면 2분이면 한 바퀴다).

---

## 다르게 둔 곳

| 무엇 | 왜 |
|---|---|
| **401 → refresh 1회 → 재요청**을 넣지 않았다 | 중앙 fetch 래퍼가 **없다**(자리마다 직접 부른다). 그리고 **401 로 끊는 곳이 하나도 없다**(D) — 끊지 않는 401 에 재시도를 끼우려면 호출 자리 수백 곳을 건드려야 하고, 그 자리들은 이미 401 을 글자로 보여 준다. `refresh_invalid` 로 끊는 자리는 Supabase SDK 의 자동 갱신이 **정말** 실패할 때뿐이다 |
| 활동으로 세는 범위를 **같은 출처 `/api/*`** 로 좁혔다 | 바깥 호출에는 **토큰 자동 갱신**이 섞여 있다 — 그것을 활동으로 세면 아무도 안 쓰는 탭이 스스로 살아 있게 된다 |
| 폴링을 **제외 목록**으로 뺐다 | 사이드바 배지가 60초마다 `/api/approval` 을 읽는다. 세면 화면을 켜 둔 것만으로 타이머가 끝없이 밀려 **무활동 로그아웃이 사실상 사라진다**. 새 폴링을 빠뜨리지 않게 하네스가 센다 |
| 다른 탭 `SIGNED_OUT` 에 **모달을 띄우지 않았다** | 그 시점에 세션이 이미 없어 화면이 아무것도 못 한다. 대신 **사유와 하던 일을 적어** 로그인 화면이 「다른 창에서 로그아웃되었습니다 · 하던 작업은 저장되지 않았습니다」를 보여 준다 |
| 사유 문구를 `lib/textTokens.ts` 가 아니라 `lib/session/reasons.ts` 에 두었다 | 그 파일은 **색·타이포 토큰** 파일이다(글자가 하나도 없다). 문구는 사유 목록과 **같은 자리**에 있어야 하나를 더할 때 다른 하나를 잊지 않는다. **색은 토큰을 쓴다**(`TEXT_DISABLED`) |
| 검토 상태를 **sessionStorage 로 옮기지 않았다** | 이 절에서 멈춘 것은 「끊기지 않게」다. 끊기지 않으면 옮길 까닭이 약해지고, 옮기는 일은 작지 않다(쪽 이미지는 재추출·원본 150MB 는 저장 불가라 **파일을 다시 고르는 흐름**이 필요하다). 다음 회차로 미뤘다 — 아래 |

## 남은 것

1. **검토 상태 이어가기**(sessionStorage) — 읽힌 값·승인·합치기만 저장하고 쪽 이미지는
   재추출, 원본은 다시 고르게. 타이머를 멈춰 두었으므로 급하지 않다.
2. **[1단계] 여섯 시나리오 실측** — E2E 계정 비밀번호가 필요하다.
3. `TOKEN_REFRESHED` 를 듣고 갱신 실패를 한 곳에서 보는 자리 — 지금은 SDK 가 알아서
   하고, 실패하면 `getUser()` 가 「없는 사람」으로 떨어진다(그때는 미들웨어가 보낸다).
