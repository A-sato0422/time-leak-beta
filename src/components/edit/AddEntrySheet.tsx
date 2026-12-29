import { useState, type ReactElement } from 'react'
import type { Category, StudyTopic, TimeEntry } from '../../../shared/types'
import { ApiClientError, apiFetch } from '../../lib/apiClient'
import type { Period } from '../../lib/date'
import { EntrySheet } from './EntrySheet'
import {
  buildEntryCreate,
  toNewEntryFormValues,
  type EntryCreate,
  type EntryFormValues,
} from './entryForm'
import { toConflictRow } from './timeline'

export type AddEntrySheetProps = {
  /** 対象日（`YYYY-MM-DD`）。重なっている記録の時刻の表示に使う */
  date: string
  /** タップした未記録の時間帯。開いたときの値を、初期値と送信に使う */
  gap: Period
  /** アーカイブ済みも含むすべてのカテゴリ */
  categories: Category[]
  studyTopics: StudyTopic[]
  /** 記録を追加できたときに呼ぶ。呼び出し側は一覧を取り直す */
  onChanged: () => void
  /** シートを閉じるときに呼ぶ（「閉じる」、追加の成功） */
  onClose: () => void
}

/**
 * 未記録の時間からの記録の追加シート（SPEC 5.7、8.2）。見出しは「記録の追加」。表示は `EntrySheet`。
 *
 * - 保存：`POST /api/entries` に `buildEntryCreate` の本文を送る。
 * - カテゴリは未選択（「選択してください」）で開く。「削除」は出さない。
 * - 失敗したときは閉じずに、メッセージ（409 は重なっている記録も）を表示する。
 */
export function AddEntrySheet({
  date,
  gap,
  categories,
  studyTopics,
  onChanged,
  onClose,
}: AddEntrySheetProps): ReactElement {
  // 開いたときの時間帯。初期値と送信の両方に使う
  const [openedGap] = useState(() => gap)
  const [initialValues] = useState(() => toNewEntryFormValues(openedGap))
  const [isSending, setIsSending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [conflicts, setConflicts] = useState<readonly TimeEntry[]>([])

  function showError(message: string | null, entries: readonly TimeEntry[] = []) {
    setErrorMessage(message)
    setConflicts(entries)
  }

  /** 追加の API を呼ぶ。成功したら閉じる */
  async function send(body: EntryCreate) {
    showError(null)
    setIsSending(true)
    try {
      await apiFetch('/api/entries', { method: 'POST', body })
      onChanged()
      onClose()
    } catch (e) {
      if (!(e instanceof ApiClientError)) throw e
      showError(e.message, e.conflicts)
    } finally {
      setIsSending(false)
    }
  }

  function save(values: EntryFormValues) {
    const category = categories.find((c) => c.id === values.categoryId)
    const result = buildEntryCreate(openedGap, values, category)
    if (!result.ok) showError(result.message)
    else void send(result.body)
  }

  return (
    <EntrySheet
      title="記録の追加"
      initialValues={initialValues}
      categories={categories}
      studyTopics={studyTopics}
      disabled={isSending}
      errorMessage={errorMessage}
      conflicts={conflicts.map((conflict) => toConflictRow(conflict, categories, date))}
      onSubmit={save}
      onClose={onClose}
    />
  )
}
