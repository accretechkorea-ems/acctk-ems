-- ════════════════════════════════════════════════════════════════════════════
-- 브라우저가 부르는 RPC 여섯 — **누가 부를 수 있고, 안에서 누구인지 보는가**
-- 2026-12-04 (낮 4부)
--
-- ⚠⚠ 이 파일에는 **조회뿐**이다. `create`·`alter`·`grant`·`revoke`·`update` 가
--     한 줄도 없다. 그대로 복사해 Supabase SQL Editor 에 붙여도 DB 는 **바뀌지 않는다**.
--     고칠 거리는 아래 「읽는 법」에 글로만 적었다 — SQL 로 적어 두면 누군가 돌린다.
--
-- ── 왜 이 조회가 필요한가 ───────────────────────────────────────────────────
--   구조 규칙 1(`scripts/arch-check.js`)은 화면의 `supabase.from(` 을 센다.
--   **`.rpc(` 는 세지 않는다.** 그래서 브라우저가 DB 함수를 부르는 길은 그 수에
--   한 번도 들어온 적이 없다. 그 길이 여섯이고, 그중 둘은 **쓰기**다.
--
--   `SECURITY DEFINER` 함수는 RLS 를 **건너뛴다**(함수 주인의 자격으로 돈다).
--   그러면 「누구인지」를 봐 주는 것은 RLS 가 아니라 **함수 본문**뿐이다.
--   본문이 보지 않으면, `grant execute ... to authenticated` 한 줄이 곧
--   「로그인한 누구나」가 된다.
--
-- ── 리포가 말하는 것 (코드 근거) ────────────────────────────────────────────
--   | 함수                     | 꼴      | 부르는 자리                        | 본문이 누구인지 보나 |
--   |--------------------------|---------|------------------------------------|----------------------|
--   | create_quote             | DEFINER | hooks/quote/useQuoteSubmit.tsx:452 | **본다** — current_engineer_id() + has_team_perm('quote'), 남의 이름으로 쓰려면 has_team_perm('sales_mgmt') |
--   | create_opportunity_full  | DEFINER | lib/opportunityCreate.ts:158       | **보지 않는다** ⚠ p_engineer_id·p_created_by 를 **호출자가 정한다** |
--   | mark_log_restocked       | DEFINER | app/api/inventory-restock/route.ts | 리포상 **본다** — rls_tighten_batch2.sql 이 has_team_perm('sales_mgmt') 를 넣었다. ⚠ db_functions_snapshot.sql 에는 **옛 정의**(검사 없음)가 남아 있어 **지금 DB 가 어느 판인지 눈으로 봐야 한다**. ⚠ 2026-12-04(낮 5부)에 **브라우저에서 라우트로 옮겼다** — 이제 service role 로만 부른다 |
--   | search_inquiries         | INVOKER | app/inquiries/page.tsx             | — INVOKER 라 RLS 가 **호출자 기준**으로 다시 막는다 |
--   | count_inquiries_by_type  | INVOKER | app/inquiries/page.tsx             | — 같다 |
--   | inquiry_list_extras      | INVOKER | app/inquiries/page.tsx             | — 같다 |
--
--   곁들여: `next_quote_seq` 도 DEFINER 지만 **브라우저가 직접 부르지 않는다**
--   (create_quote 안에서 부른다). 여섯에 넣지 않았다. ⚠ 돌리면 **견적 번호가
--   소모된다** — 시험으로 부르지 않는다.
--
-- ── 어떻게 쓰나 ─────────────────────────────────────────────────────────────
--   Supabase → SQL Editor 에서 [0단계] 를 차례로 돌리고, 나온 값을 아래
--   「읽는 법」과 견준다. 어긋나는 것이 있으면 `docs/day-20261204.md` 의
--   「판단 필요」에 적고 **고치는 SQL 은 따로 만든다**(이 파일에 더하지 않는다).
-- ════════════════════════════════════════════════════════════════════════════


