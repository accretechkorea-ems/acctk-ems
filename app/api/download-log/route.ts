// 내려받기·열람 기록 — **서버가 쓴다** (2026-11-28, 야간5 6).
//
// ── 왜 ─────────────────────────────────────────────────────────────────────
//   `download_logs` 에 브라우저가 직접 insert 하고 있었다(네 자리). anon 키는 번들에
//   들어 있어 누구나 꺼낼 수 있으므로, 콘솔에서 **남의 이름으로 아무 기록이나** 넣을 수
//   있었다. 기록은 기록되는 쪽이 쓰지 못해야 기록이다(docs/security-audit-20261127.md 상-2).
//
// ── 무엇이 달라지나 ────────────────────────────────────────────────────────
//   사람이 느끼는 변화는 **없다**. 전에도 지금도 실패하면 조용히 넘어가고 열기·내려받기는
//   그대로 끝난다. 달라진 것 둘:
//     · `engineer_id` 를 **서버가** 넣는다(부르는 쪽이 적어 보내지 않는다 — 위조의 길이었다).
//     · 로그인하지 않았으면 적지 않는다(401).
//
//   표가 아직 없거나(42P01) 칸이 다르면 조용히 0을 돌려준다 — 기록 때문에 화면이 멈추지 않는다.

import { NextResponse } from 'next/server'
import { adminClient, loadCaller } from '@/lib/apiCaller'

const supabaseAdmin = adminClient()

const TAG = 'download-log'

/** 받는 값 — 한 줄 또는 여러 줄. 적을 수 있는 것은 넷뿐이다. */
type Row = {
  quoteId?: number | null
  quoteNumber?: string | null
  companyName?: string | null
  action?: string
}

// 지금 쌓여 있는 값 셋이다(2026-11-28 조회: download 293 · excel_export 239 · view 265).
const ACTIONS = new Set(['view', 'download', 'excel_export'])
/** 긴 글자는 자른다 — 기록 칸을 밀어내지 않게. */
const cut = (v: unknown, max: number): string | null => {
  const s = typeof v === 'string' ? v.trim() : ''
  return s ? s.slice(0, max) : null
}

export async function POST(req: Request) {
  const { caller, error } = await loadCaller({ kind: 'login' }, { tag: TAG, req, method: 'POST' })
  if (error) return error

  const body = await req.json().catch(() => null) as { rows?: Row[] } | null
  const rows = Array.isArray(body?.rows) ? body.rows : []
  if (rows.length === 0) return NextResponse.json({ ok: true, written: 0 })
  // 한 번에 받는 줄 수를 묶는다 — 엑셀 내보내기가 고른 견적만큼 보낸다(수십 줄).
  if (rows.length > 200) return NextResponse.json({ error: '한 번에 너무 많습니다' }, { status: 400 })

  const payload = rows
    .filter(r => ACTIONS.has(String(r.action)))
    .map(r => ({
      // **서버가 아는 사람**으로 넣는다 — 부르는 쪽이 적어 보낸 값을 쓰지 않는다.
      engineer_id: caller.engineer_id ?? null,
      quote_id: Number.isInteger(r.quoteId) && Number(r.quoteId) > 0 ? Number(r.quoteId) : null,
      quote_number: cut(r.quoteNumber, 60),
      company_name: cut(r.companyName, 120),
      action: String(r.action),
    }))
  if (payload.length === 0) return NextResponse.json({ ok: true, written: 0 })

  const { error: insErr } = await supabaseAdmin.from('download_logs').insert(payload)
  if (insErr) {
    // 표가 없거나 칸이 다르면 조용히 넘어간다 — 기록 때문에 열기·내려받기를 막지 않는다.
    console.warn('[download-log] 기록을 남기지 못했다 — 본 일은 그대로다', insErr.code, insErr.message)
    return NextResponse.json({ ok: true, written: 0 })
  }
  return NextResponse.json({ ok: true, written: payload.length })
}
