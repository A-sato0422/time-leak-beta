/**
 * 集計（SPEC 6「集計の定義」）。入力と出力だけを持つ純粋関数。
 * 時間の長さはすべてミリ秒。表示は `formatDuration`（`./date`）で行う。
 */
import type { Category, Kind, StudyTopic, TimeEntry } from '../../shared/types'
import { WEEKLY_GOAL_HOURS } from '../constants/goals'
import { clipEntry, formatLocalDate, getDayRange, getMonday, getWeekRange } from './date'
import type { Period } from './date'

/** 分類別の合計と未記録（SPEC 5.4「分類別の合計」、5.5） */
export type KindTotals = Record<Kind | 'unrecorded', number>

/** カテゴリ別の合計 */
export type CategoryTotal = {
  category: Category
  ms: number
}

/** 学習内容別の合計（SPEC 4.4） */
export type TopicTotal = {
  topic: StudyTopic
  ms: number
}

/** 対象期間の内訳。日・週の集計で共通に使う */
export type Breakdown = {
  kinds: KindTotals
  /** 時間が 0 より大きいカテゴリ。`sort_order` の昇順 */
  categories: CategoryTotal[]
  /** `categories` のうち分類が `waste` のもの（SPEC 6「無駄時間」） */
  waste: CategoryTotal[]
  /** 時間が 0 より大きい学習内容。`sort_order` の昇順 */
  topics: TopicTotal[]
}

/** 帯グラフの区間（SPEC 5.4「24時間の帯グラフ」） */
export type Segment = Period &
  (
    | {
        /** 記録の id */
        entryId: string
        category: Category
        /** `requires_topic` のカテゴリで学習内容があるときのみ。それ以外は null */
        topic: StudyTopic | null
        /** 塗る色。学習内容があればその色、なければカテゴリの色 */
        color: string
      }
    | {
        /** 未記録の区間はすべて null（グレーは表示側で決める） */
        entryId: null
        category: null
        topic: null
        color: null
      }
  )

/** 1日分の集計結果 */
export type DaySummary = Breakdown & {
  /** `YYYY-MM-DD` */
  date: string
  /**
   * 0:00 から「翌 0:00 と現在時刻の早いほう」までを、時系列で隙間なく並べた区間。
   * 未来の時間は含まない
   */
  segments: Segment[]
}

export type DaySummaryInput = {
  /** `YYYY-MM-DD` */
  date: string
  /** 対象の日と重ならない記録が含まれていてもよい。順序は問わない */
  entries: TimeEntry[]
  /** アーカイブ済みも含むすべてのカテゴリ */
  categories: Category[]
  studyTopics: StudyTopic[]
  now: Date
}

/** 対象期間で切り取り、カテゴリと学習内容を解決した記録 */
type ResolvedRecord = Period & {
  entryId: string
  category: Category
  /** `requires_topic` のカテゴリで学習内容があるときのみ。それ以外は null */
  topic: StudyTopic | null
}

type AggregateSource = {
  entries: TimeEntry[]
  categories: Category[]
  studyTopics: StudyTopic[]
  now: Date
}

function findById<T extends { id: string }>(items: T[], id: string, label: string): T {
  const item = items.find((candidate) => candidate.id === id)
  if (!item) throw new Error(`${label}が一覧にありません: ${id}`)
  return item
}

/** `period` に含まれる記録を、開始時刻の順で返す。期間の外の記録は参照も解決しない */
function resolveRecords(period: Period, source: AggregateSource): ResolvedRecord[] {
  const { entries, categories, studyTopics, now } = source
  return entries
    .flatMap((entry) => {
      const clipped = clipEntry(entry, period, now)
      if (!clipped) return []
      const category = findById(categories, entry.category_id, 'カテゴリ')
      const topic =
        entry.study_topic_id === null
          ? null
          : findById(studyTopics, entry.study_topic_id, '学習内容')
      return [
        {
          ...clipped,
          entryId: entry.id,
          category,
          topic: category.requires_topic ? topic : null,
        },
      ]
    })
    .sort((a, b) => a.start.getTime() - b.start.getTime())
}

