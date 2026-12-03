# 「분석」 페이지 — **실제 있는 자료** 조사 (2026-12-03)

> 코드·DB 를 **한 줄도 바꾸지 않았다.** 운영 DB 를 조회만 했다(service role, `select` 뿐).
> 숫자는 모두 2026-12-03 오후 기준 실측이다.

## 한 줄 결론

**이익 분석은 바로 된다**(견적 쪽 이익 칸이 100% 차 있다). **파이프라인·실주는 자료가
너무 적다**(포캐스트 38건 · 실주 사유가 붙은 견적 **2건**). **서비스·장비는 되지만
날짜 칸이 text 라 손질이 먼저다**(`devices.install_date` 에 `" "`·`"9"` 가 들어 있다).

⚠ **시안 파일이 없다.** `docs/design/analytics.html`·`lost-analysis.html` 둘 다 저장소에
없다(`docs/design/` 에는 `card-review-v3.html`·`deal-detail.html`·`opp-create.html` 만
있다). 그래서 아래 결론 표는 **지시문이 적은 탭 여섯**(이익·파이프라인·실주·서비스·장비,
그리고 탭 구성)을 기준으로 세웠다. 시안이 오면 카드 단위로 다시 맞춰야 한다.

---

## ① 표와 칸 (★ = 통계에 바로 쓰는 칸)

### 돈 — `quotes` (238줄 · 52칸)

| 칸 | 비고 |
|---|---|
★ `quote_id` `quote_number` `quote_date` `engineer_id` `customer_id` | 뼈대. `engineer_id` 100%, `customer_id` 97.9%
★ `total_supply` `total_tax` `total_amount` | 금액 셋
★ **`total_cost` `total_profit` `profit_rate`** | **이익률 칸이 이미 있다** — 아래 ③
★ `status` | 7가지(아래 ②)
★ `category` 64.3% · `form_kind` 61.3% | 분류 둘. **4할이 빈다**
 `fail_reason` | **자유 글자**다(아래 ②) — 집계용이 아니다
 `lost_reason_id` 0.8% · `lost_at` 0.8% · `competitor` **0%** | 실주 구조화 칸 — 거의 안 쓰였다
 `order_date` **0%** · `revenue_date` **0%** | ⚠ **비어 있다.** 수주·매출 시점은 아래를 쓴다
★ `purchase_order_at` 35.7% · `order_completed_at` 27.7% · `shipping_date` 27.7% | 실제로 채워지는 시점 칸
 `tax_invoice_completed_at` 9.2% | 세금계산서
 `opportunity_id` **1.7%** | ⚠ 견적↔포캐스트 연결이 사실상 없다
 `dealer_id` 31.9% · `recipient_contact_id` 31.1% · `terms` 31.1% | 
 `quote_type` 11.3% · `revived_at` 0.4% · `deleted_at` 0% · `backfilled_at` 0% | 
 `pdf_url` `purchase_order_url` `delivery_info` `note` `order_memo` … | 글자·파일

### 품목 — `quote_items` (629줄 · 21칸)

★ `quote_id`(100%) `product_name` `quantity` `unit_price_krw` `supply_amount`
★ **`cost_amount` `profit_amount` `profit_rate`** — 100% 차 있다(0 초과는 75~83%)
★ `row_kind` — `price_list` 367 · `discount` 82 · `service` 80 · `manual_jpy` 67 · `domestic` 21 · `title` 12
★ `category` 36.4% (TSE 135 · SURFACE 70 · CMM 17 · ROUNDNESS 6 · MEASURING_SERVICE 1)
 `group_kind` **3.2%**(include 9 · option 8 · base 3) · `model_name` 30.5% · `part_code` 68.5%
 `unit_price_jpy` `exchange_rate` `tariff_rate` `currency` `sub_lines`(null) `price_list_id`

### 파이프라인 — `sales_opportunities` (38줄 · 23칸)

★ `opportunity_id` `customer_id`(100%) `engineer_id`(100%) `title`
★ `stage` — 6가지 · `expected_amount`(100%) · `expected_close`(100%)
 `closed_at` 15.8% · `lost_reason_id` **2.6%** · `lost_reason`·`lost_note`·`competitor`·`lost_at`
 `kind` **1건만**(`AXCEL 9/10/6 RDS` — 자유 글자) · `business` **전부 null** · `source_kind` **전부 null**
 `partner_id` **0%** · `partner_contact_id` · `request_note` · `memo`