-- ────────────────────────────────────────────────────────────────────────────
-- [0단계] ① 여섯 함수가 있는가 · DEFINER 인가 · 누구에게 열려 있는가
--
--   prosecdef  true  = SECURITY DEFINER (RLS 를 건너뛴다)
--              false = SECURITY INVOKER (RLS 가 호출자 기준으로 막는다)
--   proacl     실행 권한 목록. `=X/postgres` 는 **public(누구나)** 이다 ⚠
--              `authenticated=X/...` 는 로그인한 사람, `anon=X/...` 는 **미로그인** ⚠⚠
-- ────────────────────────────────────────────────────────────────────────────
select p.proname                                    as 함수,
       pg_get_function_identity_arguments(p.oid)    as 인자,
       p.prosecdef                                  as definer인가,
       p.provolatile                                as 변동성,      -- v=volatile, s=stable, i=immutable
       coalesce(array_to_string(p.proacl, ' | '), '(기본값 — public 에 열려 있다)') as 실행권한
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('create_quote', 'create_opportunity_full', 'mark_log_restocked',
                     'search_inquiries', 'count_inquiries_by_type', 'inquiry_list_extras')
 order by p.prosecdef desc, p.proname;


-- ────────────────────────────────────────────────────────────────────────────
-- [0단계] ② DEFINER 셋의 **본문**에 권한 검사가 있는가
--
--   DEFINER 는 RLS 를 건너뛰므로, 본문의 이 한 줄이 유일한 문이다.
--   아래 셋을 센다: has_team_perm( · current_engineer_id( · auth.uid(
-- ────────────────────────────────────────────────────────────────────────────
select p.proname                                            as 함수,
       p.prosecdef                                          as definer인가,
       pg_get_functiondef(p.oid) like '%has_team_perm%'     as 팀권한을_보나,
       pg_get_functiondef(p.oid) like '%current_engineer_id%' as 내가_누구인지_보나,
       pg_get_functiondef(p.oid) like '%auth.uid%'          as auth_uid_를_보나,
       length(pg_get_functiondef(p.oid))                    as 본문길이
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('create_quote', 'create_opportunity_full', 'mark_log_restocked')
 order by p.proname;


-- ────────────────────────────────────────────────────────────────────────────
-- [0단계] ③ `mark_log_restocked` 는 **어느 판**인가
--
--   리포에 두 판이 있다:
--     · 옛 판 — `language sql`, 검사 **없음**(db_functions_snapshot.sql)
--     · 조인 판 — `language plpgsql`, has_team_perm('sales_mgmt') (rls_tighten_batch2.sql)
--   `APPLIED.md` 는 batch2 를 「2026-10-23 적용 확인」으로 적었지만, 그때 본 것은
--   **정책(pg_policies)** 이다. 이 함수의 본문을 그때 읽었다는 기록은 없다.
-- ────────────────────────────────────────────────────────────────────────────
select pg_get_functiondef('public.mark_log_restocked(integer)'::regprocedure) as 지금_정의;


-- ────────────────────────────────────────────────────────────────────────────
-- [0단계] ④ 미로그인(anon)·public 에게 열린 함수가 있는가
--
--   여섯만 보지 않고 **public 스키마 전체**를 본다 — 여섯은 코드에서 찾은 것이고,
--   코드가 안 부르는 함수도 주소를 아는 사람은 부를 수 있다(PostgREST 는 스키마에
--   있는 함수를 전부 노출한다).
-- ────────────────────────────────────────────────────────────────────────────
select p.proname                                 as 함수,
       pg_get_function_identity_arguments(p.oid) as 인자,
       p.prosecdef                               as definer인가,
       array_to_string(p.proacl, ' | ')          as 실행권한
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and (p.proacl is null                                       -- 기본값 = public 에 열려 있다
        or exists (select 1 from unnest(p.proacl) a
                    where a::text like 'anon=%' or a::text like '=%'))
 order by p.prosecdef desc, p.proname;


-- ────────────────────────────────────────────────────────────────────────────
-- [0단계] ⑤ 문을 지키는 두 함수가 **있는지**
--
--   위 ② 가 「본다」고 해도, 그 두 함수가 없거나 늘 참을 돌려주면 문이 아니다.
--   ⚠ 아래는 **정의만** 본다 — 부르지 않는다(부르면 내 권한으로 판정이 돈다).
-- ────────────────────────────────────────────────────────────────────────────
select p.proname                                 as 함수,
       pg_get_function_identity_arguments(p.oid) as 인자,
       p.prosecdef                               as definer인가,
       pg_get_functiondef(p.oid)                 as 정의
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('has_team_perm', 'current_engineer_id', 'has_menu_perm')
 order by p.proname;


-- ════════════════════════════════════════════════════════════════════════════
-- 읽는 법 — 무엇이 나오면 무엇인가
--
-- ① 기대:
--    create_quote             definer=true,  authenticated 에게만
--    create_opportunity_full  definer=true,  authenticated 에게만
--    mark_log_restocked       definer=true,  authenticated 에게만
--    search_inquiries         definer=false, authenticated 에게만
--    count_inquiries_by_type  definer=false, authenticated 에게만
--    inquiry_list_extras      definer=false, authenticated 에게만
--    → 실행권한에 `anon=X` 또는 `=X`(public)가 보이면 **그 자리에서 판단 필요**다.
--      미로그인에게 열린 DEFINER 함수는 RLS 도 로그인도 없이 쓰는 길이다.
--
-- ② 기대:
--    create_quote            팀권한 true · 내가_누구인지 true
--    mark_log_restocked      팀권한 true  (옛 판이면 false — ③ 으로 확인한다)
--    create_opportunity_full 셋 다 **false** ⚠ 이것이 지금 알고 있는 구멍이다
--
--    ⚠⚠ create_opportunity_full 의 뜻 — 로그인한 사람은 누구나
--        · 아무 engineer_id 를 **남의 이름으로** 적어 포캐스트를 만들 수 있고
--        · 회사·사업장 줄을 새로 만들 수 있다(p_company_name·p_site_name)
--        화면(components/forecast/OpportunityCreateModal.tsx)은 제 사람 id 를 넣지만,
--        **콘솔에서 직접 부르면 화면을 지나지 않는다.** 자국(created_by)도 호출자가 정한다.
--        → 고치는 방향(이 파일에서 돌리지 않는다): create_quote 와 **같은 꼴**로
--          본문 머리에 current_engineer_id() 와 has_team_perm(...) 을 보고,
--          p_engineer_id·p_created_by 를 「남의 이름으로 쓰려면 sales_mgmt」로 가른다.
--          시그니처를 바꾸지 않으므로 화면은 손대지 않아도 된다.
--
-- ③ 기대: `language plpgsql` + `has_team_perm('sales_mgmt')` 가 본문에 보인다.
--    `language sql` 한 줄짜리 update 가 나오면 **batch2 의 그 조각이 안 들어갔다**는
--    뜻이다 — 「적용 확인 완료」가 정책에 대한 것이었음이 드러난 것이고,
--    `db/APPLIED.md` 를 고쳐야 한다.
--
-- ④ 기대: 여섯 중 아무것도 나오지 않는다. 다른 함수가 나오면 그 함수가 무엇인지
--    따로 본다(이 조회의 목적은 **여섯 밖**을 한 번 비춰 보는 것이다).
--
-- ⑤ 기대: 둘 다 있고, 팀 권한 표(team_permissions)를 보고 판정한다.
--    `has_team_perm` 이 DEFINER 인 것은 맞다 — 그 표를 읽어야 하기 때문이다.
--
-- ── 돌리지 않는 것 ──────────────────────────────────────────────────────────
--   · `select public.next_quote_seq(...)` — **견적 번호를 소모한다**.
--   · `select public.mark_log_restocked(-1)` — batch2 의 시험 줄이다. 권한이 있는
--     사람으로 돌리면 **없는 줄을 고치지는 않지만** 쓰기 함수를 부르는 일이다.
--     「오류가 나는지」를 보고 싶으면 권한이 **없는** 계정으로 볼 일이고, 그것은
--     계정이 필요하다 — 이 파일의 범위가 아니다.
--   · `create_opportunity_full` 을 시험으로 부르면 **회사·사업장·포캐스트 줄이 생긴다**.
-- ════════════════════════════════════════════════════════════════════════════
