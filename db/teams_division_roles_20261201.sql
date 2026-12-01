-- 팀 **사업부 코드** · 직원 **역할 3단계** (2026-12-01)
--
-- ── 둘을 담는다 ──────────────────────────────────────────────────────────
--   ① teams.division 을 **코드**로 — 'MEA'(계측) · 'SEM'(반도체) · 'ALL'(전사)
--   ② engineers.role 세 단계 — 'member' · 'admin' · 'super_admin'
--
-- ⚠ **Kevin 이 채울 줄이 둘 있다**(아래 ②-2 와 ③-2). 그 줄을 채우기 전에는 ②-3 의
--   CHECK 를 걸지 말 것 — 걸면 채우지 않은 팀 때문에 트랜잭션이 통째로 되돌아간다.
--
-- ════════════════════════════════════════════════════════════════════════
-- ① 지금 어떤가 — [0단계]
-- ════════════════════════════════════════════════════════════════════════
--
--   -- 팀과 지금 사업부 값(16팀, 2026-12-01 읽기 확인: '계측' 12 · '반도체' 3 · 팀 PSG 는 아직 '계측')
--   select id, name, division, display_order from public.teams order by display_order, id;
--
--   -- 역할로 옮길 사람들(지금은 permission_level 글자다)
--   select permission_level, count(*) from public.engineers group by 1 order by 2 desc;
--   select engineer_id, name, email, permission_level from public.engineers
--    where permission_level <> 'member' order by name;
--   -- 2026-12-01 읽기 확인: superadmin 6명(권재원·조성연·강예은·이상철·박종해·김영기)
--
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'engineers' and column_name in ('role', 'permission_level');
--   기대(적용 전): permission_level 1행 · (적용 후): 2행

-- ════════════════════════════════════════════════════════════════════════
-- ② 팀 사업부 — 글자에서 **코드**로
-- ════════════════════════════════════════════════════════════════════════
--
-- ── 왜 코드인가 ──────────────────────────────────────────────────────────
--   지금 값은 '계측'·'반도체'라는 **이름**이다. 부서 이름은 바뀐다(실제로 반도체 쪽은
--   사내에서 반도체·PSG 로 부른다). 바뀔 때마다 데이터를 갈아엎지 않으려고 코드로 둔다.
--
--   ⚠ 화면·코드는 **두 벌을 다 읽는다**(lib/division.ts 의 toDivision). 그래서 이 SQL 을
--     돌리기 전에도, 일부만 채운 중간 상태에서도 화면은 그대로 돈다.
--
--       MEA = 계측 (Measuring Equipment)
--       SEM = 반도체 (Semiconductor)
--       ALL = 전사   — 두 사업부를 다 보는 팀(임원·경영지원)
--
--   ⚠ 2026-12-02 — 반도체 코드를 PSG 에서 **SEM** 으로 바꿨다. PSG 는 **팀 이름**으로도
--     쓰고 있어(id 53) 사업부 코드와 겹쳤다 — 그 팀 이름은 그대로 둔다.
--
-- ── ALL 은 옛 깃발을 대신한다 ────────────────────────────────────────────
--   teams.can_switch_division(2026-11-23)이 하던 일이다. 「어느 사업부인가」와 「둘 다
--   보는가」가 다른 칸에 있으면 둘이 어긋난다 — 계측이라고 적힌 팀이 반도체 메뉴를 보고
--   있었다. 이제 사업부 칸 하나가 말한다. **그 깃발 칸은 지우지 않는다**(되돌릴 길).

-- ②-1. 코드를 받을 수 있게 먼저 **CHECK 를 떼어 둔다**(있으면).
alter table public.teams drop constraint if exists teams_division_check;

