/**
 * 설정의 **분류표 두 개**를 고치는 일의 규칙 한 곳 (2026-12-04, 2부 2절 ④).
 *
 * 두 표 —
 *   `quote_categories`  견적 분류 (BCT · CMM · KOLAS …)
 *   `activity_types`    영업활동 종류 (방문 · 전화 · 리드 등록 …)
 *
 * ── 왜 한 파일인가 ────────────────────────────────────────────────────────
 *   `lib/quoteCategories.ts` 와 `lib/activityTypes.ts` 는 **같은 모양**이다 —
 *   뒤에 쓴 쪽 머리말이 「모양은 lib/quoteCategories.ts 를 그대로 따른다
 *   (캐시·오류 문구·순서 바꾸기까지)」라고 적고 있다. 쓰기를 라우트로 옮기면서
 *   그 둘을 **각자 옮기면 같은 라우트가 둘** 생긴다. 그래서 라우트는 하나이고,
 *   「어느 표인가」는 **이 파일의 허용 목록**이 정한다.
 *
 * ── ⚠ 표 이름을 브라우저에서 받지 않는다 ─────────────────────────────────
 *   라우트가 `body.table` 을 그대로 `.from()` 에 넣으면 **아무 표나 고치는 길**이
 *   열린다(service role 로 쓴다 — RLS 가 없다). 그래서 브라우저가 보내는 것은
 *   `kind` 라는 **낱말 둘 중 하나**이고, 실제 표 이름은 여기 `SETTING_TABLES` 에만
 *   있다. 모르는 낱말은 400 이다.
 *
 * ── 순수 함수만 둔다 ──────────────────────────────────────────────────────
 *   조회도 화면도 모른다 — 하네스(`scripts/setting-type-check.js`)가 그대로 돌린다.
 */

/** 브라우저가 보낼 수 있는 낱말. **표 이름이 아니다.** */
export type SettingKind = 'quoteCategory' | 'activityType'

/** 할 수 있는 일. 표마다 허용 범위가 다르다(아래 `ACTIONS`). */
export type SettingAction = 'add' | 'rename' | 'active' | 'remote' | 'delete' | 'reorder'

type TableSpec = {
  /** 실제 표 이름 — **여기에만 적는다**. */
  readonly table: string
  /** 기본키 칸. 둘 다 `code` 다. */
  readonly key: 'code'
  /** 그 표가 허용하는 일. */
  readonly actions: readonly SettingAction[]
  /** 사람에게 보여 줄 이름 — 「…를 찾지 못했습니다」에 쓴다. */
  readonly noun: string
}

/**
 * ⚠ **얼려 둔다**(아래 `Object.freeze`). 타입의 `Readonly` 는 빌드가 끝나면
 *   사라지는 약속이라, 돌아가는 코드에서 `spec.table` 을 바꿔치기할 수 있다.
 *   그리고 `settingRequest` 는 이 객체를 **베끼지 않고 그대로** 들려 보낸다 —
 *   하네스가 `r.spec === SETTING_TABLES[kind]` 로 **같은 객체인지**까지 본다.
 *   베낀 객체(`{ ...spec, table: 아무개 }`)는 그 자리에서 걸린다.
 */
export const SETTING_TABLES: Readonly<Record<SettingKind, TableSpec>> = {
  quoteCategory: {
    table: 'quote_categories',
    key: 'code',
    // ⚠ **지우기가 없다.** 화면에도 그 단추가 없다 — 쓰지 않게 된 분류는 비활성이고,
    //   지우면 세 표(quotes · quote_items · quote_templates)의 과거 분류가 사라진다.
    actions: ['add', 'rename', 'active', 'reorder'],
    noun: '분류',
  },
  activityType: {
    table: 'activity_types',
    key: 'code',
    actions: ['add', 'rename', 'active', 'remote', 'delete', 'reorder'],
    noun: '활동 종류',
  },
}
Object.freeze(SETTING_TABLES)
for (const spec of Object.values(SETTING_TABLES)) Object.freeze(spec)

/** 새 code 에 허용하는 글자 — 두 표가 같은 규칙이다(각 lib 의 `CODE_RE` 와 같다). */
export const SETTING_CODE_RE = /^[A-Z0-9_]+$/

/**
 * 「그 줄이 없다」 — 라우트가 돌려주는 **낱말**이다.
 *
 * ⚠ 전에는 이 자리가 **「권한이 없습니다」**였다. 브라우저가 직접 쓸 때는 정책에 막힌
 *   UPDATE 가 오류 없이 **0행**으로 끝나서, 0행을 권한 문제로 읽는 수밖에 없었다.
 *   이제는 권한을 **쓰기 전에** 본다(라우트의 superadmin 문). 그러니 0행은 정말로
 *   **그 줄이 없는 것**이다 — 고치는 사이에 누가 지웠거나, 없는 code 를 보냈다.
 *   그래서 글자도 바꿨다. 같은 일에 같은 말을 해야 한다.
 */
