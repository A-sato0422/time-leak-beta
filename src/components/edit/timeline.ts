/**
 * タイムライン編集の一覧の行を組み立てる純粋関数（SPEC 5.7、6）。
 */
import type { Category, StudyTopic, TimeEntry } from '../../../shared/types'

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
  void input
  throw new Error('not implemented')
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
  void at
  void date
  void edge
  throw new Error('not implemented')
}
