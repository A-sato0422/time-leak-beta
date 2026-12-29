/**
 * カテゴリの一覧と追加（SPEC 8.2、4.3）。
 */
import { errorResponse } from '../../server/errors.js'
import { handleRequest, readJsonBody } from '../../server/handler.js'
import { createSupabaseClient } from '../../server/supabase.js'
import { validateCategoryInput } from '../../shared/validation.js'

/**
 * GET /api/categories：カテゴリの一覧を `Category[]` で返す（200）。
 * アーカイブ済みも含める。並びは sort_order の昇順、同じ値なら created_at の昇順。
 */
export function GET(request: Request): Promise<Response> {
  return handleRequest(request, async () => {
    const { data, error } = await createSupabaseClient()
      .from('categories')
      .select()
      .order('sort_order')
      .order('created_at')
    if (error) throw error
    return Response.json(data)
  })
}

/**
 * POST /api/categories：カテゴリを追加し、作成した `Category` を返す（201）。
 *
 * - 本文 `{ name, kind, color }` を `validateCategoryInput` でチェックし、不正なら 400 VALIDATION_ERROR。
 *   それ以外の項目（requires_topic など）は送られても無視し、DB の既定値にする。
 * - sort_order は今ある最大値 + 10（アーカイブ済みも含めて数える。カテゴリが0件なら 10）。
 */
export function POST(request: Request): Promise<Response> {
  return handleRequest(request, async () => {
    const body = await readJsonBody(request)
    const input = body.ok ? validateCategoryInput(body.value) : body
    if (!input.ok) {
      return errorResponse(400, { code: 'VALIDATION_ERROR', message: input.message })
    }

    const supabase = createSupabaseClient()
    const last = await supabase
      .from('categories')
      .select('sort_order')
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (last.error) throw last.error

    const created = await supabase
      .from('categories')
      .insert({ ...input.value, sort_order: (last.data?.sort_order ?? 0) + 10 })
      .select()
      .single()
    if (created.error) throw created.error
    return Response.json(created.data, { status: 201 })
  })
}
