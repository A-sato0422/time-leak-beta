import { useEffect, useLayoutEffect, useState, type ReactElement } from 'react'
import type { StudyTopic, TimeEntry } from '../../../shared/types'
import type { ApiResource } from '../../hooks/apiResource'
import { useCategories } from '../../hooks/useCategories'
import { useStudyTopics } from '../../hooks/useStudyTopics'
import { ApiClientError, apiFetch } from '../../lib/apiClient'
import { formatElapsed, formatStartedAt } from '../../lib/date'
import { Loading } from '../Loading'
import { TimeAdjustChips, type MinutesAgo } from './TimeAdjustChips'
import { toAdjustedTime } from './useStartEntry'

export type RunningScreenProps = {
  /** 進行中の記録（`ended_at` が null） */
  entry: TimeEntry
  /** 停止に成功したあとに呼ぶ。RecordPage は進行中の記録を取り直す */
  onStopped: () => Promise<void> | void
  /**
   * 停止が 400 ALREADY_STOPPED・404 NOT_FOUND で失敗したとき（別の端末で停止・削除された）に、
   * API の message を付けて呼ぶ。RecordPage はメッセージを表示して、進行中の記録を取り直す
   */
  onOutdated: (message: string) => Promise<void> | void
  /**
   * 渡すと、読み込み中の表示を呼び出し元に任せる。表示に必要な情報がそろうか取得に失敗するまで
   * 何も表示せず、その状態を通知する
   */
  onPendingChange?: (isPending: boolean) => void
}

/**
 * 記録タブの進行中画面（SPEC 5.3、3章、10）。
 *
 * - カテゴリ名（学習内容があれば学習内容も）は見出し。カテゴリの色は `data-testid="category-color"`
 *   の要素の背景色にする。開始時刻は「開始 HH:mm」（開始日が今日でなければ「開始 M月D日 HH:mm」）。
 * - 経過時間は `role="timer"`・名前「経過時間」の要素に `H:MM:SS` で表示する。
 * - 停止時刻の微調整チップ（`TimeAdjustChips`、名前は「停止時刻」）と「停止」ボタンを置く。
 */
export function RunningScreen(props: RunningScreenProps): ReactElement {
  // 学習内容の一覧は、学習内容のある記録のときだけ取得する
  return props.entry.study_topic_id ? (
    <RunningViewWithTopics {...props} />
  ) : (
    <RunningView {...props} topics={null} />
  )
}

function RunningViewWithTopics(props: RunningScreenProps): ReactElement {
  const topics = useStudyTopics()
  return <RunningView {...props} topics={topics} />
}

function RunningView({
  entry,
  onStopped,
  onOutdated,
  onPendingChange,
  topics,
}: RunningScreenProps & {
  /** 学習内容の一覧。学習内容のない記録では null */
  topics: ApiResource<StudyTopic[]> | null
}): ReactElement | null {
  const categories = useCategories()
  const now = useNow()
  const [minutesAgo, setMinutesAgo] = useState<MinutesAgo>(0)
  const [isStopping, setIsStopping] = useState(false)
  const [stopError, setStopError] = useState<string | null>(null)
  const category = categories.data?.find((c) => c.id === entry.category_id)
  const startedAt = new Date(entry.started_at)
  // 取得に失敗したときは、そろうのを待たずにエラーと停止の操作を表示する
  const isPending =
    !categories.error && !topics?.error && (!categories.data || (topics !== null && !topics.data))
  // 呼び出し元のローディング UI が途切れないように、描画前に通知する
  useLayoutEffect(() => onPendingChange?.(isPending), [onPendingChange, isPending])

  async function stop() {
    setStopError(null)
    setIsStopping(true)
    const endedAt = toAdjustedTime(minutesAgo)
    try {
      await apiFetch(`/api/entries/${entry.id}/stop`, {
        method: 'POST',
        body: endedAt === undefined ? undefined : { ended_at: endedAt },
      })
      // 進行中の記録を取り直し終わるまで、ボタンを押せないままにする
      await onStopped()
    } catch (e) {
      if (!(e instanceof ApiClientError)) throw e
      if (e.code === 'ALREADY_STOPPED' || e.code === 'NOT_FOUND') await onOutdated(e.message)
      else setStopError(e.message)
    } finally {
      setIsStopping(false)
    }
  }

  if (onPendingChange && isPending) return null

  return (
    <div className="flex min-h-[70dvh] flex-col gap-4">
      <div className="flex flex-col items-center gap-2 pt-4 text-center">
        {category ? (
          <>
            <span
              data-testid="category-color"
              className="h-4 w-16 rounded-full"
              style={{ backgroundColor: category.color }}
            />
            <h2 className="text-2xl font-bold break-all">{category.name}</h2>
          </>
        ) : null}
        {categories.error ? (
          <LoadError message={categories.error.message} onRetry={categories.refetch} />
        ) : !categories.data ? (
          <Loading />
        ) : null}
        {topics && entry.study_topic_id ? (
          <StudyTopicName id={entry.study_topic_id} topics={topics} />
        ) : null}
        <p className="text-gray-600">{formatStartedAt(startedAt, new Date(now))}</p>
        <p role="timer" aria-label="経過時間" className="text-6xl font-bold tabular-nums">
          {formatElapsed(now - startedAt.getTime())}
        </p>
      </div>
      {/* 片手で押せるように、停止の操作は画面の下に寄せる（SPEC 10） */}
      <div className="mt-auto flex flex-col gap-4">
        {stopError ? (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
            {stopError}
          </p>
        ) : null}
        <TimeAdjustChips label="停止時刻" value={minutesAgo} onChange={setMinutesAgo} />
        <button
          type="button"
          disabled={isStopping}
          onClick={() => void stop()}
          className="min-h-20 rounded-2xl bg-red-600 text-2xl font-bold text-white active:bg-red-700 disabled:opacity-50"
        >
          停止
        </button>
      </div>
    </div>
  )
}

/**
 * 現在時刻（ミリ秒）。毎秒と、画面が再び表示されたときに読み直す
 * （経過時間をカウントアップ方式にしない。SPEC 5.3）
 */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer = setInterval(update, 1000)
    // バックグラウンドでは間引かれるため、復帰した時点で更新する
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return now
}

/** 学習内容の名前 */
function StudyTopicName({
  id,
  topics,
}: {
  id: string
  topics: ApiResource<StudyTopic[]>
}): ReactElement {
  if (topics.data) {
    return <p className="text-lg">{topics.data.find((topic) => topic.id === id)?.name}</p>
  }
  if (topics.error) return <LoadError message={topics.error.message} onRetry={topics.refetch} />
  return <Loading />
}

function LoadError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => Promise<void>
}): ReactElement {
  return (
    <div className="flex w-full flex-col gap-2">
      <p role="alert" className="text-sm text-red-600">
        {message}
      </p>
      <button
        type="button"
        onClick={() => void onRetry()}
        className="min-h-12 rounded-lg border border-gray-300 font-bold"
      >
        再試行
      </button>
    </div>
  )
}
