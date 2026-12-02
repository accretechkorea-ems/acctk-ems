'use client'

// 직원 **전체 목록**을 앱 당 한 번 읽는다 — 담당자 선택·결재선·실적 집계가 모두 같은 값을 본다.
//
// 열 구성이 화면마다 달랐다(`*` / `*, email` / `engineer_id, name, position, resigned_date`…).
// 그래서 같은 화면에서 두 번 읽히기도 했다(/sales·/purchase·/inquiries·/admin —
// docs/perf-baseline.md b). 여기서 **한 벌로 합쳐** 한 번만 읽는다.
//
// 방식은 lib/quoteCategories.ts·lib/teamPerms.ts 와 같다(모듈 캐시 + 무효화 + 훅).
// 행이 수십 줄뿐이라 전부 들고 있어도 부담이 없다. 직원을 고치는 화면(유지보수)은
// 저장 직후 invalidateEngineers() 를 불러야 다른 화면이 새 값을 본다.

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

/** 목록이 쓰는 열. select('*') 를 쓰지 않는다(규칙 5) — 모자라면 여기에 더한다. */
export type EngineerRow = {
  engineer_id: number
  name: string | null
  position: string | null
  teams: string | null
  permission_level: string | null
  /** 역할 — member · admin · super_admin. 칸이 없는 DB 에서는 오지 않는다. */
  role?: string | null
  office: string | null
  email: string | null
  tel: string | null
  initials: string | null
  resigned_date: string | null
  /** 실적 집계 개인 강제(null = 팀을 따른다). 판정은 lib/salesScope.ts 다. */
  in_sales_stats: boolean | null
}

const COLUMNS = 'engineer_id, name, position, teams, permission_level, office, email, tel, initials, resigned_date, in_sales_stats'
/**
 * **역할 칸은 따로 읽는다**(2026-12-02) — 그 칸이 없는 DB 가 아직 있어서, 긴 목록에
 * 그냥 넣으면 42703 으로 **조회 전체가 거절된다**. 길게 한 번 읽어 보고 안 되면 짧은
 * 것으로 내려간다(lib/division.ts 의 TEAM_PERM_COLUMNS_LEGACY 와 같은 길이다).
 */
const COLUMNS_WITH_ROLE = `${COLUMNS}, role`

let cache: Promise<EngineerRow[]> | null = null

/**
 * **고를 수 있는 사람** — 퇴사자를 뺀다 (2026-12-02).
 *
 * 담당자 드롭다운·명함 주인·활동 담당·팀 인원이 전부 이것을 쓴다. 나간 사람을
 * 고르게 두면 그 사람에게 일이 붙고, 목록에서는 보이지 않아 아무도 모른다.
 * **지난 기록의 이름은 그대로 둔다** — 그쪽은 「(퇴사)」를 붙여 보여 준다
 * (lib/timelineAuthor.ts 의 withResigned).
 */
export function pickableEngineers<T extends { resigned_date?: string | null }>(rows: readonly T[]): T[] {
  return rows.filter(e => !String(e.resigned_date ?? '').trim())
}

/** 직원을 더하거나 고친 뒤 부른다. 다음 호출에서 다시 읽는다. */
export function invalidateEngineers(): void {
  cache = null
}

/** 직원 전체(퇴사자 포함 — 기간별 표시 판정은 lib/engineers.ts 가 한다). 정렬은 engineer_id. */
export function loadEngineers(): Promise<EngineerRow[]> {
  if (cache) return cache
  cache = (async () => {
    const supabase = createClient()
    const read = (cols: string) => supabase
      .from('engineers')
      .select(cols)
      .order('engineer_id', { ascending: true })
    let { data, error } = await read(COLUMNS_WITH_ROLE)
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      ;({ data, error } = await read(COLUMNS))
    }
    if (error) {
      // 실패하면 캐시를 비워 다음 호출에서 다시 시도한다.
      console.error('[engineers] 목록 조회 실패', error)
      cache = null
      return []
    }
    return (data ?? []) as unknown as EngineerRow[]
  })()
  return cache
}

/** 화면에서 쓰는 훅. 첫 호출만 조회하고 그 뒤로는 메모리에서 바로 돌려준다. */
export function useEngineers(): { engineers: EngineerRow[]; loading: boolean } {
  const [engineers, setEngineers] = useState<EngineerRow[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let cancelled = false
    void loadEngineers().then(rows => {
      if (cancelled) return
      setEngineers(rows)
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [])
  return { engineers, loading }
}