### 단계 이력 — `opportunity_stage_history` (35줄 · 6칸)

★ `opportunity_id` `to_stage` `changed_at` — 단계 **체류일**을 셀 수 있다
 `from_stage` **5.7%** ⚠ — 「어디서 왔나」가 거의 없다. `changed_by` 도 비어 있다

### 활동 — `sales_activities` (**10줄** · 10칸)

★ `activity_date` `activity_type` `customer_id`(100%) `engineer_id` `contact_id`
 `opportunity_id` **30%**(3/10) ⚠ 활동↔포캐스트 연결
 값: 방문미팅 8 · 사양검토 1 · A/S 1

### 리드 — `leads` (28줄 · 45칸)

★ `lead_no` `created_at` `status`(진행중 26 · 미진행 1 · 신규 1) · `assigned_to` 96.4%
★ `partner_company` — **리드 출처 구실을 한다**(11가지, 아래 ②). `source` 라는 칸은 **없다**
★ `industry` 13가지 · `expected_purchase` · `purchase_period` · `budget_status`
 `converted_opportunity_id` **21.4%**(6/28) ⚠ 리드↔포캐스트
 `customer_id` **21.4%** · `competitor`(array) · `business_card_url` · `skip_reason` · `block_reason`

### 고객 — `customers` (2,286줄 · 24칸)

★ `customer_id` `company_name` `status`(활성 1065 · 잠재 480 · 이탈 433 · null 308)
★ `region1` 18가지(**null 906 = 39.6%**) · `industry` **입력 4.4%**(null 2,186)
★ `parent_customer_id` 60.8% · `is_parent` · `site_name` — **회사/사업장이 한 표의 부모-자식**이다
★ `agency_customer_id` 24.2% · `is_agency`
 `category` 5가지(`83`·`84`·`81`·빈 글자 — **코드 글자**다) · `division`(`80` 2,026 · null 260)
 ⚠ **`created_at` 이 text 다** — 빈 글자 **1,213줄**(53%). 신규 고객 추이에 못 쓴다(아래 ⑤)

### 담당자 — `contacts` (1,469줄 · 15칸) — `customer_id` 100%. 날짜 칸이 **없다**

### 장비 — `devices` (1,473줄 · 23칸)

★ `device_id` `customer_id`(100%) `device_name` `device_name2` `serial_number`
★ `category` — `83` 949 · `84` 295 · `81` 214 · `20` 7 · 빈 글자 5 · null 3
★ `status` — 사용중 1,471 · 폐기 2
 `master_pending` **1.0%** · `next_calibration_date` · `install_engineer`
 ⚠ **`install_date`·`install_year` 가 text 다** — `" "`·`"9"` 같은 값이 들어 있다(아래 ⑤)
 `source_quote_id` **0%** ⚠ 견적→장비 연결이 없다
 `model_id`·`lineup_id` 라는 칸은 **없다** — 마스터와는 **이름으로만** 맞춘다(아래 ④)

### 서비스 — `service_history` (378줄 · 16칸)

★ `visit_date`(2024-03-21 ~ 2026-12-02) `customer_id`(100%) `device_id` 96.8%
★ `service_type` 8가지 · `is_paid` · `work_hours` · `visitor`
 `contact_id` 78.6% · `visit_year` text(「2026 」처럼 **뒤 공백**이 섞인다) · `visit_date_old`

### 수리 — `repairs` (362줄 · 21칸)

★ `received_date` `status`(출고완료 301 · 수리중 41 · 출고대기 20) `item_type` `product_type`
★ `repair_started_at` `repair_done_at` `shipped_at` — **리드타임**을 셀 수 있다
 `customer_name` 은 **글자**다 — `customer_id` **2.5%**, `quote_id` 6.6% ⚠ 고객사와 거의 안 이어진다

### 의뢰 — `inquiries` (141줄 · 16칸)

★ `inquiry_type` 6가지(req20 61 · hq_repair 30 · domestic_po 29 · req80 14 · spare80 6 · claim 1)
★ `issued_date` `status` `period_key` `seq` · `customer_id` 15.6% · `device_id` 9.2%

### 그 밖

