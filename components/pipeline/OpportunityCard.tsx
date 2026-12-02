'use client'

// 파이프라인 칸반 카드 — **다섯 줄**이다 (2026-11-26 묶음2 C3, 캔버스 Kanban 시안).
//
//   1행  회사 » 사업장 ────────────────────────────  굵게. 어느 집 건인지가 먼저다
//   2행  제목(품명)                                  한 줄 말줄임, 회색
//   3행  금액                                        굵게·액센트. 「4억 9,040만」(호버=전액)
//   4행  예정 2026 12월 ····· (아바타) 마지막 활동 N일 전
//   5행  띠 — 이번 달 마감(노랑) · 다음 할 일(늦으면 빨강)
//   (2026-11-30) 그 아래 있던 「＋ 할 일 · 견적 쓰기 · 단계 ▾ · 종료」 줄은 걷었다 —
//
//   전부 상세 모달 안에 있다(components/forecast/DealDetailModal.tsx).
//
// 왜 늘렸나 — 2026-10-28 에 세 줄로 줄였을 때 「언제까지·누가·다음에 무엇을」이 카드에서
// 빠졌다. 그래서 판을 보고도 다음 손이 정해지지 않아, 사람마다 모달을 한 장씩 열어 봤다.
//
// ── 흐림을 걷었다 (2026-11-27 야간3 0-1, 캔버스 KanbanDue A안) ───────────────
//   11-26 에는 14일 넘게 멎은 카드를 **흐리게**(opacity .55) 뒀다. 한 열에 열 장이 넘게
//   쌓이는 화면에서 그 흐림이 **대부분의 카드**에 걸려(실측 30장 중 22장) 판 전체가
//   뿌옇게 보였다 — 눈에 띄게 하려던 것이 오히려 다 같이 묻혔다. 지금은 **카드 전부
//   선명**하고, 멎었다는 사실은 4행의 「N일 전」 **글자만 빨갛게** 말한다.
//   대신 **지금 손이 가야 하는 것**을 띠로 올린다 — 이번 달 마감(노랑)이 그것이다.
//
// 카드 전체가 하나의 과녁이다 — 호버로만 보이던 단추를 손이 더듬어 찾을 일이 없다.

import { BLUE, BORDER, CARD_BG, NEUTRAL_BG, TEXT } from '@/components/common/ui'
import { TEXT_LABEL, TEXT_NOTE } from '@/lib/textTokens'
import {
  dueLabelOf, idleLabel, isDueThisMonth, isIdle, isTaskLate, krwFull, krwShort, nextTaskLabel,
  type NextTask,
} from '@/lib/forecastBoard'
import type { SalesOpportunity } from '@/components/customer/types'
import { R } from '@/lib/radius'

const MUTED = '#6b7280'
/** 늦은 할 일 · 멎은 활동 — 홈 할 일 카드의 「지남」과 같은 값이다. */
const LATE = '#b91c1c'
const LATE_BG = '#fee2e2'
/** 이번 달 마감 — 홈 할 일 카드의 「경고」와 같은 값이다(TodayCards 의 WARN). */
const DUE = '#92400e'
const DUE_BG = '#fef3c7'

type Props = {
  opp: SalesOpportunity
  /**
   * 카드를 누르면 **상세 모달**이 열린다 (2026-11-30).
   * 단계·실주·종료·견적 쓰기·할 일은 전부 그 안에 있다 — 카드는 읽는 것이다.
   */
  onOpen: () => void
  /** 1행에 적을 회사명(부모 줄의 이름). 비면 사업장명만 선다. */
  company: string
  /** 1행의 꼬리 — 사업장명. 비면 회사명만 선다. */
  site: string
  /** 마지막 활동으로부터 지난 날(lib/forecastBoard.ts 의 idleDaysOf). 모르면 null. */
  idleDays: number | null
  /** 5행에 적을 다음 할 일. 없으면 null — 「다음 할 일 없음」이 선다. */
  nextTask: NextTask | null
  /** 오늘('YYYY-MM-DD') — 할 일이 늦었는지 가린다. */
  today: string
}

