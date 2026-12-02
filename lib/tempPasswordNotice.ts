/**
 * 임시 비밀번호 **안내 창의 상태** — 모달 바깥에 둔다 (2026-12-02).
 *
 * ── 왜 모듈에 두는가 ─────────────────────────────────────────────────────
 *   안내 창을 띄우는 단추(components/admin/ResetPasswordButton)는 직원 ✎ **창 안**에
 *   있다. 그 상태를 단추 안에 두면 ✎ 창이 닫히는 순간 단추가 사라지고, **값도 함께
 *   사라진다** — 「취소」·「저장」을 누르면 임시 비밀번호를 못 보는 일이 그래서 났다.
 *   상태를 모달 밖(여기)에 두고 창은 화면 뿌리에서 그린다(TempPasswordModal).
 *
 * ── 어디에도 저장하지 않는다 ─────────────────────────────────────────────
 *   값은 **이 과정의 메모리에만** 있다. 브라우저 저장소·쿠키·DB 어디에도 쓰지 않는다 —
 *   새로 고치거나 탭을 닫으면 사라진다. 그 약속은 라우트부터 같다
 *   (app/api/admin/reset-password 는 응답에만 값을 담는다).
 *
 * ── 다시 보기는 10분까지 ─────────────────────────────────────────────────
 *   창을 닫아 버려 값을 못 옮겨 적는 일이 잦다. 그래서 **닫은 뒤에도 10분은** 같은
 *   값을 한 번 더 열 수 있게 들고 있는다(직원 ✎ 창의 「마지막 임시 비밀번호 다시 보기」).
 *   10분이 지나면 읽히지 않는다 — 들고 있는 시간이 길어질수록 그 값을 아는 사람이 는다.
 *
 * 순수 모듈이다 — 화면도 조회도 모른다(하네스가 그대로 돌린다).
 */

/** 안내 창 한 벌. */
export type TempPasswordNotice = {
  engineerId: number
  name: string
  password: string
  /** 강제 변경 표식을 켰는가(칸이 없으면 false — 창이 그 사실을 적는다). */
  forced: boolean
  /** 받은 시각(ms). 다시 보기를 재는 기준이다. */
  at: number
}

/** 다시 볼 수 있는 동안 — **10분**. */
export const TEMP_PASSWORD_REVEAL_MS = 10 * 60 * 1000

/** 직원 ✎ 창의 단추 글자. */
export const REVEAL_LABEL = '마지막 임시 비밀번호 다시 보기'

/** 지금 떠 있는 창. 없으면 null. */
let current: TempPasswordNotice | null = null
/** 닫은 뒤에도 10분은 들고 있는 마지막 값. */
let last: TempPasswordNotice | null = null

const listeners = new Set<() => void>()
const emit = (): void => { for (const fn of listeners) fn() }

export function subscribeTempPassword(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** 지금 떠 있는 창 — useSyncExternalStore 가 읽는다(같은 상태면 같은 객체다). */
export function readTempPassword(): TempPasswordNotice | null {
  return current
}

/** 새 값을 받았다 — 창을 띄우고, 다시 보기용으로도 들고 있는다. */
export function showTempPassword(
  n: Omit<TempPasswordNotice, 'at'>,
  now: number = Date.now(),
): void {
  current = { ...n, at: now }
  last = current
  emit()
}

/** 창을 닫는다. **값은 10분까지 남는다** — 다시 보기로 한 번 더 열 수 있다. */
export function closeTempPassword(): void {
  current = null
  emit()
}

/** 값을 아예 버린다(다시 보기도 못 한다). */
export function forgetTempPassword(): void {
  current = null
  last = null
  emit()
}

/** 그 직원의 마지막 임시 비밀번호 — 10분이 지났거나 다른 사람이면 null. */
export function lastTempPassword(
  engineerId: number,
  now: number = Date.now(),
): TempPasswordNotice | null {
  if (!last) return null
  if (last.engineerId !== engineerId) return null
  if (now - last.at > TEMP_PASSWORD_REVEAL_MS) return null
  return last
}

/** 마지막 값을 다시 띄운다. 띄울 것이 없으면 거짓(단추를 눌러도 아무 일이 없다). */
export function revealTempPassword(engineerId: number, now: number = Date.now()): boolean {
  const found = lastTempPassword(engineerId, now)
  if (!found) return false
  current = found
  emit()
  return true
}

/** 시험에서 사이를 끊는다 — 과정 하나에 상태가 하나라 묶음 사이에 비워 준다. */
export function resetTempPasswordStore(): void {
  current = null
  last = null
  listeners.clear()
}
