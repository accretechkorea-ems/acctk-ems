# 고객 사건 라벨 전수 (2026-11-30, 단건 2)

활동 이력에 서는 `customer_events` 의 **모든 종류**에 한글 라벨과 한 줄 요약이 있는지
세고, 없던 것을 채웠다.

---

## 찾은 것 — 구멍 셋

### 1. `quote_dealer_moved` — 라벨이 없어 **JSON 이 그대로 떴다** ⚠

```
전 │ quote_dealer_moved   {"reason":"사명 칸에 대리점 자신이…","doc":"docs/hanamuyeok-
   │                       quotes-20261128.md","dealer_id":1767,"eu":null,"quotes":[{"quo…
후 │ 견적 이관   CMJ20261104-A 외 4   견적 5건을 대리점 칸으로 옮겼습니다 — 사명 칸에…
```

**왜 빠졌나.** 사건 종류의 정본은 `lib/customerEvents.ts` 의 `CustomerEventType` 인데,
이 줄은 **코드가 아니라 SQL 이 쓴다**(`db/hanamuyeok_quotes_move_20261128.sql:96`).
SQL 은 그 타입을 지나지 않으므로 목록에 들어갈 일이 없었고, 화면은 모르는 종류로 보고
`default` 로 떨어뜨렸다.

### 2. `device_edited` 의 `mode: 'moved'` — 라벨은 있는데 **내용이 버려졌다**

`db/lk_devices_move_20261127.sql:151` 이 장비를 옮기며 적는 줄이다. 종류는 아는 값이라
JSON 이 뜨지는 않았지만, `changes` 가 없어 `changeText(undefined)` 가 **「수정했습니다」**
를 돌려주고 `payload.note`(「장비 이동 L1 → 본딩1실」)는 아무 데도 나오지 않았다.

```
전 │ 장비 수정   (제목 없음)   수정했습니다
후 │ 장비 이동   #1648        장비 이동 L1 → 본딩1실 (잘못된 병합 해체, 2026-11-27)
```

### 3. `default` 가 payload 를 **JSON 으로 뱉고 있었다**

모르는 종류가 들어오면 `JSON.stringify(payload)` 를 내용 칸에 넣었다. 읽히지 않고,
칸을 넘쳐 말줄임으로 잘리고, **안쪽 값이 그대로 화면에 노출**된다(견적 id 처럼 굳이
보일 까닭이 없는 것까지). 이제 **「기타 · {종류}」** 로 적고, 내용 칸에는 payload 에서
**사람이 쓴 글만** 꺼낸다(`reason` · `note` — 사건을 통틀어 사람이 문장을 적는 두 열쇠다).

> **줄 자체는 전과 같이 남는다.** 라벨을 모른다고 기록을 지우지는 않는다.

---

## 구멍이 아니었던 것

- **코드가 쓰는 종류는 하나도 빠지지 않았다.** `CustomerEventType` 28가지와 `eventLine`
  의 `case` 28가지가 정확히 맞았다. 타입이 있으니 새 종류를 더하면서 화면을 잊기 어렵다.
- **묶음 넷**(리드 8 · 변경 11 · 일 8 · 그 중 포캐스트 3)에 타입 밖의 값이 없다.
- `company_delete_requested` 하나가 **어느 묶음에도 없다.** 고장이 아니다 — 고친 일도
  밖에서 벌어진 일도 아니라서 활동 이력에 **「사건」** 으로 선다. 그대로 둔다.

---

## 전수 표 — 종류 **29가지**

라벨과 요약은 **실제로 `eventLine()` 을 불러** 얻은 글자다(지어낸 payload로).
「묶음」은 활동 이력에서 어떤 종류로 서는가다 — 「변경」은 기본 필터에서 꺼져 있다.

