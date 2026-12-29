import { useState, type ReactElement } from 'react'
import { IdleScreen } from '../components/record/IdleScreen'
import { RunningScreen } from '../components/record/RunningScreen'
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

/** 取り直しのあとも残すメッセージ */
type Notice = {
  message: string
  /**
   * true なら進行中画面だけで表示する。開始の 409 は、待機中画面のままなら
   * IdleScreen が同じメッセージを表示するため
   */
  runningOnly: boolean
}

function RecordContent(): ReactElement {
  const current = useCurrentEntry()
  const [notice, setNotice] = useState<Notice | null>(null)
  /** 「再試行」による取り直し中。前の値の画面を出さず、「読み込み中」にする */
  const [isRetrying, setIsRetrying] = useState(false)

  async function retry() {
    setIsRetrying(true)
    await current.refetch()
    setIsRetrying(false)
  }

  /** 開始・停止に成功したあとの取り直し */
  function refresh() {
    setNotice(null)
    return current.refetch()
  }

  function refreshWithNotice(next: Notice) {
    setNotice(next)
    return current.refetch()
  }

  const loading = <p className="text-center text-gray-500">読み込み中</p>
  if (isRetrying) return loading
  if (current.error) {
    return (
      <div className="flex min-h-[60dvh] flex-col justify-end gap-2">
        <p role="alert" className="text-sm text-red-600">
          {current.error.message}
        </p>
        <button
          type="button"
          onClick={() => void retry()}
          className="min-h-12 rounded-lg border border-gray-300 font-bold"
        >
          再試行
        </button>
      </div>
    )
  }
  if (current.data === undefined) return loading

  const entry = current.data
  return (
    <>
      {notice && (entry || !notice.runningOnly) ? (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
          {notice.message}
        </p>
      ) : null}
      {entry === null ? (
        <IdleScreen
          onStarted={refresh}
          onAlreadyRunning={(message) => refreshWithNotice({ message, runningOnly: true })}
        />
      ) : (
        <RunningScreen
          key={entry.id}
          entry={entry}
          onStopped={refresh}
          onOutdated={(message) => refreshWithNotice({ message, runningOnly: false })}
        />
      )}
    </>
  )
}
