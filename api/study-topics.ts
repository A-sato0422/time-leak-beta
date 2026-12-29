import { handleRequest } from '../server/handler.js'
import { createSupabaseClient } from '../server/supabase.js'

/**
 * GET /api/study-topics：学習内容の一覧を `StudyTopic[]` で返す（200）。並びは sort_order の昇順（SPEC 8.2、4.4）。
 */
export function GET(request: Request): Promise<Response> {
  return handleRequest(request, async () => {
    const { data, error } = await createSupabaseClient()
      .from('study_topics')
      .select()
      .order('sort_order')
    if (error) throw error
    return Response.json(data)
  })
}
