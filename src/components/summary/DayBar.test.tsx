import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Segment } from '../../lib/aggregate'
import { AI, READING, STOCK, STUDY } from '../../test/entryFixtures'
import { DayBar } from './DayBar'

// テスト対象：src/components/summary/DayBar.tsx
// - segments を直接渡して描画し、項目の aria-label とインラインの left・width（%）・background-color を確認する。
// - 日付は 2026-10-18、タイムゾーンは JST。

const DATE = '2026-10-18'
const UNRECORDED_COLOR = '#D1D5DB'

/** `HH:MM`。`24:00` は翌日の 0:00 */
function at(time: string): Date {
  const [hours, minutes] = time.split(':').map(Number)
  return new Date(2026, 9, 18, hours, minutes)
}

function record(start: string, end: string, category = READING, topic: typeof AI | null = null) {
  return {
    start: at(start),
    end: at(end),
    entryId: `${start}-${end}`,
    category,
    topic,
    color: topic?.color ?? category.color,
  } satisfies Segment
}

function gap(start: string, end: string) {
  return {
    start: at(start),
    end: at(end),
    entryId: null,
    category: null,
    topic: null,
    color: null,
  } satisfies Segment
}

function renderBar(segments: Segment[]) {
  render(<DayBar date={DATE} segments={segments} />)
  const bar = screen.getByRole('list', { name: '24時間の帯グラフ' })
  return within(bar).queryAllByRole('listitem')
}

function percent(value: string) {
  expect(value).toMatch(/%$/)
  return Number.parseFloat(value)
}

function expectPosition(item: HTMLElement, left: number, width: number) {
  expect(percent(item.style.left)).toBeCloseTo(left, 3)
  expect(percent(item.style.width)).toBeCloseTo(width, 3)
}

function labels(items: HTMLElement[]) {
  return items.map((item) => item.getAttribute('aria-label'))
}

describe('DayBar（24時間の帯グラフ、SPEC 5.4）', () => {
  describe('位置と幅', () => {
    it('6:00〜12:00 の区間は left 25%・width 25% で描く', () => {
      const items = renderBar([record('6:00', '12:00')])
      expect(items).toHaveLength(1)
      expectPosition(items[0], 25, 25)
    })

    it('0:00 から始まる区間は left 0%、24:00 で終わる区間は右端（left と width の和が 100%）になる', () => {
      const items = renderBar([record('0:00', '6:00'), record('18:00', '24:00')])
      expect(items).toHaveLength(2)
      expectPosition(items[0], 0, 25)
      expectPosition(items[1], 75, 25)
      expect(percent(items[1].style.left) + percent(items[1].style.width)).toBeCloseTo(100, 3)
    })

    it('端が接する区間と短い区間（5分）も、区間の数だけ時系列の順に、それぞれの位置と幅で描く', () => {
      const items = renderBar([
        record('12:00', '12:05'),
        record('12:05', '18:00', STUDY, AI),
        gap('18:00', '18:05'),
      ])
      expect(labels(items)).toEqual([
        '12:00〜12:05 読書',
        '12:05〜18:00 自己学習（AI）',
        '18:00〜18:05 未記録',
      ])
      const minutes = (value: number) => (value / 1440) * 100
      expectPosition(items[0], minutes(720), minutes(5))
      expectPosition(items[1], minutes(725), minutes(355))
      expectPosition(items[2], minutes(1080), minutes(5))
    })

    it('区間が 12:00 までのとき、12:00 より後ろには何も描かない（未記録の項目も置かない）', () => {
      const items = renderBar([gap('0:00', '9:00'), record('9:00', '12:00')])
      expect(labels(items)).toEqual(['0:00〜9:00 未記録', '9:00〜12:00 読書'])
      const rightEdges = items.map(
        (item) => percent(item.style.left) + percent(item.style.width),
      )
      expect(Math.max(...rightEdges)).toBeCloseTo(50, 3)
    })

    it('区間が空のとき、「24時間の帯グラフ」は表示し、項目は0件になる', () => {
      expect(renderBar([])).toHaveLength(0)
      expect(screen.getByRole('list', { name: '24時間の帯グラフ' })).toBeInTheDocument()
    })
  })

  describe('色と名前', () => {
    it('記録の区間は、区間の color（カテゴリの色）で塗り、名前は「8:00〜9:30 読書」の形になる', () => {
      const items = renderBar([record('8:00', '9:30')])
      expect(labels(items)).toEqual(['8:00〜9:30 読書'])
      expect(items[0]).toHaveStyle({ backgroundColor: READING.color })
    })

    it('自己学習の区間は学習内容の色で塗り、学習内容が違えば色も違う。名前は「自己学習（AI）」を含む', () => {
      const items = renderBar([
        record('8:00', '9:00', STUDY, AI),
        record('9:00', '10:00', STUDY, STOCK),
      ])
      expect(labels(items)).toEqual(['8:00〜9:00 自己学習（AI）', '9:00〜10:00 自己学習（株）'])
      expect(items[0]).toHaveStyle({ backgroundColor: AI.color })
      expect(items[1]).toHaveStyle({ backgroundColor: STOCK.color })
      expect(items[0].style.backgroundColor).not.toBe(items[1].style.backgroundColor)
    })

    it('未記録の区間はグレー（#D1D5DB）で塗り、名前は「未記録」を含む', () => {
      const items = renderBar([gap('0:00', '8:00')])
      expect(labels(items)).toEqual(['0:00〜8:00 未記録'])
      expect(items[0]).toHaveStyle({ backgroundColor: UNRECORDED_COLOR })
    })

    it('日の終わりで切れる区間の名前は、終了を「0:00」ではなく「24:00」と表示する', () => {
      const items = renderBar([record('23:00', '24:00'), gap('0:00', '24:00')])
      expect(labels(items)).toEqual(['23:00〜24:00 読書', '0:00〜24:00 未記録'])
    })
  })
})
