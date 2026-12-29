/**
 * 日次集計のテスト（SPEC 5.4「集計タブ：日」、6「集計の定義」）。
 * - タイムゾーンは JST（vitest.config.ts の TZ=Asia/Tokyo。SPEC 3章、11.7「時刻への依存」）。
 * - 現在時刻は引数 `now` に固定値を渡す（実行した日時に依存しない）。
 */
import { describe, expect, it } from 'vitest'
import type { Category, TimeEntry } from '../../shared/types'
import { AI, ARCHIVED, READING, STOCK, STUDY, UNKNOWN_ID, entry } from '../test/entryFixtures'
import { summarizeDay } from './aggregate'
import type { DaySummaryInput, Segment } from './aggregate'

const category = (
  no: number,
  name: string,
  kind: Category['kind'],
  sort_order: number,
  color: string,
): Category => ({
  id: `cccccccc-0000-4000-8000-${String(no).padStart(12, '0')}`,
  name,
  color,
  kind,
  requires_topic: false,
  counts_toward_goal: false,
  is_archived: false,
  sort_order,
  created_at: '2026-10-20T00:00:00+00:00',
})

const SLEEP = category(1, '睡眠', 'neutral', 50, '#6366F1')
const X = category(2, 'X', 'waste', 90, '#DC2626')
const YOUTUBE = category(3, 'YouTube', 'waste', 105, '#B91C1C')

/** 一覧の順に依存しないことを確かめられるように、sort_order の順にしない */
const CATEGORIES = [YOUTUBE, ARCHIVED, READING, X, SLEEP, STUDY]
const TOPICS = [STOCK, AI]

const DAY = '2026-12-15'
const PREV = '2026-12-14'
const NEXT = '2026-12-16'

/** JST の日時（`YYYY-MM-DDTHH:mm`）の文字列 */
const jst = (local: string) => `${local}:00+09:00`
const at = (local: string) => new Date(jst(local))

/** 対象の日より十分後の現在時刻（過去の日の集計に使う） */
const LATER = at('2026-12-31T12:00')

const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000

/** 記録。開始・終了は JST の `YYYY-MM-DDTHH:mm` */
const record = (
  no: number,
  cat: Category,
  start: string,
  end: string | null,
  study_topic_id: string | null = null,
): TimeEntry =>
  entry(no, jst(start), end === null ? null : jst(end), { category_id: cat.id, study_topic_id })

const summarize = (entries: TimeEntry[], overrides: Partial<DaySummaryInput> = {}) =>
  summarizeDay({
    date: DAY,
    entries,
    categories: CATEGORIES,
    studyTopics: TOPICS,
    now: LATER,
    ...overrides,
  })

const kinds = (productive: number, neutral: number, waste: number, unrecorded: number) => ({
  productive,
  neutral,
  waste,
  unrecorded,
})

/** 未記録の区間 */
const gap = (start: string, end: string): Segment => ({
  start: at(start),
  end: at(end),
  entryId: null,
  category: null,
  topic: null,
  color: null,
})

/** 学習内容のない記録の区間 */
const seg = (start: string, end: string, source: TimeEntry, cat: Category): Segment => ({
  start: at(start),
  end: at(end),
  entryId: source.id,
  category: cat,
  topic: null,
  color: cat.color,
})

/** 区間の開始・終了・記録の id だけを取り出す */
const spans = (segments: Segment[]) => segments.map((s) => [s.start, s.end, s.entryId])

