import type { ReactElement } from 'react'

export type IdleScreenProps = {
  /** 開始に成功したあとに呼ぶ。RecordPage は進行中の記録を取り直す */
  onStarted: () => Promise<void> | void
}

/**
 * 記録タブの待機中画面（SPEC 5.2、10）。
 * 今日の日付、開始時刻の微調整チップ、分類ごとのカテゴリボタン、「今日の記録を見る」リンクを表示し、
 * タップで打刻を開始する。
 */
export function IdleScreen(props: IdleScreenProps): ReactElement {
  void props
  throw new Error('not implemented')
}
