import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Breakdown } from '../../lib/aggregate'
import { AI, READING, STOCK } from '../../test/entryFixtures'
import { BreakdownSections } from './BreakdownSections'

// テスト対象：src/components/summary/BreakdownSections.tsx（T22・T23 で共通）
// - Breakdown を直接渡して描画し、領域（region）ごとに行の内容と順序を確認する。

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

const X = { ...READING, id: 'x', name: 'X', kind: 'waste' as const, sort_order: 90 }
const YOUTUBE = { ...X, id: 'youtube', name: 'YouTube', sort_order: 100 }

function breakdown(overrides: Partial<Breakdown> = {}): Breakdown {
  return {
    kinds: { productive: 0, neutral: 0, waste: 0, unrecorded: 0 },
    categories: [],
    waste: [],
    topics: [],
    ...overrides,
  }
}

function renderSections(value: Breakdown) {
  render(<BreakdownSections breakdown={value} />)
}

function region(name: string) {
  return screen.getByRole('region', { name })
}

/** 領域の行を「名前 + H:MM」（空白なし）にして返す */
function rows(name: string) {
  return within(region(name))
    .queryAllByRole('listitem')
    .map((item) => item.textContent?.replace(/\s/g, ''))
}

describe('BreakdownSections（内訳の表示）', () => {
  describe('分類別の合計（SPEC 5.4、6「時間の表示形式」）', () => {
    it('有意義・中立・無駄・未記録の順に、それぞれの時間を H:MM で表示する', () => {
      renderSections(
        breakdown({
          kinds: {
            productive: 2 * HOUR + 5 * MINUTE,
            neutral: 9 * HOUR + 30 * MINUTE,
            waste: 45 * MINUTE,
            unrecorded: HOUR,
          },
        }),
      )
      expect(rows('分類別の合計')).toEqual(['有意義2:05', '中立9:30', '無駄0:45', '未記録1:00'])
      const names = screen.getAllByRole('region').map((element) =>
        within(element).getByRole('heading').textContent,
      )
      expect(names).toEqual(['分類別の合計', '無駄時間の内訳', '自己学習の内訳'])
    })

    it('0 の分類も「0:00」で表示し、10時間以上は時を桁のまま表示する', () => {
      renderSections(
        breakdown({ kinds: { productive: 0, neutral: 0, waste: 0, unrecorded: 24 * HOUR } }),
      )
      expect(rows('分類別の合計')).toEqual(['有意義0:00', '中立0:00', '無駄0:00', '未記録24:00'])
    })
  })

  describe('無駄時間の内訳（SPEC 5.4）', () => {
    it('waste のカテゴリを渡された順に、名前と H:MM で表示し、ほかの分類のカテゴリは表示しない', () => {
      const waste = [
        { category: X, ms: 20 * MINUTE },
        { category: YOUTUBE, ms: HOUR + 10 * MINUTE },
      ]
      renderSections(
        breakdown({ categories: [{ category: READING, ms: HOUR }, ...waste], waste }),
      )
      expect(rows('無駄時間の内訳')).toEqual(['X0:20', 'YouTube1:10'])
      expect(within(region('無駄時間の内訳')).queryByText(/読書/)).not.toBeInTheDocument()
    })

    it('waste が空のとき「記録はありません」と表示する', () => {
      renderSections(breakdown({ topics: [{ topic: AI, ms: HOUR }] }))
      expect(within(region('無駄時間の内訳')).getByText('記録はありません')).toBeInTheDocument()
    })
  })

  describe('自己学習の内訳（SPEC 4.4、5.4）', () => {
    it('学習内容を渡された順に、名前と H:MM で表示する', () => {
      renderSections(
        breakdown({
          topics: [
            { topic: AI, ms: 30 * MINUTE },
            { topic: STOCK, ms: 2 * HOUR },
          ],
        }),
      )
      expect(rows('自己学習の内訳')).toEqual(['AI0:30', '株2:00'])
    })

    it('topics が空のとき「記録はありません」と表示する', () => {
      renderSections(breakdown({ waste: [{ category: X, ms: HOUR }] }))
      expect(within(region('自己学習の内訳')).getByText('記録はありません')).toBeInTheDocument()
    })
  })
})
