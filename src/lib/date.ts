import type { TimeEntry } from '../../shared/types'

/** 日付をローカルタイムゾーン（JST、SPEC 3章）で `YYYY-MM-DD` 形式にする。 */
export function formatLocalDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const MS_PER_MINUTE = 60 * 1000

/** `YYYY-MM-DD` をローカルの 0:00 にする。形式が違う、または存在しない日付は RangeError。 */
function parseLocalDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match) {
    const [, y, m, d] = match.map(Number)
    const date = new Date(y, m - 1, d)
    // 存在しない日付（02-30 など）は繰り上がるため、元の文字列と一致しない
    if (formatLocalDate(date) === value) return date
  }
  throw new RangeError(`日付が不正です: ${value}`)
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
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
  const start = parseLocalDate(date)
  return { start, end: addDays(start, 1) }
}

/**
 * `date` を含む週の月曜日を `YYYY-MM-DD` で返す（SPEC 6「週の範囲」、5.1 の `:monday`）。
 *
 * @param date `YYYY-MM-DD` 形式
 * @throws {RangeError} `date` が `YYYY-MM-DD` 形式でない、または存在しない日付のとき
 */
export function getMonday(date: string): string {
  const day = parseLocalDate(date)
  // getDay() は日曜が 0。月曜からの経過日数に直す
  return formatLocalDate(addDays(day, -((day.getDay() + 6) % 7)))
}

/**
 * `date` を含む週の範囲（SPEC 6「週の範囲」）。月曜 0:00 〜 翌週の月曜 0:00。
 *
 * @param date `YYYY-MM-DD` 形式。月曜日でなくてもよい
 * @throws {RangeError} `date` が `YYYY-MM-DD` 形式でない、または存在しない日付のとき
 */
export function getWeekRange(date: string): Period {
  const start = parseLocalDate(getMonday(date))
  return { start, end: addDays(start, 7) }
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
  const endedAt = entry.ended_at === null ? now.getTime() : Date.parse(entry.ended_at)
  const start = Math.max(Date.parse(entry.started_at), period.start.getTime())
  const end = Math.min(endedAt, now.getTime(), period.end.getTime())
  return start < end ? { start: new Date(start), end: new Date(end) } : null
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
  if (!Number.isFinite(ms)) {
    throw new RangeError(`長さが有限の数ではありません: ${ms}`)
  }
  const total = Math.floor(Math.abs(ms) / MS_PER_MINUTE)
  const sign = ms < 0 && total > 0 ? '-' : ''
  const minutes = String(total % 60).padStart(2, '0')
  return `${sign}${Math.floor(total / 60)}:${minutes}`
}

/**
 * 経過時間を `H:MM:SS` で表示する（SPEC 5.3）。
 * 1秒未満は切り捨て、時は24以上もそのまま表示する。負の値（端末の時計の遅れ）は `0:00:00`。
 *
 * @param ms 長さ（ミリ秒）
 */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const minutes = String(Math.floor(total / 60) % 60).padStart(2, '0')
  const seconds = String(total % 60).padStart(2, '0')
  return `${Math.floor(total / 3600)}:${minutes}:${seconds}`
}

/** 進行中の記録の開始時刻の表示。`開始 HH:mm`、開始日が今日でなければ `開始 M月D日 HH:mm` */
export function formatStartedAt(startedAt: Date, now: Date): string {
  const time = [startedAt.getHours(), startedAt.getMinutes()]
    .map((value) => String(value).padStart(2, '0'))
    .join(':')
  if (formatLocalDate(startedAt) === formatLocalDate(now)) return `開始 ${time}`
  return `開始 ${startedAt.getMonth() + 1}月${startedAt.getDate()}日 ${time}`
}
