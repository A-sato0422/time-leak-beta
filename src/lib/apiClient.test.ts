import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimeEntry } from '../../shared/types'
import {
  APP_SECRET_STORAGE_KEY,
  ApiClientError,
  apiFetch,
  setUnauthorizedHandler,
} from './apiClient'

// テスト対象：src/lib/apiClient.ts（apiFetch、ApiClientError、setUnauthorizedHandler）
// - fetch はモックする。localStorage は各テストの前に空にし、登録した 401 の処理は各テストの後に解除する。

const UNKNOWN_MESSAGE = 'サーバーから想定外の応答がありました'
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'

const ENTRY: TimeEntry = {
  id: '11111111-1111-4111-8111-111111111111',
  category_id: '22222222-2222-4222-8222-222222222222',
  study_topic_id: null,
  started_at: '2026-10-18T09:00:00+09:00',
  ended_at: '2026-10-18T10:00:00+09:00',
  created_at: '2026-10-18T09:00:00+09:00',
  updated_at: '2026-10-18T10:00:00+09:00',
}

const fetchMock = vi.fn<typeof fetch>()
let unsubscribes: Array<() => void> = []

beforeEach(() => {
  localStorage.clear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  for (const unsubscribe of unsubscribes) unsubscribe()
  unsubscribes = []
  vi.unstubAllGlobals()
})

// Response の本文は1回しか読めないため、呼び出しのたびに作り直す
function respond(status: number, body: unknown) {
  fetchMock.mockImplementation(async () => Response.json(body, { status }))
}

function respondText(status: number, text: string) {
  fetchMock.mockImplementation(
    async () => new Response(text, { status, headers: { 'Content-Type': 'text/html' } }),
  )
}

function respondError(status: number, code: string, message: string) {
  respond(status, { error: { code, message } })
}

// fetch に渡された n 回目の呼び出し内容
function sentRequest(n = 0) {
  const [input, init] = fetchMock.mock.calls[n]
  const raw = String(input)
  const url = new URL(raw, 'http://localhost')
  return {
    raw,
    path: url.pathname,
    url,
    method: init?.method ?? 'GET',
    headers: new Headers(init?.headers),
    body: init?.body,
  }
}

function registerHandler() {
  const handler = vi.fn<() => void>()
  unsubscribes.push(setUnauthorizedHandler(handler))
  return handler
}

// 失敗した呼び出しの例外を取り出す（成功した場合はテストを失敗させる）
async function failureOf(promise: Promise<unknown>): Promise<ApiClientError> {
  const error = await promise.then(
    () => {
      throw new Error('呼び出しが成功してしまいました')
    },
    (reason: unknown) => reason,
  )
  expect(error).toBeInstanceOf(ApiClientError)
  return error as ApiClientError
}

