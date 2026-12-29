/**
 * 打刻の開始（SPEC 8.2、3章、4.4）。
 */

/**
 * POST /api/entries/start：進行中の記録を作成し、作成した `TimeEntry` を返す（201）。
 *
 * - 本文は `{ category_id, study_topic_id?, started_at? }`。`started_at` を省略したら現在時刻。
 *   それ以外の項目（id、ended_at など）は送られても無視する。
 * - 入力が不正なら 400 VALIDATION_ERROR。`message` は次のとおり。ほかは `validateEntryInput` に合わせる。
 *   - 本文がオブジェクトでない：「入力の形式が正しくありません」
 *   - `category_id` がない、または uuid 形式の文字列でない：「カテゴリを指定してください」
 *   - `category_id` のカテゴリがない：「カテゴリが見つかりません」
 *   - 学習内容が必須のカテゴリで、`study_topic_id` が省略・null・空文字：「学習内容を選択してください」
 *   - 学習内容が必須のカテゴリで、`study_topic_id` が省略・null・空文字以外で uuid 形式でない（数値などを含む）：
 *     「学習内容が正しくありません」
 *   - `study_topic_id` の学習内容がない：「学習内容が見つかりません」
 * - 進行中の記録があれば 409 ALREADY_RUNNING「すでに進行中の記録があります」。`conflicts` はその記録1件。
 * - 開始日時以降にかかる記録があれば 409 OVERLAP「他の記録と時間が重なっています」。`conflicts` は重なる記録。
 * - 追加が DB の制約違反（23505・23P01）になったら、記録を取り直して 409 にする。
 *   - 23505 は ALREADY_RUNNING。`conflicts` は進行中の記録。
 *   - 23P01 は、進行中の記録があれば ALREADY_RUNNING（`conflicts` はその記録）、
 *     なければ OVERLAP（`conflicts` は `findOverlaps` の結果）。
 *   - `conflicts` が0件なら省略してよい。
 */
export async function POST(request: Request): Promise<Response> {
  void request
  throw new Error('not implemented')
}
