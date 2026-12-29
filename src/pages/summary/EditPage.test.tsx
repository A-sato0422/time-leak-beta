import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimeEntry } from '../../../shared/types'
import { AI, ARCHIVED, READING, STUDY, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { EditPage } from './EditPage'

// テスト対象：src/pages/summary/EditPage.tsx（タイムライン編集。src/components/edit/ を含めた画面の振る舞い）
// - 現在時刻は 2026-10-18（日）12:00 JST に固定し、タイムゾーンは JST とする（SPEC 3章、11.7）。
// - API は fetch をモックする。

const PAST = '2026-10-14'
const TODAY = '2026-10-18'
// 2026-10-18（日）12:00 JST
const NOW = new Date('2026-10-18T12:00:00+09:00')

const CATEGORIES = 'GET /api/categories'
const TOPICS = 'GET /api/study-topics'

let api: ReturnType<typeof createRoutedFetch>

/** JST の日時を API の形式にする */
function iso(date: string, time: string): string {
  return `${date}T${time}:00+09:00`
}

/** `date` の記録の取得（0:00 〜 翌 0:00） */
function entriesKey(date: string): string {
  const from = new Date(iso(date, '00:00'))
  const to = new Date(from)
  to.setDate(to.getDate() + 1)
  const query = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() })
  return `GET /api/entries?${query}`
}

function replyAll(date: string, entries: TimeEntry[]) {
  api.reply(CATEGORIES, [STUDY, READING, ARCHIVED])
  api.reply(TOPICS, [AI])
  api.reply(entriesKey(date), entries)
}

