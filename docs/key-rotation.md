# 키 회전 — 어디서 받고, 어디에 넣고, 어떻게 확인하나 (2026-12-03)

> **언제 돌리나** — ① 사람이 나갔는데 그 사람이 키를 봤을 때 ② 키가 어딘가에 찍혔을 때
> (로그·스크린샷·채팅) ③ 아무 일이 없어도 **반년에 한 번**.
>
> 순서가 중요하다: **새 키를 넣고 → 확인하고 → 옛 키를 버린다.** 거꾸로 하면 그 사이에
> 서비스가 멈춘다. 아래 표의 「겹칠 수 있나」가 그 가능 여부다.

| 키 | 어디서 받나 | 어디에 넣나 | 겹칠 수 있나 |
|---|---|---|---|
| Supabase `anon` | 대시보드 → Settings → API | Vercel · `.env.local` | ❌ 한 쌍뿐 |
| Supabase `service_role` | 같은 자리 | Vercel · `.env.local` | ❌ 한 쌍뿐 |
| Anthropic | console.anthropic.com → API keys | Vercel · `.env.local` | ✅ 여러 개 |
| Resend | resend.com → API Keys | Vercel · `.env.local` | ✅ 여러 개 |
| GitHub PAT | github.com → Settings → Developer settings | Vercel · 저장소 Secrets | ✅ 여러 개 |

---

## 1. Supabase `anon` / `service_role`

**⚠ 가장 조심할 것.** 이 둘은 **한 쌍뿐**이고, 돌리면 **옛 키가 바로 죽는다**.
그리고 돌리면 **지금 로그인한 사람 전부가 끊긴다**(JWT 비밀이 함께 바뀐다).

### 받는 곳
```
Supabase → 프로젝트 → Settings → API → Project API keys
  → anon public      (브라우저에 내려가는 값. 비밀이 아니다)
  → service_role     (**비밀**. 브라우저에 절대 내려가면 안 된다)
회전: 같은 화면의 "Generate new JWT secret" (또는 Legacy API keys → Roll)
```

### 넣는 곳 — **셋 다**
1. **Vercel** → Project → Settings → Environment Variables
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` · `SUPABASE_SERVICE_ROLE_KEY`
   → **Production·Preview 둘 다** 바꾼다.
2. **로컬** `.env.local`
3. **GitHub Actions** — 지금은 쓰지 않는다(백업은 `SUPABASE_DB_URL` 만 쓴다).

### 돌리는 순서
```
① 사람이 적은 때를 고른다 (전원 로그아웃된다 — 미리 알린다)
② Generate new JWT secret
③ Vercel 의 두 값을 바꾼다
④ Redeploy — **빌드 캐시를 끈다** (NEXT_PUBLIC_* 은 빌드에 박힌다)
⑤ .env.local 도 바꾼다
```

### 확인
- `/login` 에서 로그인된다.
- `/cards` 에서 **내 명함만** 보인다 → `anon` + RLS 가 돈다.
- `/api/approval?box=inbox` 가 자료를 준다 → `service_role` 이 돈다.
- 비로그인으로 `/dashboard` → `307 /login?reason=no_session`.

⚠ `SUPABASE_DB_URL`(백업용)은 **따로**다. DB 비밀번호를 바꾸면 그 시크릿도 바꾼다
(Settings → Database → Reset database password).

---

## 2. Anthropic (`ANTHROPIC_API_KEY`)

명함 OCR 이 쓴다. **겹칠 수 있다** — 새 키를 넣고 확인한 뒤 옛 키를 지운다.

```
① console.anthropic.com → API keys → Create Key
② Vercel 의 ANTHROPIC_API_KEY 를 새 값으로 (Production·Preview)
③ Redeploy
④ 확인: 명함 한 장을 사진으로 올려 읽힌다 (/cards → 「+」 → 사진으로 읽기)
   ⚠ 돈이 든다 — 한 장이면 4,118 토큰(약 1원 미만)
⑤ 옛 키를 Revoke
```

안 돌아가면 **라우트가 `{ ok:false, reason:'no_key' }` 를 조용히 돌려준다**
(화면에 「OCR 설정이 없습니다」가 뜬다) — 500 이 아니므로 로그를 봐야 안다.
`[cards-ocr] ANTHROPIC_API_KEY 가 없다`.

---

## 3. Resend (`RESEND_API_KEY`)

리드 폼이 메일을 보낼 때 쓴다. **겹칠 수 있다.**

```
① resend.com → API Keys → Create → 권한은 **Sending access** 만
② Vercel 의 RESEND_API_KEY (Production·Preview) → Redeploy
③ 확인: /lead 에서 리드 하나를 넣어 본다 → 메일이 온다
   ⚠ 공개 폼이라 속도 제한이 있다(주소마다 10분 5번)
④ 옛 키 삭제
```

---

## 4. GitHub PAT (`GITHUB_DISPATCH_TOKEN`)

「지금 백업」 단추가 Actions 를 손으로 돌릴 때만 쓴다. **겹칠 수 있다.**

```
① github.com → Settings → Developer settings → Personal access tokens
   → Fine-grained tokens → Generate new token
   Repository access: **이 저장소 하나만**
   Permissions: Actions → **Read and write** (그것 하나면 된다)
   만료: 90일 (짧게 두고 자주 돌린다)
② Vercel 의 GITHUB_DISPATCH_TOKEN → Redeploy
③ 확인: POST /api/admin/backup (super_admin 으로)
   → { ok: true, actionsUrl } 이 오고 Actions 에 실행이 하나 선다
   토큰이 틀리면 **404** 가 온다 → 「흐름이나 저장소를 찾지 못했습니다」
④ 옛 토큰 Delete
```

---

## 어디에 **넣지 말아야** 하나

- `.env.example` — **이름만** 적는 파일이다. 커밋되므로 값이 들어가면 되돌릴 수 없다.
- 커밋 메시지·PR 본문·이 문서 — 어디에도 값을 적지 않는다.
- 로그 — 라우트가 키를 찍지 않는다(`[login]` 은 계정 앞 두 글자만, `[cards-ocr]` 은
  토큰 수만). 새 로그를 쓸 때 그 규칙을 지킨다.
- 스크립트의 기본값 — `process.env.X || '하드코딩'` 을 쓰지 않는다. 없으면 **말한다**.

## 돌린 기록

| 날짜 | 어느 키 | 누가 | 까닭 |
|---|---|---|---|
| — | — | — | **아직 한 번도 안 돌렸다** |

> 돌릴 때마다 한 줄. 「언제 마지막으로 돌렸나」를 아는 것이 반년 규칙의 전부다.
