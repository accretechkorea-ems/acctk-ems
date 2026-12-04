/**
 * 알림 읽음 — **보낸 값의 꼴 한 곳** (2026-12-04, 낮 5부).
 *
 * ── 왜 생겼나 ─────────────────────────────────────────────────────────────
 *   알림 읽음 처리가 **브라우저에서** `notifications` 를 고치고 있었다
 *   (`lib/appData/notifications.ts`). 한 건은 `id` 하나로 고쳤고, 모두 읽음은
 *   화면이 들고 있던 `engineerId` 로 고쳤다. 막는 것은 RLS 하나였다.
 *
 *   읽음 표시는 작은 일이지만, **남의 알림을 읽음으로 바꾸는 것**은 그 사람이
 *   못 본 알림을 사라지게 하는 일이다(배지가 줄고 목록에서 묻힌다).
 *
 * ── 꼴은 둘뿐이다 ─────────────────────────────────────────────────────────
 *   · `{ id: 12 }`   — 그 한 건
 *   · `{ all: true }` — 내 안 읽은 것 전부
 *   ⚠ `engineer_id` 는 **받지 않는다**. 누구의 알림인지는 세션이 정한다.
 */

/** 꼴이 둘 중 어느 것도 아니다. */
export const NOTIFICATION_BAD_REQUEST = 'NOTIFICATION_BAD_REQUEST'
/** 내 알림이 아니다. */
export const NOTIFICATION_NOT_MINE = 'NOTIFICATION_NOT_MINE'
export const NOTIFICATION_NOT_MINE_MESSAGE = '내 알림이 아닙니다'

export type NotificationReadRequest =
  | { kind: 'one'; id: number }
  | { kind: 'all' }

/**
 * 보낸 값을 둘 중 하나로 가른다. 아니면 낱말을 돌려준다.
 *
 * `all` 과 `id` 를 함께 보내면 **`id` 가 이긴다** — 좁은 쪽이 안전하다.
 */
export function notificationReadRequest(body: unknown): NotificationReadRequest | { code: string } {
  if (!body || typeof body !== 'object') return { code: NOTIFICATION_BAD_REQUEST }
  const b = body as { id?: unknown; all?: unknown }
  if (b.id != null) {
    const id = Number(b.id)
    if (!Number.isInteger(id) || id <= 0) return { code: NOTIFICATION_BAD_REQUEST }
    return { kind: 'one', id }
  }
  if (b.all === true) return { kind: 'all' }
  return { code: NOTIFICATION_BAD_REQUEST }
}
