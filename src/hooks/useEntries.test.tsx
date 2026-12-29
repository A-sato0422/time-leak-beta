import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimeEntry } from '../../shared/types'
import { ApiClientError } from '../lib/apiClient'
import { entry } from '../test/entryFixtures'
import { useEntries } from './useEntries'

// テスト対象：src/hooks/useEntries.ts
// - fetch はモックする。期間は固定の文字列を渡すため、現在時刻に依存しない。

type Range = { from: string; to: string }

const OCT14: Range = { from: '2026-10-14T00:00:00+09:00', to: '2026-10-15T00:00:00+09:00' }
const OCT15: Range = { from: '2026-10-15T00:00:00+09:00', to: '2026-10-16T00:00:00+09:00' }

// 並べ替えやフックでの切り取りを見つけられるよう、開始の順と逆に並べ、期間の前から始まる記録を含める
const ENTRIES_14: TimeEntry[] = [
  entry(2, '2026-10-14T09:00:00+09:00', '2026-10-14T10:00:00+09:00'),
  entry(1, '2026-10-13T23:00:00+09:00', '2026-10-14T07:00:00+09:00'),
]
const ENTRIES_15: TimeEntry[] = [entry(3, '2026-10-15T09:00:00+09:00', '2026-10-15T10:00:00+09:00')]

const SERVER_ERROR = { code: 'INTERNAL_ERROR', message: 'サーバーでエラーが発生しました' }

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  localStorage.clear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

// Response の本文は1回しか読めないため、呼び出しのたびに作り直す
function respond(body: unknown, status = 200) {
  fetchMock.mockImplementation(async () => Response.json(body, { status }))
}

function respondError() {
  respond({ error: SERVER_ERROR }, 500)
}

// 次の1回の fetch の応答を、テストから好きな順に返せるようにする
function holdNextResponse() {
  let resolve!: (response: Response) => void
  fetchMock.mockImplementationOnce(
    () =>
      new Promise<Response>((res) => {
        resolve = res
      }),
  )
  // 応答を返し、本文が読まれて後続の処理が終わるまで待つ
  return async (body: unknown, status = 200) => {
    await act(async () => {
      resolve(Response.json(body, { status }))
      await new Promise((r) => setTimeout(r, 0))
    })
  }
}

function requestedUrl(call: number) {
  return new URL(String(fetchMock.mock.calls[call][0]), 'http://localhost')
}

function requestedRange(call: number) {
  const url = requestedUrl(call)
  return {
    path: url.pathname,
    from: url.searchParams.get('from'),
    to: url.searchParams.get('to'),
  }
}

/** 描画のたびに、渡した期間と戻り値を記録する（途中の描画で前の期間の値が出ないことを確かめる） */
function renderUseEntries(initial: Range) {
  const renders: (Range & { data?: TimeEntry[]; error: unknown; isLoading: boolean })[] = []
  const hook = renderHook(
    (range: Range) => {
      const resource = useEntries(range.from, range.to)
      renders.push({ ...range, ...resource })
      return resource
    },
    { initialProps: initial },
  )
  return { ...hook, renders }
}

