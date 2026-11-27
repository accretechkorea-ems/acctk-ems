'use client'

/**
 * 아이콘 **한 곳** (2026-11-28, 야간5 7-2).
 *
 * ── 왜 ─────────────────────────────────────────────────────────────────────
 *   전수 조사(7-1)에서 본 것: 인라인 SVG **114개 · 파일 54개**, 설치된 아이콘
 *   라이브러리는 **없다**(전부 손수 그린 것). 크기가 **열여섯 가지**(10·11·12·13·14·15·
 *   16·18·20·22·24·26·30·36·38…), stroke 가 **일곱 가지**(1.5·1.8·2·2.2·2.5·3…),
 *   거기에 그림 이모지(🎯 🗑️ 👥 🏢 📋 …)가 아이콘 자리에 섞여 있었다.
 *   이모지는 **글꼴마다 생김새가 다르고** 색을 따르지 않으며, 디자인 규칙이 금지한 것이다
 *   (.claude/rules/design-system.md 「이모지를 UI 아이콘으로 쓰지 않는다」).
 *
 * ── 규칙 ───────────────────────────────────────────────────────────────────
 *   · 크기는 **셋**뿐이다 — 14(촘촘한 줄) · 16(기본) · 20(제목·카드).
 *   · stroke 는 **2**다. 선 끝·이음은 round.
 *   · 색은 **글자색을 따른다**(`currentColor`) — 부르는 쪽이 color 로 정한다.
 *     따로 주려면 textTokens 의 값만 쓴다(새 색 금지).
 *   · 그리는 모양은 lucide 결이다. **패키지를 설치하지 않는다**(새 패키지 금지) —
 *     쓰는 것만 손으로 둔다.
 *
 * ── 쓰는 법 ────────────────────────────────────────────────────────────────
 *     import Icon from '@/components/common/Icon'
 *     <Icon name="target" />                    // 16px, 글자색
 *     <Icon name="trash" size="sm" />           // 14px
 *     <Icon name="building" size="lg" color={TEXT_LABEL} />
 *
 *   **단추**에 넣을 때는 이것을 직접 쓰지 말고 components/common/IconButton.tsx 를 쓴다
 *   (30×30 · 테두리 · 공용 링 · 툴팁이 한 벌로 들어 있다).
 */

import type { CSSProperties } from 'react'

/** 크기 토큰 **셋**. 다른 숫자를 새로 만들지 않는다. */
export const ICON_SIZE = { sm: 14, md: 16, lg: 20 } as const
export type IconSize = keyof typeof ICON_SIZE

/** 선 굵기 — 하나다. */
export const ICON_STROKE = 2

export type IconName =
  | 'target' | 'trash' | 'users' | 'building' | 'tag' | 'megaphone'
  | 'receipt' | 'chart' | 'folders' | 'clipboard' | 'file' | 'folder'
  | 'pencil' | 'memo' | 'bell' | 'calendar' | 'box' | 'check' | 'mail' | 'phone'

/** 그리는 모양 — viewBox 는 전부 24 다. */
const PATHS: Record<IconName, React.ReactNode> = {
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></>,
  trash: <><path d="M3 6h18" /><path d="M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2" /><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" /></>,
  users: <><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 00-3-3.87" /><path d="M16 3.13a4 4 0 010 7.75" /></>,
  building: <><rect x="4" y="3" width="16" height="18" rx="1" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2" /><path d="M10 21v-3h4v3" /></>,
  tag: <><path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0l-7.2-7.2A2 2 0 013 12V5a2 2 0 012-2h7a2 2 0 011.4.6l7.2 7.2a2 2 0 010 2.6z" /><circle cx="7.5" cy="7.5" r="1.2" /></>,
  megaphone: <><path d="M3 11v2a1 1 0 001 1h2l5 4V6L6 10H4a1 1 0 00-1 1z" /><path d="M16 8a5 5 0 010 8" /><path d="M19 5a9 9 0 010 14" /></>,
  receipt: <><path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21z" /><path d="M9 8h6M9 12h6" /></>,
  chart: <><path d="M3 21h18" /><rect x="5" y="12" width="3" height="6" /><rect x="10.5" y="8" width="3" height="10" /><rect x="16" y="4" width="3" height="14" /></>,
  folders: <><path d="M7 7V5a1 1 0 011-1h3l2 2h6a1 1 0 011 1v9a1 1 0 01-1 1h-2" /><path d="M3 9a1 1 0 011-1h3l2 2h6a1 1 0 011 1v8a1 1 0 01-1 1H4a1 1 0 01-1-1z" /></>,
  clipboard: <><rect x="8" y="3" width="8" height="4" rx="1" /><path d="M16 5h2a1 1 0 011 1v14a1 1 0 01-1 1H6a1 1 0 01-1-1V6a1 1 0 011-1h2" /><path d="M9 12h6M9 16h4" /></>,
  file: <><path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z" /><path d="M14 3v6h6" /></>,
  folder: <><path d="M3 7a1 1 0 011-1h5l2 2h9a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1z" /></>,
  pencil: <><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" /></>,
  memo: <><path d="M4 5a1 1 0 011-1h14a1 1 0 011 1v10l-4 4H5a1 1 0 01-1-1z" /><path d="M16 19v-4h4" /><path d="M8 9h8M8 13h5" /></>,
  bell: <><path d="M18 8a6 6 0 00-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10.5 21a2 2 0 003 0" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  box: <><path d="M21 8l-9-5-9 5 9 5 9-5z" /><path d="M3 8v8l9 5 9-5V8" /><path d="M12 13v8" /></>,
  check: <polyline points="20 6 9 17 4 12" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  phone: <><rect x="6" y="2" width="12" height="20" rx="2" /><path d="M11 18h2" /></>,
}

export type IconProps = {
  name: IconName
  /** 크기 토큰. 기본 md(16). */
  size?: IconSize
  /** 색. 주지 않으면 **글자색을 따른다**. */
  color?: string
  /** 보조 기술에 읽힐 이름. 글자가 옆에 있으면 주지 않는다(두 번 읽힌다). */
  label?: string
  style?: CSSProperties
}

export default function Icon({ name, size = 'md', color, label, style }: IconProps) {
  const px = ICON_SIZE[size]
  return (
    <svg
      width={px} height={px} viewBox="0 0 24 24"
      fill="none"
      stroke={color ?? 'currentColor'}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round" strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ flexShrink: 0, display: 'block', ...style }}
    >
      {PATHS[name]}
    </svg>
  )
}
