// 내려받기·열람 기록 한 줄 — **서버가 쓴다** (2026-11-28, 야간5 6).
//
// ── 왜 옮겼나 ──────────────────────────────────────────────────────────────
//   `download_logs` 에 브라우저가 직접 insert 하고 있었다(네 자리). anon 키는 번들에
//   들어 있어 누구나 꺼낼 수 있으므로, 콘솔에서 **남의 이름으로 아무 기록이나 넣을 수**
//   있었다. 기록은 **기록되는 쪽이 쓰지 못해야** 기록이다 — 2026-11-27 의 `admin_events`
//   를 그 규칙으로 만들었고(쓰기 정책을 아예 두지 않았다) 여기도 같게 맞춘다.
//   (docs/security-audit-20261127.md 상-2)
//
// ── 사람이 느끼는 변화 ─────────────────────────────────────────────────────
//   **없다.** 전에도 지금도 **실패해도 하던 일을 막지 않는다**(열기·내려받기는 그대로
//   끝난다). 다른 점은 기록을 누가 쓰느냐뿐이다. engineer_id 도 **서버가 자기가 아는
//   사람으로** 넣는다 — 부르는 쪽이 적어 보내지 않는다(그것이 위조의 길이었다).
//
// 실패는 조용히 삼킨다. 부르는 쪽은 await 하지 않아도 된다.

export type DownloadLogAction = 'view' | 'download' | 'excel_export'

export type DownloadLogInput = {
  /** 견적 id. 모르면 null(옛 경로·사후 입력). */
  quoteId?: number | null
  quoteNumber?: string | null
  companyName?: string | null
  action: DownloadLogAction
}

/**
 * 기록 한 줄을 **서버에** 맡긴다. 여러 줄이면 한 번에 보낸다.
 * 돌려주는 값은 「적었나」다 — 쓰는 쪽은 대개 보지 않는다.
 */
export async function logDownload(rows: DownloadLogInput | DownloadLogInput[]): Promise<boolean> {
  const list = Array.isArray(rows) ? rows : [rows]
  if (list.length === 0) return false
  try {
    const res = await fetch('/api/download-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: list }),
    })
    if (!res.ok) {
      console.warn('[downloadLog] 기록 한 줄을 남기지 못했다 — 본 일은 그대로다', res.status)
      return false
    }
    return true
  } catch (e) {
    console.warn('[downloadLog] 기록 한 줄을 남기지 못했다 — 본 일은 그대로다', e)
    return false
  }
}
