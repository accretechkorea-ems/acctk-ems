# 시안 (design)

여기 있는 것은 **모양을 정하는 그림과 쪽**이다. 돌아가는 코드가 아니다 —
`deal-detail.html` 은 브라우저로 열어 보기만 하고, 값(크기·간격·글자 크기)만 코드로 옮긴다.

| 파일 | 무엇 | 코드 쪽 |
|---|---|---|
| `deal-detail.png` · `deal-detail.html` | 포캐스트 상세 모달 **V2** (2026-11-30) | `components/forecast/DealDetailModal.tsx` |
| `opp-create.html` · `opp-create.png` — **아직 이 폴더에 없다** | 포캐스트 **등록 창 V2** (2026-11-30). 그림이 없어 **지시문에 적힌 사양**(폭 1100 · 좌 440 두 칸 · 칸 차례)으로 만들었다. 그림이 들어오면 간격·글자 크기를 그때 맞춘다 | `components/forecast/OpportunityCreateModal.tsx` |

⚠ **시안의 hex 색은 모양 확인용이다.** 코드에는 `lib/textTokens.ts` 의 글자 토큰과
`lib/categoryColors.ts` 의 `CHART_COLORS` 만 쓴다(.claude/rules/design-system.md —
「표에 없는 hex 신규 생성 금지」). 시안과 코드의 색이 조금 다른 것은 그 까닭이다.
