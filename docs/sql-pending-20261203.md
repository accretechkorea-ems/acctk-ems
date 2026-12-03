# 미적용 SQL 판정 — 지울 것 · 남길 것 · 돌려야 할 것 (2026-12-03)

> `db/*.sql` **75개** 가운데 `APPLIED.md` 가 「미적용」·「아직」으로 적은 **13개**를
> 운영 DB 로 **실제로 확인했다**(조회만). 결과: **기록이 네 건 틀렸다** — 미적용으로
> 적혀 있는데 **이미 적용돼 있다.**

## 한눈에

| 판정 | 수 | 무엇 |
|---|---|---|
| ✅ **이미 적용돼 있다 — 기록을 고친다** | **4** | business_cards_bulk · business_cards_en · devices_created_by · customers_soft_delete |
| 🗑 **지운다 — 할 일이 없다** | **2** | cards_fix_registrant · hanamuyeok_2574_event |
| ▶ **돌려야 한다** | **2** | analytics_prep(devices 부분) · devices_install_at |
| 📌 **남긴다 — 판단이 필요하다** | **3** | drop_dead_customer_columns · business_cards_drop_verified · lk_devices_move |
| ❔ **REST 로는 못 본다 — Kevin 이 콘솔에서** | **2** | devices_status_grant · quote_repair_photos_bucket |

---

## ✅ 이미 적용돼 있다 (기록을 고친다)

**어떻게 알았나** — 그 SQL 이 더하는 칸·값이 **지금 DB 에 있다.**

| 파일 | 재어 본 것 | 결과 |
|---|---|---|
| `business_cards_bulk_20261124` | `input_method = 'bulk'` 로 조회 | **된다**(명함 121장이 전부 `bulk`) |
| `business_cards_en_20261123` | `business_cards.name_en` select | **있다** |
| `devices_created_by_20261127` | `devices.created_by` select | **있다** |
| `customers_soft_delete_20261130` | `customers.deleted_by` select | **있다** |

> **왜 기록이 틀렸나** — 손으로 돌리고 손으로 적는 방식이라, 돌린 뒤 표를 고치지 않은
> 것이다. `APPLIED.md` 머리글에 「7건이 어긋났다」는 기록이 이미 있었다. **이 네 건이
> 그 여덟·아홉·열·열한 번째다.** 품질 평가의 「마이그레이션이 손이다」가 이것이다.

→ **할 일**: `APPLIED.md` 의 그 네 줄을 고친다(이 밤에 했다). **SQL 파일은 남긴다** —
재실행 안전하게 쓰여 있고, 새 환경을 세울 때 순서대로 돌릴 목록이기도 하다.

## 🗑 지운다 — 할 일이 없다

### `cards_fix_registrant_20261203` — **고칠 줄이 0건이다**

오늘 아침 쓴 파일이다(명함 4건의 등록자·사업부 정정). 그런데 지금 재어 보니 —

```
registered_name 이 빈 active 명함: 0건
```

그 사이에 **테스트 명함 232장이 콘솔에서 지워졌다**(`APPLIED.md` 의 cards_draft_cleanup
줄). 그 4건이 거기 들어 있었던 것으로 보인다. 지금 명함첩에 등록자가 빈 줄은 없다.

→ **돌리지 않는다.** 파일은 **남긴다** — [0단계] 조회가 「어긋난 줄 찾기」로 쓸모가 있고,
같은 일이 또 생기면 그때 쓴다. `APPLIED.md` 에 「돌릴 것이 없었다」로 적는다.

### `hanamuyeok_2574_event_20261130` — **합치기가 이미 끝났다**

`customers.customer_id = 2574`(하나무역)가 **2026-11-29 에 소프트 삭제**돼 있다 —
합치기는 `hanamuyeok_quotes_move_20261128`(2026-11-29 · 대체 적용)로 끝났다.
남은 것은 **사건 기록 한 줄**뿐이고, 그 줄이 없어도 아무 화면이 틀어지지 않는다.

→ **돌리지 않는다.** 기록만을 위한 UPDATE 는 한 달이 지난 뒤에 넣을 값이 아니다
(그때의 `occurred_at` 을 지금으로 적으면 그것이 더 틀린 기록이다).

