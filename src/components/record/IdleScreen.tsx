import { useState, type ReactElement } from 'react'
import { Link } from 'react-router'
import type { Category, StudyTopic } from '../../../shared/types'
import { useCategories } from '../../hooks/useCategories'
import { ApiClientError, apiFetch } from '../../lib/apiClient'
import { formatLocalDate } from '../../lib/date'
import { CategoryGrid } from './CategoryGrid'
import { StudyTopicSheet } from './StudyTopicSheet'
import { TimeAdjustChips, type MinutesAgo } from './TimeAdjustChips'

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']

export type IdleScreenProps = {
  /** 開始に成功したあとに呼ぶ。RecordPage は進行中の記録を取り直す */
  onStarted: () => Promise<void> | void
}

/**
 * 記録タブの待機中画面（SPEC 5.2、10）。
 * 今日の日付、開始時刻の微調整チップ、分類ごとのカテゴリボタン、「今日の記録を見る」リンクを表示し、
 * タップで打刻を開始する。
 * 学習内容が必須のカテゴリは、学習内容の選択シートで学習内容をタップすると開始する。
 */
export function IdleScreen({ onStarted }: IdleScreenProps): ReactElement {
  const categories = useCategories()
  const [minutesAgo, setMinutesAgo] = useState<MinutesAgo>(0)
  const [isStarting, setIsStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  /** 学習内容の選択中のカテゴリ。null の間はシートを閉じている */
  const [topicCategory, setTopicCategory] = useState<Category | null>(null)
  const today = new Date()

  function selectCategory(category: Category) {
    if (!category.requires_topic) {
      void start(category)
      return
    }
    setStartError(null)
    setTopicCategory(category)
  }

  function closeSheet() {
    setStartError(null)
    setTopicCategory(null)
  }

  async function start(category: Category, topic?: StudyTopic) {
    setStartError(null)
    setIsStarting(true)
    // 「今」は started_at を送らず、サーバーの現在時刻にする。何分前かはタップした時点が基準
    const startedAt =
      minutesAgo === 0 ? undefined : new Date(Date.now() - minutesAgo * 60_000).toISOString()
    try {
      await apiFetch('/api/entries/start', {
        method: 'POST',
        body: { category_id: category.id, study_topic_id: topic?.id, started_at: startedAt },
      })
      // 進行中の記録を取り直し終わるまで、ボタンを押せないままにする
      await onStarted()
      setTopicCategory(null)
    } catch (e) {
      if (!(e instanceof ApiClientError)) throw e
      setStartError(e.message)
    } finally {
      setIsStarting(false)
    }
  }

  return (
    <div className="flex min-h-[70dvh] flex-col gap-4">
      <p className="text-gray-600">
        {today.getMonth() + 1}月{today.getDate()}日（{WEEKDAYS[today.getDay()]}）
      </p>
      {/* 主要なボタンを画面の下半分に寄せる（SPEC 10） */}
      <div className="mt-auto flex flex-col gap-4">
        <TimeAdjustChips label="開始時刻" value={minutesAgo} onChange={setMinutesAgo} />
        {categories.data ? (
          <CategoryGrid
            categories={categories.data}
            disabled={isStarting}
            onSelect={selectCategory}
          />
        ) : categories.error ? (
          <div className="flex flex-col gap-2">
            <p role="alert" className="text-sm text-red-600">
              {categories.error.message}
            </p>
            <button
              type="button"
              onClick={() => void categories.refetch()}
              className="min-h-12 rounded-lg border border-gray-300 font-bold"
            >
              再試行
            </button>
          </div>
        ) : (
          <p className="text-center text-gray-500">読み込み中</p>
        )}
        <Link
          to={`/summary/day/${formatLocalDate(today)}`}
          className="py-3 text-center text-blue-600 underline"
        >
          今日の記録を見る
        </Link>
      </div>
      {/* 下のほうのボタンを押しても見えるように、画面の下端に固定する */}
      {startError && !topicCategory ? (
        <p role="alert" className="sticky bottom-16 rounded-lg bg-red-50 p-3 text-sm text-red-600">
          {startError}
        </p>
      ) : null}
      {topicCategory ? (
        <StudyTopicSheet
          disabled={isStarting}
          startError={startError}
          onSelect={(topic) => void start(topicCategory, topic)}
          onClose={closeSheet}
        />
      ) : null}
    </div>
  )
}
