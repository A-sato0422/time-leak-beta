import type { ReactElement } from 'react'
import type { TimeEntry } from '../../../shared/types'

export type RunningScreenProps = {
  /** 進行中の記録（`ended_at` が null） */
  entry: TimeEntry
  /** 停止に成功したあとに呼ぶ。RecordPage は進行中の記録を取り直す */
  onStopped: () => Promise<void> | void
  /**
   * 停止が 400 ALREADY_STOPPED・404 NOT_FOUND で失敗したとき（別の端末で停止・削除された）に、
   * API の message を付けて呼ぶ。RecordPage はメッセージを表示して、進行中の記録を取り直す
   */
  onOutdated: (message: string) => Promise<void> | void
}

/**
 * 記録タブの進行中画面（SPEC 5.3、3章、10）。
 *
 * - カテゴリ名（学習内容があれば学習内容も）は見出し。カテゴリの色は `data-testid="category-color"`
 *   の要素の背景色にする。開始時刻は「開始 HH:mm」（開始日が今日でなければ「開始 M月D日 HH:mm」）。
 * - 経過時間は `role="timer"`・名前「経過時間」の要素に `H:MM:SS` で表示する。
 * - 停止時刻の微調整チップ（`TimeAdjustChips`、名前は「停止時刻」）と「停止」ボタンを置く。
 */
export function RunningScreen(props: RunningScreenProps): ReactElement {
  void props
  throw new Error('not implemented')
}
