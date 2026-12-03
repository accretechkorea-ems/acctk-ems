-- 명함 **등록자·사업부 정정** — 오늘 들어간 4건 (2026-12-03)
--
-- ── 무엇이 일어났나 ──────────────────────────────────────────────────────
--   400쪽 묶음을 등록했는데 **4건만** 등록자가 비고 사업부가 「계측」으로 들어갔다.
--   명함 주인은 PSG(반도체) 사람이다.
--
--   그 4건은 검토 화면에서 「사람 있음으로 바꾸기」·「합침 풀기」로 올라온 면이다.
--   그 면은 제 draft 줄이 없어서 `/api/cards/import` 의 `create_draft` 가 줄을
--   **새로 세웠는데**, 그 길이 `engineer_id` **하나만** 적었다. 나머지는 DB 기본값이다 —
--
--     registered_name  · registered_team · registered_div  → null   (등록자 칸이 `-`)
--     division                                             → '계측' (not null default)
--     input_method                                         → 'manual'
--
--   담는 길이 둘인데 적는 칸이 달랐다. **코드는 고쳤다**(커밋 — lib/cardRegistrar.ts
--   하나가 등록자·사업부를 정하고, 담는 길 셋과 승인하는 길 둘이 그것만 쓴다).
--   이 파일은 **이미 들어간 4건**을 되돌린다.
--
-- ── 무엇을 바꾸나 ────────────────────────────────────────────────────────
--   ① 등록자 = **권재원**(engineer_id 4) — engineers 에서 그때의 이름·팀을 읽어 적는다.
--   ② 사업부 = **주인의 팀 사업부** (owner_engineer_id → engineers.teams → teams.division).
--      teams.division 은 코드('MEA'·'SEM')와 이름('계측'·'반도체')이 섞여 있다 — 둘 다 읽는다.
--   ③ registered_div = 그 사업부 (①과 ②가 어긋나지 않게 짝을 맞춘다).
--   ④ input_method = 'bulk' — 묶음으로 들어온 줄이다('manual' 은 직접 입력을 뜻한다).
--
--   ⚠ **그 4건의 card_id 만** 바꾼다. [0단계]에서 눈으로 보고, 4건이 맞을 때만 돌린다.
--   ⚠ `registered_at` 은 건드리지 않는다 — 트리거가 막는다(명함의 나이다).
--
-- ── 재실행 ───────────────────────────────────────────────────────────────
--   안전하다. 조건이 「등록자가 비었거나 사업부가 주인과 다르다」이므로, 한 번 고친
--   줄은 두 번째에 걸리지 않는다(0건 갱신).

-- ══════════════════════════════════════════════════════════════════════════
-- [0단계] 먼저 본다 (읽기만)
-- ══════════════════════════════════════════════════════════════════════════

-- ① 오늘 등록된 명함은 몇 장인가 · 그중 몇 장이 어긋났나.
--    → 어긋난 줄이 **4** 여야 한다. 다르면 멈추고 아래 ②를 보라.
select
  count(*)                                                     as 오늘_등록,
  count(*) filter (where c.engineer_id is null)                as 등록자_없음,
  count(*) filter (where c.registered_name is null)            as 등록자이름_없음,
  count(*) filter (where c.input_method = 'manual')            as 직접입력으로_찍힘
  from public.business_cards c
 where c.deleted_at is null
   and c.status = 'active'
   and c.registered_at >= date '2026-12-03'
   and c.registered_at <  date '2026-12-04';

-- ② 어긋난 줄을 **하나씩 본다** — 이름·주인·사업부·등록자.
--    주인의 팀 사업부(주인_사업부)와 명함의 사업부(명함_사업부)를 나란히 둔다.
with live as (
  select c.*,
         coalesce(c.owner_engineer_id, c.engineer_id) as 주인id
    from public.business_cards c
   where c.deleted_at is null
     and c.status = 'active'
     and c.registered_at >= date '2026-12-03'
     and c.registered_at <  date '2026-12-04'
),
owned as (
  select l.*,
         o.name as 주인,
         case upper(coalesce(t.division, ''))
           when 'MEA' then '계측'
           when 'SEM' then '반도체'
           else nullif(trim(coalesce(t.division, '')), '')
         end as 주인_사업부
    from live l
    left join public.engineers o on o.engineer_id = l.주인id
    left join public.teams     t on t.name        = o.teams
)
select
  card_id, name as 명함이름, company as 회사,
  주인, 주인_사업부,
  division    as 명함_사업부,
  engineer_id as 등록자id,
  registered_name as 등록자이름,
  registered_team as 등록자팀,
  registered_div  as 등록자사업부,
  input_method    as 담은방식
  from owned
 where engineer_id is null
    or registered_name is null
    or (주인_사업부 is not null and 주인_사업부 <> division)
 order by card_id;

-- ③ 권재원(4)이 누구인지 확인한다 — 이 이름·팀이 그 4건에 박힌다.
select e.engineer_id, e.name, e.teams, t.division as 팀_사업부
  from public.engineers e
  left join public.teams t on t.name = e.teams
 where e.engineer_id = 4;

-- ══════════════════════════════════════════════════════════════════════════
-- [1단계] 고친다 (트랜잭션 — [0단계] ②가 4줄일 때만)
-- ══════════════════════════════════════════════════════════════════════════

