import { useCallback, useState, type ReactElement } from 'react'
import { Loading } from '../components/Loading'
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
  /** 「再試行」による取り直し中。前の値の画面を出さず、ローディング UI にする */
  const [isRetrying, setIsRetrying] = useState(false)
  /** 表示に必要な情報がそろった画面（'idle' か進行中の記録の ID） */
  const [readyScreen, setReadyScreen] = useState<string | null>(null)

  const entry = current.data
  const screen = entry === undefined ? null : (entry?.id ?? 'idle')
  const handlePendingChange = useCallback(
    (isPending: boolean) => setReadyScreen(isPending ? null : screen),
    [screen],
  )

  async function retry() {
    setIsRetrying(true)
    // 再試行で画面を作り直すため、そろった状態も取り消す
    setReadyScreen(null)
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

  // ローディング UI は、起動から情報がそろうまで同じ要素を使うため、ここの1か所だけで出す（SPEC 5.2）
  const isLoading =
    isRetrying || (!current.error && (entry === undefined || readyScreen !== screen))

  function renderContent() {
    if (isRetrying) return null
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
    if (entry === undefined) return null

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
            onPendingChange={handlePendingChange}
          />
        ) : (
          <RunningScreen
            key={entry.id}
            entry={entry}
            onStopped={refresh}
            onOutdated={(message) => refreshWithNotice({ message, runningOnly: false })}
            onPendingChange={handlePendingChange}
          />
        )}
      </>
    )
  }

  return (
    <>
      {isLoading ? <Loading /> : null}
      {renderContent()}
    </>
  )
}
