import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, TimeEntry } from '../../../shared/types'
import { getDayEntriesRange } from '../../lib/summaryRange'
import { AI, ARCHIVED, READING, STOCK, STUDY, UNKNOWN_ID, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { DayView } from './DayView'

// テスト対象：src/pages/summary/DayView.tsx
// - MemoryRouter と Route（/summary/day/:date）で描画し、fetch をモックする。
// - 現在時刻は 2026-10-18（日）12:00 JST に固定する。タイムゾーンは JST。
// - 見出し「集計タブ：日」と対象日は、どの状態でも残す（src/AppRoutes.test.tsx が確認している）。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const DATE = '2026-10-14'
const TODAY = '2026-10-18'
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const UNRECORDED_COLOR = '#D1D5DB'

const WORK: Category = {
  ...READING,
  id: '66666666-6666-4666-8666-666666666666',
  name: '仕事',
  color: '#64748B',
  kind: 'neutral',
  counts_toward_goal: false,
  sort_order: 40,
}
const X: Category = {
  ...WORK,
  id: '77777777-7777-4777-8777-777777777777',
  name: 'X',
  color: '#DC2626',
  kind: 'waste',
  sort_order: 90,
}

function entriesKey(date: string) {
  return `GET /api/entries?${new URLSearchParams(getDayEntriesRange(date))}`
}

function on(date: string, time: string) {
  return `${date}T${time}:00+09:00`
}

const DAY_ENTRIES: TimeEntry[] = [
  entry(1, on(DATE, '08:00'), on(DATE, '09:30')),
  entry(2, on(DATE, '09:30'), on(DATE, '10:00'), {
    category_id: STUDY.id,
    study_topic_id: AI.id,
  }),
  entry(3, on(DATE, '10:00'), on(DATE, '13:00'), { category_id: WORK.id }),
  entry(4, on(DATE, '13:00'), on(DATE, '15:00'), {
    category_id: STUDY.id,
    study_topic_id: STOCK.id,
  }),
  entry(5, on(DATE, '20:00'), on(DATE, '20:45'), { category_id: X.id }),
]

let api: ReturnType<typeof createRoutedFetch>

beforeEach(() => {
  // Date だけを偽装する（user-event や findBy のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  api.reply('GET /api/categories', [STUDY, READING, WORK, X, ARCHIVED])
  api.reply('GET /api/study-topics', [AI, STOCK])
  api.reply(entriesKey(DATE), DAY_ENTRIES)
  vi.stubGlobal('fetch', api.fetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function LocationProbe() {
  return <div data-testid="location">{useLocation().pathname}</div>
}

function renderAt(date: string) {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[`/summary/day/${date}`]}>
      <Link to="/summary/day/2026-10-15">別の日へ</Link>
      <Routes>
        <Route path="/summary/day/:date" element={<DayView />} />
        <Route path="/summary/day/:date/edit" element={<p>編集画面</p>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  )
  return { user }
}

async function findBar() {
  return screen.findByRole('list', { name: '24時間の帯グラフ' })
}

function barItems() {
  const bar = screen.getByRole('list', { name: '24時間の帯グラフ' })
  return within(bar).queryAllByRole('listitem')
}

function barLabels() {
  return barItems().map((item) => item.getAttribute('aria-label'))
}

/** 領域の行を「名前 + H:MM」（空白なし）にして返す */
function rows(name: string) {
  return within(screen.getByRole('region', { name }))
    .queryAllByRole('listitem')
    .map((item) => item.textContent?.replace(/\s/g, ''))
}

function percent(value: string) {
  expect(value).toMatch(/%$/)
  return Number.parseFloat(value)
}

/** 開始と終了（時）から、項目の位置と幅を確認する */
function expectSpan(item: HTMLElement, startHour: number, endHour: number) {
  expect(percent(item.style.left)).toBeCloseTo((startHour / 24) * 100, 3)
  expect(percent(item.style.width)).toBeCloseTo(((endHour - startHour) / 24) * 100, 3)
}

function expectHeadingAndDate(date: string) {
  expect(screen.getByRole('heading', { name: '集計タブ：日' })).toBeInTheDocument()
  expect(screen.getByText(new RegExp(`対象日：${date}`))).toBeInTheDocument()
}

function editLink() {
  return screen.getByRole('link', { name: '編集' })
}

function expectNoResult() {
  expect(screen.queryByRole('list', { name: '24時間の帯グラフ' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region')).not.toBeInTheDocument()
}

describe('DayView（集計タブ：日）', () => {
  describe('取得と状態（SPEC 5.4、8.2、10）', () => {
    it('URL の日付の 0:00 〜 翌 0:00（JST）を from・to にして記録を取得する', async () => {
      renderAt(DATE)
      await findBar()
      const urls = api.fetch.mock.calls
        .map(([input]) => new URL(String(input), 'http://localhost'))
        .filter((url) => url.pathname === '/api/entries')
      expect(urls).toHaveLength(1)
      expect(Date.parse(urls[0].searchParams.get('from') ?? '')).toBe(
        Date.parse('2026-10-14T00:00:00+09:00'),
      )
      expect(Date.parse(urls[0].searchParams.get('to') ?? '')).toBe(
        Date.parse('2026-10-15T00:00:00+09:00'),
      )
    })

    it('取得中は「読み込み中」と表示し、見出し・対象日・「編集」は表示したまま、帯グラフと内訳は表示しない', () => {
      api.hold(entriesKey(DATE))
      renderAt(DATE)
      expect(screen.getByText(/読み込み中/)).toBeInTheDocument()
      expectHeadingAndDate(DATE)
      expect(editLink()).toBeInTheDocument()
      expectNoResult()
    })

    it('取得に失敗すると alert と「再試行」を表示し、再試行が成功すると帯グラフと内訳を表示する', async () => {
      api.fail(entriesKey(DATE))
      const { user } = renderAt(DATE)
      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
      expectHeadingAndDate(DATE)
      expectNoResult()

      api.reply(entriesKey(DATE), DAY_ENTRIES)
      await user.click(screen.getByRole('button', { name: '再試行' }))

      await findBar()
      expect(barItems()).toHaveLength(8)
      expect(rows('分類別の合計')).toEqual(['有意義4:00', '中立3:00', '無駄0:45', '未記録16:15'])
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('一覧にないカテゴリの記録があると「記録を集計できませんでした」と「再試行」を表示し、見出しと「編集」は残る', async () => {
      api.reply(entriesKey(DATE), [
        entry(1, on(DATE, '08:00'), on(DATE, '09:00'), { category_id: UNKNOWN_ID }),
      ])
      renderAt(DATE)
      expect(await screen.findByRole('alert')).toHaveTextContent('記録を集計できませんでした')
      expect(screen.getByRole('button', { name: '再試行' })).toBeInTheDocument()
      expectHeadingAndDate(DATE)
      expect(editLink()).toBeInTheDocument()
      expectNoResult()
    })
  })

  describe('集計値と帯グラフ（SPEC 5.4、6）', () => {
    it('過去の日の記録から、分類別の合計・未記録・無駄時間の内訳・学習内容の内訳の値を表示する', async () => {
      renderAt(DATE)
      await findBar()
      expect(rows('分類別の合計')).toEqual(['有意義4:00', '中立3:00', '無駄0:45', '未記録16:15'])
      expect(rows('無駄時間の内訳')).toEqual(['X0:45'])
      expect(rows('自己学習の内訳')).toEqual(['AI0:30', '株2:00'])
    })

    it('帯グラフの区間の名前・位置・幅・色が、記録と未記録の区間どおりになり、0:00〜24:00 を隙間なく埋める', async () => {
      renderAt(DATE)
      await findBar()
      const expected: [string, number, number, string][] = [
        ['0:00〜8:00 未記録', 0, 8, UNRECORDED_COLOR],
        ['8:00〜9:30 読書', 8, 9.5, READING.color],
        ['9:30〜10:00 自己学習（AI）', 9.5, 10, AI.color],
        ['10:00〜13:00 仕事', 10, 13, WORK.color],
        ['13:00〜15:00 自己学習（株）', 13, 15, STOCK.color],
        ['15:00〜20:00 未記録', 15, 20, UNRECORDED_COLOR],
        ['20:00〜20:45 X', 20, 20.75, X.color],
        ['20:45〜24:00 未記録', 20.75, 24, UNRECORDED_COLOR],
      ]
      expect(barLabels()).toEqual(expected.map(([label]) => label))
      barItems().forEach((item, index) => {
        const [, start, end, color] = expected[index]
        expectSpan(item, start, end)
        expect(item).toHaveStyle({ backgroundColor: color })
      })
    })

    it('前日から翌日にまたぐ記録は、対象日の 0:00・24:00 で切り取って合計と帯グラフに反映する', async () => {
      api.reply(entriesKey(DATE), [
        entry(1, on('2026-10-13', '23:00'), on(DATE, '07:00'), { category_id: WORK.id }),
        entry(2, on(DATE, '23:00'), on('2026-10-15', '01:00'), { category_id: X.id }),
      ])
      renderAt(DATE)
      await findBar()
      expect(barLabels()).toEqual(['0:00〜7:00 仕事', '7:00〜23:00 未記録', '23:00〜24:00 X'])
      const items = barItems()
      expectSpan(items[0], 0, 7)
      expectSpan(items[2], 23, 24)
      expect(rows('分類別の合計')).toEqual(['有意義0:00', '中立7:00', '無駄1:00', '未記録16:00'])
      expect(rows('無駄時間の内訳')).toEqual(['X1:00'])
    })

    it('今日は、進行中の記録と未記録を現在時刻（12:00）まで数え、帯グラフは 50% より後ろを描かない', async () => {
      api.reply(entriesKey(TODAY), [
        entry(1, on(TODAY, '09:00'), on(TODAY, '10:00')),
        entry(2, on(TODAY, '11:00'), null, { category_id: STUDY.id, study_topic_id: AI.id }),
      ])
      renderAt(TODAY)
      await findBar()
      expect(barLabels()).toEqual([
        '0:00〜9:00 未記録',
        '9:00〜10:00 読書',
        '10:00〜11:00 未記録',
        '11:00〜12:00 自己学習（AI）',
      ])
      expectSpan(barItems()[3], 11, 12)
      const rightEdges = barItems().map(
        (item) => percent(item.style.left) + percent(item.style.width),
      )
      expect(Math.max(...rightEdges)).toBeCloseTo(50, 3)
      expect(rows('分類別の合計')).toEqual(['有意義2:00', '中立0:00', '無駄0:00', '未記録10:00'])
      expect(rows('自己学習の内訳')).toEqual(['AI1:00'])
    })

    it('アーカイブ済みのカテゴリの記録も、帯グラフと合計に含める（SPEC 4.3）', async () => {
      api.reply(entriesKey(DATE), [
        entry(1, on(DATE, '10:00'), on(DATE, '11:00'), { category_id: ARCHIVED.id }),
      ])
      renderAt(DATE)
      await findBar()
      expect(barLabels()).toEqual([
        '0:00〜10:00 未記録',
        '10:00〜11:00 以前の趣味',
        '11:00〜24:00 未記録',
      ])
      expect(barItems()[1]).toHaveStyle({ backgroundColor: ARCHIVED.color })
      expect(rows('分類別の合計')).toEqual(['有意義0:00', '中立1:00', '無駄0:00', '未記録23:00'])
    })

    it('記録がない過去の日は、未記録 24:00 と全幅の未記録の区間を表示し、内訳は「記録はありません」になる', async () => {
      api.reply(entriesKey(DATE), [])
      renderAt(DATE)
      await findBar()
      expect(barLabels()).toEqual(['0:00〜24:00 未記録'])
      expectSpan(barItems()[0], 0, 24)
      expect(rows('分類別の合計')).toEqual(['有意義0:00', '中立0:00', '無駄0:00', '未記録24:00'])
      for (const name of ['無駄時間の内訳', '自己学習の内訳']) {
        const section = screen.getByRole('region', { name })
        expect(within(section).getByText('記録はありません'), name).toBeInTheDocument()
      }
    })

    it('未来の日は、合計がすべて 0:00 で、帯グラフの区間は0件になる', async () => {
      api.reply(entriesKey('2026-10-19'), [])
      renderAt('2026-10-19')
      await findBar()
      expect(barItems()).toHaveLength(0)
      expect(rows('分類別の合計')).toEqual(['有意義0:00', '中立0:00', '無駄0:00', '未記録0:00'])
    })
  })

  describe('移動（SPEC 5.1、5.4）', () => {
    it('「編集」を押すと `/summary/day/2026-10-14/edit` に移動する', async () => {
      const { user } = renderAt(DATE)
      await findBar()
      await user.click(editLink())
      expect(screen.getByTestId('location')).toHaveTextContent('/summary/day/2026-10-14/edit')
      expect(screen.getByText('編集画面')).toBeInTheDocument()
    })

    it('表示する日付が変わると、前の日の値を表示せず読み込み中になり、新しい日の集計を表示する', async () => {
      const release = api.hold(entriesKey('2026-10-15'))
      const { user } = renderAt(DATE)
      await findBar()

      await user.click(screen.getByRole('link', { name: '別の日へ' }))

      expect(screen.getByText(/読み込み中/)).toBeInTheDocument()
      expectHeadingAndDate('2026-10-15')
      expectNoResult()

      await act(async () =>
        release([entry(1, on('2026-10-15', '06:00'), on('2026-10-15', '12:00'))]),
      )

      await findBar()
      expect(barLabels()).toEqual([
        '0:00〜6:00 未記録',
        '6:00〜12:00 読書',
        '12:00〜24:00 未記録',
      ])
      expect(rows('分類別の合計')).toEqual(['有意義6:00', '中立0:00', '無駄0:00', '未記録18:00'])
    })
  })
})
