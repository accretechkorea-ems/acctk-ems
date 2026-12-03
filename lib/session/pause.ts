'use client'

/**
 * **무활동 타이머를 멈춰 두는 자리** (2026-12-03).
 *
 * ── 왜 필요한가 ────────────────────────────────────────────────────────────
 *   명함 500쪽을 읽는 데 **30분 전후**가 걸린다(lib/cardReview.ts). 그동안 사람은
 *   진행 줄을 보고만 있고, 읽기는 서버 호출로 나간다. 활동 판정을 넓혀도(그 호출도
 *   이제 활동이다) **읽기가 멈춘 뒤 검토하는 동안**은 또 조용해진다 — 쪽 이미지를
 *   한참 들여다보다 한 번 누르는 일이 이어진다.
 *
 *   300장을 검토하다 튕기면 **검토 상태가 통째로 사라진다**(쪽 이미지는 메모리뿐이고,
 *   합치기·버리기는 그 탭에만 있다). 다른 화면에서 30분을 쉬는 것과 값이 다르다.
 *   그래서 그 화면에서는 **타이머 자체를 멈춘다.** 나가면 다시 돈다.
 *
 * ── 어떻게 쓰나 ────────────────────────────────────────────────────────────
 *   화면에서 효과 하나로 걸고 떼면 된다 —
 *
 *       useEffect(() => holdIdleTimer('cards-review'), [])
 *
 *   겹쳐 걸어도 된다(세어 둔다). 하나라도 남아 있으면 멈춘 상태다.
 *
 * ⚠ 이것은 **세션을 늘리는 길이 아니다.** 탭을 닫거나 그 화면을 떠나면 그 순간부터
 *   다시 센다. 그리고 토큰 갱신은 그대로 돈다(이것과 무관하다).
 */

/** 지금 잡고 있는 자리들 — 이름을 들고 있어 디버깅에 쓴다. */
const holders = new Set<string>()
const listeners = new Set<() => void>()

function emit(): void {
  for (const l of [...listeners]) {
    try { l() } catch { /* 한 사람이 깨져도 나머지에게 알린다 */ }
  }
}

/**
 * 타이머를 **멈춘다**. 돌려주는 함수를 부르면 풀린다(useEffect 의 정리 함수로 그대로 쓴다).
 * 같은 이름으로 두 번 잡아도 한 번으로 센다 — 화면이 두 번 마운트되는 일(개발 모드의
 * 엄격 모드)에 셈이 어긋나지 않게.
 */
export function holdIdleTimer(who: string): () => void {
  const had = holders.has(who)
  holders.add(who)
  if (!had) {
    console.log('[idle] 타이머를 멈춘다', { who, holders: holders.size })
    emit()
  }
  return () => {
    if (!holders.delete(who)) return
    console.log('[idle] 타이머를 다시 돌린다', { who, holders: holders.size })
    emit()
  }
}

/** 지금 멈춰 있나. */
export function isIdleHeld(): boolean {
  return holders.size > 0
}

/** 누가 잡고 있나 — 로그·하네스용. */
export function idleHolders(): string[] {
  return [...holders]
}

/** 멈춤이 바뀔 때 알려 준다. 돌려주는 함수로 뗀다. */
export function onIdleHoldChange(cb: () => void): () => void {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

/** 시험·로그아웃 뒤 정리용 — 전부 푼다. */
export function releaseAllIdleHolds(): void {
  if (holders.size === 0) return
  holders.clear()
  emit()
}