describe('summarizeDay', () => {
  describe('日の範囲と切り取り（SPEC 6「日の範囲」「日付をまたぐ記録」）', () => {
    it('前日から 0:00 をまたぐ記録は、当日の 0:00 以降の分だけを合計と区間に計上する', () => {
      const sleep = record(1, SLEEP, `${PREV}T23:00`, `${DAY}T07:00`)
      const result = summarize([sleep])

      expect(result.categories).toStrictEqual([{ category: SLEEP, ms: 7 * HOUR }])
      expect(result.kinds).toStrictEqual(kinds(0, 7 * HOUR, 0, 17 * HOUR))
      expect(result.segments).toStrictEqual([
        seg(`${DAY}T00:00`, `${DAY}T07:00`, sleep, SLEEP),
        gap(`${DAY}T07:00`, `${NEXT}T00:00`),
      ])
    })

    it('翌日へ 0:00 をまたぐ記録は、当日の 24:00 までの分だけを合計と区間に計上する', () => {
      const sleep = record(1, SLEEP, `${DAY}T23:00`, `${NEXT}T07:00`)
      const result = summarize([sleep])

      expect(result.categories).toStrictEqual([{ category: SLEEP, ms: HOUR }])
      expect(result.kinds).toStrictEqual(kinds(0, HOUR, 0, 23 * HOUR))
      expect(result.segments).toStrictEqual([
        gap(`${DAY}T00:00`, `${DAY}T23:00`),
        seg(`${DAY}T23:00`, `${NEXT}T00:00`, sleep, SLEEP),
      ])
    })

    it('当日全体を覆う記録は、そのカテゴリが24時間になり、未記録が0で、区間は1つになる', () => {
      const long = record(1, SLEEP, `${PREV}T22:00`, `${NEXT}T02:00`)
      const result = summarize([long])

      expect(result.categories).toStrictEqual([{ category: SLEEP, ms: 24 * HOUR }])
      expect(result.kinds).toStrictEqual(kinds(0, 24 * HOUR, 0, 0))
      expect(result.segments).toStrictEqual([seg(`${DAY}T00:00`, `${NEXT}T00:00`, long, SLEEP)])
    })

    it('前日の 24:00 ちょうどに終わる記録と、翌日の 0:00 ちょうどに始まる記録は計上しない', () => {
      const result = summarize([
        record(1, X, `${PREV}T23:00`, `${DAY}T00:00`),
        record(2, READING, `${NEXT}T00:00`, `${NEXT}T01:00`),
      ])

      expect(result.categories).toStrictEqual([])
      expect(result.kinds).toStrictEqual(kinds(0, 0, 0, 24 * HOUR))
      expect(result.segments).toStrictEqual([gap(`${DAY}T00:00`, `${NEXT}T00:00`)])
    })

    it('当日の範囲外の記録が混ざっていても、合計・内訳・区間に含めない', () => {
      const inside = record(2, READING, `${DAY}T09:00`, `${DAY}T10:00`)
      const result = summarize([
        record(1, X, '2026-12-13T09:00', '2026-12-13T10:00'),
        inside,
        record(3, STUDY, '2026-12-17T09:00', '2026-12-17T10:00', AI.id),
      ])

      expect(result.kinds).toStrictEqual(kinds(HOUR, 0, 0, 23 * HOUR))
      expect(result.categories).toStrictEqual([{ category: READING, ms: HOUR }])
      expect(result.waste).toStrictEqual([])
      expect(result.topics).toStrictEqual([])
      expect(result.segments).toStrictEqual([
        gap(`${DAY}T00:00`, `${DAY}T09:00`),
        seg(`${DAY}T09:00`, `${DAY}T10:00`, inside, READING),
        gap(`${DAY}T10:00`, `${NEXT}T00:00`),
      ])
    })

    it('オフセットが UTC（+00:00）の表記の記録も、JST の日の範囲で切り取る', () => {
      // JST では 2026-12-14 23:00 〜 2026-12-15 08:00
      const utc = entry(1, '2026-12-14T14:00:00+00:00', '2026-12-14T23:00:00+00:00', {
        category_id: SLEEP.id,
      })
      const result = summarize([utc])

      expect(result.categories).toStrictEqual([{ category: SLEEP, ms: 8 * HOUR }])
      expect(result.segments).toStrictEqual([
        seg(`${DAY}T00:00`, `${DAY}T08:00`, utc, SLEEP),
        gap(`${DAY}T08:00`, `${NEXT}T00:00`),
      ])
    })

    it('戻り値の date は、指定した日付と同じになる', () => {
      expect(summarize([]).date).toBe(DAY)
      expect(summarize([], { date: '2027-01-01' }).date).toBe('2027-01-01')
    })

    it('YYYY-MM-DD 形式でない日付と、存在しない日付は RangeError になる', () => {
      for (const date of ['', '2026-1-5', '2026/12/15', '2026-02-30']) {
        expect(() => summarize([], { date })).toThrow(RangeError)
      }
    })
  })

  describe('進行中の記録と現在時刻（SPEC 6「進行中の記録」「未記録」）', () => {
    const now = at(`${DAY}T14:30`)

    it('進行中の記録は、現在時刻までを合計と区間に計上する', () => {
      const running = record(1, READING, `${DAY}T13:00`, null)
      const result = summarize([running], { now })

      expect(result.categories).toStrictEqual([{ category: READING, ms: 90 * MINUTE }])
      expect(result.kinds).toStrictEqual(kinds(90 * MINUTE, 0, 0, 13 * HOUR))
      expect(result.segments).toStrictEqual([
        gap(`${DAY}T00:00`, `${DAY}T13:00`),
        seg(`${DAY}T13:00`, `${DAY}T14:30`, running, READING),
      ])
    })

    it('前日から進行中の記録は、今日の集計では 0:00 から現在時刻まで計上する', () => {
      const running = record(1, SLEEP, `${PREV}T23:00`, null)
      const result = summarize([running], { now })

      expect(result.kinds).toStrictEqual(kinds(0, 14 * HOUR + 30 * MINUTE, 0, 0))
      expect(result.segments).toStrictEqual([seg(`${DAY}T00:00`, `${DAY}T14:30`, running, SLEEP)])
    })

    it('前日から進行中の記録は、前日の集計では 24:00 まで計上する', () => {
      const running = record(1, SLEEP, `${PREV}T23:00`, null)
      const result = summarize([running], { date: PREV, now })

      expect(result.kinds).toStrictEqual(kinds(0, HOUR, 0, 23 * HOUR))
      expect(result.segments).toStrictEqual([
        gap(`${PREV}T00:00`, `${PREV}T23:00`),
        seg(`${PREV}T23:00`, `${DAY}T00:00`, running, SLEEP),
      ])
    })

    it('終了が現在時刻より後の記録は、今日の集計では合計と区間を現在時刻で切り取り、未記録は現在時刻までの経過時間から計算する', () => {
      const future = record(1, READING, `${DAY}T13:00`, `${DAY}T18:00`)
      const result = summarize([future], { now })

      expect(result.categories).toStrictEqual([{ category: READING, ms: 90 * MINUTE }])
      expect(result.kinds).toStrictEqual(kinds(90 * MINUTE, 0, 0, 13 * HOUR))
      expect(result.segments).toStrictEqual([
        gap(`${DAY}T00:00`, `${DAY}T13:00`),
        seg(`${DAY}T13:00`, `${DAY}T14:30`, future, READING),
      ])
    })

    it('開始が現在時刻より後の記録は、合計・内訳・区間に含めない', () => {
      const result = summarize(
        [
          record(1, X, `${DAY}T15:00`, `${DAY}T16:00`),
          record(2, STUDY, `${DAY}T17:00`, `${DAY}T18:00`, AI.id),
        ],
        { now },
      )

      expect(result.kinds).toStrictEqual(kinds(0, 0, 0, 14 * HOUR + 30 * MINUTE))
      expect(result.categories).toStrictEqual([])
      expect(result.waste).toStrictEqual([])
      expect(result.topics).toStrictEqual([])
      expect(result.segments).toStrictEqual([gap(`${DAY}T00:00`, `${DAY}T14:30`)])
    })
  })

  describe('未記録（SPEC 6「未記録」）', () => {
    const now = at(`${DAY}T14:30`)
    const recorded = [
      record(1, SLEEP, `${DAY}T00:00`, `${DAY}T07:00`),
      record(2, X, `${DAY}T12:00`, `${DAY}T12:45`),
    ]

    it('過去の日の未記録は、24時間から記録済み時間を引いた値になる', () => {
      expect(summarize(recorded).kinds.unrecorded).toBe(16 * HOUR + 15 * MINUTE)
    })

    it('今日の未記録は、0:00 から現在時刻までの経過時間から記録済み時間を引いた値になり、4分類の合計が経過時間になる', () => {
      const result = summarize(recorded, { now })

      expect(result.kinds).toStrictEqual(kinds(0, 7 * HOUR, 45 * MINUTE, 6 * HOUR + 45 * MINUTE))
      const { productive, neutral, waste, unrecorded } = result.kinds
      expect(productive + neutral + waste + unrecorded).toBe(14 * HOUR + 30 * MINUTE)
    })

    it('現在時刻が JST 00:30 のとき、その JST の日は今日として未記録が 0:30 になり、前日は24時間になる', () => {
      // UTC ではまだ前日（2026-12-14T15:30Z）
      const early = at(`${DAY}T00:30`)

      const today = summarize([], { now: early })
      const yesterday = summarize([], { date: PREV, now: early })

      expect(today.kinds).toStrictEqual(kinds(0, 0, 0, 30 * MINUTE))
      expect(today.segments).toStrictEqual([gap(`${DAY}T00:00`, `${DAY}T00:30`)])
      expect(yesterday.kinds).toStrictEqual(kinds(0, 0, 0, 24 * HOUR))
      expect(yesterday.segments).toStrictEqual([gap(`${PREV}T00:00`, `${DAY}T00:00`)])
    })

    it('記録がない過去の日は、未記録が24時間、他の分類が0、内訳が空で、区間は24時間の未記録1つになる', () => {
      expect(summarize([])).toStrictEqual({
        date: DAY,
        kinds: kinds(0, 0, 0, 24 * HOUR),
        categories: [],
        waste: [],
        topics: [],
        segments: [gap(`${DAY}T00:00`, `${NEXT}T00:00`)],
      })
    })

    it('記録がない今日は、未記録が現在時刻までの時間になり、区間は 0:00 から現在時刻までの未記録1つになる', () => {
      const result = summarize([], { now })

      expect(result.kinds).toStrictEqual(kinds(0, 0, 0, 14 * HOUR + 30 * MINUTE))
      expect(result.segments).toStrictEqual([gap(`${DAY}T00:00`, `${DAY}T14:30`)])
    })

    it('現在時刻が今日の 0:00 ちょうどのときは、すべての合計が0で、内訳と区間が空になる', () => {
      const result = summarize([record(1, SLEEP, `${PREV}T23:00`, null)], {
        now: at(`${DAY}T00:00`),
      })

      expect(result).toStrictEqual({
        date: DAY,
        kinds: kinds(0, 0, 0, 0),
        categories: [],
        waste: [],
        topics: [],
        segments: [],
      })
    })

    it('未来の日は、記録があってもすべての合計が0で、内訳と区間が空になる', () => {
      const result = summarize(
        [
          record(1, X, `${NEXT}T09:00`, `${NEXT}T10:00`),
          record(2, STUDY, `${NEXT}T10:00`, `${NEXT}T11:00`, AI.id),
        ],
        { date: NEXT, now },
      )

      expect(result).toStrictEqual({
        date: NEXT,
        kinds: kinds(0, 0, 0, 0),
        categories: [],
        waste: [],
        topics: [],
        segments: [],
      })
    })
  })

  describe('分類別とカテゴリ別の合計（SPEC 5.4「分類別の合計」、4.1、4.3）', () => {
    /** 有意義 3:00、中立 7:00、無駄 1:30 */
    const mixed = [
      record(1, X, `${DAY}T12:00`, `${DAY}T13:00`),
      record(2, STUDY, `${DAY}T09:00`, `${DAY}T11:00`, AI.id),
      record(3, SLEEP, `${DAY}T00:00`, `${DAY}T07:00`),
      record(4, READING, `${DAY}T20:00`, `${DAY}T21:00`),
      record(5, YOUTUBE, `${DAY}T22:00`, `${DAY}T22:30`),
    ]

    it('有意義・中立・無駄のそれぞれで、分類に属する記録の時間を合計する', () => {
      const result = summarize(mixed)

      expect(result.kinds.productive).toBe(3 * HOUR)
      expect(result.kinds.neutral).toBe(7 * HOUR)
      expect(result.kinds.waste).toBe(90 * MINUTE)
    })

    it('同じカテゴリの複数の記録は、1件の合計にまとめる', () => {
      const result = summarize([
        record(1, X, `${DAY}T12:00`, `${DAY}T12:20`),
        record(2, X, `${DAY}T18:00`, `${DAY}T18:25`),
      ])

      expect(result.categories).toStrictEqual([{ category: X, ms: 45 * MINUTE }])
    })

    it('過去の日では、有意義・中立・無駄・未記録の合計が24時間になる', () => {
      const result = summarize(mixed)

      expect(result.kinds).toStrictEqual(
        kinds(3 * HOUR, 7 * HOUR, 90 * MINUTE, 12 * HOUR + 30 * MINUTE),
      )
      const { productive, neutral, waste, unrecorded } = result.kinds
      expect(productive + neutral + waste + unrecorded).toBe(24 * HOUR)
    })

    it('カテゴリ別の合計は、記録の順ではなくカテゴリの sort_order の順に並び、記録がないカテゴリは含めない', () => {
      expect(summarize(mixed).categories).toStrictEqual([
        { category: STUDY, ms: 2 * HOUR },
        { category: READING, ms: HOUR },
        { category: SLEEP, ms: 7 * HOUR },
        { category: X, ms: HOUR },
        { category: YOUTUBE, ms: 30 * MINUTE },
      ])
    })

    it('アーカイブ済みのカテゴリの記録も、合計・内訳・区間に含める（SPEC 4.3「アーカイブ」）', () => {
      const old = record(1, ARCHIVED, `${DAY}T10:00`, `${DAY}T11:00`)
      const result = summarize([old])

      expect(result.kinds).toStrictEqual(kinds(0, HOUR, 0, 23 * HOUR))
      expect(result.categories).toStrictEqual([{ category: ARCHIVED, ms: HOUR }])
      expect(result.segments).toStrictEqual([
        gap(`${DAY}T00:00`, `${DAY}T10:00`),
        seg(`${DAY}T10:00`, `${DAY}T11:00`, old, ARCHIVED),
        gap(`${DAY}T11:00`, `${NEXT}T00:00`),
      ])
    })
  })

  describe('無駄時間の内訳（SPEC 5.4「無駄時間の内訳」、6「無駄時間」）', () => {
    it('無駄分類のカテゴリだけを sort_order の順にカテゴリ別で返し、合計が無駄の分類合計と一致する', () => {
      const result = summarize([
        record(1, YOUTUBE, `${DAY}T08:00`, `${DAY}T08:30`),
        record(2, READING, `${DAY}T09:00`, `${DAY}T10:00`),
        record(3, X, `${DAY}T12:00`, `${DAY}T13:00`),
        record(4, SLEEP, `${DAY}T23:00`, `${NEXT}T00:00`),
      ])

      expect(result.waste).toStrictEqual([
        { category: X, ms: HOUR },
        { category: YOUTUBE, ms: 30 * MINUTE },
      ])
      expect(result.kinds.waste).toBe(90 * MINUTE)
    })

    it('未記録は無駄時間に含めない', () => {
      const result = summarize([record(1, X, `${DAY}T12:00`, `${DAY}T13:00`)])

      expect(result.kinds).toStrictEqual(kinds(0, 0, HOUR, 23 * HOUR))
      expect(result.waste).toStrictEqual([{ category: X, ms: HOUR }])
    })

    it('無駄の記録がない日は、内訳が空で、無駄の合計が0になる', () => {
      const result = summarize([record(1, READING, `${DAY}T09:00`, `${DAY}T10:00`)])

      expect(result.waste).toStrictEqual([])
      expect(result.kinds.waste).toBe(0)
    })
  })

  describe('学習内容別の内訳（SPEC 5.4「自己学習の内訳」、4.4）', () => {
    const studies = [
      record(1, STUDY, `${DAY}T08:00`, `${DAY}T08:30`, STOCK.id),
      record(2, STUDY, `${DAY}T09:00`, `${DAY}T10:00`, AI.id),
      record(3, STUDY, `${DAY}T20:00`, `${DAY}T20:15`, STOCK.id),
    ]

    it('自己学習の記録を学習内容別に合計し、学習内容の sort_order の順に返す', () => {
      expect(summarize(studies).topics).toStrictEqual([
        { topic: AI, ms: HOUR },
        { topic: STOCK, ms: 45 * MINUTE },
      ])
    })

    it('自己学習のカテゴリ別の合計は、学習内容をまとめた1件になる', () => {
      expect(summarize(studies).categories).toStrictEqual([
        { category: STUDY, ms: HOUR + 45 * MINUTE },
      ])
    })

    it('学習内容が null の自己学習の記録は、カテゴリと分類の合計には含め、学習内容の内訳には含めない', () => {
      const result = summarize([
        record(1, STUDY, `${DAY}T08:00`, `${DAY}T09:00`),
        record(2, STUDY, `${DAY}T09:00`, `${DAY}T09:30`, AI.id),
      ])

      expect(result.categories).toStrictEqual([{ category: STUDY, ms: 90 * MINUTE }])
      expect(result.kinds.productive).toBe(90 * MINUTE)
      expect(result.topics).toStrictEqual([{ topic: AI, ms: 30 * MINUTE }])
    })

    it('学習内容が不要なカテゴリの記録に study_topic_id があっても、学習内容の内訳に含めず、区間の学習内容は null で色はカテゴリの色になる', () => {
      const reading = record(1, READING, `${DAY}T09:00`, `${DAY}T10:00`, AI.id)
      const result = summarize([reading])

      expect(result.topics).toStrictEqual([])
      expect(result.segments[1]).toStrictEqual(
        seg(`${DAY}T09:00`, `${DAY}T10:00`, reading, READING),
      )
    })
  })

  describe('帯グラフの区間（SPEC 5.4「24時間の帯グラフ」）', () => {
    it('順不同の記録を開始時刻の順に並べ、記録の前・あいだ・後の空きを未記録の区間にして、0:00 から 24:00 まで隙間なく返す', () => {
      // 表記を混ぜて、文字列の順と時刻の順を逆にする
      // 時刻は先（JST 09:00〜10:00）だが、文字列は "2026-12-15T09:..." で後になる
      const first = record(1, READING, `${DAY}T09:00`, `${DAY}T10:00`)
      // 時刻は後（JST 11:00〜12:00）だが、文字列は "2026-12-15T02:..." で先になる
      const second = entry(2, '2026-12-15T02:00:00+00:00', '2026-12-15T03:00:00+00:00', {
        category_id: X.id,
      })
      const result = summarize([second, first])

      expect(result.segments).toStrictEqual([
        gap(`${DAY}T00:00`, `${DAY}T09:00`),
        seg(`${DAY}T09:00`, `${DAY}T10:00`, first, READING),
        gap(`${DAY}T10:00`, `${DAY}T11:00`),
        seg(`${DAY}T11:00`, `${DAY}T12:00`, second, X),
        gap(`${DAY}T12:00`, `${NEXT}T00:00`),
      ])
    })

    it('端が接する記録のあいだには、未記録の区間を作らない', () => {
      const first = record(1, READING, `${DAY}T09:00`, `${DAY}T10:00`)
      const second = record(2, X, `${DAY}T10:00`, `${DAY}T11:00`)

      expect(spans(summarize([first, second]).segments)).toStrictEqual([
        [at(`${DAY}T00:00`), at(`${DAY}T09:00`), null],
        [at(`${DAY}T09:00`), at(`${DAY}T10:00`), first.id],
        [at(`${DAY}T10:00`), at(`${DAY}T11:00`), second.id],
        [at(`${DAY}T11:00`), at(`${NEXT}T00:00`), null],
      ])
    })

    it('同じカテゴリの記録が接していても、記録ごとに別の区間になる', () => {
      const first = record(1, READING, `${DAY}T09:00`, `${DAY}T10:00`)
      const second = record(2, READING, `${DAY}T10:00`, `${DAY}T11:00`)

      expect(summarize([first, second]).segments.slice(1, 3)).toStrictEqual([
        seg(`${DAY}T09:00`, `${DAY}T10:00`, first, READING),
        seg(`${DAY}T10:00`, `${DAY}T11:00`, second, READING),
      ])
    })

    it('記録の区間は、記録の id・カテゴリ・カテゴリの色を持つ', () => {
      const x = record(7, X, `${DAY}T09:00`, `${DAY}T10:00`)

      expect(summarize([x]).segments[1]).toStrictEqual({
        start: at(`${DAY}T09:00`),
        end: at(`${DAY}T10:00`),
        entryId: x.id,
        category: X,
        topic: null,
        color: '#DC2626',
      })
    })

    it('自己学習の区間は、学習内容を持ち、色が学習内容の色になる', () => {
      const study = record(1, STUDY, `${DAY}T09:00`, `${DAY}T10:00`, AI.id)

      expect(summarize([study]).segments[1]).toStrictEqual({
        start: at(`${DAY}T09:00`),
        end: at(`${DAY}T10:00`),
        entryId: study.id,
        category: STUDY,
        topic: AI,
        color: AI.color,
      })
    })

    it('学習内容が null の自己学習の区間は、色がカテゴリの色になる', () => {
      const study = record(1, STUDY, `${DAY}T09:00`, `${DAY}T10:00`)

      expect(summarize([study]).segments[1]).toStrictEqual(
        seg(`${DAY}T09:00`, `${DAY}T10:00`, study, STUDY),
      )
    })

    it('未記録の区間は、id・カテゴリ・学習内容・色がすべて null になる', () => {
      const result = summarize([record(1, X, `${DAY}T09:00`, `${DAY}T10:00`)])
      const empty = { entryId: null, category: null, topic: null, color: null }

      expect(result.segments).toHaveLength(3)
      expect(result.segments[0]).toMatchObject(empty)
      expect(result.segments[2]).toMatchObject(empty)
    })

    it('今日の区間は現在時刻で終わり、現在時刻より後の未記録の区間を作らない', () => {
      const x = record(1, X, `${DAY}T09:00`, `${DAY}T10:00`)
      const result = summarize([x], { now: at(`${DAY}T14:30`) })

      expect(result.segments).toStrictEqual([
        gap(`${DAY}T00:00`, `${DAY}T09:00`),
        seg(`${DAY}T09:00`, `${DAY}T10:00`, x, X),
        gap(`${DAY}T10:00`, `${DAY}T14:30`),
      ])
    })
  })

  describe('不整合なデータ（SPEC 7.1 の参照）', () => {
    // 原因がわかるように、エラーのメッセージには見つからない id を含める
    const unknown: Category = { ...READING, id: UNKNOWN_ID }

    it('対象の日の記録の category_id がカテゴリの一覧にないときは Error になる', () => {
      const broken = record(1, unknown, `${DAY}T09:00`, `${DAY}T10:00`)

      expect(() => summarize([broken])).toThrow(UNKNOWN_ID)
    })

    it('対象の日の自己学習の記録の study_topic_id が学習内容の一覧にないときは Error になる', () => {
      const broken = record(1, STUDY, `${DAY}T09:00`, `${DAY}T10:00`, UNKNOWN_ID)

      expect(() => summarize([broken])).toThrow(UNKNOWN_ID)
    })

    it('対象の日の範囲外の記録は、category_id が一覧になくても Error にならない', () => {
      const result = summarize([record(1, unknown, `${PREV}T09:00`, `${PREV}T10:00`)])

      expect(result.kinds).toStrictEqual(kinds(0, 0, 0, 24 * HOUR))
    })
  })
})
