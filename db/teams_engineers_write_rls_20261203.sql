-- teams · engineers — **브라우저는 읽기만** (2026-12-03 초안, 5절 보안)
--
-- ── 왜 ───────────────────────────────────────────────────────────────────
--   이 둘은 **권한의 뿌리**다. teams 가 사업부와 메뉴 권한을 들고(teams.division ·
--   team_permissions), engineers 가 역할(role)과 소속을 든다. 그 두 표를 브라우저가
--   고칠 수 있으면 **권한 체계 전체가 종이**가 된다 — 제 역할을 super_admin 으로 바꾸면
--   끝이다.
--
--   코드 쪽은 **거의** 그렇게 되어 있다 — 팀·직원을 고치는 길은 service role 라우트다
--   (`/api/team` · `/api/team-permissions` · `/api/team-perms` · `/api/update-engineer` ·
--    `/api/create-user` · `/api/delete-user` · `/api/engineer-sales-scope`, 전부
--    `loadCaller({ kind: 'superadmin' })`). 2026-11-26 에 손으로 준 teams 의 임시 쓰기
--   권한도 `db/revoke_teams_grant_20261126.sql` 로 회수했다.
--
--   ⚠ **예외가 하나 있다 — 「내 정보」 화면**(`app/account/page.tsx:265`)이 브라우저에서
--     `engineers` 를 **직접 고친다**. 제 줄만 고치고(`.eq(engineer_id, 내 번호)`) 칸도
--     일곱뿐이다(name·initials·tel·profile_image_url·home_address·home_lat·home_lng).
--     지금 그것을 막고 있는 것은 **열 단위 GRANT** 다(db/APPLIED.md 2026-10-28 —
--     engineers 는 열 단위 권한 표다. `role` 이 열려 있지 않으니 역할을 못 바꾼다).
--     그래서 이 파일은 engineers 의 update 를 **통째로 막지 않는다** — 막으면 「내 정보」
--     저장이 그 자리에서 멈춘다. **제 줄만** 고치도록 정책으로 좁히고, 어느 칸을
--     고칠 수 있는지는 종전대로 GRANT 가 정한다(자물쇠 둘이 겹친다).
--   (2026-12-02 전수 확인: 브라우저의 `from('teams').insert|update|delete` 0곳,
--    `from('engineers').update` 는 그 한 곳뿐.)
--
--   **남은 것은 DB 쪽 못**이다 — 코드가 안 쓰는 것과 DB 가 못 쓰게 막는 것은 다르다.
--   anon·authenticated 키는 브라우저 번들에 들어 있어 누구나 꺼낼 수 있고, PostgREST 는
--   그 키로 직접 부를 수 있다. **RLS 가 마지막 벽**이다.
--
-- ── 무엇을 하나 ──────────────────────────────────────────────────────────
--   ① 두 표에 RLS 를 켠다(이미 켜져 있으면 아무 일도 하지 않는다).
--   ② **읽기 정책만** 둔다 — 로그인한 사람은 전원 읽는다(사이드바·담당자 고르기·팀 배지가
--      그 자료로 돈다. 좁히면 화면이 멈춘다).
--   ③ **쓰기 정책은 두지 않는다** — insert·update·delete 정책이 하나도 없으면
--      authenticated 로는 쓸 수 없다. service role 은 RLS 를 지나지 않으므로 라우트는 그대로 돈다
--      (`db/admin_events_20261127.sql` 가 쓰는 것과 같은 모양이다 — 기록표의 그 규칙).
--   ④ 열 권한(GRANT)도 함께 거둔다 — RLS 와 GRANT 는 **다른 자물쇠**다. 둘 다 잠가야 한다.
--
-- ⚠ **초안이다.** [0단계]를 먼저 돌려 지금 상태를 보고, ③의 「지금 있는 쓰기 정책」이
--   비어 있는지 확인한 뒤에 [1단계]의 주석을 걷는다. 화면이 읽는 길을 막지 않는지가
--   가장 중요하다 — 읽기 정책을 먼저 만들고 그 다음에 쓰기를 잠근다.
--
-- 재실행 안전 — `drop policy if exists` · `enable row level security` 는 여러 번 돌려도 같다.


