import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { StudyTopic } from '../../../shared/types'
import type { StackItem, WeekDay } from '../../lib/aggregate'
import { AI, READING, STOCK, STUDY } from '../../test/entryFixtures'
import { WeekChart } from './WeekChart'

// テスト対象：src/components/summary/WeekChart.tsx
// - MemoryRouter で包んで描画する。タイムゾーンは JST。

const MINUTE = 60 * 1000

const DATES = [
  '2026-10-12',
  '2026-10-13',
  '2026-10-14',
  '2026-10-15',
  '2026-10-16',
  '2026-10-17',
  '2026-10-18',
]

const LINK_NAMES = [
  '10/12（月）の記録を見る',
  '10/13（火）の記録を見る',
  '10/14（水）の記録を見る',
  '10/15（木）の記録を見る',
  '10/16（金）の記録を見る',
  '10/17（土）の記録を見る',
  '10/18（日）の記録を見る',
]

function reading(minutes: number): StackItem {
  return { category: READING, topic: null, color: READING.color, ms: minutes * MINUTE }
}

function study(topic: StudyTopic, minutes: number): StackItem {
  return { category: STUDY, topic, color: topic.color, ms: minutes * MINUTE }
}

/** 指定した日だけ段を持つ、1週間分のデータ */
function week(stacks: Record<string, StackItem[]> = {}): WeekDay[] {
  return DATES.map((date) => ({ date, stacks: stacks[date] ?? [] }))
}

function LocationProbe() {
  return <div data-testid="location">{useLocation().pathname}</div>
}

function renderChart(days: WeekDay[]) {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<WeekChart days={days} />} />
        <Route path="/summary/day/:date" element={<p>日の画面</p>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  )
  return { user }
}

function chartItems() {
  const chart = screen.getByRole('list', { name: '曜日別の積み上げ棒グラフ' })
  return within(chart).getAllByRole('listitem')
}

function bar(name: string) {
  return screen.getByRole('link', { name })
}

function segments(barName: string) {
  return within(bar(barName)).queryAllByRole('img')
}

function labels(elements: HTMLElement[]) {
  return elements.map((element) => element.getAttribute('aria-label'))
}

function heightOf(element: HTMLElement) {
  expect(element.style.height).toMatch(/%$/)
  return Number.parseFloat(element.style.height)
}

describe('WeekChart（曜日別の積み上げ棒グラフ、SPEC 5.5）', () => {
  describe('7日分の棒', () => {
    // SPEC 5.5「曜日別の積み上げ棒グラフ（月〜日）」
    it('「曜日別の積み上げ棒グラフ」に、10/12（月）〜10/18（日）の7項目を順に表示する', () => {
      renderChart(week({ '2026-10-14': [reading(60)] }))
      const items = chartItems()
      expect(items).toHaveLength(7)
      expect(
        items.map((item) => within(item).getByRole('link').getAttribute('aria-label')),
      ).toEqual(LINK_NAMES)
    })

    // SPEC 11.7「空データ」
    it('記録がない曜日も棒（リンク）は表示し、段は0件になる', () => {
      renderChart(week({ '2026-10-14': [reading(60)] }))
      for (const name of LINK_NAMES) {
        expect(bar(name)).toBeInTheDocument()
        expect(segments(name), name).toHaveLength(name === LINK_NAMES[2] ? 1 : 0)
      }
    })
  })

  describe('積み上げの段（SPEC 5.5「カテゴリ色で積み上げ、自己学習は学習内容別の濃淡」）', () => {
    it('段を stacks の順に並べ、名前は「読書 1:00」「自己学習（AI） 0:30」の形になる', () => {
      renderChart(week({ '2026-10-14': [reading(60), study(AI, 30)] }))
      expect(labels(segments(LINK_NAMES[2]))).toEqual(['読書 1:00', '自己学習（AI） 0:30'])
    })

    it('各段は渡された color で塗り、学習内容が違う自己学習の段は色が違う', () => {
      renderChart(week({ '2026-10-14': [study(AI, 60), study(STOCK, 60), reading(60)] }))
      const [ai, stock, book] = segments(LINK_NAMES[2])
      expect(ai).toHaveStyle({ backgroundColor: AI.color })
      expect(stock).toHaveStyle({ backgroundColor: STOCK.color })
      expect(book).toHaveStyle({ backgroundColor: READING.color })
      expect(ai.style.backgroundColor).not.toBe(stock.style.backgroundColor)
    })

    it('段の高さは24時間を 100% とした割合になる（6時間は 25%、30分は約 2.083%）', () => {
      renderChart(week({ '2026-10-14': [reading(6 * 60), study(AI, 30)] }))
      const [long, short] = segments(LINK_NAMES[2])
      expect(heightOf(long)).toBeCloseTo(25, 3)
      expect(heightOf(short)).toBeCloseTo((30 / (24 * 60)) * 100, 3)
    })

    // SPEC 6「日の範囲」
    it('合計が24時間の日は、段の高さの和が 100% になる', () => {
      renderChart(
        week({ '2026-10-14': [study(AI, 8 * 60), study(STOCK, 6 * 60), reading(10 * 60)] }),
      )
      const total = segments(LINK_NAMES[2]).reduce((sum, item) => sum + heightOf(item), 0)
      expect(total).toBeCloseTo(100, 3)
    })
  })

  describe('棒のタップ（SPEC 5.5「棒をタップすると、その日の『日』表示へ移動する」）', () => {
    it('10/14（水）の棒をタップすると `/summary/day/2026-10-14` に移動する', async () => {
      const { user } = renderChart(week({ '2026-10-14': [reading(60)] }))
      await user.click(bar(LINK_NAMES[2]))
      expect(screen.getByTestId('location').textContent).toBe('/summary/day/2026-10-14')
      expect(screen.getByText('日の画面')).toBeInTheDocument()
    })

    it('月曜と日曜の棒は、それぞれ `/summary/day/2026-10-12`・`/summary/day/2026-10-18` へのリンクになる', () => {
      renderChart(week())
      expect(bar(LINK_NAMES[0])).toHaveAttribute('href', '/summary/day/2026-10-12')
      expect(bar(LINK_NAMES[6])).toHaveAttribute('href', '/summary/day/2026-10-18')
    })

    it('記録がない曜日の棒をタップしても、その日の日表示に移動する', async () => {
      const { user } = renderChart(week({ '2026-10-14': [reading(60)] }))
      await user.click(bar(LINK_NAMES[4]))
      expect(screen.getByTestId('location').textContent).toBe('/summary/day/2026-10-16')
      expect(screen.getByText('日の画面')).toBeInTheDocument()
    })
  })
})