describe('apiFetch', () => {
  describe('合言葉のヘッダー（SPEC 8.1、5.8）', () => {
    it('localStorage に保存した合言葉を `x-app-secret` ヘッダーに付けて呼ぶ', async () => {
      localStorage.setItem(APP_SECRET_STORAGE_KEY, 'saved-secret')
      respond(200, [])
      await apiFetch('/api/categories')
      expect(sentRequest().headers.get('x-app-secret')).toBe('saved-secret')
    })

    it('合言葉は呼び出しのたびに読む（保存し直すと、次の呼び出しから新しい値になる）', async () => {
      respond(200, [])
      localStorage.setItem(APP_SECRET_STORAGE_KEY, 'old-secret')
      await apiFetch('/api/categories')
      localStorage.setItem(APP_SECRET_STORAGE_KEY, 'new-secret')
      await apiFetch('/api/categories')
      expect(sentRequest(0).headers.get('x-app-secret')).toBe('old-secret')
      expect(sentRequest(1).headers.get('x-app-secret')).toBe('new-secret')
    })

    it('合言葉が保存されていないときは、`x-app-secret` ヘッダーを付けずに呼ぶ', async () => {
      respond(200, [])
      await apiFetch('/api/categories')
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(sentRequest().headers.has('x-app-secret')).toBe(false)
    })

    it('`secret` を指定したときは、保存した値ではなく指定した値を付け、localStorage は変えない', async () => {
      localStorage.setItem(APP_SECRET_STORAGE_KEY, 'saved-secret')
      respond(200, [])
      await apiFetch('/api/study-topics', { secret: 'candidate-secret' })
      expect(sentRequest().headers.get('x-app-secret')).toBe('candidate-secret')
      expect(localStorage.getItem(APP_SECRET_STORAGE_KEY)).toBe('saved-secret')
    })
  })

  describe('リクエストの内容（SPEC 8.2）', () => {
    it('`method` を省略すると、指定したパスを GET で、本文と `Content-Type` なしで呼ぶ', async () => {
      respond(200, [])
      await apiFetch('/api/categories')
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const request = sentRequest()
      expect(request.raw).toBe('/api/categories')
      expect(request.method).toBe('GET')
      expect(request.body ?? null).toBeNull()
      expect(request.headers.has('Content-Type')).toBe(false)
    })

    it('POST で `body` を渡すと、JSON の本文と `Content-Type: application/json` を付けて呼ぶ', async () => {
      respond(201, ENTRY)
      const body = { category_id: ENTRY.category_id, started_at: ENTRY.started_at }
      await apiFetch('/api/entries/start', { method: 'POST', body })
      const request = sentRequest()
      expect(request.path).toBe('/api/entries/start')
      expect(request.method).toBe('POST')
      expect(request.headers.get('Content-Type')).toBe('application/json')
      expect(JSON.parse(request.body as string)).toEqual(body)
    })

    it('PATCH で `body` の `null` の項目（`study_topic_id: null`）は、`null` のまま送る', async () => {
      respond(200, ENTRY)
      await apiFetch(`/api/entries/${ENTRY.id}`, {
        method: 'PATCH',
        body: { category_id: ENTRY.category_id, study_topic_id: null },
      })
      const request = sentRequest()
      expect(request.method).toBe('PATCH')
      expect(JSON.parse(request.body as string)).toStrictEqual({
        category_id: ENTRY.category_id,
        study_topic_id: null,
      })
    })

    it('`query` の `from`・`to` は URL エンコードして付ける（`+09:00` の `+` は `%2B` になる）', async () => {
      respond(200, [])
      const from = '2026-10-18T00:00:00+09:00'
      const to = '2026-10-19T00:00:00+09:00'
      await apiFetch('/api/entries', { query: { from, to } })
      const request = sentRequest()
      expect(request.path).toBe('/api/entries')
      expect(request.raw).toContain('%2B09')
      expect(request.raw).not.toContain('+')
      expect([...request.url.searchParams]).toEqual([
        ['from', from],
        ['to', to],
      ])
    })
  })

  describe('成功の応答（SPEC 8.1、8.2）', () => {
    it('200 のときは、本文の JSON を返す', async () => {
      respond(200, [ENTRY])
      await expect(apiFetch<TimeEntry[]>('/api/entries')).resolves.toStrictEqual([ENTRY])
    })

    it('201 のときは、本文の JSON（作成した記録）を返す', async () => {
      respond(201, ENTRY)
      await expect(
        apiFetch<TimeEntry>('/api/entries', { method: 'POST', body: {} }),
      ).resolves.toStrictEqual(ENTRY)
    })

    it('本文が `null` の 200（進行中の記録なし）は、`null` を返す', async () => {
      respond(200, null)
      await expect(apiFetch<TimeEntry | null>('/api/entries/current')).resolves.toBeNull()
    })

    it('DELETE の 204（本文なし）は、`undefined` で成功する', async () => {
      fetchMock.mockImplementation(async () => new Response(null, { status: 204 }))
      await expect(
        apiFetch<void>(`/api/entries/${ENTRY.id}`, { method: 'DELETE' }),
      ).resolves.toBeUndefined()
      expect(sentRequest().method).toBe('DELETE')
    })

    it('成功の応答の本文が JSON でないときは、status 200・code `UNKNOWN_ERROR` の `ApiClientError` になる', async () => {
      respondText(200, '<!doctype html><html></html>')
      const error = await failureOf(apiFetch('/api/categories'))
      expect(error.status).toBe(200)
      expect(error.code).toBe('UNKNOWN_ERROR')
      expect(error.message).toBe(UNKNOWN_MESSAGE)
    })
  })

  describe('エラーの応答（SPEC 8.1）', () => {
    it('400 は、status と本文の `code`・`message` を持つ `ApiClientError` になる', async () => {
      respondError(400, 'VALIDATION_ERROR', '終了時刻は開始時刻より後にしてください')
      const error = await failureOf(apiFetch('/api/entries', { method: 'POST', body: {} }))
      expect(error.status).toBe(400)
      expect(error.code).toBe('VALIDATION_ERROR')
      expect(error.message).toBe('終了時刻は開始時刻より後にしてください')
    })

    it('409 で本文に `conflicts` があるときは、重なっている記録を `conflicts` に持つ', async () => {
      respond(409, {
        error: { code: 'OVERLAP', message: '他の記録と時間が重なっています', conflicts: [ENTRY] },
      })
      const error = await failureOf(apiFetch('/api/entries', { method: 'POST', body: {} }))
      expect(error.status).toBe(409)
      expect(error.code).toBe('OVERLAP')
      expect(error.message).toBe('他の記録と時間が重なっています')
      expect(error.conflicts).toStrictEqual([ENTRY])
    })

    it('`conflicts` のないエラーは、`conflicts` が空の配列になる', async () => {
      respondError(409, 'ALREADY_RUNNING', 'すでに進行中の記録があります')
      const error = await failureOf(apiFetch('/api/entries/start', { method: 'POST', body: {} }))
      expect(error.conflicts).toStrictEqual([])
    })

    it('404・500 も、status と本文の `code`・`message` を持つ `ApiClientError` になる', async () => {
      const cases = [
        { status: 404, code: 'NOT_FOUND', message: '記録が見つかりません' },
        { status: 500, code: 'INTERNAL_ERROR', message: 'サーバーでエラーが発生しました' },
      ]
      for (const { status, code, message } of cases) {
        respondError(status, code, message)
        const error = await failureOf(apiFetch(`/api/entries/${ENTRY.id}`, { method: 'DELETE' }))
        expect(error.status).toBe(status)
        expect(error.code).toBe(code)
        expect(error.message).toBe(message)
      }
    })

    it('エラーの本文が JSON でないとき（502 の HTML など）は、status 502・code `UNKNOWN_ERROR`・「サーバーから想定外の応答がありました」になる', async () => {
      respondText(502, '<html><body>Bad Gateway</body></html>')
      const error = await failureOf(apiFetch('/api/categories'))
      expect(error.status).toBe(502)
      expect(error.code).toBe('UNKNOWN_ERROR')
      expect(error.message).toBe(UNKNOWN_MESSAGE)
      expect(error.conflicts).toStrictEqual([])
    })

    it('エラーの本文が JSON でも `error.code`・`error.message` がないときは、code `UNKNOWN_ERROR` になる', async () => {
      for (const body of [null, {}, { error: 'NOT_FOUND' }, { error: {} }]) {
        respond(404, body)
        const error = await failureOf(apiFetch('/api/categories'))
        expect(error.status, JSON.stringify(body)).toBe(404)
        expect(error.code, JSON.stringify(body)).toBe('UNKNOWN_ERROR')
        expect(error.message, JSON.stringify(body)).toBe(UNKNOWN_MESSAGE)
      }
    })
  })

  describe('通信エラー（SPEC 10）', () => {
    it('fetch が失敗したときは、status `null`・code `NETWORK_ERROR`・「通信できませんでした。通信状況を確認して、もう一度お試しください」の `ApiClientError` になる', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
      const error = await failureOf(apiFetch('/api/categories'))
      expect(error.status).toBeNull()
      expect(error.code).toBe('NETWORK_ERROR')
      expect(error.message).toBe(NETWORK_MESSAGE)
      expect(error.conflicts).toStrictEqual([])
    })

    it('本文の受信の途中で失敗したときも、code `NETWORK_ERROR` になる', async () => {
      fetchMock.mockImplementation(async () => {
        const body = new ReadableStream({
          start(controller) {
            controller.error(new TypeError('terminated'))
          },
        })
        return new Response(body, { status: 200 })
      })
      const error = await failureOf(apiFetch('/api/categories'))
      expect(error.status).toBeNull()
      expect(error.code).toBe('NETWORK_ERROR')
      expect(error.message).toBe(NETWORK_MESSAGE)
    })

    it('失敗しても自動では再試行せず（fetch は1回）、呼び直すと成功できる', async () => {
      respond(200, [ENTRY])
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      const error = await failureOf(apiFetch('/api/entries'))
      expect(error.code).toBe('NETWORK_ERROR')
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await expect(apiFetch('/api/entries')).resolves.toStrictEqual([ENTRY])
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })
  })

  describe('401 の処理（SPEC 5.8、8.1）', () => {
    it('401 のときは、登録した処理を1回呼び、status 401 の `ApiClientError` も投げる', async () => {
      const handler = registerHandler()
      respondError(401, 'UNAUTHORIZED', '合言葉が不正または未指定です')
      const error = await failureOf(apiFetch('/api/categories'))
      expect(handler).toHaveBeenCalledTimes(1)
      expect(error.status).toBe(401)
      expect(error.code).toBe('UNAUTHORIZED')
      expect(error.message).toBe('合言葉が不正または未指定です')
    })

    it('401 の本文が JSON でなくても、登録した処理を呼ぶ', async () => {
      const handler = registerHandler()
      respondText(401, 'Unauthorized')
      const error = await failureOf(apiFetch('/api/categories'))
      expect(handler).toHaveBeenCalledTimes(1)
      expect(error.status).toBe(401)
      expect(error.code).toBe('UNKNOWN_ERROR')
    })

    it('401 以外のエラー（400・409・500）と通信エラーでは、登録した処理を呼ばない', async () => {
      const handler = registerHandler()
      for (const status of [400, 409, 500]) {
        respondError(status, 'SOME_ERROR', 'エラー')
        const error = await failureOf(apiFetch('/api/categories'))
        expect(error.status).toBe(status)
      }
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
      const error = await failureOf(apiFetch('/api/categories'))
      expect(error.status).toBeNull()
      expect(handler).not.toHaveBeenCalled()
    })

    it('登録を解除したあとの 401 では、処理を呼ばない', async () => {
      const handler = vi.fn<() => void>()
      const unsubscribe = setUnauthorizedHandler(handler)
      unsubscribe()
      respondError(401, 'UNAUTHORIZED', '合言葉が不正または未指定です')
      const error = await failureOf(apiFetch('/api/categories'))
      expect(error.status).toBe(401)
      expect(handler).not.toHaveBeenCalled()
    })

    it('401 の処理を登録していなくても、status 401 の `ApiClientError` を投げる', async () => {
      respondError(401, 'UNAUTHORIZED', '合言葉が不正または未指定です')
      const error = await failureOf(apiFetch('/api/categories'))
      expect(error.status).toBe(401)
      expect(error.code).toBe('UNAUTHORIZED')
    })
  })
})
