import type { ReactElement } from 'react'
import type { TimelineRow } from './timeline'

export type TimelineListProps = {
  /** 対象日（`YYYY-MM-DD`） */
  date: string
  /** `buildTimeline` の結果。渡された順に表示する */
  rows: TimelineRow[]
}

/**
 * タイムライン編集の一覧（SPEC 5.7）。1行を1つの listitem にする。
 * - 記録の行：「開始〜終了」、カテゴリ名、学習内容名。進行中の記録は終了の代わりに「進行中」
 * - 未記録の行：「開始〜終了」と「未記録」
 * - 行がないとき：「記録がありません」
 *
 * タップの操作は T26（記録の行）・T27（未記録の行）で props を足す。
 */
export function TimelineList(props: TimelineListProps): ReactElement {
  void props
  throw new Error('not implemented')
}