-- ②-2. ⚠ **Kevin 이 채운다** — 팀마다 'MEA' · 'SEM' · 'ALL' 중 하나를 적는다.
--      (괄호 안은 2026-12-01 지금 값과 짐작이다. 짐작일 뿐이니 그대로 믿지 말 것.)
--
update public.teams set division = ''  where id = 1;   -- 임원      (지금 계측 · 전환 가능 · 짐작 ALL)
update public.teams set division = ''  where id = 2;   -- 영업관리  (지금 계측 · 짐작 MEA)
update public.teams set division = ''  where id = 10;  -- 80CS      (지금 계측 · 짐작 MEA)
update public.teams set division = ''  where id = 14;  -- 80영업    (지금 계측 · 짐작 MEA)
update public.teams set division = ''  where id = 16;  -- Apps.     (지금 계측 · 짐작 SEM)
update public.teams set division = ''  where id = 17;  -- 20수리    (지금 계측 · 짐작 MEA)
update public.teams set division = ''  where id = 18;  -- 20영업    (지금 계측 · 짐작 MEA)
update public.teams set division = ''  where id = 21;  -- SK Hynix  (지금 반도체 · 짐작 SEM)
update public.teams set division = ''  where id = 22;  -- SEC       (지금 반도체 · 짐작 SEM)
update public.teams set division = ''  where id = 23;  -- OSAT      (지금 반도체 · 짐작 SEM)
update public.teams set division = ''  where id = 24;  -- 경영지원  (지금 계측 · 전환 가능 · 짐작 ALL)
update public.teams set division = ''  where id = 53;  -- PSG       (지금 계측 · 짐작 SEM)
update public.teams set division = ''  where id = 54;  -- BGG       (지금 계측 · 짐작 ?)
update public.teams set division = ''  where id = 55;  -- DSG       (지금 계측 · 짐작 ?)
update public.teams set division = ''  where id = 56;  -- CMP       (지금 계측 · 짐작 ?)
update public.teams set division = ''  where id = 57;  -- BGG-EDGE  (지금 계측 · 짐작 ?)
--
--   ⚠ 「사업부 전환 가능」이 켜진 팀은 **ALL** 이다. 그 목록을 먼저 뽑아 두고 채운다:
--     select id, name, division, can_switch_division from public.teams
--      where can_switch_division is true order by id;
--     (2026-12-01 읽기 확인: 임원 1 · 경영지원 24 — 그 둘이 켜져 있다)
--
--   한 줄로 채우려면 이것만 돌려도 된다(위의 두 줄 대신):
--     update public.teams set division = 'ALL' where can_switch_division is true;
--
--   빈 줄이 남아 있는지 먼저 본다 — 0행이어야 다음으로 간다.
--   select id, name, division from public.teams where division not in ('MEA','SEM','ALL');

-- ②-3. **위를 다 채운 뒤에** 돌린다 — 못 박기.
-- begin;
-- alter table public.teams
--   alter column division set not null,
--   add constraint teams_division_check check (division in ('MEA','SEM','ALL'));
-- comment on column public.teams.division is
--   '사업부 코드 — MEA(계측) · SEM(반도체) · ALL(전사, 둘 다 본다). 이름이 아니라 코드다. ALL 은 옛 can_switch_division 깃발을 대신한다.';
-- commit;

-- ════════════════════════════════════════════════════════════════════════
-- ③ 직원 역할 — 세 단계
-- ════════════════════════════════════════════════════════════════════════
--
--   member       제 팀 메뉴만.
--   admin        **제 사업부**의 팀·직원을 보고 고친다(역할 바꾸기는 못 한다).
--   super_admin  전부. 역할도 바꾼다.
--
-- ⚠ 옛 칸(permission_level)은 **지우지 않는다**. 코드만 role 로 옮겨 가고, 그 칸은
--   한동안 함께 남긴다 — 되돌릴 길을 없애지 않으려는 것이다.

begin;

alter table public.engineers
  add column if not exists role text not null default 'member';

-- 옛 값에서 옮긴다 — superadmin·admin 이던 사람은 일단 **admin** 이다.
-- (super_admin 둘은 아래 ③-2 에서 이름으로 짚는다.)
update public.engineers
   set role = 'admin'
 where role = 'member'
   and permission_level in ('admin', 'superadmin');

