/**
 * API を呼ぶクライアント（SPEC 8、5.8、10）。画面とフックは、すべての API をここ経由で呼ぶ。
 */
import type { TimeEntry } from '../../shared/types'

/** 合言葉を保存する localStorage のキー（SPEC 5.8） */
export const APP_SECRET_STORAGE_KEY = 'time-leak:app-secret'

const UNKNOWN_MESSAGE = 'サーバーから想定外の応答がありました'
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'

let unauthorizedHandler: (() => void) | null = null

export type ApiRequestOptions = {
  /** 省略時は 'GET' */
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  /** クエリパラメータ。値は URL エンコードして付ける（`+09:00` の `+` が空白にならないように） */
  query?: Record<string, string>
  /** JSON にして送る本文。省略時は本文を送らない */
  body?: unknown
  /** `x-app-secret` に付ける値。省略時は localStorage の合言葉（保存前の疎通確認で使う） */
  secret?: string
}

/**
 * API の呼び出しの失敗。`apiFetch` が投げる例外は、すべてこの型にする。
 *
 * | 失敗の種類 | status | code | message |
 * |---|---|---|---|
 * | API のエラーレスポンス（SPEC 8.1） | HTTP ステータス | 本文の `error.code` | 本文の `error.message` |
 * | 本文が SPEC 8.1 の形式でない・JSON でない | HTTP ステータス | 'UNKNOWN_ERROR' | 「サーバーから想定外の応答がありました」 |
 * | 通信エラー（fetch や本文の受信の失敗） | null | 'NETWORK_ERROR' | 「通信できませんでした。通信状況を確認して、もう一度お試しください」 |
 */
export class ApiClientError extends Error {
  readonly status: number | null
  readonly code: string
  /** 409 で重なっている記録（SPEC 8.1）。本文にないときは空の配列 */
  readonly conflicts: readonly TimeEntry[]

  constructor(params: {
    status: number | null
    code: string
    message: string
    conflicts?: readonly TimeEntry[]
  }) {
    super(params.message)
    this.name = 'ApiClientError'
    this.status = params.status
    this.code = params.code
    this.conflicts = params.conflicts ?? []
  }
}

/**
 * API を呼び、レスポンスの JSON を返す。
 *
 * - `x-app-secret` ヘッダーを付ける。合言葉がないときはヘッダーを付けずに呼ぶ（API が 401 を返す）。
 * - `body` があるときは `Content-Type: application/json` を付ける。
 * - 204（`DELETE`）は本文を読まずに `undefined` を返す。`apiFetch<void>(...)` で呼ぶ。
 * - 失敗は `ApiClientError` を投げる。401 のときは、投げる前に `setUnauthorizedHandler` の処理を呼ぶ。
 * - 自動の再試行はしない（SPEC 10。再試行は呼び出し側の操作で行う）。
 *
 * @param path 例：'/api/entries'
 */
export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { method = 'GET', query, body, secret } = options
  const url = query ? `${path}?${new URLSearchParams(query)}` : path

  const headers: Record<string, string> = {}
  const appSecret = secret ?? localStorage.getItem(APP_SECRET_STORAGE_KEY)
  if (appSecret) headers['x-app-secret'] = appSecret
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let response: Response
  let text = ''
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    // 本文を読む前に呼び、本文の受信に失敗した 401 でも合言葉の入力へ移動できるようにする
    if (response.status === 401) unauthorizedHandler?.()
    if (response.status !== 204) text = await response.text()
  } catch {
    throw new ApiClientError({ status: null, code: 'NETWORK_ERROR', message: NETWORK_MESSAGE })
  }

  if (response.status === 204) return undefined as T

  const parsed = parseJson(text)
  if (response.ok && parsed !== undefined) return parsed as T
  throw toApiError(response.status, parsed)
}

/** JSON でなければ undefined を返す（JSON の値は undefined にならないので区別できる） */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** エラーの本文（SPEC 8.1 の形式）を ApiClientError にする */
function toApiError(status: number, body: unknown): ApiClientError {
  const error = (body as { error?: Record<string, unknown> } | null | undefined)?.error
  if (typeof error?.code !== 'string' || typeof error.message !== 'string') {
    return new ApiClientError({ status, code: 'UNKNOWN_ERROR', message: UNKNOWN_MESSAGE })
  }
  return new ApiClientError({
    status,
    code: error.code,
    message: error.message,
    conflicts: Array.isArray(error.conflicts) ? (error.conflicts as TimeEntry[]) : [],
  })
}

/**
 * API が 401 を返したときの処理を登録する（SPEC 5.8）。画面側で `/setup` への移動を登録する。
 * 戻り値の関数を呼ぶと登録を解除する（`useEffect` の後片付けで使う）。
 */
export function setUnauthorizedHandler(handler: () => void): () => void {
  unauthorizedHandler = handler
  return () => {
    // あとから登録された別の処理は解除しない
    if (unauthorizedHandler === handler) unauthorizedHandler = null
  }
}
