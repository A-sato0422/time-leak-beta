import { useId, type ReactElement } from 'react'
import type { GoalProgress } from '../../lib/aggregate'
import { formatDuration } from '../../lib/date'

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
export function GoalCard({ goal }: GoalCardProps): ReactElement {
  const headingId = useId()
  // 先に 100 を掛ける（`rate * 100` は 29% が 28.999… になるような誤差が出る）
  const percent = Math.floor((goal.totalMs * 100) / goal.targetMs)

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-2 rounded-lg border border-gray-300 p-4"
    >
      <h2 id={headingId} className="font-bold">
        目標進捗
      </h2>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-2xl font-bold tabular-nums">
          {formatDuration(goal.totalMs)} / {formatDuration(goal.targetMs)}
        </p>
        <p className="text-xl tabular-nums">{percent}%</p>
      </div>
      {goal.achieved ? <p className="font-bold text-green-700">目標達成</p> : null}
      <ul>
        {goal.categories.map(({ category, ms }) => (
          <li key={category.id} className="flex items-center gap-2 py-1">
            <span
              aria-hidden="true"
              className="size-3 shrink-0 rounded-sm"
              style={{ backgroundColor: category.color }}
            />
            <span className="min-w-0 flex-1 break-words">{category.name}</span>
            <span className="tabular-nums">{formatDuration(ms)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