commit;

-- ③-2. ⚠ **Kevin 이 채운다** — super_admin 은 **둘**이다.
--      한 사람은 Kevin(권재원), 다른 한 사람은 사장님이다. 사장님 이메일을 적어 주세요.
--
update public.engineers set role = 'super_admin' where name = '권재원';
update public.engineers set role = 'super_admin' where email = '';  -- ⚠ 사장님 이메일
--
--   확인 — 2행이어야 한다.
--   select engineer_id, name, email, role from public.engineers where role = 'super_admin';

-- ③-3. 못 박기 — **위 둘을 채운 뒤에** 돌린다.
-- begin;
-- alter table public.engineers
--   add constraint engineers_role_check check (role in ('member','admin','super_admin'));
-- comment on column public.engineers.role is
--   '역할 — member(제 팀) · admin(제 사업부의 팀·직원) · super_admin(전부, 역할 변경 가능). 옛 permission_level 은 되돌릴 길로 남겨 둔다.';
-- create index if not exists engineers_role_idx on public.engineers (role);
-- commit;

-- ════════════════════════════════════════════════════════════════════════
-- ④ super_admin 은 **최소 둘** — 표에서 막는다
-- ════════════════════════════════════════════════════════════════════════
--
-- ── 왜 표에서도 막나 ─────────────────────────────────────────────────────
--   서버 라우트가 먼저 막는다(app/api/admin/role). 그런데 SQL 창에서 한 줄 고치면 그
--   길을 비켜 간다 — 그러다 마지막 한 사람이 스스로를 내리면 **역할을 되돌릴 사람이
--   아무도 없다**. 그래서 표가 마지막으로 한 번 더 센다.
--
--   둘이 **최소**인 까닭: 한 사람이 쉬거나 나가도 역할을 돌려줄 사람이 남아야 한다.

create or replace function public.guard_min_super_admins()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_left integer;
begin
  -- 내려가는 쪽만 본다(올라가는 것은 막을 까닭이 없다).
  if coalesce(old.role, '') <> 'super_admin' then
    return new;
  end if;
  if coalesce(new.role, '') = 'super_admin' then
    return new;
  end if;
  select count(*) into v_left
    from public.engineers
   where role = 'super_admin'
     and engineer_id <> old.engineer_id;
  if v_left < 1 then
    raise exception 'super admin은 최소 2명이어야 합니다';
  end if;
  return new;
end;
$function$;

drop trigger if exists engineers_min_super_admins on public.engineers;
create trigger engineers_min_super_admins
  before update of role on public.engineers
  for each row execute function public.guard_min_super_admins();

-- 지우는 쪽도 같다 — super_admin 을 지워도 한 명은 남아야 한다.
create or replace function public.guard_min_super_admins_delete()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_left integer;
begin
  if coalesce(old.role, '') <> 'super_admin' then
    return old;
  end if;
  select count(*) into v_left
    from public.engineers
   where role = 'super_admin'
     and engineer_id <> old.engineer_id;
  if v_left < 1 then
    raise exception 'super admin은 최소 2명이어야 합니다';
  end if;
  return old;
end;
$function$;

drop trigger if exists engineers_min_super_admins_del on public.engineers;
create trigger engineers_min_super_admins_del
  before delete on public.engineers
  for each row execute function public.guard_min_super_admins_delete();

-- ── 확인 ──────────────────────────────────────────────────────────────────
--   select role, count(*) from public.engineers group by 1 order by 2 desc;   -- super_admin 2
--   select id, name, division from public.teams order by display_order, id;   -- 전부 MEA/SEM/ALL
--
-- ── 적용 전에도 돈다 ─────────────────────────────────────────────────────
--   · 역할 칸이 없으면(42703) 코드는 옛 permission_level 로 떨어진다(lib/roles.ts 의 roleOf).
--   · 사업부가 아직 '계측'·'반도체' 글자여도 화면은 그대로 읽는다(lib/division.ts 의 toDivision).

notify pgrst, 'reload schema';
