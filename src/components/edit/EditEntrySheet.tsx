import type { ReactElement } from 'react'
import type { Category, StudyTopic, TimeEntry } from '../../../shared/types'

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
export function EditEntrySheet(_props: EditEntrySheetProps): ReactElement {
  void _props
  throw new Error('not implemented')
}
