import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../AppRoutes'
import { APP_SECRET_STORAGE_KEY, apiFetch } from '../lib/apiClient'

// テスト対象：src/pages/SetupPage.tsx（SetupPage）と、src/AppRoutes.tsx の 401 での移動
// - AppRoutes を MemoryRouter で包んで描画し、fetch はモックする。
// - 現在時刻は 2026-10-18 12:00 JST に固定し（下部タブが今日の日付を使う）、localStorage は各テストの前に空にする。
// - 401 の移動は、画面を描画した状態でテストから `apiFetch` を呼んで起こす（各画面がまだ API を呼ばないため）。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  // Date だけを偽装する（user-event のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// Response の本文は1回しか読めないため、呼び出しのたびに作り直す
function respond(status: number, body: unknown) {
  fetchMock.mockImplementation(async () => Response.json(body, { status }))
}

// 認証が通る場合の応答。移動先の記録タブの API 呼び出しもあるため、パスごとに応答を分ける
const SUCCESS_BODIES: Record<string, unknown> = {
  '/api/study-topics': [],
  '/api/entries/current': null,
  '/api/categories': [],
}

function pathOf(input: Parameters<typeof fetch>[0]) {
  return new URL(String(input), 'http://localhost').pathname
}

function respondSuccess() {
  fetchMock.mockImplementation(async (input) => {
    const path = pathOf(input)
    // 想定していない呼び出しは通信エラーにする
    if (!(path in SUCCESS_BODIES)) throw new TypeError(`未登録の呼び出し: ${path}`)
    return Response.json(SUCCESS_BODIES[path])
  })
}

function respondUnauthorized() {
  respond(401, { error: { code: 'UNAUTHORIZED', message: '合言葉が不正または未指定です' } })
}

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname}</div>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
      <LocationProbe />
    </MemoryRouter>,
  )
}

function currentPath() {
  return screen.getByTestId('location').textContent
}

function renderSetup() {
  const user = userEvent.setup()
  renderAt('/setup')
  return {
    user,
    input: screen.getByLabelText('合言葉'),
    button: screen.getByRole('button', { name: '保存' }),
  }
}

// 合言葉を入力して「保存」を押す
async function submit(secret: string) {
  const { user, input, button } = renderSetup()
  await user.type(input, secret)
  await user.click(button)
  return { user, input, button }
}

// 合言葉の確認（`/api/study-topics`）の呼び出し。移動先の画面の呼び出しは数えない
function topicCalls() {
  return fetchMock.mock.calls.filter(([input]) => pathOf(input) === '/api/study-topics')
}

function sentRequest(n = 0) {
  const [input, init] = topicCalls()[n]
  return {
    path: pathOf(input),
    method: init?.method ?? 'GET',
    secret: new Headers(init?.headers).get('x-app-secret'),
  }
}

function savedSecret() {
  return localStorage.getItem(APP_SECRET_STORAGE_KEY)
}

