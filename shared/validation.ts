/**
 * 記録とカテゴリの入力チェック（SPEC 3章、4.1、7.1、7.2、8.1、8.2）。
 * フロント（送信前のチェック）と API（400 の判定）の両方から使うため、Node 専用・DOM 専用の API には依存しない。
 *
 * - 入力は JSON を parse しただけの値（unknown）を受け取る。型が違う値や項目の欠落も入力エラーとして返し、例外は投げない。
 * - 失敗時の `message` は、API の `error.message` と画面の表示にそのまま使う日本語の文。
 *   複数のルールに違反しているときは、そのうちの1件だけを返す（どれを返すかは決めない）。
 * - 成功時の `value` は決められた項目だけを持つ。入力に余分な項目があっても、エラーにせず取り除く。
 */
import type { Category, Kind, TimeEntry } from './types.js'

/** 入力チェックの結果。`ok` で成功・失敗を判別する */
export type ValidationResult<T> = { ok: true; value: T } | { ok: false; message: string }

/** 入力チェックを通った記録の項目。`category_id` は含まない（カテゴリの取得と存在確認は呼び出し側で行う） */
export type ValidEntryInput = Pick<TimeEntry, 'study_topic_id' | 'started_at' | 'ended_at'>

/** 入力チェックを通ったカテゴリの項目（SPEC 8.2 POST /api/categories の `{ name, kind, color }`） */
export type ValidCategoryInput = Pick<Category, 'name' | 'kind' | 'color'>

/**
 * 記録の入力をチェックする。`category` は記録のカテゴリ、`now` は現在時刻。
 *
 * ルールと、違反したときの `message`：
 * - 入力はオブジェクト：「入力の形式が正しくありません」
 * - `started_at` は日時の文字列（必須）：「開始日時が正しくありません」
 * - `ended_at` は日時の文字列か null（進行中）。省略は不可：「終了日時が正しくありません」
 * - 開始は未来でない。`now` ちょうどは可（SPEC 8.2）：「開始日時に未来の時刻は指定できません」
 * - 終了は開始より後。同時刻は不可（SPEC 7.2）：「終了日時は開始日時より後にしてください」
 *   終了が `now` より後でもエラーにしない（SPEC に終了の未来を禁じる記述がないため）
 * - `requires_topic` が true なら `study_topic_id` は空でない文字列（SPEC 4.4、7.2）：「学習内容を選択してください」
 * - `requires_topic` が false なら `study_topic_id` は null か省略（SPEC 7.2）：「このカテゴリには学習内容を指定できません」
 *
 * 日時は ISO 8601 の `YYYY-MM-DDTHH:MM[:SS[.小数部]]` にタイムゾーン（`Z` か `±HH:MM`）が付いた文字列だけを受け付ける。
 * 実在しない日付・時刻（24:00 を含む）と、範囲外のオフセット（時は 00〜23、分は 00〜59）は受け付けない。
 * 前後関係は文字列ではなく瞬間（ミリ秒精度）で比較する。
 *
 * 成功時の `started_at` / `ended_at` は渡された文字列のまま、`study_topic_id` は string か null にそろえる。
 */
export function validateEntryInput(
  input: unknown,
  category: Pick<Category, 'requires_topic'>,
  now: Date,
): ValidationResult<ValidEntryInput> {
  if (!isObject(input)) return invalid('入力の形式が正しくありません')
  const { started_at, ended_at, study_topic_id = null } = input

  if (!isDateTime(started_at)) return invalid('開始日時が正しくありません')
  if (ended_at !== null && !isDateTime(ended_at)) return invalid('終了日時が正しくありません')

  const start = Date.parse(started_at)
  if (start > now.getTime()) return invalid('開始日時に未来の時刻は指定できません')
  if (ended_at !== null && Date.parse(ended_at) <= start) {
    return invalid('終了日時は開始日時より後にしてください')
  }

  if (category.requires_topic) {
    if (typeof study_topic_id !== 'string' || study_topic_id === '') {
      return invalid('学習内容を選択してください')
    }
    return { ok: true, value: { study_topic_id, started_at, ended_at } }
  }
  if (study_topic_id !== null) return invalid('このカテゴリには学習内容を指定できません')
  return { ok: true, value: { study_topic_id, started_at, ended_at } }
}

/**
 * カテゴリの入力をチェックする。
 *
 * ルールと、違反したときの `message`：
 * - 入力はオブジェクト：「入力の形式が正しくありません」
 * - `name` は、前後の空白を除いて1文字以上の文字列：「カテゴリの名前を入力してください」
 * - `kind` は 'productive' | 'neutral' | 'waste'（SPEC 4.1、7.2）：「分類が正しくありません」
 * - `color` は '#RRGGBB'。大文字・小文字は問わない（SPEC 7.1）：「色の形式が正しくありません」
 *
 * 成功時の `name` は前後の空白を除いた値、`color` は渡された文字列のまま。
 */
export function validateCategoryInput(input: unknown): ValidationResult<ValidCategoryInput> {
  if (!isObject(input)) return invalid('入力の形式が正しくありません')
  const { kind, color } = input

  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (name === '') return invalid('カテゴリの名前を入力してください')
  if (!isKind(kind)) return invalid('分類が正しくありません')
  if (typeof color !== 'string' || !COLOR_PATTERN.test(color)) {
    return invalid('色の形式が正しくありません')
  }
  return { ok: true, value: { name, kind, color } }
}

const KINDS: readonly unknown[] = ['productive', 'neutral', 'waste'] satisfies Kind[]

/** '#RRGGBB' */
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i

/** `YYYY-MM-DDTHH:MM[:SS[.小数部]]` + `Z` か `±HH:MM`。桁と区切りだけを見て、値の範囲は見ない */
const DATE_TIME_PATTERN =
  /^(?<date>\d{4}-\d{2}-\d{2})T(?<hour>\d{2}):(?<minute>\d{2})(?::(?<second>\d{2})(?:\.\d+)?)?(?:Z|[+-](?<offsetHour>\d{2}):(?<offsetMinute>\d{2}))$/

function invalid(message: string): { ok: false; message: string } {
  return { ok: false, message }
}

/** JSON のオブジェクトか（null と配列は除く） */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isKind(value: unknown): value is Kind {
  return KINDS.includes(value)
}

/** 受け付ける形式で書かれ、日付・時刻・オフセットがすべて実在する日時の文字列か */
export function isDateTime(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const parts = DATE_TIME_PATTERN.exec(value)?.groups
  if (!parts) return false
  // 省略された秒と、Z のときのオフセットは 0 とみなす
  const { date, hour, minute, second = '0', offsetHour = '0', offsetMinute = '0' } = parts
  return (
    isRealDate(date) &&
    isRealTime(Number(hour), Number(minute), Number(second)) &&
    isRealTime(Number(offsetHour), Number(offsetMinute), 0)
  )
}

/** `YYYY-MM-DD` が実在する日付か。2026-02-30 が 03-02 に繰り上がる場合もあるため、元の表記に戻るかで確かめる */
function isRealDate(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date)
}

/** 00:00:00〜23:59:59 の範囲か（正規表現で数字だけに絞っているため、負の値は来ない） */
function isRealTime(hour: number, minute: number, second: number): boolean {
  return hour <= 23 && minute <= 59 && second <= 59
}
