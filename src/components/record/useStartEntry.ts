import { useState } from 'react'
import { ApiClientError, apiFetch } from '../../lib/apiClient'
import type { MinutesAgo } from './TimeAdjustChips'

/** 開始・停止 API に送る時刻。「今」は送らず、サーバーの現在時刻にする。何分前かは呼んだ時点が基準 */
export function toAdjustedTime(minutesAgo: MinutesAgo): string | undefined {
  return minutesAgo === 0 ? undefined : new Date(Date.now() - minutesAgo * 60_000).toISOString()
}

export type StartEntryBody = {
  category_id: string
  study_topic_id?: string
  started_at?: string
}

/** 打刻の開始（`POST /api/entries/start`）と、その応答待ち・失敗の状態 */
export function useStartEntry(
  onStarted: () => Promise<void> | void,
  onAlreadyRunning?: (message: string) => Promise<void> | void,
) {
  const [isStarting, setIsStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)

  /** 成功したら true。失敗のメッセージは startError に入れる */
  async function start(body: StartEntryBody): Promise<boolean> {
    setStartError(null)
    setIsStarting(true)
    try {
      await apiFetch('/api/entries/start', { method: 'POST', body })
      // 進行中の記録を取り直し終わるまで、ボタンを押せないままにする
      await onStarted()
      return true
    } catch (e) {
      if (!(e instanceof ApiClientError)) throw e
      setStartError(e.message)
      // 進行中の記録を取り直し終わるまで、ボタンを押せないままにする
      if (e.code === 'ALREADY_RUNNING') await onAlreadyRunning?.(e.message)
      return false
    } finally {
      setIsStarting(false)
    }
  }

  return { isStarting, startError, clearStartError: () => setStartError(null), start }
}
