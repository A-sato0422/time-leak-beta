import type { ReactElement } from 'react'
import type { Category, StudyTopic } from '../../../shared/types'
import type { EntryFormValues } from './entryForm'

/** 重なっている記録の表示用の1行（SPEC 5.7） */
export type ConflictRow = {
  id: string
  categoryName: string
  /** 例：'09:00〜10:00'、'12:00〜進行中' */
  time: string
}

export type EntrySheetProps = {
  /** シートの見出し（dialog の名前） */
  title: string
  /** 入力欄の初期値 */
  initialValues: EntryFormValues
  /** アーカイブ済みも含むすべてのカテゴリ。選択肢の絞り込みはシートで行う */
  categories: Category[]
  studyTopics: StudyTopic[]
  /** true の間（API の応答待ち）は、ボタンを押せない */
  disabled: boolean
  /** 入力や API の失敗のメッセージ。なければ null */
  errorMessage: string | null
  /** 409 で重なっている記録。なければ空の配列 */
  conflicts: ConflictRow[]
  /** 「保存」を押したときに呼ぶ */
  onSubmit: (values: EntryFormValues) => void
  /** 指定したときだけ「削除」を出す。確認で「削除する」を押したときに呼ぶ */
  onDelete?: () => void
  /** 「閉じる」を押したときに呼ぶ */
  onClose: () => void
}

/**
 * 記録の入力シート（SPEC 5.7、10）。API は呼ばない。T27 の追加シートでも使う。
 *
 * - `role="dialog"`・`aria-modal="true"`。下部タブより手前に重ねる。
 * - 入力欄：「カテゴリ」「学習内容」（学習内容が必須のカテゴリのときだけ）「開始日時」
 *   「終了日時」（`endedAt` が null でないときだけ）。日時は `datetime-local`。
 * - カテゴリの選択肢は、アーカイブ済みでないものと、初期値のカテゴリ。順は `categories` のまま。
 * - 学習内容は自動で選ばず、未選択（値は ''）の状態を持つ。
 * - `errorMessage` は `role="alert"` の要素に表示する。`conflicts` は1件を1つの listitem にする。
 */
export function EntrySheet(_props: EntrySheetProps): ReactElement {
  void _props
  throw new Error('not implemented')
}
