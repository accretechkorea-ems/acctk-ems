# 브라우저 실측 — 2026-12-04 06:26

모드 **start (next start)** · 주소 http://localhost:3107 · 브라우저 Chromium(playwright ^1.64.1)

재는 값: ① 문서 TTFB ② 새로 받은 JS ③ 자료 요청 수(supabase+/api)와 중복 ④ 가장 느린 요청
⑤ 자료 요청 첫 시작→마지막 끝 ⑥ 직렬(앞 요청이 끝난 뒤 시작한 것) 수.

「새 JS」는 **그 화면에서 처음 받은** 스크립트만이다 — 공통 덩어리는 먼저 열어 본 화면에서
이미 받아 브라우저 캐시에 있다(그래서 0KB 인 화면이 있다). 「중복」은 같은 조회가 두 번 이상
나간 횟수의 합이고, URL 은 **파라미터 이름까지** 같아야 같은 것으로 센다(값은 적지 않는다).

## 화면

| 묶음 | 화면 | 경로 | TTFB | 새 JS | 자료 요청 | 중복 | 네트워크 완료 | 직렬 | 가장 느린 요청 |
|---|---|---|---|---|---|---|---|---|---|
| 주 메뉴 | 홈 | `/dashboard` | 224ms | 0KB | 18 | — | 736ms | 4 | /api/snippets 579ms |
| 주 메뉴 | 알림 | `/notifications` | 242ms | 5KB | 5 | — | 372ms | 2 | /api/approval ?box 299ms |
| 주 메뉴 | 전자결재 | `/approval` | 244ms | 42KB | 8 | — | 734ms | 2 | /api/approval/done ?scope 556ms |
| 대시보드 | 20 대시보드 | `/repair/dashboard` | 268ms | 167KB | 7 | — | 555ms | 2 | /api/repair-quotes ?revenue 352ms |
| 대시보드 | 80 대시보드 | `/dashboard/80` | 267ms | 41KB | 18 | — | 880ms | 4 | /api/task 593ms |
| 대시보드 | 활동 현황 | `/activity` | 245ms | 27KB | 10 | — | 485ms | 5 | /api/approval ?box 290ms |
| 고객 | 고객사 목록 | `/` | 187ms | 152KB | 18 | — | 1,013ms | 2 | /api/lost-gate 523ms |
| 고객 | 20 수리 | `/repair` | 144ms | 0KB | 8 | — | 882ms | 2 | /api/quote-repair-info 661ms |
| 고객 | 쇼룸 | `/showroom` | 120ms | 53KB | 19 | — | 1,082ms | 4 | /storage/v1/render/image/sign/device-images/default_SNEX100.png ?token 486ms |
| 고객 | 의뢰서 | `/inquiries` | 125ms | 42KB | 11 | — | 572ms | 3 | /api/inquiry 497ms |
| 영업 | 리드 | `/leads` | 125ms | 31KB | 8 | — | 251ms | 2 | /api/approval ?box 183ms |
| 영업 | 포캐스트 | `/pipeline` | 215ms | 84KB | 16 | — | 540ms | 1 | /api/task 540ms |
| 영업 | 견적서 | `/quote` | 173ms | 551KB | 11 | — | 518ms | 2 | /api/approval ?box 326ms |
| 영업 | 접촉 보고서 | `/contact/semi` | 269ms | 14KB | 6 | — | 577ms | 2 | /api/semi-contact/projects 499ms |
| 주문 | 발주 | `/purchase` | 116ms | 29KB | 8 | — | 243ms | 2 | /api/approval ?box 176ms |
| 주문 | 재고 | `/inventory` | 208ms | 20KB | 9 | — | 464ms | 2 | /api/approval ?box 277ms |
| 하단 | 건의사항 | `/suggestions` | 243ms | 9KB | 6 | — | 449ms | 1 | /api/approval ?box 298ms |
| 관리 | 실적 현황 | `/sales` | 119ms | 60KB | 12 | — | 299ms | 1 | quotes(*,engineers!quotes_engin…) ?order 197ms |
| 관리 | 관리 | `/admin` | 225ms | 47KB | 5 | — | 565ms | 1 | /api/approval ?box 484ms |
| 고객 | 고객사 상세 (목록 첫 줄) ⚠ | `/` | —ms | 0KB | 0 | — | 0ms | 0 | — |
| 고객 | 의뢰서 상세 (목록 첫 줄) | `/inquiries/3a96bb5e-ce8a-44aa-8786-173f5a9922b7` | —ms | 25KB | 3 | — | 88ms | 0 | inquiries(id,inquiry_no,inquiry_ty…) ?id 86ms |

