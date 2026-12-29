import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, TimeEntry } from '../../../shared/types'
import { getWeekEntriesRange } from '../../lib/summaryRange'
import { AI, ARCHIVED, READING, STOCK, STUDY, UNKNOWN_ID, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { WeekView } from './WeekView'

// テスト対象：src/pages/summary/WeekView.tsx
// - MemoryRouter と Route（/summary/week/:monday）で描画し、fetch をモックする。
// - 現在時刻は 2026-10-18（日）12:00 JST に固定する。タイムゾーンは JST。
// - 見出し「集計タブ：週」と週の月曜日は、どの状態でも残す（src/AppRoutes.test.tsx が確認している）。
// - 集計の境界値そのものは src/lib/aggregate.week.test.ts で確認済み。ここでは画面への反映を確認する。

const NOW = new Date('2026-10-18T12:00:00+09:00')
/** 過去の週の月曜日 */
const MONDAY = '2026-10-05'
/** 今週の月曜日 */
const THIS_MONDAY = '2026-10-12'
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const CHART_NAME = '曜日別の積み上げ棒グラフ'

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

function entriesKey(monday: string) {
  return `GET /api/entries?${new URLSearchParams(getWeekEntriesRange(monday))}`
}

function on(date: string, time: string) {
  return `${date}T${time}:00+09:00`
}

const studyAi = { category_id: STUDY.id, study_topic_id: AI.id }
const studyStock = { category_id: STUDY.id, study_topic_id: STOCK.id }

/** 前週（9/28〜）と、表示する週（10/5〜）の記録 */
const WEEK_ENTRIES: TimeEntry[] = [
  // 前週：無駄 0:30、自己学習 5:00
  entry(1, on('2026-09-29', '10:00'), on('2026-09-29', '10:30'), { category_id: X.id }),
  entry(2, on('2026-09-30', '09:00'), on('2026-09-30', '14:00'), studyAi),
  // 表示する週：自己学習 9:00（AI 7:00、株 2:00）、読書 3:30、仕事 8:00、X 2:00
  entry(3, on('2026-10-05', '09:00'), on('2026-10-05', '16:00'), studyAi),
  entry(4, on('2026-10-06', '10:00'), on('2026-10-06', '18:00'), { category_id: WORK.id }),
  entry(5, on('2026-10-07', '10:00'), on('2026-10-07', '13:30')),
  entry(6, on('2026-10-07', '20:00'), on('2026-10-07', '21:00'), { category_id: X.id }),
  entry(7, on('2026-10-08', '09:00'), on('2026-10-08', '11:00'), studyStock),
  entry(8, on('2026-10-10', '22:00'), on('2026-10-10', '23:00'), { category_id: X.id }),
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
  api.reply(entriesKey(MONDAY), WEEK_ENTRIES)
  vi.stubGlobal('fetch', api.fetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function LocationProbe() {
  return <div data-testid="location">{useLocation().pathname}</div>
}

function renderAt(monday: string) {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[`/summary/week/${monday}`]}>
      <Link to={`/summary/week/${THIS_MONDAY}`}>別の週へ</Link>
      <Routes>
        <Route path="/summary/week/:monday" element={<WeekView />} />
        <Route path="/summary/day/:date" element={<p>日の画面</p>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  )
  return { user }
}

async function findChart() {
  return screen.findByRole('list', { name: CHART_NAME })
}

function compact(element: HTMLElement) {
  return element.textContent?.replace(/\s/g, '')
}

function card() {
  return screen.getByRole('region', { name: '目標進捗' })
}

/** 領域の行を「名前 + H:MM」（空白なし）にして返す */
function rows(name: string) {
  return within(screen.getByRole('region', { name })).queryAllByRole('listitem').map(compact)
}

/** 棒グラフの各項目の段の名前（月〜日） */
function barSegments() {
  const chart = screen.getByRole('list', { name: CHART_NAME })
  return within(chart)
    .getAllByRole('listitem')
    .map((item) =>
      within(item)
        .queryAllByRole('img')
        .map((segment) => segment.getAttribute('aria-label')),
    )
}

function expectHeadingAndMonday(monday: string) {
  const heading = screen.getByRole('heading', { name: '集計タブ：週' })
  expect(heading).toBeInTheDocument()
  // LocationProbe のパス表示にも日付が含まれるため、ビューの範囲だけを調べる
  const view = heading.closest('section')!
  expect(within(view).getByText(new RegExp(monday))).toBeInTheDocument()
}

function expectNoResult() {
  expect(screen.queryByRole('list', { name: CHART_NAME })).not.toBeInTheDocument()
  expect(screen.queryByRole('region')).not.toBeInTheDocument()
  expect(screen.queryByText(/前週比/)).not.toBeInTheDocument()
}

describe('WeekView（集計タブ：週）', () => {
  describe('取得と状態（SPEC 5.5、8.2、10）', () => {
    // SPEC 6「週の範囲」「前週比」
    it('前週の月曜 0:00 〜 翌週の月曜 0:00（JST）を from・to にして記録を1回取得する', async () => {
      renderAt(MONDAY)
      await findChart()
      const urls = api.fetch.mock.calls
        .map(([input]) => new URL(String(input), 'http://localhost'))
        .filter((url) => url.pathname === '/api/entries')
      expect(urls).toHaveLength(1)
      expect(Date.parse(urls[0].searchParams.get('from') ?? '')).toBe(
        Date.parse('2026-09-28T00:00:00+09:00'),
      )
      expect(Date.parse(urls[0].searchParams.get('to') ?? '')).toBe(
        Date.parse('2026-10-12T00:00:00+09:00'),
      )
    })

    it('取得中は「読み込み中」と表示し、見出しと週の月曜日は表示したまま、集計の表示は出さない', () => {
      api.hold(entriesKey(MONDAY))
      renderAt(MONDAY)
      expect(screen.getByText(/読み込み中/)).toBeInTheDocument()
      expectHeadingAndMonday(MONDAY)
      expectNoResult()
    })

    it('取得に失敗すると alert と「再試行」を表示し、再試行が成功すると集計を表示する', async () => {
      api.fail(entriesKey(MONDAY))
      const { user } = renderAt(MONDAY)
      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
      expectHeadingAndMonday(MONDAY)
      expectNoResult()

      api.reply(entriesKey(MONDAY), WEEK_ENTRIES)
      await user.click(screen.getByRole('button', { name: '再試行' }))

      await findChart()
      expect(compact(card())).toContain('12:30/20:00')
      expect(rows('分類別の合計')).toEqual(['有意義12:30', '中立8:00', '無駄2:00', '未記録145:30'])
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('一覧にないカテゴリの記録があると「記録を集計できませんでした」と「再試行」を表示し、見出しは残る', async () => {
      api.reply(entriesKey(MONDAY), [
        entry(1, on(MONDAY, '08:00'), on(MONDAY, '09:00'), { category_id: UNKNOWN_ID }),
      ])
      renderAt(MONDAY)
      expect(await screen.findByRole('alert')).toHaveTextContent('記録を集計できませんでした')
      expect(screen.getByRole('button', { name: '再試行' })).toBeInTheDocument()
      expectHeadingAndMonday(MONDAY)
      expectNoResult()
    })
  })

  describe('集計値の表示（SPEC 5.5、6）', () => {
    it('目標進捗カードに、この週の自己学習＋読書の合計・達成率・内訳を表示し、前週の記録は含めない', async () => {
      renderAt(MONDAY)
      await findChart()
      expect(compact(card())).toContain('12:30/20:00')
      expect(within(card()).getByText(/(^|[^\d.])62%/)).toBeInTheDocument()
      expect(rows('目標進捗')).toEqual(['自己学習9:00', '読書3:30'])
      expect(card()).not.toHaveTextContent('目標達成')
    })

    it('目標進捗カードは、ほかの集計より上（最初）に表示する', async () => {
      renderAt(MONDAY)
      const chart = await findChart()
      const goalCard = card()
      expect(screen.getAllByRole('region')[0]).toBe(goalCard)
      for (const other of [chart, screen.getByText(/前週比/)]) {
        expect(
          goalCard.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy()
      }
    })

    it('この週の合計が20時間以上のときは「目標達成」を表示する', async () => {
      api.reply(entriesKey(MONDAY), [entry(1, on(MONDAY, '00:00'), on(MONDAY, '20:00'), studyAi)])
      renderAt(MONDAY)
      await findChart()
      expect(compact(card())).toContain('20:00/20:00')
      expect(within(card()).getByText(/目標達成/)).toBeInTheDocument()
    })

    // SPEC 5.5「分類別の合計」「無駄時間の内訳」「自己学習の内訳」
    it('分類別の合計・未記録・無駄時間の内訳・自己学習の内訳に、週全体の値を表示する', async () => {
      renderAt(MONDAY)
      await findChart()
      expect(rows('分類別の合計')).toEqual(['有意義12:30', '中立8:00', '無駄2:00', '未記録145:30'])
      expect(rows('無駄時間の内訳')).toEqual(['X2:00'])
      expect(rows('自己学習の内訳')).toEqual(['AI7:00', '株2:00'])
    })

    // SPEC 5.5「前週比」
    it('無駄時間の前週比を、この週の無駄時間合計と前週の合計の差で表示する', async () => {
      renderAt(MONDAY)
      await findChart()
      expect(screen.getByText(/前週比/)).toBeInTheDocument()
      expect(screen.getByText(/\+1:30/)).toBeInTheDocument()
    })

    it('曜日別の棒グラフに、各曜日の記録の段を表示する', async () => {
      renderAt(MONDAY)
      await findChart()
      expect(barSegments()).toEqual([
        ['自己学習（AI） 7:00'],
        ['仕事 8:00'],
        ['読書 3:30', 'X 1:00'],
        ['自己学習（株） 2:00'],
        [],
        ['X 1:00'],
        [],
      ])
    })

    // SPEC 6「日付をまたぐ記録」「週の範囲」
    it('日曜 23:00 から月曜 1:00 の前週からの記録は、月曜の棒と週の合計に 1:00 だけ計上する', async () => {
      api.reply(entriesKey(MONDAY), [entry(1, on('2026-10-04', '23:00'), on(MONDAY, '01:00'))])
      renderAt(MONDAY)
      await findChart()
      expect(barSegments()).toEqual([['読書 1:00'], [], [], [], [], [], []])
      expect(compact(card())).toContain('1:00/20:00')
      expect(rows('分類別の合計')).toEqual(['有意義1:00', '中立0:00', '無駄0:00', '未記録167:00'])
    })

    // SPEC 6「進行中の記録」「未記録」
    it('今週は、進行中の記録と未記録を現在時刻（日曜 12:00）まで数える', async () => {
      api.reply(entriesKey(THIS_MONDAY), [
        entry(1, on('2026-10-18', '09:00'), on('2026-10-18', '10:00')),
        entry(2, on('2026-10-18', '11:00'), null, studyAi),
      ])
      renderAt(THIS_MONDAY)
      await findChart()
      expect(compact(card())).toContain('2:00/20:00')
      expect(rows('分類別の合計')).toEqual(['有意義2:00', '中立0:00', '無駄0:00', '未記録154:00'])
      expect(barSegments()).toEqual([[], [], [], [], [], [], ['自己学習（AI） 1:00', '読書 1:00']])
    })

    it('記録がない過去の週は、合計 0:00・未記録 168:00・前週比「±0:00」・内訳は「記録はありません」・棒は7本とも段なしになる', async () => {
      api.reply(entriesKey(MONDAY), [])
      renderAt(MONDAY)
      const chart = await findChart()
      expect(compact(card())).toContain('0:00/20:00')
      expect(rows('分類別の合計')).toEqual(['有意義0:00', '中立0:00', '無駄0:00', '未記録168:00'])
      expect(screen.getByText(/±0:00/)).toBeInTheDocument()
      for (const name of ['無駄時間の内訳', '自己学習の内訳']) {
        const section = screen.getByRole('region', { name })
        expect(within(section).getByText('記録はありません'), name).toBeInTheDocument()
      }
      expect(within(chart).getAllByRole('link')).toHaveLength(7)
      expect(barSegments()).toEqual([[], [], [], [], [], [], []])
    })
  })

  describe('移動（SPEC 5.1、5.5）', () => {
    it('棒をタップすると、その日の `/summary/day/:date` に移動する', async () => {
      const { user } = renderAt(MONDAY)
      await findChart()
      await user.click(screen.getByRole('link', { name: '10/7（水）の記録を見る' }))
      expect(screen.getByTestId('location').textContent).toBe('/summary/day/2026-10-07')
      expect(screen.getByText('日の画面')).toBeInTheDocument()
    })

    it('表示する週が変わると、前の週の値を表示せず読み込み中になり、新しい週の集計を表示する', async () => {
      const release = api.hold(entriesKey(THIS_MONDAY))
      const { user } = renderAt(MONDAY)
      await findChart()

      await user.click(screen.getByRole('link', { name: '別の週へ' }))

      expect(screen.getByText(/読み込み中/)).toBeInTheDocument()
      expectHeadingAndMonday(THIS_MONDAY)
      expectNoResult()

      await act(async () =>
        release([entry(1, on('2026-10-13', '06:00'), on('2026-10-13', '12:00'))]),
      )

      await findChart()
      expect(compact(card())).toContain('6:00/20:00')
      expect(barSegments()).toEqual([[], ['読書 6:00'], [], [], [], [], []])
    })
  })
})