| 표 | 줄 | 통계에 쓰는 칸 |
|---|---|---|
| `download_logs` | 857 | ★ `downloaded_at`(2026-08-19~12-03) `engineer_id` `action` · `quote_id` 51.9% |
| `lost_reasons` | 8 | ★ `label` 8가지 — **실주 사유 마스터**(아래 ②) |
| `activity_types` | 6 | ★ `label` 6가지 — 활동 종류 마스터 |
| `quote_categories` | 9 | ★ `code`·`label` — BCT·CMM·KOLAS·Measuring Service·Roundness·SBS·Surface·TSE·LABOR |
| `equipment_lineups` | 18 | ★ `name` `line` `brand` `series` |
| `equipment_models` | 75 | ★ `name` `lineup_id` |
| `engineers` | 96 | ★ `engineer_id` `name` `teams` `in_sales_stats` `resigned_date` |
| `teams` | 18 | ★ `name` `division`(SEM 10 · MEA 6 · ALL 2) `in_sales_stats` |
| `sales_targets` | 24 | ★ `engineer_id` `year` `target_amount` `order_target_amount` 95.8% · ⚠ `quarter` **0%** |
| `quote_expenses` | 111 | ★ `quote_id` `item_name` `amount` — 경비(인건비 등) |
| `business_cards` | 121 | `input_method` 전부 `bulk` (옛 줄은 오늘 치웠다) |
| `notifications` | 2,308 | 분석 대상 아님 |
| `suggestions` | 15 | 분석 대상 아님 |

> `equipment_lineup`·`equipment_categories` 라는 표는 **없다** — `equipment_lineups`(복수)와
> `quote_categories` 다. `devices`·`quotes` 쪽에 `kind`·`group_kind`·`business` 칸도 없다
> (각각 `category`, `quote_items.group_kind`, `sales_opportunities.business`).

---

## ② 값 집합 — 실제 값과 건수 (오타 변형 그대로)

```
quotes.status            실패 71 · 견적중 69 · 주문완료 43 · 매출완료 22 ·
                         발주(주문 대기) 18 · 수리중 14 · 취소요청 1
quotes.category          (null) 85 · SURFACE 66 · TSE 41 · CMM 30 ·
                         ROUNDNESS 9 · MEASURING_SERVICE 6 · KOLAS 1
quotes.form_kind         parts80 94 · (null) 92 · general20 41 · equip80 11
sales_opportunities.stage 상담 20 · 협상 5 · 실주 4 · 견적제출 3 · 사양검토 3 · 수주 3
leads.status             진행중 26 · 미진행 1 · 신규 1
leads.partner_company    (주)더드림코리아 10 · 젠트 4 · 일신테크윈 3 · 킴스텍 3 ·
                         아크레텍 2 · 하나무역 1 · 토탈솔루션 1 · **아크레텍코리아 1** ·
                         엔아이텍 1 · 해당 없음 1 · 코리아인스텍(주) 1
activity_types.label     사양검토 · 경쟁입찰 · 리드 등록 · 전화상담 · 방문미팅 · A/S
sales_activities.activity_type  방문미팅 8 · 사양검토 1 · A/S 1
lost_reasons.label       가격 · 예산 없음·보류 · 기타 · 경쟁사 · 무응답·연락 두절 ·
                         사양·요구 불일치 · 시기 안 맞음 · 프로젝트 취소
devices.category         83 → 949 · 84 → 295 · 81 → 214 · 20 → 7 · (빈 글자) 5 · (null) 3
service_history.service_type  B/S 140 · A/S 98 · (null) 36 · 신규설치 36 ·
                         이전설치 29 · 교육 26 · 유선기술지원 8 · 장비교정 5
repairs.status           출고완료 301 · 수리중 41 · 출고대기 20
customers.region1        (null) 906 · 경기 362 · 경남 332 · 경북 248 · 충남 84 ·
                         대구 72 · 충북 71 · 울산 66 · 부산 34 · 인천 28 · 전북 19 ·
                         서울 15 · 전남 14 · 대전 13 · 강원 13 · 광주 5 · 세종 2 · (빈 글자) 2
customers.industry       (null) 2,186 · 3.자동차-기타 24 · 13.기타제조 13 · … (20가지)
customers.status         활성 1,065 · 잠재 480 · 이탈 433 · (null) 308
teams.division           SEM 10 · MEA 6 · ALL 2
quote_items.row_kind     price_list 367 · discount 82 · service 80 · manual_jpy 67 ·
                         domestic 21 · title 12
quote_items.group_kind   (null) 609 · include 9 · option 8 · base 3
inquiries.inquiry_type   req20 61 · hq_repair 30 · domestic_po 29 · req80 14 ·
                         spare80 6 · claim 1
```

