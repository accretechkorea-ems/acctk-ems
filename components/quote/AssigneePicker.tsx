'use client'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { loadEngineers } from '@/lib/appData/engineers'
import { canViewQuote } from '@/lib/permissions'
import { withTeamPerms } from '@/lib/teamPerms'
import ModalOverlay from '@/components/common/ModalOverlay'
import ModalCard, { keepPads } from '@/components/common/ModalCard'
import { R } from '@/lib/radius'
import { FAINT, NEUTRAL_BG } from '@/components/common/ui'

/**
 * 견적 대필 — 실적을 받을 담당자를 고르는 모달.
 *
 * 후보는 "견적 권한이 있는 재직자 전원". 팀 이름이 아니라 teams 플래그로 판정하므로
 * 팀이 늘어도 이 파일은 손대지 않는다(리드 배정 후보 선별과 같은 규칙).
 *
 * 드롭다운이 아니라 이름 검색인 이유: 후보가 스무 명을 넘어 목록에서 눈으로 찾기 느리다.
 * 검색어가 없으면 전원을 보여준다 — 이름을 정확히 몰라도 고를 수 있어야 한다.
 */

export type Assignee = { engineer_id: number; name: string; position: string | null; teams: string | null }

const TEXT = '#111827', GRAY = '#6b7280', MUTED = FAINT, BORDER = '#ebebeb'

const inputStyle: CSSProperties = {
  width: '100%', padding: '10px 12px', border: `1px solid ${BORDER}`, borderRadius: R.icon,
  boxSizing: 'border-box', color: TEXT, background: '#fff', outline: 'none', fontSize: 14,
}

type Row = Assignee & { resigned_date: string | null; permission_level: string | null }

type Props = { open: boolean; onClose: () => void; onPick: (assignee: Assignee) => void }

// 열려 있을 때만 붙는다. 검색어·목록이 모달의 수명과 같아져, 닫을 때 상태를 되돌리는 effect 가 필요 없다.
export default function AssigneePicker({ open, onClose, onPick }: Props) {
  if (!open) return null
  return <Panel onClose={onClose} onPick={onPick} />
}

function Panel({ onClose, onPick }: Omit<Props, 'open'>) {
  const [list, setList] = useState<Assignee[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      // 직원 목록은 공통 층에서(조회 0회). 재직자만·이름 순은 여기서 고른다.
      const rows = (await loadEngineers())
        .filter(e => !e.resigned_date)
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'ko'))
      const withPerm = await withTeamPerms(rows as unknown as Row[])
      if (cancelled) return
      setList(withPerm.filter(e => canViewQuote(e)).map(e => ({
        engineer_id: e.engineer_id, name: e.name, position: e.position, teams: e.teams,
      })))
      setLoading(false)
    }
    run()
    return () => { cancelled = true }
  }, [])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return list
    return list.filter(e =>
      e.name.toLowerCase().includes(q) ||
      (e.teams ?? '').toLowerCase().includes(q)
    )
  }, [list, query])

  return (
    <ModalOverlay onClose={onClose} confirmClose dirty={query.trim() !== ''} style={{ background: 'rgba(0,0,0,0.55)' }}>
      {/* 공용 카드로 옮겼다(2026-11-26, 지시 P) — 열림 모션 150ms · Esc·바깥 클릭·✕ 가
          한 함수를 지난다(이 창은 적던 검색어가 있으면 「저장하지 않고 닫을까요?」를 지난다).
          겉모양은 그대로다: 폭 400 · 여백 28 · 최대 높이 80vh · 제목 16/800.
          ✕ 는 두지 않는다 — 길은 [취소]·Esc·바깥 클릭 셋이고 옛 창과 같다. */}
      <ModalCard
        width={400}
        closeX={false}
        {...keepPads({ x: 28, top: 28, bottom: 28 }, 16, 16)}
        style={{ boxShadow: '0 12px 48px rgba(0,0,0,0.25)', maxHeight: '80vh' }}
        title={<>
          <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, marginBottom: 4 }}>견적서 대필</div>
          <div style={{ fontSize: 12, color: GRAY, lineHeight: 1.6 }}>
            실적을 받을 담당자를 고르면 견적 작성 화면으로 넘어갑니다.<br />
            견적번호는 작성하는 본인 이니셜로 발급됩니다.
          </div>
        </>}
        footer={
          <button onClick={onClose}
            style={{ width: '100%', padding: 10, background: NEUTRAL_BG, border: 'none', borderRadius: R.control, cursor: 'pointer', fontWeight: 700, fontSize: 13, color: GRAY, fontFamily: 'inherit' }}>
            취소
          </button>
        }
      >
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="담당자 이름 검색"
          autoFocus
          style={inputStyle}
        />

        <div style={{ flex: 1, minHeight: 120, overflowY: 'auto', marginTop: 12, border: `1px solid ${BORDER}`, borderRadius: R.icon }}>
          {loading ? (
            <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: MUTED }}>불러오는 중...</div>
          ) : matches.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: MUTED }}>
              {list.length === 0 ? '고를 수 있는 담당자가 없습니다' : '검색 결과가 없습니다'}
            </div>
          ) : matches.map(e => (
            <div key={e.engineer_id}
              onClick={() => onPick(e)}
              style={{ padding: '10px 12px', cursor: 'pointer', display: 'flex', alignItems: 'baseline', gap: 6, borderBottom: `1px solid ${BORDER}` }}
              onMouseEnter={ev => { ev.currentTarget.style.background = '#f5f5f5' }}
              onMouseLeave={ev => { ev.currentTarget.style.background = 'transparent' }}
            >
              <span style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>{e.name}</span>
              <span style={{ fontSize: 12, color: GRAY }}>{e.position ?? ''}</span>
              <span style={{ fontSize: 11, color: MUTED, marginLeft: 'auto' }}>{e.teams ?? '미배정'}</span>
            </div>
          ))}
        </div>

      </ModalCard>
    </ModalOverlay>
  )
}