-- ════════════════════════════════════════════════════════════════
-- [0단계] 지금 어떻게 되어 있나 — 돌리기 전에 본다
-- ════════════════════════════════════════════════════════════════
--
-- ① RLS 가 켜져 있나.
--   select relname, relrowsecurity, relforcerowsecurity
--     from pg_class where relname in ('teams', 'engineers', 'team_permissions');
--
-- ② 지금 걸린 정책 전부 — **쓰기 정책이 있으면 그것이 이 파일이 지울 대상**이다.
--   select tablename, policyname, cmd, roles::text, qual, with_check
--     from pg_policies
--    where schemaname = 'public' and tablename in ('teams', 'engineers', 'team_permissions')
--    order by tablename, cmd, policyname;
--
-- ③ 열 권한(GRANT) — authenticated·anon 에 insert/update/delete 가 있나.
--   select grantee, table_name, privilege_type, column_name
--     from information_schema.column_privileges
--    where table_schema = 'public' and table_name in ('teams', 'engineers')
--      and grantee in ('anon', 'authenticated')
--      and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
--    order by table_name, grantee, privilege_type, column_name;
--   select grantee, table_name, privilege_type
--     from information_schema.role_table_grants
--    where table_schema = 'public' and table_name in ('teams', 'engineers', 'team_permissions')
--      and grantee in ('anon', 'authenticated')
--    order by table_name, grantee, privilege_type;
--
-- ④ **정말 못 쓰는지** 본 뒤에 판단한다 — 로그인한 계정의 키로(service role 아님):
--   curl -X PATCH "$URL/rest/v1/engineers?engineer_id=eq.<내 번호>" \
--     -H "apikey: $ANON" -H "Authorization: Bearer <그 계정의 access_token>" \
--     -H "Content-Type: application/json" -d '{"role":"super_admin"}'
--   → 401·403·0행이어야 한다. 200 이고 줄이 바뀌면 **이 파일을 바로 돌린다**.
--   ⚠ 운영에서 돌릴 때는 **제 계정·제 줄**로만 한다(바뀌면 되돌린다).
--
-- ⑤ 되돌리는 길 — 이 파일을 돌린 뒤 화면이 멈추면 읽기 정책을 넓힌다.
--   create policy teams_select_all on public.teams for select to authenticated using (true);


