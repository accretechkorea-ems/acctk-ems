-- 최초 로그인 시 **비밀번호 변경 강제** — 재직자 전원에게 표식을 켠다 (2026-12-03)
--
-- ── 무엇을 하나 ──────────────────────────────────────────────────────────
--   `engineers.must_change_password` 를 **재직 계정 전부**에 true 로 켠다. 켜진 사람은
--   비밀번호를 바꿀 때까지 ① 어느 화면으로도 못 가고(middleware.ts) ② 어느 라우트도
--   쓸 수 없다(lib/apiCaller.ts — 403 「비밀번호를 먼저 바꿔 주세요」). 바꾸는 그 라우트
--   하나만 지난다(app/api/account/password-changed).
--
-- ── 왜 전원인가 ──────────────────────────────────────────────────────────
--   계정을 만들 때 **다 같은 초기 비밀번호**를 줬다. 그 값을 아는 사람이 남의 계정으로
--   들어갈 수 있다 — 바꾼 사람과 안 바꾼 사람을 **가릴 자료가 이 DB 에 없다**(아래).
--   그래서 전원을 한 번 지나가게 한다. 이미 바꾼 사람은 한 번 더 바꾸면 된다.
--
-- ── ⚠ 「이미 바꾼 계정」은 가려내지 못한다 ───────────────────────────────
--   가릴 길을 찾아봤고 **없다** —
--     · `engineers` 에 「비밀번호를 바꾼 시각」 칸이 없다([0단계] ①이 그것을 보여 준다).
--     · `auth.users.updated_at` 은 비밀번호 말고도 바뀐다(이메일·메타데이터·마지막 로그인).
--       그리고 이 SQL 은 `auth` 스키마를 건드리지 않는다(읽는 것도 하지 않는다 —
--       Supabase 의 그 표를 판정 근거로 쓰기 시작하면 되돌릴 때 알 수 없다).
--     · `admin_events` 는 2026-12-03 에 적용됐다. 그 전의 변경은 **기록이 아예 없다**.
--   그러므로 **전원 true** 다. 그 사실을 보고에 적는다.
--
-- ── 비워 두는 것 둘 ──────────────────────────────────────────────────────
--   ① **퇴사자는 건드리지 않는다**(resigned_date is not null). 들어올 일이 없고, 표식을
--      켜 두면 나중에 되살릴 때 까닭 없는 깃발이 남는다.
--   ② **super_admin 둘은 제외한다**(jwkwon@ · sclee@). 전원이 동시에 막히면 되돌릴 사람이
--      없어진다 — 문턱을 잘못 걸었을 때 풀 수 있는 손이 둘은 남아 있어야 한다.
--      ⚠ 그 둘도 안전한 것은 아니다: 두 계정이 초기 비밀번호를 쓰고 있으면 그대로다.
--        **사람이 직접 바꾸게** 알려야 한다(이 SQL 이 할 수 있는 일이 아니다).
--
-- ── 되돌리기 ─────────────────────────────────────────────────────────────
--   [3단계] 한 줄이면 전부 꺼진다. 누가 이미 바꿨는지는 그 뒤로 `admin_events` 의
--   `password_changed` 줄로 센다(2026-12-03부터 쌓인다).
--
-- ── 칸이 없으면(42703) ───────────────────────────────────────────────────
--   `db/must_change_password_20261126.sql` 을 먼저 돌린다(2026-11-26 적용 완료).
--   [0단계] ①이 **없다**고 나오면 이 파일을 돌리지 말고 그것부터 돌린다 —
--   칸 없이 돌리면 [1단계]가 42703 으로 떨어지고 아무 일도 일어나지 않는다.

-- ══════════════════════════════════════════════════════════════════════════
-- [0단계] 먼저 본다 (읽기만 — 네 줄)
-- ══════════════════════════════════════════════════════════════════════════

-- ① 깃발 칸이 있나. 그리고 「비밀번호를 바꾼 시각」 칸이 정말 없나.
--    → must_change_password 1행(boolean) · password_changed_at 0행이어야 한다.
select column_name, data_type, column_default, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'engineers'
   and column_name in ('must_change_password', 'password_changed_at', 'resigned_date', 'role')
 order by column_name;

-- ② 지금 켜져 있는 수 — 돌린 뒤와 견준다.
select must_change_password, count(*) as 계정수
  from public.engineers
 group by must_change_password
 order by 1;

-- ③ 이 SQL 이 켤 대상 수 — 재직자에서 super_admin 둘을 뺀 수.
--    ⚠ role 칸이 아직 없는 DB 라면 이 줄이 42703 으로 떨어진다. 그때는 ④를 쓴다.
select count(*) as 대상수
  from public.engineers
 where resigned_date is null
   and lower(coalesce(email, '')) not in ('jwkwon@accretechkorea.com', 'sclee@accretechkorea.com');

-- ④ 그 둘이 실제로 어느 줄인지 — 이메일을 눈으로 확인한다(제외가 맞는지).
--    ⚠ 메일 주소가 위와 다르면 [1단계]의 목록을 **그 값으로 고쳐** 돌린다.
select engineer_id, name, email, resigned_date, must_change_password
  from public.engineers
 where lower(coalesce(email, '')) like 'jwkwon@%'
    or lower(coalesce(email, '')) like 'sclee@%'
 order by engineer_id;

-- ══════════════════════════════════════════════════════════════════════════
-- [1단계] 켠다 — [0단계]를 보고 돌린다
-- ══════════════════════════════════════════════════════════════════════════

begin;

update public.engineers
   set must_change_password = true
 where resigned_date is null
   -- 되돌릴 손 둘은 남긴다(머리말 ②).
   and lower(coalesce(email, '')) not in ('jwkwon@accretechkorea.com', 'sclee@accretechkorea.com')
   -- 이미 켜져 있는 줄은 건드리지 않는다(재실행 안전 · 쓰기 수를 줄인다).
   and coalesce(must_change_password, false) = false;

-- 켜진 수를 바로 확인한다. 전원이 아니라 재직자 수여야 한다.
select must_change_password, count(*) as 계정수
  from public.engineers
 group by must_change_password
 order by 1;

commit;

-- ══════════════════════════════════════════════════════════════════════════
-- [2단계] 돌린 뒤 — 사람이 할 일
-- ══════════════════════════════════════════════════════════════════════════
--   · 서버에 환경변수 `INITIAL_PASSWORD` 를 넣는다(초기 비밀번호 값). 그 값과 같은
--     비밀번호는 라우트가 거절한다. **값은 어느 파일에도 적지 않는다** —
--     이름만 .env.example 에 있다.
--   · 넣지 않아도 흐름은 돈다(길이 규칙만 걸린다). 그때는 초기값을 그대로 다시 쓸 수
--     있으므로, 넣는 쪽이 이 절의 핵심이다.
--   · super_admin 둘에게는 **직접 바꾸라고 알린다**(이 SQL 이 켜지 않은 둘이다).

-- ══════════════════════════════════════════════════════════════════════════
-- [3단계] 되돌리기 — 문턱을 잘못 걸었을 때 (주석을 걷고 돌린다)
-- ══════════════════════════════════════════════════════════════════════════
-- update public.engineers set must_change_password = false where must_change_password;

notify pgrst, 'reload schema';
