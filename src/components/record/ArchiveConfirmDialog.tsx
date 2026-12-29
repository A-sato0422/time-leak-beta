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
export function ArchiveConfirmDialog(props: ArchiveConfirmDialogProps): ReactElement {
  void props
  throw new Error('not implemented')
}
