/**
 * 記録の修正と削除（SPEC 8.2、3章、4.4、5.7）。
 */
import {
  checkEntryInput,
  fetchEntriesEndingAfter,
  findConflict,
  isConflictViolation,
  toInputObject,
  validationError,
  violationResponse,
} from '../../../server/entries.js'
import { errorResponse } from '../../../server/errors.js'
import { handleRequest, idFromPath, readJsonBody } from '../../../server/handler.js'
import { createSupabaseClient } from '../../../server/supabase.js'
import type { TimeEntry } from '../../../shared/types.js'

/** PATCH で変更できる項目 */
const FIELDS = ['category_id', 'study_topic_id', 'started_at', 'ended_at']

/**
 * PATCH /api/entries/:id：送られた項目だけを変更し、更新後の `TimeEntry` を返す（200）。
 *
 * - 本文は `{ category_id?, study_topic_id?, started_at?, ended_at? }`。それ以外の項目は送られても無視する。
 *   null は省略ではなく、その値の指定として扱う。`{}` は何も変えずに 200。
 * - id の記録がない、または id が uuid 形式でないときは 404 NOT_FOUND「記録が見つかりません」。
 * - 今の記録に変更する項目を合わせてから、`POST /api/entries` と同じルールと `message` でチェックし、
 *   不正なら 400 VALIDATION_ERROR。本文が JSON として読めないときは
 *   「リクエストの本文が JSON として正しくありません」。
 * - 変更後のカテゴリが学習内容の不要なもので、`study_topic_id` が省略されていれば null にする。
 *   明示的に指定されたら 400「このカテゴリには学習内容を指定できません」。
 * - 終了した記録の `ended_at` に null は指定できない：「終了日時が正しくありません」。
 * - 進行中の記録は `category_id`・`study_topic_id`・`started_at` だけを変更できる（SPEC 5.7）。
 *   `ended_at` の指定（null を含む）は「進行中の記録の終了日時は指定できません」。
 * - 自分以外の記録と時間が重なれば 409 OVERLAP。`conflicts` は重なる記録。
 * - 更新が DB の制約違反（23505・23P01）になったら、記録を取り直して 409 にする（`violationResponse`）。
 * - 指定されていない `ended_at` は書き換えない（取得後に別の操作で停止されても、進行中に戻さない）。
 *   更新の前に削除されたら 404。
 */
export function PATCH(request: Request): Promise<Response> {
  return handleRequest(request, async () => {
    const id = idFromPath(request, 'entries')
    if (id === null) return notFound()

    const body = await readJsonBody(request)
    const object = body.ok ? toInputObject(body.value) : body
    if (!object.ok) return validationError(object.message)
    const changes = Object.fromEntries(
      Object.entries(object.value).filter(([key]) => FIELDS.includes(key)),
    )

    const supabase = createSupabaseClient()
    const found = await supabase.from('time_entries').select().eq('id', id).maybeSingle()
    if (found.error) throw found.error
    const entry: TimeEntry | null = found.data
    if (!entry) return notFound()
    if (Object.keys(changes).length === 0) return Response.json(entry)
    if (entry.ended_at === null && 'ended_at' in changes) {
      return validationError('進行中の記録の終了日時は指定できません')
    }
    if (entry.ended_at !== null && changes.ended_at === null) {
      return validationError('終了日時が正しくありません')
    }

    const { category_id, study_topic_id, started_at, ended_at } = entry
    // 学習内容は、省略時の扱いがカテゴリで変わるため、合わせずに渡す
    const input = await checkEntryInput(
      supabase,
      { category_id, started_at, ended_at, ...changes },
      new Date(),
      study_topic_id,
    )
    if (!input.ok) return validationError(input.message)

    const target = { id: entry.id, ...input.value }
    const fetchEntries = () => fetchEntriesEndingAfter(supabase, target.started_at)
    const conflict = findConflict(target, await fetchEntries())
    if (conflict) return conflict

    // 指定されていない項目は、別の操作の結果を上書きしないように書き換えない。
    // カテゴリを変えるときは、学習内容も合わせて書き換える
    const values =
      'category_id' in changes
        ? { ...changes, study_topic_id: input.value.study_topic_id }
        : changes
    const updated = await supabase
      .from('time_entries')
      .update(values)
      .eq('id', id)
      .select()
      .maybeSingle()
    if (updated.error) {
      if (!isConflictViolation(updated.error.code)) throw updated.error
      return violationResponse(updated.error.code, target, await fetchEntries())
    }
    return updated.data ? Response.json(updated.data) : notFound()
  })
}

/**
 * DELETE /api/entries/:id：記録を削除し、本文なしの 204 を返す。進行中の記録も削除できる。
 * id の記録がない、または id が uuid 形式でないときは 404 NOT_FOUND「記録が見つかりません」。
 */
export function DELETE(request: Request): Promise<Response> {
  return handleRequest(request, async () => {
    const id = idFromPath(request, 'entries')
    if (id === null) return notFound()

    const supabase = createSupabaseClient()
    const deleted = await supabase.from('time_entries').delete().eq('id', id).select('id')
    if (deleted.error) throw deleted.error
    return deleted.data.length > 0 ? new Response(null, { status: 204 }) : notFound()
  })
}

function notFound(): Response {
  return errorResponse(404, { code: 'NOT_FOUND', message: '記録が見つかりません' })
}
