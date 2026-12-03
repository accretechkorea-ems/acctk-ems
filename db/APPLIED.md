# SQL 적용 기록

**SQL 을 DB 에 돌렸으면 여기에 한 줄 적는다.** 적지 않으면 다음 사람이 「이게 적용됐나」를
파일 머리말만 보고 추측해야 하고, 그 머리말은 **이미 한 번 7건이 틀려 있었다**
(2026-10-23 전수 확인 — `docs/audit-2026-10.md` B1).

적는 것: **파일 · 적용일 · 적용한 사람 · 비고**(무엇으로 확인했는지).
적용일을 모르면 `미상`, 확인만 한 날은 비고에 「확인 YYYY-MM-DD」로.

SQL 파일은 지금 **저장소 루트**에 있다(`db/` 가 아니다 — 아래 「앞으로」 참고).

---

## 적용 확인된 것 — 45개

표·컬럼·함수가 **실제로 DB 에 있는지** 읽기 전용으로 확인했다(2026-10-23).
확인 방법은 PostgREST OpenAPI 문서(= 노출 스키마의 정본)와 컬럼 조회다.

| 파일 | 적용일 | 적용한 사람 | 비고(확인 2026-10-23) |
|---|---|---|---|
| `approval_schema.sql` | 2026-09-29 이전 | Kevin | 표 5개(approval_documents·lines·history·delegations·line_presets) |
| `audit_log_setup.sql` | 미상 | Kevin | 표 audit_log(8,729행) |
| `db_functions_snapshot.sql` | — | — | **스냅샷 기록** — 실행 대상 아님. has_team_perm·next_quote_seq·rls_auto_enable·mark_log_restocked 가 DB 에 있다 |
| `delivery_time_update.sql` | 미상 | Kevin | price_list.delivery_time |
| `engineer_resign_update.sql` | 미상 | Kevin | engineers.resigned_date |
| `geocode_update.sql` | 미상 | Kevin | customers.latitude·longitude (1회용 UPDATE) |
| `inquiries_cancel_function.sql` | 2026-10-02 | Kevin | 함수 cancel_inquiry |
| `inquiries_schema.sql` | 2026-10-02 | Kevin | 표 inquiries(63행)·inquiry_sequence·inquiry_attachments + 함수 2개 |
| `inquiries_search_function.sql` | **미상** | Kevin | 함수 5개(search_inquiries·count_inquiries_by_type·inquiry_search_base·inquiry_search_words·inquiry_snippet). **머리말이 「미적용」이었다 — 고쳤다** |
| `inquiry_list_extras_function.sql` | **미상** | Kevin | 함수 inquiry_list_extras. **머리말이 「미적용」이었다 — 고쳤다** |
| `inquiry_messages_schema.sql` | 2026-10-02 | Kevin | 표 inquiry_messages(87행) + inquiry_attachments.message_id |
| `leads_block_actor_schema.sql` | 2026-10-02 | Kevin | leads.blocked_by·blocked_at |
| `leads_rls_policy.sql` | 2026-09-02 | Kevin | 함수 current_engineer_id. 정책 자체는 읽지 못했다 |
| `menu_perm_function.sql` | **미상** | Kevin | 함수 has_menu_perm 호출 성공. **머리말이 「미적용」이었다 — 고쳤다** |
| `packing_lists_storage_policy.sql` | 미상 | Kevin | 버킷 packing-lists 가 비공개 |
| `price_list_import_schema.sql` | 2026-10-20 | Kevin | 표 price_list_imports(28행) + 함수 apply_price_list_import + price_list.line·variant |
| `quote_category_template_schema.sql` | **미상**(2026-10-19~) | Kevin | 표 3개 + quotes.category·form_kind + quote_items.group_kind. **머리말이 「미적용」이었다 — 고쳤다** |
| `quote_create_function.sql` | 2026-09-16 | Kevin | 함수 create_quote |
| `quote_items_model_schema.sql` | **미상**(2026-10-21~) | Kevin | quote_items.model_name. **머리말이 「미적용」이었다 — 고쳤다** |
| `quote_items_sublines_schema.sql` | 2026-10-19 | Kevin | quote_items.sub_lines. 머리말 2줄이 1줄과 모순이었다 — 고쳤다 |
| `quote_schema_snapshot.sql` | — | — | **스냅샷 기록** — 실행 대상 아님 |
| `quotes_order_memo_schema.sql` | 2026-09-22 | Kevin | quotes.order_memo·order_request_memo |
| `quotes_terms_schema.sql` | 2026-10-19 | Kevin | quotes.terms. 머리말 2줄이 1줄과 모순이었다 — 고쳤다 |
| `repairs_migration_category.sql` | 미상 | Kevin | repairs.item_type |
| `repairs_migration_excel.sql` | 미상 | Kevin | repairs.product_type·serial_number |
| `repairs_migration_status.sql` | 미상 | Kevin | repairs.repair_started_at·repair_done_at·shipped_at |
| `rls_backup_20261008.sql` | — | — | **되돌리기용 DDL 기록** — 실행 대상 아님 |
| `semi_contact_schema.sql` | **미상**(2026-10-08~) | Kevin | 표 4개(semi_projects 20행 등) + 함수 claim_semi_project_seq. **머리말이 「미적용」이었다 — 고쳤다** |
| `service_attachments_schema.sql` | 2026-09-22 | Kevin | 표 service_attachments |
| `service_etc_notes_update.sql` | 미상 | Kevin | service_history.etc_notes |
| `service_install_prep.sql` | 2026-09-28 | Kevin | 표 service_install_prep(0행 — 기능을 안 쓴다) |
| `service_report_update.sql` | 미상 | Kevin | service_history.report_url |
| `showroom_approval_schema.sql` | 2026-09-11 | Kevin | 표 showroom_usage·showroom_usage_engineers·approval_requests |
| `showroom_schema_v2.sql` | 2026-09-11 | Kevin | 표 showroom_sites·showroom_devices + showroom_devices.device_status |
| `showroom_usage_document_schema.sql` | **미상** | Kevin | showroom_usage.document_id. **머리말이 「미적용」이었다 — 고쳤다** |
| `suggestion_images_schema.sql` | 2026-09-22 | Kevin | suggestions.image_urls |
| `teams_rls_policy.sql` | 2026-07-27 | Kevin | 함수 is_superadmin. 정책 자체는 읽지 못했다 |
| `rls_tighten_batch2.sql` | 2026-10-23 확인 | Kevin | **적용 확인 완료** — pg_policies 로 확인: quotes·customers·service_history·sales_* 등 핵심 표에 열린 정책(true) 없음, 열린 표는 참조 표 9개뿐. ⚠ 재실행 금지(drop policy → create policy) |
| `rls_tighten_batch3.sql` | 2026-10-23 확인 | Kevin | **적용 확인 완료** — pg_policies 로 확인: quotes·customers·service_history·sales_* 등 핵심 표에 열린 정책(true) 없음, 열린 표는 참조 표 9개뿐. ⚠ 재실행 금지(drop policy → create policy) |

## 아직 적용하지 않은 것 — 1개

| 파일 | 상태 | 어떻게 확인하나 |
|---|---|---|
| `quotes_rejected_backfill.sql` | **미적용으로 보인다** | `quotes.status = '반려'` 가 0행(2026-10-23). 다만 「되돌릴 대상이 애초에 없었다」와 구분되지 않는다. ⚠ UPDATE 라 두 번 돌리면 결과가 달라진다 |

### RLS 는 어떻게 확인했나

정책은 PostgREST 로 읽을 수 없다(pg_policies 가 노출돼 있지 않다). 그래서 **Kevin 이
Supabase SQL Editor 에서 직접 봤다**(2026-10-23) — 핵심 표(quotes·customers·
service_history·sales_*)에 `using (true)` 로 열린 정책이 없고, 열린 것은 참조 표 9개뿐이다.
batch2·3 이 들어간 상태다.

앞으로 다시 볼 때 쓰는 조회:

```sql
select tablename, policyname, cmd, qual
  from pg_policies
 where schemaname = 'public'
 order by tablename, policyname;
```

곁들여 확인한 것: **미로그인(anon)은 어떤 표도 읽지 못한다**(2026-10-23 — 표 단위 권한부터
없어 `42501 permission denied`). 정책 위에 한 겹이 더 있는 셈이다.

---

## 앞으로 — SQL 을 돌릴 때

1. **돌리기 전**: 파일 머리말을 읽는다. ⚠ 표시가 있으면 두 번 돌리면 자료가 바뀐다.
2. **돌린 직후**: 이 파일에 한 줄 적는다 — 파일 · 날짜 · 이름 · **무엇으로 확인했는지**.
   「확인 방법」이 중요하다. 컬럼 이름·함수 이름을 적어 두면 나중에 기계로 다시 볼 수 있다.
3. **파일 머리말도 고친다**: 「아직 적용하지 않았다」 → 「YYYY-MM-DD 적용 완료. 기록용,
   다시 실행하지 마라」. 머리말과 이 표가 어긋나면 이 표가 정본이다.

### 2026-10-28 — 파일 없이 콘솔에서 돌린 것 네 건

Kevin 이 Supabase SQL 편집기에서 직접 돌렸다(저장소에 파일이 없다 — 그래서 **여기가 유일한
기록**이다). 다시 돌릴 일이 있으면 아래 문장을 그대로 쓰면 된다.

| 무엇 | 문장 | 어떻게 확인하나 | 다시 돌려도 되나 |
|---|---|---|---|
| engineers 자택 칸 3개 | `alter table public.engineers add column if not exists home_address text, add column if not exists home_lat numeric, add column if not exists home_lng numeric;` | 내 정보 화면에 자택 주소가 뜨고 저장된다. 열 조회로도 보인다 | ✅ (if not exists) |
| 그 3개 칸 쓰기 권한 | `grant update (home_address, home_lat, home_lng) on public.engineers to authenticated;` | 내 정보에서 자택 주소를 저장했을 때 42501 이 나지 않는다 | ✅ |
| 환율 캐시 오염 줄 삭제 | `delete from public.exchange_rate where id in (199, 200, 201);` | 그 세 줄은 손으로 넣은 9.5 와 「내부 10」 버튼이 남긴 10·10 이었다. 지금 최신 줄이 API 값(8.383)인지 본다 | ⚠ **아니다** — id 는 다시 쓰이지 않지만 이 문장은 「그 세 줄」만 뜻한다 |
| 열람 로그 두 칸 채우기 | `update public.download_logs set quote_number = q.quote_number, company_name = c.company_name from public.quotes q left join public.customers c on c.customer_id = q.customer_id where download_logs.quote_id = q.quote_id and download_logs.action = 'view' and download_logs.quote_number is null;` | `select count(*) from download_logs where action='view' and quote_number is null` 이 0 이면 됐다(견적이 지워진 줄은 채울 길이 없어 남는다) | ⚠ UPDATE — 두 번 돌려도 바뀔 것이 없지만(is null 조건) 조건을 지우면 안 된다 |

