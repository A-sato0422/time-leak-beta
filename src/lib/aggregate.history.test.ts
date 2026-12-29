/**
 * 履歴集計のテスト（SPEC 5.6「集計タブ：履歴」、6「集計の定義」）。
 * - タイムゾーンは JST（vitest.config.ts の TZ=Asia/Tokyo。SPEC 3章、11.7「時刻への依存」）。
 * - 現在時刻は引数 `now` に固定値を渡す（実行した日時に依存しない）。
 */
import { describe, expect, it } from 'vitest'
import type { Category, TimeEntry } from '../../shared/types'
import { AI, ARCHIVED, READING, STUDY, UNKNOWN_ID, entry } from '../test/entryFixtures'
import { summarizeHistory } from './aggregate'
import type { HistorySummaryInput, HistoryWeek } from './aggregate'

const category = (
  no: number,
  name: string,
  kind: Category['kind'],
  sort_order: number,
  overrides: Partial<Category> = {},
): Category => ({
  id: `cccccccc-0000-4000-8000-${String(no).padStart(12, '0')}`,
  name,
  color: '#64748B',
  kind,
  requires_topic: false,
  counts_toward_goal: false,
  is_archived: false,
  sort_order,
  created_at: '2026-10-20T00:00:00+00:00',
  ...overrides,
})

const SLEEP = category(1, '睡眠', 'neutral', 50)
const X = category(2, 'X', 'waste', 90)
const GYM = category(4, 'ジム', 'productive', 30)
/** アーカイブ済みの週目標の対象カテゴリ */
const OLD_GOAL = category(5, '以前の勉強', 'productive', 15, {
  counts_toward_goal: true,
  is_archived: true,
})

const CATEGORIES = [X, ARCHIVED, READING, GYM, OLD_GOAL, SLEEP, STUDY]

/** JST の日時（`YYYY-MM-DDTHH:mm`）の文字列 */
const jst = (local: string) => `${local}:00+09:00`
const at = (local: string) => new Date(jst(local))

/** 現在時刻（2026-12-31 は木曜。今週は 12-28 から） */
const NOW = at('2026-12-31T12:00')

const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000
const TARGET = 20 * HOUR

/** 記録。開始・終了は JST の `YYYY-MM-DDTHH:mm` */
const record = (no: number, cat: Category, start: string, end: string | null): TimeEntry =>
  entry(no, jst(start), end === null ? null : jst(end), { category_id: cat.id })

const summarize = (entries: TimeEntry[], overrides: Partial<HistorySummaryInput> = {}) =>
  summarizeHistory({ entries, categories: CATEGORIES, now: NOW, ...overrides })

/** 1週分の期待値 */
const week = (monday: string, sunday: string, totalMs = 0): HistoryWeek => ({
  monday,
  sunday,
  totalMs,
  targetMs: TARGET,
  rate: totalMs / TARGET,
  achieved: totalMs >= TARGET,
})

/** 3週前から今週まで */
const week49 = (totalMs = 0) => week('2026-12-07', '2026-12-13', totalMs)
const week50 = (totalMs = 0) => week('2026-12-14', '2026-12-20', totalMs)
const week51 = (totalMs = 0) => week('2026-12-21', '2026-12-27', totalMs)
const thisWeek = (totalMs = 0) => week('2026-12-28', '2027-01-03', totalMs)

/** 12-21 の週の月曜から木曜に5時間ずつの読書。最後の日の終了時刻だけを変えられる */
const twentyHours = (lastEnd = '14:00') =>
  ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map((day, i) =>
    record(i + 1, READING, `${day}T09:00`, `${day}T${i === 3 ? lastEnd : '14:00'}`),
  )

