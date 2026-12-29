/**
 * 記録の修正と削除（SPEC 8.2、3章、4.4、5.7）。
 */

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
  void request
  throw new Error('not implemented')
}

/**
 * DELETE /api/entries/:id：記録を削除し、本文なしの 204 を返す。進行中の記録も削除できる。
 * id の記録がない、または id が uuid 形式でないときは 404 NOT_FOUND「記録が見つかりません」。
 */
export function DELETE(request: Request): Promise<Response> {
  void request
  throw new Error('not implemented')
}
