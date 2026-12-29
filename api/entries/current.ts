/**
 * 進行中の記録の取得（SPEC 8.2、5.2、5.3）。
 */

/**
 * GET /api/entries/current：進行中（ended_at が null）の記録を `TimeEntry` で返す（200）。
 * 進行中の記録がなければ、本文に `null` を返す（200）。
 */
export async function GET(request: Request): Promise<Response> {
  void request
  throw new Error('not implemented')
}