begin;

-- 전 — 몇 줄이 바뀔 것인가.
with target as (
  select c.card_id
    from public.business_cards c
    left join public.engineers o on o.engineer_id = coalesce(c.owner_engineer_id, c.engineer_id)
    left join public.teams     t on t.name        = o.teams
   where c.deleted_at is null
     and c.status = 'active'
     and c.registered_at >= date '2026-12-03'
     and c.registered_at <  date '2026-12-04'
     and (
       c.engineer_id is null
       or c.registered_name is null
       or (
         case upper(coalesce(t.division, ''))
           when 'MEA' then '계측' when 'SEM' then '반도체'
           else nullif(trim(coalesce(t.division, '')), '')
         end is not null
         and case upper(coalesce(t.division, ''))
               when 'MEA' then '계측' when 'SEM' then '반도체'
               else nullif(trim(coalesce(t.division, '')), '')
             end <> c.division
       )
     )
)
select count(*) as 바꿀_줄 from target;

-- 고친다.
--   등록자 = 권재원(4)과 그때의 이름·팀.
--   사업부 = 주인의 팀 사업부(있을 때만 — 전사(ALL) 팀이면 지금 값을 그대로 둔다).
with reg as (
  select e.engineer_id, e.name, e.teams
    from public.engineers e
   where e.engineer_id = 4
),
target as (
  select c.card_id,
         case upper(coalesce(t.division, ''))
           when 'MEA' then '계측' when 'SEM' then '반도체'
           else nullif(trim(coalesce(t.division, '')), '')
         end as 주인_사업부
    from public.business_cards c
    left join public.engineers o on o.engineer_id = coalesce(c.owner_engineer_id, c.engineer_id)
    left join public.teams     t on t.name        = o.teams
   where c.deleted_at is null
     and c.status = 'active'
     and c.registered_at >= date '2026-12-03'
     and c.registered_at <  date '2026-12-04'
     and (
       c.engineer_id is null
       or c.registered_name is null
       or (
         case upper(coalesce(t.division, ''))
           when 'MEA' then '계측' when 'SEM' then '반도체'
           else nullif(trim(coalesce(t.division, '')), '')
         end is not null
         and case upper(coalesce(t.division, ''))
               when 'MEA' then '계측' when 'SEM' then '반도체'
               else nullif(trim(coalesce(t.division, '')), '')
             end <> c.division
       )
     )
)
update public.business_cards c
   set engineer_id     = reg.engineer_id,
       registered_name = reg.name,
       registered_team = reg.teams,
       division        = coalesce(target.주인_사업부, c.division),
       registered_div  = coalesce(target.주인_사업부, c.division),
       input_method    = 'bulk',
       updated_at      = now()
  from target, reg
 where c.card_id = target.card_id;

-- 후 — 그 줄들이 제대로 찼는가. **등록자·사업부에 null 이 없어야 한다.**
select c.card_id, c.name as 명함이름,
       c.engineer_id as 등록자id, c.registered_name as 등록자이름,
       c.registered_team as 등록자팀, c.division as 사업부, c.registered_div as 등록자사업부,
       c.input_method as 담은방식,
       o.name as 주인, t.division as 주인_팀사업부
  from public.business_cards c
  left join public.engineers o on o.engineer_id = coalesce(c.owner_engineer_id, c.engineer_id)
  left join public.teams     t on t.name        = o.teams
 where c.deleted_at is null
   and c.registered_at >= date '2026-12-03'
   and c.registered_at <  date '2026-12-04'
   and c.status = 'active'
 order by c.card_id;

-- 눈으로 보고 — 맞으면 commit, 아니면 rollback.
commit;
-- rollback;

-- ══════════════════════════════════════════════════════════════════════════
-- [2단계] 다시 생기지 않는다 (확인만 — 코드가 한다)
-- ══════════════════════════════════════════════════════════════════════════
--
--   등록자·사업부는 이제 **서버가** 정한다(lib/cardRegistrar.ts 의 registrarFill).
--   담는 길 셋과 승인하는 길 둘이 그 함수만 쓴다 —
--     · /api/cards/ocr-bulk              (여러 장 담기)
--     · /api/cards/import  create_draft  (떼어 낸 면 세우기 — **이번 버그의 자리**)
--     · /api/cards/import  approve       (단건 승인)
--     · /api/cards/import  approve_all   (전부 승인)
--     · /api/cards/owner                 (주인을 옮기면 사업부도 따라간다)
--   정할 수 없으면 **400** 이다. 조용히 '계측' 으로 떨어지는 길은 없다.
--   하네스: scripts/card-registrar-check.js
--
--   ⚠ 그래도 `division` 의 `not null default '계측'` 은 **그대로 둔다.** 그 기본값을
--     걷으면 옛 코드 경로나 콘솔에서 넣는 줄이 insert 에서 터진다. 기본값은 마지막
--     그물이고, 코드가 그 앞에서 늘 값을 적는다.

-- 다 끝나고 — 아직 비어 있는 줄이 있나(전체).
select count(*) as 등록자_없는_명함
  from public.business_cards
 where deleted_at is null and status = 'active'
   and (engineer_id is null or registered_name is null);