export default function OpportunityCard({
  opp, onOpen, company, site, idleDays, nextTask, today,
}: Props) {
  const quoteCount = opp.quotes?.length ?? 0
  const owner = (opp.engineers?.name ?? '').trim()
  /** 「박상욱 책임」 — 직급이 없으면 이름만. 카드 제목 줄 오른쪽에 선다. */
  const ownerLabel = [owner, (opp.engineers?.position ?? '').trim()].filter(Boolean).join(' ')
  /**
   * 사업 칩 — 20(계측) · 80(반도체). 칸이 아직 없거나 비었으면 **칩이 서지 않는다**
   * (db/opportunity_business_20261202.sql, 2026-12-02).
   */
  const business = ((v) => (v === '20' || v === '80' ? v : ''))(
    String((opp as { business?: string | null }).business ?? '').trim(),
  )
  /** 14일 넘게 멎었나 — **카드를 흐리게 하지 않고** 4행 글자만 빨갛게 한다(0-1). */
  const stalled = isIdle(idleDays)
  const late = isTaskLate(nextTask, today)
  /** 예정 월이 **이번 달**인가 — 5행 위에 노란 띠가 선다(0-2). */
  const dueSoon = isDueThisMonth(opp.expected_close, today)
  const name = [company, site].map(v => v.trim()).filter(Boolean)
  const fullName = name.join(' » ')

  return (
    /* 호버·키보드 포커스는 **공용 링**이다(2026-11-26 묶음2 D).
       ⚠ **흐림(opacity)은 2026-11-27 에 걷었다**(야간3 0-1) — 카드는 전부 선명하다. */
    <div
      className="pl-card ems-pick"
      style={{
        background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: R.control,
        padding: '10px 12px',
      }}
    >
      {/* 1~3행 — 누르면 상세가 열린다(카드에서 가장 넓은 과녁). */}
      <button
        onClick={onOpen}
        style={{
          display: 'block', width: '100%', minWidth: 0, textAlign: 'left',
          padding: 0, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
        }}
      >
        {/* 1행 — 회사 » 사업장 ····· **담당자**(2026-11-28, 야간4 3-3).
            담당은 이니셜 동그라미였다. 두 글자로는 누구인지 **알아맞혀야** 했고, 같은
            성씨가 둘이면 알 수도 없었다. 이름을 그대로 적는다 — 「박상욱 책임」.
            제목 줄 오른쪽인 까닭: 카드에서 가장 먼저 읽는 것이 「어디의 무엇」이고,
            그 다음이 「누구 것」이다. 아래 줄은 **날짜 둘**만 남아 한눈에 읽힌다. */}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0 }}>
          <div
            title={fullName || '-'}
            style={{
              flex: 1, minWidth: 0,
              fontSize: 13, fontWeight: 700, color: TEXT, lineHeight: '18px',
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            }}
          >
            {name.length === 0 ? '-' : (
              <>
                {name[0]}
                {/* 사업장명은 **회사명과 같은 색·굵기**다 — 둘이 한 이름이다(2026-11-30, 단건 3).
                    회색으로 눕히면 사업장이 곁다리로 읽히는데, 어느 집 건인지는 사업장까지
                    읽어야 정해진다. 흐린 것은 **「»」 하나**뿐이다(이음새라 글자가 아니다).
                    여기서 색을 적지 않는 것이 핵심이다 — 감싼 div 의 TEXT·700 을 그대로 물려받는다. */}
                {name[1] && <><span style={{ color: MUTED }}>{' » '}</span>{name[1]}</>}
              </>
            )}
          </div>
          <span
            title={ownerLabel || '담당 없음'}
            style={{
              flexShrink: 0, fontSize: 11, color: TEXT_LABEL, fontWeight: 600,
              whiteSpace: 'nowrap', maxWidth: 96, overflow: 'hidden', textOverflow: 'ellipsis',
            }}
          >
            {ownerLabel || '담당 없음'}
          </span>
        </div>

        {/* 2행 — 품명·제목 ····· **사업 칩**(2026-12-02).
            20(계측)·80(반도체)이 한 판에 섞여 서므로 카드에서 가려져야 한다. 칸이 비었거나
            아직 없는 DB 에서는 칩이 서지 않는다 — 모르는 것을 한쪽으로 적지 않는다.
            중립 배경 칩 하나다(상태색 틴트를 쓰지 않는다 — 디자인 표). */}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0, marginTop: 1 }}>
          <div
            title={opp.title}
            style={{
              flex: 1, minWidth: 0,
              fontSize: 12, color: TEXT_NOTE, lineHeight: '16px',
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            }}
          >
            {opp.title}
          </div>
          {business && (
            <span title={`사업 ${business}`} style={{
              flexShrink: 0, padding: '1px 7px', borderRadius: R.pill, background: NEUTRAL_BG,
              fontSize: 11, fontWeight: 700, color: TEXT_LABEL, lineHeight: 1.5,
            }}>{business}</span>
          )}
        </div>

        {/* 3행 — 금액. 「1억 2,600만」까지만 적고 **전체 자릿수는 호버**로 본다(K2).
            전에는 compactKRW 의 「1.3억」이었는데, 1억 3천만과 1억 2천 5백만이 같게 보였다. */}
        <div
          title={krwFull(opp.expected_amount)}
          style={{ fontSize: 15, fontWeight: 700, color: BLUE, lineHeight: '20px', marginTop: 2 }}
        >
          {krwShort(opp.expected_amount)}
        </div>
      </button>

      {/* 4행 — 예정월 ····· 담당 이니셜 + 마지막 활동 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, minWidth: 0 }}>
        {/* 「예정」은 **dueLabelOf 가 들고 있다**(lib/forecastBoard.ts) — 여기서 한 번 더
            적어 「예정 예정 2026 12월」이 되어 있었다(2026-11-30, 단건 5). 아래 194줄의
            title 은 처음부터 함수 값만 쓰고 있었다. 말은 한 곳에서만 만든다. */}
        <span style={{ fontSize: 11, color: MUTED, whiteSpace: 'nowrap', flexShrink: 0 }}>
          {dueLabelOf(opp.expected_close)}
        </span>
        {quoteCount > 0 && (
          <span
            title={`연결된 견적 ${quoteCount}건`}
            style={{
              flexShrink: 0, fontSize: 10, fontWeight: 700, color: BLUE,
              background: NEUTRAL_BG, borderRadius: R.pill, padding: '1px 7px', lineHeight: '16px',
            }}
          >
            견적 {quoteCount}
          </span>
        )}
        <span style={{ flex: 1, minWidth: 0 }} />
        {/* 담당 이니셜 동그라미는 **걷었다**(2026-11-28, 야간4 3-3) — 이름이 제목 줄로 갔다.
            이 줄에는 **날짜 둘**만 남는다: 언제 닫히나 · 마지막으로 움직인 게 언제인가.
            멎었으면(14일 초과) **이 글자만** 빨갛다 — 카드를 흐리게 하는 대신이다(0-1). */}
        <span
          title={stalled ? `${idleLabel(idleDays)} — 14일 넘게 활동이 없습니다` : undefined}
          style={{
            fontSize: 11, whiteSpace: 'nowrap', flexShrink: 0,
            color: stalled ? LATE : MUTED, fontWeight: stalled ? 600 : 400,
          }}
        >
          마지막 활동 {idleLabel(idleDays)}
        </span>
      </div>

      {/* 5행 위 — **이번 달 마감** 띠(0-2). 다음 할 일 띠와 **같은 자리·같은 모양**이고
          바탕만 노랗다. 지난 할 일 빨간 띠가 있으면 **둘 다 쌓인다** — 「이번 달에 닫혀야
          하는데 할 일도 밀렸다」가 한눈에 보여야 한다.
          ⏰ 는 이모지가 아니라 인라인 SVG 다(디자인 규칙: 이모지를 UI 아이콘으로 쓰지 않는다). */}
      {dueSoon && (
        <div
          title={`${dueLabelOf(opp.expected_close)} — 이번 달에 닫히기로 한 건입니다`}
          style={{
            display: 'flex', alignItems: 'center', gap: 4, marginTop: 5,
            padding: '3px 7px', borderRadius: R.tag, minWidth: 0,
            background: DUE_BG, color: DUE, fontSize: 11, fontWeight: 600,
          }}
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden>
            <circle cx="12" cy="13" r="8" />
            <path d="M12 9v4l2.5 2.5" />
            <path d="M5 3L2.5 5.5M19 3l2.5 2.5" />
          </svg>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            이번 달 마감
          </span>
        </div>
      )}

      {/* 5행 — 다음 할 일 띠. 늦었으면 빨간 바탕 + ⚠(이모지가 아니라 인라인 SVG). */}
      <div
        title={nextTask ? `${nextTask.due ? `${nextTask.due} · ` : ''}${nextTask.title}` : '이 건에 담아 둔 할 일이 없습니다'}
        style={{
          display: 'flex', alignItems: 'center', gap: 4, marginTop: 5,
          padding: '3px 7px', borderRadius: R.tag, minWidth: 0,
          background: late ? LATE_BG : NEUTRAL_BG,
          color: late ? LATE : nextTask ? TEXT_LABEL : MUTED,
          fontSize: 11, fontWeight: late ? 700 : 500,
        }}
      >
        {late && (
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden>
            <path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        )}
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {nextTaskLabel(nextTask)}
        </span>
      </div>

      {/* ⚠ 2026-11-30 — 그 아래 있던 **「＋ 할 일 · 견적 쓰기 · 단계 ▾ · 종료」 줄을 걷었다.**
          카드는 **읽는 것**이고, 고치는 일은 전부 상세 모달에 있다
          (components/forecast/DealDetailModal.tsx). 기능이 사라진 것이 아니다 —
          그 넷이 모달의 단계 바·좌 카드·푸터로 옮겨 갔고, 거기서는 한 번에 보인다.
          호버로만 보이던 단추를 손이 더듬어 찾던 일도 함께 없어졌다. */}
    </div>
  )
}

