/**
 * カテゴリのアーカイブ（SPEC 8.2、4.3）。
 */
import { errorResponse } from '../../server/errors.js'
import { handleRequest, idFromPath, readJsonBody } from '../../server/handler.js'
import { createSupabaseClient } from '../../server/supabase.js'

/**
 * PATCH /api/categories/:id：カテゴリをアーカイブし、更新後の `Category` を返す（200）。
 * すでにアーカイブ済みでも 200 を返す。
 *
 * - 本文は `{ is_archived: true }` だけを受け付ける。他の値や、他の項目を含む本文は 400 VALIDATION_ERROR
 *   「カテゴリの変更はアーカイブ（is_archived: true）だけができます」。
 *   名前などの変更が黙って無視されると、変更できたと誤解されるため。
 * - id が存在しない、または uuid 形式でないときは 404 NOT_FOUND「カテゴリが見つかりません」。
 */
export function PATCH(request: Request): Promise<Response> {
  return handleRequest(request, async () => {
    const id = idFromPath(request, 'categories')
    if (id === null) return notFound()

    const body = await readJsonBody(request)
    if (!body.ok) return badRequest(body.message)
    if (!isArchiveInput(body.value)) {
      return badRequest('カテゴリの変更はアーカイブ（is_archived: true）だけができます')
    }

    const { data, error } = await createSupabaseClient()
      .from('categories')
      .update({ is_archived: true })
      .eq('id', id)
      .select()
      .maybeSingle()
    if (error) throw error
    return data ? Response.json(data) : notFound()
  })
}

/** `{ is_archived: true }` だけの本文か（他の項目を含むものは除く） */
function isArchiveInput(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'is_archived' in value &&
    value.is_archived === true &&
    Object.keys(value).length === 1
  )
}

function badRequest(message: string): Response {
  return errorResponse(400, { code: 'VALIDATION_ERROR', message })
}

function notFound(): Response {
  return errorResponse(404, { code: 'NOT_FOUND', message: 'カテゴリが見つかりません' })
}
