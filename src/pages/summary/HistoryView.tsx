import type { ReactElement } from 'react'
import { Link } from 'react-router'
import { SummaryData } from '../../components/summary/SummaryData'
import { summarizeHistory, type HistoryWeek } from '../../lib/aggregate'
import { formatDuration } from '../../lib/date'
import { getHistoryEntriesRange } from '../../lib/summaryRange'

export type HistoryWeekListProps = {
  /** `summarizeHistory` の結果。新しい週の順のまま表示する */
  weeks: HistoryWeek[]
}

/**
 * 履歴の週の一覧（SPEC 5.6）。
 *
 * - 名前が「週の一覧」のリストで、1週が1項目。項目全体が `/summary/week/:monday` へのリンク。
 * - 期間は「2026/10/12〜10/18」。年をまたぐ週は「2026/12/28〜2027/1/3」。
 * - 合計は `H:MM`。達成率は整数の % で、端数は切り捨て、100% を超えても切らない。
 * - 進捗バー（`role="progressbar"`）の `aria-valuenow` と塗りの幅は、100 を上限にする。
 * - 週がなければ、リストの代わりに「記録はまだありません」を表示する。
 */
export function HistoryWeekList({ weeks }: HistoryWeekListProps): ReactElement {
  if (weeks.length === 0) {
    return <p className="text-center text-gray-500">記録はまだありません</p>
  }
  return (
    <ul aria-label="週の一覧">
      {weeks.map((week) => (
        <li key={week.monday} className="border-b border-gray-200">
          <HistoryWeekLink week={week} />
        </li>
      ))}
    </ul>
  )
}

function HistoryWeekLink({ week }: { week: HistoryWeek }) {
  const { monday, sunday, totalMs, targetMs } = week
  // 割ってから 100 を掛けると誤差で1小さくなることがあるため、先に掛ける
  const percent = Math.floor((totalMs * 100) / targetMs)
  const barPercent = Math.min(percent, 100)

  return (
    <Link to={`/summary/week/${monday}`} className="flex flex-col gap-1 py-3">
      <span className="font-bold">{formatPeriod(monday, sunday)}</span>
      <span className="flex justify-between gap-2 tabular-nums">
        <span>{formatDuration(totalMs)}</span>
        <span>{percent}%</span>
      </span>
      <span
        role="progressbar"
        aria-label="達成率"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={barPercent}
        className="block h-2 overflow-hidden rounded-full bg-gray-200"
      >
        <span className="block h-full bg-blue-600" style={{ width: `${barPercent}%` }} />
      </span>
    </Link>
  )
}

/** 「2026/10/12〜10/18」。日曜が次の年のときは、日曜にも年を付ける */
function formatPeriod(monday: string, sunday: string): string {
  const start = splitDate(monday)
  const end = splitDate(sunday)
  const endYear = end.year === start.year ? '' : `${end.year}/`
  return `${start.year}/${start.month}/${start.day}〜${endYear}${end.month}/${end.day}`
}

/** `YYYY-MM-DD` を、先頭の 0 を除いた年・月・日に分ける */
function splitDate(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  return { year, month, day }
}

/** 集計タブ：履歴（`/summary/history`）。SPEC 5.1・5.6。 */
export function HistoryView(): ReactElement {
  const { from, to } = getHistoryEntriesRange(new Date())

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">集計タブ：履歴</h1>
      <SummaryData from={from} to={to}>
        {({ entries, categories }) => (
          <HistoryWeekList weeks={summarizeHistory({ entries, categories, now: new Date() })} />
        )}
      </SummaryData>
    </section>
  )
}
