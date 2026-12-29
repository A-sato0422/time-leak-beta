/**
 * タイムライン編集の一覧の行を組み立てる純粋関数（SPEC 5.7、6）。
 */
import type { Category, StudyTopic, TimeEntry } from '../../../shared/types'
import { formatLocalDate, getDayRange } from '../../lib/date'
import type { ConflictRow } from './EntrySheet'

/** これより短い未記録は行にしない */
const MIN_GAP_MS = 60 * 1000

/** 一覧の1行。記録の行か、未記録の行 */
export type TimelineRow =
  | {
      type: 'entry'
      /** 切り取る前の記録（T26 の編集シートで使う）。`ended_at` が null なら進行中 */
      entry: TimeEntry
      category: Category
      /** `requires_topic` のカテゴリで学習内容があるときのみ。それ以外は null */
      topic: StudyTopic | null
    }
  | {
      type: 'gap'
      /** 未記録の時間帯（T27 の追加シートの初期値に使う）。対象日の中に収まる */
      start: Date
      end: Date
    }

export type TimelineInput = {
  /** `YYYY-MM-DD` */
  date: string
  /** 対象の日と重ならない記録が含まれていてもよい。順序は問わない */
  entries: TimeEntry[]
  /** アーカイブ済みも含むすべてのカテゴリ */
  categories: Category[]
  studyTopics: StudyTopic[]
  now: Date
}

/**
 * 対象日の行を時系列で返す。
 *
 * - 記録の行は、対象日（JST の 0:00 〜 翌 0:00）と重なる記録。端が接するだけの記録は含めない。
 *   進行中の記録は終了を現在時刻とみなす。開始が対象日の中なら、現在時刻より後でも含める。
 * - 未記録の行は、0:00 から「翌 0:00 と現在時刻の早いほう」までのうち、記録がない1分以上の時間帯。
 *
 * @throws {RangeError} `date` が不正なとき
 */
export function buildTimeline(input: TimelineInput): TimelineRow[] {
  const { date, entries, categories, studyTopics, now } = input
  const day = getDayRange(date)
  const dayStart = day.start.getTime()
  const dayEnd = day.end.getTime()
  // 未記録を数える範囲の終わり。まだ始まっていない日は、開始と同じになる
  const limit = Math.max(dayStart, Math.min(dayEnd, now.getTime()))

  const records = entries
    .map((entry) => ({
      entry,
      start: Date.parse(entry.started_at),
      end: entry.ended_at === null ? now.getTime() : Date.parse(entry.ended_at),
    }))
    // 端末の時計が遅れていると進行中の記録の開始が現在時刻より後になるため、開始が対象日の中なら含める
    .filter(({ start, end }) => start < dayEnd && (start >= dayStart || end > dayStart))
    .sort((a, b) => a.start - b.start)

  const rows: TimelineRow[] = []
  let cursor = dayStart
  const fillGap = (until: number) => {
    if (until - cursor >= MIN_GAP_MS) {
      rows.push({ type: 'gap', start: new Date(cursor), end: new Date(until) })
    }
  }

  for (const { entry, start, end } of records) {
    fillGap(Math.min(start, limit))
    const category = findById(categories, entry.category_id, 'カテゴリ')
    const topic =
      category.requires_topic && entry.study_topic_id !== null
        ? findById(studyTopics, entry.study_topic_id, '学習内容')
        : null
    rows.push({ type: 'entry', entry, category, topic })
    cursor = Math.max(cursor, end)
  }
  fillGap(limit)

  return rows
}

function findById<T extends { id: string }>(items: T[], id: string, label: string): T {
  const item = items.find((candidate) => candidate.id === id)
  if (!item) throw new Error(`${label}が一覧にありません: ${id}`)
  return item
}

/**
 * 行に表示する時刻。
 *
 * - 対象日の中の時刻は `HH:MM`（秒は切り捨て）。
 * - `edge` が 'end' で、対象日の翌日の 0:00 ちょうどなら `24:00`。
 * - それ以外の対象日の外の時刻は、日付を付けた `M/D HH:MM`。
 *
 * @param date 対象日（`YYYY-MM-DD`）
 */
export function formatRowTime(at: Date, date: string, edge: 'start' | 'end'): string {
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`
  if (formatLocalDate(at) === date) return time
  if (edge === 'end' && at.getTime() === getDayRange(date).end.getTime()) return '24:00'
  return `${at.getMonth() + 1}/${at.getDate()} ${time}`
}

/**
 * 409 で重なっている記録を、シート内の表示用の行にする（SPEC 5.7）。
 *
 * @param date 対象日（`YYYY-MM-DD`）
 */
export function toConflictRow(entry: TimeEntry, categories: Category[], date: string): ConflictRow {
  const start = formatRowTime(new Date(entry.started_at), date, 'start')
  const end =
    entry.ended_at === null ? '進行中' : formatRowTime(new Date(entry.ended_at), date, 'end')
  return {
    id: entry.id,
    // 画面を開いたあとに別の端末で追加されたカテゴリは、一覧にない
    categoryName: categories.find((c) => c.id === entry.category_id)?.name ?? '不明なカテゴリ',
    time: `${start}〜${end}`,
  }
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}
