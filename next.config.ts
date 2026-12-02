import type { NextConfig } from "next";

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // ⚠ X-XSS-Protection 은 **뗐다**(2026-12-02, 5절). 요즘 브라우저는 무시하고,
  //   옛 브라우저에서는 그 필터 자체가 취약점이 된 적이 있다(가짜 양성으로 페이지 조각을
  //   지워 버리는 길). 막는 일은 CSP 가 한다.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      // Supabase API + Storage + Realtime + 한국수출입은행 환율 API + 폰트 다운로드
      // + Kakao Maps 좌표변환(Geocoder/Places)·지도 타일 요청
      //
      // data: — **react-pdf 가 쓰는 yoga-layout 의 wasm**(2026-11-26). 그 모듈은 wasm 을
      //   base64 data URL 로 품고 있고 `fetch(dataUrl)` 로 먼저 집는다. 막으면 동기 디코딩으로
      //   되돌아가 PDF 는 그대로 돌지만, 브라우저가 위반 보고를 콘솔에 두 줄 남긴다
      //   (견적 화면. 자바스크립트로 잡을 수 있는 오류가 아니다).
      //   data: 를 받는 것은 **같은 머리글의 font-src·img-src 가 이미 하는 것**과 같은
      //   성격이다 — data URL 은 내용을 스스로 들고 있어 밖으로 빼낼 길이 되지 않는다
      //   (connect-src 가 막는 것은 **어디로 보내는가**인데, data: 에는 보낼 곳이 없다).
      //   되돌리려면 아래 목록에서 `data:` 한 낱말만 지운다(콘솔 두 줄이 돌아온다).
      "connect-src 'self' data: https://*.supabase.co wss://*.supabase.co https://oapi.koreaexim.go.kr https://fonts.gstatic.com https://dapi.kakao.com https://*.daumcdn.net https://*.kakaocdn.net https://*.kakao.com http://dapi.kakao.com http://*.daumcdn.net",
      // Kakao Maps SDK
      // (카카오 SDK는 내부적으로 t1.kakaocdn.net의 kakao.js를 로드하는데,
      //  로컬(http) 환경에서는 http로 불러오므로 http 스킴도 허용한다.)
      //
      // ⚠ 2026-11-30 — 옛 daumcdn 쪽 호스트를 **걷었다**(그날 닫힌다).
      //   우편번호 스크립트(components/customer/modals/AddressField.tsx)와 지도 SDK 가
      //   둘 다 t1.kakaocdn.net 으로 간다. 아래 *.kakaocdn.net 이 이미 그것을 덮지만,
      //   **어느 호스트를 쓰는지 읽히게** 한 줄로 적어 둔다(바뀐 자국이기도 하다).
      //
      // *.kakaocdn.net — 카카오가 지도 리소스를 이 도메인으로도 내주기 시작했다
      // (t1.kakaocdn.net/mapjsapi/js/main/<버전>/kakao.js). 버전·호스트가 카카오 쪽에서 바뀌므로
      // 특정 호스트를 적지 않고 카카오 공지가 권장하는 와일드카드로 둔다 — 적지 않으면 지도가 빈 칸이 된다.
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://dapi.kakao.com https://t1.kakaocdn.net https://*.kakaocdn.net http://*.kakaocdn.net http://t1.kakaocdn.net http://dapi.kakao.com",
      // Google Fonts
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      // 이미지: Supabase Storage, Kakao, data URI, blob
      "img-src 'self' data: blob: https://*.supabase.co https://*.daumcdn.net https://*.kakaocdn.net http://*.daumcdn.net http://*.kakaocdn.net",
      // @react-pdf/renderer PDFViewer는 blob: URL iframe으로 렌더링
      // + 카카오 우편번호 검색(postcode.map.kakao.com)
      //   우편번호 스크립트는 about:blank 프레임을 만들고 그 안에 postcode.map.kakao.com/search 를
      //   iframe 으로 넣는다. about:blank 는 부모의 CSP 를 물려받으므로 이 호스트가 frame-src 에
      //   없으면 「이 콘텐츠는 차단되었습니다」로 막힌다(팝업·embed 둘 다 같은 구조다).
      //   로컬(http://localhost) 개발에서는 스크립트가 http 로 붙을 수 있어 http 스킴도 허용한다
      //   (위 script-src 의 t1.kakaocdn.net 을 http·https 둘 다 넣어둔 것과 같은 이유).
      //   *.kakaocdn.net — 위 script-src 와 같은 이유다(카카오가 지도 리소스를 이 도메인으로도 내준다).
      "frame-src 'self' blob: https://postcode.map.kakao.com https://*.kakaocdn.net http://postcode.map.kakao.com",
      // @react-pdf/renderer Web Worker (PDF 렌더링 스레드)
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
]

