import { describe, expect, it } from 'vitest'
import { WEEKLY_GOAL_HOURS } from './goals'

describe('WEEKLY_GOAL_HOURS（SPEC 6.1「定数」、5.5「週目標（20時間）」）', () => {
  it('週目標時間は 20（時間）である', () => {
    expect(WEEKLY_GOAL_HOURS).toBe(20)
  })
})
