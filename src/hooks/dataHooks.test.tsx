import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, StudyTopic, TimeEntry } from '../../shared/types'
import { APP_SECRET_STORAGE_KEY, ApiClientError } from '../lib/apiClient'
import type { ApiResource } from './apiResource'
import { useCategories } from './useCategories'
import { useCurrentEntry } from './useCurrentEntry'
import { useStudyTopics } from './useStudyTopics'

// テスト対象：src/hooks/（useCategories、useStudyTopics、useCurrentEntry）
// - fetch はモックする。localStorage は各テストの前に空にする。
// - フックは時刻に依存しないため、時刻は固定しない（タイムゾーンは vitest.config.ts で JST に固定）。

const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'

function category(id: string, name: string, overrides: Partial<Category> = {}): Category {
  return {
    id,
    name,
    color: '#3366FF',
    kind: 'productive',
    requires_topic: false,
    counts_toward_goal: false,
    is_archived: false,
    sort_order: 10,
    created_at: '2026-10-01T00:00:00+09:00',
    ...overrides,
  }
}

const READING = category('c1', '読書', { sort_order: 20 })
const ARCHIVED = category('c2', '旧カテゴリ', { is_archived: true, sort_order: 10 })
const GYM = category('c3', 'ジム', { sort_order: 30 })

const AI: StudyTopic = { id: 's1', name: 'AI', color: '#112233', sort_order: 20 }
const STOCK: StudyTopic = { id: 's2', name: '株', color: '#445566', sort_order: 10 }

const RUNNING: TimeEntry = {
  id: 'e1',
  category_id: 'c1',
  study_topic_id: null,
  started_at: '2026-10-18T09:00:00+09:00',
  ended_at: null,
  created_at: '2026-10-18T09:00:00+09:00',
  updated_at: '2026-10-18T09:00:00+09:00',
}
const NEXT_RUNNING: TimeEntry = { ...RUNNING, id: 'e2', category_id: 'c3' }

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  localStorage.clear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// Response の本文は1回しか読めないため、呼び出しのたびに作り直す
function respond(body: unknown, status = 200) {
  fetchMock.mockImplementation(async () => Response.json(body, { status }))
}

function respondError(status: number, code: string, message: string) {
  respond({ error: { code, message } }, status)
}

function failNetwork() {
  fetchMock.mockImplementation(async () => {
    throw new TypeError('Failed to fetch')
  })
}

// 次の1回の fetch の応答を、テストから好きな順に返せるようにする
function holdNextResponse() {
  let resolve!: (response: Response) => void
  let reject!: (reason: unknown) => void
  fetchMock.mockImplementationOnce(
    () =>
      new Promise<Response>((res, rej) => {
        resolve = res
        reject = rej
      }),
  )
  // 応答を返し、本文が読まれて後続の処理が終わるまで待つ
  async function settle(body: unknown, status = 200) {
    const response = Response.json(body, { status })
    const read = response.text.bind(response)
    await act(async () => {
      const consumed = new Promise<void>((done) => {
        response.text = () => read().finally(done)
      })
      resolve(response)
      await consumed
      await new Promise((done) => setTimeout(done, 0))
    })
  }
  return {
    respond: settle,
    failNetwork: () =>
      act(async () => {
        reject(new TypeError('Failed to fetch'))
        await new Promise((done) => setTimeout(done, 0))
      }),
  }
}

// fetch に渡された n 回目の呼び出し内容
function sentRequest(n = 0) {
  const [input, init] = fetchMock.mock.calls[n]
  const url = new URL(String(input), 'http://localhost')
  return {
    path: url.pathname,
    search: url.search,
    method: init?.method ?? 'GET',
    headers: new Headers(init?.headers),
  }
}

// フックを描画し、初回の取得が終わるまで待つ
async function renderLoaded<T>(useHook: () => ApiResource<T>) {
  const view = renderHook(() => useHook())
  await waitFor(() => expect(view.result.current.isLoading).toBe(false))
  return view
}

async function refetch(resource: () => ApiResource<unknown>) {
  await act(() => resource().refetch())
}

// refetch を呼び、完了を待たずに Promise を受け取る
function startRefetch(resource: () => ApiResource<unknown>): Promise<void> {
  let promise!: Promise<void>
  act(() => {
    promise = resource().refetch()
  })
  return promise
}

