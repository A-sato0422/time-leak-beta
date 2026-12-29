/**
 * 週次集計のテスト（SPEC 5.5「集計タブ：週」、6「集計の定義」）。
 * - タイムゾーンは JST（vitest.config.ts の TZ=Asia/Tokyo。SPEC 3章、11.7「時刻への依存」）。
 * - 現在時刻は引数 `now` に固定値を渡す（実行した日時に依存しない）。
 */
import { describe, expect, it } from 'vitest'
import type { Category, StudyTopic, TimeEntry } from '../../shared/types'
import { AI, ARCHIVED, READING, STOCK, STUDY, UNKNOWN_ID, entry } from '../test/entryFixtures'
import { summarizeWeek } from './aggregate'
import type { StackItem, WeekSummary, WeekSummaryInput } from './aggregate'

const category = (
  no: number,
  name: string,
  kind: Category['kind'],
  sort_order: number,
  color: string,
  overrides: Partial<Category> = {},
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
  ...overrides,
})

const GYM = category(4, 'ジム', 'productive', 30, '#059669')
const SLEEP = category(1, '睡眠', 'neutral', 50, '#6366F1')
const X = category(2, 'X', 'waste', 90, '#DC2626')
const YOUTUBE = category(3, 'YouTube', 'waste', 105, '#B91C1C')
/** アーカイブ済みの週目標の対象カテゴリ */
const OLD_GOAL = category(5, '以前の勉強', 'productive', 15, '#0EA5E9', {
  counts_toward_goal: true,
  is_archived: true,
})

/** 一覧の順に依存しないことを確かめられるように、sort_order の順にしない */
const CATEGORIES = [YOUTUBE, ARCHIVED, READING, X, GYM, OLD_GOAL, SLEEP, STUDY]
const TOPICS = [STOCK, AI]

/** 対象の週（2026-12-14 は月曜） */
const MON = '2026-12-14'
const TUE = '2026-12-15'
const WED = '2026-12-16'
const THU = '2026-12-17'
const FRI = '2026-12-18'
const SAT = '2026-12-19'
const SUN = '2026-12-20'
const NEXT_MON = '2026-12-21'
const PREV_MON = '2026-12-07'
const PREV_SUN = '2026-12-13'
const WEEK = [MON, TUE, WED, THU, FRI, SAT, SUN]

/** JST の日時（`YYYY-MM-DDTHH:mm`）の文字列 */
const jst = (local: string) => `${local}:00+09:00`
const at = (local: string) => new Date(jst(local))

/** 対象の週より十分後の現在時刻（過去の週の集計に使う） */
const LATER = at('2027-02-01T12:00')

const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000
const TARGET = 20 * HOUR

/** 記録。開始・終了は JST の `YYYY-MM-DDTHH:mm` */
const record = (
  no: number,
  cat: Category,
  start: string,
  end: string | null,
  study_topic_id: string | null = null,
): TimeEntry =>
  entry(no, jst(start), end === null ? null : jst(end), { category_id: cat.id, study_topic_id })