**오타·변형으로 보이는 것**

- `leads.partner_company` — 「아크레텍」과 「**아크레텍코리아**」가 따로 선다. 「해당 없음」도 한 줄.
- `quotes.fail_reason` 은 **자유 글자**다. 「유효기간 만료」 64건 외에는 전부 한 건짜리 문장이고
  「유효기간 만료 **(30일)**」처럼 변형이 섞인다. **집계에 쓸 수 없다** — `lost_reason_id`
  (마스터 참조)가 그 자리인데 **0.8%** 밖에 안 쓰였다.
- `customers.region1`·`industry`·`category` 에 `(null)` 과 `(빈 글자)` 가 **둘 다** 있다.
- `service_history.visit_year` 에 「2026 」처럼 **뒤 공백**이 붙은 값이 있다.
- `sales_opportunities.kind` 는 자유 글자다(한 줄에 `AXCEL 9/10/6 RDS`).

---

## ③ 건수·기간, 그리고 이익률

| 표 | 전체 | 올해 FY(26.4~) | 최초 ~ 최근 |
|---|---|---|---|
| `quotes` | 238 | **238** | 2026-08-19 ~ 2026-12-03 |
| `quote_items` | 629 | — | (날짜 칸 없음 — `quotes` 로 거슬러야 한다) |
| `sales_opportunities` | 38 | 38 | 2026-08-31 ~ 2026-12-03 |
| `opportunity_stage_history` | 35 | 35 | 2026-08-31 ~ 2026-12-01 |
| `sales_activities` | **10** | 10 | 2026-08-19 ~ 2026-12-02 |
| `leads` | 28 | 28 | 2026-09-04 ~ 2026-12-03 |
| `customers` | 2,286 | 1,071\* | ⚠ `created_at` text (아래 ⑤) |
| `contacts` | 1,469 | — | (날짜 칸 없음) |
| `devices` | 1,473 | — | ⚠ `install_date` text |
| `service_history` | 378 | — | **2024-03-21** ~ 2026-12-02 |
| `repairs` | 362 | 362 | 2026-07-29 ~ 2026-12-02 |
| `inquiries` | 141 | 141 | 2026-09-30 ~ 2026-12-02 |
| `download_logs` | 857 | — | 2026-08-19 ~ 2026-12-03 |
| `quote_expenses` | 111 | 111 | 2026-08-19 ~ 2026-12-02 |
| `sales_targets` | 24 | 24 | 2026-04-30 ~ 2026-11-02 |

\* `created_at >= 2026-04-01` 로 센 값이지만 그 칸이 text 라 **믿을 수 없다**.

> **자료의 나이가 중요하다.** `service_history` 만 2024년부터 있고, 나머지는 거의 전부
> **2026년 8월 이후**다(시스템을 그때 쓰기 시작했다). 전년 대비·추세 카드는
> **올해 안의 월별**까지만 뜻이 있다.

### 이익률 — **칸이 이미 있다. 계산할 필요가 없다**

| 칸 | 차 있는 줄 | 0 초과 |
|---|---|---|
| `quotes.total_cost` | 238/238 (100%) | 219 (92.0%) |
| `quotes.total_profit` | 238/238 (100%) | 238 (100%) |
| `quotes.profit_rate` | 238/238 (100%) | 238 (100%) |
| `quote_items.cost_amount` | 629/629 (100%) | 473 (75.2%) |
| `quote_items.profit_amount` | 629/629 (100%) | 523 (83.1%) |
| `quote_items.profit_rate` | 629/629 (100%) | 523 (83.1%) |

원가가 0 인 줄이 19건(8%) 있다 — 할인·서비스 줄(`row_kind`)이 섞인 것으로 보인다.
품목별 이익은 `row_kind` 로 갈라 보아야 한다.

### ⚠ 수주·매출 시점을 어느 칸으로 세나

`order_date`·`revenue_date` 는 **0%** 다. 실제로 채워지는 것은 —

