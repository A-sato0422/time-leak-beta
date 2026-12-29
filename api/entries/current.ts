/**
 * 進行中の記録の取得（SPEC 8.2、5.2、5.3）。
 */
import { handleRequest } from '../../server/handler.js'
import { createSupabaseClient } from '../../server/supabase.js'

/**
 * GET /api/entries/current：進行中（ended_at が null）の記録を `TimeEntry` で返す（200）。
 * 進行中の記録がなければ、本文に `null` を返す（200）。
 */
export function GET(request: Request): Promise<Response> {
  return handleRequest(request, async () => {
    const { data, error } = await createSupabaseClient()
      .from('time_entries')
      .select()
      .is('ended_at', null)
      .maybeSingle()
    if (error) throw error
    return Response.json(data)
  })
}