describe('summarizeHistory', () => {
  describe('並べる週の範囲（SPEC 5.6「記録がある最初の週から今週まで」、6「週の範囲」）', () => {
    it('記録が1件もないときは、今週も含めず空の配列になる', () => {
      expect(summarize([])).toStrictEqual([])
    })

    it('記録が今週だけのときは、今週の1件になる', () => {
      const result = summarize([record(1, READING, '2026-12-29T09:00', '2026-12-29T10:00')])

      expect(result).toStrictEqual([thisWeek(HOUR)])
    })

    it('最初の記録の週から今週までを新しい順に返し、記録の配列の順序によらず同じ結果になる', () => {
      const entries = [
        record(1, READING, '2026-12-15T09:00', '2026-12-15T10:00'),
        record(2, READING, '2026-12-22T09:00', '2026-12-22T11:00'),
        record(3, READING, '2026-12-29T09:00', '2026-12-29T12:00'),
      ]
      const expected = [thisWeek(3 * HOUR), week51(2 * HOUR), week50(HOUR)]

      expect(summarize(entries)).toStrictEqual(expected)
      expect(summarize([entries[2], entries[0], entries[1]])).toStrictEqual(expected)
    })

    it('各週の monday はその週の月曜日、sunday はその週の日曜日になる', () => {
      const result = summarize([record(1, READING, '2026-12-17T09:00', '2026-12-17T10:00')])

      expect(result.map(({ monday, sunday }) => [monday, sunday])).toStrictEqual([
        ['2026-12-28', '2027-01-03'],
        ['2026-12-21', '2026-12-27'],
        ['2026-12-14', '2026-12-20'],
      ])
    })

    it('途中の記録がない週は、合計0・達成率0・未達成として含める', () => {
      const result = summarize([
        record(1, READING, '2026-12-15T09:00', '2026-12-15T10:00'),
        record(2, READING, '2026-12-29T09:00', '2026-12-29T10:00'),
      ])

      expect(result).toStrictEqual([thisWeek(HOUR), week51(), week50(HOUR)])
      expect(result[1]).toMatchObject({ totalMs: 0, rate: 0, achieved: false })
    })

    it('最後の記録より後の記録がない週と今週も、合計0として含める', () => {
      const result = summarize([record(1, READING, '2026-12-08T09:00', '2026-12-08T10:00')])

      expect(result).toStrictEqual([thisWeek(), week51(), week50(), week49(HOUR)])
    })

    it('週目標の対象でないカテゴリの記録しかない週も最初の週になり、その合計は0になる', () => {
      const result = summarize([
        record(1, SLEEP, '2026-12-15T00:00', '2026-12-15T07:00'),
        record(2, X, '2026-12-22T12:00', '2026-12-22T13:00'),
        record(3, READING, '2026-12-29T09:00', '2026-12-29T10:00'),
      ])

      expect(result).toStrictEqual([thisWeek(HOUR), week51(), week50()])
    })

    it('年をまたぐ期間は、12月の月曜から1月の日曜までを1週間として並べる', () => {
      const result = summarize(
        [
          record(1, READING, '2026-12-28T09:00', '2026-12-28T10:00'),
          record(2, READING, '2027-01-03T09:00', '2027-01-03T11:00'),
          record(3, READING, '2027-01-04T09:00', '2027-01-04T12:00'),
        ],
        { now: at('2027-01-06T12:00') },
      )

      expect(result).toStrictEqual([week('2027-01-04', '2027-01-10', 3 * HOUR), thisWeek(3 * HOUR)])
    })

    it('最初の記録が日曜 23:00 から翌週の月曜にまたぐときは、日曜の週を最初の週にする', () => {
      const result = summarize([record(1, READING, '2026-12-20T23:00', '2026-12-21T02:00')])

      expect(result).toStrictEqual([thisWeek(), week51(2 * HOUR), week50(HOUR)])
    })

    it('最初の記録が月曜 0:00 ちょうどに始まるときは、前の週を含めない', () => {
      const result = summarize([record(1, READING, '2026-12-21T00:00', '2026-12-21T01:00')])

      expect(result).toStrictEqual([thisWeek(), week51(HOUR)])
    })

    it('今週より後の週の記録があっても、今週より後の週は含めない', () => {
      const result = summarize([
        record(1, READING, '2026-12-22T09:00', '2026-12-22T10:00'),
        record(2, READING, '2027-01-04T09:00', '2027-01-04T10:00'),
      ])

      expect(result).toStrictEqual([thisWeek(), week51(HOUR)])
    })

    it('記録が今週より後の週のものだけのときは、今週の1件が合計0になる', () => {
      const result = summarize([record(1, READING, '2027-01-04T09:00', '2027-01-04T10:00')])

      expect(result).toStrictEqual([thisWeek()])
    })
  })

  describe('合計（SPEC 5.6「自己学習＋読書の合計」、6「週目標の進捗」「日付をまたぐ記録」）', () => {
    it('counts_toward_goal が true のカテゴリ（自己学習・読書）の記録を週ごとに合計し、他のカテゴリは含めない', () => {
      const result = summarize([
        record(1, STUDY, '2026-12-21T09:00', '2026-12-21T11:00'),
        record(2, READING, '2026-12-22T09:00', '2026-12-22T10:00'),
        record(3, GYM, '2026-12-23T09:00', '2026-12-23T12:00'),
        record(4, SLEEP, '2026-12-24T00:00', '2026-12-24T07:00'),
        record(5, X, '2026-12-25T12:00', '2026-12-25T13:00'),
        record(6, STUDY, '2026-12-29T09:00', '2026-12-29T09:30'),
      ])

      expect(result).toStrictEqual([thisWeek(30 * MINUTE), week51(3 * HOUR)])
    })

    it('日曜から翌週の月曜にまたぐ記録は、月曜の 0:00 で分けて2つの週に計上する', () => {
      const result = summarize([record(1, READING, '2026-12-27T22:30', '2026-12-28T00:45')])

      expect(result).toStrictEqual([thisWeek(45 * MINUTE), week51(90 * MINUTE)])
    })

    it('日曜に始まり月曜 0:00 ちょうどに終わる記録は、前の週だけに全量を計上し、翌週は0になる', () => {
      const result = summarize([record(1, READING, '2026-12-27T21:00', '2026-12-28T00:00')])

      expect(result).toStrictEqual([thisWeek(), week51(3 * HOUR)])
    })

    it('1週間より長い記録は、含まれるすべての週に、各週の範囲で切り取って計上する', () => {
      // 12-13（日）23:00 〜 12-28（月）01:00
      const result = summarize([record(1, READING, '2026-12-13T23:00', '2026-12-28T01:00')])

      expect(result).toStrictEqual([
        thisWeek(HOUR),
        week51(168 * HOUR),
        week50(168 * HOUR),
        week49(HOUR),
      ])
    })

    it('オフセットが UTC（+00:00）の表記の記録も、JST の週で切り分ける', () => {
      // UTC では 12-20（日）、JST では 12-21（月）01:00 〜 03:00
      const result = summarize([
        entry(1, '2026-12-20T16:00:00+00:00', '2026-12-20T18:00:00+00:00', {
          category_id: READING.id,
        }),
      ])

      expect(result).toStrictEqual([thisWeek(), week51(2 * HOUR)])
    })

    it('アーカイブ済みの週目標の対象カテゴリの記録も合計に含める（SPEC 4.3「アーカイブ」）', () => {
      const result = summarize([
        record(1, OLD_GOAL, '2026-12-29T09:00', '2026-12-29T10:00'),
        record(2, ARCHIVED, '2026-12-29T10:00', '2026-12-29T11:00'),
      ])

      expect(result).toStrictEqual([thisWeek(HOUR)])
    })

    it('学習内容（study_topic_id）を持つ自己学習の記録も、学習内容の一覧なしで合計に含める', () => {
      const result = summarize([
        entry(1, jst('2026-12-29T09:00'), jst('2026-12-29T11:00'), {
          category_id: STUDY.id,
          study_topic_id: AI.id,
        }),
      ])

      expect(result).toStrictEqual([thisWeek(2 * HOUR)])
    })
  })

  describe('達成率（SPEC 5.6「達成率」、6「週目標の進捗」、6.1）', () => {
    it('目標は20時間で、達成率は合計 ÷ 目標時間になる', () => {
      const result = summarize([record(1, READING, '2026-12-29T09:00', '2026-12-29T14:00')])

      expect(result).toHaveLength(1)
      expect(result[0].targetMs).toBe(TARGET)
      expect(result[0].rate).toBe(0.25)
    })

    it('合計が19時間59分の週は未達成になる', () => {
      const result = summarize(twentyHours('13:59'))

      expect(result[1].totalMs).toBe(TARGET - MINUTE)
      expect(result[1].rate).toBe((TARGET - MINUTE) / TARGET)
      expect(result[1].achieved).toBe(false)
    })

    it('合計がちょうど20時間の週は達成になり、達成率は1になる', () => {
      const result = summarize(twentyHours())

      expect(result[1].totalMs).toBe(TARGET)
      expect(result[1].rate).toBe(1)
      expect(result[1].achieved).toBe(true)
    })

    it('合計が20時間を超える週は達成になり、達成率は1を超える値をそのまま返す', () => {
      const result = summarize(twentyHours('19:00'))

      expect(result[1].totalMs).toBe(25 * HOUR)
      expect(result[1].rate).toBe(1.25)
      expect(result[1].achieved).toBe(true)
    })
  })

  describe('進行中の記録と現在時刻（SPEC 6「進行中の記録」、3章「タイムゾーン」）', () => {
    it('進行中の記録は、現在時刻までを合計に含める', () => {
      const result = summarize([record(1, READING, '2026-12-31T10:30', null)])

      expect(result).toStrictEqual([thisWeek(90 * MINUTE)])
    })

    it('前の週に始まった進行中の記録は、前の週と今週に分けて計上する', () => {
      const result = summarize([record(1, READING, '2026-12-27T23:00', null)], {
        now: at('2026-12-28T02:00'),
      })

      expect(result).toStrictEqual([thisWeek(2 * HOUR), week51(HOUR)])
    })

    it('終了が現在時刻より後の記録は、現在時刻で切り取る', () => {
      const result = summarize([record(1, READING, '2026-12-31T11:00', '2026-12-31T18:00')])

      expect(result).toStrictEqual([thisWeek(HOUR)])
    })

    it('現在時刻が月曜の JST 00:30 のとき、その週を今週として先頭に置く', () => {
      // UTC ではまだ前の週の日曜（2026-12-27T15:30Z）
      const result = summarize([record(1, READING, '2026-12-22T09:00', '2026-12-22T10:00')], {
        now: at('2026-12-28T00:30'),
      })

      expect(result).toStrictEqual([thisWeek(), week51(HOUR)])
    })
  })

  describe('不整合なデータ（SPEC 7.1 の参照）', () => {
    it('記録の category_id がカテゴリの一覧にないときは、その id を含む Error になる', () => {
      const unknown: Category = { ...READING, id: UNKNOWN_ID }
      const broken = record(1, unknown, '2026-12-29T09:00', '2026-12-29T10:00')

      expect(() => summarize([broken])).toThrow(UNKNOWN_ID)
    })
  })
})
