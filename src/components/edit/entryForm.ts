/**
 * 記録の入力フォームの値と、API に送る本文を組み立てる純粋関数（SPEC 3章、4.4、5.7、8.2）。
 */
import type { Category, TimeEntry } from '../../../shared/types'

/** フォームの値。すべて入力欄の値（文字列）のまま持つ */
export type EntryFormValues = {
  categoryId: string
  /** 未選択は '' */
  studyTopicId: string
  /** `datetime-local` の値（端末の時刻、`YYYY-MM-DDTHH:MM`）。空欄は '' */
  startedAt: string
  /** null は進行中（終了日時の欄を出さない） */
  endedAt: string | null
}

/** `PATCH /api/entries/:id` の本文。変更した項目だけを持つ */
export type EntryPatch = Partial<
  Pick<TimeEntry, 'category_id' | 'study_topic_id' | 'started_at' | 'ended_at'>
>

/** 組み立ての結果。`message` はシート内にそのまま表示する */
export type EntryPatchResult = { ok: true; body: EntryPatch } | { ok: false; message: string }

/**
 * 記録を、編集シートの初期値にする。日時は端末の時刻の分単位（秒以下は切り捨て）。
 * `study_topic_id` が null なら ''。進行中の記録の `endedAt` は null。
 */
export function toEntryFormValues(_entry: TimeEntry): EntryFormValues {
  void _entry
  throw new Error('not implemented')
}

/**
 * 初期値から変わった項目だけの本文にする。何も変わっていなければ `body` は `{}`。
 *
 * - 変わっていない日時は送らない（分単位に丸めた値で、秒以下を持つ元の時刻を上書きしないため）。
 * - 変わった日時は、端末の時刻として解釈し、タイムゾーン付きの ISO 8601 にする。
 * - `category` が学習内容の不要なものなら、`study_topic_id` は送らない（API が null にする）。
 * - 次の場合は失敗にする：開始日時が空欄「開始日時が正しくありません」、
 *   終了日時が空欄「終了日時が正しくありません」、
 *   学習内容が必須なのに未選択「学習内容を選択してください」。
 *
 * 前後関係・未来・重なりは API で判定する。
 *
 * @param category `values.categoryId` のカテゴリ
 */
export function buildEntryPatch(
  _initial: EntryFormValues,
  _values: EntryFormValues,
  _category: Pick<Category, 'requires_topic'>,
): EntryPatchResult {
  void [_initial, _values, _category]
  throw new Error('not implemented')
}
