import type { ReactElement } from 'react'
import type { StudyTopic } from '../../../shared/types'
import { useStudyTopics } from '../../hooks/useStudyTopics'

export type StudyTopicSheetProps = {
  /** true の間（開始 API の応答待ち）は、学習内容のボタンと「閉じる」を押せない */
  disabled: boolean
  /** 開始の失敗のメッセージ。なければ null。シートが画面を覆うため、シートの中に表示する */
  startError: string | null
  /** 学習内容をタップしたときに呼ぶ。開始は呼び出し側（IdleScreen）が行う */
  onSelect: (topic: StudyTopic) => void
  /** 「閉じる」を押したときに呼ぶ */
  onClose: () => void
}

/**
 * 学習内容の選択シート（SPEC 4.4、5.2、10）。画面の下端に表示する。
 *
 * - `role="dialog"`・`aria-modal="true"` の要素で、名前は「学習内容を選ぶ」。
 *   jsdom が対応していないため、`<dialog>` の `showModal` は使わない。
 *   背景に `aria-hidden` は付けない。
 * - 学習内容は `useStudyTopics` で取得し（シートを開いたときに取得する）、API が返した順に、
 *   名前をボタン名にして並べる。ボタンの枠線の色は学習内容の色。
 * - 下部タブ（高さ約49px）に隠れないようにする（タブより手前に重ねるか、タブの上に置く）。
 */
export function StudyTopicSheet({
  disabled,
  startError,
  onSelect,
  onClose,
}: StudyTopicSheetProps): ReactElement {
  const topics = useStudyTopics()

  return (
    // 下部タブより手前に重ね、画面全体を覆って背後の操作を防ぐ
    <div className="fixed inset-0 z-10 flex flex-col justify-end bg-black/40">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="study-topic-sheet-title"
        className="flex max-h-[80dvh] flex-col gap-3 overflow-y-auto rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <h2 id="study-topic-sheet-title" className="font-bold">
          学習内容を選ぶ
        </h2>
        {topics.data ? (
          topics.data.length === 0 ? (
            <p className="text-center text-gray-500">学習内容がありません</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {topics.data.map((topic) => (
                <button
                  key={topic.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelect(topic)}
                  style={{ borderColor: topic.color }}
                  className="min-h-14 rounded-lg border-2 px-2 py-2 font-bold break-words active:bg-gray-100 disabled:opacity-50"
                >
                  {topic.name}
                </button>
              ))}
            </div>
          )
        ) : topics.error ? (
          <div className="flex flex-col gap-2">
            <p role="alert" className="text-sm text-red-600">
              {topics.error.message}
            </p>
            <button
              type="button"
              onClick={() => void topics.refetch()}
              className="min-h-12 rounded-lg border border-gray-300 font-bold"
            >
              再試行
            </button>
          </div>
        ) : (
          <p className="text-center text-gray-500">読み込み中</p>
        )}
        {startError ? (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
            {startError}
          </p>
        ) : null}
        <button
          type="button"
          disabled={disabled}
          onClick={onClose}
          className="min-h-12 rounded-lg border border-gray-300 text-gray-600 disabled:opacity-50"
        >
          閉じる
        </button>
      </div>
    </div>
  )
}
