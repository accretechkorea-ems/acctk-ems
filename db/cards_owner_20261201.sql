-- 명함 — **소유자(명함 주인)** 한 칸 (2026-12-01)
--
-- ── 왜 ───────────────────────────────────────────────────────────────────
--   지금 명함 한 줄이 아는 사람은 **담은 사람**뿐이다(business_cards.engineer_id —
--   화면·엑셀에서 「등록자」로 부른다). 그런데 실제로는 **남의 명함을 대신 담는 일**이
--   잦다: 비서가 임원 것을, 신입이 선임 것을, 전시회 뒤 한 사람이 묶음을 통째로.
--   그러면 그 명함은 전부 담은 사람 것으로 세어진다 — 「누가 모았나」는 맞지만
--   「누구의 인맥인가」가 틀린다.
--
--   그래서 칸을 하나 더 둔다. 둘은 서로 다른 것을 센다:
--
--     engineer_id        **등록자** — 누가 담았나. 자동(로그인)이고 바뀌지 않는다.
--     owner_engineer_id  **소유자** — 누구의 명함인가. 등록할 때 고르고 나중에 옮길 수 있다.
--
--   ⚠ 지시문의 「created_by」는 이 표에서 **engineer_id** 다. business_cards 에는
--     created_by 칸이 없다(2026-12-01 읽기 확인). 뜻이 같은 칸으로 채운다.
--
-- ── 지난 줄 ──────────────────────────────────────────────────────────────
--   전부 **담은 사람이 곧 주인**이었다(대신 담는 길이 없었다). 그래서 engineer_id 를
--   그대로 옮겨 채운다 — 비워 두면 「주인 없는 명함」이 수백 줄 생긴다.
--
-- ── 적용 전에도 돈다 ─────────────────────────────────────────────────────
--   칸이 없으면 조회·저장이 42703 으로 떨어지는데, 화면은 그때 **그 칸만 빼고** 읽고
--   쓴다. 소유자 자리에는 등록자가 보이고(lib/businessCard.ts 의 ownerIdOf),
--   「명함 주인」 고르기와 「소유자 변경」은 **그 칸이 생긴 뒤에만** 쓸 수 있다.
--
-- 재실행 안전 — add column if not exists · update 는 비어 있는 줄만.

-- ── [0단계] 지금 어떤가 ───────────────────────────────────────────────────
--
--   select column_name, data_type, is_nullable
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'business_cards'
--      and column_name in ('owner_engineer_id', 'engineer_id');
--   기대(적용 전): engineer_id 1행 · (적용 후): 2행
--
--   select count(*) as 전체, count(engineer_id) as 등록자있음
--     from public.business_cards where deleted_at is null;
--   -- 적용 뒤 owner_engineer_id 가 **등록자있음**과 같은 수여야 한다.

begin;

alter table public.business_cards
  add column if not exists owner_engineer_id integer references public.engineers(engineer_id);

comment on column public.business_cards.owner_engineer_id is
  '명함 주인 — 누구의 인맥인가. 등록할 때 고르고 나중에 옮길 수 있다(소유자 변경). 담은 사람은 engineer_id 로 따로 남는다.';

-- 지난 줄 — **담은 사람이 곧 주인**이었다. 비어 있는 줄만 채운다(재실행해도 덮지 않는다).
update public.business_cards
   set owner_engineer_id = engineer_id
 where owner_engineer_id is null
   and engineer_id is not null;

-- 소유자로 거르는 목록이 늘 이 칸을 본다.
create index if not exists business_cards_owner_idx
  on public.business_cards (owner_engineer_id);

commit;

-- ── 확인 ──────────────────────────────────────────────────────────────────
--   select count(*) from public.business_cards
--    where deleted_at is null and owner_engineer_id is null and engineer_id is not null;
--   기대: 0
--
--   ⚠ FK 를 하나 더 걸었다(engineers). business_cards → engineers 가 **둘**이 되므로,
--     그 임베드를 쓰는 조회가 있으면 FK 이름을 박아야 한다
--     (scripts/embed-hint-check.js 가 센다). 2026-12-01 확인: 지금 코드에 그 임베드는 없다
--     — 등록자 이름은 줄에 글자로 박혀 있다(registered_name).

notify pgrst, 'reload schema';