const nextConfig: NextConfig = {
  // 번들 크기를 재려고 개발 서버와 **다른 폴더**에 빌드할 때 쓴다(NEXT_DIST_DIR=.next-perf).
  // 값을 주지 않으면 평소와 같다.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ]
  },
  async redirects() {
    return [
      // 옛 통합 요청함(/requests) — 화면과 라우트를 지웠다(전자결재 8단계). 쇼룸 사용 신청(4단계)과
      // 견적 삭제 요청(5단계)이 모두 결재로 옮겨져 새로 들어올 건이 없다.
      //
      // 주소는 받아 준다 — 옛 알림·즐겨찾기·북마크가 404 가 되지 않게 결재함으로 보낸다.
      // permanent: false(307) 로 둔 이유는 /showroom/usage 리다이렉트와 같다 — 브라우저가 이 이동을
      // 영구히 기억하면 나중에 /requests 를 다시 쓸 때 캐시에 갇힌다.
      //
      // 하위 경로도 함께 받는다. 실제로 있던 하위 화면은 없지만, 쿼리가 붙은 옛 링크
      // (/requests?status=대기 등)와 혹시 손으로 더 붙인 주소를 한곳에서 흡수한다.
      { source: '/requests', destination: '/approval', permanent: false },
      { source: '/requests/:path*', destination: '/approval', permanent: false },

      /**
       * 옛 **단독 고객사 상세** `/customer/{id}` — 화면과 라우트를 지웠다
       * (2026-11-28, 야간4 7-1). 분할 보기 하나로 모았다.
       *
       * ── 왜 모았나 ──────────────────────────────────────────────────────
       *   같은 사업장을 보는 화면이 **둘**이었다. 하나는 좌 트리가 있고(분할 보기),
       *   하나는 없다(단독 페이지). 어느 길로 들어왔는지에 따라 옆 사업장으로 옮겨
       *   갈 수 있기도 없기도 했고, 「돌아가기」가 어디로 가는지도 달랐다.
       *
       * ── 왜 301 인가 ────────────────────────────────────────────────────
       *   /requests 쪽은 307(permanent: false)이다 — 그 주소를 **다시 쓸 수도** 있어
       *   브라우저 캐시에 가두지 않으려는 것이다. 이쪽은 다르다: 단독 상세는 **다시
       *   만들지 않는다**. 옛 알림·메일·북마크가 영구히 새 주소로 가는 편이 맞다.
       *
       *   ?contact= 같은 쿼리는 Next 가 **그대로 넘겨 준다** — 견적 저장 창이 보내는
       *   「담당자 정보에서 추가」 길이 끊기지 않는다(lib/quoteMail.ts).
       *   회사(company)는 적지 않는다 — 목록 자료가 들어온 뒤 app/page.tsx 가
       *   그 사업장의 회사를 찾아 트리를 편다(?site= 하나로 충분하다).
       */
      { source: '/customer/:id', destination: '/?view=list&site=:id', statusCode: 301 },
    ]
  },
}

export default nextConfig
