# 구현 여부 조사 — 다섯 가지 (2026-12-03, 4절)

지난 회차들에서 「하기로 한」 다섯을 **코드로** 확인했다. 결론부터 —
**다섯 다 들어가 있다. 오늘 새로 구현한 것은 없다.**

| # | 기능 | 판정 | 어디에 |
|---|---|:-:|---|
| ① | 문구함 | **있음** | `lib/snippets.ts` · `/api/snippets` · 내 정보 탭(`app/account/page.tsx:99` → `components/account/MySnippets.tsx`) · 홈 카드(`components/dashboard/MySnippetCard.tsx`) · 입력 칸에서 고르기(`components/common/SnippetPicker.tsx` — 서비스 등록·수정, 반도체 접촉 보고서) |
| ② | 견적 작성 키보드 흐름 + mailto | **있음** | 차례는 `lib/quoteFocus.ts:35` 한 곳 — 회사 → (대리점이면) E.U → 수신인 → 가격표 검색. 마우스·키보드 **둘 다**에서 움직인다(`hooks/quote/useQuoteCustomer.ts:293`). mailto 는 `lib/quoteMail.ts` 이고 저장 창이 쓴다(`components/quote/QuoteSavedModal.tsx`). 하네스 `quote-focus-check` |
| ③ | 실패 견적 되돌리기 | **있음** | `/api/quote-revive` — 관리 메뉴 권한(= admin 이상)만. `revived_at` 을 찍고 **유효기간 기준일이 `coalesce(revived_at, quote_date)`** 로 바뀐다(되돌린 날부터 다시 1개월). 자국은 note 끝의 「[되돌림 …]」 한 줄 + `quote_revived` 관리 사건 |
| ④ | 발주 페이지 50건 쪽나누기 | **있음** | `lib/pager.ts:10` `PAGE_SIZE = 50` · 공용 부품 `components/common/Pager.tsx` · `app/purchase/page.tsx:24·261` |
| ⑤ | 담당자 등록 → 「명함첩에도 등록할까요?」 | **있음** | `hooks/customer/useContactCrud.ts:80` — 담당자를 담은 **뒤에 묻는다**(사업장 값이 있을 때만). OCR 로 읽는 길도 그 창에 있다(`components/customer/modals/ContactAddModal.tsx:44` 의 `useCardOcr`) |

## 왜 「당시 결정대로」 다시 보지 않았나

다섯 다 **그 결정대로** 들어가 있었다. 한 가지만 적어 둔다 — ③의 「admin」은 이 저장소에
2026-12-01 까지 없던 등급이라 **관리 메뉴 권한**으로 읽고 있다(`/api/quote-revive` 머리말).
2026-12-02 에 `role` 셋(member·admin·super_admin)이 생겼으므로, 그 라우트의 문턱을
`roleOf(caller) !== 'member'` 로 바꾸는 것이 더 또렷하다 — **오늘은 바꾸지 않았다**.
지금 판정과 사람 집합이 거의 같고(관리 메뉴는 admin 이상에게 열린다), 문턱을 바꾸는 일은
「누가 무엇을 할 수 있나」를 건드리는 변경이라 혼자 밤에 돌릴 일이 아니다.
바꾼다면 5절의 「라우트 문턱 표」(로드맵 R-3)와 한 묶음이다.
