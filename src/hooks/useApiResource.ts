/**
 * データ取得フックの共通処理。src/hooks/ の中だけで使う。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch, type ApiClientError } from '../lib/apiClient'
import type { ApiResource } from './apiResource'

type State<T> = Omit<ApiResource<T>, 'refetch'>

/** `path` をマウント時に GET で取得する。戻り値の振る舞いは `ApiResource` を参照 */
export function useApiResource<T>(path: string): ApiResource<T> {
  const [state, setState] = useState<State<T>>({
    data: undefined,
    error: null,
    isLoading: true,
  })
  /** 最後に始めた取得の番号。これより古い取得の結果は捨てる */
  const latestRequest = useRef(0)

  // 状態の更新は応答のあとのコールバックだけにする（effect から呼んでも、同期の再描画が起きない）
  const load = useCallback(() => {
    const request = ++latestRequest.current
    const isLatest = () => request === latestRequest.current
    return apiFetch<T>(path).then(
      (data) => {
        if (isLatest()) setState({ data, error: null, isLoading: false })
      },
      // apiFetch が投げる例外は、すべて ApiClientError
      (error: ApiClientError) => {
        if (isLatest()) setState((previous) => ({ data: previous.data, error, isLoading: false }))
      },
    )
  }, [path])

  // StrictMode で effect が再実行されると2回取得するが、先の結果は番号で捨てられる
  useEffect(() => {
    void load()
  }, [load])

  const refetch = useCallback(() => {
    setState((previous) => ({ data: previous.data, error: null, isLoading: true }))
    return load()
  }, [load])

  return { ...state, refetch }
}