type HookCase = [
  name: string,
  useHook: () => ApiResource<unknown>,
  path: string,
  first: unknown,
  second: unknown,
]

const HOOKS: HookCase[] = [
  ['useCategories', useCategories, '/api/categories', [READING], [READING, GYM]],
  ['useStudyTopics', useStudyTopics, '/api/study-topics', [AI], [AI, STOCK]],
  ['useCurrentEntry', useCurrentEntry, '/api/entries/current', RUNNING, NEXT_RUNNING],
]

describe.each(HOOKS)('%s の共通の振る舞い', (_name, useHook, path, first, second) => {
  describe('初回の取得（TASK T12「取得」、SPEC 8.2）', () => {
    it('マウントすると、対応するパスを GET で1回だけ呼ぶ', async () => {
      respond(first)
      await renderLoaded(useHook)

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(sentRequest()).toMatchObject({ path, search: '', method: 'GET' })
    })
    it('合言葉を x-app-secret ヘッダーに付けて呼ぶ（SPEC 8.1）', async () => {
      localStorage.setItem(APP_SECRET_STORAGE_KEY, 'open-sesame')
      respond(first)
      await renderLoaded(useHook)

      expect(sentRequest().headers.get('x-app-secret')).toBe('open-sesame')
    })
    it('応答が返るまでは、data は undefined、error は null、isLoading は true', async () => {
      const held = holdNextResponse()
      const { result } = renderHook(() => useHook())

      expect(result.current.data).toBeUndefined()
      expect(result.current.error).toBeNull()
      expect(result.current.isLoading).toBe(true)
      await held.respond(first)
    })
    it('成功すると、data は応答の内容、error は null、isLoading は false', async () => {
      respond(first)
      const { result } = await renderLoaded(useHook)

      expect(result.current.data).toEqual(first)
      expect(result.current.error).toBeNull()
      expect(result.current.isLoading).toBe(false)
    })
    it('再描画しても取得し直さない', async () => {
      respond(first)
      const { result, rerender } = await renderLoaded(useHook)

      rerender()
      rerender()

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(result.current.isLoading).toBe(false)
    })
    it('StrictMode で描画しても、取得の結果が data に入り isLoading が false になる', async () => {
      respond(first)
      const { result } = renderHook(() => useHook(), { wrapper: StrictMode })

      await waitFor(() => expect(result.current.isLoading).toBe(false))
      expect(result.current.data).toEqual(first)
      expect(result.current.error).toBeNull()
    })
  })

  describe('エラー状態（TASK T12「エラー状態」、SPEC 8.1・10）', () => {
    it('API がエラーを返すと、error はその status・code・message を持つ ApiClientError になり、data は undefined、isLoading は false', async () => {
      respondError(500, 'INTERNAL_ERROR', 'サーバーでエラーが発生しました')
      const { result } = await renderLoaded(useHook)

      expect(result.current.error).toBeInstanceOf(ApiClientError)
      expect(result.current.error).toMatchObject({
        status: 500,
        code: 'INTERNAL_ERROR',
        message: 'サーバーでエラーが発生しました',
      })
      expect(result.current.data).toBeUndefined()
      expect(result.current.isLoading).toBe(false)
    })
    it('通信エラーのときは、error の code が NETWORK_ERROR、status が null になる', async () => {
      failNetwork()
      const { result } = await renderLoaded(useHook)

      expect(result.current.error).toMatchObject({
        status: null,
        code: 'NETWORK_ERROR',
        message: NETWORK_MESSAGE,
      })
      expect(result.current.data).toBeUndefined()
    })
    it('失敗しても自動では再試行しない', async () => {
      vi.useFakeTimers()
      failNetwork()
      const { result, rerender } = renderHook(() => useHook())

      await act(() => vi.advanceTimersByTimeAsync(60_000))
      rerender()
      await act(() => vi.advanceTimersByTimeAsync(60_000))

      expect(result.current.error?.code).toBe('NETWORK_ERROR')
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('再取得（TASK T12「再取得」、SPEC 10「操作を再試行できる」）', () => {
    it('refetch を呼ぶと同じパスをもう一度呼び、data が新しい応答に置き換わる', async () => {
      respond(first)
      const { result } = await renderLoaded(useHook)

      respond(second)
      await refetch(() => result.current)

      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(sentRequest(1)).toMatchObject({ path, search: '', method: 'GET' })
      expect(result.current.data).toEqual(second)
      expect(result.current.isLoading).toBe(false)
    })
    it('再取得中は isLoading が true になり、前の data を残す', async () => {
      respond(first)
      const { result } = await renderLoaded(useHook)

      const held = holdNextResponse()
      startRefetch(() => result.current)

      expect(result.current.isLoading).toBe(true)
      expect(result.current.data).toEqual(first)

      await held.respond(second)
      expect(result.current.isLoading).toBe(false)
      expect(result.current.data).toEqual(second)
    })
    it('初回の失敗後に refetch が成功すると、data が入り、error が null になる', async () => {
      failNetwork()
      const { result } = await renderLoaded(useHook)
      expect(result.current.error?.code).toBe('NETWORK_ERROR')

      respond(first)
      await refetch(() => result.current)

      expect(result.current.data).toEqual(first)
      expect(result.current.error).toBeNull()
      expect(result.current.isLoading).toBe(false)
    })
    it('失敗後に refetch を呼ぶと、応答を待つ間の error は null になる', async () => {
      failNetwork()
      const { result } = await renderLoaded(useHook)
      expect(result.current.error?.code).toBe('NETWORK_ERROR')

      const held = holdNextResponse()
      startRefetch(() => result.current)

      expect(result.current.error).toBeNull()
      expect(result.current.isLoading).toBe(true)
      await held.respond(first)
    })
    it('再取得が失敗すると、前の data を残したまま error が入る', async () => {
      respond(first)
      const { result } = await renderLoaded(useHook)

      respondError(500, 'INTERNAL_ERROR', 'サーバーでエラーが発生しました')
      await refetch(() => result.current)

      expect(result.current.data).toEqual(first)
      expect(result.current.error).toMatchObject({ status: 500, code: 'INTERNAL_ERROR' })
      expect(result.current.isLoading).toBe(false)
    })
    it('refetch の Promise は、結果が data に反映されたあとに解決する', async () => {
      respond(first)
      const { result } = await renderLoaded(useHook)

      const held = holdNextResponse()
      const onResolved = vi.fn()
      const promise = startRefetch(() => result.current).then(onResolved)
      await act(() => new Promise((done) => setTimeout(done, 0)))
      expect(onResolved).not.toHaveBeenCalled()

      await held.respond(second)
      await act(() => promise)

      expect(onResolved).toHaveBeenCalledTimes(1)
      expect(result.current.data).toEqual(second)
    })
    it('再取得が失敗しても、refetch の Promise は reject せず解決する', async () => {
      respond(first)
      const { result } = await renderLoaded(useHook)

      failNetwork()
      await act(async () => {
        await expect(result.current.refetch()).resolves.toBeUndefined()
      })

      expect(result.current.error?.code).toBe('NETWORK_ERROR')
    })
    it('refetch は再描画をまたいで同じ関数のまま', async () => {
      respond(first)
      const { result, rerender } = renderHook(() => useHook())
      const initial = result.current.refetch
      await waitFor(() => expect(result.current.isLoading).toBe(false))

      rerender()
      expect(result.current.refetch).toBe(initial)

      respond(second)
      await refetch(() => result.current)
      expect(result.current.refetch).toBe(initial)
    })
  })

  describe('取得が重なった場合（SPEC 3章「進行中の記録は常に最大1件」の表示を古い応答で戻さない）', () => {
    it('後から始めた取得の応答が先に返ったあと、古い取得の成功が返っても data は変わらない', async () => {
      respond(first)
      const { result } = await renderLoaded(useHook)

      const older = holdNextResponse()
      startRefetch(() => result.current)
      const newer = holdNextResponse()
      startRefetch(() => result.current)

      await newer.respond(second)
      await older.respond(first)

      expect(result.current.data).toEqual(second)
      expect(result.current.isLoading).toBe(false)
    })
    it('後から始めた取得が成功したあと、古い取得の失敗が返っても error は null のまま', async () => {
      respond(first)
      const { result } = await renderLoaded(useHook)

      const older = holdNextResponse()
      startRefetch(() => result.current)
      const newer = holdNextResponse()
      startRefetch(() => result.current)

      await newer.respond(second)
      await older.failNetwork()

      expect(result.current.error).toBeNull()
      expect(result.current.data).toEqual(second)
      expect(result.current.isLoading).toBe(false)
    })
    it('古い取得の応答が先に返っても、最新の取得が終わるまで isLoading は true のまま', async () => {
      respond(first)
      const { result } = await renderLoaded(useHook)

      const older = holdNextResponse()
      startRefetch(() => result.current)
      const newer = holdNextResponse()
      startRefetch(() => result.current)

      await older.respond(first)
      expect(result.current.isLoading).toBe(true)

      await newer.respond(second)
      expect(result.current.isLoading).toBe(false)
      expect(result.current.data).toEqual(second)
    })
  })
})

describe('useCategories', () => {
  it('GET /api/categories の結果を、アーカイブ済みも含めて応答の順のまま返す（SPEC 8.2）', async () => {
    respond([READING, ARCHIVED, GYM])
    const { result } = await renderLoaded(useCategories)

    expect(sentRequest().path).toBe('/api/categories')
    expect(result.current.data).toEqual([READING, ARCHIVED, GYM])
  })
  it('カテゴリが0件のときは、data が空の配列になる', async () => {
    respond([])
    const { result } = await renderLoaded(useCategories)

    expect(result.current.data).toEqual([])
    expect(result.current.error).toBeNull()
  })
  it('追加・アーカイブのあとに refetch すると、変更後の一覧になる（SPEC 4.3、T15）', async () => {
    respond([READING])
    const { result } = await renderLoaded(useCategories)

    respond([READING, GYM])
    await refetch(() => result.current)
    expect(result.current.data).toEqual([READING, GYM])

    respond([{ ...READING, is_archived: true }, GYM])
    await refetch(() => result.current)
    expect(result.current.data).toEqual([{ ...READING, is_archived: true }, GYM])
  })
})

describe('useStudyTopics', () => {
  it('GET /api/study-topics の結果を、応答の順のまま返す（SPEC 8.2・4.4）', async () => {
    respond([AI, STOCK])
    const { result } = await renderLoaded(useStudyTopics)

    expect(sentRequest().path).toBe('/api/study-topics')
    expect(result.current.data).toEqual([AI, STOCK])
  })
  it('学習内容が0件のときは、data が空の配列になる', async () => {
    respond([])
    const { result } = await renderLoaded(useStudyTopics)

    expect(result.current.data).toEqual([])
    expect(result.current.error).toBeNull()
  })
})

describe('useCurrentEntry', () => {
  it('GET /api/entries/current の進行中の記録（ended_at が null）を data に返す（SPEC 8.2・5.3）', async () => {
    respond(RUNNING)
    const { result } = await renderLoaded(useCurrentEntry)

    expect(sentRequest().path).toBe('/api/entries/current')
    expect(result.current.data).toEqual(RUNNING)
    expect(result.current.data?.ended_at).toBeNull()
  })
  it('進行中の記録がないときは、data が undefined ではなく null になり、error は null（SPEC 8.2）', async () => {
    respond(null)
    const { result } = await renderLoaded(useCurrentEntry)

    expect(result.current.data).toBeNull()
    expect(result.current.error).toBeNull()
  })
  it('開始のあとに refetch すると、data が null から進行中の記録に変わる（SPEC 5.2、T13）', async () => {
    respond(null)
    const { result } = await renderLoaded(useCurrentEntry)
    expect(result.current.data).toBeNull()

    respond(RUNNING)
    await refetch(() => result.current)

    expect(result.current.data).toEqual(RUNNING)
  })
  it('停止のあとに refetch すると、data が進行中の記録から null に変わる（SPEC 5.3、T16）', async () => {
    respond(RUNNING)
    const { result } = await renderLoaded(useCurrentEntry)
    expect(result.current.data).toEqual(RUNNING)

    respond(null)
    await refetch(() => result.current)

    expect(result.current.data).toBeNull()
  })
  it('data が null の状態で再取得に失敗すると、data は null のまま error が入る', async () => {
    respond(null)
    const { result } = await renderLoaded(useCurrentEntry)

    failNetwork()
    await refetch(() => result.current)

    expect(result.current.data).toBeNull()
    expect(result.current.error?.code).toBe('NETWORK_ERROR')
  })
})
