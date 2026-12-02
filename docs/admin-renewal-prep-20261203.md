# 관리 리뉴얼 준비 — 조사만 (2026-12-03, 6절)

**코드는 한 줄도 고치지 않았다.** 리뉴얼을 설계할 때 필요한 다섯 가지를 모아 둔다.

이미 조사한 둘은 **다시 쓰지 않고 가리킨다** — `docs/hardcoded-20261127.md`(코드에 박힌 값)
과 `docs/admin-audit-20261127.md`(관리 화면 카드 열 장). 여기서는 **그 뒤로 바뀐 것**과
**그 둘에 없는 셋**(③④⑤)을 적는다.

---

## ① 코드에 박힌 운영 값 — `docs/hardcoded-20261127.md` 이 정본

그 문서의 열 묶음이 그대로 유효하다(2026-12-03 에 줄 번호 몇 개를 다시 짚어 확인했다).
요약하면 —

| 묶음 | 대표 값 | 어디에 | 웹 설정화 난이도 |
|---|---|---|:-:|
| 견적서 회사 정보 | 주소 · 영문 상호 · 대표이사 · 대표전화 · 로고 | `app/quote/QuotePDFDoc.tsx:762~766` | **하** (로고만 중 — 파일 올리는 자리가 필요) |
| 메일 — 보내는 이 | `아크레텍코리아 EMS <acctk-ems@accretechkorea.com>` | `lib/leadMail.ts:22` | **하** |
| 메일 — 제목·본문 | 리드 접수·배정·접수 확인 · 견적 송부 | `lib/leadMail.ts` · `lib/quoteMail.ts` | **중** (본문에 값이 끼워져 있어 템플릿 문법이 필요하다) |
| 바깥 서비스 | 환율 API · 카카오 JS 키 · Resend 엔드포인트 · Anthropic | `.env` + `lib/*`(엔드포인트 글자) | **하**(키는 이미 env) / 엔드포인트는 둘 |
| 사업부·팀 이름 | `계측`·`반도체` · 팀 이름 | `lib/division.ts` · `teams` 표 | **상** (지난 자료의 뜻이 달라진다) |
| 견적 상태값 · 포캐스트 단계명 | `견적중`·`발주(주문 대기)` … / `상담`→`수주` | `lib/quoteStatus.ts` · `components/customer/opportunity.ts` | **상** (저장된 글자가 그 값이다) |
| 은행 계좌 | **없다** | — | 견적서에 찍으려면 **넣을 자리부터** 만들어야 한다(판단 필요) |

**이미 표인 것** — 영업활동 종류(`activity_types`) · 실주 사유(`lost_reasons`) ·
견적 분류(`quote_categories`) · 목표 금액(`sales_targets`) · 부대비용 단가(`expense_presets`).
리뉴얼에서 새로 옮길 것이 아니라 **화면만 다듬으면 되는** 쪽이다.

**2026-11-27 이후 새로 박힌 값** — 오늘 찾은 것은 둘이고 둘 다 **의도한 것**이다.
`lib/quoteOrderDate.ts` 의 `09:00`(발주일의 시각 — 업무 시작 시각을 뜻한다)과
`lib/rateLimit.ts` 를 쓰는 라우트의 턱 숫자(10분 5번 · 하루 200 · 시간당 120·60).
설정으로 뺄 값이 아니라 **규칙**이다.

---

## ② 관리 화면 — 카드 열 장과 쓰임 (사용 빈도는 **추정**)

표는 `docs/admin-audit-20261127.md` 가 정본이다. 리뉴얼 설계에 필요한 「얼마나 자주
쓰나」를 **추정**으로 덧붙인다 — 접속 기록이 없어 셀 수 없다. 근거는 그 카드가 다루는
자료가 **얼마나 자주 바뀌는가**다.

| # | 카드 | 쓰는 표 | 빈도(추정) | 왜 그렇게 보나 |
|---:|---|---|:-:|---|
| 1 | 목표 금액 관리 | `sales_targets` | **연 1~2회** | 회계연도 시작에 한 번, 중간 조정 한 번 |
| 2 | 직원 관리 | `engineers` | **달 1회 미만** | 16명 회사다. 입·퇴사·역할 변경 때만 |
| 3 | 사무실 관리 | `offices` | **거의 없음** | 사무실이 바뀌는 일이 몇 년에 한 번 |
| 4 | 팀 관리 | `teams`·`team_permissions` | **분기 1회** | 조직 개편·메뉴 권한 손질 |
| 5 | 공지 관리 | `notices` | **달 1~2회** | 공지가 생길 때 |
| 6 | 부대비용 단가 | `expense_presets` | **분기 1회** | 단가가 바뀔 때 |
| 7 | 견적 분류 관리 | `quote_categories` | **거의 없음** | 분류 체계는 굳어 있다 |
| 8 | 영업활동 종류 관리 | `activity_types` | **거의 없음** | 2026-12-02 에 둘 더하는 SQL 이 초안으로 있다 |
| 9 | 가격표 등록 | `price_list` | **분기 1회** | 본사 가격표가 올 때 |
| 10 | 다운로드 로그 | `download_logs` | **읽기 전용 · 가끔** | 「누가 그 PDF 를 받아 갔나」를 물을 때 |

**리뉴얼에 주는 뜻** — 열 장 중 **매주 쓰는 카드가 하나도 없다**. 지금처럼 열 장을 한
화면에 나란히 두면 늘 아홉 장이 군더더기다. 「자주 쓰는 것(공지·직원)」과 「가끔 여는
설정」을 가르고, 뒤쪽은 **설정 화면 한 곳**으로 접는 편이 맞다. 새로 생길 자리도 있다 —
**휴지통**(④)과 **회사 정보**(①), 그리고 **관리 사건 로그**(`admin_events`).

