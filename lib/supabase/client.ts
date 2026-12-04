import { createBrowserClient } from '@supabase/ssr'

/**
 * 브라우저 쪽 Supabase 손잡이 — **한 덩어리**다 (2026-12-04, 낮 3-3).
 *
 * 이 파일을 79곳이 부른다. 화면마다 `const supabase = createClient()` 를 몸에
 * 적어 두므로, 다시 그릴 때마다 **새 것**이 나오면 그 값을 보는 효과가 매 렌더
 * 다시 돈다. 그래서 `react-hooks/exhaustive-deps` 가 짚은 다섯 자리를 아무도
 * 고치지 못하고 있었다 — 목록에 넣는 순간 효과가 쉬지 않고 돌기 때문이다.
 *
 * ⚠ 실은 전에도 매 렌더 새 것이 **아니었다**. `@supabase/ssr` 의
 *   `createBrowserClient` 가 브라우저를 알아보면 제 안에 캐시한 하나를 돌려준다.
 *   하지만 그것은 **남의 집 사정**이고 판이 올라가면 바뀔 수 있다. 그 위에 효과가
 *   도는 횟수를 얹어 두면 어느 날 조용히 깨진다. 그래서 **여기서** 붙든다 —
 *   `scripts/supabase-client-check.js` 가 둘이 같은 것인지 지킨다.
 *
 * 서버에서는 이 파일을 쓰지 않는다(service role 쪽이 따로다).
 */
// ⚠ 타입은 **이 호출의** 반환형으로 받는다. `ReturnType<typeof createBrowserClient>` 로
//   적으면 제네릭이 기본값으로 풀려 표 타입이 사라지고, 79곳의 `.from()` 이 any 가 된다.
function make() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}

let cached: ReturnType<typeof make> | null = null

export function createClient() {
  if (cached) return cached
  cached = make()
  return cached
}
