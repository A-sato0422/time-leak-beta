/**
 * 集計（SPEC 6「集計の定義」）。入力と出力だけを持つ純粋関数。
 * 時間の長さはすべてミリ秒。表示は `formatDuration`（`./date`）で行う。
 */
import type { Category, Kind, StudyTopic, TimeEntry } from '../../shared/types'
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

/**
 * 1日分を集計する（SPEC 5.4、6）。
 *
 * @throws {RangeError} `date` が `YYYY-MM-DD` 形式でない、または存在しない日付のとき
 * @throws {Error} 対象の日に含まれる記録の `category_id`・`study_topic_id` が一覧にないとき
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- スタブ。実装時にこの行を消す
export function summarizeDay(_input: DaySummaryInput): DaySummary {
  throw new Error('not implemented')
}