⚠ **engineers 는 열 단위로 권한을 준다**(위 두 번째 줄). 그래서 **칸을 더할 때마다
`grant update (새 칸) ... to authenticated` 를 함께 돌려야** 화면에서 저장할 수 있다.
RLS 정책은 engineers 에 아예 없다(2026-10-08 스냅샷 37개 중 0건) — 막는 것은 정책이
아니라 이 GRANT 다. 같은 말을 `docs/perf-rules.md` 에도 적어 두었다.

### 파일 없이 더한 칸 — 통화 3개 (2026-11-03, Kevin)

다통화를 쓰려고 Kevin 이 **SQL 파일 없이 콘솔에서 직접** 더한 칸이다. 적용 기록이 파일에
남지 않으므로 여기에 적는다. 셋 다 `text not null default 'JPY'` 이고, **더한 날 기준으로
기존 줄은 전부 `JPY`** 다(읽기로 확인). 그래서 이 칸이 생긴 것만으로 과거 금액이 달라지는
일은 없다.

| 표 | 칸 | 누가 읽는가 |
|---|---|---|
| `price_list` | `currency` | 가격표에서 고른 줄의 통화. 견적 화면이 그대로 줄에 옮긴다(`hooks/quote/useQuoteRows.ts`). 화면에서는 **고를 수 없다** — 가격표가 정본이다 |
| `exchange_rate` | `currency` | 환율을 **통화별 한 줄씩** 쌓는다. 읽을 때도 통화별로 가장 최근 줄을 본다(`app/quote/page.tsx` 의 `fetchRate`) |
| `quote_items` | `currency` | 그 줄을 어느 통화로 계산했나. 다시쓰기·임시저장 복원이 이 값을 되살린다(`hooks/quote/useQuotePrefill.ts`) |

확인 방법:

```sql
select table_name, column_name, column_default, is_nullable
  from information_schema.columns
 where table_schema = 'public' and column_name = 'currency'
 order by table_name;
-- price_list · exchange_rate · quote_items 세 줄, 전부 default 'JPY'::text · NO

select currency, count(*) from public.quote_items group by 1 order by 2 desc;
-- 다통화 2단계 시점에는 JPY 한 줄뿐이어야 한다
```

⚠ `price_list` 가 **열 단위 GRANT** 표라면 새 칸의 `select` 권한이 따로 필요하다
(`engineers` 가 그런 표다 — 위 2026-10-28 항목). 화면에서 가격표 줄의 통화가 늘 `JPY` 로
보이면 그것을 먼저 본다 — 코드는 값이 없으면 `JPY` 로 읽기 때문에(`lib/quoteCurrency.ts`
의 `toCurrency`) **조용히 틀린다.**

### 다음에 적을 자리

