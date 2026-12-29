/**
 * 日付ユーティリティのテスト（SPEC 6「集計の定義」）。
 * - タイムゾーンは JST（vitest.config.ts の TZ=Asia/Tokyo。SPEC 3章、11.7「時刻への依存」）。
 * - 現在時刻は引数 `now` に固定値を渡す（実行した日時に依存しない）。
 */
import { describe, expect, it } from 'vitest'
import { clipEntry, formatDuration, getDayRange, getMonday, getWeekRange } from './date'
import type { Period } from './date'

/** JST の日時（`YYYY-MM-DDTHH:mm`）の文字列 */
const jst = (local: string) => `${local}:00+09:00`
const at = (local: string) => new Date(jst(local))
const period = (start: string, end: string): Period => ({ start: at(start), end: at(end) })
const entry = (start: string, end: string | null) => ({
  started_at: jst(start),
  ended_at: end === null ? null : jst(end),
})
const lengthOf = (p: Period | null) => (p === null ? 0 : p.end.getTime() - p.start.getTime())

const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000
const SECOND = 1000

/** 対象の日より十分後の現在時刻（過去の日の切り取りに使う） */
const LATER = at('2026-12-31T12:00')

const INVALID_FORMATS = ['', '2026-1-5', '2026/12/15', '2026-12-15T00:00:00', '2026-13-01']

describe('getDayRange（SPEC 6「日の範囲」）', () => {
  it('指定した日の JST 0:00 から翌日の JST 0:00 までを返す（2026-12-15 は 2026-12-14T15:00:00Z〜2026-12-15T15:00:00Z）', () => {
    expect(getDayRange('2026-12-15')).toEqual({
      start: new Date('2026-12-14T15:00:00Z'),
      end: new Date('2026-12-15T15:00:00Z'),
    })
  })

  it('年末の日は、終了が翌年の 1月1日 0:00 になる', () => {
    expect(getDayRange('2026-12-31')).toEqual(period('2026-12-31T00:00', '2027-01-01T00:00'))
  })

  it.each(INVALID_FORMATS)('YYYY-MM-DD 形式でない文字列は RangeError になる（%j）', (input) => {
    expect(() => getDayRange(input)).toThrow(RangeError)
  })

  it('存在しない日付（2026-02-30）は RangeError になる', () => {
    expect(() => getDayRange('2026-02-30')).toThrow(RangeError)
  })
})

describe('getMonday（SPEC 6「週の範囲」、5.1 `:monday`）', () => {
  it('月曜日を渡すと、同じ日を返す', () => {
    expect(getMonday('2026-12-14')).toBe('2026-12-14')
  })

  it('日曜日を渡すと、6日前の月曜日を返す（翌日の月曜日ではない）', () => {
    expect(getMonday('2026-12-20')).toBe('2026-12-14')
  })

  it('週の途中の曜日を渡すと、直前の月曜日を返す', () => {
    expect(getMonday('2026-12-16')).toBe('2026-12-14')
  })

  it('月と年をまたぐ週は、前の月・前の年の月曜日を返す（2027-01-01 は 2026-12-28）', () => {
    expect(getMonday('2027-01-01')).toBe('2026-12-28')
  })

  it.each(INVALID_FORMATS)('YYYY-MM-DD 形式でない文字列は RangeError になる（%j）', (input) => {
    expect(() => getMonday(input)).toThrow(RangeError)
  })

  it('存在しない日付（2026-02-30）は RangeError になる', () => {
    expect(() => getMonday('2026-02-30')).toThrow(RangeError)
  })
})

