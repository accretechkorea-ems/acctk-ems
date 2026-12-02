-- admin 은 **제 사업부 전체**를 본다 — RLS 를 팀에서 사업부로 넓힌다 (2026-12-02)
--
-- ── 왜 ───────────────────────────────────────────────────────────────────
--   역할이 셋이다(member · admin · super_admin). admin 은 **사업부 하나를 건사하라고**
--   준 자리인데, 지금 데이터 범위는 여전히 **소속 팀**이 정한다(RLS 의 has_team_perm 이
--   teams.can_view_* 를 본다). 그래서 사업부의 admin 이 제 사업부 자료를 보려면
--   「제 팀 체크를 켜 달라」고 부탁해야 했고, 팀을 옮기면 보던 것이 사라졌다.
--
--   화면·라우트 쪽은 2026-12-02 에 이미 넓혔다(lib/permissions.ts 의 adminDivisionOf ·
--   canViewMenu · getViewScope). **이 파일은 그 울타리를 DB 에 한 벌 더 두는 것**이다 —
--   주소를 손으로 고치거나 열쇠로 직접 묻는 길까지 같은 답이 되게.
--
-- ── 무엇을 바꾸나 ────────────────────────────────────────────────────────
--   ① 판정 함수 넷을 만든다(아래 [1단계]) — 지금 로그인한 사람이 누구이고, 어느
--      사업부의 admin 이며, 그 줄의 담당자가 **내 사업부 사람인가**.
--   ② has_team_perm 을 쓰는 **SELECT 정책**에 `or <사업부 판정>` 을 덧붙인다([2단계]).
--      기존 조건은 **한 글자도 건드리지 않는다** — 뒤에 or 로 더하기만 한다.
--      · 담당자 칸이 있는 표   → or public.engineer_in_my_division(<그 칸>)
--                               (다른 사업부 담당의 줄은 여전히 안 보인다)
--      · 담당자 칸이 없는 표   → or public.i_am_division_admin()
--                               (고객사·제품 같은 **회사 공통 기록**이다. 사업부로 갈리지
--                                않으므로 사업부 admin 에게는 전부 열린다)
--   ③ **명함(business_cards)은 건너뛴다** — admin 도 제 명함만 본다(지시의 예외).
--      db/cards_rls_20261202.sql 이 그 표를 주인 기준으로 좁힌다.
--   ④ INSERT·UPDATE·DELETE 정책은 **건드리지 않는다**. 이 지시는 「보는 범위」다.
--
-- ── ⚠ 반드시 [0단계]를 먼저 돌려라 ───────────────────────────────────────
--   has_team_perm 의 **본문이 저장소에 없다**(db/APPLIED.md 가 가리키는 스냅숏 파일이
--   db/ 에 없다). 이 파일은 그 본문을 **읽지도 바꾸지도 않는다** — 정책의 조건식을
--   pg_policies 에서 그대로 꺼내 뒤에 or 를 붙여 다시 만든다. 그래도 지금 무엇이
--   걸려 있는지 눈으로 보고 시작해야 한다.
--
-- ── 적용 기록 ────────────────────────────────────────────────────────────
--   2026-12-02 Kevin 적용. 한 가지를 고쳐서 돌렸다 —
--   **engineer_in_my_division 의 인자를 integer → bigint** 로. sales_activities.engineer_id 가
--   bigint 라, integer 를 받는 함수에 넘기면 정책을 만들 때 형이 맞지 않는다.
--   이 파일의 정의도 bigint 로 고쳤다(다시 돌려도 같은 함수 하나가 된다).
--   ⚠ integer 판을 먼저 만든 DB 가 있다면 **덮어쓰이지 않고 둘이 된다**(오버로드).
--     그때는 쓰지 않는 쪽을 지운다 —
--       drop function if exists public.engineer_in_my_division(integer);
--     (정책이 그 판을 가리키고 있으면 지워지지 않는다. 그 경우 [4단계]로 되돌린 뒤 다시 돌린다.)

-- 재실행 안전 — 함수는 create or replace, 정책은 「이미 넓혀졌으면 건너뛴다」.
-- 되돌리기 — [2단계]가 옛 조건식을 public.policy_backup_20261202 에 **저장**한다([4단계]).


