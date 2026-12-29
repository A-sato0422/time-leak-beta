/**
 * 集計タブの各ビューが `useEntries` に渡す期間。
 * どれもタイムゾーン付きの ISO 8601 で、同じ引数（履歴は同じ日の `now`）には同じ文字列を返す
 * （描画のたびに取り直さないようにするため）。
 */
export type EntriesRange = {
  from: string
  to: string
}

/**
 * 日ビュー（SPEC 5.4、6「日の範囲」）。`date` の 0:00 〜 翌日の 0:00。
 *
 * @param date `YYYY-MM-DD` 形式
 * @throws {RangeError} `date` が不正なとき
 */
export function getDayEntriesRange(date: string): EntriesRange {
  void date
  throw new Error('not implemented')
}

/**
 * 週ビュー（SPEC 5.5）。前週比のため、前週の月曜 0:00 〜 翌週の月曜 0:00 の2週間。
 *
 * @param monday 表示する週の月曜日（`YYYY-MM-DD`）
 * @throws {RangeError} `monday` が不正なとき
 */
export function getWeekEntriesRange(monday: string): EntriesRange {
  void monday
  throw new Error('not implemented')
}

/**
 * 履歴ビュー（SPEC 5.6）。全期間。
 * `from` は 2000-01-01 0:00（JST）、`to` は `now` の翌日の 0:00。
 */
export function getHistoryEntriesRange(now: Date): EntriesRange {
  void now
  throw new Error('not implemented')
}