describe('getWeekRange（SPEC 6「週の範囲」）', () => {
  it('月曜日を渡すと、その日の 0:00 から翌週月曜日の 0:00 までを返す', () => {
    expect(getWeekRange('2026-12-14')).toEqual(period('2026-12-14T00:00', '2026-12-21T00:00'))
  })

  it('日曜日を渡すと、前の月曜日の 0:00 から翌日の月曜日の 0:00 までを返す', () => {
    expect(getWeekRange('2026-12-20')).toEqual(period('2026-12-14T00:00', '2026-12-21T00:00'))
  })

  it('2027-01-01 を渡すと、2026-12-28 0:00 から 2027-01-04 0:00 までを返す', () => {
    expect(getWeekRange('2027-01-01')).toEqual(period('2026-12-28T00:00', '2027-01-04T00:00'))
  })

  it.each(INVALID_FORMATS)('YYYY-MM-DD 形式でない文字列は RangeError になる（%j）', (input) => {
    expect(() => getWeekRange(input)).toThrow(RangeError)
  })

  it('存在しない日付（2026-02-30）は RangeError になる', () => {
    expect(() => getWeekRange('2026-02-30')).toThrow(RangeError)
  })
})

describe('clipEntry', () => {
  describe('期間の切り取り（SPEC 6「日付をまたぐ記録」、3章「日付をまたぐ記録」）', () => {
    const day = period('2026-12-15T00:00', '2026-12-16T00:00')

    it('期間の中に収まる記録は、開始と終了をそのまま返す', () => {
      expect(clipEntry(entry('2026-12-15T09:00', '2026-12-15T10:30'), day, LATER)).toEqual(
        period('2026-12-15T09:00', '2026-12-15T10:30'),
      )
    })

    it('前日から 0:00 をまたぐ記録は、開始を当日の 0:00 にする', () => {
      expect(clipEntry(entry('2026-12-14T23:00', '2026-12-15T07:00'), day, LATER)).toEqual(
        period('2026-12-15T00:00', '2026-12-15T07:00'),
      )
    })

    it('翌日へ 0:00 をまたぐ記録は、終了を翌日の 0:00 にする', () => {
      expect(clipEntry(entry('2026-12-15T23:00', '2026-12-16T07:00'), day, LATER)).toEqual(
        period('2026-12-15T23:00', '2026-12-16T00:00'),
      )
    })

    it('0:00 をまたぐ記録を2日分それぞれ切り取ると、長さの合計が元の記録の長さと一致する', () => {
      const sleep = entry('2026-12-15T23:15', '2026-12-16T06:45')
      const nextDay = period('2026-12-16T00:00', '2026-12-17T00:00')

      const first = lengthOf(clipEntry(sleep, day, LATER))
      const second = lengthOf(clipEntry(sleep, nextDay, LATER))

      expect(first).toBe(45 * MINUTE)
      expect(second).toBe(6 * HOUR + 45 * MINUTE)
      expect(first + second).toBe(7 * HOUR + 30 * MINUTE)
    })

    it('期間全体を覆う記録は、期間と同じ区間を返す', () => {
      expect(clipEntry(entry('2026-12-14T22:00', '2026-12-16T02:00'), day, LATER)).toEqual(day)
    })

    it('日曜日から月曜日にまたぐ記録は、週の範囲では月曜 0:00 で切り取る', () => {
      const overSunday = entry('2026-12-20T23:00', '2026-12-21T01:00')
      const thisWeek = period('2026-12-14T00:00', '2026-12-21T00:00')
      const nextWeek = period('2026-12-21T00:00', '2026-12-28T00:00')

      expect(clipEntry(overSunday, thisWeek, LATER)).toEqual(
        period('2026-12-20T23:00', '2026-12-21T00:00'),
      )
      expect(clipEntry(overSunday, nextWeek, LATER)).toEqual(
        period('2026-12-21T00:00', '2026-12-21T01:00'),
      )
    })

    it('終了が期間の開始とちょうど一致する記録は null を返す', () => {
      expect(clipEntry(entry('2026-12-14T23:00', '2026-12-15T00:00'), day, LATER)).toBeNull()
    })

    it('開始が期間の終了とちょうど一致する記録は null を返す', () => {
      expect(clipEntry(entry('2026-12-16T00:00', '2026-12-16T01:00'), day, LATER)).toBeNull()
    })

    it('期間の外にある記録は null を返す', () => {
      expect(clipEntry(entry('2026-12-13T09:00', '2026-12-13T10:00'), day, LATER)).toBeNull()
      expect(clipEntry(entry('2026-12-17T09:00', '2026-12-17T10:00'), day, LATER)).toBeNull()
    })

    it('開始と終了のオフセットの表記が UTC（+00:00）でも、JST の日の範囲で同じ瞬間として切り取る', () => {
      // JST では 2026-12-14 23:00 〜 2026-12-15 08:00
      const utc = {
        started_at: '2026-12-14T14:00:00+00:00',
        ended_at: '2026-12-14T23:00:00+00:00',
      }

      expect(clipEntry(utc, day, LATER)).toEqual(period('2026-12-15T00:00', '2026-12-15T08:00'))
    })
  })

  describe('進行中の記録と現在時刻（SPEC 6「進行中の記録」「未記録」）', () => {
    const now = at('2026-12-15T14:30')
    const yesterday = period('2026-12-14T00:00', '2026-12-15T00:00')
    const today = period('2026-12-15T00:00', '2026-12-16T00:00')
    const tomorrow = period('2026-12-16T00:00', '2026-12-17T00:00')

    it('進行中の記録は、終了を現在時刻にする', () => {
      expect(clipEntry(entry('2026-12-15T13:00', null), today, now)).toEqual(
        period('2026-12-15T13:00', '2026-12-15T14:30'),
      )
    })

    it('前日から進行中の記録は、今日の範囲では 0:00 から現在時刻までになる', () => {
      expect(clipEntry(entry('2026-12-14T23:00', null), today, now)).toEqual(
        period('2026-12-15T00:00', '2026-12-15T14:30'),
      )
    })

    it('前日から進行中の記録は、前日の範囲では当日の 0:00 までになる', () => {
      expect(clipEntry(entry('2026-12-14T23:00', null), yesterday, now)).toEqual(
        period('2026-12-14T23:00', '2026-12-15T00:00'),
      )
    })

    it('終了が現在時刻より後の記録は、今日の範囲では現在時刻で切り取る', () => {
      expect(clipEntry(entry('2026-12-15T13:00', '2026-12-15T18:00'), today, now)).toEqual(
        period('2026-12-15T13:00', '2026-12-15T14:30'),
      )
    })

    it('開始が現在時刻以降の記録は null を返す', () => {
      expect(clipEntry(entry('2026-12-15T14:30', '2026-12-15T15:00'), today, now)).toBeNull()
      expect(clipEntry(entry('2026-12-15T16:00', '2026-12-15T17:00'), today, now)).toBeNull()
    })

    it('現在時刻より後の日の範囲では、進行中の記録は null を返す', () => {
      expect(clipEntry(entry('2026-12-15T13:00', null), tomorrow, now)).toBeNull()
    })
  })
})

