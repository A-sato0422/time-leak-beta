import type { ReactElement } from 'react'
import type { Category, StudyTopic } from '../../../shared/types'
import type { Period } from '../../lib/date'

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
export function AddEntrySheet(props: AddEntrySheetProps): ReactElement {
  void props
  throw new Error('not implemented')
}
