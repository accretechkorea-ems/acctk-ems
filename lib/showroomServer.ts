import type { SupabaseClient } from '@supabase/supabase-js'

import { DEFAULT_DAILY_HOURS, DEFAULT_DEVICE_STATUS } from './showroom'

/**
 * 쇼룸 — **라우트에서만 부르는 것들** (2026-12-04, 낮 5부에 옮겼다).
 *
 * ── 왜 파일이 갈렸나 ─────────────────────────────────────────────────────
 *   이 둘은 `lib/showroom.ts` 에 있었고, 머리말에 「라우트(service role)에서만
 *   부른다」고 **적어** 두었다. 그런데 `lib/showroom.ts` 는 화면이 import 하는
 *   파일이다 — 그래서 세는 자(`scripts/browserWrites.js`)는 `showroom_devices`
 *   insert 를 **브라우저 쓰기로 세고 있었다**. 주석은 세는 자에게 보이지 않는다.
 *
 *   파일을 갈라 두면 두 가지가 동시에 참이 된다:
 *     ① 세는 수가 **사실과 같아진다**(화면에서 닿지 않으므로 세지 않는다).
 *     ② 「라우트에서만」이 약속이 아니라 **구조**가 된다 — 화면이 import 하면
 *        `scripts/showroom-server-check.js` 가 막는다.
 *
 *   ⚠ 옮긴 것은 **자리뿐**이다. 몸은 한 글자도 바꾸지 않았다.
 */

/**
 * showroom_devices 설정 행을 확인하고, 없으면 기본값으로 만든다 — showroom_usage.device_id 가
 * showroom_devices 를 FK 로 참조하므로 설정 행이 없으면 사용 기록 insert 자체가 실패한다.
 * 사용여부가 꺼진 장비면 막는다. 통과하면 null, 막히면 화면에 띄울 메시지. 라우트(service role)에서만 부른다.
 */
export async function ensureDeviceConfig(sb: SupabaseClient, deviceId: number): Promise<string | null> {
  const { data: cfg, error: cfgErr } = await sb
    .from('showroom_devices')
    .select('device_id, is_active')
    .eq('device_id', deviceId)
    .maybeSingle()
  if (cfgErr) {
    console.error('[showroom] device config lookup failed', { deviceId, error: cfgErr })
    return '장비 설정을 읽지 못했습니다.'
  }
  if (cfg) {
    // 설정이 있는데 사용여부가 꺼져 있으면 새 기록을 넣지 않는다.
    return cfg.is_active === false ? '사용하지 않는 장비에는 기록을 남길 수 없습니다.' : null
  }
  const { error: insErr } = await sb.from('showroom_devices').insert({
    device_id: deviceId,
    daily_hours: DEFAULT_DAILY_HOURS,
    device_status: DEFAULT_DEVICE_STATUS,
    is_active: true,
    sort_order: 0,
  })
  if (insErr) {
    console.error('[showroom] device config create failed', { deviceId, error: insErr })
    return '장비 설정을 만들지 못했습니다.'
  }
  return null
}

/**
 * 쇼룸 장비인지 확인한다 — showroom_sites 사무실 소속이고 삭제되지 않은 devices 행.
 * 라우트가 쓰기 전에 반드시 통과시킨다(화면이 보낸 device_id 를 믿지 않는다).
 * 통과하면 null, 막히면 화면에 띄울 메시지를 돌려준다.
 *
 * 클라이언트를 인자로 받으므로 서버 전용 모듈을 끌어오지 않는다(라우트에서만 부른다).
 */
export async function assertShowroomDevice(sb: SupabaseClient, deviceId: number): Promise<string | null> {
  const { data: sites, error: siteErr } = await sb.from('showroom_sites').select('customer_id')
  if (siteErr) {
    console.error('[showroom] site lookup failed', siteErr)
    return '쇼룸 사무실 정보를 읽지 못했습니다.'
  }
  const siteIds = (sites ?? []).map((s: { customer_id: number }) => s.customer_id)
  if (siteIds.length === 0) return '쇼룸 사무실이 지정되어 있지 않습니다.'

  const { data: device, error: devErr } = await sb
    .from('devices')
    .select('device_id, customer_id, deleted_at')
    .eq('device_id', deviceId)
    .maybeSingle()
  if (devErr) {
    console.error('[showroom] device lookup failed', { deviceId, error: devErr })
    return '장비를 확인하지 못했습니다.'
  }
  if (!device || device.deleted_at) return '쇼룸 장비가 아닙니다.'
  if (!siteIds.includes(device.customer_id)) return '쇼룸 장비가 아닙니다.'
  return null
}
