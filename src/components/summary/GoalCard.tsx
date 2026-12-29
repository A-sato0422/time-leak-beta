import type { ReactElement } from 'react'
import type { GoalProgress } from '../../lib/aggregate'

export type GoalCardProps = {
  /** `summarizeWeek` の `goal` */
  goal: GoalProgress
}

/**
 * 目標進捗カード（SPEC 5.5、6「週目標の進捗」）。
 *
 * - 見出し「目標進捗」を名前に持つ領域（`region`）。
 * - 「合計 / 目標」を `H:MM / H:MM`、達成率を整数の % （小数点以下は切り捨て。100% を超えてもそのまま）で表示する。
 * - `goal.categories` を順に、リストの項目（`listitem`）で「名前」と `H:MM`。
 * - `goal.achieved` のときだけ「目標達成」を表示する。
 */
export function GoalCard(props: GoalCardProps): ReactElement {
  void props
  throw new Error('not implemented')
}
