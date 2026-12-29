import type { ReactElement } from 'react'

/** 何分前の時刻にするか。0 は「今」（SPEC 5.2、5.3） */
export type MinutesAgo = 0 | 5 | 10 | 15

export type TimeAdjustChipsProps = {
  /** チップのまとまりの名前（例：「開始時刻」。T16 は「停止時刻」） */
  label: string
  value: MinutesAgo
  onChange: (value: MinutesAgo) => void
}

/** 時刻の微調整チップ「今」「−5分」「−10分」「−15分」。選択中のチップは aria-pressed で表す */
export function TimeAdjustChips(props: TimeAdjustChipsProps): ReactElement {
  void props
  throw new Error('not implemented')
}