## 탭 전환

| 화면 | 동작 | 걸린 시간 | 자료 요청 | 중복 | 네트워크 | 비고 |
|---|---|---|---|---|---|---|
| 알림 | 탭: 안 읽음 | 요청 없음(화면에서만 거른다) | 0 | — | 0ms |  |
| 알림 | 탭: 전체 | 요청 없음(화면에서만 거른다) | 0 | — | 0ms |  |
| 전자결재 | 탭: 기결 | 요청 없음(화면에서만 거른다) | 0 | — | 0ms |  |
| 전자결재 | 탭: 상신 | 요청 없음(화면에서만 거른다) | 0 | — | 0ms | 금지어 「상신」 — 누르지 않는다 |
| 전자결재 | 탭: 참조 | 4090ms | 1 | — | 255ms |  |
| 전자결재 | 탭: 미결 | 4101ms | 1 | — | 301ms |  |

## 모달

| 화면 | 모달 | 열리기까지 | 자료 요청 | 중복 | 네트워크 | 비고 |
|---|---|---|---|---|---|---|
| 홈 | 내 견적 (전체 탭) | 62ms | 4 | — | 577ms |  |
| 홈 | 내 실적 → 월별 그래프 | 4ms | 0 | — | 0ms | 화면에 없다 |
| 실적 현황 | 담당자 → 월별 그래프 | 3ms | 0 | — | 0ms | 화면에 없다 |

## 중복 요청 (같은 URL·메서드가 한 화면에서 두 번 이상)

없다.

## 가장 느린 요청 10개

| 화면 | 요청 | 시간 | 종류 |
|---|---|---|---|
| 20 수리 | /api/quote-repair-info | 661ms | api |
| 80 대시보드 | /api/task | 593ms | api |
| 80 대시보드 | /api/snippets | 592ms | api |
| 홈 | /api/snippets | 579ms | api |
| 20 수리 | /api/repair-quotes ?quote_ids | 560ms | api |
| 전자결재 | /api/approval/done ?scope | 556ms | api |
| 포캐스트 | /api/task | 540ms | api |
| 고객사 목록 | /api/lost-gate | 523ms | api |
| 홈 | /api/task | 512ms | api |
| 접촉 보고서 | /api/semi-contact/projects | 499ms | api |

## 일부러 열지 않은 모달 (읽기 전용 규칙)

| 화면 | 모달 | 이유 |
|---|---|---|
| 견적서 | 장비 구성 선택 | 견적 분류·양식을 먼저 골라야 단추가 열린다 — 고르는 것은 입력이다 |
| 견적서 | 템플릿 저장 | 저장 모달이다(쓰기 직전) |
| 견적서 | 품목 검색 | 검색창에 글자를 넣어야 결과가 나온다 |
| 고객사 상세 | 고객사 수정 · 장비 추가 · 서비스 추가 | 전부 입력 폼이다. 열기만 해도 되지만 그 안의 단추가 쓰기라 아예 건드리지 않는다 |
| 전자결재 | 결재선 지정 | 상신 흐름 안에서만 열린다(상신은 쓰기) |
| 관리 | 가격표 등록 | 파일 업로드 모달이다 |
| 의뢰서 | 의뢰서 작성 | 등록 폼이다 |
| 포캐스트 | 포캐스트 추가 | 등록 폼이다 |
| 80 대시보드 | 포캐스트 수정 · 홀딩 처리 | 줄을 누르면 고치는 폼이 열린다(OpportunityModal·HoldingModal) |
| 20 대시보드 | (없음) | 모달이 없는 화면이다 — 숫자와 그래프만 있다 |