describe('useEntries', () => {
  // SPEC 8.2 `GET /api/entries?from=&to=`、TASK.md T21
  it('取得中は data が undefined・isLoading が true で、成功すると API が返した順の記録が data に入る', async () => {
    const settle = holdNextResponse()
    const { result } = renderUseEntries(OCT14)

    expect(result.current.data).toBeUndefined()
    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(true)
    expect(requestedRange(0)).toEqual({ path: '/api/entries', ...OCT14 })

    await settle(ENTRIES_14)
    expect(result.current.data).toEqual(ENTRIES_14)
    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(false)
  })

  // TASK.md 申し送り「from・to は URL エンコードする」
  it('`+09:00` を含む from・to は URL エンコードして送られ、クエリを読み戻すと元の文字列と一致する', async () => {
    respond([])
    const { result } = renderUseEntries(OCT14)
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    const raw = String(fetchMock.mock.calls[0][0])
    expect(raw).not.toContain('+')
    expect(raw.match(/%2B09/g)).toHaveLength(2)
    expect(requestedUrl(0).searchParams.get('from')).toBe(OCT14.from)
    expect(requestedUrl(0).searchParams.get('to')).toBe(OCT14.to)
  })

  // SPEC 5.4（空データ）
  it('記録がない期間では、data が空の配列になる', async () => {
    respond([])
    const { result } = renderUseEntries(OCT14)

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.data).toEqual([])
    expect(result.current.error).toBeNull()
  })

  // SPEC 10「通信エラー時はメッセージを表示し、再試行できる」
  it('取得に失敗すると error に API の code と message が入り、data は undefined、isLoading は false になる', async () => {
    respondError()
    const { result } = renderUseEntries(OCT14)

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.error).toBeInstanceOf(ApiClientError)
    expect(result.current.error).toMatchObject({ status: 500, ...SERVER_ERROR })
    expect(result.current.data).toBeUndefined()
  })

  it('失敗のあとに refetch して成功すると、data に記録が入り error は null になる', async () => {
    respondError()
    const { result } = renderUseEntries(OCT14)
    await waitFor(() => expect(result.current.error).not.toBeNull())

    respond(ENTRIES_14)
    await act(() => result.current.refetch())

    expect(result.current.data).toEqual(ENTRIES_14)
    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(false)
    expect(requestedRange(1)).toEqual({ path: '/api/entries', ...OCT14 })
  })

  it('同じ期間の refetch 中と refetch の失敗時は、前の記録が data に残る', async () => {
    respond(ENTRIES_14)
    const { result } = renderUseEntries(OCT14)
    await waitFor(() => expect(result.current.data).toEqual(ENTRIES_14))

    const settle = holdNextResponse()
    act(() => {
      void result.current.refetch()
    })
    expect(result.current.isLoading).toBe(true)
    expect(result.current.data).toEqual(ENTRIES_14)

    await settle({ error: SERVER_ERROR }, 500)
    expect(result.current.isLoading).toBe(false)
    expect(result.current.error).toMatchObject(SERVER_ERROR)
    expect(result.current.data).toEqual(ENTRIES_14)
  })

  // SPEC 5.1「対象の日付は URL で持つ」（日付の移動で期間が変わる）
  it('from・to が同じまま再描画しても、取り直さない', async () => {
    respond(ENTRIES_14)
    const { result, rerender } = renderUseEntries(OCT14)
    await waitFor(() => expect(result.current.data).toEqual(ENTRIES_14))

    rerender({ ...OCT14 })
    rerender({ ...OCT14 })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.current.isLoading).toBe(false)
    expect(result.current.data).toEqual(ENTRIES_14)
  })

  it('from と to が変わると新しい期間で取得し直し、応答が届くまで data は undefined・isLoading は true になる', async () => {
    respond(ENTRIES_14)
    const { result, rerender, renders } = renderUseEntries(OCT14)
    await waitFor(() => expect(result.current.data).toEqual(ENTRIES_14))

    const settle = holdNextResponse()
    rerender(OCT15)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(requestedRange(1)).toEqual({ path: '/api/entries', ...OCT15 })
    // 期間を変えた直後の描画から、前の期間の記録は出ない
    const afterChange = renders.filter((r) => r.from === OCT15.from)
    expect(afterChange.length).toBeGreaterThan(0)
    for (const r of afterChange) {
      expect(r).toMatchObject({ data: undefined, error: null, isLoading: true })
    }

    await settle(ENTRIES_15)
    expect(result.current.data).toEqual(ENTRIES_15)
    expect(result.current.isLoading).toBe(false)
  })

  it('to だけが変わった場合も、取り直す', async () => {
    respond(ENTRIES_14)
    const { result, rerender } = renderUseEntries(OCT14)
    await waitFor(() => expect(result.current.data).toEqual(ENTRIES_14))

    const settle = holdNextResponse()
    const wider = { from: OCT14.from, to: OCT15.to }
    rerender(wider)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(requestedRange(1)).toEqual({ path: '/api/entries', ...wider })
    expect(result.current.data).toBeUndefined()
    expect(result.current.isLoading).toBe(true)

    await settle([...ENTRIES_14, ...ENTRIES_15])
    expect(result.current.data).toEqual([...ENTRIES_14, ...ENTRIES_15])
  })

  it('期間を変えたあとに前の期間の応答が遅れて届いても、新しい期間の結果が保たれる', async () => {
    const settleOld = holdNextResponse()
    const settleNew = holdNextResponse()
    const { result, rerender } = renderUseEntries(OCT14)
    rerender(OCT15)

    await settleNew(ENTRIES_15)
    expect(result.current.data).toEqual(ENTRIES_15)

    await settleOld(ENTRIES_14)
    expect(result.current.data).toEqual(ENTRIES_15)
    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(false)
  })

  it('前の期間の取得に失敗したあと期間を変えると、error は null になり、新しい期間の記録が取得される', async () => {
    respondError()
    const { result, rerender, renders } = renderUseEntries(OCT14)
    await waitFor(() => expect(result.current.error).not.toBeNull())

    const settle = holdNextResponse()
    rerender(OCT15)

    for (const r of renders.filter((r) => r.from === OCT15.from)) {
      expect(r).toMatchObject({ data: undefined, error: null, isLoading: true })
    }
    expect(result.current.error).toBeNull()

    await settle(ENTRIES_15)
    expect(result.current.data).toEqual(ENTRIES_15)
    expect(result.current.error).toBeNull()
  })
})
