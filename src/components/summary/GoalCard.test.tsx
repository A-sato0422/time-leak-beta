import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { GoalProgress } from '../../lib/aggregate'
import { READING, STUDY } from '../../test/entryFixtures'
import { GoalCard } from './GoalCard'

// テスト対象：src/components/summary/GoalCard.tsx

const MINUTE = 60 * 1000
const TARGET_MS = 20 * 60 * MINUTE

/** 自己学習と読書の時間（分）から、進捗の値を作る */
function goal(studyMinutes: number, readingMinutes: number): GoalProgress {
  const totalMs = (studyMinutes + readingMinutes) * MINUTE
  return {
    totalMs,
    targetMs: TARGET_MS,
    rate: totalMs / TARGET_MS,
    achieved: totalMs >= TARGET_MS,
    categories: [
      { category: STUDY, ms: studyMinutes * MINUTE },
      { category: READING, ms: readingMinutes * MINUTE },
    ],
  }
}

function renderCard(value: GoalProgress) {
  render(<GoalCard goal={value} />)
  return screen.getByRole('region', { name: '目標進捗' })
}

/** 空白を除いた表示内容 */
function compact(element: HTMLElement) {
  return element.textContent?.replace(/\s/g, '')
}

function items(card: HTMLElement) {
  return within(card).getAllByRole('listitem').map(compact)
}

/** 達成率の表示。`62%` が `162%` や `62.5%` に一致しないようにする */
function rate(card: HTMLElement, percent: number) {
  return within(card).getByText(new RegExp(`(^|[^\\d.])${percent}%`))
}

describe('GoalCard（目標進捗カード、SPEC 5.5、6「週目標の進捗」）', () => {
  describe('進捗の値', () => {
    // SPEC 5.5「自己学習＋読書の合計 ／ 週目標（20時間）」、6「時間の表示形式」
    it('合計 12:30・目標 20時間のとき、「目標進捗」の領域に「12:30 / 20:00」を表示する', () => {
      const card = renderCard(goal(9 * 60, 3 * 60 + 30))
      expect(compact(card)).toContain('12:30/20:00')
    })

    // SPEC 5.5「達成率」
    it('合計 12:30 のとき、達成率を「62%」（62.5% の小数点以下を切り捨て）と表示する', () => {
      const card = renderCard(goal(9 * 60, 3 * 60 + 30))
      expect(rate(card, 62)).toBeInTheDocument()
      expect(card).not.toHaveTextContent('63%')
      expect(card).not.toHaveTextContent('62.5')
    })

    // SPEC 5.5「達成率」。先に割ってから 100 を掛けると 28.999… になる値
    it('合計 5:48 は 29% と表示する（浮動小数点誤差で 28% にならない）', () => {
      const card = renderCard(goal(5 * 60, 48))
      expect(compact(card)).toContain('5:48/20:00')
      expect(rate(card, 29)).toBeInTheDocument()
      expect(card).not.toHaveTextContent('28%')
    })

    // SPEC 5.5「内訳（自己学習・読書）」
    it('内訳を、渡された順に「自己学習 9:00」「読書 3:30」の2項目で表示する', () => {
      const card = renderCard(goal(9 * 60, 3 * 60 + 30))
      expect(items(card)).toEqual(['自己学習9:00', '読書3:30'])
    })

    // SPEC 5.5「内訳」、SPEC 11.7「空データ」
    it('記録がない週は「0:00 / 20:00」「0%」と、内訳の各項目 0:00 を表示し、「目標達成」は表示しない', () => {
      const card = renderCard(goal(0, 0))
      expect(compact(card)).toContain('0:00/20:00')
      expect(rate(card, 0)).toBeInTheDocument()
      expect(items(card)).toEqual(['自己学習0:00', '読書0:00'])
      expect(card).not.toHaveTextContent('目標達成')
    })
  })

  describe('達成時の表示（SPEC 5.5「達成時の表示」）', () => {
    it('合計が 19:59 のときは「目標達成」を表示せず、達成率は「99%」になる（100% に繰り上げない）', () => {
      const card = renderCard(goal(19 * 60, 59))
      expect(compact(card)).toContain('19:59/20:00')
      expect(rate(card, 99)).toBeInTheDocument()
      expect(card).not.toHaveTextContent('100%')
      expect(card).not.toHaveTextContent('目標達成')
    })

    it('合計がちょうど 20:00 のときは「目標達成」と「100%」を表示する', () => {
      const card = renderCard(goal(15 * 60, 5 * 60))
      expect(within(card).getByText(/目標達成/)).toBeInTheDocument()
      expect(rate(card, 100)).toBeInTheDocument()
    })

    it('合計が 25:00 のときは「目標達成」と「125%」を表示する（100% で打ち切らない）', () => {
      const card = renderCard(goal(20 * 60, 5 * 60))
      expect(within(card).getByText(/目標達成/)).toBeInTheDocument()
      expect(rate(card, 125)).toBeInTheDocument()
      expect(compact(card)).toContain('25:00/20:00')
    })
  })
})