| 파일 | 적용일 | 적용한 사람 | 비고 |
|---|---|---|---|
| `db/quote_user_defaults_rls.sql` | 2026-10-28 | Kevin | 정책 3개(select·insert·update, 전부 본인 email 행만). 재실행에 안전하다(drop policy if exists). **확인 방법**: `select policyname, cmd from pg_policies where tablename = 'quote_user_defaults'` 가 3행이면 됐다. 화면에서는 견적 확정 → 새 견적 → 같은 분류에서 「내 설정 불러옴」이 뜬다 |
| `db/devices_status_grant.sql` | **미적용** | — | 장비 폐기 처리용 열 권한(status·disposed_at). **devices 가 열 단위 GRANT 표일 때만 돌린다** — 파일 [0단계] 조회로 가른다. 2026-11-02 확인: 두 칸 **읽기는 이미 된다**(1,450줄 전부 `사용중`). 쓰기는 돌려 보지 않으면 알 수 없어 확인하지 않았다 — 화면에서 「폐기 처리」가 `42501` 로 막히면 이 파일을 돌린다. 재실행 안전. **2026-11-25: 이제 돌릴 일이 없다** — 폐기·폐기 취소의 쓰기가 브라우저에서 service role 라우트(`/api/customer-change` 의 `device-dispose`·`device-restore`)로 옮겨 갔다(그 길은 열 권한을 지나지 않고 사건도 함께 남긴다). 파일은 되돌릴 때를 위해 남겨 둔다 |
| `db/price_list_currency_schema.sql` | 2026-11-03 | Kevin | **다통화 1단계.** `price_list.currency text not null default 'JPY'`. 같은 날 Kevin 이 `exchange_rate.currency` · `quote_items.currency` 도 손으로 더했다(파일 없음 — 위 「파일 없이 더한 칸」 참고). 2026-11-03 읽기로 확인: 세 표 모두 칸이 있고 **기존 줄은 전부 `JPY`** 다. 재실행 안전(`add column if not exists`) |
| `db/quote_recipient_contact_schema.sql` | 2026-11-16 | 본인(사용자) | **견적 수신인 = 담당자.** `quotes.recipient_contact_id` (bigint → contacts) + 부분 인덱스. 2026-11-16 왕복 실측으로 확인: 담당자를 골라 확정한 견적에 FK 1477 과 글자 스냅샷 「강동우 과장님」이 함께 박혔고 다시쓰기에서 그 담당자가 선택된 채로 열렸다. 재실행 안전(`add column if not exists`). ⚠ 파일의 `comment on column quotes.recipient` 문구는 적용 뒤 한 번 고쳤다(칸·제약은 그대로) |
| `db/quote_repair_info_schema.sql` | 2026-11-16 | 본인(사용자) | **견적 수리 건 정보.** 표 2개(quote_repair_info·quote_repair_photos) + RLS 8개. 2026-11-16 확인: 두 표 모두 조회된다. **버킷 `quote-repair-photos` 는 아직 없다** — 그 부분만 `db/quote_repair_photos_bucket.sql` 로 떼어 두었다. ⚠ 재실행 금지(create policy) |
| `db/quote_repair_photos_bucket.sql` | **미적용** | — | 사진 버킷과 정책 4개. 버킷은 대시보드(또는 파일 안의 insert)로 먼저 만들고 정책을 돌린다. 2026-11-16 읽기로 버킷이 없음을 확인했다 |
| `db/activity_types_rls.sql` | 2026-11-19 | 본인(사용자) | `activity_types` 의 **쓰기 정책·GRANT**. 위 파일 ⑥ 은 읽기 정책만 걸었고 쓰기 정책은 주석으로만 적혀 있었다 — RLS 가 켜진 표에 쓰기 정책이 없으면 **superadmin 도 42501 로 막힌다**(적용 전 실측으로 확인). 2026-11-19 적용 뒤 읽기 전용 확인: ⒜ 로그인 사용자 읽기 5줄 ⒝ superadmin 이 아닌 로그인 사용자의 insert 는 `42501` 로 막힘(정책이 뜻대로 도는 것) ⒞ **비로그인 읽기 0줄** — 읽기 정책을 `to authenticated` 로 좁혔기 때문이다. 앱은 늘 로그인 상태에서 읽으므로 영향 없다(공개 페이지 `/lead` 는 이 표를 읽지 않는다). superadmin 쪽 쓰기는 사용자가 /admin 화면에서 직접 확인한다. 재실행 안전(drop policy if exists). ⚠ **2026-11-19 늦게 삭제 정책()과 delete GRANT 를 이 파일에 더했다** — 관리 화면의 「삭제」(쓰는 활동 0건일 때만 뜬다)를 쓰려면 **한 번 더 돌린다**(재실행 안전) |
| `db/crm_cleanup_20261118.sql` | 2026-11-19 | 본인(사용자) | **CRM 정리 — 대리점 한 줄화 · 회사/사업장 묶기 · 활동 종류 표.** 단계 ⓞ~⑦ 을 차례로 돌렸다. 2026-11-19 읽기로 확인: 살아있는 줄 **2,237** = 회사 841 + 사업장 1,366 + 대리점 전용 30(JNB 1847·1848 은 같은 날 사용자가 등록 — 파일의 기대값 2,235/840/1,365 보다 둘 많다), 대리점 깃발 **45**, `agency_customer_id` **541**, `note` **14**, 닫은 줄 4(305·1730·1733·1734), `activity_types` 5줄, 제약 위반 0. ⚠ **파일과 다르게 적용된 두 곳을 파일에 반영했다**: ⑥ 의 옛 제약 이름은 `sales_activities_type_check` 였고(파일은 `..._activity_type_check` 로 틀렸다), ⑦ 의 제약식에는 `deleted_at is not null or` 가 **들어간다** — 닫은 줄이 부모를 잃어도 걸리지 않게. ⚠ 재실행 금지(create table·add column·add constraint). 되돌리기는 파일 끝 주석 + 백업 3표(`customers_backup_20261118`·`sales_activities_backup_20261118`·`quotes_backup_20261118`)와 임시 표 2개(`agency_map_20261118`·`site_promote_20261118`) |
| `db/customer_name_en_20261119.sql` | 2026-11-19 | 본인(사용자) | 회사 **영문명** 칸(`customers.name_en`). 2026-11-20 읽기 확인: 칸이 PostgREST 로 조회된다. ⚠ 적용 직후에는 스키마 캐시가 옛 것이라 `42703` 이 났다 — `notify pgrst, 'reload schema'` 를 돌려야 보인다(화면에는 `lib/nameEn.ts` 가 **칸이 없을 때 한 번 더 조회하는 길**을 두어 그동안도 목록이 열렸다). 재실행 안전(`add column if not exists`) |
| `db/region1_normalize_20261119.sql` | 2026-11-19 | 본인(사용자) | 지역(`region1`)을 **정본 17개**로 맞춘다. 적용 뒤 사용자 확인: 분포가 정본 17 + 빈값 42, 백업 대비 바뀐 줄 **357**(예상 143보다 많았다 — 「경기도」→「경기」 꼴의 표기 차이가 예상보다 흔했다). 2026-11-20 읽기로 `region1` 조회됨. 되돌리기는 파일 안 백업표 |
| `db/company_industry_from_leads_20261119.sql` | 2026-11-19 | 본인(사용자) | 리드의 분류를 회사 줄로 올린다. 적용 뒤 사용자 확인: 「분류 없음」 838 → **835**(3줄이 채워졌다 — 리드에 분류가 적힌 회사가 그만큼뿐이었다) |
| `db/customer_events_20261120.sql` | 2026-11-20 | 본인(사용자) | **고객 사건 로그** — 표 `customer_events` + 인덱스 2 + 읽기 전용 RLS + `lead_registered` 부분 유니크 인덱스, 그리고 `activity_types` 의 `LEAD_REG` 비활성화(사람이 손으로 적는 종류가 아니다). 2026-11-20 읽기 확인: 표가 조회되고 **0줄**(실측으로 만든 줄은 같은 날 지웠다). 쓰기는 service role 라우트만 — RLS 에 쓰기 정책이 없다(일부러 그렇게 뒀다). ⚠ 재실행 금지(create table·create policy) |
| `db/merge_customer_sites_20261119.sql` | 2026-11-19 / 2026-11-20(2회 더) | 본인(사용자) | **사업장 병합 함수**(`merge_customer_sites`). ⚠ 세 번 돌렸다: ① 11-19 최초 ② 11-20 `array_append` 고침 — 「채운 칸」 목록을 글자 이어붙이기로 만들어 운영에서 `22P02 malformed array literal: "agency_customer_id"` 로 멈췄다(한 트랜잭션이라 잃은 자료는 없다) ③ 11-20 `region2` 를 채우기 목록에 추가. 2026-11-20 읽기 확인: RPC 가 응답한다(없는 id 로 dry-run → `P0001 남길 줄을 찾을 수 없습니다`). 적용 뒤 **반드시** `notify pgrst, 'reload schema'` + `grant execute … to authenticator`(없으면 `PGRST202` 로 안 보인다). `create or replace` 라 재실행 안전 |
| `db/service_history_empty_cleanup_20261120.sql` | 2026-11-20 | 본인(사용자) | **빈 서비스 기록 정리** — 날짜 말고는 아무 내용이 없는 줄 130개를 지웠다(옛 자료 이관의 자국: 128줄은 `service_id = customer_id` 였다). 2026-11-20 읽기 확인: 백업표 `service_history_empty_backup_20261120` **130줄**, `service_history` **358줄**, **남은 빈 줄 0**. ⚠ 고객사 86곳은 이 줄이 유일한 접점이어서 「최근 활동」이 `-` 가 된다(지우기 전에 센 값이다). 되돌리기는 파일 ③ 한 문장. ④ 의 CHECK 제약(`service_history_not_empty`)은 함께 걸었는지 확인하지 않았다 — 걸지 않았다면 파일 ④ 만 따로 돌리면 된다. ⚠ 재실행 금지(백업표를 drop 하고 다시 만든다) |
| `db/contacts_fields_20261125.sql` | 2026-11-25 | 본인(사용자) | 담당자 칸을 **명함과 같게** — `contacts.name_en · mobile · fax · memo` 추가(회사·주소·홈페이지는 사업장 것이라 넣지 않는다). 더해 `business_cards.input_method` CHECK 에 `'contact'` 허용(담당자에서 복사해 만든 명함). **적용 전에도 화면은 돈다** — 라우트가 없는 칸을 빼고 담고, 명함첩 복사는 `manual` 로 떨어진다. 재실행 안전 |
| `db/business_cards_draft_20261125.sql` | 2026-11-25 | 본인(사용자) | 명함 **검토 대기** — `business_cards.status`(`draft`·`active`, 기본 active) + `import_page` + 인덱스 `(status, import_batch_id)`. 여러 장 등록이 `draft` 로 담고 사람이 승인해야 목록·엑셀에 나온다. **적용 전에는 검토 흐름이 돌지 않는다** — 라우트가 칸이 없으면 종전처럼 바로 `active` 로 담고, 검토 화면은 「표 손질이 먼저 필요합니다」를 띄운다. 지금 담긴 줄은 전부 active 가 된다. 재실행 안전 |
| `db/business_cards_drop_verified_20261125.sql` | **미적용** | — | 명함의 **「마지막 확인」 칸을 지운다**(`business_cards.verified_at`). 쓰는 사람이 없었고 한 장씩 담으면 등록일과 늘 같은 값이었다. ⚠ **되돌릴 수 없다** — 찍혀 있는 확인 날짜가 사라진다(남기려면 파일 머리말의 백업표를 먼저 뜬다). 코드는 이 SQL 전에 이미 그 칸을 읽지도 쓰지도 않으므로 **돌리는 차례는 상관없다**. 재실행 안전 |
| `db/business_cards_batch_20261125.sql` | 2026-11-25 | 본인(사용자) | 명함 **가져오기 묶음** — `business_cards.import_batch_id uuid` + 부분 인덱스. 여러 장 등록 한 번을 통째로 되돌리는 데 쓴다. **적용 전에도 화면은 돈다** — 라우트가 칸이 없으면 빼고 담고(그때는 되돌리기 단추가 뜨지 않는다). ⚠ 지시에 있던 `business_card_events` FK 변경은 **하지 않았다**: 그 FK 는 이미 `on delete cascade` 라 삭제를 막지 않는다. 재실행 안전 |
| `db/business_cards_bulk_20261124.sql` | **2026-11-24 이전(기록 보정)** | — | 명함 **일괄 등록**. ① `input_method` CHECK 에 `'bulk'` 추가(없으면 일괄 insert 가 `23514` 로 막힌다) ② 확인일이 빈 **비-bulk** 줄을 `verified_at = registered_at` 으로 채움. ⚠ 지시문의 `last_checked_at` 은 없는 칸이다 — 실제 칸은 **`verified_at`**. 제약은 drop 후 add 라 재실행 안전, ②는 되돌릴 수 없으니 필요하면 파일 끝 주석의 백업표를 먼저 뜬다. 끝에 `notify` 있음 ⚠ **2026-12-03 밤 확인: 기록이 틀렸다.** 운영 DB 를 조회해 보니 **이미 적용돼 있다**(docs/sql-pending-20261203.md). 손으로 돌리고 손으로 적는 방식이라 돌린 뒤 표를 고치지 않은 것이다 — 이 표 머리글의 「7건이 어긋났다」에 이어지는 건이다. 재어 본 것: `input_method = 'bulk'` 로 조회가 **된다**(명함 121장이 전부 bulk).
| `db/kevin_team_restore_20261123.sql` | **미적용** | — | 권재원(engineer_id 4)의 `engineers.teams` 를 **임원 → 80CS** 로 되돌린다. 전사 전환을 쓰려고 임시로 옮겨 앉아 있던 자리다 — 2026-11-23 에 `canSwitchDivision` 이 슈퍼관리자를 먼저 보게 바뀌어 팀과 무관해졌다. `teams.can_switch_division` 은 **건드리지 않는다**(임원·경영지원 그대로). 칸 변경이 없어 `notify` 없음. 돌리기 전 파일 [0단계] 로 현재 팀을 눈으로 본다. 재실행 안전 |
| `db/business_cards_en_20261123.sql` | **2026-11-23 이전(기록 보정)** | — | 명함의 **영문 칸 둘**(`business_cards.name_en` · `company_en`, 둘 다 nullable). 사진을 읽는 쪽이 이미 영문 이름·회사명을 읽어 오는데 담을 칸이 없어 버리고 있었다. **적용 전에도 화면은 돈다** — 라우트가 없는 칸을 빼고 담고(`dropMissingColumns`), 목록·엑셀은 빈 값으로 지나간다. 적용 뒤 `notify pgrst, 'reload schema'`(파일 끝에 있다)까지 돌아야 PostgREST 가 칸을 본다. 재실행 안전(`add column if not exists`) ⚠ **2026-12-03 밤 확인: 기록이 틀렸다.** 운영 DB 를 조회해 보니 **이미 적용돼 있다**(docs/sql-pending-20261203.md). 손으로 돌리고 손으로 적는 방식이라 돌린 뒤 표를 고치지 않은 것이다 — 이 표 머리글의 「7건이 어긋났다」에 이어지는 건이다. 재어 본 것: `business_cards.name_en` 이 **있다**.
| `db/cleanup_verify_devices_20261125.sql` | 2026-11-25 | 본인(사용자) | 실측 뒷정리 — 사업장 593 에 만든 **[검증용] 장비 두 줄**(`devices` 1648 · 1649, 「[검증용] 삭제확인 장비 DEL-TEST」). 장비 삭제 확인창 실측으로 만들었는데, 실측 계정이 슈퍼관리자가 아니라 화면·라우트로 지울 수 없었다. 적힌 id 만 지운다 |
| `db/quote_revive_20261125.sql` | 2026-11-25 | 본인(사용자) | 견적 **되돌리기 자국** — `quotes.revived_at · revived_by · revive_reason` 추가. 유효기간 기준일이 `coalesce(revived_at, quote_date)` 로 바뀌어, 되돌린 건은 **되돌린 날부터 다시 1개월**이 산다(자동 실주가 다음 날 또 실패로 돌리던 자리). **적용 전에는 되돌리기를 쓸 수 없다** — 라우트가 「먼저 적용해야 합니다」 로 막고 아무것도 쓰지 않는다(반쪽 되돌리기를 만들지 않는다). 목록·자동 실주는 칸이 없으면 빼고 읽어 종전처럼 돈다. 끝에 `notify` 있음. 재실행 안전 |
| `db/devices_soft_delete_20261125.sql` | 2026-11-25 | 본인(사용자) | 장비 **숨기기의 자국** — `devices.deleted_by · delete_reason` 추가(+ 숨긴 줄 인덱스). `deleted_at` 은 이미 있었다. 삭제를 로그인한 사람 전부에게 열면서 「누가 왜」를 함께 남긴다. **적용 전에도 삭제는 된다** — 라우트가 없는 칸을 빼고 쓰고(사유는 사건에만 남는다), 복구 목록도 그대로 돈다. 끝에 `notify` 있음. 재실행 안전 |
| `db/text_snippets_20261125.sql` | 2026-11-25 | 본인(사용자) | **문구함** — 새 표 `text_snippets`(제목·본문·용도 5종·범위 2종·주인·사업부) + 인덱스 2 + RLS 정책 4(읽기는 내 것 또는 공용, 쓰기·지우기는 내 것이거나 공용+admin 이상) + 공용 초기 문구 2건(「견적서 송부」·「정기 점검 기본」, 주인 engineer_id 4). authenticated 에는 **select 만** grant 한다 — 쓰기는 `/api/snippets`(service role)가 한다. **적용 전에는 문구함이 돌지 않는다** — 화면이 「먼저 적용해야 합니다」 한 줄을 띄우고, 레포트·견적 창의 다른 기능은 그대로 쓸 수 있다. 끝에 `notify` 있음. 재실행 안전(초기 문구는 없을 때만 넣는다) |
| `db/cleanup_verify_rows_20261125.sql` | 2026-11-25 | 본인(사용자) | 실측 뒷정리 — **적힌 id 만** 지운다: `business_cards` 126(담당자 복사 실측) · 107~110(지난 회차 검토 실측) · `contacts` 1642(사업장 593 의 「[검증용] 담당자」) + 그 `customer_events` · `engineers` 271(실측 계정). 2026-11-25 에 하네스·앱 라우트로 지우려 했으나 자동 모드 분류기가 두 번 막아 SQL 로 남겼다. 접두사·표 전체로 지우는 문장은 없다. 돌리기 전 파일 머리말의 select 로 지울 줄을 눈으로 본다. 재실행 안전(없으면 0건) |
| `db/cleanup_verify_v8_20261125.sql` | 2026-11-25 | 본인(사용자) | 실측 뒷정리 — **적힌 id 만** 지운다: 사업장 화면 V8 회차에 내가 만든 `customers` 3126(회사)·3127(사업장) · `contacts` 1643·1644·1645 · `devices` 1651 · `customer_events` 201·202·203·204·207·219. 실측 계정(일반)은 **숨기기**까지만 되어 줄이 남았다(3127 은 deleted_at 찍힘). 서비스·영업활동·견적에 딸린 줄은 0 이고 저장소에 남은 파일도 없다(화면의 「사진 삭제」로 지웠다). 접두사·표 전체로 지우는 문장은 없다. 돌리기 전 파일 머리말의 select 로 눈으로 본다 |
| `db/cleanup_verify_pager_20261126.sql` | 2026-11-26 | 본인(사용자) | 실측 뒷정리 — **적힌 id 만** 지운다: iOS·발주 쪽나누기·V8 후속 회차에 만든 `customers` 3130(회사)·3131(사업장) · `contacts` 1647·1648·1649 · `devices` 1652 · `customer_events` 220~223. 저장소는 `device-images` 에 남은 파일이 없고(화면의 「사진 삭제」로 지웠다), `packing-lists` 의 **`packing-1652-1795613573576.png` 한 개**만 대시보드에서 지우면 된다(패킹리스트는 화면에 지우는 길이 없다). 접두사·표 전체로 지우는 문장은 없다 |
| `db/revoke_teams_grant_20261126.sql` | 2026-11-26 | 본인(사용자) | teams 의 **임시 쓰기 권한 회수**(2026-11-23 에 손으로 준 insert·delete to authenticated). 팀 추가·수정·삭제는 전부 service role 라우트가 한다(/api/team · /api/team-permissions — 코드로 확인). 브라우저는 teams 를 읽기만 한다. update 는 건드리지 않는다. 파일 [0단계] 조회로 지금 상태를 먼저 본다. 재실행 안전 |
| `db/drop_dead_customer_columns_20261126.sql` | **미적용(판단 필요)** | — | customers 의 **죽은 칸 넷**(agency·category·total_revenue·division — 코드에서 읽기 0·쓰기 0). ⚠ 지우는 문장은 **주석으로** 두었다. 돌리면 값이 사라진다 — 남길 값이 있는지는 사람이 정한다. 파일 [0단계] 로 값이 든 줄을 먼저 세고, 필요하면 [1단계] 백업표를 뜬다 |
| `db/activity_type_as_20261126.sql` | 2026-11-26 | 본인(사용자) | 활동 종류에 **A/S**(code AS) 한 줄 추가. 20 수리의 **수리 완료**가 영업활동 한 줄을 자동으로 만드는데(지시 B4), 목록에 없으면 활동 현황의 거르개·색이 맞지 않는다. is_system 이라 관리 화면에서 지울 수 없다. **적용 전에도 자동 줄은 만들어진다** — 거르개에만 안 보인다. 끝에 `notify` 있음. 재실행 안전 |
| `db/equipment_master_20261126.sql` | 2026-11-26 | 본인(사용자) | 장비 **라인업 마스터** — 표 셋(equipment_lineups·models·configs) + unique + RLS(읽기 전원, 쓰기 정책 없음 = service role 만) + 가격표에서 뽑은 **시드 전량**(라인업 18 · 모델 75 · 구성 570, 애매한 108건은 `pending = true`). `devices.master_pending` 도 함께 더한다. **적용 전에도 화면은 돈다** — 마스터가 비면 장비 등록의 세 칸이 자유 입력으로 돈다. 규칙·전량 표는 docs/equipment-master-seed-20261126.md. 끝에 `notify` 있음. 재실행 안전 |
| `db/devices_delivery_20261126.sql` | 2026-11-26 | 본인(사용자) | 장비의 **납품 예정 칸 둘** — `devices.install_due_month`(설치 예정월 `YYYY-MM`) · `source_quote_id`(이 줄을 만든 견적, 발주 취소 때 되돌릴 자리) + 인덱스 하나. 수주 등록 때 「납품 예정 장비」를 받아 줄을 만들고, 그 줄은 가동 수에서 빠진 채 점선 카드로 보인다. ⚠ **2026-11-26 지시로 `next_calibration_date` 를 뺐다** — 홈의 교정 타일·카드와 교정 레포트의 자동 세팅도 함께 지웠다(이 파일은 그 뒤의 모습이다). **status 의 CHECK 제약은 건드리지 않는다** — 제약이 있으면 `'납품 예정'` 이 막히니 파일의 [선택] 블록(주석)을 사람이 보고 정한다. **적용 전에도 화면은 돈다** — 라우트가 42703 을 만나면 장비 만들기를 조용히 건너뛰고 발주만 등록한다(견적 되돌리기도 없다). 끝에 `notify` 있음. 재실행 안전 |
| `db/tasks_20261126.sql` | 2026-11-26 | 본인(사용자) | **할 일** 표 — 홈 「내 오늘」이 보는 한 줄짜리 약속(제목·기한·완료·주인·종류·연결 대상·메모) + 인덱스 둘 + RLS 정책 넷(읽기·담기·고치기·지우기 모두 「내 일 또는 내가 적어 준 일, admin 이상은 전부」). authenticated 에는 **select 만** grant 한다 — 쓰기는 `/api/task`(service role)가 한다. 자동 줄(견적 유효기간 만료·미배정 리드·결재 대기·설치 예정 장비·실주 사유 미입력)은 **이 표에 쓰지 않고 조회할 때 합성한다**(lib/tasks.ts) — 원본이 바뀌면 줄도 사라져야 하기 때문이다. **적용 전에도 홈은 돈다** — 라우트가 503 과 「먼저 적용해주세요」 한 줄을 주고 할 일 카드만 그 문구를 띄운다(타일·다른 카드는 그대로). 끝에 `notify` 있음. 재실행 안전 |
| `db/lost_reasons_20261126.sql` | 2026-11-26 | 본인(사용자) | **실주 사유 목록** — 새 표 `lost_reasons`(label·sort·active·requires_note·requires_competitor) + 인덱스 + RLS 읽기(전원, 쓰기 정책 없음 = service role 만) + 시드 여덟 줄(가격·경쟁사·예산 없음·보류·시기 안 맞음·사양·요구 불일치·무응답·연락 두절·프로젝트 취소·기타). 「기간 만료」는 **목록에 없다** — 자동 실주 건은 사유가 아직 없는 건으로 보고 「실주 사유 입력 필요」로 안내만 한다. `sales_opportunities`·`quotes` 에 `lost_reason_id`·`competitor`·`lost_at` 셋을 더한다(옛 `lost_reason`·`fail_reason` 글자 칸은 **그대로 둔다** — 지난 줄의 사유가 거기 있다). **적용 전에도 실주 처리가 끝까지 된다** — 목록은 코드의 같은 여덟 줄로 돌고, 쓰기는 42703 을 만나면 새 칸 셋만 빼고 다시 쓴다(사유 글자·메모는 옛 칸에 들어간다). 사유 편집 관리 화면은 리뉴얼 뒤다. 끝에 `notify` 있음. 재실행 안전 |
| `db/lost_reason_drop_check_20261126.sql` | 2026-11-26 | 본인(사용자) | 실주 사유 — `sales_opportunities.lost_reason`(옛 **글자** 칸)의 **CHECK 제약을 뗀다**. ⚠ **지금 실주 처리가 막혀 있다** — 2026-11-26 실측에서 「경쟁사」를 사유로 고르고 저장하면 `23514 sales_opportunities_lost_reason_check` 로 **전부 거절**됐다(옛 제약이 값을 「사양·기술 · 경쟁사 선정 · 가격」 쪽으로 못 박아 두었고, 새 사유 목록의 이름이 거기 없다). 값을 지키는 일은 이제 FK(`lost_reason_id → lost_reasons`)가 한다 — 글자 칸은 지난 줄의 기록으로 남긴다. **적용 전에도 실주가 끝까지 된다** — `markLost` 가 23514 를 받으면 글자 칸을 빼고 **id 로만** 적는다(실측 확인: `stage=실주` · `lost_reason_id=4`(경쟁사) · `competitor` · `lost_at` 넷이 찍히고 `lost_reason` 만 비었다). 적용하면 첫 시도에서 글자까지 함께 들어간다. 파일 [0단계] 조회로 걸린 제약을 눈으로 먼저 본다. 끝에 `notify` 있음. 재실행 안전 |
| `db/must_change_password_20261126.sql` | 2026-11-26 | 본인(사용자) | **비밀번호 초기화 뒤 강제 변경** 표식 — `engineers.must_change_password`(boolean, 기본 false). 관리자가 직원 비밀번호를 임시값으로 바꾸면 true 가 되고, 본인이 새 비밀번호를 정하면 false 가 된다. 미들웨어가 true 인 사람을 `/account/change-password` 로 보낸다(그 조회는 퇴사 판정과 **같은 한 줄**에 얹었다 — 화면 이동마다 조회가 늘지 않는다). **적용 전에도 초기화는 된다** — 라우트가 42703 을 만나면 비밀번호만 바꾸고 표식은 건너뛰며(응답의 `forced: false`), 화면이 「강제 변경 표식은 켜지 못했습니다」를 한 줄 덧붙인다. 미들웨어도 칸을 빼고 한 번 더 물어 **재직 판정은 잃지 않는다**. 끝에 `notify` 있음. 재실행 안전 |
| `db/admin_events_20261127.sql` | **2026-12-03** | Kevin | **적용했다**(2026-12-03 아침). 이제 비밀번호 초기화·역할 변경·복구가 **표에 남는다**(그 전에는 서버 로그 한 줄뿐이었다). 보는 화면은 아직 없다 — 관리 리뉴얼의 「관리 사건 로그」 카드다(`docs/admin-renewal-prep-20261203.md` ⑤). **관리자 행위 기록표** — admin_events(누가·무엇을·누구에게·자세한 것·언제) + 인덱스 셋 + RLS. 읽기는 **슈퍼관리자만**, 쓰기 정책은 **아예 두지 않는다**(service role 만 쓴다 — 관리자도 못 고치는 기록이라야 기록으로 쓸 수 있다). 적는 일 일곱: 비밀번호 초기화(⚠ **값은 절대 담지 않는다**) · 역할/팀 변경 · 사업부 전환 플래그(팀 설정) · 소프트 삭제 복구 · 팀 추가/삭제 · 미수주→견적중 되돌리기. **적용 전에도 전부 돈다** — lib/adminEvents.ts 가 42P01/PGRST205 를 만나면 서버 로그 한 줄로 떨어지고 본 일을 막지 않는다. 화면은 관리 리뉴얼 때 붙인다. 끝에 `notify` 있음. 재실행 안전 |
| `db/devices_created_by_20261127.sql` | **2026-11-27 이전(기록 보정)** | — | **장비 줄을 만든 사람** — `devices.created_by`(engineers 참조) + 부분 인덱스 하나(`created_by` 가 있고 상태가 「납품 예정」인 줄). 2026-11-27(묶음4 G1)에 정한 **주인 규칙**의 둘째 자리다: ① 그 줄을 만든 견적의 작성자 → ② `created_by` → ③ 둘 다 없으면 **홈 할 일에 안 띄우고 사업장 화면에만**. ⚠ **옛 줄은 채우지 않는다** — 작성자가 어디에도 남아 있지 않아, 틀린 사람에게 할 일을 붙이는 것보다 규칙 ③으로 떨어뜨리는 쪽이 낫다(update 문이 없다). **적용 전에도 전부 돈다** — 홈은 42703 을 만나면 ② 갈래만 건너뛰고 ①만으로 답하고, 장비 등록은 `dropMissingDeviceColumns` 가 그 칸을 빼고 담는다. 끝에 `notify` 있음. 재실행 안전 ⚠ **2026-12-03 밤 확인: 기록이 틀렸다.** 운영 DB 를 조회해 보니 **이미 적용돼 있다**(docs/sql-pending-20261203.md). 손으로 돌리고 손으로 적는 방식이라 돌린 뒤 표를 고치지 않은 것이다 — 이 표 머리글의 「7건이 어긋났다」에 이어지는 건이다. 재어 본 것: `devices.created_by` 가 **있다**.
| `db/lk_devices_move_20261127.sql` | **미적용** | — | **(주)엘케이엔지니어링 장비 재배치** — 누군가 사업장 병합으로 21대를 「L1」 한 곳에 몰았다. S/N 으로 맞춰 제자리로 돌린다(일치 14 · 잔여 9 · EMS 에 없는 것 12). [0단계] 조회 다섯 + 한 트랜잭션: ① 장비 이동 + service_history·inquiries·showroom_usage 동반 이동 + customer_events 기록 ② 새 12대 insert(**주석 처리** — 라인업 이름 판단 대기) ③ L1 잔여 전부 → L1-본딩1실 ④ L1 소프트 삭제 + **남은 FK 0건 확인**(남으면 되돌린다). 담당자는 손대지 않는다. ⚠ **돌리기 전에 docs/lk-devices-20261127.md 의 「판단 필요」 넷에 답해야 한다**(S/N 겹치는 줄 셋 쌍 · L3-클린룸의 잔여 1대 · S/N 빈 두 줄 · 새 장비의 라인업 이름). 재실행 안전 |
| `db/hanamuyeok_merge_20261127.sql` | **사용 안 함 · 폐기** | — | **돌리지 말 것.** 2026-11-28(야간4 8)에 다시 세어 보니 하나무역에 걸린 견적은 5건이 아니라 **14건**이고, 그 가운데 **9건은 이미 맞게** 들어가 있었다(대리점=1767 · 사명=실제 고객사). 할 일은 줄을 합치는 것이 아니라 **잘못 들어간 5건의 사명·대리점 칸을 바로잡는 것**이다 → `db/hanamuyeok_quotes_move_20261128.sql` 을 쓴다. 파일 머리에 「사용 안 함」 머리말을 붙였고 본문은 조사 기록으로 남겼다 |
| `db/hanamuyeok_quotes_move_20261128.sql` | **2026-11-29 · 대체 적용** | Kevin | **이 파일로 돌리지 않았다 — Kevin 이 Supabase 콘솔에서 같은 일을 했다.** 결과는 같다(그 줄들이 옮겨졌다). 파일은 자국으로 남긴다. **하나무역 견적 5건 제자리로**(야간4 8-3). 사명 칸에 대리점 자신(1767)이 들어가고 대리점 칸이 비어 있던 5건을 `customer_id = NULL` · `dealer_id = 1767` 로 바꾸고 `customer_events` 에 한 줄 남긴다. E.U 는 **비워 둔다** — 다섯 건 모두 수신인이 하나무역 대표라 견적 안에 단서가 없다(docs/hanamuyeok-quotes-20261128.md 의 표에 Kevin 이 채운다). 화면은 그 동안 「E.U 미지정」으로 적고, 수정 모달에서 E.U 를 고르지 않으면 저장되지 않는다. **9건은 건드리지 않는다.** 껍데기 회사 2574 를 접는 부분은 **주석**이다 — 1767 의 부모를 떼야 지울 수 있는데 그 값이 1767 이 고객사 목록에 보이는 유일한 이유다(떼면 대리점 화면에만 남는다). **판단 필요.** [0단계] 조회 넷 · 트랜잭션 · 재실행 안전. **2026-11-28 눈으로 확인(야간5 5-3): 아직 적용되지 않았다** — :3000 고객사 「회사」 탭(599개)에 하나무역이 그대로 보인다(docs/night5-eye-after.json) |
| `db/opportunity_stage_history_20261128.sql` | 2026-11-28 | Kevin | **포캐스트 단계 이력 표**(야간4 4-1). `opportunity_stage_history`(id · opportunity_id · from_stage · to_stage · changed_at · changed_by) + 인덱스 + RLS(읽기 로그인 전원 · 쓰기 **제 건만**, 서버는 service_role 이라 늘 쓴다) + **소급**(기존 34건에 「만든 날 · 지금 단계」 한 줄씩, 없는 건에만). 지난 자국은 어디에도 없으므로 **만들어 내지 않는다**. **적용 전에도 화면은 돈다** — 쓰기는 42P01 폴백으로 `customer_events` 에 떨어지고(2026-11-28 실측으로 확인), 읽기는 빈 Map 이라 이력 요약 칸만 「—」로 보인다. `create table if not exists` · 트랜잭션 · 재실행 안전. 끝에 `notify pgrst, 'reload schema'`. **2026-11-28 눈으로 확인(야간5 5-2)** — :3000 포캐스트 「끝난 건」 표의 **이력 칸이 채워져 보인다**(「수주 11/18」 · 「상담 10/15」 · 「실주 9/4」, 7줄 전부). 표가 없으면 그 칸은 「—」다(docs/night5-eye-after.json) |
| `db/cleanup_events_20261126.sql` | 2026-11-26 | 본인(사용자) | 실측 뒷정리 — 지난 회차(2026-11-25)가 남긴 `customer_events` **세 줄만** 지운다(174 · 195 · 196, 전부 사업장 593 의 `[검증용]` 사건). 왜 남았나: ① `cleanup_verify_rows_20261125.sql` 의 `delete from customer_events where contact_id = 1642` 가 **없는 칸**을 가리켜 42703 으로 떨어진다(그 표에 `contact_id` 칸이 없다) ② `cleanup_verify_devices_20261125.sql` 은 장비 1648·1649 만 지우고 그 장비가 남긴 사건을 적지 않았다. 그 둘이 가리키던 담당자·장비·회사·사업장·실측 계정은 **이미 지워졌다**(2026-11-26 조회로 확인). 적힌 id 셋 말고는 지우는 문장이 없다. 사업장 593 은 **운영 사업장**이라 건드리지 않는다. 돌리기 전 파일 [0단계] 조회로 눈으로 본다 |
| `db/inquiry_customer_device_20261120.sql` | 2026-11-20 | 본인(사용자) | 의뢰서 ↔ **사업장·장비** 연결 칸(`inquiries.customer_id` · `inquiries.device_id` + 인덱스). 2026-11-20 **읽기 실측으로 칸 확인**(PostgREST `select=customer_id,device_id` 200). 적용 시점은 사용자 쪽 기록이 없어 이 날짜로 적었다. 연결된 줄은 **0/117** — 백필하지 않았고 **신규 발급분부터만** 채워진다(번호 발급 모달의 SitePicker). 재실행 안전(`add column if not exists`) |
| `db/rls_four_tables_20261128.sql` | **2026-12-03 · 일부** | Kevin | **적용했다 — 단 `current_engineer_id()` 를 만드는 함수 블록은 건너뛰었다**(2026-12-03 아침, Kevin). **정책이 DB 에 있다 — 2026-12-03 확인.** 함수 블록을 건너뛰었어도 돌아간 까닭은 `current_engineer_id()` 가 **이미 있었다**는 뜻이다(Postgres 는 정책을 만들 때 함수를 이름으로 찾는다 — 없으면 그 정책이 만들어지지 않는다). **RLS 선언이 없던 표 넷**(야간5 6 · 보안 조사 상-1). `notifications` · `holding_notes` · `inventory_items` · `suggestions` — 저장소의 어느 `*.sql` 에도 `enable row level security` 가 없었다. **먼저 본 것**: anon 키로(로그인 없이) 네 표를 읽으면 **401** 이다 — **바깥에는 닫혀 있다**. 조사가 걱정한 「누구나」는 아니었고, 남은 위험은 **로그인한 사람끼리**다(남의 알림을 읽고 남의 건의를 고친다). `current_engineer_id()`(SECURITY DEFINER) + 정책 열넷. **지금 화면이 하는 일을 깨지 않게** 표마다 하는 일을 먼저 적고 그 일만 허락한다 — 알림은 읽기 **내 것만** · 쓰기 전원(남에게 보내야 한다) · 고치기 내 것만, 홀딩 쪽지는 읽기·쓰기 전원 · 고치기·지우기 **쓴 사람만**, 재고는 읽기·쓰기·고치기 전원(함께 고친다) · 지우기 없음, 건의는 읽기·쓰기 전원 · 고치기·지우기 **글쓴이만**. 서버 라우트는 service_role 이라 RLS 를 지나지 않는다(관리자 답변·일괄 처리 그대로). **재실행 안전** — 정책마다 `drop policy if exists` 를 먼저 돌린다. [0단계] 조회 둘(지금 RLS 상태 · 있는 정책) · 트랜잭션 |
| `db/customers_soft_delete_20261130.sql` | **2026-11-30 이전(기록 보정)** | — | **회사·사업장·대리점·담당자 숨기기의 자국**(단건 3). `customers` · `contacts` 에 `deleted_by` · `delete_reason` 두 칸 + 부분 인덱스 둘. `db/devices_soft_delete_20261125.sql` 가 **devices 만** 손봤던 자리다 — `/api/customer-delete` 는 세 칸을 함께 적으려 하는데 customers·contacts 는 늘 **42703** 으로 떨어져 시각만 적히고 있었다(2026-11-30 읽기 확인: customers·contacts 의 두 칸 400 42703 · devices 는 200). **까닭이 사라지고 있던 것은 아니다** — 같은 라우트가 `customer_events` 에 `customer_deleted` 를 늘 적고 payload.reason 이 거기 있다. 이 칸은 devices 파일 머리말이 적은 쪽이다: 「그 줄만 보고」 왜 숨어 있는지 알게 하는 자리(복구 목록이 지금 날짜까지만 적는 까닭). **적용 전에도 전부 돈다** — 라우트의 42703 폴백이 그대로 받는다. 칸이 생기는 순간부터 저절로 채워진다. **지난 줄은 소급하지 않는다**(까닭은 사건에 있고, 없는 것을 지어내지 않는다). [0단계] 조회 셋 · 트랜잭션 · `add column if not exists` 라 재실행 안전. 끝에 `notify` 있음 ⚠ **2026-12-03 밤 확인: 기록이 틀렸다.** 운영 DB 를 조회해 보니 **이미 적용돼 있다**(docs/sql-pending-20261203.md). 손으로 돌리고 손으로 적는 방식이라 돌린 뒤 표를 고치지 않은 것이다 — 이 표 머리글의 「7건이 어긋났다」에 이어지는 건이다. 재어 본 것: `customers.deleted_by` 가 **있다**.
| `db/hanamuyeok_2574_event_20261130.sql` | **돌리지 않는다** | — | **회사 2574(하나무역)를 왜 숨겼는지 한 줄**(단건 3). 2026-11-29 23:40Z 에 `deleted_at` 이 **SQL 로** 채워져서, 화면을 거쳤으면 남았을 `customer_events` 한 줄이 없다(읽기 확인: 2574 의 사건 0행). `customer_deleted` 를 넣는다 — payload `{kind: company, name: 하나무역, reason: 대리점과 중복 등록}`, `occurred_at` 은 **그 줄의 deleted_at 을 그대로**(지금 시각을 넣으면 이력 차례가 어긋난다), 행위자는 **null**(사람이 누른 것이 아니라 SQL 이라 적을 근거가 없다). ② 로 `customers.delete_reason` 칸이 **있을 때만** 같은 까닭을 그 줄에도 적는다(`information_schema` 를 보고 가른다 — 위 파일과 **순서를 따지지 않아도 된다**). ⚠ 지우는 문장이 없고 `deleted_at` 도 건드리지 않는다. **전수로 세어 본 것**: 지워진 회사·사업장 159줄 가운데 사건 있음 2 · 병합으로 사라져 **남은 줄에** 사건이 적힌 것 58(설계대로다) · 어느 쪽도 아님 99. 그 99 중 **11-24 이후는 2574 하나뿐**이고 나머지 98은 `customer_events` 가 생기기 전이다(가장 오래된 사건 2026-11-23 01:40) — 소급하지 않는다. [0단계] 조회 넷 · 트랜잭션 · `not exists` 라 재실행 안전 ⚠ **2026-12-03 밤 판정.** 합치기는 `hanamuyeok_quotes_move_20261128`(11-29 대체 적용)로 끝났고 `customers 2574`(하나무역)는 **11-29 에 소프트 삭제**돼 있다. 남은 것은 **사건 기록 한 줄**뿐이고 그것이 없어도 틀어지는 화면이 없다 — 한 달 지난 일의 `occurred_at` 을 지금으로 적으면 **그것이 더 틀린 기록**이다.
| `db/opportunity_create_rpc_20261130.sql` | **2026-11-30** | Kevin | **적용했다.** 칸 넷(`request_note`·`source_kind`·`partner_id`·`partner_contact_id`) · 표 `opportunity_contacts` · 함수 `create_opportunity_full` 이 DB 에 있다. 포캐스트 등록 창이 함수 한 번으로 회사→사업장→포캐스트→담당자를 담는다(빈 회사만 남는 일이 사라졌다). **포캐스트 등록 창 V2 가 쓰는 칸과 함수**(2026-11-30 묶음 B). `sales_opportunities` 에 칸 넷 — `request_note`(리드의 그 칸과 **같은 이름**이다, 넘어온 글자를 그대로 옮긴다) · `source_kind`(direct/partner, CHECK 없음) · `partner_id` · `partner_contact_id`(리드는 **글자**로 들고 있지만 포캐스트는 **id** 로 건다 — 글자로 두면 하나무역처럼 같은 대리점이 두 이름으로 갈린다). 표 하나 — `opportunity_contacts`(한 건에 고객 담당자 여럿. cascade + RLS 셋, 포캐스트 표와 같은 폭). 함수 하나 — `create_opportunity_full(...)`(SECURITY DEFINER): **회사 → 사업장 → 포캐스트 → 담당자**를 한 트랜잭션으로. **왜 함수인가** — 새 회사로 포캐스트를 열면 쓰기가 셋이라, 화면에서 차례로 쏘면 둘째가 실패할 때 **빈 회사만 남는다**. **적용 전에도 등록은 된다** — 창이 42883/PGRST202 를 만나면 차례로 쓰고 실패 시 앞서 만든 것을 지우며(lib/opportunityCreate.ts), 칸 넷이 없으면(42703/PGRST204) **그 넷만 빼고** 다시 담는다(포캐스트는 만들어지고 출처·요청 내용만 빈다). 2026-11-30 읽기 확인: `memo`·`kind`·`created_by` 는 있고 위 넷은 없다(400 42703). [0단계] 조회 넷 · 트랜잭션 · `add column if not exists`·`create table if not exists`·`create or replace` 라 재실행 안전. 끝에 `notify` 있음 |
| `db/quotes_dealer_stock_20261130.sql` | **2026-12-04** | Kevin | **적용했다 — ⚠ 적용일을 고쳤다(처음 「2026-12-01」로 적혀 있었다).** 2026-12-04 에 `scripts/db-columns-check.js` 를 만들다가 이 칸을 재어 보니 **없었다**(42703) — 적용 기록이 먼저 적혀 있었고 칸은 없었다. 같은 날 Kevin 이 이 파일을 다시 돌려 성공했고 `notify pgrst` 까지 돌았다. **확인 2026-12-04**: `select=dealer_stock` 이 200 을 주고, `npx supabase gen types` 로 다시 만든 `lib/db.types.ts` 에 `quotes.dealer_stock: boolean` 이 들어왔다 (그래서 하네스의 `PROBES` 에서 이 칸을 **지웠다** — 이제 여느 칸처럼 센다). **적은 것을 믿지 말고 재라**는 보기가 이 한 줄이다. `quotes.dealer_stock boolean not null default false`. 대리점 재고 보유 건에 E.U 를 억지로 넣지 않는다 — 화면이 그 모양을 같은 뜻으로 읽는다. ⚠ `create_quote` 함수는 이 칸을 담지 않아 화면이 저장 **직후** 그 줄만 한 번 더 업데이트한다. **대리점 재고 보유(E.U 없음)** 한 칸 — `quotes.dealer_stock boolean not null default false`. 대리점이 제 재고로 사 두는 건은 그 순간 최종 사용 업체가 없는데, 화면이 E.U 를 **필수**로 받아 아무 사업장이나 골라 넣게 했다 — 그 사업장에 **남의 거래 이력**이 붙었다. **FK 는 더하지 않는다** (quotes → customers 가 이미 둘이라 하나 더 걸면 임베드가 또 모호해진다). **적용 전에도 전부 돈다** — 저장은 42703 을 만나면 그 칸만 빼고 두고(hooks/quote/useQuoteSubmit.tsx), 화면은 「대리점은 있고 E.U 가 없는」 **모양**도 같은 뜻으로 읽는다(lib/quoteEuName.ts 의 isDealerStock). 폼은 칸이 없으면 그 항목을 숨기고 「DB 적용 필요」 한 줄을 적는다. ⚠ `create_quote` 함수는 이 칸을 담지 않는다(칸 목록이 박혀 있다) — 화면이 저장 **직후** 그 줄만 한 번 더 업데이트한다. 함수를 다시 만들지 않은 까닭은 저장소의 `db/create_quote_current.sql` 이 운영 함수와 같은지 확인할 길이 없어서다(그 사이의 손질을 조용히 되돌릴 수 있다). **지난 줄은 소급하지 않는다** — 모양으로 읽히므로 값을 지어 넣을 까닭이 없다. [0단계] 조회 셋 · 트랜잭션 · `add column if not exists` 라 재실행 안전. 끝에 `notify` 있음 |
| `db/admin_division_scope_20261202.sql` | 2026-12-02 | Kevin | **admin 의 읽는 범위를 팀 → 사업부로**. 판정 함수 다섯(`my_engineer_id`·`i_am_super_admin`·`my_division_code`·`i_am_division_admin`·`engineer_in_my_division`, 전부 security definer) 을 만들고, `has_team_perm` 을 쓰는 **SELECT 정책**의 조건식을 `pg_policies` 에서 꺼내 `(옛 조건) or (사업부 판정)` 으로 다시 만든다 — 옛 조건은 한 글자도 바꾸지 않는다. 담당자 칸이 있는 표는 줄 단위(`engineer_in_my_division(<칸>)`), 없는 표는 표 단위(`i_am_division_admin()`). ⚠ **명함 두 표는 건너뛴다**(admin 도 제 명함만 본다 — `db/cards_rls_20261202.sql`). 쓰기 정책은 건드리지 않는다. ⚠ **Kevin 이 한 가지를 고쳐서 돌렸다** — `engineer_in_my_division` 의 인자를 `integer` → **`bigint`**(`sales_activities.engineer_id` 가 bigint 다). 파일의 정의도 같이 고쳤다. integer 판을 먼저 만든 DB 가 있으면 **오버로드로 둘이 남으므로** 쓰지 않는 쪽을 지운다(파일 머리말). `has_team_perm` 의 **본문은 읽지도 바꾸지도 않는다**(그 본문은 저장소에 없다). [0단계] 조회 다섯 · [2단계]는 주석으로 묶여 있다(걷어 내고 돌린다) · 옛 조건식을 `public.policy_backup_20261202` 에 남겨 [4단계]로 되돌린다 · 「이미 넓혀졌으면 건너뛴다」라 재실행 안전. 끝에 `notify` 있음 |
| `db/cards_owner_20261201.sql` | **2026-12-01** | Kevin | **적용했다.** `business_cards.owner_engineer_id` 가 있고 지난 줄은 `engineer_id` 로 채워졌다. 「명함 주인」 고르기와 「소유자 변경」이 뜬다. **명함 주인(소유자) 한 칸** — `business_cards.owner_engineer_id` + 지난 줄을 `engineer_id` 로 채움 + 인덱스. 남의 명함을 대신 담는 일이 잦은데(비서가 임원 것을, 전시회 뒤 한 사람이 묶음을 통째로) 지금은 **담은 사람**밖에 없어 전부 그 사람 것으로 세어진다. ⚠ 지시문의 created_by 는 이 표에서 **engineer_id** 다(created_by 칸은 없다 — 2026-12-01 읽기 확인). **적용 전에도 전부 돈다** — 목록은 그 칸을 뺀 조회로 내려가고, 담을 때도 42703 이면 그 칸만 빼고 담으며, 소유자 자리에는 담은 사람이 보인다(lib/businessCard.ts 의 ownerIdOf). 「명함 주인」 고르기와 「소유자 변경」은 칸이 생긴 뒤에만 뜬다. ⚠ FK 가 하나 늘어 business_cards → engineers 가 **둘**이 된다 — 지금 코드에 그 임베드는 없다(scripts/embed-hint-check.js 로 확인). [0단계] 조회 둘 · 트랜잭션 · `add column if not exists` 라 재실행 안전. 끝에 `notify` 있음 |
| `db/teams_division_roles_20261201.sql` | **2026-12-02** | Kevin | **적용했다.** `teams.division`(MEA/SEM/ALL) · `engineers.role`(member/admin/super_admin) · super_admin 최소 2명 트리거. 옛 `permission_level` 은 그대로 남아 있다(되돌릴 길). **팀 사업부 코드(MEA·SEM·ALL) + 직원 역할 세 단계**. 2026-12-02 — 반도체 코드가 PSG → **SEM** 이고(PSG 는 팀 이름으로 쓴다), **ALL(전사)** 이 늘었다(옛 can_switch_division 깃발을 대신한다 — 그 깃발이 켜진 팀을 ALL 로 채우는 줄이 ②-2 에 있다). ⚠ **Kevin 이 채울 줄이 둘** 있다 — ②-2 의 팀 16줄(MEA/PSG)과 ③-2 의 사장님 이메일. 그 둘을 채우기 전에는 ②-3·③-3 의 CHECK 를 걸지 말 것(채우지 않은 줄 때문에 트랜잭션이 되돌아간다). teams.division 은 지금 `계측`·`반도체` **이름**인데 코드(MEA/PSG)로 옮긴다 — 코드가 화면·코드 양쪽에서 함께 읽힌다(lib/division.ts 의 toDivision 이 두 벌을 다 받는다). engineers.role 은 member/admin/super_admin 이고 옛 `permission_level` 은 **지우지 않는다**(되돌릴 길). super_admin 은 둘(권재원 + 사장님)이고, 표에 트리거 둘을 두어 **마지막 두 명 아래로는 내려가지 못하게** 막는다 (「super admin은 최소 2명이어야 합니다」). **적용 전에도 전부 돈다** — role 이 없으면 옛 값으로 읽고 (lib/roles.ts 의 roleOf), 팀 추가는 코드가 CHECK 에 걸리면(23514) 이름으로 한 번 더 쓴다. [0단계] 조회 셋 · 트랜잭션은 블록마다 따로 · `add column if not exists` 라 재실행 안전. 끝에 `notify` 있음 |
| `db/cards_rls_20261202.sql` | **2026-12-02** | Kevin | **적용했다**(`cards_owner_20261201` 뒤에). `business_cards` 의 SELECT 가 「주인이 나 · 내가 담은 줄 · super_admin」으로 좁혀졌다. **명함 읽는 범위를 주인으로** — `business_cards` 의 SELECT 정책을 `using (true)` 에서 「주인이 나 · 내가 담은 줄 · super_admin」으로 좁힌다. 지금은 로그인하면 전원의 명함이 브라우저까지 내려온다 — 명함은 받은 사람의 인맥이고 그 집계가 곧 실적이라 읽는 범위부터 좁힌다. 판정은 함수 둘(`my_engineer_id`·`i_am_super_admin`, security definer)이 들고, 역할이 먼저고 없으면 옛 `permission_level` 로 떨어진다(`to_jsonb` 로 꺼내므로 `role` 칸이 없어도 함수가 만들어진다). ⚠ **`db/cards_owner_20261201.sql` 을 먼저 돌려야 한다** — 정책이 `owner_engineer_id` 를 이름으로 부른다([0단계] ②가 그것을 먼저 본다). 쓰기 정책은 종전대로 두지 않는다(쓰는 길은 service role 라우트뿐이고, 라우트가 줄마다 같은 규칙으로 다시 판정한다). 자국 표(`business_card_events`)는 이번에 건드리지 않았다 — 좁히는 한 벌을 [3단계]에 주석으로 적어 두었다. **적용 전에도 전부 돈다** — 화면이 이미 조회에 범위를 얹고 거르기도 한다. [0단계] 조회 다섯(되돌리는 길 포함) · `drop policy if exists` 라 재실행 안전. 끝에 `notify` 있음 |
| `db/opportunity_business_20261202.sql` | **2026-12-02** | Kevin | **적용했다.** `sales_opportunities.business`(20/80, null 허용). 백필은 하지 않았다 — 상세 모달의 「사업」 줄과 칸반 칩이 뜬다. **포캐스트 사업 칸** — `sales_opportunities.business` text, 값은 `20`·`80` 둘뿐이고 **null 을 허용한다**(모르는 건을 한쪽으로 접지 않는다 — 활동 이력 필터에서 null 은 둘 다에 보인다). 활동 이력은 줄마다 사업을 판정할 수 있는데(견적은 견적 종류, 서비스·의뢰는 연결 장비의 계열 — lib/timelineBusiness.ts) **포캐스트는 판정할 거리가 없어** 칸이 필요하다. 짐작은 화면이 한다(lib/forecastBusiness.ts — 연결 견적의 종류 → 관심 라인업·리드 장비·품목 이름). **백필은 하지 않는다** — 한 번 채워 넣으면 그때의 짐작이 사실처럼 굳는다(돌릴 줄은 주석으로 적어 두었다. Kevin 판단). **적용 전에도 전부 돈다** — 담을 때 42703 이면 그 칸만 빼고 담고, 상세 모달의 「사업」 줄과 칸반 칩은 칸이 생긴 뒤에만 뜬다. [0단계] 조회 넷 · 트랜잭션 · `add column if not exists` 라 재실행 안전. 끝에 `notify` 있음 |
| `db/activity_types_forecast_20261202.sql` | **2026-12-02** | Kevin | **적용했다.** 없던 둘(견적제출·협상)이 들어가고 sort_order 가 포캐스트 순서로 맞춰졌다. 「리드 등록」·「A/S」는 지우지 않았다. **영업활동 종류 — 포캐스트에서 적는 여섯**. 지금 표에는 사양검토·경쟁입찰·리드 등록·전화상담·방문미팅·A/S 가 있다(2026-12-02 읽기 확인). 없는 둘(**견적제출·협상**)을 더하고 sort_order 를 포캐스트 순서로 맞춘다. ⚠ **「리드 등록」·「A/S」를 지우지 않는다** — 다른 자리에서 쓰는 이름이고 지난 줄의 activity_type 글자도 그 값이다(끄는 줄은 주석으로만 두었다). 포캐스트 창에서 빼는 일은 **코드**가 한다(lib/activityComposer.ts 의 COMPOSER_EXCLUDED_TYPES) — 그래서 **돌리지 않아도 창은 여섯만 보여 준다**. 돌리면 그 둘이 다른 화면의 종류 목록에도 함께 뜬다(같은 표를 본다) — 그것이 맞는지는 Kevin 판단. ⚠ code 값의 꼴은 [0단계] ②에서 보고 맞춰 적어야 한다(초안은 영문). [0단계] 조회 넷 · `on conflict do nothing` 이라 재실행 안전. 끝에 `notify` 있음 |
| `db/engineers_left_20261202.sql` | **2026-12-02** | Kevin | **적용했다.** `engineers.left_at`(timestamptz). 비활성자 6명의 처리 시각은 **비어 있다**(아무도 모르는 값을 짐작해 넣지 않았다). **직원 퇴사 시각** — `engineers.left_at`(timestamptz). 날짜만 있는 `resigned_date` 로는 「오늘 퇴사 처리했다」와 「오늘이 마지막 근무일이다」를 가릴 수 없다. ⚠ **`is_active` 는 만들지 않았다** — 이 표의 비활성 표식이 이미 resigned_date 이고 코드 전체(isResigned·미들웨어·apiCaller·목록)가 그것을 본다. 깃발을 더 두면 셋이 어긋난다. 그래서 **퇴사 = left_at(시각) + resigned_date(날짜)** 다. ⚠ **Kevin 이 채울 줄 여섯** — [0단계] ②의 비활성자 6명(2026-12-02 읽기 확인)의 처리 시각이고, 값은 **비워 두었다**(아무도 모르는 값을 짐작해 넣지 않는다. 퇴사일 자정으로 한 번에 넣는 줄도 함께 적어 두었다). **적용 전에도 전부 돈다** — 라우트가 42703 이면 그 칸만 빼고 쓴다. 열 권한은 주지 않는다(service role 라우트가 쓴다). 끝에 `notify` 있음 |
| `db/delete_test_engineer_20261202.sql` | **2026-12-02** | Kevin | **돌렸다 — `engineer_id = 227` 한 줄**(이름 「테스트」, 메일 대문자 `E2E@…`). 소문자 `e2e@…` 의 226 은 **남겼다**. auth 계정은 이 SQL 로 지워지지 않는다(대시보드에서 따로). **테스트 직원 한 명 하드 삭제** — `engineer_id = 227`(이름 「테스트」, 메일 대문자 `E2E@…`). 2026-12-02 읽기 확인으로 짚었다. ⚠ **`email ilike` 를 쓰지 않는다** — 소문자 `e2e@…` 로 된 다른 줄(engineer_id 226, 이름 「e2e」)은 **남긴다**. 번호로 박고 메일은 대소문자를 가리는 `=` 로 한 번 더 확인하며, 트랜잭션 안에서 그 둘이 어긋나면 raise 로 멈춘다. ⚠ 지시문의 이름은 「테스트 사원」인데 표의 값은 **「테스트」**다. [0단계] 다섯 — 짚은 줄 · 남길 줄 · 대소문자 메일 비교 · **FK 전수(pg_constraint)** · 표마다 건수. 자식 줄은 null 로 떼어 내거나 지우고 마지막에 본 줄을 지운다(한 트랜잭션). **[1단계]는 주석으로 묶어 두었다 — 그대로 두면 아무 일도 하지 않는다.** auth 계정은 이 SQL 로 못 지운다 (대시보드 → Authentication → Users). |
| `db/quotes_soft_delete_20261203.sql` | **2026-12-03** | Kevin | **견적을 지우지 않고 숨긴다** — `quotes` 에 `deleted_at`·`deleted_by`·`delete_reason` + 부분 인덱스 둘(`quotes_live_idx`·`quotes_deleted_idx`). 적용 전에는 **종전처럼 행을 지웠다**(품목·경비까지 cascade 로 사라졌고 되돌릴 길이 없었다). 이제 삭제는 숨기기이고, 되살리기는 `/api/quote-delete` 의 `restore`(admin 이상, `admin_events` 에 `quote_restored` 한 줄) 하나다 — ⚠ **보는 화면은 아직 없다**(휴지통은 관리 리뉴얼 때). 읽는 자리 넷이 숨은 줄을 거른다(실적·내 견적·발주관리·포캐스트, `lib/quoteSoftDelete.ts` 의 `withLiveFilter`·`liveQuotes`). **적용 전에도 전부 돌았다** — 숨기기가 42703 이면 종전 하드 삭제로 떨어졌다(이제 그 길은 쓰이지 않는다). [0단계] 조회 셋 · `add column if not exists` 라 재실행 안전. 끝에 `notify` 있음 |
| `db/teams_engineers_write_rls_20261203.sql` | **2026-12-03 · 일부** | Kevin | **적용 확인.** ① teams·engineers·team_permissions 에 **RLS 가 켜져 있다** ② 쓰기 정책 셋(`teams_insert/update/delete_superadmin`)이 **지워졌다**. **읽기 정책은 DB 에 있다**(그래서 사이드바·담당자 고르기·팀 배지가 그대로 돈다)— 파일의 ②를 돌리지 않아도 이미 있었다는 뜻이다. ⚠ `engineers` 의 **update 정책**은 「내 정보」 저장이 쓰는 길이다(`app/account/page.tsx:265` — 제 줄, 일곱 칸. 칸은 열 단위 GRANT 가 막는다). 저장이 막히면 이 파일의 `engineers_update_self` 를 돌린다.
| `db/force_password_change_20261203.sql` | **적용 안 함(필요 없었다)** | — | **돌리지 않았다 — 이미 전원 켜져 있었다.** 2026-12-03 확인: 재직자 **86명 전원** `must_change_password = true`, false 는 **7**(권재원 + 퇴사자 6). 즉 이 파일이 할 일이 없다. 강제는 **코드만으로** 걸린다(커밋 `0041839` — 미들웨어가 화면을, `lib/apiCaller.ts` 가 라우트 전부를 막는다). `INITIAL_PASSWORD` 는 Vercel 에 등록됐다 — 초기 비밀번호를 그대로 다시 쓰는 길이 막혔다. ⚠ **파일은 남겨 둔다**: 나중에 전원을 다시 한 번 지나가게 할 일이 생기면 그때 쓴다([3단계] 한 줄로 되돌린다).
| `db/cards_draft_cleanup_20261203.sql` | **2026-12-03** | Kevin | **검토 대기(draft) 한 번 치우기 — 돌렸고 0건이었다.** 「검토 이어서」를 걷은 뒤(V3) 떠나면 화면이 그 묶음의 draft 를 지우므로, 그 전에 쌓인 것을 치우려고 만든 파일이다. 돌려 보니 **draft 0건** — 화면의 `leave()` 가 이미 다 치우고 있었다는 뜻이다. ⚠ 함께: 시험하며 쌓인 **테스트 명함 232장을 콘솔에서 지웠다**(이 파일이 한 일이 아니다 — `status=active` 는 이 파일이 건드리지 않는다). 재실행 안전하므로 파일은 남겨 둔다(탭을 강제로 닫으면 beforeunload 중의 fetch 가 끝까지 가지 않아 남을 수 있다).
| `db/cards_fix_registrant_20261203.sql` | **돌릴 것이 없다** | — | **명함 4건의 등록자·사업부 정정.** 400쪽 묶음에서 4건만 등록자가 비고 사업부가 「계측」으로 들어갔다(주인은 PSG=반도체). 까닭은 담는 길이 둘인데 적는 칸이 달랐다는 것 — `/api/cards/import` 의 `create_draft`(「사람 있음으로 바꾸기」·「합침 풀기」로 올라온 면을 세우는 길)가 `engineer_id` **하나만** 적어 `registered_name`·`registered_team`·`registered_div` 는 null, `division` 은 DB 기본값 `계측`, `input_method` 는 `manual` 이 됐다. **코드는 고쳤다** — `lib/cardRegistrar.ts` 하나가 등록자·사업부를 정하고 담는 길 셋·승인하는 길 둘·주인 옮기기가 그것만 쓴다(못 정하면 400). 이 파일은 **이미 들어간 줄**을 되돌린다: 등록자 = 4(권재원), 사업부 = 주인의 팀 사업부(teams.division 경유), `registered_div` 짝 맞춤, `input_method` 는 bulk. [0단계] 조회 셋(어긋난 줄이 **4** 여야 한다) · 트랜잭션 · 전후 조회 · 재실행 안전. ⚠ `division` 의 not null default 계측 은 **그대로 둔다**(마지막 그물). ⚠ **2026-12-03 밤 확인: 고칠 줄이 0건이다.** `registered_name` 이 빈 active 명함이 **없다** — 그 사이에 **테스트 명함 232장을 콘솔에서 지웠고**(위 cards_draft_cleanup 줄) 그 4건이 거기 들어 있었던 것으로 보인다. **돌리지 않는다.** 파일은 남긴다 — [0단계] 조회가 「어긋난 줄 찾기」로 쓸모가 있다(docs/sql-pending-20261203.md).
| `db/analytics_prep_20261203.sql` | **2026-12-03 · 일부** | — | **분석 자료 손질 — 날짜 칸 넷을 timestamptz·integer 로.** docs/analytics-data-20261203.md 가 짚은 것: `customers.created_at` 이 text 이고 **빈 글자 1,213줄(53%)**, `devices.install_date` 에 `" "`·`"9"` 가 들어 있어 **글자 순으로 정렬된다**, `devices.install_year`·`service_history.visit_year` 도 text(「2026 」 뒤 공백). 그래서 「신규 고객 추이」·「장비 설치 연도별」 카드를 **그릴 수 없다**. ⓐ [0단계] 조회 셋(꼴·변환 가능 건수·변환 안 되는 값 목록) ⓑ 백업 스키마 `analytics_backup_20261203` 에 **원본 글자**를 남긴다(되돌리기 절이 파일 끝에 있다) ⓒ 변환 실패는 **null**(함수가 던지지 않는다) ⓓ `customers.created_at` 에 **기본값 now()** 를 함께 준다 — 지금 53%가 빈 까닭이 기본값이 없어서다. **[3단계] 견적↔포캐스트 자동 연결 후보는 조회만** — UPDATE 는 주석이다(234/238 이 비어 있지만 잘못 이으면 두 건이 한 건으로 세어진다). 재실행 안전. ⚠ **customers 만 적용됐다**(2026-12-03 확인: `customers.created_at` 의 가장 작은 값이 `2026-03-19T10:51:30+00` — **timestamptz 로 바뀌었다**. not null 해제 + default now(), 변환 실패로 **null 이 된 줄 1,213**). **devices·service_history 는 적용하지 않았다** — `install_date` 가 「달만」(1~12)인 줄이 **1,101** 이어서 `to_timestamp_or_null` 이 전부 null 로 만들어 버린다. 그 자리는 `db/devices_install_at_20261204.sql` 이 맡는다(install_at + install_day_known 한 쌍). 백업 스키마 `analytics_backup_20261203` 은 **유지**한다. [3단계] 견적↔포캐스트 자동 연결 후보는 **0건**이었다 — 잇지 않았다.
| `db/devices_install_at_20261204.sql` | **2026-12-04** | Kevin | **적용했다 — 칸 둘 + 이관 + 인덱스 모두 성공**(`notify pgrst` 돌았다). **확인 2026-12-04**(조회만, 실측): 전체 **1,473** · `install_at` 있음 **1,288** · 없음 **185** · `install_day_known=true` **214**(= [0단계]가 센 「날짜까지」 214 와 같다) · `false` **1,213**. `install_at` 내림차순으로 **날짜 순서대로** 온다(옛 칸은 `"9"` 가 `"2026"` 보다 컸다). ⚠ **`install_day_known` 이 null 인 줄이 46** 있다 — 파일의 규칙은 「그 밖이면 false」였으므로 false 를 기대했다. 43줄은 `install_at`·`install_date`·`install_year` 가 **다 비어** 있어 뜻이 같다(모른다), 3줄은 **연도만 아는 줄**(`install_at` = 그 해 1월 1일, `install_date` 가 빔)이다. 코드는 **null 을 false 로 읽는다**(`lib/deviceInstall.ts`) — 「날짜까지 안다」로 읽으면 1월 1일을 납입일이라고 적게 되므로 그쪽이 보수적이다. 고칠 것은 없지만 `not null default false` 를 나중에 걸 때 이 46줄을 먼저 메워야 한다. 코드 전환은 커밋 ②(`lib/deviceInstall.ts` + 폼 셋 + 표시 네 자리 + `scripts/device-install-check.js`). **장비 납입 시점을 한 쌍으로** — `install_at timestamptz` + `install_day_known boolean`. 까닭: `devices.install_date` 가 text 이고 꼴이 **셋** 섞여 있다(2026-12-03 실측 1,473줄 — **달만(1~12) 1,101** · `YYYY-MM` **59** · 날짜까지 214 · 빈 값 99). 그래서 글자 순으로 정렬되고(`"9"` > `"2026"`) 「설치 연도별」 카드를 그릴 수 없다. 규칙: 날짜까지면 그대로+true · `YYYY-MM` 이면 그 달 1일+false · 달만+연도면 그 해 그 달 1일+false · 연도만이면 그 해 1월 1일+false · 그 밖 null. **옛 칸(`install_date`·`install_year`)은 지우지 않는다.** [0단계] 조회 넷 · 트랜잭션 · 전후 조회 · 인덱스 · [4단계]에 **코드 수정안**(읽는 자리 다섯 · 쓰는 자리 둘 전수). ⚠ `service_history.visit_year` 는 **읽는 코드가 하나도 없어** 건드리지 않는다. 재실행 안전.
| `db/browser_write_revoke_20261204.sql` | **아직 쓰지 않았다** | — | **브라우저의 쓰기 권한을 걷는다** — 라우트로 옮긴 표만. ⚠ **옮기지 않은 표를 여기 적으면 그 화면이 통째로 멈춘다.** 2026-12-04 밤 기준 브라우저가 아직 직접 쓰는 표가 **20개 · 자리 74곳**이다(`node scripts/browser-writes-check.js --list` 가 전수로 찍는다 — 사람이 세지 않는다). 지금 **0 건인 표는 넷**: `sales_activities`·`contacts`·`tasks`·`exchange_rate`. ⚠ `sales_opportunities` 는 **0 이 아니다**(1 — `lib/opportunityCreate.ts` 의 RPC 되돌이길). 2절 ① 이 「0 건」이라 적은 것은 `supabase.from(` 만 세어 생긴 착오다. **파일을 만드는 순간부터** `scripts/browser-writes-check.js` 가 「거기 적힌 표는 브라우저 쓰기 0」을 지킨다 — 그 하네스가 통과해야 돌린다 |