/** `period` のうち、現在時刻までに経過した部分の終わり。まだ始まっていなければ開始と同じ */
function getElapsedEnd({ start, end }: Period, now: Date): Date {
  return new Date(Math.max(start.getTime(), Math.min(end.getTime(), now.getTime())))
}

/** id ごとに長さを合計し、`sort_order` の昇順で返す */
function totalById<T extends { id: string; sort_order: number }>(
  items: { item: T; ms: number }[],
): { item: T; ms: number }[] {
  const totals = new Map<string, { item: T; ms: number }>()
  for (const { item, ms } of items) {
    totals.set(item.id, { item, ms: (totals.get(item.id)?.ms ?? 0) + ms })
  }
  return [...totals.values()].sort((a, b) => a.item.sort_order - b.item.sort_order)
}

/** `resolveRecords` の結果から、`period` の内訳を作る */
function toBreakdown(records: ResolvedRecord[], period: Period, now: Date): Breakdown {
  const timed = records.map((record) => ({
    ...record,
    ms: record.end.getTime() - record.start.getTime(),
  }))

  const elapsed = getElapsedEnd(period, now).getTime() - period.start.getTime()
  const kinds: KindTotals = { productive: 0, neutral: 0, waste: 0, unrecorded: elapsed }
  for (const { category, ms } of timed) {
    kinds[category.kind] += ms
    kinds.unrecorded -= ms
  }

  const categories = totalById(timed.map(({ category, ms }) => ({ item: category, ms }))).map(
    ({ item, ms }) => ({ category: item, ms }),
  )
  const topics = totalById(
    timed.flatMap(({ topic, ms }) => (topic ? [{ item: topic, ms }] : [])),
  ).map(({ item, ms }) => ({ topic: item, ms }))

  return {
    kinds,
    categories,
    waste: categories.filter(({ category }) => category.kind === 'waste'),
    topics,
  }
}

/** 開始時刻の順の記録と、そのあいだの未記録を、`period` の現在時刻まで隙間なく並べる */
function toSegments(records: ResolvedRecord[], period: Period, now: Date): Segment[] {
  const segments: Segment[] = []
  let cursor = period.start

  const fillGap = (until: Date) => {
    if (cursor < until) {
      segments.push({
        start: cursor,
        end: until,
        entryId: null,
        category: null,
        topic: null,
        color: null,
      })
    }
  }

  for (const record of records) {
    fillGap(record.start)
    segments.push({ ...record, color: record.topic?.color ?? record.category.color })
    cursor = record.end
  }
  fillGap(getElapsedEnd(period, now))

  return segments
}

/**
 * 1日分を集計する（SPEC 5.4、6）。
 *
 * @throws {RangeError} `date` が `YYYY-MM-DD` 形式でない、または存在しない日付のとき
 * @throws {Error} 対象の日に含まれる記録の `category_id`・`study_topic_id` が一覧にないとき
 */
export function summarizeDay(input: DaySummaryInput): DaySummary {
  const { date, now } = input
  const period = getDayRange(date)
  const records = resolveRecords(period, input)

  return {
    date,
    ...toBreakdown(records, period, now),
    segments: toSegments(records, period, now),
  }
}

/** 曜日別の積み上げの1段（SPEC 5.5「曜日別の積み上げ棒グラフ」） */
export type StackItem = {
  category: Category
  /** `requires_topic` のカテゴリで学習内容があるときのみ。それ以外は null */
  topic: StudyTopic | null
  /** 塗る色。学習内容があればその色、なければカテゴリの色 */
  color: string
  ms: number
}

/** 1日分の積み上げ */
export type WeekDay = {
  /** `YYYY-MM-DD`。棒をタップしたときの移動先 */
  date: string
  /**
   * 時間が 0 より大きい段。カテゴリの `sort_order` の昇順。
   * 同じカテゴリ内は学習内容の `sort_order` の昇順で、学習内容なしは最後。未記録は含めない
   */
  stacks: StackItem[]
}

