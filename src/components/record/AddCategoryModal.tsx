import type { ReactElement } from 'react'
import type { ValidCategoryInput } from '../../../shared/validation'

export type AddCategoryModalProps = {
  /** true の間（追加・開始 API の応答待ち）は、「追加して開始」と「閉じる」を押せない */
  disabled: boolean
  /** カテゴリの追加の失敗のメッセージ。なければ null。モーダルの中に表示する */
  errorMessage: string | null
  /** 「追加して開始」で呼ぶ。name は前後の空白を除いた値。追加と開始は呼び出し側（IdleScreen）が行う */
  onSubmit: (input: ValidCategoryInput) => void
  /** 「閉じる」を押したときに呼ぶ */
  onClose: () => void
}

/**
 * カテゴリの追加モーダル（SPEC 4.3、5.2、10）。
 *
 * - `role="dialog"`・`aria-modal="true"` の要素で、名前は「カテゴリを追加」。下部タブより手前に重ねる。
 * - 入力欄：「名前」（テキスト）、「分類」（ラジオボタン：有意義・中立・無駄。初期値は中立）、
 *   「色」（ラジオボタン：`CATEGORY_COLORS` の名前。初期値は先頭）。
 * - ボタン：「追加して開始」（名前が空か空白だけの間は押せない）、「閉じる」。
 */
export function AddCategoryModal(props: AddCategoryModalProps): ReactElement {
  void props
  throw new Error('not implemented')
}
