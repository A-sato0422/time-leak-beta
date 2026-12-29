/**
 * データ取得フックの共通処理。src/hooks/ の中だけで使う。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch, type ApiClientError, type ApiRequestOptions } from '../lib/apiClient'
import type { ApiResource } from './apiResource'

/** `url` は、その状態がどの取得先のものかを表す */
type State<T> = Omit<ApiResource<T>, 'refetch'> & { url: string }

function loadingState<T>(url: string): State<T> {
  return { url, data: undefined, error: null, isLoading: true }
}

/**
 * `path`（と `query`）をマウント時に GET で取得する。戻り値の振る舞いは `ApiResource` を参照。
 * `path` か `query` の内容が変わると取り直し、変わった直後の描画から、前の取得先の値は返さない。
 */
export function useApiResource<T>(
  path: string,
  query?: ApiRequestOptions['query'],
): ApiResource<T> {
  // query は描画のたびに別のオブジェクトになるため、内容を文字列にして比べる
  const search = new URLSearchParams(query).toString()
  const url = search ? `${path}?${search}` : path

  const [state, setState] = useState<State<T>>(() => loadingState(url))
  // 取得先が変わったら、effect を待たずに描画中に読み込み中へ戻す
  const current = state.url === url ? state : loadingState<T>(url)
  if (current !== state) setState(current)

  /** 取得先。load と refetch の参照を変えないために ref で持つ */
  const target = useRef({ url, path, search })
  /** 最後に始めた取得の番号。これより古い取得の結果は捨てる */
  const latestRequest = useRef(0)

  // 状態の更新は応答のあとのコールバックだけにする（effect から呼んでも、同期の再描画が起きない）
  const load = useCallback(() => {
    const { url, path, search } = target.current
    const request = ++latestRequest.current
    const isLatest = () => request === latestRequest.current
    const query = search ? Object.fromEntries(new URLSearchParams(search)) : undefined
    return apiFetch<T>(path, { query }).then(
      (data) => {
        if (isLatest()) setState({ url, data, error: null, isLoading: false })
      },
      // apiFetch が投げる例外は、すべて ApiClientError
      (error: ApiClientError) => {
        if (isLatest()) setState((previous) => ({ ...previous, error, isLoading: false }))
      },
    )
  }, [])

  // StrictMode で effect が再実行されると2回取得するが、先の結果は番号で捨てられる
  useEffect(() => {
    target.current = { url, path, search }
    void load()
  }, [url, path, search, load])

  const refetch = useCallback(() => {
    setState((previous) => ({ ...previous, error: null, isLoading: true }))
    return load()
  }, [load])

  return { data: current.data, error: current.error, isLoading: current.isLoading, refetch }
}
