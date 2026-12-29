/**
 * 記録の API のテストで使う初期データ。
 */
import { expect } from 'vitest'
import type { Category, StudyTopic, TimeEntry } from '../../shared/types'

export const READING: Category = {
  id: '11111111-1111-4111-8111-111111111111',
  name: '読書',
  color: '#16A34A',
  kind: 'productive',
  requires_topic: false,
  counts_toward_goal: true,
  is_archived: false,
  sort_order: 20,
  created_at: '2026-10-20T00:00:00+00:00',
}
export const ARCHIVED: Category = {
  id: '22222222-2222-4222-8222-222222222222',
  name: '以前の趣味',
  color: '#DB2777',
  kind: 'neutral',
  requires_topic: false,
  counts_toward_goal: false,
  is_archived: true,
  sort_order: 110,
  created_at: '2026-10-20T00:00:00+00:00',
}
export const STUDY: Category = {
  id: '33333333-3333-4333-8333-333333333333',
  name: '自己学習',
  color: '#2563EB',
  kind: 'productive',
  requires_topic: true,
  counts_toward_goal: true,
  is_archived: false,
  sort_order: 10,
  created_at: '2026-10-20T00:00:00+00:00',
}
export const AI: StudyTopic = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'AI',
  color: '#60A5FA',
  sort_order: 20,
}
export const STOCK: StudyTopic = {
  id: '55555555-5555-4555-8555-555555555555',
  name: '株',
  color: '#1D4ED8',
  sort_order: 30,
}
export const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999'

export const OVERLAP = { code: 'OVERLAP', message: '他の記録と時間が重なっています' }
export const ALREADY_RUNNING = { code: 'ALREADY_RUNNING', message: 'すでに進行中の記録があります' }

export function entry(
  no: number,
  started_at: string,
  ended_at: string | null,
  overrides: Partial<TimeEntry> = {},
): TimeEntry {
  return {
    id: `aaaaaaaa-0000-4000-8000-${String(no).padStart(12, '0')}`,
    category_id: READING.id,
    study_topic_id: null,
    started_at,
    ended_at,
    created_at: '2026-10-23T00:00:00+00:00',
    updated_at: '2026-10-23T00:00:00+00:00',
    ...overrides,
  }
}

/** 409 を返すことを確かめる。conflicts の順序は問わない。`conflicts` が undefined ならキーがないこと */
export async function expectConflict(
  res: Response,
  error: { code: string; message: string },
  conflicts?: TimeEntry[],
) {
  const body = (await res.json()) as { error: { conflicts?: TimeEntry[] } }
  body.error.conflicts?.sort((a, b) => a.id.localeCompare(b.id))
  expect({ status: res.status, body }).toStrictEqual({
    status: 409,
    body: { error: conflicts ? { ...error, conflicts } : error },
  })
}