/** 週目標の進捗（SPEC 5.5「目標進捗カード」、6「週目標の進捗」） */
export type GoalProgress = {
  /** 週目標の対象カテゴリの合計 */
  totalMs: number
  /** `WEEKLY_GOAL_HOURS` をミリ秒にした値 */
  targetMs: number
  /** `totalMs / targetMs`。1 が 100%。上限で切らない */
  rate: number
  /** `totalMs >= targetMs` */
  achieved: boolean
  /**
   * 対象カテゴリごとの内訳。`sort_order` の昇順。
   * アーカイブ済みでないものは時間が 0 でも含め、アーカイブ済みは時間があるときのみ含める
   */
  categories: CategoryTotal[]
}

/** 1週間分の集計結果。`Breakdown` は週全体の値 */
export type WeekSummary = Breakdown & {
  /** 週の月曜日（`YYYY-MM-DD`） */
  monday: string
  /** 月曜から日曜の7件 */
  days: WeekDay[]
  goal: GoalProgress
  /** 前週比：この週の無駄時間合計 − 前週の無駄時間合計（SPEC 6「前週比」） */
  wasteDiffMs: number
}

export type WeekSummaryInput = {
  /** `YYYY-MM-DD`。週内のどの曜日でもよい */
  date: string
  /**
   * 前週比のため、前週の月曜 0:00 からこの週の終わりまでの記録を含めて渡す。
   * 範囲外の記録が含まれていてもよい。順序は問わない
   */
  entries: TimeEntry[]
  /** アーカイブ済みも含むすべてのカテゴリ */
  categories: Category[]
  studyTopics: StudyTopic[]
  now: Date
}

const MS_PER_HOUR = 60 * 60 * 1000

/** 学習内容なしは、同じカテゴリの学習内容がある段より後に置く */
function topicOrder(topic: StudyTopic | null): number {
  return topic ? topic.sort_order : Number.POSITIVE_INFINITY
}

/** `resolveRecords` の結果を、カテゴリと学習内容の組ごとに合計して積み上げの順で返す */
function toStacks(records: ResolvedRecord[]): StackItem[] {
  const stacks = new Map<string, StackItem>()
  for (const { category, topic, start, end } of records) {
    const key = `${category.id}/${topic?.id ?? ''}`
    stacks.set(key, {
      category,
      topic,
      color: topic?.color ?? category.color,
      ms: (stacks.get(key)?.ms ?? 0) + (end.getTime() - start.getTime()),
    })
  }
  return [...stacks.values()].sort(
    (a, b) =>
      a.category.sort_order - b.category.sort_order || topicOrder(a.topic) - topicOrder(b.topic),
  )
}

/** `monday` から始まる7日分の日付 */
function getWeekDates(monday: string): string[] {
  const dates = [monday]
  while (dates.length < 7) {
    // 日の範囲の終わりは翌日の 0:00
    dates.push(formatLocalDate(getDayRange(dates[dates.length - 1]).end))
  }
  return dates
}

/** 週全体のカテゴリ別の合計から、週目標の進捗を作る */
function toGoalProgress(totals: CategoryTotal[], categories: Category[]): GoalProgress {
  const goalCategories = categories
    .filter((category) => category.counts_toward_goal)
    .sort((a, b) => a.sort_order - b.sort_order)
    .flatMap((category) => {
      const total = totals.find((candidate) => candidate.category.id === category.id)
      // アーカイブ済みは、時間があるときのみ含める
      if (!total && category.is_archived) return []
      return [{ category, ms: total?.ms ?? 0 }]
    })
  const totalMs = goalCategories.reduce((sum, { ms }) => sum + ms, 0)
  const targetMs = WEEKLY_GOAL_HOURS * MS_PER_HOUR

  return {
    totalMs,
    targetMs,
    rate: totalMs / targetMs,
    achieved: totalMs >= targetMs,
    categories: goalCategories,
  }
}