---

## 앞으로 — 더 나은 방법(제안, 아직 안 함)

지금은 손으로 돌리고 손으로 적는다. 그래서 7건이 어긋났다. 두 가지 길이 있다.

**(가) 번호 매긴 폴더** — `db/migrations/0001_*.sql` 로 옮기고 번호 순서를 규칙으로 삼는다.
도구가 필요 없다. 다만 **지금 옮기면 문서·주석의 링크가 깨진다**(아래 참고).

**(나) Supabase CLI** — `npx supabase db pull` 한 번으로 지금 DB 상태의 정본 스냅샷이 생기고,
그 뒤로는 `db push` 가 **적용 기록을 DB 안에**(`supabase_migrations.schema_migrations`) 남긴다.
「적용했는지 아는 일」을 사람이 아니라 DB 가 한다. 권하는 쪽이다.

자세한 비교는 `docs/audit-2026-10.md` B1.

### SQL 파일을 `db/` 로 옮기는 것은 이번에 하지 않았다

지금 40개가 저장소 루트에 있다. `db/` 로 모으는 것이 깔끔하지만 **이번에는 옮기지 않았다** —
파일 이름을 가리키는 글이 코드 주석과 문서에 흩어져 있어 한꺼번에 깨진다. 확인한 것:

- 코드 주석·문서에서 SQL 파일 이름을 가리키는 파일이 **27개** 있다
  (예: `quote_items_sublines_schema.sql`·`price_list_import_schema.sql`).
- 문서: `docs/audit-2026-10.md` B1 표가 파일 이름으로 적혀 있다.

옮긴다면 **한 작업으로 따로** 하는 것이 맞다 — 옮기기 + 참조 전부 고치기 + 이 표의 경로 고치기.
위 (나)를 택하면 그때 `db/legacy/` 로 함께 옮기면 된다.
