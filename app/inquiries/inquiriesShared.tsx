'use client'

// 의뢰서 화면의 **치수 · 레일 CSS · 작은 부품 · 표 모양** (2026-12-04, 낮 6부에 옮겼다).
//
//   app/inquiries/page.tsx 는 1,570줄이었다. 화면 함수 밖에 있던 것들을 옮긴다 —
//   이름과 몸은 그대로다(export 가 붙었을 뿐이다).
//
//     · 치수 — MOTION_MS·MOTION_EASE·COL·FLEX_*·HEAD_PAD
//     · 레일 CSS — SHELL_CSS (@container 로 좁은 화면에서 가로 탭으로 떨어진다)
//     · 작은 부품 — Clip(첨부 클립 SVG) · Hi(검색어 굵게)
//     · 표·라우트 응답의 모양 — ListRow·MadeInquiry·RegisteredInquiry·Counter·PickEngineer
//     · 작은 함수와 문구 — dateText·draftingDays·STALE_DAYS·REPLY_COLOR·PEEK_NOTICE
//     · 입력칸 모양 — fieldStyle·labelStyle
//
//   ⚠ 이 파일에는 **직접 hex 가 하나도 없다** — 색은 전부 토큰에서 온다
//     (components/common/ui · lib/inquiries). 그래서 옮겨도 「직접 hex 가 있는 파일」
//     수(arch 규칙 3)가 늘지 않는다. 화면에 남은 hex 네 자리는 그대로 두었다.

import type React from 'react'
import { daysBetween } from '@/lib/date'
import { BORDER, CARD_BG, MUTED, NEUTRAL_BG, TEXT } from '@/components/common/ui'
import { INQUIRY_DIRECTION_COLOR, type InquiryType } from '@/lib/inquiries'
import { splitHighlight } from '@/lib/inquirySearch'
import { R } from '@/lib/radius'

/** 결재 화면과 같은 전환 기준. 두 화면의 레일이 다르게 움직이면 어색하다. */
export const MOTION_MS = 140
export const MOTION_EASE = 'cubic-bezier(0.4, 0, 0.2, 1)'

/** 표 열 폭 — 머리와 행이 같은 값을 써야 줄이 맞는다(결재 화면과 같은 방식). */
// 상태 칸은 「작성 중 N일째」 + 「작성 완료」 버튼이 한 줄에 들어갈 만큼 넓다.
/**
 * 열 폭. 머리 줄과 행이 **이 상수 하나**를 함께 쓴다 — 두 벌이면 한쪽만 고쳐져 줄이 어긋난다.
 *   no·status·reply·person·date — 고정 폭(flexShrink: 0)
 *   업체명·내용 — 남는 폭을 나눠 쓴다(flex). 내용이 더 넓다(title 1 : content 1.6).
 * status 는 「작성 중 N일째」가 「작성 중」으로 짧아진 만큼 176 → 128 로 줄였다
 * ([작성 완료] 버튼이 라벨 바로 뒤에 붙는 폭까지 계산한 값이다).
 */
export const COL = { no: 156, status: 128, reply: 92, person: 112, date: 92, gap: 10 }

/** 업체명 : 내용 의 폭 비율. 내용이 길어 더 넓게 준다. */
export const FLEX_TITLE = 1
export const FLEX_CONTENT = 1.6
/** 카드 좌우 여백(16) + 행 좌우 여백(12). 머리는 카드 끝까지 늘이고 글자만 행과 맞춘다. */
export const HEAD_PAD = 28

/**
 * 화면 안 레일 + 본문.
 *
 * container-type 이 있어야 @container 가 동작한다 — 이 줄이 빠지면 좁은 화면에서
 * 레일이 가로 탭으로 떨어지지 않고 180px 인 채로 본문을 밀어낸다.
 */