/**
 * 1週間分を集計する（SPEC 5.5、6）。
 *
 * @throws {RangeError} `date` が `YYYY-MM-DD` 形式でない、または存在しない日付のとき
 * @throws {Error} この週か前週に含まれる記録の `category_id`・`study_topic_id` が一覧にないとき
 */
export function summarizeWeek(input: WeekSummaryInput): WeekSummary {
  const { date, categories, now } = input
  const monday = getMonday(date)
  const period = getWeekRange(monday)
  const breakdown = toBreakdown(resolveRecords(period, input), period, now)

  // この週の開始の直前は、前週に含まれる
  const previousPeriod = getWeekRange(formatLocalDate(new Date(period.start.getTime() - 1)))
  const previous = toBreakdown(resolveRecords(previousPeriod, input), previousPeriod, now)

  return {
    monday,
    ...breakdown,
    days: getWeekDates(monday).map((day) => ({
      date: day,
      stacks: toStacks(resolveRecords(getDayRange(day), input)),
    })),
    goal: toGoalProgress(breakdown.categories, categories),
    wasteDiffMs: breakdown.kinds.waste - previous.kinds.waste,
  }
}

/** 履歴の1週分（SPEC 5.6「各週」） */
export type HistoryWeek = Pick<GoalProgress, 'totalMs' | 'targetMs' | 'rate' | 'achieved'> & {
  /** 週の月曜日（`YYYY-MM-DD`）。週をタップしたときの移動先（SPEC 5.1 の `:monday`） */
  monday: string
  /** 週の日曜日（`YYYY-MM-DD`）。期間の表示に使う */
  sunday: string
}

export type HistorySummaryInput = {
  /** 全期間の記録。順序は問わない */
  entries: TimeEntry[]
  /** アーカイブ済みも含むすべてのカテゴリ */
  categories: Category[]
  now: Date
}

/**
 * 記録がある最初の週から今週までを、新しい順に返す（SPEC 5.6、6）。
 *
 * - 最初の週は、開始が最も早い記録の週（分類やカテゴリを問わない）。今週より後にはしない。
 * - 記録がない週も合計 0 で含める。記録が1件もなければ `[]`。
 * - 合計は `counts_toward_goal` のカテゴリの記録を、週の範囲と現在時刻で切り取って足す。
 *
 * @throws {Error} 今週までに含まれる記録の `category_id` が一覧にないとき
 */
export function summarizeHistory(input: HistorySummaryInput): HistoryWeek[] {
  const { entries, categories, now } = input
  if (entries.length === 0) return []

  // 開始が今週より後の記録しかなくても、今週は並べる
  const earliest = entries.reduce(
    (min, entry) => Math.min(min, Date.parse(entry.started_at)),
    now.getTime(),
  )
  const firstMonday = getMonday(formatLocalDate(new Date(earliest)))

  // 学習内容は週の合計に影響しないため、一覧を受け取らず、参照も解決しない
  const source: AggregateSource = {
    entries: entries.map((entry) => ({ ...entry, study_topic_id: null })),
    categories,
    studyTopics: [],
    now,
  }

  const weeks: HistoryWeek[] = []
  // `YYYY-MM-DD` は文字列の大小が日付の前後と一致する
  for (let monday = getMonday(formatLocalDate(now)); monday >= firstMonday; ) {
    const period = getWeekRange(monday)
    const breakdown = toBreakdown(resolveRecords(period, source), period, now)
    const { totalMs, targetMs, rate, achieved } = toGoalProgress(breakdown.categories, categories)
    // 週の範囲の終わりは翌週の月曜 0:00 なので、その直前が日曜
    const sunday = formatLocalDate(new Date(period.end.getTime() - 1))
    weeks.push({ monday, sunday, totalMs, targetMs, rate, achieved })
    // 週の開始の直前は、前週に含まれる
    monday = getMonday(formatLocalDate(new Date(period.start.getTime() - 1)))
  }
  return weeks
}