---

## ③ 라인업 검토 대기 108건 — 라인업별

`db/equipment_master_20261126.sql` 의 시드가 `pending = true` 로 넣어 둔 줄이다
(규칙으로 가장 그럴듯하게 넣었고, 사람이 보고 고치면 된다).
수는 `docs/equipment-master-seed-20261126.md` 의 표를 센 것이다.

| 라인업 | 건수 | 왜 애매한가 |
|---|---:|---|
| SURFCOM | 32 | 모델·구성 경계가 흐리다(옛 표기) |
| CONTOURECORD | 24 | `1600G-11` 류의 **D 규격-코드** — 구성인지 모델인지 |
| Opt-scope R NEX | 18 | 라인업 이름에 R/S 가 섞여 들어간다 |
| RONDCOM | 9 | 접미(α·Rs)가 라인업인지 모델인지 |
| Opt-scope S NEX | 9 | 위와 같다 |
| SURFCOM TOUCH | 8 | TOUCH 가 라인업인지 모델인지 |
| SURFCOM CREST | 4 | 위와 같다 |
| Opt-scope | 4 | 라인업만 있고 모델이 비었다 |
| **합계** | **108** | |

⚠ 이 수는 **시드 문서**의 수다. 적용 뒤 사람이 고친 줄이 있으면 DB 가 다르다.
지금 상태는 이 한 줄로 본다(Kevin) —
```sql
select l.name as 라인업, count(*) as 대기
  from public.equipment_configs c
  join public.equipment_models m on m.id = c.model_id
  join public.equipment_lineups l on l.id = m.lineup_id
 where c.pending
 group by 1 order by 2 desc;
```

---

## ④ 소프트 삭제 — 표별 건수(휴지통 설계용)

**숨기기를 쓰는 표**(코드·SQL 로 확인). 건수는 **DB 를 봐야 한다** — 열쇠가 없어 세지
못했다. 아래 질의 하나면 전부 나온다.

| 표 | 숨김 칸 | 누가 숨기나 | 되살리는 길 |
|---|---|---|---|
| `customers` (회사·사업장·대리점) | `deleted_at` (+`deleted_by`·`delete_reason` 은 미적용) | `/api/customer-delete` | 있다 — 복구 목록 |
| `contacts` | `deleted_at` | 〃 | 있다 |
| `devices` | `deleted_at`·`deleted_by`·`delete_reason` | `/api/customer-change` | 있다 |
| `business_cards` | `deleted_at` | `/api/cards/delete` | **없다**(화면에 복구가 없다) |
| `quotes` | `deleted_at`·`deleted_by`·`delete_reason` — **2026-12-03 2절에서 새로**(SQL 미적용) | `/api/quote-delete` | `restore`(admin 이상) — **화면은 아직 없다** |
| `service_history` 등 | — | 하드 삭제이거나 지우지 않는다 | — |

```sql
select 'customers' as 표, count(*) from public.customers where deleted_at is not null
union all select 'contacts',      count(*) from public.contacts      where deleted_at is not null
union all select 'devices',       count(*) from public.devices       where deleted_at is not null
union all select 'business_cards',count(*) from public.business_cards where deleted_at is not null
union all select 'quotes',        count(*) from public.quotes        where deleted_at is not null;
```

**휴지통에 필요한 것** — ① 표마다 「언제·누가·왜」가 줄에 있어야 한다(지금은 `devices`
와 `quotes` 만 셋을 다 갖는다. `customers`·`contacts` 는 `db/customers_soft_delete_20261130.sql`
이 미적용이라 **시각만** 적힌다) ② 되살리는 라우트가 표마다 하나씩 ③ 되살린 자국
(`admin_events`) ④ **얼마나 오래 보관하나** — 지금은 영원히다.

---

## ⑤ activity_types · 실주 사유 · 메일 문구 — 지금 어디에 있나

| 값 | 저장 위치 | 관리 화면 | 리뉴얼에서 |
|---|---|---|---|
| 영업활동 종류 | **표** `activity_types`(code·이름·차례·활성·원격) | 있다(카드 8) | 그대로. `db/activity_types_forecast_20261202.sql` 이 둘을 더하는 초안(미적용) |
| 실주 사유 | **표** `lost_reasons`(`db/lost_reasons_20261126.sql`) | **없다** — 화면에서 고를 수만 있다 | 카드 하나를 더한다. 표가 아직 없는 DB 를 위한 폴백 글자가 코드에 있다(`lib/lostReason.ts:41`) |
| 메일 문구 | **코드** — 보내는 이 `lib/leadMail.ts:22`, 제목·본문 `lib/leadMail.ts`·`lib/quoteMail.ts` | 없다 | **중** 난이도. 값이 본문에 끼워져 있어(회사명·리드번호·담당자) 템플릿 문법과 미리보기가 함께 필요하다 |
| 견적서 회사 정보 | **코드** `app/quote/QuotePDFDoc.tsx` | 없다 | **하**. `company_profile` 한 줄짜리 표면 된다 |

---

## 한 장으로 — 리뉴얼에서 새로 만들 자리

1. **회사 정보**(견적서·메일 머리) — 표 하나 + 카드 하나. 난이도 하.
2. **휴지통** — 표 다섯을 한 화면에서. 되살리는 라우트가 둘(명함·견적) 더 필요하다.
3. **실주 사유 관리** — 표는 이미 있다. 카드만.
4. **관리 사건 로그** — `admin_events`(미적용)를 보여 주는 읽기 전용 카드.
5. **설정 접기** — 자주 쓰는 둘(공지·직원)만 앞에, 나머지 여덟은 설정 화면으로.
