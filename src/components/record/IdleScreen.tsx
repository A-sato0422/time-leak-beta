import { useLayoutEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router'
import type { Category, StudyTopic } from '../../../shared/types'
import { useCategories } from '../../hooks/useCategories'
import { ApiClientError, apiFetch } from '../../lib/apiClient'
import { formatLocalDate } from '../../lib/date'
import type { ValidCategoryInput } from '../../../shared/validation'
import { Loading } from '../Loading'
import { AddCategoryModal } from './AddCategoryModal'
import { ArchiveConfirmDialog } from './ArchiveConfirmDialog'
import { CategoryGrid } from './CategoryGrid'
import { StudyTopicSheet } from './StudyTopicSheet'
import { TimeAdjustChips, type MinutesAgo } from './TimeAdjustChips'
import { toAdjustedTime, useStartEntry } from './useStartEntry'

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']

export type IdleScreenProps = {
  /** 開始に成功したあとに呼ぶ。RecordPage は進行中の記録を取り直す */
  onStarted: () => Promise<void> | void
  /**
   * 開始が 409 ALREADY_RUNNING で失敗したときに、API の message を付けて呼ぶ（SPEC 3章「同時進行」）。
   * RecordPage は進行中の記録を取り直す。メッセージの表示は、この画面でもこれまでどおり行う
   */
  onAlreadyRunning?: (message: string) => Promise<void> | void
  /**
   * 渡すと、読み込み中の表示を呼び出し元に任せる。カテゴリを取得できるか失敗するまで何も表示せず、
   * その状態を通知する
   */
  onPendingChange?: (isPending: boolean) => void
}

/**
 * 記録タブの待機中画面（SPEC 5.2、10）。
 * 今日の日付、開始時刻の微調整チップ、分類ごとのカテゴリボタン、「今日の記録を見る」リンクを表示し、
 * タップで打刻を開始する。
 * カテゴリの初回取得中は日付とローディング UI だけを表示し、チップとリンクはカテゴリボタンと同時に表示する。
 * `onPendingChange` を渡した場合（記録タブ）は、取得中は何も表示せず、ローディング UI は呼び出し元が出す。
 * 学習内容が必須のカテゴリは、学習内容の選択シートで学習内容をタップすると開始する。
 * 「＋ カテゴリを追加」で追加して開始し、カテゴリボタンの長押しで確認のうえアーカイブする（SPEC 4.3）。
 */
export function IdleScreen({
  onStarted,
  onAlreadyRunning,
  onPendingChange,
}: IdleScreenProps): ReactElement | null {
  const categories = useCategories()
  const isPending = !categories.data && !categories.error
  // 呼び出し元のローディング UI が途切れないように、描画前に通知する
  useLayoutEffect(() => onPendingChange?.(isPending), [onPendingChange, isPending])
  const [minutesAgo, setMinutesAgo] = useState<MinutesAgo>(0)
  const { isStarting, startError, clearStartError, start } = useStartEntry(
    onStarted,
    onAlreadyRunning,
  )
  /** 学習内容の選択中のカテゴリ。null の間はシートを閉じている */
  const [topicCategory, setTopicCategory] = useState<Category | null>(null)
  const [isAddOpen, setIsAddOpen] = useState(false)
  /** 追加を始めてから、開始が終わるまで true */
  const [isAdding, setIsAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  /** アーカイブの確認中のカテゴリ。null の間は確認を閉じている */
  const [archiveTarget, setArchiveTarget] = useState<Category | null>(null)
  const [isArchiving, setIsArchiving] = useState(false)
  const [archiveError, setArchiveError] = useState<string | null>(null)
  const today = new Date()

  function selectCategory(category: Category) {
    if (!category.requires_topic) {
      void startCategory(category)
      return
    }
    clearStartError()
    setTopicCategory(category)
  }

  async function startCategory(category: Category, topic?: StudyTopic) {
    const started = await start({
      category_id: category.id,
      study_topic_id: topic?.id,
      started_at: toAdjustedTime(minutesAgo),
    })
    if (started) setTopicCategory(null)
  }

  function closeSheet() {
    clearStartError()
    setTopicCategory(null)
  }

  function openAddModal() {
    clearStartError()
    setAddError(null)
    setIsAddOpen(true)
  }

  async function addAndStart(input: ValidCategoryInput) {
    setAddError(null)
    setIsAdding(true)
    // 追加の応答を待つ時間は含めず、押した時点を基準にする
    const startedAt = toAdjustedTime(minutesAgo)
    try {
      const category = await apiFetch<Category>('/api/categories', { method: 'POST', body: input })
      // 開始に失敗しても、追加したカテゴリのボタンから開始し直せるようにする（二重の追加を防ぐ）
      void categories.refetch()
      await start({ category_id: category.id, started_at: startedAt })
      setIsAddOpen(false)
    } catch (e) {
      if (!(e instanceof ApiClientError)) throw e
      setAddError(e.message)
    } finally {
      setIsAdding(false)
    }
  }

  function openArchiveConfirm(category: Category) {
    setArchiveError(null)
    setArchiveTarget(category)
  }

  async function archive(category: Category) {
    setArchiveError(null)
    setIsArchiving(true)
    try {
      await apiFetch(`/api/categories/${category.id}`, {
        method: 'PATCH',
        body: { is_archived: true },
      })
      await categories.refetch()
      setArchiveTarget(null)
    } catch (e) {
      if (!(e instanceof ApiClientError)) throw e
      setArchiveError(e.message)
    } finally {
      setIsArchiving(false)
    }
  }

  if (onPendingChange && isPending) return null

  return (
    <div className="flex min-h-[70dvh] flex-col gap-4">
      <p className="text-gray-600">
        {today.getMonth() + 1}月{today.getDate()}日（{WEEKDAYS[today.getDay()]}）
      </p>
      {/* 主要なボタンを画面の下半分に寄せる（SPEC 10） */}
      <div className="mt-auto flex flex-col gap-4">
        {categories.data ? (
          <>
            <TimeAdjustChips label="開始時刻" value={minutesAgo} onChange={setMinutesAgo} />
            <CategoryGrid
              categories={categories.data}
              disabled={isStarting || isAdding}
              onSelect={selectCategory}
              onLongPress={openArchiveConfirm}
            />
            <button
              type="button"
              disabled={isStarting || isAdding}
              onClick={openAddModal}
              className="min-h-12 rounded-lg border border-dashed border-gray-300 text-gray-600 disabled:opacity-50"
            >
              ＋ カテゴリを追加
            </button>
          </>
        ) : null}
        {/* 取り直しに失敗したときは、前の一覧を残したまま表示する */}
        {categories.error ? (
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
        ) : !categories.data ? (
          <Loading />
        ) : null}
        {categories.data || categories.error ? (
          <Link
            to={`/summary/day/${formatLocalDate(today)}`}
            className="py-3 text-center text-blue-600 underline"
          >
            今日の記録を見る
          </Link>
        ) : null}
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
          onSelect={(topic) => void startCategory(topicCategory, topic)}
          onClose={closeSheet}
        />
      ) : null}
      {isAddOpen ? (
        <AddCategoryModal
          disabled={isAdding}
          errorMessage={addError}
          onSubmit={(input) => void addAndStart(input)}
          onClose={() => setIsAddOpen(false)}
        />
      ) : null}
      {archiveTarget ? (
        <ArchiveConfirmDialog
          category={archiveTarget}
          disabled={isArchiving}
          errorMessage={archiveError}
          onConfirm={() => void archive(archiveTarget)}
          onCancel={() => setArchiveTarget(null)}
        />
      ) : null}
    </div>
  )
}
