import type { TimeEntry } from '../../shared/types'
import type { ApiResource } from './apiResource'
import { useApiResource } from './useApiResource'

/**
 * 進行中の記録（`GET /api/entries/current`）を、マウント時に取得する（SPEC 8.2、5.2、5.3）。
 * `data` は、null が「進行中の記録がない」、undefined が「まだ取得できていない」。
 */
export function useCurrentEntry(): ApiResource<TimeEntry | null> {
  return useApiResource<TimeEntry | null>('/api/entries/current')
}