| 칸 | 차 있는 줄 |
|---|---|
| `purchase_order_at` (발주 받은 때) | 85/238 (35.7%) |
| `order_completed_at` (주문 완료) | 66/238 (27.7%) |
| `shipping_date` | 66/238 (27.7%) |
| `tax_invoice_completed_at` | 22/238 (9.2%) |

지금 코드도 그렇게 본다 — `lib/forecast.ts` 가 `purchase_order_at` 을 쓴다.
**분석 페이지도 같은 칸을 써야 한다**(두 화면의 숫자가 갈리지 않게).

---

> **규칙으로 못 박았다** (2026-12-03) — 수주 = `purchase_order_at` · 매출 =
> `order_completed_at`. `order_date`·`revenue_date` 는 **쓰지 않는다.** 같은 말이
> `lib/salesWindow.ts` 머리글과 `db/analytics_prep_20261203.sql` 의 [날짜 규칙] 절에
> 적혀 있다 — 분석 페이지도 그 칸을 봐야 숫자가 갈리지 않는다.

## ④ 연결 상태

| 잇는 것 | 비율 |
|---|---|
| 견적 → 고객사(사업장) `quotes.customer_id` | **97.9%** (233/238) |
| 사업장 → 회사 `customers.parent_customer_id` | 60.8% (1,389/2,286) |
| 견적 → 대리점 `quotes.dealer_id` | 31.9% |
| **견적 → 포캐스트** `quotes.opportunity_id` | ⚠ **1.7%** (4/238) |
| **포캐스트 → 리드** `leads.converted_opportunity_id` | ⚠ **21.4%** (6/28) |
| 리드 → 고객사 `leads.customer_id` | 21.4% |
| **활동 → 포캐스트** `sales_activities.opportunity_id` | ⚠ **30%** (3/10) |
| 포캐스트 → 고객사·담당자 | 100% / 100% |
| 장비 → 고객사 `devices.customer_id` | 100% |
| 서비스 → 고객사 / 장비 | 100% / 96.8% |
| 서비스 → 담당자 `contact_id` | 78.6% |
| 수리 → 고객사 `repairs.customer_id` | ⚠ **2.5%** (9/362) |
| 수리 → 견적 `repairs.quote_id` | 6.6% |
| 의뢰 → 고객사 / 장비 | 15.6% / 9.2% |
| 장비 → 견적 `devices.source_quote_id` | **0%** |
| 견적 PDF 내려받기 → 견적 `download_logs.quote_id` | 51.9% |

### 장비 ↔ 라인업 마스터 매칭률 (이름으로만 맞춘다 — 참조 칸이 없다)

마스터는 라인업 **18**줄 · 모델 **75**줄. 장비 1,473줄과 **글자를 대조**한 결과 —

| 맞추는 법 | 맞은 줄 | 비율 |
|---|---|---|
| `device_name` ↔ 라인업 이름 | 1,204 | **81.7%** |
| `device_name2` ↔ 모델 이름 | 352 | 23.9% |
| 둘 다 | 347 | 23.6% |
| `master_pending = true`(마스터에 없다고 표시된 줄) | 14 | 1.0% |

**장비 계열(라인업)별 집계는 바로 된다**(81.7%). **모델까지 쪼개는 카드는 안 된다**(23.9%).
`master_pending` 이 1%뿐인 것은 그 깃발이 **거의 쓰이지 않는다**는 뜻이다 — 매칭 실패를
그 깃발로 찾을 수는 없다.

---

## ⑤ 날짜로 쓸 수 없는 칸 — **분석 전에 손질이 필요한 자리**

| 칸 | 꼴 | 실제 값 |
|---|---|---|
| `customers.created_at` | **text** | 빈 글자 **1,213줄(53%)**, 나머지는 `2026-12-03 01:32:43+00` |
| `devices.install_date` | **text** | 가장 작은 값 `" "`, 가장 큰 값 `"9"` — 정렬이 글자 순이다 |
| `devices.install_year` | **text** | 빈 글자 1, 「2026」 |
| `service_history.visit_year` | **text** | 「2026 」처럼 **뒤 공백** |

→ 「신규 고객 추이」·「장비 설치 연도별」 카드는 **이 칸을 고치기 전에는 그릴 수 없다.**
`service_history.visit_date` 는 제대로 된 날짜라 **서비스 추이는 된다**.

---

## ⑥ 다시 쓸 수 있는 집계 함수

