import type { ReactElement } from 'react'
import { formatDuration } from '../../lib/date'

export type WasteDiffProps = {
  /** `summarizeWeek` の `wasteDiffMs`（この週 − 前週） */
  diffMs: number
}

const MS_PER_MINUTE = 60 * 1000

/**
 * 無駄時間合計の前週比（SPEC 5.5、6「前週比」）。
 *
 * - 「前週比」と、時間の差を表示する。増加は `+H:MM`、減少は `-H:MM`、差が1分未満なら `±0:00`。
 */
export function WasteDiff({ diffMs }: WasteDiffProps): ReactElement {
  return (
    <p className="flex justify-between py-1">
      <span>前週比</span>
      <span className="tabular-nums">{formatDiff(diffMs)}</span>
    </p>
  )
}

/** 減少の `-` は `formatDuration` が付ける */
function formatDiff(diffMs: number): string {
  if (Math.abs(diffMs) < MS_PER_MINUTE) return `±${formatDuration(0)}`
  return `${diffMs > 0 ? '+' : ''}${formatDuration(diffMs)}`
}
