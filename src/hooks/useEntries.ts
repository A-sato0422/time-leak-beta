import type { TimeEntry } from '../../shared/types'
import type { ApiResource } from './apiResource'
import { useApiResource } from './useApiResource'

/**
 * 期間と重なる記録（`GET /api/entries?from=&to=`）を取得する（SPEC 8.2）。
 *
 * - `from`・`to` はタイムゾーン付きの ISO 8601。`apiFetch` の `query` で URL エンコードして送る。
 * - 記録は API が返した順のまま、期間で切り取らずに返す。
 * - `from` か `to` が変わると取り直す。新しい期間の結果が届くまで `data` は undefined、
 *   `error` は null、`isLoading` は true（前の期間の記録を、新しい期間の集計に使わせないため）。
 *   古い期間の応答は捨てる。
 * - 同じ期間の `refetch` は、ほかのフックと同じく前の値を残す（`ApiResource`）。
 */
export function useEntries(from: string, to: string): ApiResource<TimeEntry[]> {
  return useApiResource<TimeEntry[]>('/api/entries', { from, to })
}
