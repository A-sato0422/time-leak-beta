import type { ReactElement } from 'react'
import type { Category } from '../../../shared/types'

export type ArchiveConfirmDialogProps = {
  /** アーカイブするカテゴリ */
  category: Category
  /** true の間（アーカイブ API の応答待ち）は、「アーカイブ」と「キャンセル」を押せない */
  disabled: boolean
  /** アーカイブの失敗のメッセージ。なければ null。ダイアログの中に表示する */
  errorMessage: string | null
  /** 「アーカイブ」を押したときに呼ぶ。API は呼び出し側（IdleScreen）が呼ぶ */
  onConfirm: () => void
  /** 「キャンセル」を押したときに呼ぶ */
  onCancel: () => void
}

/**
 * カテゴリのアーカイブの確認（SPEC 4.3、5.2）。
 *
 * - `role="dialog"`・`aria-modal="true"` の要素で、名前は「カテゴリのアーカイブ」。下部タブより手前に重ねる。
 * - 本文は「「（カテゴリ名）」をアーカイブしますか？」と「過去の記録と集計には残ります」。
 * - ボタン：「アーカイブ」「キャンセル」。
 */
export function ArchiveConfirmDialog({
  category,
  disabled,
  errorMessage,
  onConfirm,
  onCancel,
}: ArchiveConfirmDialogProps): ReactElement {
  return (
    // 下部タブより手前に重ね、画面全体を覆って背後の操作を防ぐ
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="archive-confirm-dialog-title"
        className="flex w-full max-w-sm flex-col gap-3 rounded-2xl bg-white p-4"
      >
        <h2 id="archive-confirm-dialog-title" className="font-bold">
          カテゴリのアーカイブ
        </h2>
        <p className="break-words">「{category.name}」をアーカイブしますか？</p>
        <p className="text-sm text-gray-600">過去の記録と集計には残ります</p>
        {errorMessage ? (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
            {errorMessage}
          </p>
        ) : null}
        <button
          type="button"
          disabled={disabled}
          onClick={onConfirm}
          className="min-h-12 rounded-lg bg-red-600 font-bold text-white disabled:opacity-50"
        >
          アーカイブ
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onCancel}
          className="min-h-12 rounded-lg border border-gray-300 text-gray-600 disabled:opacity-50"
        >
          キャンセル
        </button>
      </div>
    </div>
  )
}
