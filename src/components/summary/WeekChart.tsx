import type { ReactElement } from 'react'
import { Link } from 'react-router'
import type { StackItem, WeekDay } from '../../lib/aggregate'
import { formatDuration, getDayRange } from '../../lib/date'

export type WeekChartProps = {
  /** `summarizeWeek` の `days`（月〜日の7件） */
  days: WeekDay[]
}

/** `Date.getDay()` の順 */
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']

/**
 * 曜日別の積み上げ棒グラフ（SPEC 5.5）。
 *
 * - 名前が「曜日別の積み上げ棒グラフ」のリストで、1日が1項目（月〜日の順）。
 * - 各項目は `/summary/day/:date` へのリンク（棒全体）。リンクの `aria-label` は「M/D（曜）の記録を見る」。
 * - 段は `role="img"` の要素で、`days[].stacks` の順（DOM の順）に下から積む。
 *   `aria-label` は「名前 H:MM」（学習内容は「自己学習（AI） H:MM」）。
 * - 段の高さは、インラインの `height`（%）。棒の高さ全体を24時間とする。色は `background-color`。
 */
export function WeekChart({ days }: WeekChartProps): ReactElement {
  return (
    <ul aria-label="曜日別の積み上げ棒グラフ" className="flex gap-1">
      {days.map((day) => (
        <DayColumn key={day.date} day={day} />
      ))}
    </ul>
  )
}

function DayColumn({ day: { date, stacks } }: { day: WeekDay }) {
  const { start, end } = getDayRange(date)
  const dayMs = end.getTime() - start.getTime()
  const monthDay = `${start.getMonth() + 1}/${start.getDate()}`
  const weekday = WEEKDAYS[start.getDay()]

  return (
    <li className="min-w-0 flex-1">
      <Link
        to={`/summary/day/${date}`}
        aria-label={`${monthDay}（${weekday}）の記録を見る`}
        className="flex flex-col items-center gap-1"
      >
        {/* 下から積むため、DOM の順と上下を逆にする */}
        <span className="flex h-48 w-full flex-col-reverse overflow-hidden rounded bg-gray-100">
          {stacks.map((stack) => (
            <span
              key={`${stack.category.id}/${stack.topic?.id ?? ''}`}
              role="img"
              aria-label={`${stackName(stack)} ${formatDuration(stack.ms)}`}
              className="w-full shrink-0"
              style={{ height: `${(stack.ms / dayMs) * 100}%`, backgroundColor: stack.color }}
            />
          ))}
        </span>
        <span className="text-xs">{weekday}</span>
        <span className="text-xs text-gray-500">{monthDay}</span>
      </Link>
    </li>
  )
}

function stackName({ category, topic }: StackItem): string {
  return topic ? `${category.name}（${topic.name}）` : category.name
}
