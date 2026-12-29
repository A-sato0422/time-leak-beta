import { useId, useState, type FormEvent, type ReactElement } from 'react'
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
 *   初期値のカテゴリが ''（追加）なら、先頭に「選択してください」を出す。
 * - 学習内容は自動で選ばず、未選択（値は ''）の状態を持つ。
 * - `errorMessage` は `role="alert"` の要素に表示する。`conflicts` は1件を1つの listitem にする。
 */
export function EntrySheet({
  title,
  initialValues,
  categories,
  studyTopics,
  disabled,
  errorMessage,
  conflicts,
  onSubmit,
  onDelete,
  onClose,
}: EntrySheetProps): ReactElement {
  const titleId = useId()
  const [values, setValues] = useState(initialValues)
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)
  const options = categories.filter(
    (category) => !category.is_archived || category.id === initialValues.categoryId,
  )
  const requiresTopic = categories.find((c) => c.id === values.categoryId)?.requires_topic

  function update(changes: Partial<EntryFormValues>) {
    setValues((previous) => ({ ...previous, ...changes }))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    // 削除の確認中は、入力欄の Enter で保存しない
    if (!disabled && !isConfirmingDelete) onSubmit(values)
  }

  return (
    // 下部タブより手前に重ね、画面全体を覆って背後の操作を防ぐ
    <div className="fixed inset-0 z-10 flex flex-col justify-end bg-black/40">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[90dvh] overflow-y-auto rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <form onSubmit={submit} className="flex flex-col gap-3">
          <h2 id={titleId} className="font-bold">
            {title}
          </h2>
          <label className={LABEL_CLASS}>
            カテゴリ
            <select
              value={values.categoryId}
              onChange={(e) => update({ categoryId: e.target.value })}
              className={FIELD_CLASS}
            >
              {initialValues.categoryId === '' ? <option value="">選択してください</option> : null}
              {options.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          {requiresTopic ? (
            <label className={LABEL_CLASS}>
              学習内容
              <select
                value={values.studyTopicId}
                onChange={(e) => update({ studyTopicId: e.target.value })}
                className={FIELD_CLASS}
              >
                <option value="">選択してください</option>
                {studyTopics.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className={LABEL_CLASS}>
            開始日時
            <input
              type="datetime-local"
              value={values.startedAt}
              onChange={(e) => update({ startedAt: e.target.value })}
              className={FIELD_CLASS}
            />
          </label>
          {values.endedAt !== null ? (
            <label className={LABEL_CLASS}>
              終了日時
              <input
                type="datetime-local"
                value={values.endedAt}
                onChange={(e) => update({ endedAt: e.target.value })}
                className={FIELD_CLASS}
              />
            </label>
          ) : null}
          {errorMessage ? (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
              <p role="alert">{errorMessage}</p>
              {conflicts.length > 0 ? (
                <ul className="mt-2 flex flex-col gap-1 text-gray-700">
                  {conflicts.map((conflict) => (
                    <li key={conflict.id} className="flex flex-wrap gap-x-2">
                      <span className="tabular-nums">{conflict.time}</span>
                      <span className="font-bold break-all">{conflict.categoryName}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {isConfirmingDelete && onDelete ? (
            <>
              <p className="text-center">この記録を削除しますか？</p>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  // 応答待ちと失敗は、編集の表示で示す
                  setIsConfirmingDelete(false)
                  onDelete()
                }}
                className="min-h-12 rounded-lg bg-red-600 font-bold text-white disabled:opacity-50"
              >
                削除する
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => setIsConfirmingDelete(false)}
                className={SUB_BUTTON_CLASS}
              >
                キャンセル
              </button>
            </>
          ) : (
            <>
              <button
                type="submit"
                disabled={disabled}
                className="min-h-12 rounded-lg bg-blue-600 font-bold text-white disabled:opacity-50"
              >
                保存
              </button>
              <div className="flex gap-3">
                {onDelete ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setIsConfirmingDelete(true)}
                    className="min-h-12 flex-1 rounded-lg border border-red-300 text-red-600 disabled:opacity-50"
                  >
                    削除
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onClose}
                  className={`flex-1 ${SUB_BUTTON_CLASS}`}
                >
                  閉じる
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  )
}

const LABEL_CLASS = 'flex flex-col gap-1 text-sm text-gray-600'
// iOS の datetime-local は固有の幅を持つため、min-w-0 で画面の幅に収める
const FIELD_CLASS =
  'min-h-12 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 text-base text-black'
const SUB_BUTTON_CLASS =
  'min-h-12 rounded-lg border border-gray-300 text-gray-600 disabled:opacity-50'