| 모듈 | 쓸 수 있는 것 |
|---|---|
| `lib/salesWindow.ts` | **회계연도·기간 창**(`year`/`half`/`quarter`/`month`, FY 시작 4월), `currentSpan`·`shiftSpan`·`fyMonthSpans`·`spanWindow`·`spanRange` — 기간 고르기를 새로 만들 필요가 없다 |
| `lib/salesForecast.ts` | `forecastByMonth`·`spanLayer`, 그리고 **범위 하나**(`SalesScope`·`scopeEngineerIds`·`forecastForScope`·`inScope`·`scopeKey`) — 개인/팀/사업부 범위를 **이 함수만** 쓰면 숫자가 갈리지 않는다 |
| `lib/salesStats.ts` | `engineerStat`·`monthlyBars`·`fiscalYearOf`·`matchPeriod`·`periodTarget`·`remainingMonths` — 담당자별 실적·월별 막대·목표 안분 |
| `lib/forecast.ts` | `buildForecast` + 버킷 여섯(`목표`·`포캐스트`·`지연`·`수주확정`·`실주`·`구매취소`), `ForecastRow` 한 줄 꼴 |
| `lib/forecastData.ts` | 포캐스트 조회 한 벌(`loadForecast`) — 견적·영업기회·목표·팀을 함께 읽는다 |
| `lib/timelineBusiness.ts` | **사업(20/80) 가름** — `businessOfFormKind`(견적 `form_kind` 기준)·`businessOfDeviceName`(장비 이름 ↔ 마스터)·`countByBusiness` |
| `lib/forecastBusiness.ts` | `guessBusiness` — 사업 칸이 비었을 때 **추측**하는 규칙(`sales_opportunities.business` 가 전부 null 이므로 분석도 이걸 써야 한다) |
| 엑셀 | `lib/businessCardExcel.ts`(명함) · 통계용 내보내기는 화면마다 따로 있다 |

> ⚠ 지금 화면들이 **쓰고 있는 규칙**이 이 모듈들이다. 분석 페이지가 제 셈을 새로 적으면
> 「실적 현황은 12억인데 분석은 11억」이 된다. 범위·기간·사업 가름은 **반드시 재사용**한다.

---

## ⑦ 결론 표 — 탭마다 「바로 됨 / 입력률 / 칸 없음 / 계산 불가」

