import { describe, expect, it } from 'vitest'
import {
  getDayEntriesRange,
  getHistoryEntriesRange,
  getWeekEntriesRange,
  type EntriesRange,
} from './summaryRange'

// テスト対象：src/lib/summaryRange.ts
// - タイムゾーンは JST（vitest.config.ts）。期間は文字列の表記ではなく、指す瞬間で比べる。

function instants(range: EntriesRange) {
  return { from: Date.parse(range.from), to: Date.parse(range.to) }
}

function jst(from: string, to: string) {
  return {
    from: Date.parse(`${from}T00:00:00+09:00`),
    to: Date.parse(`${to}T00:00:00+09:00`),
  }
}

describe('getDayEntriesRange', () => {
  // SPEC 6「日の範囲」
  it('`2026-10-14` は、JST の 10/14 0:00 〜 10/15 0:00 になる', () => {
    expect(instants(getDayEntriesRange('2026-10-14'))).toEqual(jst('2026-10-14', '2026-10-15'))
  })

  it('月末・年末の日付は、翌月・翌年の 0:00 が終わりになる（`2026-12-31` → 2027-01-01 0:00）', () => {
    expect(instants(getDayEntriesRange('2026-10-31'))).toEqual(jst('2026-10-31', '2026-11-01'))
    expect(instants(getDayEntriesRange('2026-12-31'))).toEqual(jst('2026-12-31', '2027-01-01'))
  })
})

describe('getWeekEntriesRange', () => {
  // SPEC 5.5「前週比」、6「週の範囲」
  it('`2026-10-12` は、前週の月曜 10/5 0:00 〜 翌週の月曜 10/19 0:00 の2週間になる', () => {
    expect(instants(getWeekEntriesRange('2026-10-12'))).toEqual(jst('2026-10-05', '2026-10-19'))
  })

  it('年をまたぐ週（`2027-01-04`）は、前年の 2026-12-28 0:00 が始まりになる', () => {
    expect(instants(getWeekEntriesRange('2027-01-04'))).toEqual(jst('2026-12-28', '2027-01-11'))
  })
})

describe('getHistoryEntriesRange', () => {
  // SPEC 5.6「記録がある最初の週から今週まで」
  it('2000-01-01 0:00 JST 〜 now の翌日の 0:00 になる', () => {
    const range = getHistoryEntriesRange(new Date('2026-10-18T12:00:00+09:00'))
    expect(instants(range)).toEqual(jst('2000-01-01', '2026-10-19'))
  })

  it('同じ日の 0:00 ちょうどと 23:59 の now は、同じ文字列の期間を返す', () => {
    const start = getHistoryEntriesRange(new Date('2026-10-18T00:00:00+09:00'))
    const end = getHistoryEntriesRange(new Date('2026-10-18T23:59:59.999+09:00'))

    expect(end).toEqual(start)
    expect(instants(start)).toEqual(jst('2000-01-01', '2026-10-19'))
  })
})

describe('期間の形式（SPEC 8.1）', () => {
  it('3つの関数の from・to は、どれもタイムゾーン付きの ISO 8601 の文字列になる', () => {
    const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/
    const ranges = [
      getDayEntriesRange('2026-10-14'),
      getWeekEntriesRange('2026-10-12'),
      getHistoryEntriesRange(new Date('2026-10-18T12:00:00+09:00')),
    ]

    for (const { from, to } of ranges) {
      expect(from).toMatch(iso)
      expect(to).toMatch(iso)
    }
  })
})
