import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HistoryWeek } from '../../lib/aggregate'
import { AI, ARCHIVED, READING, STUDY, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { HistoryView, HistoryWeekList } from './HistoryView'

// テスト対象：src/pages/summary/HistoryView.tsx（HistoryWeekList、HistoryView）
// - 現在時刻は 2026-10-18（日）12:00 JST に固定し、タイムゾーンは JST とする（SPEC 3章、11.7）。
// - HistoryWeekList は weeks を直接渡して描画する。
// - HistoryView は fetch をモックし（src/test/routedFetch.ts）、MemoryRouter で描画する。
//   週ビュー（T23）には依存せず、`/summary/week/:monday` にはテスト用のビューを置く。
// - 期間・合計・達成率は、それぞれ別の要素の文字列として確認する。
// - 進捗バーの「塗り」は、progressbar の直下の要素で、幅はインラインの `width`（%）とする。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000
const EMPTY_MESSAGE = '記録はまだありません'

// 2000-01-01 0:00 JST 〜 2026-10-19 0:00 JST
const ENTRIES_KEY = `GET /api/entries?${new URLSearchParams({
  from: '1999-12-31T15:00:00.000Z',
  to: '2026-10-18T15:00:00.000Z',
})}`
const CATEGORIES_KEY = 'GET /api/categories'
const TOPICS_KEY = 'GET /api/study-topics'

/** 週目標の対象外（有意義） */
const GYM = { ...READING, id: 'gym', name: 'ジム', counts_toward_goal: false, sort_order: 30 }
/** アーカイブ済みの週目標の対象 */
const OLD_GOAL = { ...ARCHIVED, counts_toward_goal: true }
const CATEGORIES = [STUDY, READING, GYM, OLD_GOAL]

let api: ReturnType<typeof createRoutedFetch>

beforeEach(() => {
  // Date だけを偽装する（user-event や findBy のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  api.reply(ENTRIES_KEY, [])
  api.reply(CATEGORIES_KEY, CATEGORIES)
  api.reply(TOPICS_KEY, [AI])
  vi.stubGlobal('fetch', api.fetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function week(monday: string, sunday: string, totalMs: number): HistoryWeek {
  const targetMs = 20 * HOUR
  return {
    monday,
    sunday,
    totalMs,
    targetMs,
    rate: totalMs / targetMs,
    achieved: totalMs >= targetMs,
  }
}

function thisWeek(totalMs: number) {
  return week('2026-10-12', '2026-10-18', totalMs)
}

function renderList(weeks: HistoryWeek[]) {
  render(
    <MemoryRouter>
      <HistoryWeekList weeks={weeks} />
    </MemoryRouter>,
  )
}

function rows() {
  return within(screen.getByRole('list', { name: '週の一覧' })).getAllByRole('listitem')
}

async function findRows() {
  await screen.findByRole('list', { name: '週の一覧' })
  return rows()
}

/** 項目に、期間・合計・達成率が表示されていること */
function expectRow(row: HTMLElement, period: string, total: string, rate: string) {
  for (const text of [period, total, rate]) {
    expect(within(row).getByText(text), `${period} ${text}`).toBeInTheDocument()
  }
}

function expectBar(row: HTMLElement, percent: number) {
  const bar = within(row).getByRole('progressbar')
  expect(bar).toHaveAttribute('aria-valuenow', String(percent))
  expect((bar.firstElementChild as HTMLElement).style.width).toBe(`${percent}%`)
}

// 現在のパスの表示と、ブラウザの「戻る」に当たる操作
function LocationProbe() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <div data-testid="location">{location.pathname}</div>
      <button type="button" onClick={() => navigate(-1)}>
        戻る操作
      </button>
    </>
  )
}

function renderView() {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/summary/history']}>
      <Routes>
        <Route path="/summary/history" element={<HistoryView />} />
        <Route path="/summary/week/:monday" element={<p>テスト用の週ビュー</p>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  )
  return { user }
}

function currentPath() {
  return screen.getByTestId('location').textContent
}

describe('HistoryWeekList（週の一覧の表示、SPEC 5.6）', () => {
  describe('各週の内容', () => {
    // SPEC 5.6「各週：期間（月〜日）」
    it('週の期間を、月曜と日曜から「2026/10/12〜10/18」の形で表示する', () => {
      renderList([thisWeek(HOUR)])
      expect(within(rows()[0]).getByText('2026/10/12〜10/18')).toBeInTheDocument()
    })
    // SPEC 5.6「期間（月〜日）」。年の表示は SPEC に記載なし
    it('年をまたぐ週は「2026/12/28〜2027/1/3」と、日曜にも年を付けて表示する', () => {
      renderList([week('2026-12-28', '2027-01-03', HOUR)])
      expect(within(rows()[0]).getByText('2026/12/28〜2027/1/3')).toBeInTheDocument()
    })
    // SPEC 5.6「自己学習＋読書の合計、達成率」、6「時間の表示形式」「週目標の進捗」
    it('合計 5時間30分・目標20時間の週は、「5:30」と「27%」（端数は切り捨て）を表示する', () => {
      renderList([thisWeek(5 * HOUR + 30 * MINUTE)])
      expectRow(rows()[0], '2026/10/12〜10/18', '5:30', '27%')
    })
    // SPEC 6「週目標の進捗」。丸め方は SPEC に記載なし
    it('目標に1分だけ足りない週（19:59）は「99%」と表示し、「100%」にしない', () => {
      renderList([thisWeek(19 * HOUR + 59 * MINUTE)])
      expectRow(rows()[0], '2026/10/12〜10/18', '19:59', '99%')
      expect(within(rows()[0]).queryByText('100%')).not.toBeInTheDocument()
    })
    // SPEC 5.6、6
    it('合計が 0 の週は「0:00」「0%」と表示する', () => {
      renderList([thisWeek(0)])
      expectRow(rows()[0], '2026/10/12〜10/18', '0:00', '0%')
    })
    // SPEC 6「週目標の進捗」（上限は SPEC に記載なし）
    it('目標を超えた週（30:00）は「30:00」「150%」と表示する', () => {
      renderList([thisWeek(30 * HOUR)])
      expectRow(rows()[0], '2026/10/12〜10/18', '30:00', '150%')
    })
  })

  describe('進捗バー', () => {
    // SPEC 5.6「小さな進捗バー」
    it('各週に progressbar があり、27% の週は aria-valuenow が 27、塗りの幅が 27% になる', () => {
      renderList([thisWeek(5 * HOUR + 30 * MINUTE), week('2026-10-05', '2026-10-11', 10 * HOUR)])
      expect(screen.getAllByRole('progressbar')).toHaveLength(2)
      expectBar(rows()[0], 27)
      expectBar(rows()[1], 50)
    })
    // SPEC 5.6「小さな進捗バー」（境界値：0% と 100% 超）
    it('0% の週は塗りの幅が 0%、150% の週は aria-valuenow も塗りの幅も 100 が上限になる', () => {
      renderList([thisWeek(0), week('2026-10-05', '2026-10-11', 30 * HOUR)])
      expectBar(rows()[0], 0)
      expectBar(rows()[1], 100)
    })
  })

  describe('並びと遷移先', () => {
    // SPEC 5.6「新しい順に並べる」
    it('「週の一覧」に、渡された順（新しい順）で1週につき1項目を表示する', () => {
      renderList([
        thisWeek(3 * HOUR),
        week('2026-10-05', '2026-10-11', 2 * HOUR),
        week('2026-09-28', '2026-10-04', HOUR),
      ])
      const items = rows()
      expect(items).toHaveLength(3)
      expectRow(items[0], '2026/10/12〜10/18', '3:00', '15%')
      expectRow(items[1], '2026/10/5〜10/11', '2:00', '10%')
      expectRow(items[2], '2026/9/28〜10/4', '1:00', '5%')
    })
    // SPEC 5.6「週をタップすると、その週の『週』表示へ移動する」、5.1 `:monday`
    it('各項目は、その週の月曜日の `/summary/week/:monday` へのリンクになる', () => {
      renderList([thisWeek(HOUR), week('2026-10-05', '2026-10-11', HOUR)])
      const hrefs = rows().map((row) => within(row).getByRole('link').getAttribute('href'))
      expect(hrefs).toEqual(['/summary/week/2026-10-12', '/summary/week/2026-10-05'])
      // 項目全体がリンク
      for (const row of rows()) {
        expect(within(row).getByRole('link').textContent).toBe(row.textContent)
      }
    })
    // SPEC 5.6、11.7「空データ」。表示の文言は SPEC に記載なし
    it('週が0件のときは「記録はまだありません」を表示し、「週の一覧」も progressbar も置かない', () => {
      renderList([])
      expect(screen.getByText(EMPTY_MESSAGE)).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: '週の一覧' })).not.toBeInTheDocument()
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    })
  })
})

