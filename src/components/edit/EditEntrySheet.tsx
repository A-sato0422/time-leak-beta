import { useState, type ReactElement } from 'react'
import type { Category, StudyTopic, TimeEntry } from '../../../shared/types'
import { ApiClientError, apiFetch } from '../../lib/apiClient'
import { EntrySheet, type ConflictRow } from './EntrySheet'
import { buildEntryPatch, toEntryFormValues, type EntryFormValues } from './entryForm'
import { formatRowTime } from './timeline'

export type EditEntrySheetProps = {
  /** 対象日（`YYYY-MM-DD`）。重なっている記録の時刻の表示に使う */
  date: string
  /** 編集する記録（切り取る前のもの） */
  entry: TimeEntry
  categories: Category[]
  studyTopics: StudyTopic[]
  /** 記録が変わった（保存・削除の成功、対象が存在しない）ときに呼ぶ。呼び出し側は一覧を取り直す */
  onChanged: () => void
  /** シートを閉じるときに呼ぶ（「閉じる」、保存・削除の成功） */
  onClose: () => void
}

/**
 * 記録の修正と削除のシート（SPEC 5.7、8.2）。見出しは「記録の編集」。表示は `EntrySheet`。
 *
 * - 保存：`PATCH /api/entries/:id` に `buildEntryPatch` の本文を送る。`{}` なら送らずに閉じる。
 * - 削除：`DELETE /api/entries/:id`。
 * - 失敗したときは閉じずに、メッセージ（409 は重なっている記録も）を表示する。
 */
export function EditEntrySheet({
  date,
  entry,
  categories,
  studyTopics,
  onChanged,
  onClose,
}: EditEntrySheetProps): ReactElement {
  // 開いたときの値。変更した項目は、これと比べて決める
  const [initialValues] = useState(() => toEntryFormValues(entry))
  const [isSending, setIsSending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [conflicts, setConflicts] = useState<readonly TimeEntry[]>([])

  function showError(message: string | null, entries: readonly TimeEntry[] = []) {
    setErrorMessage(message)
    setConflicts(entries)
  }

  /** 保存・削除の API を呼ぶ。成功したら閉じる */
  async function send(method: 'PATCH' | 'DELETE', body?: unknown) {
    showError(null)
    setIsSending(true)
    try {
      await apiFetch(`/api/entries/${entry.id}`, { method, body })
      onChanged()
      onClose()
    } catch (e) {
      if (!(e instanceof ApiClientError)) throw e
      showError(e.message, e.conflicts)
      // 別の端末で削除された記録は、一覧を取り直す
      if (e.code === 'NOT_FOUND') onChanged()
    } finally {
      setIsSending(false)
    }
  }

  function save(values: EntryFormValues) {
    const category = categories.find((c) => c.id === values.categoryId)
    if (!category) throw new Error(`カテゴリが一覧にありません: ${values.categoryId}`)
    const result = buildEntryPatch(initialValues, values, category)
    if (!result.ok) showError(result.message)
    else if (Object.keys(result.body).length === 0) onClose()
    else void send('PATCH', result.body)
  }

  return (
    <EntrySheet
      title="記録の編集"
      initialValues={initialValues}
      categories={categories}
      studyTopics={studyTopics}
      disabled={isSending}
      errorMessage={errorMessage}
      conflicts={conflicts.map((conflict) => toConflictRow(conflict, categories, date))}
      onSubmit={save}
      onDelete={() => void send('DELETE')}
      onClose={onClose}
    />
  )
}

function toConflictRow(entry: TimeEntry, categories: Category[], date: string): ConflictRow {
  const start = formatRowTime(new Date(entry.started_at), date, 'start')
  const end =
    entry.ended_at === null ? '進行中' : formatRowTime(new Date(entry.ended_at), date, 'end')
  return {
    id: entry.id,
    // 画面を開いたあとに別の端末で追加されたカテゴリは、一覧にない
    categoryName: categories.find((c) => c.id === entry.category_id)?.name ?? '不明なカテゴリ',
    time: `${start}〜${end}`,
  }
}