| 탭·카드 | 판정 | 근거 |
|---|---|---|
| **이익** — 견적별 이익·이익률 | ✅ **바로 됨** | `quotes.total_cost/profit/profit_rate` **100%** 차 있다 |
| **이익** — 품목별 이익 | ✅ **바로 됨** | `quote_items` 이익 칸 100%. `row_kind` 로 할인·서비스 줄을 갈라야 한다 |
| **이익** — 분류(제품군)별 이익 | 🟡 **칸 있으나 입력률 64%** | `quotes.category` 153/238. 4할이 null — 「미분류」 칸을 두고 보여 줘야 한다 |
| **이익** — 사업(20/80)별 이익 | 🟡 **칸 있으나 입력률 61%** | `quotes.form_kind` 146/238. `businessOfFormKind` 로 가른다 |
| **이익** — 경비 반영 | ✅ **바로 됨** | `quote_expenses` 111줄, `quote_id` 로 붙는다 |
| **파이프라인** — 단계별 건수·금액 | 🟡 **되지만 자료가 38건** | `stage` 6가지 · `expected_amount` 100%. 통계라기엔 적다 |
| **파이프라인** — 단계 체류일·전환율 | 🟡 **구조는 되나 `from_stage` 5.7%** | `opportunity_stage_history` 35줄. 「어디서 왔나」가 거의 없어 전환율은 못 센다 |
| **파이프라인** — 리드 → 포캐스트 전환 | 🔴 **입력률 21%** | `leads.converted_opportunity_id` 6/28 |
| **파이프라인** — 견적 → 포캐스트 | 🔴 **입력률 1.7%** | `quotes.opportunity_id` 4/238. **이 연결이 없으면 깔때기를 그릴 수 없다** |
| **파이프라인** — 활동량(방문·전화) | 🔴 **자료 10줄** | `sales_activities` 10줄. 입력을 먼저 늘려야 한다 |
| **실주** — 사유별 건수·금액 | 🔴 **입력률 0.8%** | `quotes.lost_reason_id` **2건**. 마스터(`lost_reasons` 8가지)는 있다 |
| **실주** — 경쟁사별 | 🔴 **`competitor` 0%** | 견적 쪽 0/238, 포캐스트 쪽 0/38 |
| **실주** — 실주 사유 글자 모음 | 🟡 **글자는 있다** | `quotes.fail_reason` 69건이지만 **자유 글자**다. 「유효기간 만료」 64건 외에는 전부 한 건 |
| **실주** — 포캐스트 실주 | 🟡 **4건** | `stage='실주'` 4건, `lost_reason_id` 1건 |
| **서비스** — 유형별·월별 건수 | ✅ **바로 됨** | `visit_date` 제대로 된 날짜 · `service_type` 8가지 · 378줄 · **2024년부터** |
| **서비스** — 유·무상 비율 | ✅ **바로 됨** | `is_paid` 칸이 있다 |
| **서비스** — 작업 시간 | ✅ **바로 됨** | `work_hours` · `start_time`·`end_time` |
| **서비스** — 담당자별 | 🟡 **`visitor` 가 글자다** | `engineer_id` 칸이 **없다** — 이름 글자로 묶어야 한다 |
| **장비** — 계열(라인업)별 보유 | ✅ **바로 됨** | 이름 매칭 **81.7%** · 1,473줄 |
| **장비** — 모델별 | 🔴 **매칭 23.9%** | `device_name2` ↔ 모델명. 참조 칸(`model_id`)이 **없다** |
| **장비** — 설치 연도별 | 🔴 **계산 불가** | `install_date`·`install_year` 가 **text** 이고 `" "`·`"9"` 가 섞여 있다 → 손질 먼저 |
| **장비** — 교정 예정 | 🟡 **칸 있음, 입력률 미확인** | `next_calibration_date` |
| **장비** — 지역·업종별 | 🟡 **region1 60% · industry 4.4%** | `customers.region1` null 906 · `industry` null 2,186 |
| **수리** — 상태·리드타임 | ✅ **바로 됨** | 362줄 · `received_date`·`repair_started_at`·`repair_done_at`·`shipped_at` |
| **수리** — 고객사별 | 🔴 **연결 2.5%** | `repairs.customer_id` 9/362. `customer_name` **글자**로만 묶인다 |
| **의뢰** — 종류별·월별 | ✅ **바로 됨** | 141줄 · `inquiry_type` 6가지 · `issued_date` |
| **공통** — 신규 고객 추이 | 🔴 **계산 불가** | `customers.created_at` 이 text 이고 **53%가 빈 글자** |
| **공통** — 담당자·팀·사업부 범위 | ✅ **바로 됨** | `engineers.teams`·`in_sales_stats` · `teams.division`. `lib/salesForecast.ts` 의 `SalesScope` 재사용 |
| **공통** — 목표 대비 | 🟡 **연 단위만** | `sales_targets` 24줄, `quarter` **0%** — 분기 목표는 없다. `periodTarget` 이 연 목표를 안분한다 |
| **공통** — 견적서 내려받기 추이 | ✅ **바로 됨** | `download_logs` 857줄 · `downloaded_at` |

### 먼저 할 일 (분석 페이지보다 앞)

1. **`quotes.lost_reason_id` 를 쓰게 만들기** — 실주 탭 전체가 이 칸에 달려 있다(지금 0.8%).
   마스터와 화면은 이미 있다. 자유 글자(`fail_reason`)로는 집계가 안 된다.
2. **`quotes.opportunity_id` 를 채우기** — 깔때기(리드→포캐스트→견적→수주)의 가운데 고리다(1.7%).
3. **날짜 칸 넷을 timestamptz 로** — `customers.created_at`·`devices.install_date`·
   `devices.install_year`·`service_history.visit_year`. SQL 이 필요하다(이번에는 쓰지 않았다).
4. **`quotes.category`·`form_kind` 입력률 올리기**(64%·61%) — 제품군·사업별 카드의 밑값이다.

### 지금 당장 뜻이 있는 탭 셋

**이익**(견적·품목·경비 — 100%) · **서비스**(2024년부터, 날짜가 제대로다) ·
**장비 계열별 보유**(81.7%). 파이프라인·실주는 **입력을 먼저 늘려야** 카드가 거짓말을
하지 않는다.