export const SHELL_CSS = `
  .iq-shell { container-type: inline-size; }
  .iq-body { display: flex; gap: 12px; align-items: flex-start; }
  .iq-rail { width: 180px; flex-shrink: 0; display: flex; flex-direction: column; gap: 2px; }
  .iq-main { flex: 1; min-width: 0; }
  /* 다음 사용 번호 카드 — 열 수를 폭 구간마다 못 박는다.
     auto-fit/minmax 로 두면 폭에 따라 5+1, 4+2 처럼 마지막 줄이 어중간하게 남는다.
     6 의 약수(6·3·2)만 써서 어느 구간에서도 줄이 꽉 찬다. */
  .iq-cards { display: grid; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @container (min-width: 620px) { .iq-cards { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @container (min-width: 1040px) { .iq-cards { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
  /* 한 종류만 볼 때는 카드 하나가 가로를 다 쓴다(번호를 더 크게 보여 준다). */
  .iq-cards.one { grid-template-columns: minmax(0, 1fr); }
  /* 전화기 폭 — 카드를 **세로로 쌓는다**. 2열로 두면 카드 하나가 180px 밑으로 내려가
     「기존 번호 등록」 단추와 번호가 같이 끼인다(2026-11-26 실측). */
  @container (max-width: 480px) { .iq-cards, .iq-cards.one { grid-template-columns: minmax(0, 1fr); } }
  .iq-typebtn { transition: background ${MOTION_MS}ms ${MOTION_EASE}; }
  .iq-typebtn:hover { background: ${NEUTRAL_BG}; }
  /* 접수 창구 안내 — 종류 필터가 아니라 모달을 여는 항목이다. 아래 「전체」와 가는 선으로 가른다.
     라벨이 길어 한 줄에 안 들어가면 두 줄로 넘긴다(말줄임하면 무슨 항목인지 알 수 없다). */
  .iq-desk { white-space: normal; text-align: left; line-height: 1.4; }
  .iq-deskwrap { padding-bottom: 6px; margin-bottom: 6px; border-bottom: 1px solid ${BORDER}; }
  @container (max-width: 900px) {
    /* 가로 탭이 되면 선을 오른쪽으로 옮기고, 맨 앞에서 밀리지 않게 한다. */
    .iq-deskwrap { padding: 0 6px 0 0; margin: 0 6px 0 0; border-bottom: none; border-right: 1px solid ${BORDER}; flex-shrink: 0; }
    .iq-desk { white-space: nowrap; }
  }
  @container (max-width: 900px) {
    /* 세로로 쌓으면 align-items 를 **stretch 로 되돌려야** 한다. flex-start 를 그대로 두면
       세로 방향에서는 그것이 **폭을 내용에 맞추라**는 뜻이 되어, 본문이 창보다 넓어진다
       (2026-11-26 실측: 폰에서 .iq-cards 가 619px 로 고정되고 257px 가 삐져나왔다).
       width 100% 를 함께 못 박는다 — stretch 만으로는 min-content 보다 작아지지 않는다. */
    .iq-body { flex-direction: column; align-items: stretch; }
    .iq-main { width: 100%; max-width: 100%; }
    .iq-rail { width: 100%; flex-direction: row; overflow-x: auto; gap: 4px; align-items: center; }
    .iq-typebtn { width: auto !important; flex: 0 0 auto; }
    /* 「내용」과 「담당자」 열을 접는다 — 남는 폭을 업체명이 혼자 쓴다(flex 라 가로 스크롤이 없다).
       담당자를 함께 접는 이유: 회신 열이 늘면서 고정 열 합이 커졌다. 두 열을 접으면 합이
       468 + gap 40 = 508px 로, 회신 열이 없던 때(576px)보다 오히려 작아 더 좁은 폭까지 버틴다.
       담당자를 고른 이유는 행을 누르면 상세에서 바로 보이는 값이기 때문이다(번호·업체명·상태·회신은 아니다).
       !important — 칸에 안쪽 배치용 인라인 display 가 있어 그냥 두면 이 규칙을 이긴다
       (쇼룸 사용 기록 표가 같은 이유로 !important 를 쓴다). */
    .iq-content, .iq-person { display: none !important; }
  }
  /* 전화기 폭 — 고정 열 네 개(번호 156 · 상태 128 · 회신 92 · 발행일 92)와 gap 40 을 합치면
     468 + 40 = 508px 이라(컨테이너 564px) 그보다 좁으면 칸이 삐져나가 가로 스크롤이 생긴다.
     그래서 분기를 570px 에 둔다 — 위 단계가 버티는 564px 보다 커서 두 단계가 틈 없이 맞물린다.
     발행일을 접고(번호가 날짜를 품고 있다 — BY26-81-007 의 26 이 연도다) 번호가 줄어들 수 있게 한다.
     !important — 칸의 인라인 width·flexShrink 를 이겨야 한다(스타일시트의 !important 가 인라인을 이긴다).
     이렇게 두면 번호가 말줄임으로 줄어들어 **어떤 폭에서도 넘치지 않는다**. */
  @container (max-width: 570px) {
    .iq-date { display: none !important; }
    .iq-no { flex: 0 1 auto !important; min-width: 0 !important; }
  }
  @media (prefers-reduced-motion: reduce) {
    .iq-shell, .iq-shell * { transition: none !important; animation: none !important; }
  }
`