-- ════════════════════════════════════════════════════════════════
-- [0단계] 지금 어떻게 되어 있나 — 돌리기 전에 본다
-- ════════════════════════════════════════════════════════════════
--
-- ① **팀 기준으로 거르는 정책 전수.** 이 목록이 [2단계]가 손댈 자리다.
--   select schemaname, tablename, policyname, cmd, roles::text, qual
--     from pg_policies
--    where schemaname = 'public'
--      and (qual ilike '%has_team_perm%' or with_check ilike '%has_team_perm%')
--    order by tablename, policyname;
--
-- ② 그 함수들의 **지금 본문**(바꾸지는 않는다 — 무엇을 보는지 알고 가려는 것이다).
--   select p.proname, pg_get_functiondef(p.oid)
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname in ('has_team_perm', 'has_menu_perm')
--    order by p.proname;
--
-- ③ 역할·사업부 칸이 있나(없으면 아래 함수가 옛 값으로 떨어진다).
--   select table_name, column_name from information_schema.columns
--    where table_schema = 'public'
--      and (table_name = 'engineers' and column_name in ('role', 'permission_level', 'teams', 'team_id')
--        or table_name = 'teams'     and column_name in ('division', 'name'))
--    order by table_name, column_name;
--
-- ④ **담당자 칸이 있는 표**가 아래 목록(2단계의 OWNER_MAP)과 같은가.
--   select t.relname as 표, a.attname as 칸
--     from pg_class t
--     join pg_namespace n on n.oid = t.relnamespace and n.nspname = 'public'
--     join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
--    where t.relkind = 'r' and a.attname in ('engineer_id', 'owner_engineer_id')
--    order by 1, 2;
--
-- ⑤ 사람이 어떻게 갈리나 — admin 이 몇 명이고 어느 사업부인가.
--   select coalesce(to_jsonb(e) ->> 'role', e.permission_level) as 역할,
--          t.division, count(*)
--     from public.engineers e
--     left join public.teams t on t.name = e.teams
--    where e.resigned_date is null
--    group by 1, 2 order by 1, 2;
--      → 전사(ALL) 팀에 admin 이 있으면 **먼저 정리한다**(그 팀에는 admin 을 두지 않는다).


-- ════════════════════════════════════════════════════════════════
-- [1단계] 지금 묻는 사람은 누구인가 — 함수 넷
-- ════════════════════════════════════════════════════════════════
--
-- security definer 로 둔다. 정책 안에서 engineers·teams 를 읽어야 하는데, 그 표의 RLS 가
-- 앞으로 좁혀지면 정책이 조용히 **아무것도 못 보게** 되기 때문이다.
-- search_path 를 박아 둔다(definer 함수의 기본 조심).
--
-- 앞의 둘은 db/cards_rls_20261202.sql 과 **같은 정의**다. 먼저 돌아갔으면 그대로 덮어쓴다
-- (본문이 같으므로 어느 쪽을 먼저 돌려도 결과가 같다).

create or replace function public.my_engineer_id()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select e.engineer_id
    from public.engineers e
   where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
   limit 1
$$;

comment on function public.my_engineer_id() is
  '지금 로그인한 사람의 engineers.engineer_id.';

-- 역할이 먼저고, 그 칸이 없거나 비었으면 옛 깃발이다 — lib/permissions.ts 의 rawRole 과 같은 순서.
-- to_jsonb 로 꺼내므로 `role` 칸이 아직 없어도 이 함수는 만들어진다.
create or replace function public.i_am_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case
             when coalesce(to_jsonb(e) ->> 'role', '') <> ''
               then (to_jsonb(e) ->> 'role') = 'super_admin'
             else coalesce(to_jsonb(e) ->> 'permission_level', '') = 'superadmin'
           end
      from public.engineers e
     where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
     limit 1
  ), false)
$$;

comment on function public.i_am_super_admin() is
  '지금 로그인한 사람이 super_admin 인가(role 이 먼저, 없으면 옛 permission_level).';

/*
 * 그 사람이 **건사하는 사업부 코드** — 'MEA' · 'SEM', 아니면 null.
 *
 * null 이 되는 자리가 셋이다. 셋 다 「사업부로 넓히지 않는다」는 뜻이다.
 *   · admin 이 아니다(member · super_admin)
 *   · 전사(ALL) 팀이다 — 그 팀에는 admin 을 두지 않는다(lib/roles.ts 의 ADMIN_NOT_FOR_ALL)
 *   · 팀이 없거나 사업부 칸이 비었다 — 모르는 것은 모르는 채로 둔다
 *
 * lib/permissions.ts 의 adminDivisionOf 와 **같은 규칙**이다. 옛 이름(계측·반도체)도 받는다.
 */
