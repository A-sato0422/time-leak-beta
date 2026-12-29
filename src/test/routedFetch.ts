/**
 * 画面のテスト用の fetch のモック。「メソッドとパス」ごとに応答を登録する。
 * 登録していない呼び出しは例外にする（apiFetch では通信エラーになる）。
 */
import { vi } from 'vitest'

type Handler = () => Response | Promise<Response>

export function createRoutedFetch() {
  const routes = new Map<string, Handler>()
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const key = `${init?.method ?? 'GET'} ${String(input)}`
    const handler = routes.get(key)
    if (!handler) throw new TypeError(`未登録の呼び出し: ${key}`)
    return handler()
  })

  /** key は 'GET /api/categories' の形 */
  function on(key: string, handler: Handler) {
    routes.set(key, handler)
  }

  // Response の本文は1回しか読めないため、呼び出しのたびに作り直す
  function reply(key: string, body: unknown, status = 200) {
    on(key, () => Response.json(body, { status }))
  }

  function fail(key: string) {
    on(key, () => Promise.reject(new TypeError('Failed to fetch')))
  }

  /** 応答を保留する。戻り値の関数を呼ぶと、その内容で応答する */
  function hold(key: string) {
    let resolve!: (response: Response) => void
    const promise = new Promise<Response>((res) => {
      resolve = res
    })
    on(key, () => promise)
    return (body: unknown, status = 200) => resolve(Response.json(body, { status }))
  }

  /** key の呼び出しの一覧。本文は JSON を戻した値（本文がなければ undefined） */
  function calls(key: string): unknown[] {
    return fetchMock.mock.calls
      .filter(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}` === key)
      .map(([, init]) => (typeof init?.body === 'string' ? JSON.parse(init.body) : undefined))
  }

  return { fetch: fetchMock, on, reply, fail, hold, calls }
}