## ▶ 돌려야 한다

### `analytics_prep_20261203` — **customers 만 적용됐고 devices 가 남았다**

```
customers.created_at  가장 작은 값 "2026-03-19T10:51:30+00"  → **timestamptz 로 바뀌었다**
devices.install_date  "1"~"12" 이 1,101줄                      → **text 그대로**
```

`[2단계]`의 ①(customers)은 **12-03 에 적용됐다.** ②③(devices·service_history)은 **일부러
돌리지 않았다** — `install_date` 가 「달만」이라 `to_timestamp_or_null` 이 전부 null 로
만들어 버린다(1,101줄). 그 자리는 아래 새 파일이 맡는다.

→ **할 일**: `analytics_prep` 의 ②③ 블록은 **돌리지 않는다**. `APPLIED.md` 에
「일부 적용 · devices 는 install_at 쪽으로」라고 적는다.

### `devices_install_at_20261204` — **새로 쓴 것** (아직)

`install_at timestamptz` + `install_day_known boolean` 한 쌍으로 옮긴다.
세 꼴(달만 1,101 · `YYYY-MM` 59 · 날짜 214)을 규칙으로 가린다. 옛 칸은 지우지 않는다.
→ **Kevin 이 [0단계] 를 보고 돌린다.** 코드 수정안이 그 파일 [4단계]에 있다.

## 📌 남긴다 — 판단이 필요하다

### `drop_dead_customer_columns_20261126` — 칸 **넷을 지우는** SQL

`customers.total_revenue` 가 **아직 있다**(= 미적용이 맞다).
→ 지우기는 되돌릴 수 없다. **읽는 코드가 정말 없는지**를 먼저 세어야 한다.
그 조사가 이 밤의 [3-1]에 들어 있지 않았다(시간). **남긴다.**

### `business_cards_drop_verified_20261125` — `verified_at` 을 **지우는** SQL

`business_cards.verified_at` 이 **아직 있다**(= 미적용이 맞다).
→ 화면이 그 칸을 쓴다(`app/cards/page.tsx:59` 의 select, 「마지막 확인」 열).
**지금 지우면 그 열이 깨진다.** 열을 걷을지부터 정해야 한다. **남긴다.**

### `lk_devices_move_20261127` — 장비를 옮기는 SQL

`customer_id` 가 빈 장비가 **0건**이다 — 옮길 대상을 REST 로는 가릴 수 없었다
(어느 고객사에서 어디로 옮기는지는 파일을 읽어야 안다).
→ **Kevin 이 파일의 [0단계] 를 돌려 대상 수를 보고 판단한다.**

## ❔ REST 로는 못 본다

| 파일 | 왜 | 어떻게 보나 |
|---|---|---|
| `devices_status_grant` | **GRANT**(권한)다. PostgREST 로는 보이지 않는다 | SQL Editor 에서 `select * from information_schema.role_column_grants where table_name='devices'` |
| `quote_repair_photos_bucket` | **Storage 버킷**이다 | Supabase → Storage → 버킷 목록 |

---

## 그래서 — Kevin 이 아침에 할 것

1. **돌린다**: `devices_install_at_20261204.sql` ([0단계] → [2단계]).
2. **보기만**: 위 ❔ 둘을 콘솔에서 확인하고 `APPLIED.md` 에 한 줄.
3. **판단**: 📌 셋 — 지우는 SQL 둘은 「읽는 코드가 없나」를 먼저, `lk_devices_move` 는
   파일의 [0단계] 결과를 보고.
4. **안 돌린다**: 🗑 둘, 그리고 `analytics_prep` 의 ②③.

## 뿌리 — 왜 이 문서가 필요했나

**적용을 사람이 추적하기 때문이다.** 75개 파일을 손으로 돌리고 손으로 적으면 어긋난다 —
이번에 넷이 어긋났고, 지난번에 일곱이 어긋났다. `APPLIED.md` 자신이 그 해결책으로
**Supabase CLI**(`db push` 가 적용 기록을 DB 안에 남긴다)를 권하고 있다
(`docs/audit-2026-10.md` B1). **그것을 하는 것이 이 문서를 다시 쓰지 않는 길이다.**
