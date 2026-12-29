import type { Category } from '../../shared/types'
import type { ApiResource } from './apiResource'
import { useApiResource } from './useApiResource'

/**
 * カテゴリの一覧（`GET /api/categories`）を、マウント時に取得する（SPEC 8.2）。
 * アーカイブ済みも含めて、API が返した順のまま返す（絞り込みは画面側で行う）。
 */
export function useCategories(): ApiResource<Category[]> {
  return useApiResource<Category[]>('/api/categories')
}