/** 목록 한 줄. engineers 는 제약 이름을 명시해 가져온다(아래 SELECT 주석 참고). */
/**
 * 목록 한 줄 — DB 함수 search_inquiries 가 돌려주는 모양 그대로다
 * (inquiries_search_function.sql). 담당자 이름은 조인해서 평평하게 온다.
 *
 * 임베드(engineers!…)를 쓰지 않는다. 한 페이지만 받아 오는 일이라 함수 쪽에서 조인하는 편이
 * 단순하고, 검색에 쓰는 발췌·맞은 파일명도 같은 함수가 함께 만들어 준다.
 */
export type ListRow = {
  id: string
  inquiry_no: string
  title: string | null
  status: string
  inquiry_type: string
  seq: number
  issued_date: string
  created_by: number | null
  owner_name: string | null
  owner_position: string | null
  /** 검색어가 내용 기록 본문에서 걸렸을 때의 발췌. 아니면 null. */
  snippet: string | null
  /** 검색어가 걸린 첨부 파일명(최대 3개). 검색어가 없으면 빈 배열. */
  match_files: string[]
}

export const dateText = (ymd: string | null): string => (ymd ? ymd.replace(/-/g, '.') : '')

/** 회신 뱃지 색 — 상세 카드의 회신 뱃지와 **같은 토큰**이다(lib/inquiries.ts). */
export const REPLY_COLOR = INQUIRY_DIRECTION_COLOR.received

/** 첨부 클립 — lucide 모양의 인라인 SVG(패키지는 쓰지 않는다). 결재 목록의 것과 같은 모양이다. */
export function Clip() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke={MUTED} strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  )
}

/**
 * 검색어가 맞은 조각을 굵게. 색을 새로 만들지 않고 굵기만 바꾼다(디자인 규칙).
 * 자르는 규칙은 lib/inquirySearch.ts 의 splitHighlight 하나뿐이다 — 정규식 특수문자도 안전하다.
 */
export function Hi({ text, words }: { text: string; words: string[] }) {
  if (words.length === 0) return <>{text}</>
  return (
    <>
      {splitHighlight(text, words).map((p, i) => (
        p.hit
          ? <b key={i} style={{ fontWeight: 800, color: TEXT }}>{p.text}</b>
          : <span key={i}>{p.text}</span>
      ))}
    </>
  )
}

/**
 * 작성 중인 건이 며칠째인지. 발행 당일이 1일째다.
 * 날짜 계산은 KST 기준이다 — 서버·브라우저 시간대를 타면 하루가 밀린다(lib/date.ts 머리말).
 */
export const draftingDays = (issuedDate: string, today: string): number => daysBetween(issuedDate, today) + 1

/**
 * 며칠째부터 흐리게 볼 것인가. 오래 붙잡고 있는 건을 눈에 띄게 하려는 것이라
 * 자동으로 상태를 바꾸거나 목록에서 빼지 않는다 — 사람이 보고 판단할 몫이다.
 */
export const STALE_DAYS = 7

/** 발급된 의뢰서 — 라우트가 돌려주는 값 중 화면이 쓰는 것만. */
export type MadeInquiry = { inquiry_no: string }

/** 등록된 의뢰서 — 첨부를 붙이려면 id 가, 알림 문구에는 번호가 필요하다. */
export type RegisteredInquiry = { id: string; inquiry_no: string }

/** peek 이 돌려주는 종류별 카운터. */
export type Counter = { type: InquiryType; period_key: string; last_seq: number; next_seq: number }

/** 담당자 고르기 — 기존 모달들과 같은 모양(engineer_id·name·position·resigned_date). */
export type PickEngineer = { engineer_id: number; name: string | null; position: string | null; resigned_date: string | null }

/** 안내판 문구. 이 번호가 예약이 아니라는 점을 분명히 한다. */
export const PEEK_NOTICE =
  '이 번호는 예약이 아닙니다. 번호를 쓰기 전에 작성하기 버튼으로 먼저 점유하세요. '
  + '점유하면 번호가 다른 사람에게 나가지 않습니다.'

export const fieldStyle: React.CSSProperties = {
  width: '100%', padding: '9px 10px', border: `1px solid ${BORDER}`, borderRadius: R.icon,
  fontSize: 13, color: TEXT, background: CARD_BG, outline: 'none', boxSizing: 'border-box',
  fontFamily: 'inherit',
}
export const labelStyle: React.CSSProperties = {
  fontSize: 11, fontWeight: 700, color: MUTED, marginBottom: 5, display: 'block',
}