export const SETTING_NOT_FOUND = 'NOT_FOUND'

/** 자동으로 남는 종류(`is_system`)는 **지울 수 없다** — 아래 머리말을 본다. */
export const SETTING_SYSTEM_LOCKED = 'SYSTEM_LOCKED'

export type SettingRequest = {
  kind: SettingKind
  spec: TableSpec
  action: SettingAction
  /** 한 줄을 가리킬 때의 code. `add`·`reorder` 는 쓰지 않는다. */
  code: string
  /** 표에 넣을 값 — 라우트가 **이 객체만** 쓴다(보낸 몸통을 그대로 넣지 않는다). */
  patch: Record<string, string | number | boolean>
  /** `reorder` 일 때 다시 매길 줄들. 그 밖에는 빈 배열. */
  order: readonly { code: string; sort_order: number }[]
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const asBool = (v: unknown): boolean => v === true
const asInt = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(str(v))
  return Number.isInteger(n) ? n : null
}

/**
 * 보낸 몸통을 **읽을 수 있는 요청 하나**로 바꾼다. 통과하지 못하면 사람이 읽을 글자다.
 *
 * ── 넣지 않는 칸 ──────────────────────────────────────────────────────────
 *   `is_system` 은 **어떤 길로도 바꿀 수 없다.** 화면에 그 단추가 없고, 시드가 정하는
 *   값이다(자동으로 남는 종류인가). 몸통에 그 이름을 실어 보내도 아래에서 버려진다 —
 *   `patch` 는 **여기서 새로 만드는 객체**이고, 받은 객체를 펼치지 않는다.
 */
export function settingRequest(body: unknown): SettingRequest | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>
  const kind = str(b.kind) as SettingKind
  const spec = SETTING_TABLES[kind]
  if (!spec) return { error: '무엇을 고칠지 알 수 없습니다' }

  const action = str(b.action) as SettingAction
  if (!spec.actions.includes(action)) return { error: '무엇을 할지 알 수 없습니다' }

  const code = str(b.code)
  const need = (ok: boolean, msg: string) => (ok ? null : msg)

  if (action === 'reorder') {
    const raw = Array.isArray(b.order) ? b.order : null
    if (!raw || raw.length === 0) return { error: '순서를 바꿀 줄이 없습니다' }
    const order: { code: string; sort_order: number }[] = []
    for (const row of raw) {
      const r = (row ?? {}) as Record<string, unknown>
      const c = str(r.code)
      const n = asInt(r.sort_order)
      if (!SETTING_CODE_RE.test(c)) return { error: '코드가 올바르지 않습니다' }
      if (n == null || n < 0) return { error: '순서 값이 올바르지 않습니다' }
      order.push({ code: c, sort_order: n })
    }
    // 같은 줄을 두 번 적어 보내면 거절한다 — 무엇이 마지막 값인지 알 수 없다.
    if (new Set(order.map(o => o.code)).size !== order.length) {
      return { error: '같은 코드가 두 번 들어 있습니다' }
    }
    return { kind, spec, action, code: '', patch: {}, order }
  }

  if (action === 'add') {
    const label = str(b.label)
    const sortOrder = asInt(b.sort_order)
    const e = need(SETTING_CODE_RE.test(code), '코드는 영문 대문자·숫자·밑줄만 쓸 수 있습니다')
      ?? need(label !== '', '이름을 입력해주세요')
      ?? need(sortOrder != null && sortOrder >= 0, '순서 값이 올바르지 않습니다')
    if (e) return { error: e }
    const patch: Record<string, string | number | boolean> = {
      code, label, sort_order: sortOrder as number,
    }
    // 비방문(원격) 여부는 **활동 종류에만** 있는 칸이다.
    if (kind === 'activityType') patch.is_remote = asBool(b.is_remote)
    return { kind, spec, action, code, patch, order: [] }
  }

  // 한 줄을 가리키는 일들 — code 가 반드시 있어야 한다.
  if (!SETTING_CODE_RE.test(code)) return { error: '코드가 올바르지 않습니다' }

  if (action === 'rename') {
    const label = str(b.label)
    if (label === '') return { error: '이름을 입력해주세요' }
    return { kind, spec, action, code, patch: { label }, order: [] }
  }
  if (action === 'active') {
    return { kind, spec, action, code, patch: { is_active: asBool(b.is_active) }, order: [] }
  }
  if (action === 'remote') {
    return { kind, spec, action, code, patch: { is_remote: asBool(b.is_remote) }, order: [] }
  }
  // delete — 넣을 값이 없다.
  return { kind, spec, action, code, patch: {}, order: [] }
}
