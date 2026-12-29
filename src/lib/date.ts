import type { TimeEntry } from '../../shared/types'

/** 日付をローカルタイムゾーン（JST、SPEC 3章）で `YYYY-MM-DD` 形式にする。 */
export function formatLocalDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * 期間。`[start, end)`（開始を含み、終了を含まない）。
 * 日・週の範囲と、記録を切り取った区間の両方に使う。長さ（ミリ秒）は `end - start`。
 */
export type Period = {
  start: Date
  end: Date
}

/**
 * 日の範囲（SPEC 6「日の範囲」）。JST の `date` の 0:00 〜 翌日の 0:00。
 *
 * @param date `YYYY-MM-DD` 形式（SPEC 5.1 の URL の `:date`）
 * @throws {RangeError} `date` が `YYYY-MM-DD` 形式でない、または存在しない日付のとき
 */
export function getDayRange(date: string): Period {
  void date
  throw new Error('not implemented')
}

/**
 * `date` を含む週の月曜日を `YYYY-MM-DD` で返す（SPEC 6「週の範囲」、5.1 の `:monday`）。
 *
 * @param date `YYYY-MM-DD` 形式
 * @throws {RangeError} `date` が `YYYY-MM-DD` 形式でない、または存在しない日付のとき
 */
export function getMonday(date: string): string {
  void date
  throw new Error('not implemented')
}

/**
 * `date` を含む週の範囲（SPEC 6「週の範囲」）。月曜 0:00 〜 翌週の月曜 0:00。
 *
 * @param date `YYYY-MM-DD` 形式。月曜日でなくてもよい
 * @throws {RangeError} `date` が `YYYY-MM-DD` 形式でない、または存在しない日付のとき
 */
export function getWeekRange(date: string): Period {
  void date
  throw new Error('not implemented')
}

/**
 * 記録のうち `period` に含まれる区間を返す（SPEC 6「日付をまたぐ記録」「進行中の記録」「未記録」）。
 *
 * - `ended_at` が null（進行中）の記録は、終了時刻を `now` とみなす。
 * - 未来の時間は数えない。`ended_at` が `now` より後の記録も `now` で切り取る。
 * - 日時は瞬間として扱う（ISO 8601 のオフセットの表記によらない）。
 *
 * @returns 切り取った区間。長さが 0 以下になる（含まれる部分がない）ときは null
 */
export function clipEntry(
  entry: Pick<TimeEntry, 'started_at' | 'ended_at'>,
  period: Period,
  now: Date,
): Period | null {
  void [entry, period, now]
  throw new Error('not implemented')
}

/**
 * 時間の長さを `H:MM` で表示する（SPEC 6「時間の表示形式」）。
 *
 * - 時は桁数を揃えず、24 以上もそのまま表示する。分は2桁。
 * - 1分未満は切り捨てる（絶対値に対して）。
 * - 負の値は先頭に `-` を付ける（前週比の差の表示に使う）。0:00 になるときは付けない。
 *
 * @param ms 長さ（ミリ秒）
 * @throws {RangeError} `ms` が有限の数でないとき
 */
export function formatDuration(ms: number): string {
  void ms
  throw new Error('not implemented')
}