describe('formatDuration（SPEC 6「時間の表示形式」`H:MM`）', () => {
  it('0 は `0:00` になる', () => {
    expect(formatDuration(0)).toBe('0:00')
  })

  it('分は2桁でゼロ埋めする（1時間5分は `1:05`）', () => {
    expect(formatDuration(HOUR + 5 * MINUTE)).toBe('1:05')
  })

  it('1分未満は切り捨てる（59分59秒は `0:59`）', () => {
    expect(formatDuration(59 * MINUTE + 59 * SECOND)).toBe('0:59')
  })

  it('24時間以上も日に繰り上げない（25時間30分は `25:30`）', () => {
    expect(formatDuration(25 * HOUR + 30 * MINUTE)).toBe('25:30')
  })

  it('負の値は先頭に `-` を付ける（-1時間30分は `-1:30`）', () => {
    expect(formatDuration(-(HOUR + 30 * MINUTE))).toBe('-1:30')
  })

  it('負の値も1分未満は絶対値で切り捨てる（-90秒は `-0:01`）', () => {
    expect(formatDuration(-90 * SECOND)).toBe('-0:01')
  })

  it('切り捨てて 0 分になる負の値は `0:00`（`-` を付けない）', () => {
    expect(formatDuration(-59 * SECOND)).toBe('0:00')
  })

  it('NaN や Infinity は RangeError になる', () => {
    expect(() => formatDuration(Number.NaN)).toThrow(RangeError)
    expect(() => formatDuration(Number.POSITIVE_INFINITY)).toThrow(RangeError)
    expect(() => formatDuration(Number.NEGATIVE_INFINITY)).toThrow(RangeError)
  })
})
