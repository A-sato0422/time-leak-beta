import type { ReactElement } from 'react'
import { UNRECORDED_COLOR } from '../../constants/colors'
import type { Segment } from '../../lib/aggregate'
import { formatDuration, getDayRange } from '../../lib/date'

export type DayBarProps = {
  /** `YYYY-MM-DD`。区間の位置はこの日の 0:00 〜 24:00 に対する割合 */
  date: string
  /** `summarizeDay` の `segments` */
  segments: Segment[]
}

/** 帯の下に表示する目盛り（時） */
const AXIS_HOURS = [0, 6, 12, 18, 24]

/**
 * 24時間の帯グラフ（SPEC 5.4）。
 *
 * - 名前が「24時間の帯グラフ」のリストで、1区間が1項目。項目の `aria-label` は
 *   「H:MM〜H:MM 名前」（日の終わりは 24:00、学習内容は「自己学習（AI）」、未記録は「未記録」）。
 * - 項目の位置と幅は、インラインの `left`・`width`（%）。色は `background-color`。
 * - 区間がない部分（今日の未来）には何も描かず、未記録のグレーと区別する。
 */
export function DayBar({ date, segments }: DayBarProps): ReactElement {
  const { start: dayStart, end: dayEnd } = getDayRange(date)
  const dayMs = dayEnd.getTime() - dayStart.getTime()
  const sinceStart = (time: Date) => time.getTime() - dayStart.getTime()
  const percent = (ms: number) => `${(ms / dayMs) * 100}%`

  return (
    <div>
      <ul
        aria-label="24時間の帯グラフ"
        className="relative h-12 overflow-hidden rounded border border-gray-300"
      >
        {segments.map((segment) => (
          <li
            key={segment.start.getTime()}
            // 時刻は 0:00 からの経過時間で表す（日の終わりを 24:00 にするため）
            aria-label={`${formatDuration(sinceStart(segment.start))}〜${formatDuration(sinceStart(segment.end))} ${segmentName(segment)}`}
            className="absolute inset-y-0"
            style={{
              left: percent(sinceStart(segment.start)),
              width: percent(segment.end.getTime() - segment.start.getTime()),
              backgroundColor: segment.color ?? UNRECORDED_COLOR,
            }}
          />
        ))}
      </ul>
      <div aria-hidden="true" className="flex justify-between text-xs text-gray-500">
        {AXIS_HOURS.map((hour) => (
          <span key={hour}>{hour}</span>
        ))}
      </div>
    </div>
  )
}

function segmentName({ category, topic }: Segment): string {
  if (!category) return '未記録'
  return topic ? `${category.name}（${topic.name}）` : category.name
}
