import type { ReactElement } from 'react'
import type { TimeEntry } from '../../../shared/types'
import { formatRowTime, type TimelineRow } from './timeline'

export type TimelineListProps = {
  /** 対象日（`YYYY-MM-DD`） */
  date: string
  /** `buildTimeline` の結果。渡された順に表示する */
  rows: TimelineRow[]
  /** 記録の行をタップしたときに呼ぶ */
  onSelectEntry: (entry: TimeEntry) => void
}

/**
 * タイムライン編集の一覧（SPEC 5.7）。1行を1つの listitem にする。
 * - 記録の行：「開始〜終了」、カテゴリ名、学習内容名。進行中の記録は終了の代わりに「進行中」
 * - 未記録の行：「開始〜終了」と「未記録」
 * - 行がないとき：「記録がありません」
 *
 * 記録の行はボタンで、タップすると `onSelectEntry` を呼ぶ。未記録の行のタップは T27 で props を足す。
 */
export function TimelineList({ date, rows, onSelectEntry }: TimelineListProps): ReactElement {
  if (rows.length === 0) return <p className="text-center text-gray-500">記録がありません</p>

  return (
    <ul className="flex flex-col gap-2">
      {rows.map((row) =>
        row.type === 'entry' ? (
          <li key={row.entry.id}>
            <EntryRow date={date} row={row} onSelect={onSelectEntry} />
          </li>
        ) : (
          <li key={`gap-${row.start.getTime()}`}>
            <GapRow date={date} row={row} />
          </li>
        ),
      )}
    </ul>
  )
}

/** 行の見た目の共通部分。T27 では、未記録の行の中身もボタンに置き換える */
const ROW_CLASS = 'flex min-h-12 w-full items-center gap-3 rounded-lg border px-3 py-2'

function EntryRow({
  date,
  row,
  onSelect,
}: {
  date: string
  row: Extract<TimelineRow, { type: 'entry' }>
  onSelect: (entry: TimeEntry) => void
}): ReactElement {
  const { entry, category, topic } = row
  const start = formatRowTime(new Date(entry.started_at), date, 'start')
  const end =
    entry.ended_at === null ? '進行中' : formatRowTime(new Date(entry.ended_at), date, 'end')

  return (
    <button
      type="button"
      onClick={() => onSelect(entry)}
      className={`${ROW_CLASS} border-gray-300 text-left active:bg-gray-100`}
    >
      <span
        aria-hidden="true"
        className="w-1.5 shrink-0 self-stretch rounded-full"
        style={{ backgroundColor: topic?.color ?? category.color }}
      />
      <span className="flex min-w-0 flex-col">
        <span className="text-sm text-gray-600 tabular-nums">
          {start}〜{end}
        </span>
        <span className="font-bold break-words">{category.name}</span>
        {topic ? <span className="text-sm break-words text-gray-600">{topic.name}</span> : null}
      </span>
    </button>
  )
}

function GapRow({
  date,
  row,
}: {
  date: string
  row: Extract<TimelineRow, { type: 'gap' }>
}): ReactElement {
  return (
    <div className={`${ROW_CLASS} justify-between border-dashed border-gray-300 text-gray-500`}>
      <span className="text-sm tabular-nums">
        {formatRowTime(row.start, date, 'start')}〜{formatRowTime(row.end, date, 'end')}
      </span>
      <span>未記録</span>
    </div>
  )
}
