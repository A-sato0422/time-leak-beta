/**
 * 打刻の終了（SPEC 8.2、3章）。
 */
import { toInputObject, validationError } from '../../../server/entries.js'
import { errorResponse } from '../../../server/errors.js'
import { handleRequest, idFromPath, readJsonBody } from '../../../server/handler.js'
import { createSupabaseClient } from '../../../server/supabase.js'
import type { TimeEntry } from '../../../shared/types.js'
import { validateEntryInput } from '../../../shared/validation.js'

/**
 * POST /api/entries/:id/stop：進行中の記録の `ended_at` を設定し、更新後の `TimeEntry` を返す（200）。
 *
 * - 本文は `{ ended_at? }`。本文が空、または `ended_at` を省略したら現在時刻。
 *   それ以外の項目は送られても無視する。
 * - 入力が不正なら 400 VALIDATION_ERROR。`message` は次のとおり。
 *   - 本文が JSON として読めない：「リクエストの本文が JSON として正しくありません」
 *   - 本文がオブジェクトでない：「入力の形式が正しくありません」
 *   - `ended_at` が日時の文字列でない（null を含む）：「終了日時が正しくありません」
 *   - 終了が開始より後でない：「終了日時は開始日時より後にしてください」
 * - id の記録がない、または id が uuid 形式でないときは 404 NOT_FOUND「記録が見つかりません」。
 * - すでに停止している記録は 400 ALREADY_STOPPED「この記録はすでに停止しています」（終了日時は変えない）。
 * - 更新は `ended_at is null` を条件にする。取得後に別の操作で停止された場合も、上書きせず 400 ALREADY_STOPPED。
 * - カテゴリは取得しない。検証するのは終了日時だけ（カテゴリと学習内容は停止で変わらないため）。
 */
export function POST(request: Request): Promise<Response> {
  return handleRequest(request, async () => {
    const id = idFromPath(request, 'entries')
    if (id === null) return notFound()

    // 本文は省略できるため、空なら項目なしとして扱う
    const isEmpty = (await request.clone().text()) === ''
    const body = isEmpty ? { ok: true as const, value: {} } : await readJsonBody(request)
    const object = body.ok ? toInputObject(body.value) : body
    if (!object.ok) return validationError(object.message)
    // validateEntryInput は null を進行中として通すため、停止ではここで弾く
    if (object.value.ended_at === null) return validationError('終了日時が正しくありません')

    const supabase = createSupabaseClient()
    const found = await supabase.from('time_entries').select().eq('id', id).maybeSingle()
    if (found.error) throw found.error
    const entry: TimeEntry | null = found.data
    if (!entry) return notFound()
    if (entry.ended_at !== null) return alreadyStopped()

    const now = new Date()
    const { ended_at = now.toISOString() } = object.value
    // 学習内容は変えないので、今の記録の有無に合わせてチェックする
    const input = validateEntryInput(
      { ...entry, ended_at },
      { requires_topic: entry.study_topic_id !== null },
      now,
    )
    if (!input.ok) return validationError(input.message)

    const updated = await supabase
      .from('time_entries')
      .update({ ended_at: input.value.ended_at })
      .eq('id', id)
      .is('ended_at', null)
      .select()
      .maybeSingle()
    if (updated.error) throw updated.error
    return updated.data ? Response.json(updated.data) : alreadyStopped()
  })
}

function alreadyStopped(): Response {
  return errorResponse(400, { code: 'ALREADY_STOPPED', message: 'この記録はすでに停止しています' })
}

function notFound(): Response {
  return errorResponse(404, { code: 'NOT_FOUND', message: '記録が見つかりません' })
}