-- ════════════════════════════════════════════════════════════════
-- [1단계] 읽기만 열고 쓰기는 닫는다 — ⚠ **[0단계]를 다 본 뒤에**
-- ════════════════════════════════════════════════════════════════
--
-- 아래 블록은 **주석으로 묶어 두었다.** 그대로 두면 이 파일은 아무 일도 하지 않는다.
--
/*
begin;

-- 「지금 로그인한 사람의 번호」 — 정책이 쓴다.
--   db/rls_four_tables_20261128.sql 과 **같은 정의**다(먼저 돌아갔으면 그대로 덮어쓴다).
create or replace function public.current_engineer_id()
returns bigint
language sql
stable
security definer
set search_path = public
as $
  select e.engineer_id from public.engineers e
   where e.email = auth.jwt() ->> 'email'
   limit 1
$;
grant execute on function public.current_engineer_id() to authenticated;

-- ── teams ────────────────────────────────────────────────────────────────
alter table public.teams enable row level security;

-- 읽기 — 로그인 전원. 사이드바(사업부)·팀 배지·담당자 고르기가 이 표를 읽는다.
drop policy if exists teams_select_authenticated on public.teams;
create policy teams_select_authenticated
  on public.teams for select to authenticated using (true);

-- 쓰기 정책은 **두지 않는다**. 아래 세 줄은 「혹시 있던 것」을 걷는 일이다
-- ([0단계] ②에서 본 이름이 다르면 그 이름으로 바꿔 적는다).
drop policy if exists teams_insert_authenticated on public.teams;
drop policy if exists teams_update_authenticated on public.teams;
drop policy if exists teams_delete_authenticated on public.teams;

-- ── engineers ────────────────────────────────────────────────────────────
alter table public.engineers enable row level security;

-- 읽기 — 로그인 전원. 담당자 목록·실적·결재선·명함 주인 고르기가 이 표를 읽는다.
-- ⚠ 더 좁히지 않는다. 좁히면 「담당자 고르기」가 통째로 빈다 — 사내 16명의 이름·직급·팀은
--   이미 서로 아는 값이다(비밀번호 해시는 이 표에 없다. auth.users 쪽이다).
drop policy if exists engineers_select_authenticated on public.engineers;
create policy engineers_select_authenticated
  on public.engineers for select to authenticated using (true);

-- **제 줄만** 고친다 — 「내 정보」 화면이 쓰는 길이다(위 ⚠ 참조).
--   어느 칸을 고칠 수 있는지는 **열 단위 GRANT** 가 정한다. 둘이 겹쳐야 안전하다 —
--   정책만 있으면 role 까지 고치고, GRANT 만 있으면 남의 줄을 고친다.
drop policy if exists engineers_update_self on public.engineers;
create policy engineers_update_self
  on public.engineers for update to authenticated
  using (engineer_id = public.current_engineer_id())
  with check (engineer_id = public.current_engineer_id());

-- 만들기·지우기는 라우트만(service role). 혹시 있던 정책을 걷는다.
drop policy if exists engineers_insert_authenticated on public.engineers;
drop policy if exists engineers_update_authenticated on public.engineers;
drop policy if exists engineers_delete_authenticated on public.engineers;

-- ── team_permissions (메뉴 체크) ─────────────────────────────────────────
alter table public.team_permissions enable row level security;

drop policy if exists team_permissions_select_authenticated on public.team_permissions;
create policy team_permissions_select_authenticated
  on public.team_permissions for select to authenticated using (true);

drop policy if exists team_permissions_write_authenticated on public.team_permissions;

-- ── 열 권한 — RLS 와 **다른 자물쇠**다 ───────────────────────────────────
-- ⚠ engineers 는 **열 단위 GRANT 표**다(db/APPLIED.md 2026-10-28). 통째로 거두면
--   앞으로 열 권한에 기대는 자리가 42501 로 막힌다 — [0단계] ③에서 지금 누구에게
--   무엇이 열려 있는지 **보고 나서** 아래 줄을 쓴다. 지금은 주석으로 둔다.
-- ⚠ engineers 의 update 는 **통째로 거두지 않는다**(「내 정보」가 멈춘다).
--   거둘 것이 있다면 **칸 단위**다 — 예: role 이 열려 있으면 그 칸만.
--   revoke update (role) on public.engineers from authenticated, anon;
-- revoke insert, delete on public.engineers from authenticated, anon;
-- revoke insert, update, delete on public.teams       from authenticated, anon;
-- revoke insert, update, delete on public.team_permissions from authenticated, anon;

commit;
*/


-- ── 확인 ─────────────────────────────────────────────────────────────────
--   ① 정책이 읽기 하나씩인가.
--     select tablename, cmd, policyname from pg_policies
--      where schemaname='public' and tablename in ('teams','engineers','team_permissions')
--      order by tablename, cmd;
--   ② 화면이 그대로 도는가 — 사이드바 사업부 · 직원 관리 탭 · 담당자 고르기 · 결재선,
--      그리고 **「내 정보」 저장**(이름·이니셜·전화·집 주소·사진).
--   ②-2 남의 줄은 못 고치는가 — [0단계] ④ 의 curl 을 **남의 engineer_id** 로.
--   ③ [0단계] ④의 curl 이 이제 막히는가.
--   ④ 라우트는 그대로 도는가 — 팀 추가·메뉴 체크 저장·직원 수정(service role 이라 영향 없음).

notify pgrst, 'reload schema';
