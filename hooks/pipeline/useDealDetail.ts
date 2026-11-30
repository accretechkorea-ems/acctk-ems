'use client'

/**
 * 포캐스트 **상세 모달이 쓰는 것들** — 여는 일과 그 건에만 필요한 조회 (2026-11-30).
 *
 * 왜 훅인가 — 모달 하나가 네 곳을 더 읽는다(단계 이력 · 할 일 · 활동 종류 · 메모 칸이
 * 있는지). 그 넷을 화면 파일에 풀어 두면 `app/pipeline/page.tsx` 가 또 길어지고, 같은
 * 모달을 다른 화면에서 열 때 그 조회를 다시 적게 된다. **여는 쪽은 open(o) 하나만** 안다.
 *
 * 읽기는 브라우저에서 바로 한다(이 저장소의 읽기 규칙 그대로). **쓰기 가운데 할 일만**
 * 라우트를 지난다(/api/task) — 그 표는 처음부터 그렇게 만들었다.
 */

import { useCallback, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useToast } from '@/components/common/Toast'
import { fetchStageHistories, type StageHistoryRow } from '@/lib/opportunityStageHistory'
import { useActivityTypes, activityTypeLabels } from '@/lib/activityTypes'
import { todayKST } from '@/lib/date'
import type { TaskRow } from '@/lib/tasks'
import type { DealField } from '@/components/forecast/DealDetailModal'
import type { SalesOpportunity } from '@/components/customer/types'

/** 그 칸이 아직 없다(db/opportunity_memo_20261130.sql 적용 전). */
const columnMissing = (e: { code?: string | null } | null | undefined): boolean =>
  e?.code === '42703' || e?.code === 'PGRST204'

/** 메모·종류를 담는 칸 — 둘이 같은 SQL 로 생기므로 하나로 센다. */
const SCHEMA_FIELDS: readonly DealField[] = ['memo', 'kind']

export function useDealDetail({ engineerId, reload }: {
  engineerId: number | null
  /** 저장한 뒤 목록을 다시 읽는다(열린 모달의 값도 그 길로 새로 온다). */
  reload: () => Promise<boolean>
}) {
  const supabase = createClient()
  const toast = useToast()
  const types = useActivityTypes()

  /** 열린 건의 번호. null 이면 모달이 닫혀 있다. */
  const [openId, setOpenId] = useState<number | null>(null)
  const [stages, setStages] = useState<StageHistoryRow[]>([])
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [busy, setBusy] = useState(false)
  /**
   * 메모·종류 칸이 DB 에 있나. **모르는 동안은 있다고 본다** — 없다고 두면 칸이 있는
   * DB 에서도 처음 한 번은 읽기 전용으로 보인다. 저장이 42703 으로 떨어지면 그때 끈다.
   */
  const [hasMemoColumn, setHasMemoColumn] = useState(true)

  const loadTasks = useCallback(async (id: number) => {
    try {
      const res = await fetch('/api/task', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list', ref_type: 'forecast', ref_id: id, done: 'all' }),
      })
      const json = await res.json().catch(() => ({}))
      // 표가 아직 없으면(503 schema) 빈 목록이다 — 모달의 할 일 카드만 비고 나머지는 선다.
      setTasks(res.ok && Array.isArray(json?.rows) ? (json.rows as TaskRow[]) : [])
    } catch {
      setTasks([])
    }
  }, [])

  const loadDetail = useCallback(async (id: number) => {
    const [hist] = await Promise.all([
      fetchStageHistories(supabase, [id]),
      loadTasks(id),
    ])
    setStages(hist.get(id) ?? [])
  }, [supabase, loadTasks])

  /**
   * 연다 — **읽는 일도 여기서 시작한다.**
   *
   * effect 로 「openId 가 바뀌면 읽는다」를 걸지 않는다. 그 꼴이면 상태를 바꾼 렌더가
   * 한 번 돌고 effect 가 또 상태를 바꿔 한 번 더 돈다(eslint set-state-in-effect).
   * 여는 것은 **사람이 누른 일**이라 그 자리에서 함께 하면 된다.
   */
  const open = (o: SalesOpportunity) => {
    setOpenId(o.opportunity_id)
    void loadDetail(o.opportunity_id)
  }
  /** 닫으면 들고 있던 것도 버린다 — 다음에 열 건의 이력이 앞 건 것으로 한 번 깜빡이지 않게. */
  const close = () => { setOpenId(null); setStages([]); setTasks([]) }

  /**
   * 칸 하나를 저장한다 — 창에 저장 버튼이 없으므로 **이것이 저장이다**.
   *
   * 메모·종류는 칸이 아직 없을 수 있다. 42703 을 만나면 **그 사실을 기억해**(hasMemoColumn)
   * 다음부터 그 둘을 읽기 전용으로 세우고, 사람에게는 무엇을 적용해야 하는지 알린다.
   */
  const patch = async (o: SalesOpportunity, field: DealField, value: string | number | null): Promise<boolean> => {
    setBusy(true)
    const body: Record<string, unknown> = { [field]: value, updated_at: new Date().toISOString() }
    const { error } = await supabase.from('sales_opportunities').update(body).eq('opportunity_id', o.opportunity_id)
    setBusy(false)
    if (error) {
      if (columnMissing(error) && SCHEMA_FIELDS.includes(field)) {
        setHasMemoColumn(false)
        toast.error('메모·종류 칸이 아직 없습니다 — db/opportunity_memo_20261130.sql 을 먼저 적용해주세요')
        return false
      }
      console.error('[dealDetail] patch failed', { field, error })
      toast.error(error.message || '저장하지 못했습니다')
      return false
    }
    await reload()
    return true
  }

  /** 활동 한 줄. 날짜는 **오늘**이다 — 한 줄로 담는 자리라 날짜를 묻지 않는다. */
  const addActivity = async (o: SalesOpportunity, activityType: string, content: string): Promise<boolean> => {
    if (!engineerId) { toast.error('사용자 정보를 불러오는 중입니다'); return false }
    setBusy(true)
    const { error } = await supabase.from('sales_activities').insert({
      opportunity_id: o.opportunity_id,
      customer_id: o.customer_id,
      engineer_id: engineerId,
      activity_date: todayKST(),
      activity_type: activityType,
      content: content.trim(),
    })
    setBusy(false)
    if (error) {
      console.error('[dealDetail] add activity failed', error)
      toast.error(error.message || '활동을 담지 못했습니다')
      return false
    }
    await reload()
    return true
  }

  /** 할 일 체크 — 라우트가 한다(/api/task 의 done). */
  const toggleTask = async (taskId: number, done: boolean): Promise<boolean> => {
    const res = await fetch('/api/task', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'done', task_id: taskId, done }),
    })
    if (!res.ok) {
      const json = await res.json().catch(() => ({}))
      toast.error(json?.error ?? '할 일을 고치지 못했습니다')
      return false
    }
    if (openId != null) await loadTasks(openId)
    return true
  }

  return {
    openId, open, close,
    stages, tasks, busy, hasMemoColumn,
    activityTypes: activityTypeLabels(types),
    patch, addActivity, toggleTask,
    refreshTasks: () => { if (openId != null) void loadTasks(openId) },
  }
}