create or replace function public.my_division_code()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
           -- ① 역할이 admin 이 아니면 사업부를 묻지 않는다(role 이 먼저, 없으면 옛 깃발).
           when coalesce(
                  nullif(to_jsonb(e) ->> 'role', ''),
                  case when coalesce(to_jsonb(e) ->> 'permission_level', '') = 'superadmin'
                       then 'admin' else 'member' end
                ) <> 'admin' then null
           -- ② 전사(ALL)·빈 칸은 한쪽이 아니다.
           when upper(coalesce(t.division, '')) in ('', 'ALL') then null
           -- ③ 코드와 옛 이름을 둘 다 받는다(teams.division 에 둘이 섞여 있다).
           else case upper(t.division)
                  when 'MEA' then 'MEA'
                  when 'SEM' then 'SEM'
                  when '계측' then 'MEA'
                  when '반도체' then 'SEM'
                  else null
                end
         end
    from public.engineers e
    left join public.teams t on t.name = e.teams
   where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
   limit 1
$$;

comment on function public.my_division_code() is
  'admin 이 건사하는 사업부 코드(MEA·SEM). admin 이 아니거나 전사 팀이면 null. lib/permissions.ts 의 adminDivisionOf 와 같은 규칙.';

/** 지금 묻는 사람이 **어느 한 사업부의 admin** 인가. */
create or replace function public.i_am_division_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.my_division_code() is not null
$$;

comment on function public.i_am_division_admin() is
  '지금 로그인한 사람이 한 사업부를 건사하는 admin 인가(전사 팀·member·super_admin 은 false).';

/*
 * 그 담당자가 **내 사업부 사람인가** — 줄 단위 판정이다.
 *
 * 전사(ALL) 팀 사람은 **양쪽에 다 든다**(lib/division.ts 의 teamInDivision 과 같은 규칙) —
 * 임원·관리처럼 사업부를 가로지르는 자리라, 어느 사업부의 admin 에게도 보인다.
 * 담당자가 비어 있는 줄(engineer_id is null)은 **아무에게도** 사업부로 열리지 않는다.
 */