describe('合言葉入力画面（SPEC 5.8）', () => {
  describe('表示', () => {
    it('見出し「合言葉入力」、伏せ字の入力欄「合言葉」、「保存」ボタンが表示される', () => {
      renderAt('/setup')
      expect(screen.getByRole('heading', { name: '合言葉入力' })).toBeInTheDocument()
      expect(screen.getByLabelText('合言葉')).toHaveAttribute('type', 'password')
      expect(screen.getByRole('button', { name: '保存' })).toBeInTheDocument()
    })

    it('入力欄が空、または空白だけのときは「保存」を押せず、API を呼ばない', async () => {
      const { user, input, button } = renderSetup()
      expect(button).toBeDisabled()
      await user.click(button)
      await user.type(input, '   {Enter}')
      expect(button).toBeDisabled()
      await user.click(button)
      expect(fetchMock).not.toHaveBeenCalled()
      expect(savedSecret()).toBeNull()
    })
  })

  describe('保存と疎通確認（SPEC 5.8「保存時に API を呼び、認証が通ることを確認する」）', () => {
    it('「保存」で、入力した合言葉を `x-app-secret` に付けて `GET /api/study-topics` を呼ぶ', async () => {
      respondSuccess()
      await submit('Abc-123_!?')
      expect(topicCalls()).toHaveLength(1)
      expect(sentRequest()).toEqual({
        path: '/api/study-topics',
        method: 'GET',
        secret: 'Abc-123_!?',
      })
    })

    it('認証が通ると、合言葉を localStorage に保存して `/`（記録タブ）へ移動する', async () => {
      respondSuccess()
      await submit('Abc-123_!?')
      await waitFor(() => expect(currentPath()).toBe('/'))
      expect(savedSecret()).toBe('Abc-123_!?')
      expect(screen.queryByRole('heading', { name: '合言葉入力' })).not.toBeInTheDocument()
    })

    it('前後の空白は取り除いて、API に送り、保存する', async () => {
      respondSuccess()
      await submit('  my-secret  ')
      await waitFor(() => expect(currentPath()).toBe('/'))
      expect(sentRequest().secret).toBe('my-secret')
      expect(savedSecret()).toBe('my-secret')
    })

    it('確認が終わるまで「保存」は押せず、続けて押しても API の呼び出しは1回', async () => {
      let resolve: (response: Response) => void = () => {}
      respondSuccess()
      fetchMock.mockImplementationOnce(
        () =>
          new Promise<Response>((r) => {
            resolve = r
          }),
      )
      const { user, button } = await submit('my-secret')
      expect(button).toBeDisabled()
      await user.click(button)
      expect(topicCalls()).toHaveLength(1)
      expect(savedSecret()).toBeNull()
      expect(currentPath()).toBe('/setup')

      await act(async () => {
        resolve(Response.json([]))
      })
      await waitFor(() => expect(currentPath()).toBe('/'))
    })

    it('401 のときは「合言葉が違います」を表示して `/setup` にとどまり、localStorage に保存しない', async () => {
      respondUnauthorized()
      await submit('wrong-secret')
      expect(await screen.findByRole('alert')).toHaveTextContent('合言葉が違います')
      expect(currentPath()).toBe('/setup')
      expect(screen.getByRole('heading', { name: '合言葉入力' })).toBeInTheDocument()
      expect(savedSecret()).toBeNull()
    })

    it('401 のときは、以前に保存していた合言葉を書き換えない', async () => {
      localStorage.setItem(APP_SECRET_STORAGE_KEY, 'old-secret')
      respondUnauthorized()
      await submit('wrong-secret')
      expect(await screen.findByRole('alert')).toHaveTextContent('合言葉が違います')
      expect(sentRequest().secret).toBe('wrong-secret')
      expect(savedSecret()).toBe('old-secret')
    })

    it('500 のときは API の `message` を表示し、保存しない', async () => {
      respond(500, {
        error: { code: 'INTERNAL_ERROR', message: 'サーバーでエラーが発生しました' },
      })
      await submit('my-secret')
      expect(await screen.findByRole('alert')).toHaveTextContent('サーバーでエラーが発生しました')
      expect(currentPath()).toBe('/setup')
      expect(savedSecret()).toBeNull()
    })

    it('半角の英数字と記号以外を含むときは「合言葉は半角の英数字と記号で入力してください」を表示し、API を呼ばない', async () => {
      const { user, input, button } = renderSetup()
      for (const secret of ['あいことば', 'secret-あ', 'ｓｅｃｒｅｔ']) {
        await user.clear(input)
        await user.type(input, secret)
        await user.click(button)
        expect(await screen.findByRole('alert'), secret).toHaveTextContent(
          '合言葉は半角の英数字と記号で入力してください',
        )
      }
      expect(fetchMock).not.toHaveBeenCalled()
      expect(savedSecret()).toBeNull()
      expect(currentPath()).toBe('/setup')
    })
  })

  describe('通信エラーと再試行（SPEC 10）', () => {
    it('通信エラーのときは「通信できませんでした。通信状況を確認して、もう一度お試しください」を表示し、保存しない', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
      await submit('my-secret')
      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
      expect(currentPath()).toBe('/setup')
      expect(savedSecret()).toBeNull()
    })

    it('通信エラーのあとにもう一度「保存」を押して成功すると、合言葉を保存して `/` へ移動する', async () => {
      respondSuccess()
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      const { user, button } = await submit('my-secret')
      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
      expect(button).toBeEnabled()

      await user.click(button)
      await waitFor(() => expect(currentPath()).toBe('/'))
      expect(topicCalls()).toHaveLength(2)
      expect(sentRequest(1).secret).toBe('my-secret')
      expect(savedSecret()).toBe('my-secret')
    })
  })
})

describe('401 で合言葉入力へ移動する（SPEC 5.8「API が 401 を返したら、この画面へ移動する」）', () => {
  // 画面を描画した状態で API を呼び、指定した status で失敗させる
  async function failApi(status: number) {
    await act(async () => {
      await expect(apiFetch('/api/study-topics')).rejects.toMatchObject({ status })
    })
  }

  async function expectRedirectFrom(path: string) {
    respondUnauthorized()
    renderAt(path)
    expect(currentPath()).toBe(path)
    await failApi(401)
    await waitFor(() => expect(currentPath()).toBe('/setup'))
    expect(screen.getByRole('heading', { name: '合言葉入力' })).toBeInTheDocument()
  }

  it('`/` で API が 401 を返すと、「合言葉入力」の画面へ移動する', async () => {
    await expectRedirectFrom('/')
  })

  it('`/summary/day/2026-10-14` で API が 401 を返すと、「合言葉入力」の画面へ移動する', async () => {
    await expectRedirectFrom('/summary/day/2026-10-14')
  })

  it('API が 500 を返しても、画面は移動しない', async () => {
    respond(500, { error: { code: 'INTERNAL_ERROR', message: 'サーバーでエラーが発生しました' } })
    renderAt('/')
    await failApi(500)
    expect(currentPath()).toBe('/')
    expect(screen.queryByRole('heading', { name: '合言葉入力' })).not.toBeInTheDocument()
  })
})
