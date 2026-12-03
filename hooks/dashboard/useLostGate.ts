'use client'

/**
 * 홈 **만료 건 처리** — 자료를 읽고 한 줄씩 보낸다 (2026-12-03).
 *
 * 창(components/dashboard/LostGateModal.tsx)은 그리기만 한다. 조회·저장은 여기서,
 * 판정은 라우트에서(`/api/lost-gate`) — 화면이 보낸 값을 서버가 다시 본다.
 *
 * ⚠ **조회가 실패하면 덮지 않는다.** 만료 건을 못 읽었다고 홈을 잠그면, 자료가 아니라
 *   장애가 사람을 막는다. 라우트도 같은 태도다(실패하면 빈 목록을 돌려준다).
 */

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { FALLBACK_REASONS, type LostReason } from '@/lib/lostReason'
import type { GateAnswer, GateRow } from '@/lib/homeLostGate'

export function useLostGate(engineerId: number | null) {
  const [rows, setRows] = useState<GateRow[]>([])
  const [reasons, setReasons] = useState<LostReason[]>([...FALLBACK_REASONS])

  useEffect(() => {
    if (!engineerId) return
    let dead = false
    void (async () => {
      // 사유 목록 — 표가 없으면 같은 여덟 줄을 글자로 쓴다(적용 전에도 돈다).
      try {
        const supabase = createClient()
        const { data } = await supabase
          .from('lost_reasons').select('*').eq('active', true).order('sort')
        if (!dead && data && data.length > 0) setReasons(data as unknown as LostReason[])
      } catch { /* 폴백 여덟 줄로 간다 */ }

      const res = await fetch('/api/lost-gate', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'list' }),
      }).catch(() => null)
      if (!res || dead) return
      const json = await res.json().catch(() => null) as
        { ok?: boolean; rows?: GateRow[]; failed?: boolean } | null
      // 못 읽었으면 덮지 않는다.
      if (!json?.ok || json.failed || dead) return
      setRows(json.rows ?? [])
    })()
    return () => { dead = true }
  }, [engineerId])

  /** 한 줄을 보낸다. 참이면 창이 그 줄에 ✓ 를 세운다. */
  const answer = useCallback(async (row: GateRow, a: GateAnswer): Promise<boolean> => {
    const body: Record<string, unknown> = {
      action: 'answer', kind: row.kind,
      opportunity_id: row.opportunityId ?? null,
      quote_id: row.quoteId ?? null,
      what: a.what,
    }
    if (a.what === 'lost') {
      body.label = a.lost.label
      body.lost_note = a.lost.note
      body.competitor = a.lost.competitor
      body.lost_at = a.lost.lostAt
    } else {
      body.until = a.until
      body.note = a.note
    }
    const res = await fetch('/api/lost-gate', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null)
    if (!res) return false
    const json = await res.json().catch(() => null) as { ok?: boolean } | null
    return !!json?.ok
  }, [])

  /** 전부 처리됐다 — 창을 치운다. */
  const clear = useCallback(() => setRows([]), [])

  return { rows, reasons, answer, clear }
}