| # | 종류 | 라벨 | 한 줄 요약(실제) | 묶음 | payload 열쇠 |
|--:|---|---|---|---|---|
| 1 | `lead_registered` | **리드 등록** | L-2026-031 · CMM · 젠트 | 리드 | `interest_product` `partner_company` `industry` `note` |
| 2 | `lead_assigned` | **담당 배정** | L-2026-031 · 조민준 담당으로 배정 | 리드 | `to_name` |
| 3 | `lead_reassigned` | **담당 변경** | L-2026-031 · 조민준 → 박성호 | 리드 | `from_name` `to_name` |
| 4 | `site_status_changed` | **상태 변경** | 본사 · 활성 → 이탈 | 변경 | `site_name` `before` `after` |
| 5 | `site_agency_changed` | **대리점 변경** | 본사 · 젠트 → ACCT-K | 변경 | `site_name` `before` `after` |
| 6 | `site_moved` | **회사 이동** | 평택공장 · 대성아이엔지 → 대성정밀 | 변경 | `site_name` `before` `after` |
| 7 | `sites_merged` | **사업장 병합** | 본사 · 사업장 3곳을 이 줄로 합쳤습니다 | 변경 | `merged_count` `kept` |
| 8 | `company_industry_changed` | **분류 지정** | 금강시스텍 · 없음 → 반도체 | 변경 | `company_name` `before` `after` |
| 9 | `site_edited` | **사업장 수정** | 본사 · 주소 서울 → 울산 | 변경 | `site_name` `changes` |
| 10 | `contact_edited` | **담당자 수정** / 추가 | 김광옥 · 직급 과장 → 차장 | 변경 | `mode` `name` `changes` |
| 11 | `device_edited` | **장비 수정** | SURFCOM480A · 상태 사용중 → 폐기 | 변경 | `mode` `device` `device_id` `note` `changes` |
| 11a | `device_edited` (`mode: add`) | **장비 추가** | SURFCOM480A · 장비를 추가했습니다 | 변경 | `mode` `device` |
| 11b | `device_edited` (`mode: moved`) | **장비 이동** ← 새로 | #1648 · 장비 이동 L1 → 본딩1실 (잘못된 병합 해체, 2026-11-27) | 변경 | `mode` `device_id` `note` |
| 12 | `customer_deleted` | **삭제** | 구 공장 · 사업장 숨김 — 중복 등록 | 변경 | `kind` `reason` `name` |
| 13 | `customer_restored` | **복구** | 구 공장 · 사업장을 되돌렸습니다 | 변경 | `name` `kind` |
| 14 | `company_delete_requested` | **삭제 요청** | 하나무역 · 대리점과 중복 등록 | 사건 | `name` `reason` |
| 15 | `lead_recalled` | **리드 회수** | L-2026-031 · 번호를 반납했습니다 — 중복 | 리드 | `reason` |
| 16 | `lead_restored` | **리드 복구** | L-2026-031 · 번호를 되돌렸습니다 | 리드 | `lead_no` |
| 17 | `lead_unassignable` | **배정 불가** | L-2026-031 · 담당 지역 없음 | 리드 | `reason` |
| 18 | `lead_converted` | **리드 전환** | L-2026-031 · 고객사로 전환되었습니다 | 리드 | `lead_no` |
| 19 | `lead_status_changed` | **리드 상태** | L-2026-031 · 진행 → 보류 · 예산 미정 | 리드 | `from` `to` `reason` |
| 20 | `quote_forecast_linked` | **포캐스트 연결** / 해제 | No.CMJ20261104-A · 대성 CMM 1대 에 걸었습니다 | 변경 | `forecast` `quote_no` |
| 21 | `quote_dealer_moved` | **견적 이관** ← 새로 | CMJ20261104-A 외 4 · 견적 5건을 대리점 칸으로 옮겼습니다 — 사명 칸에… | 변경 | `quotes` `reason` |
| 22 | `holding_started` | **홀딩 시작** | CONTOURECORD1600GH · 부품 대기 | 일 | `device` `title` `reason` `owner` |
| 23 | `holding_resolved` | **홀딩 해제** | CONTOURECORD1600GH · 부품 입고 | 일 | `device` `title` `reason` `owner` |
| 24 | `forecast_created` | **포캐스트 생성** | 대성 CMM 1대 · ₩48,000,000 | 포캐스트 | `title` `amount_text` `owner` |
| 25 | `forecast_stage_changed` | **포캐스트 단계** | 대성 CMM 1대 · 견적제출 → 협상 | 포캐스트 | `title` `from_stage` `to_stage` `owner` |
| 26 | `forecast_closed` | **포캐스트 수주**(결과를 라벨에 쓴다) | 대성 CMM 1대 · ₩48,000,000 | 포캐스트 | `result` `title` `reason` `amount_text` `owner` |
| 27 | `repair_received` | **수리 입고** | SURFCOM480A · 측정값 튐 | 일 | `item` `symptom` `owner` |
| 28 | `repair_shipped` | **수리 출고** | SURFCOM480A · 센서 교체 후 출고 | 일 | `item` `note` `owner` |
| 29 | `inquiry_created` | **의뢰서 작성** | INQ-2026-114 · 정기 교정 문의 | 일 | `inquiry_no` `subject` `owner` |
| — | **모르는 종류** | **기타** | `something_new_20261201` | 사건 | `reason` `note` 만 꺼낸다 |

**어디에 쓰나** — 29가지 가운데 **27가지는 코드**(`lib/customerEvents.ts` 를 지나는
service role 라우트)가 쓰고, **둘은 SQL** 이 쓴다:
`quote_dealer_moved`(`db/hanamuyeok_quotes_move_20261128.sql`)와
`device_edited`+`mode:'moved'`(`db/lk_devices_move_20261127.sql`).

---

## 다시 안 생기게

`scripts/event-label-check.js` (검사 27개)를 두었다. 키도 서버도 없이 돈다.

| 보는 것 | |
|---|---|
| ① | `CustomerEventType` 의 모든 종류에 `eventLine` 의 `case` 가 있다 (양쪽 모두) |
| ② | 묶음 넷에 타입 밖의 값이 없다 · 묶음 밖 종류를 찍어 둔다 |
| ③ | **`db/*.sql` 을 읽어** customer_events 에 넣는 종류가 타입 안에 있는지 본다 |
| ④ | `default` 에 `JSON.stringify` 가 없고 「기타」로 적는다 |
| ⑤ | **실제로 불러 본다** — 모든 종류를 **빈 payload 로** 불러도 라벨이 서고 JSON 이 새지 않는다 |

③이 이번 구멍을 잡는 자리다 — SQL 이 새 종류를 쓰면 그 커밋에서 바로 걸린다.
