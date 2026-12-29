import type { ReactElement } from 'react'
import type { StudyTopic } from '../../../shared/types'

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
export function StudyTopicSheet(props: StudyTopicSheetProps): ReactElement {
  void props
  throw new Error('not implemented')
}
