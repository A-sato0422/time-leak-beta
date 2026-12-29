import { useState, type ReactElement } from 'react'
import { useParams } from 'react-router'
import type { TimeEntry } from '../../../shared/types'
import { AddEntrySheet } from '../../components/edit/AddEntrySheet'
import { EditEntrySheet } from '../../components/edit/EditEntrySheet'
import { TimelineList } from '../../components/edit/TimelineList'
import { buildTimeline } from '../../components/edit/timeline'
import { useCategories } from '../../hooks/useCategories'
import { useEntries } from '../../hooks/useEntries'
import { useStudyTopics } from '../../hooks/useStudyTopics'
import type { Period } from '../../lib/date'
import { getDayEntriesRange, type EntriesRange } from '../../lib/summaryRange'
import { NotFoundPage } from '../NotFoundPage'

/**
 * タイムライン編集（`/summary/day/:date/edit`）。SPEC 5.1・5.7。
 * `:date` が `YYYY-MM-DD` の実在する日付でなければ `NotFoundPage` を表示し、記録を取得しない。
 */
export function EditPage(): ReactElement {
  const { date = '' } = useParams()
  const range = dayRangeOf(date)
  if (range === null) return <NotFoundPage />
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">タイムライン編集</h1>
      <p className="text-gray-600">対象日：{date}</p>
      <EditContent key={date} date={date} range={range} />
    </section>
  )
}

/** `date` の記録を取得する期間。日付が不正なら null */
function dayRangeOf(date: string): EntriesRange | null {
  try {
    return getDayEntriesRange(date)
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

/** 記録・カテゴリ・学習内容を取得して、一覧と編集・追加のシートを表示する */
function EditContent({ date, range }: { date: string; range: EntriesRange }): ReactElement {
  const entries = useEntries(range.from, range.to)
  const categories = useCategories()
  const studyTopics = useStudyTopics()
  // 取り直した一覧から消えてもシートを閉じないように、記録そのものを持つ
  const [editing, setEditing] = useState<TimeEntry | null>(null)
  // 今日の末尾の行の終わりは現在時刻のため、タップした時点の時間帯を持つ
  const [adding, setAdding] = useState<Period | null>(null)
  const resources = [entries, categories, studyTopics]
  const failed = resources.filter((resource) => resource.error !== null)

  return (
    <>
      {failed.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p role="alert" className="text-sm text-red-600">
            {failed[0].error?.message}
          </p>
          <button
            type="button"
            onClick={() => failed.forEach((resource) => void resource.refetch())}
            className="min-h-12 rounded-lg border border-gray-300 font-bold"
          >
            再試行
          </button>
        </div>
      ) : null}
      {/* そろう前に組み立てると、記録がある時間帯も未記録に見える */}
      {entries.data && categories.data && studyTopics.data ? (
        <TimelineList
          date={date}
          rows={buildTimeline({
            date,
            entries: entries.data,
            categories: categories.data,
            studyTopics: studyTopics.data,
            now: new Date(),
          })}
          onSelectEntry={setEditing}
          onSelectGap={setAdding}
        />
      ) : failed.length === 0 ? (
        <p className="text-center text-gray-500">読み込み中</p>
      ) : null}
      {editing && categories.data && studyTopics.data ? (
        <EditEntrySheet
          date={date}
          entry={editing}
          categories={categories.data}
          studyTopics={studyTopics.data}
          onChanged={() => void entries.refetch()}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {adding && categories.data && studyTopics.data ? (
        <AddEntrySheet
          date={date}
          gap={adding}
          categories={categories.data}
          studyTopics={studyTopics.data}
          onChanged={() => void entries.refetch()}
          onClose={() => setAdding(null)}
        />
      ) : null}
    </>
  )
}
