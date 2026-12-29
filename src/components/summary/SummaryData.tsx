import type { ReactElement, ReactNode } from 'react'
import type { Category, StudyTopic, TimeEntry } from '../../../shared/types'
import { useCategories } from '../../hooks/useCategories'
import { useEntries } from '../../hooks/useEntries'
import { useStudyTopics } from '../../hooks/useStudyTopics'

/** 集計に必要な取得結果。3つがそろってから渡す */
export type SummaryDataValue = {
  entries: TimeEntry[]
  categories: Category[]
  studyTopics: StudyTopic[]
}

export type SummaryDataProps = {
  /** `useEntries` に渡す期間（`src/lib/summaryRange.ts`） */
  from: string
  to: string
  /** 集計して表示する。集計関数はこの中で同期的に呼ぶ（投げた Error を受け取るため） */
  children: (data: SummaryDataValue) => ReactNode
}

/**
 * 集計タブの各ビュー共通の、取得・読み込み中・エラー・再試行（SPEC 10、T22〜T24）。
 *
 * - 記録・カテゴリ・学習内容を取得し、そろうまで「読み込み中」を表示する。
 * - どれかの取得に失敗したら、そのメッセージ（`role="alert"`）と「再試行」を表示する。
 * - `children` が Error を投げたら（記録の id が一覧にないなど）、
 *   「記録を集計できませんでした」（`role="alert"`）と「再試行」を表示する。
 * - 「再試行」は3つとも取り直す。
 */
export function SummaryData({ from, to, children }: SummaryDataProps): ReactElement {
  const entries = useEntries(from, to)
  const categories = useCategories()
  const studyTopics = useStudyTopics()

  const retry = () => {
    void entries.refetch()
    void categories.refetch()
    void studyTopics.refetch()
  }

  const error = entries.error ?? categories.error ?? studyTopics.error
  if (error) return <ErrorPanel message={error.message} onRetry={retry} />

  if (!entries.data || !categories.data || !studyTopics.data) {
    return <p className="text-center text-gray-500">読み込み中</p>
  }

  let content: ReactNode
  try {
    content = children({
      entries: entries.data,
      categories: categories.data,
      studyTopics: studyTopics.data,
    })
  } catch (cause) {
    console.error(cause)
    return <ErrorPanel message="記録を集計できませんでした" onRetry={retry} />
  }
  return <>{content}</>
}

function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p role="alert" className="text-center text-red-600">
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-12 rounded-lg border border-gray-300 font-bold"
      >
        再試行
      </button>
    </div>
  )
}
