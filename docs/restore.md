# 되돌리기 — DB 가 날아갔을 때 (2026-12-03)

> **해 보지 않은 백업은 백업이 아니다.** 아래를 **분기에 한 번** 연습한다 —
> 운영이 아니라 **새 Supabase 프로젝트**에 되돌려 보고, 화면이 뜨는 것까지 본다.
> 연습 기록은 이 문서 맨 아래에 한 줄씩 남긴다.

## 0. 먼저 — 무엇이 어디 있나

| | 어디 | 얼마나 |
|---|---|---|
| DB 덩어리 | GitHub → Actions → `backup` → 그 실행의 Artifacts → `backup-<날짜>` | **90일** |
| 같은 때의 코드 | 같은 Artifacts 안 `code-<날짜>.tar.gz` | 90일 |
| 바깥 저장소(Box) | **아직 없다** — `BOX_*` 시크릿을 넣으면 그때부터 |

받은 파일 이름은 `db-20261204-0300.dump`(custom 포맷) 꼴이다.

⚠ **90일이 지난 것은 없다.** 그보다 오래 보관해야 하면 Box 단계를 채워야 한다
(`.github/workflows/backup.yml` 의 마지막 두 단계).

---

## 1. 새 Supabase 프로젝트를 만든다

1. [supabase.com](https://supabase.com) → **New project**.
   - 이름은 `acctk-ems-restore-<날짜>` 처럼 **되돌리기임을 알 수 있게**.
   - 지역은 운영과 같게(Northeast Asia).
   - DB 비밀번호를 적어 둔다 — 다시 볼 수 없다.
2. 프로젝트가 서면 **Project Settings → Database → Connection string** 에서
   `Direct connection` 주소를 복사한다(`?sslmode=require` 를 붙인다).

> **왜 새 프로젝트인가** — 운영에 바로 되돌리면 「지금 있는 자료」와 섞인다.
> 먼저 새 곳에 되돌려 **눈으로 보고**, 그 뒤에 어디로 갈지 정한다.

## 2. `pg_restore`

```bash
# 받은 Artifacts 를 풀어 둔 자리에서
export RESTORE_URL='postgresql://postgres:<비밀번호>@db.<ref>.supabase.co:5432/postgres?sslmode=require'

pg_restore \
  --no-owner --no-privileges \
  --clean --if-exists \
  --dbname="$RESTORE_URL" \
  db-20261204-0300.dump
```

| 깃발 | 왜 |
|---|---|
| `--no-owner` | 덩어리의 소유자(`postgres@운영`)가 새 곳에 없다 |
| `--no-privileges` | GRANT 를 그대로 옮기면 새 프로젝트의 역할과 어긋난다 |
| `--clean --if-exists` | 같은 이름이 있으면 지우고 넣는다(새 프로젝트라면 할 일이 없다) |

**경고가 많이 나온다 — 대부분 정상이다.** `role "postgres" does not exist`·
`extension already exists` 류는 넘긴다. **멈추는** 오류만 본다.

### 되돌아갔는지 확인 (조회만)

```sql
-- 표마다 줄 수 — 2026-12-03 기준 값과 견준다
select 'quotes' t, count(*) from quotes
union all select 'quote_items', count(*) from quote_items
union all select 'customers', count(*) from customers
union all select 'devices', count(*) from devices
union all select 'contacts', count(*) from contacts
union all select 'engineers', count(*) from engineers
order by 1;
```

2026-12-03 실측 — `quotes` **238** · `quote_items` **629** · `customers` **2,286** ·
`devices` **1,473** · `contacts` **1,469** · `engineers` **96**.
(그 뒤에 늘었을 수 있다. **덩어리를 받은 날**의 수와 견주는 것이 맞다.)

```sql
-- RLS·정책이 함께 왔나
select tablename, policyname, cmd from pg_policies
 where schemaname = 'public' order by tablename, policyname;
```

## 3. 환경변수

새 프로젝트의 값으로 바꾼다. **다섯**이다.

| 이름 | 어디서 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 같은 자리 → `anon` `public` |
| `SUPABASE_SERVICE_ROLE_KEY` | 같은 자리 → `service_role` (**비밀**) |
| `ANTHROPIC_API_KEY` | 그대로 둔다(DB 와 무관) |
| `RESEND_API_KEY` · `INITIAL_PASSWORD` | 그대로 둔다 |

- **로컬**: `.env.local` 을 고친다.
- **Vercel**: Project → Settings → Environment Variables. 세 값을 바꾸고 **Production·
  Preview 둘 다**.

⚠ 키를 바꾸면 **지금 로그인한 사람 전부가 끊긴다**(토큰을 발급한 프로젝트가 달라졌다).
그것이 맞다 — 다른 DB 를 보는 세션은 끊겨야 한다.

## 4. Vercel 재배포

```
Vercel → Deployments → 맨 위 → ⋯ → Redeploy
   ☐ Use existing Build Cache   ← **끈다** (환경변수가 빌드에 박힌다)
```

또는 빈 커밋을 밀어 새로 빌드한다.

## 5. 뜨는지 본다 — **이 다섯을 눈으로**

1. `/login` — 로그인된다(5회 틀리면 1분 안내가 뜬다).
2. `/` — 고객사 목록과 지도가 뜬다(지도는 카카오 키가 필요하다).
3. `/quote` — 분류·양식을 고르면 가격표가 뜬다.
4. `/sales` — 담당자 카드의 금액이 **0이 아니다**.
5. `/cards` — 명함이 보이고, 내 것만 보인다(RLS·소유자 판정).

하나라도 비면 **2번(복구)과 3번(환경변수)** 가운데 어디가 빠졌는지부터 본다.

---

## 분기 연습 기록

| 날짜 | 누가 | 덩어리 | 걸린 시간 | 막힌 자리 |
|---|---|---|---|---|
| — | — | — | — | **아직 한 번도 안 해 봤다** |

> 처음 연습할 때 **이 문서가 틀린 곳**을 여기에 적는다. 복구 문서는 연습으로만 고쳐진다.

---

## 지금 모자란 것 (솔직히)

- **한 번도 복구해 본 적이 없다.** 위 절차는 `pg_dump`/`pg_restore` 의 보통 꼴을
  적은 것이고, 이 DB 로 **해 본 것이 아니다**. 첫 연습에서 바뀔 수 있다.
- **바깥 저장소가 없다.** Artifacts 90일 안에 GitHub 계정까지 잃으면 백업도 함께 잃는다.
- **Storage 는 백업하지 않는다.** `pg_dump` 는 Postgres 만 받는다 — Supabase Storage 의
  파일(견적 PDF·발주서·보고서)은 **이 백업에 없다.** 그 자리는 따로 정해야 한다.
  (명함 사진은 애초에 저장하지 않으므로 잃을 것이 없다.)
- **Auth 사용자**는 `auth` 스키마에 있고 `pg_dump` 가 함께 받는다 — 다만 새 프로젝트로
  옮기면 JWT 비밀이 달라져 **기존 토큰은 전부 무효**다(위 3번의 ⚠).