function renderPage(date: string) {
  return render(
    <MemoryRouter initialEntries={[`/summary/day/${date}/edit`]}>
      <Routes>
        <Route path="/summary/day/:date/edit" element={<EditPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

/** 表示の区切り方に依存しないよう、空白を除いて比べる */
function compact(text: string): string {
  return text.replace(/\s/g, '')
}

/** 行が表示されるのを待ち、上から順の文字列を返す */
async function findRows(): Promise<string[]> {
  const items = await screen.findAllByRole('listitem')
  return items.map((item) => compact(item.textContent ?? ''))
}

/** 行の数と、各行に含まれる文字列を順に確かめる */
function expectRows(rows: string[], expected: string[][]) {
  expect(rows).toHaveLength(expected.length)
  expected.forEach((parts, index) => {
    for (const part of parts) expect(rows[index]).toContain(compact(part))
  })
}

beforeEach(() => {
  // Date だけを偽装する（user-event と findBy の待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  vi.stubGlobal('fetch', api.fetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** 取得に1つ失敗したあと、再試行で一覧が表示されることを確かめる */
async function expectRetry(failingKey: string, body: unknown) {
  const record = entry(1, iso(PAST, '09:00'), iso(PAST, '10:00'))
  replyAll(PAST, [record])
  api.reply(failingKey, { error: { code: 'INTERNAL_ERROR', message: '取得に失敗しました' } }, 500)
  renderPage(PAST)

  expect(await screen.findByRole('alert')).toHaveTextContent('取得に失敗しました')
  expect(screen.queryAllByRole('listitem')).toHaveLength(0)

  api.reply(failingKey, body)
  await userEvent.setup().click(screen.getByRole('button', { name: '再試行' }))

  expectRows(await findRows(), [
    ['00:00〜09:00', '未記録'],
    ['09:00〜10:00', '読書'],
    ['10:00〜24:00', '未記録'],
  ])
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
}

describe('EditPage（タイムライン編集の一覧）', () => {
  describe('記録の取得（SPEC 5.7「対象日の記録」、8.2）', () => {
    it('URL の日付の 0:00 〜 翌 0:00（JST）を from・to にして記録を取得する', async () => {
      replyAll(PAST, [])
      renderPage(PAST)

      const entryUrls = () =>
        api.fetch.mock.calls
          .map(([input]) => String(input))
          .filter((url) => url.startsWith('/api/entries'))
      await waitFor(() => expect(entryUrls()).toHaveLength(1))
      const url = new URL(entryUrls()[0], 'http://localhost')
      expect(url.pathname).toBe('/api/entries')
      expect(Date.parse(url.searchParams.get('from') ?? '')).toBe(Date.parse(iso(PAST, '00:00')))
      expect(Date.parse(url.searchParams.get('to') ?? '')).toBe(
        Date.parse(iso('2026-10-15', '00:00')),
      )
    })
  })

  describe('一覧の表示（SPEC 5.7、TASK.md T25）', () => {
    it('記録と未記録の行が時系列で並び、記録の行に時間帯とカテゴリ名、未記録の行に時間帯と「未記録」が表示される', async () => {
      replyAll(PAST, [
        entry(2, iso(PAST, '12:00'), iso(PAST, '13:00'), { category_id: ARCHIVED.id }),
        entry(1, iso(PAST, '09:00'), iso(PAST, '10:30')),
      ])
      renderPage(PAST)

      expectRows(await findRows(), [
        ['00:00〜09:00', '未記録'],
        ['09:00〜10:30', '読書'],
        ['10:30〜12:00', '未記録'],
        ['12:00〜13:00', '以前の趣味'],
        ['13:00〜24:00', '未記録'],
      ])
    })
    it('自己学習の記録の行には、学習内容の名前も表示される', async () => {
      replyAll(PAST, [
        entry(1, iso(PAST, '00:00'), iso('2026-10-15', '00:00'), {
          category_id: STUDY.id,
          study_topic_id: AI.id,
        }),
      ])
      renderPage(PAST)

      expectRows(await findRows(), [['00:00〜24:00', '自己学習', 'AI']])
    })
    it('アーカイブ済みカテゴリの記録の行にも、カテゴリ名が表示される', async () => {
      replyAll(PAST, [
        entry(1, iso(PAST, '00:00'), iso('2026-10-15', '00:00'), { category_id: ARCHIVED.id }),
      ])
      renderPage(PAST)

      expectRows(await findRows(), [['00:00〜24:00', '以前の趣味']])
    })
    it('日付をまたぐ記録は、対象日の外の時刻に日付を付けて表示される（前日から続く記録と翌日へ続く記録）', async () => {
      replyAll(PAST, [
        entry(1, iso('2026-10-13', '23:00'), iso(PAST, '07:00')),
        entry(2, iso(PAST, '23:00'), iso('2026-10-15', '06:30')),
      ])
      renderPage(PAST)

      expectRows(await findRows(), [
        ['10/13 23:00〜07:00', '読書'],
        ['07:00〜23:00', '未記録'],
        ['23:00〜10/15 06:30', '読書'],
      ])
    })
    it('進行中の記録の行は、終了時刻の代わりに「進行中」と表示される', async () => {
      replyAll(TODAY, [entry(1, iso(TODAY, '09:00'), null)])
      renderPage(TODAY)

      expectRows(await findRows(), [
        ['00:00〜09:00', '未記録'],
        ['09:00〜進行中', '読書'],
      ])
    })
    it('今日の最後の未記録の行は、現在時刻までになる', async () => {
      replyAll(TODAY, [entry(1, iso(TODAY, '09:00'), iso(TODAY, '10:30'))])
      renderPage(TODAY)

      expectRows(await findRows(), [
        ['00:00〜09:00', '未記録'],
        ['09:00〜10:30', '読書'],
        ['10:30〜12:00', '未記録'],
      ])
    })
    it('未来の日で記録がないときは、行を出さず「記録がありません」と表示する', async () => {
      replyAll('2026-10-19', [])
      renderPage('2026-10-19')

      expect(await screen.findByText('記録がありません')).toBeInTheDocument()
      expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    })
  })

  describe('読み込みとエラー（SPEC 10「通信エラー時はメッセージを表示し、操作を再試行できる」）', () => {
    it('記録・カテゴリ・学習内容がそろうまでは「読み込み中」を表示し、未記録の行も出さない', async () => {
      const responses: [string, unknown][] = [
        [entriesKey(PAST), []],
        [CATEGORIES, [READING]],
        [TOPICS, [AI]],
      ]
      // 3つの取得のそれぞれが最後に終わる場合を確かめる
      for (let last = 0; last < responses.length; last++) {
        const order = [...responses.filter((_, i) => i !== last), responses[last]]
        const held = order.map(([key, body]) => ({ respond: api.hold(key), body }))
        const { unmount } = renderPage(PAST)

        for (const { respond, body } of held) {
          expect(screen.getByText('読み込み中')).toBeInTheDocument()
          expect(screen.queryAllByRole('listitem')).toHaveLength(0)
          expect(screen.queryByText('未記録')).not.toBeInTheDocument()
          await act(async () => {
            respond(body)
            await new Promise((resolve) => setTimeout(resolve, 0))
          })
        }

        expectRows(await findRows(), [['00:00〜24:00', '未記録']])
        expect(screen.queryByText('読み込み中')).not.toBeInTheDocument()
        unmount()
      }
    })
    it('記録の取得に失敗したら、エラーメッセージと「再試行」を表示し、再試行が成功すると一覧が表示される', async () => {
      await expectRetry(entriesKey(PAST), [entry(1, iso(PAST, '09:00'), iso(PAST, '10:00'))])
    })
    it('カテゴリの取得に失敗したら、エラーメッセージと「再試行」を表示し、再試行が成功すると一覧が表示される', async () => {
      await expectRetry(CATEGORIES, [READING])
    })
    it('学習内容の取得に失敗したら、エラーメッセージと「再試行」を表示し、再試行が成功すると一覧が表示される', async () => {
      await expectRetry(TOPICS, [AI])
    })
  })

  describe('URL の日付（SPEC 5.1「`:date` は `YYYY-MM-DD` 形式」）', () => {
    it('形式の違う日付と存在しない日付では「ページが見つかりません」を表示し、記録を取得しない', () => {
      for (const date of ['abc', '2026-1-5', '20261014', '2026-02-30', '2026-13-01']) {
        const { unmount } = renderPage(date)
        expect(screen.getByText('ページが見つかりません'), date).toBeInTheDocument()
        unmount()
      }
      const urls = api.fetch.mock.calls.map(([input]) => String(input))
      expect(urls.filter((url) => url.startsWith('/api/entries'))).toEqual([])
    })
  })
})
