import type { ReactElement } from 'react'

export type WasteDiffProps = {
  /** `summarizeWeek` の `wasteDiffMs`（この週 − 前週） */
  diffMs: number
}

/**
 * 無駄時間合計の前週比（SPEC 5.5、6「前週比」）。
 *
 * - 「前週比」と、時間の差を表示する。増加は `+H:MM`、減少は `-H:MM`、差が1分未満なら `±0:00`。
 */
export function WasteDiff(props: WasteDiffProps): ReactElement {
  void props
  throw new Error('not implemented')
}