const summarize = (entries: TimeEntry[], overrides: Partial<WeekSummaryInput> = {}) =>
  summarizeWeek({
    date: MON,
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

const stack = (cat: Category, ms: number, topic: StudyTopic | null = null): StackItem => ({
  category: cat,
  topic,
  color: topic ? topic.color : cat.color,
  ms,
})

const stacksOf = (result: WeekSummary) => result.days.map((day) => day.stacks)

/** 月曜から日曜の順の積み上げ。指定しない後ろの曜日は空 */
const week = (...days: StackItem[][]) => WEEK.map((_, i) => days[i] ?? [])

/** 週の月曜から木曜に5時間ずつの自己学習。最後の日の終了時刻だけを変えられる */
const twentyHours = (lastEnd = '14:00') =>
  [MON, TUE, WED, THU].map((day, i) =>
    record(i + 1, STUDY, `${day}T09:00`, `${day}T${i === 3 ? lastEnd : '14:00'}`, AI.id),
  )

describe('summarizeWeek', () => {
  describe('週の範囲（SPEC 6「週の範囲」「日付をまたぐ記録」）', () => {
    it('days は月曜から日曜の7件を日付順に返し、monday はその週の月曜日になる', () => {
      const result = summarize([])

      expect(result.monday).toBe(MON)
      expect(result.days.map((day) => day.date)).toStrictEqual(WEEK)
    })

    it('date に週内のどの曜日（月曜・水曜・日曜）を指定しても、同じ週の結果になる', () => {
      const entries = [
        record(1, X, `${MON}T09:00`, `${MON}T10:00`),
        record(2, READING, `${SUN}T09:00`, `${SUN}T11:00`),
      ]
      const expected = summarize(entries, { date: MON })

      expect(expected.monday).toBe(MON)
      expect(expected.kinds).toStrictEqual(kinds(2 * HOUR, 0, HOUR, 165 * HOUR))
      expect(summarize(entries, { date: WED })).toStrictEqual(expected)
      expect(summarize(entries, { date: SUN })).toStrictEqual(expected)
    })

    it('年をまたぐ週は、12月の月曜から1月の日曜までを1週間として集計する', () => {
      const result = summarize(
        [
          record(1, READING, '2026-12-28T09:00', '2026-12-28T10:00'),
          record(2, X, '2027-01-03T09:00', '2027-01-03T11:00'),
        ],
        { date: '2027-01-01' },
      )

      expect(result.monday).toBe('2026-12-28')
      expect(result.days.map((day) => day.date)).toStrictEqual([
        '2026-12-28',
        '2026-12-29',
        '2026-12-30',
        '2026-12-31',
        '2027-01-01',
        '2027-01-02',
        '2027-01-03',
      ])
      expect(stacksOf(result)).toStrictEqual(
        week([stack(READING, HOUR)], [], [], [], [], [], [stack(X, 2 * HOUR)]),
      )
      expect(result.kinds).toStrictEqual(kinds(HOUR, 0, 2 * HOUR, 165 * HOUR))
    })

    it('日曜から翌週の月曜にまたぐ記録は、この週には日曜の 24:00 までを計上し、翌週には月曜の 0:00 以降を計上する', () => {
      const entries = [record(1, SLEEP, `${SUN}T23:00`, `${NEXT_MON}T07:00`)]
      const current = summarize(entries)
      const next = summarize(entries, { date: NEXT_MON })

      expect(current.categories).toStrictEqual([{ category: SLEEP, ms: HOUR }])
      expect(stacksOf(current)).toStrictEqual(week([], [], [], [], [], [], [stack(SLEEP, HOUR)]))
      expect(next.categories).toStrictEqual([{ category: SLEEP, ms: 7 * HOUR }])
      expect(stacksOf(next)).toStrictEqual(week([stack(SLEEP, 7 * HOUR)]))
    })

    it('週内で 0:00 をまたぐ記録は、各曜日の積み上げに分けて計上し、週の合計は記録の長さと一致する', () => {
      const result = summarize([record(1, SLEEP, `${TUE}T23:00`, `${THU}T07:00`)])

      expect(stacksOf(result)).toStrictEqual(
        week([], [stack(SLEEP, HOUR)], [stack(SLEEP, 24 * HOUR)], [stack(SLEEP, 7 * HOUR)]),
      )
      expect(result.categories).toStrictEqual([{ category: SLEEP, ms: 32 * HOUR }])
      expect(result.kinds).toStrictEqual(kinds(0, 32 * HOUR, 0, 136 * HOUR))
    })

    it('前週の日曜 24:00 ちょうどに終わる記録と、翌週の月曜 0:00 ちょうどに始まる記録は、この週の合計に含めない', () => {
      const result = summarize([
        record(1, X, `${PREV_SUN}T23:00`, `${MON}T00:00`),
        record(2, READING, `${NEXT_MON}T00:00`, `${NEXT_MON}T01:00`),
      ])

      expect(result.kinds).toStrictEqual(kinds(0, 0, 0, 168 * HOUR))
      expect(result.categories).toStrictEqual([])
      expect(result.goal.totalMs).toBe(0)
      expect(stacksOf(result)).toStrictEqual(week())
    })

    it('オフセットが UTC（+00:00）の表記の記録も、JST の週と曜日で切り取る', () => {
      const result = summarize([
        // JST では 12-13（日）23:00 〜 12-14（月）08:00
        entry(1, '2026-12-13T14:00:00+00:00', '2026-12-13T23:00:00+00:00', {
          category_id: SLEEP.id,
        }),
        // JST では 12-16（水）00:00 〜 01:00（UTC ではまだ火曜）
        entry(2, '2026-12-15T15:00:00+00:00', '2026-12-15T16:00:00+00:00', {
          category_id: X.id,
        }),
      ])

      expect(stacksOf(result)).toStrictEqual(week([stack(SLEEP, 8 * HOUR)], [], [stack(X, HOUR)]))
      expect(result.kinds).toStrictEqual(kinds(0, 8 * HOUR, HOUR, 159 * HOUR))
    })

    it('YYYY-MM-DD 形式でない日付と、存在しない日付は RangeError になる', () => {
      for (const date of ['', '2026-1-5', '2026/12/14', '2026-02-30']) {
        expect(() => summarize([], { date })).toThrow(RangeError)
      }
    })
  })

  describe('進行中の記録と現在時刻（SPEC 6「進行中の記録」「未記録」）', () => {
    const now = at(`${WED}T14:30`)
    /** 月曜 0:00 から `now` まで */
    const elapsed = 62 * HOUR + 30 * MINUTE

    it('進行中の記録は、現在時刻までを曜日の積み上げ・週の合計・目標進捗に計上する', () => {
      const result = summarize([record(1, READING, `${TUE}T23:00`, null)], { now })
      const total = 15 * HOUR + 30 * MINUTE

      expect(stacksOf(result)).toStrictEqual(
        week([], [stack(READING, HOUR)], [stack(READING, 14 * HOUR + 30 * MINUTE)]),
      )
      expect(result.categories).toStrictEqual([{ category: READING, ms: total }])
      expect(result.kinds).toStrictEqual(kinds(total, 0, 0, elapsed - total))
      expect(result.goal.totalMs).toBe(total)
      expect(result.goal.rate).toBe(total / TARGET)
    })

    it('終了が現在時刻より後の記録は、現在時刻で切り取って計上する', () => {
      const result = summarize([record(1, READING, `${WED}T13:00`, `${WED}T18:00`)], { now })

      expect(stacksOf(result)).toStrictEqual(week([], [], [stack(READING, 90 * MINUTE)]))
      expect(result.categories).toStrictEqual([{ category: READING, ms: 90 * MINUTE }])
      expect(result.goal.totalMs).toBe(90 * MINUTE)
    })

    it('今週の未記録は、月曜 0:00 から現在時刻までの経過時間から記録済み時間を引いた値になる', () => {
      const result = summarize(
        [
          record(1, SLEEP, `${MON}T00:00`, `${MON}T07:00`),
          record(2, X, `${TUE}T12:00`, `${TUE}T12:45`),
        ],
        { now },
      )

      expect(result.kinds).toStrictEqual(kinds(0, 7 * HOUR, 45 * MINUTE, 54 * HOUR + 45 * MINUTE))
    })

    it('過去の週の未記録は、168時間から記録済み時間を引いた値になる', () => {
      const result = summarize([
        record(1, SLEEP, `${MON}T00:00`, `${MON}T07:00`),
        record(2, X, `${SUN}T12:00`, `${SUN}T12:45`),
      ])

      expect(result.kinds.unrecorded).toBe(160 * HOUR + 15 * MINUTE)
    })

    it('現在時刻より後の曜日は、積み上げが空になる', () => {
      const result = summarize(
        [
          record(1, READING, `${MON}T09:00`, `${MON}T10:00`),
          record(2, X, `${THU}T09:00`, `${THU}T10:00`),
          record(3, STUDY, `${SUN}T09:00`, `${SUN}T10:00`, AI.id),
        ],
        { now },
      )

      expect(stacksOf(result)).toStrictEqual(week([stack(READING, HOUR)]))
      expect(result.kinds).toStrictEqual(kinds(HOUR, 0, 0, elapsed - HOUR))
    })

    it('未来の週は、分類の合計がすべて0で、内訳と7日分の積み上げが空になり、目標の合計は0、前週比は0から前週の無駄時間を引いた値になる', () => {
      const result = summarize(
        [
          // 前週（今週）の無駄
          record(1, X, `${MON}T12:00`, `${MON}T13:00`),
          record(2, X, `${NEXT_MON}T09:00`, `${NEXT_MON}T10:00`),
          record(3, STUDY, `${NEXT_MON}T10:00`, `${NEXT_MON}T11:00`, AI.id),
        ],
        { date: NEXT_MON, now },
      )

      expect(result.kinds).toStrictEqual(kinds(0, 0, 0, 0))
      expect(result.categories).toStrictEqual([])
      expect(result.waste).toStrictEqual([])
      expect(result.topics).toStrictEqual([])
      expect(stacksOf(result)).toStrictEqual(week())
      expect(result.goal.totalMs).toBe(0)
      expect(result.wasteDiffMs).toBe(-HOUR)
    })

    it('現在時刻が月曜の JST 00:30 のとき、その週を今週として未記録が 0:30 になる', () => {
      // UTC ではまだ前の週の日曜（2026-12-13T15:30Z）
      const result = summarize([], { now: at(`${MON}T00:30`) })

      expect(result.monday).toBe(MON)
      expect(result.kinds).toStrictEqual(kinds(0, 0, 0, 30 * MINUTE))
    })
  })

  describe('曜日別の積み上げ（SPEC 5.5「曜日別の積み上げ棒グラフ」、4.3）', () => {
    it('その日の記録をカテゴリごとに合計し、カテゴリの sort_order の順に、カテゴリの色を付けて返す', () => {
      const result = summarize([
        record(1, X, `${MON}T08:00`, `${MON}T08:20`),
        record(2, SLEEP, `${MON}T00:00`, `${MON}T07:00`),
        record(3, READING, `${MON}T09:00`, `${MON}T10:00`),
        record(4, X, `${MON}T12:00`, `${MON}T12:25`),
      ])

      expect(result.days[0]).toStrictEqual({
        date: MON,
        stacks: [
          { category: READING, topic: null, color: READING.color, ms: HOUR },
          { category: SLEEP, topic: null, color: SLEEP.color, ms: 7 * HOUR },
          { category: X, topic: null, color: X.color, ms: 45 * MINUTE },
        ],
      })
    })

    it('自己学習は学習内容ごとに別の段にし、学習内容の sort_order の順に、学習内容の色を付けて返す', () => {
      const result = summarize([
        record(1, STUDY, `${MON}T08:00`, `${MON}T08:30`, STOCK.id),
        record(2, STUDY, `${MON}T09:00`, `${MON}T10:00`, AI.id),
        record(3, STUDY, `${MON}T20:00`, `${MON}T20:15`, STOCK.id),
      ])

      expect(result.days[0].stacks).toStrictEqual([
        { category: STUDY, topic: AI, color: AI.color, ms: HOUR },
        { category: STUDY, topic: STOCK, color: STOCK.color, ms: 45 * MINUTE },
      ])
    })

    it('学習内容が null の自己学習の記録は、カテゴリの色の段にして、学習内容のある段の後に置く', () => {
      const result = summarize([
        record(1, STUDY, `${MON}T08:00`, `${MON}T09:00`),
        record(2, STUDY, `${MON}T09:00`, `${MON}T09:30`, STOCK.id),
        record(3, READING, `${MON}T10:00`, `${MON}T11:00`),
      ])

      expect(result.days[0].stacks).toStrictEqual([
        stack(STUDY, 30 * MINUTE, STOCK),
        { category: STUDY, topic: null, color: STUDY.color, ms: HOUR },
        stack(READING, HOUR),
      ])
    })

    it('学習内容が不要なカテゴリの記録に study_topic_id があっても、学習内容のない1つの段にまとめる', () => {
      const result = summarize([
        record(1, READING, `${MON}T09:00`, `${MON}T10:00`, AI.id),
        record(2, READING, `${MON}T10:00`, `${MON}T11:00`, STOCK.id),
        record(3, READING, `${MON}T11:00`, `${MON}T12:00`),
      ])

      expect(result.days[0].stacks).toStrictEqual([stack(READING, 3 * HOUR)])
      expect(result.topics).toStrictEqual([])
    })

    it('記録がない曜日は、積み上げが空になる（未記録の段は作らない）', () => {
      const result = summarize([record(1, READING, `${WED}T09:00`, `${WED}T10:00`)])

      expect(stacksOf(result)).toStrictEqual(week([], [], [stack(READING, HOUR)]))
    })

    it('アーカイブ済みのカテゴリの記録も、積み上げに含める', () => {
      const result = summarize([record(1, ARCHIVED, `${MON}T09:00`, `${MON}T10:00`)])

      expect(result.days[0].stacks).toStrictEqual([stack(ARCHIVED, HOUR)])
    })
  })

  describe('週全体の内訳（SPEC 5.5「分類別の合計」「無駄時間の内訳」「自己学習の内訳」）', () => {
    /** 有意義 4:00、中立 7:00、無駄 2:00 */
    const mixed = [
      record(1, X, `${MON}T12:00`, `${MON}T13:00`),
      record(2, STUDY, `${TUE}T09:00`, `${TUE}T11:00`, STOCK.id),
      record(3, SLEEP, `${WED}T00:00`, `${WED}T07:00`),
      record(4, STUDY, `${THU}T09:00`, `${THU}T10:00`, AI.id),
      record(5, READING, `${FRI}T20:00`, `${FRI}T21:00`),
      record(6, YOUTUBE, `${SAT}T22:00`, `${SAT}T22:30`),
      record(7, X, `${SUN}T12:00`, `${SUN}T12:30`),
    ]

    it('有意義・中立・無駄を複数の曜日にわたって合計し、未記録との4つの合計が過去の週では168時間になる', () => {
      const result = summarize(mixed)

      expect(result.kinds).toStrictEqual(kinds(4 * HOUR, 7 * HOUR, 2 * HOUR, 155 * HOUR))
      const { productive, neutral, waste, unrecorded } = result.kinds
      expect(productive + neutral + waste + unrecorded).toBe(168 * HOUR)
    })

    it('カテゴリ別の合計は、複数の曜日の記録を1件にまとめて sort_order の順に返し、記録がないカテゴリは含めない', () => {
      expect(summarize(mixed).categories).toStrictEqual([
        { category: STUDY, ms: 3 * HOUR },
        { category: READING, ms: HOUR },
        { category: SLEEP, ms: 7 * HOUR },
        { category: X, ms: 90 * MINUTE },
        { category: YOUTUBE, ms: 30 * MINUTE },
      ])
    })

    it('無駄時間の内訳は、無駄分類のカテゴリだけをカテゴリ別に返し、合計が無駄の分類合計と一致する', () => {
      const result = summarize(mixed)

      expect(result.waste).toStrictEqual([
        { category: X, ms: 90 * MINUTE },
        { category: YOUTUBE, ms: 30 * MINUTE },
      ])
      expect(result.kinds.waste).toBe(2 * HOUR)
    })

    it('学習内容の内訳は、複数の曜日の自己学習を学習内容別に合計し、sort_order の順に返す', () => {
      const result = summarize([
        ...mixed,
        record(8, STUDY, `${SUN}T09:00`, `${SUN}T09:15`, STOCK.id),
      ])

      expect(result.topics).toStrictEqual([
        { topic: AI, ms: HOUR },
        { topic: STOCK, ms: 2 * HOUR + 15 * MINUTE },
      ])
    })

    it('記録がない過去の週は、未記録が168時間、他の分類が0、内訳と7日分の積み上げが空になり、目標の合計と達成率は0で未達成、前週比は0になる', () => {
      const result = summarize([])

      expect(result.kinds).toStrictEqual(kinds(0, 0, 0, 168 * HOUR))
      expect(result.categories).toStrictEqual([])
      expect(result.waste).toStrictEqual([])
      expect(result.topics).toStrictEqual([])
      expect(stacksOf(result)).toStrictEqual(week())
      expect(result.goal.totalMs).toBe(0)
      expect(result.goal.rate).toBe(0)
      expect(result.goal.achieved).toBe(false)
      expect(result.wasteDiffMs).toBe(0)
    })
  })

  describe('目標進捗（SPEC 5.5「目標進捗カード」、6「週目標の進捗」、6.1）', () => {
    it('合計は counts_toward_goal が true のカテゴリ（自己学習・読書）だけを足し、他の有意義なカテゴリは含めない', () => {
      const result = summarize([
        record(1, STUDY, `${MON}T09:00`, `${MON}T11:00`, AI.id),
        record(2, READING, `${TUE}T09:00`, `${TUE}T10:00`),
        record(3, GYM, `${WED}T09:00`, `${WED}T12:00`),
        record(4, SLEEP, `${THU}T00:00`, `${THU}T07:00`),
      ])

      expect(result.goal.totalMs).toBe(3 * HOUR)
      expect(result.kinds.productive).toBe(6 * HOUR)
    })

    it('目標は20時間で、達成率は合計 ÷ 目標時間になる', () => {
      const result = summarize([record(1, READING, `${MON}T09:00`, `${MON}T14:00`)])

      expect(result.goal.targetMs).toBe(TARGET)
      expect(result.goal.rate).toBe(0.25)
    })

    it('合計が19時間59分のときは未達成になる', () => {
      const { goal } = summarize(twentyHours('13:59'))

      expect(goal.totalMs).toBe(TARGET - MINUTE)
      expect(goal.rate).toBe((TARGET - MINUTE) / TARGET)
      expect(goal.achieved).toBe(false)
    })

    it('合計がちょうど20時間のときは達成になり、達成率は1になる', () => {
      const { goal } = summarize(twentyHours())

      expect(goal.totalMs).toBe(TARGET)
      expect(goal.rate).toBe(1)
      expect(goal.achieved).toBe(true)
    })

    it('合計が20時間を超えるときは達成になり、達成率は1を超える値をそのまま返す', () => {
      const { goal } = summarize(twentyHours('19:00'))

      expect(goal.totalMs).toBe(25 * HOUR)
      expect(goal.rate).toBe(1.25)
      expect(goal.achieved).toBe(true)
    })

    it('内訳は対象カテゴリごとの合計を sort_order の順に返し、自己学習は学習内容をまとめた1件になる', () => {
      const { goal } = summarize([
        record(1, READING, `${MON}T09:00`, `${MON}T10:00`),
        record(2, STUDY, `${TUE}T09:00`, `${TUE}T10:00`, STOCK.id),
        record(3, STUDY, `${WED}T09:00`, `${WED}T11:00`, AI.id),
        record(4, GYM, `${THU}T09:00`, `${THU}T10:00`),
      ])

      expect(goal.categories).toStrictEqual([
        { category: STUDY, ms: 3 * HOUR },
        { category: READING, ms: HOUR },
      ])
    })

    it('内訳には、記録がない対象カテゴリも0として含める', () => {
      expect(summarize([]).goal.categories).toStrictEqual([
        { category: STUDY, ms: 0 },
        { category: READING, ms: 0 },
      ])
    })

    it('アーカイブ済みの対象カテゴリは、記録があれば合計と内訳に含め、なければ内訳に含めない', () => {
      const withRecord = summarize([record(1, OLD_GOAL, `${MON}T09:00`, `${MON}T10:00`)])
      const without = summarize([record(1, READING, `${MON}T09:00`, `${MON}T10:00`)])

      expect(withRecord.goal.totalMs).toBe(HOUR)
      expect(withRecord.goal.categories).toStrictEqual([
        { category: STUDY, ms: 0 },
        { category: OLD_GOAL, ms: HOUR },
        { category: READING, ms: 0 },
      ])
      expect(without.goal.categories).toStrictEqual([
        { category: STUDY, ms: 0 },
        { category: READING, ms: HOUR },
      ])
    })

    it('前週の対象カテゴリの記録は、この週の目標進捗に含めない', () => {
      const { goal } = summarize([
        record(1, STUDY, `${PREV_MON}T09:00`, `${PREV_MON}T12:00`, AI.id),
        record(2, OLD_GOAL, `${PREV_SUN}T09:00`, `${PREV_SUN}T10:00`),
        record(3, READING, `${MON}T09:00`, `${MON}T10:00`),
      ])

      expect(goal.totalMs).toBe(HOUR)
      expect(goal.categories).toStrictEqual([
        { category: STUDY, ms: 0 },
        { category: READING, ms: HOUR },
      ])
    })
  })

  describe('前週比（SPEC 5.5、6「前週比」「無駄時間」）', () => {
    /** 前週の無駄 2:00 */
    const previous = record(1, X, `${PREV_MON}T12:00`, `${PREV_MON}T14:00`)

    it('無駄時間が前週より増えたときは、差が正の値になる', () => {
      const result = summarize([previous, record(2, YOUTUBE, `${MON}T12:00`, `${MON}T15:00`)])

      expect(result.wasteDiffMs).toBe(HOUR)
    })

    it('無駄時間が前週より減ったときは、差が負の値になる', () => {
      const result = summarize([previous, record(2, X, `${MON}T12:00`, `${MON}T12:30`)])

      expect(result.wasteDiffMs).toBe(-90 * MINUTE)
    })

    it('無駄時間が前週と同じときは、差が0になる', () => {
      const result = summarize([previous, record(2, YOUTUBE, `${SUN}T12:00`, `${SUN}T14:00`)])

      expect(result.wasteDiffMs).toBe(0)
    })

    it('前週の記録がないときは、差がこの週の無駄時間合計になる', () => {
      const result = summarize([
        record(1, X, `${MON}T12:00`, `${MON}T13:00`),
        record(2, YOUTUBE, `${TUE}T12:00`, `${TUE}T12:30`),
      ])

      expect(result.wasteDiffMs).toBe(90 * MINUTE)
    })

    it('差には無駄分類の記録だけを使い、他の分類と未記録は含めない', () => {
      const result = summarize([
        previous,
        record(2, SLEEP, `${PREV_MON}T00:00`, `${PREV_MON}T07:00`),
        record(3, X, `${MON}T12:00`, `${MON}T15:00`),
        record(4, READING, `${MON}T15:00`, `${MON}T20:00`),
      ])

      expect(result.wasteDiffMs).toBe(HOUR)
    })

    it('前週の日曜からこの週の月曜にまたぐ無駄の記録は、0:00 の前後を前週とこの週に分けて差を計算する', () => {
      // 前週 1:00、この週 3:00
      const result = summarize([record(1, X, `${PREV_SUN}T23:00`, `${MON}T03:00`)])

      expect(result.kinds.waste).toBe(3 * HOUR)
      expect(result.wasteDiffMs).toBe(2 * HOUR)
    })

    it('日曜 23:00 開始の進行中の無駄の記録は、現在時刻が月曜 00:30 のとき、この週が 0:30、前週が 1:00 で、差が -0:30 になる', () => {
      const result = summarize([record(1, X, `${PREV_SUN}T23:00`, null)], {
        now: at(`${MON}T00:30`),
      })

      expect(result.kinds.waste).toBe(30 * MINUTE)
      expect(result.wasteDiffMs).toBe(-30 * MINUTE)
    })

    it('2週間前の記録は差に含めず、2週間前から前週にまたぐ記録は前週の月曜 0:00 以降だけを数える', () => {
      const result = summarize([
        record(1, X, '2026-12-01T12:00', '2026-12-01T17:00'),
        // 前週に入るのは 1:00
        record(2, X, '2026-12-06T21:00', `${PREV_MON}T01:00`),
      ])

      expect(result.wasteDiffMs).toBe(-HOUR)
    })

    it('今週の途中でも、前週の1週間全体の無駄時間との差を返す', () => {
      const result = summarize(
        [
          previous,
          // 現在の曜日・時刻より後の前週の記録
          record(2, X, `${PREV_SUN}T12:00`, `${PREV_SUN}T13:00`),
          record(3, X, `${MON}T12:00`, `${MON}T13:00`),
        ],
        { now: at(`${TUE}T09:00`) },
      )

      expect(result.wasteDiffMs).toBe(-2 * HOUR)
    })

    it('前週比は、前週の記録を合計・内訳・積み上げに含めずに計算する', () => {
      const result = summarize([
        previous,
        record(2, STUDY, `${PREV_SUN}T09:00`, `${PREV_SUN}T10:00`, AI.id),
      ])

      expect(result.wasteDiffMs).toBe(-2 * HOUR)
      expect(result.kinds).toStrictEqual(kinds(0, 0, 0, 168 * HOUR))
      expect(result.categories).toStrictEqual([])
      expect(result.waste).toStrictEqual([])
      expect(result.topics).toStrictEqual([])
      expect(stacksOf(result)).toStrictEqual(week())
    })
  })

  describe('不整合なデータ（SPEC 7.1 の参照）', () => {
    // 原因がわかるように、エラーのメッセージには見つからない id を含める
    const unknown: Category = { ...READING, id: UNKNOWN_ID }

    it('この週の記録の category_id がカテゴリの一覧にないときは、その id を含む Error になる', () => {
      const broken = record(1, unknown, `${MON}T09:00`, `${MON}T10:00`)

      expect(() => summarize([broken])).toThrow(UNKNOWN_ID)
    })

    it('前週の記録の category_id がカテゴリの一覧にないときは、その id を含む Error になる', () => {
      const broken = record(1, unknown, `${PREV_MON}T09:00`, `${PREV_MON}T10:00`)

      expect(() => summarize([broken])).toThrow(UNKNOWN_ID)
    })

    it('この週の自己学習の記録の study_topic_id が学習内容の一覧にないときは、その id を含む Error になる', () => {
      const broken = record(1, STUDY, `${MON}T09:00`, `${MON}T10:00`, UNKNOWN_ID)

      expect(() => summarize([broken])).toThrow(UNKNOWN_ID)
    })

    it('前週の自己学習の記録の study_topic_id が学習内容の一覧にないときは、その id を含む Error になる', () => {
      const broken = record(1, STUDY, `${PREV_MON}T09:00`, `${PREV_MON}T10:00`, UNKNOWN_ID)

      expect(() => summarize([broken])).toThrow(UNKNOWN_ID)
    })

    it('この週と前週の範囲外の記録は、category_id が一覧になくても Error にならない', () => {
      const result = summarize([
        record(1, unknown, '2026-12-06T09:00', `${PREV_MON}T00:00`),
        record(2, unknown, `${NEXT_MON}T00:00`, `${NEXT_MON}T10:00`),
      ])

      expect(result.kinds).toStrictEqual(kinds(0, 0, 0, 168 * HOUR))
      expect(result.wasteDiffMs).toBe(0)
    })
  })
})
