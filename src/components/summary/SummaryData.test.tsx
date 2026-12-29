import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AI, READING, STUDY, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { SummaryData, type SummaryDataValue } from './SummaryData'

// テスト対象：src/components/summary/SummaryData.tsx（T22〜T24 で共通）
// - fetch をモックする（src/test/routedFetch.ts）。現在時刻は 2026-10-18（日）12:00 JST、タイムゾーンは JST。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const FROM = '2026-10-13T15:00:00.000Z'
const TO = '2026-10-14T15:00:00.000Z'
const ENTRIES_KEY = `GET /api/entries?${new URLSearchParams({ from: FROM, to: TO })}`
const CATEGORIES_KEY = 'GET /api/categories'
const TOPICS_KEY = 'GET /api/study-topics'
const KEYS = [ENTRIES_KEY, CATEGORIES_KEY, TOPICS_KEY]

const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const SERVER_ERROR = { code: 'INTERNAL_ERROR', message: 'サーバーでエラーが発生しました' }
const AGGREGATE_MESSAGE = '記録を集計できませんでした'

const ENTRIES = [
  entry(1, '2026-10-14T08:00:00+09:00', '2026-10-14T09:00:00+09:00'),
  entry(2, '2026-10-14T09:00:00+09:00', '2026-10-14T10:00:00+09:00', {
    category_id: STUDY.id,
    study_topic_id: AI.id,
  }),
]
const CATEGORIES = [STUDY, READING]
const TOPICS = [AI]
const BODIES: Record<string, unknown> = {
  [ENTRIES_KEY]: ENTRIES,
  [CATEGORIES_KEY]: CATEGORIES,
  [TOPICS_KEY]: TOPICS,
}

let api: ReturnType<typeof createRoutedFetch>

beforeEach(() => {
  // Date だけを偽装する（user-event や findBy のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  for (const key of KEYS) api.reply(key, BODIES[key])
  vi.stubGlobal('fetch', api.fetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function content() {
  return vi.fn((data: SummaryDataValue) => <p>内容 {data.entries.length}件</p>)
}

function renderData(children = content()) {
  const user = userEvent.setup()
  const view = render(
    <SummaryData from={FROM} to={TO}>
      {children}
    </SummaryData>,
  )
  return { user, children, ...view }
}

function retryButton() {
  return screen.getByRole('button', { name: '再試行' })
}

function expectCalls(count: number) {
  for (const key of KEYS) expect(api.calls(key), key).toHaveLength(count)
}

async function expectError(message: string) {
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(retryButton()).toBeInTheDocument()
}

describe('SummaryData（取得・読み込み中・エラー・再試行）', () => {
  describe('取得（SPEC 8.2）', () => {
    it('指定した from・to の記録と、カテゴリ、学習内容を取得し、3つの取得結果を children に渡して表示する', async () => {
      const { children } = renderData()
      expect(await screen.findByText('内容 2件')).toBeInTheDocument()
      expect(children).toHaveBeenLastCalledWith({
        entries: ENTRIES,
        categories: CATEGORIES,
        studyTopics: TOPICS,
      })
      expectCalls(1)
    })

    it('記録・カテゴリ・学習内容のどれか1つでも未取得の間は「読み込み中」と表示し、children を呼ばない', async () => {
      for (const held of KEYS) {
        for (const key of KEYS) api.reply(key, BODIES[key])
        const release = api.hold(held)
        const { children, unmount } = renderData()
        // ほかの2つの応答が届くのを待つ
        await act(() => new Promise((resolve) => setTimeout(resolve, 0)))

        expect(screen.getByText(/読み込み中/), held).toBeInTheDocument()
        expect(children, held).not.toHaveBeenCalled()

        await act(async () => release(BODIES[held]))
        expect(await screen.findByText('内容 2件'), held).toBeInTheDocument()
        expect(screen.queryByText(/読み込み中/), held).not.toBeInTheDocument()
        unmount()
      }
    })

    it('記録が0件（空配列）でも、children を呼んで表示する', async () => {
      api.reply(ENTRIES_KEY, [])
      const { children } = renderData()
      expect(await screen.findByText('内容 0件')).toBeInTheDocument()
      expect(children).toHaveBeenLastCalledWith({
        entries: [],
        categories: CATEGORIES,
        studyTopics: TOPICS,
      })
    })
  })

  describe('取得の失敗と再試行（SPEC 10）', () => {
    it('記録の取得が通信エラーのとき、通信エラーのメッセージ（alert）と「再試行」を表示し、children を呼ばない', async () => {
      api.fail(ENTRIES_KEY)
      const { children } = renderData()
      await expectError(NETWORK_MESSAGE)
      expect(children).not.toHaveBeenCalled()
    })

    it('カテゴリの取得が 500 のとき、応答のエラーメッセージ（alert）と「再試行」を表示し、children を呼ばない', async () => {
      api.reply(CATEGORIES_KEY, { error: SERVER_ERROR }, 500)
      const { children } = renderData()
      await expectError(SERVER_ERROR.message)
      expect(children).not.toHaveBeenCalled()
    })

    it('学習内容の取得が失敗したとき、エラーメッセージ（alert）と「再試行」を表示し、children を呼ばない', async () => {
      api.fail(TOPICS_KEY)
      const { children } = renderData()
      await expectError(NETWORK_MESSAGE)
      expect(children).not.toHaveBeenCalled()
    })

    it('「再試行」を押すと3つとも取り直し、成功すると alert が消えて children の内容を表示する', async () => {
      api.fail(ENTRIES_KEY)
      const { user } = renderData()
      await expectError(NETWORK_MESSAGE)
      expectCalls(1)

      api.reply(ENTRIES_KEY, ENTRIES)
      await user.click(retryButton())

      expect(await screen.findByText('内容 2件')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '再試行' })).not.toBeInTheDocument()
      expectCalls(2)
    })

    it('再試行も失敗したときは、エラーメッセージと「再試行」を表示したままにする', async () => {
      api.fail(ENTRIES_KEY)
      const { user, children } = renderData()
      await expectError(NETWORK_MESSAGE)

      await user.click(retryButton())

      await vi.waitFor(() => expectCalls(2))
      await expectError(NETWORK_MESSAGE)
      expect(children).not.toHaveBeenCalled()
    })
  })

  describe('集計の失敗（記録の id が一覧にない）', () => {
    it('children が Error を投げると「記録を集計できませんでした」（alert）と「再試行」を表示する', async () => {
      const children = vi.fn((): never => {
        throw new Error('カテゴリが一覧にありません')
      })
      renderData(children)
      await expectError(AGGREGATE_MESSAGE)
      expect(children).toHaveBeenCalled()
    })

    it('集計の失敗のあと「再試行」を押すと3つとも取り直し、集計できるようになれば内容を表示する', async () => {
      api.reply(CATEGORIES_KEY, [])
      // カテゴリが一覧にない間は集計に失敗する
      const children = vi.fn((data: SummaryDataValue) => {
        if (data.categories.length === 0) throw new Error('カテゴリが一覧にありません')
        return <p>内容 {data.entries.length}件</p>
      })
      const { user } = renderData(children)
      await expectError(AGGREGATE_MESSAGE)
      expectCalls(1)

      api.reply(CATEGORIES_KEY, CATEGORIES)
      await user.click(retryButton())

      expect(await screen.findByText('内容 2件')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expectCalls(2)
    })
  })
})
