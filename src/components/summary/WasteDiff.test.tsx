import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { WasteDiff } from './WasteDiff'

// テスト対象：src/components/summary/WasteDiff.tsx

const SECOND = 1000
const MINUTE = 60 * SECOND

/** 描画して、空白を除いた表示内容を返す */
function renderDiff(diffMs: number) {
  const { container, unmount } = render(<WasteDiff diffMs={diffMs} />)
  return { text: container.textContent?.replace(/\s/g, ''), unmount }
}

describe('WasteDiff（無駄時間の前週比、SPEC 5.5、6「前週比」）', () => {
  it('無駄時間が 1時間30分 増えたときは「前週比」と「+1:30」を表示する', () => {
    const { text } = renderDiff(90 * MINUTE)
    expect(screen.getByText(/前週比/)).toBeInTheDocument()
    expect(text).toContain('+1:30')
  })

  it('無駄時間が 45分 減ったときは「-0:45」を表示する', () => {
    const { text } = renderDiff(-45 * MINUTE)
    expect(text).toContain('-0:45')
    expect(text).not.toContain('+')
  })

  it('差が 0 のときは「±0:00」を表示する', () => {
    const { text } = renderDiff(0)
    expect(text).toContain('±0:00')
  })

  // SPEC 6「時間の表示形式」（H:MM）
  it('差が1分未満（+30秒・-30秒）のときは「±0:00」を表示する', () => {
    for (const diffMs of [30 * SECOND, -30 * SECOND]) {
      const { text, unmount } = renderDiff(diffMs)
      expect(text, String(diffMs)).toContain('±0:00')
      unmount()
    }
  })
})
