/**
 * 打刻の終了（SPEC 8.2、3章）。
 */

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
export async function POST(request: Request): Promise<Response> {
  void request
  throw new Error('not implemented')
}
