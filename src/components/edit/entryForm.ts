/**
 * 記録の入力フォームの値と、API に送る本文を組み立てる純粋関数（SPEC 3章、4.4、5.7、8.2）。
 */
import type { Category, TimeEntry } from '../../../shared/types'
import { formatLocalDate, type Period } from '../../lib/date'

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
export function toEntryFormValues(entry: TimeEntry): EntryFormValues {
  return {
    categoryId: entry.category_id,
    studyTopicId: entry.study_topic_id ?? '',
    startedAt: toLocalInputValue(entry.started_at),
    endedAt: entry.ended_at === null ? null : toLocalInputValue(entry.ended_at),
  }
}

/** ISO 8601 の日時を、`datetime-local` の値（端末の時刻の分単位）にする */
function toLocalInputValue(iso: string): string {
  const date = new Date(iso)
  const time = [date.getHours(), date.getMinutes()]
    .map((value) => String(value).padStart(2, '0'))
    .join(':')
  return `${formatLocalDate(date)}T${time}`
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
  initial: EntryFormValues,
  values: EntryFormValues,
  category: Pick<Category, 'requires_topic'>,
): EntryPatchResult {
  // タイムゾーンのない値は、端末の時刻として解釈される
  const startedAt = new Date(values.startedAt)
  if (Number.isNaN(startedAt.getTime())) {
    return { ok: false, message: '開始日時が正しくありません' }
  }
  const endedAt = values.endedAt === null ? null : new Date(values.endedAt)
  if (endedAt !== null && Number.isNaN(endedAt.getTime())) {
    return { ok: false, message: '終了日時が正しくありません' }
  }
  if (category.requires_topic && values.studyTopicId === '') {
    return { ok: false, message: '学習内容を選択してください' }
  }

  const body: EntryPatch = {}
  if (values.categoryId !== initial.categoryId) body.category_id = values.categoryId
  if (category.requires_topic && values.studyTopicId !== initial.studyTopicId) {
    body.study_topic_id = values.studyTopicId
  }
  if (values.startedAt !== initial.startedAt) body.started_at = startedAt.toISOString()
  if (endedAt !== null && values.endedAt !== initial.endedAt) body.ended_at = endedAt.toISOString()
  return { ok: true, body }
}

/** `POST /api/entries` の本文。学習内容が不要なカテゴリでは `study_topic_id` を持たない */
export type EntryCreate = Pick<TimeEntry, 'category_id' | 'started_at'> & {
  study_topic_id?: string
  ended_at: string
}

/** 組み立ての結果。`message` はシート内にそのまま表示する */
export type EntryCreateResult = { ok: true; body: EntryCreate } | { ok: false; message: string }

/**
 * 未記録の時間帯を、追加シートの初期値にする（SPEC 5.7）。
 * `categoryId` と `studyTopicId` は ''（未選択）。日時は端末の時刻の分単位（秒以下は切り捨て）。
 */
export function toNewEntryFormValues(gap: Period): EntryFormValues {
  return {
    categoryId: '',
    studyTopicId: '',
    startedAt: toLocalInputValue(gap.start.toISOString()),
    endedAt: toLocalInputValue(gap.end.toISOString()),
  }
}

/**
 * 追加の本文を組み立てる（SPEC 8.2）。
 *
 * - 日時が `toNewEntryFormValues(gap)` の値のままなら、`gap` の正確な時刻を送る
 *   （分に丸めると、直前の記録と重なるため）。変わっていれば、端末の時刻として解釈して送る。
 *   開始と終了は別々に判定する。日時はタイムゾーン付きの ISO 8601。
 * - `category` が学習内容の不要なものなら、`study_topic_id` は本文に含めない。
 * - 次の場合は失敗にする：カテゴリが未選択（`category` が undefined）「カテゴリを選択してください」、
 *   開始日時が空欄「開始日時が正しくありません」、終了日時が空欄「終了日時が正しくありません」、
 *   学習内容が必須なのに未選択「学習内容を選択してください」。
 *
 * 前後関係・未来・重なりは API で判定する。
 *
 * @param gap シートを開いたときの未記録の時間帯
 * @param category `values.categoryId` のカテゴリ。未選択なら undefined
 */
export function buildEntryCreate(
  gap: Period,
  values: EntryFormValues,
  category: Pick<Category, 'requires_topic'> | undefined,
): EntryCreateResult {
  if (!category) return { ok: false, message: 'カテゴリを選択してください' }
  const initial = toNewEntryFormValues(gap)
  // 変えていない日時は、分に丸める前の時刻を使う
  const startedAt = values.startedAt === initial.startedAt ? gap.start : new Date(values.startedAt)
  if (Number.isNaN(startedAt.getTime())) {
    return { ok: false, message: '開始日時が正しくありません' }
  }
  // 追加する記録は進行中にできないため、null（欄なし）も空欄として扱う
  const endedAt = values.endedAt === initial.endedAt ? gap.end : new Date(values.endedAt ?? '')
  if (Number.isNaN(endedAt.getTime())) {
    return { ok: false, message: '終了日時が正しくありません' }
  }
  if (category.requires_topic && values.studyTopicId === '') {
    return { ok: false, message: '学習内容を選択してください' }
  }

  return {
    ok: true,
    body: {
      category_id: values.categoryId,
      ...(category.requires_topic ? { study_topic_id: values.studyTopicId } : {}),
      started_at: startedAt.toISOString(),
      ended_at: endedAt.toISOString(),
    },
  }
}
