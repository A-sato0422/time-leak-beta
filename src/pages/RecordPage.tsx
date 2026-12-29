import type { ReactElement } from 'react'
import { IdleScreen } from '../components/record/IdleScreen'
import { useCurrentEntry } from '../hooks/useCurrentEntry'

/** 記録タブ（`/`）。SPEC 5.1・5.2・5.3。進行中の記録の有無で表示を切り替える */
export function RecordPage(): ReactElement {
  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-xl font-bold">記録タブ</h1>
      <RecordContent />
    </section>
  )
}

function RecordContent(): ReactElement {
  const current = useCurrentEntry()

  if (current.error) {
    return (
      <div className="flex min-h-[60dvh] flex-col justify-end gap-2">
        <p role="alert" className="text-sm text-red-600">
          {current.error.message}
        </p>
        <button
          type="button"
          onClick={() => void current.refetch()}
          className="min-h-12 rounded-lg border border-gray-300 font-bold"
        >
          再試行
        </button>
      </div>
    )
  }
  if (current.data === undefined) return <p className="text-center text-gray-500">読み込み中</p>
  if (current.data === null) return <IdleScreen onStarted={current.refetch} />
  // 進行中の記録の表示は T16
  return <p>進行中の記録があります</p>
}