-- ⚠ 인자는 **bigint** 다(2026-12-02 적용 때 고쳤다) — sales_activities.engineer_id 가
--   bigint 이고, integer 를 받는 함수에는 그 칸을 넘길 수 없다. engineers.engineer_id 가
--   integer 라도 비교는 PostgreSQL 이 알아서 맞춘다.
create or replace function public.engineer_in_my_division(target bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
           when public.my_division_code() is null then false
           when target is null then false
           else exists (
             select 1
               from public.engineers e
               left join public.teams t on t.name = e.teams
              where e.engineer_id = target
                and (
                  upper(coalesce(t.division, '')) = 'ALL'
                  or case upper(coalesce(t.division, ''))
                       when 'MEA' then 'MEA' when 'SEM' then 'SEM'
                       when '계측' then 'MEA' when '반도체' then 'SEM'
                       else null
                     end = public.my_division_code()
                )
           )
         end
$$;

comment on function public.engineer_in_my_division(bigint) is
  '그 담당자가 내(=admin) 사업부 사람인가. 전사(ALL) 팀은 양쪽에 든다.';

grant execute on function public.my_engineer_id() to authenticated;
grant execute on function public.i_am_super_admin() to authenticated;
grant execute on function public.my_division_code() to authenticated;
grant execute on function public.i_am_division_admin() to authenticated;
grant execute on function public.engineer_in_my_division(bigint) to authenticated;


-- ════════════════════════════════════════════════════════════════
-- [2단계] 팀 기준 SELECT 정책에 **or 사업부** 를 덧붙인다
-- ════════════════════════════════════════════════════════════════
--
-- ⚠ 이 블록은 **주석으로 묶어 두었다.** [0단계] ①~⑤를 보고 판단한 뒤, 이 줄과 끝 줄의
--   주석 표시를 걷어 돌린다. 그대로 두면 이 파일은 함수만 만들고 정책은 손대지 않는다.
--
-- 하는 일 —
--   · cmd = 'SELECT' 이고 조건식에 has_team_perm 이 있는 정책만 고른다
--   · 그 정책을 **같은 이름·같은 롤**로 다시 만들되 조건식을 `(옛 조건) or (사업부 판정)` 으로
--   · 옛 조건식을 public.policy_backup_20261202 에 남긴다(되돌리는 길)
--   · 이미 넓혀진 정책·명함 표는 건너뛴다(재실행 안전)
--
/*
begin;

create table if not exists public.policy_backup_20261202 (
  id          serial primary key,
  taken_at    timestamptz not null default now(),
  tablename   text not null,
  policyname  text not null,
  cmd         text not null,
  roles       text not null,
  qual        text
);

do $$
declare
  r          record;
  owner_col  text;
  extra      text;
  new_qual   text;
  role_list  text;
  touched    int := 0;
begin
  for r in
    select p.tablename, p.policyname, p.roles, p.qual
      from pg_policies p
     where p.schemaname = 'public'
       and p.cmd = 'SELECT'
       and p.qual ilike '%has_team_perm%'
       -- 명함은 **예외**다 — admin 도 제 명함만 본다(db/cards_rls_20261202.sql).
       and p.tablename not in ('business_cards', 'business_card_events')
     order by p.tablename, p.policyname
  loop
    if r.qual ilike '%engineer_in_my_division%' or r.qual ilike '%i_am_division_admin%' then
      raise notice '건너뜀(이미 넓혀져 있다): %.%', r.tablename, r.policyname;
      continue;
    end if;

    -- 담당자 칸이 있는 표인가 — 있으면 **줄 단위**로, 없으면 표 단위로 넓힌다.
    select m.col into owner_col
      from (values
        ('quotes',              'engineer_id'),
        ('sales_opportunities', 'engineer_id'),
        ('sales_activities',    'engineer_id'),
        ('sales_targets',       'engineer_id'),
        ('tasks',               'engineer_id'),
        ('holdings',            'engineer_id'),
        ('service_engineers',   'engineer_id')
      ) as m(tbl, col)
     where m.tbl = r.tablename;

    -- 칸이 정말 있는지 한 번 더 본다(42703 폴백) — 없으면 표 단위로 떨어진다.
    if owner_col is not null and not exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = r.tablename and column_name = owner_col
    ) then
      raise notice '칸이 없다(표 단위로 떨어뜨린다): %.%', r.tablename, owner_col;
      owner_col := null;
    end if;

    if owner_col is not null then
      extra := format('public.engineer_in_my_division(%I.%I)', r.tablename, owner_col);
    else
      extra := 'public.i_am_division_admin()';
    end if;

    new_qual := format('(%s) or (%s)', r.qual, extra);
    role_list := coalesce(nullif(array_to_string(r.roles, ', '), ''), 'public');

    insert into public.policy_backup_20261202(tablename, policyname, cmd, roles, qual)
      values (r.tablename, r.policyname, 'SELECT', role_list, r.qual);

    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
    execute format('create policy %I on public.%I for select to %s using (%s)',
                   r.policyname, r.tablename, role_list, new_qual);

    touched := touched + 1;
    raise notice '넓힘: %.% → %', r.tablename, r.policyname, extra;
  end loop;

  raise notice '정책 %건을 넓혔다.', touched;
end $$;

commit;
*/


-- ════════════════════════════════════════════════════════════════
-- [3단계] 확인
-- ════════════════════════════════════════════════════════════════
--
-- ① 넓혀진 정책 목록.
--   select tablename, policyname, qual from pg_policies
--    where schemaname = 'public'
--      and (qual ilike '%engineer_in_my_division%' or qual ilike '%i_am_division_admin%')
--    order by tablename;
--
-- ② 함수가 사람을 찾나(**그 계정으로 로그인해** 돌려야 뜻이 있다 — service role 은 전부 null·false).
--   select public.my_engineer_id(), public.i_am_super_admin(),
--          public.my_division_code(), public.i_am_division_admin();
--      member      → (id, false, null, false)
--      계측 admin  → (id, false, 'MEA', true)
--      super_admin → (id, true,  null, false)
--
-- ③ 그 계정에 몇 줄이 보이나 — 넓히기 전후를 같은 질의로 견준다.
--   select count(*) from public.quotes;
--   select count(*) from public.sales_opportunities;
--
-- ④ **명함은 그대로여야 한다**(admin 도 제 것만).
--   select count(*) from public.business_cards where deleted_at is null;


-- ════════════════════════════════════════════════════════════════
-- [4단계] 되돌리는 길
-- ════════════════════════════════════════════════════════════════
--
-- [2단계]가 옛 조건식을 저장해 두었다. 그대로 되돌린다(돌리기 전에 목록을 눈으로 본다).
--
--   select * from public.policy_backup_20261202 order by id;
--
--   do $$
--   declare r record;
--   begin
--     for r in select * from public.policy_backup_20261202 order by id desc loop
--       execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
--       execute format('create policy %I on public.%I for select to %s using (%s)',
--                      r.policyname, r.tablename, r.roles, r.qual);
--     end loop;
--   end $$;
--
-- 함수 넷은 남겨도 해가 없다(아무도 부르지 않으면 아무 일도 하지 않는다).
-- 굳이 지우려면 — drop function if exists public.engineer_in_my_division(bigint); …

notify pgrst, 'reload schema';