describe('HistoryView（集計タブ：履歴、SPEC 5.6）', () => {
  describe('取得と集計', () => {
    // SPEC 8.2 `GET /api/entries?from=&to=`、5.6（全期間）
    it('2000-01-01 0:00 から明日の 0:00（JST）までの記録と、カテゴリを取得する', async () => {
      renderView()
      await vi.waitFor(() => {
        expect(api.calls(ENTRIES_KEY)).toHaveLength(1)
        expect(api.calls(CATEGORIES_KEY)).toHaveLength(1)
      })
    })
    // SPEC 5.6「記録がある最初の週から今週まで」
    it('2週間前の記録だけがあるとき、今週・先週・2週間前の3週を新しい順に表示し、記録のない週は「0:00」にする', async () => {
      api.reply(ENTRIES_KEY, [entry(1, '2026-09-30T08:00:00+09:00', '2026-09-30T10:00:00+09:00')])
      renderView()
      const items = await findRows()
      expect(items).toHaveLength(3)
      expectRow(items[0], '2026/10/12〜10/18', '0:00', '0%')
      expectRow(items[1], '2026/10/5〜10/11', '0:00', '0%')
      expectRow(items[2], '2026/9/28〜10/4', '2:00', '10%')
    })
    // SPEC 5.6「自己学習＋読書の合計」、4.2「週目標の対象」、4.3「アーカイブ」
    it('合計には週目標の対象カテゴリ（アーカイブ済みを含む）の記録だけを数え、ほかのカテゴリは数えない', async () => {
      api.reply(ENTRIES_KEY, [
        entry(1, '2026-10-13T08:00:00+09:00', '2026-10-13T09:00:00+09:00'),
        entry(2, '2026-10-13T09:00:00+09:00', '2026-10-13T11:00:00+09:00', {
          category_id: STUDY.id,
          study_topic_id: AI.id,
        }),
        entry(3, '2026-10-13T11:00:00+09:00', '2026-10-13T11:30:00+09:00', {
          category_id: OLD_GOAL.id,
        }),
        entry(4, '2026-10-13T12:00:00+09:00', '2026-10-13T17:00:00+09:00', { category_id: GYM.id }),
      ])
      renderView()
      const items = await findRows()
      expect(items).toHaveLength(1)
      expectRow(items[0], '2026/10/12〜10/18', '3:30', '17%')
    })
    // SPEC 6「週の範囲」「日付をまたぐ記録」
    it('日曜 23:00 から月曜 2:00 の記録は、前の週に 1:00、次の週に 2:00 を計上する', async () => {
      api.reply(ENTRIES_KEY, [entry(1, '2026-10-11T23:00:00+09:00', '2026-10-12T02:00:00+09:00')])
      renderView()
      const items = await findRows()
      expect(items).toHaveLength(2)
      expectRow(items[0], '2026/10/12〜10/18', '2:00', '10%')
      expectRow(items[1], '2026/10/5〜10/11', '1:00', '5%')
    })
    // SPEC 6「進行中の記録」
    it('進行中の記録は、現在時刻までを今週の合計に数える', async () => {
      api.reply(ENTRIES_KEY, [entry(1, '2026-10-18T09:30:00+09:00', null)])
      renderView()
      const items = await findRows()
      expect(items).toHaveLength(1)
      expectRow(items[0], '2026/10/12〜10/18', '2:30', '12%')
    })
    // SPEC 5.6、11.7「空データ」
    it('記録が1件もないときは「記録はまだありません」を表示する', async () => {
      renderView()
      expect(await screen.findByText(EMPTY_MESSAGE)).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: '週の一覧' })).not.toBeInTheDocument()
    })
  })

  describe('読み込み中とエラー（SPEC 10）', () => {
    it('取得が終わるまで、見出し「集計タブ：履歴」と「読み込み中」を表示し、週の一覧は表示しない', async () => {
      const release = api.hold(ENTRIES_KEY)
      renderView()
      // ほかの2つの応答が届くのを待つ
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
      expect(screen.getByRole('heading', { name: '集計タブ：履歴' })).toBeInTheDocument()
      expect(screen.getByText('読み込み中')).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: '週の一覧' })).not.toBeInTheDocument()
      expect(screen.queryByText(EMPTY_MESSAGE)).not.toBeInTheDocument()

      await act(async () =>
        release([entry(1, '2026-10-13T08:00:00+09:00', '2026-10-13T09:00:00+09:00')]),
      )
      expect(await findRows()).toHaveLength(1)
      expect(screen.queryByText('読み込み中')).not.toBeInTheDocument()
    })
    it('記録の取得に失敗したらメッセージ（alert）と「再試行」を表示し、再試行が成功すると週の一覧を表示する', async () => {
      api.fail(ENTRIES_KEY)
      const { user } = renderView()
      expect(await screen.findByRole('alert')).toHaveTextContent(
        '通信できませんでした。通信状況を確認して、もう一度お試しください',
      )
      expect(screen.queryByRole('list', { name: '週の一覧' })).not.toBeInTheDocument()

      api.reply(ENTRIES_KEY, [entry(1, '2026-10-13T08:00:00+09:00', '2026-10-13T09:00:00+09:00')])
      await user.click(screen.getByRole('button', { name: '再試行' }))

      const items = await findRows()
      expectRow(items[0], '2026/10/12〜10/18', '1:00', '5%')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
    it('記録のカテゴリが一覧にないときは「記録を集計できませんでした」（alert）と「再試行」を表示する', async () => {
      // SummaryData が集計の失敗を console.error に出すのを抑える
      vi.spyOn(console, 'error').mockImplementation(() => {})
      api.reply(ENTRIES_KEY, [entry(1, '2026-10-13T08:00:00+09:00', '2026-10-13T09:00:00+09:00')])
      api.reply(CATEGORIES_KEY, [])
      renderView()
      expect(await screen.findByRole('alert')).toHaveTextContent('記録を集計できませんでした')
      expect(screen.getByRole('button', { name: '再試行' })).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: '週の一覧' })).not.toBeInTheDocument()
    })
  })

  describe('遷移（SPEC 5.6、5.1）', () => {
    it('先週の項目をタップすると `/summary/week/2026-10-05` に移動する', async () => {
      api.reply(ENTRIES_KEY, [entry(1, '2026-10-06T08:00:00+09:00', '2026-10-06T09:00:00+09:00')])
      const { user } = renderView()
      const items = await findRows()
      await user.click(within(items[1]).getByRole('link'))
      expect(currentPath()).toBe('/summary/week/2026-10-05')
      expect(screen.getByText('テスト用の週ビュー')).toBeInTheDocument()
    })
    // SPEC 5.1「戻る操作で状態が保たれる」
    it('週へ移動したあと戻る操作をすると、`/summary/history` の週の一覧に戻る', async () => {
      api.reply(ENTRIES_KEY, [entry(1, '2026-10-06T08:00:00+09:00', '2026-10-06T09:00:00+09:00')])
      const { user } = renderView()
      await user.click(within((await findRows())[1]).getByRole('link'))
      expect(currentPath()).toBe('/summary/week/2026-10-05')

      await user.click(screen.getByRole('button', { name: '戻る操作' }))
      expect(currentPath()).toBe('/summary/history')
      const items = await findRows()
      expect(items).toHaveLength(2)
      expectRow(items[1], '2026/10/5〜10/11', '1:00', '5%')
    })
  })
})
