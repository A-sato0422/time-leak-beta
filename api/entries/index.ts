/**
 * 記録の一覧と追加（SPEC 8.2、3章、4.4、5.6、5.7）。
 */

/**
 * GET /api/entries?from=&to=：期間と重なる記録を `TimeEntry[]` で返す（200）。
 *
 * - 期間と重なる条件は `started_at < to` かつ（`ended_at > from` または `ended_at` が null）（SPEC 8.2）。
 *   記録は期間で切り取らず、そのまま返す。並びは `started_at` の昇順。該当がなければ `[]`。
 * - 件数が Supabase の1回の取得上限（1000件）を超えても、すべて返す。
 * - `from`・`to` はどちらも必須。形式は `validateEntryInput` の日時と同じ（タイムゾーン付きの ISO 8601）。
 *   クエリの `+` は空白になるため、呼び出し側は値を URL エンコードする。
 * - 不正なら 400 VALIDATION_ERROR。`message` は次のとおり。
 *   - `from` がない、または日時でない：「期間の開始が正しくありません」
 *   - `to` がない、または日時でない：「期間の終了が正しくありません」
 *   - `to` が `from` より後でない：「期間の終了は開始より後にしてください」
 */
export function GET(request: Request): Promise<Response> {
  void request
  throw new Error('not implemented')
}

/**
 * POST /api/entries：終了した記録を追加し、作成した `TimeEntry` を返す（201）。
 *
 * - 本文は `{ category_id, study_topic_id?, started_at, ended_at }`。それ以外の項目は送られても無視する。
 * - 入力が不正なら 400 VALIDATION_ERROR。`message` は `POST /api/entries/start` と同じ
 *   （`checkEntryInput` に合わせる）。`started_at` は省略できない。
 * - `ended_at` は必須。省略・null（進行中の追加は打刻開始を使う）は「終了日時が正しくありません」。
 * - ほかの記録（進行中を含む）と時間が重なれば 409 OVERLAP。`conflicts` は重なる記録。
 * - 追加が DB の制約違反（23505・23P01）になったら、記録を取り直して 409 にする（`violationResponse`）。
 */
export function POST(request: Request): Promise<Response> {
  void request
  throw new Error('not implemented')
}
