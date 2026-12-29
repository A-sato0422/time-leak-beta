import type { ReactElement } from 'react'
import type { HistoryWeek } from '../../lib/aggregate'

export type HistoryWeekListProps = {
  /** `summarizeHistory` の結果。新しい週の順のまま表示する */
  weeks: HistoryWeek[]
}

/**
 * 履歴の週の一覧（SPEC 5.6）。
 *
 * - 名前が「週の一覧」のリストで、1週が1項目。項目全体が `/summary/week/:monday` へのリンク。
 * - 期間は「2026/10/12〜10/18」。年をまたぐ週は「2026/12/28〜2027/1/3」。
 * - 合計は `H:MM`。達成率は整数の % で、端数は切り捨て、100% を超えても切らない。
 * - 進捗バー（`role="progressbar"`）の `aria-valuenow` と塗りの幅は、100 を上限にする。
 * - 週がなければ、リストの代わりに「記録はまだありません」を表示する。
 */
export function HistoryWeekList(props: HistoryWeekListProps): ReactElement {
  void props
  throw new Error('not implemented')
}

/** 集計タブ：履歴（`/summary/history`）。SPEC 5.1・5.6。T02 ではプレースホルダー。 */
export function HistoryView(): ReactElement {
  return (
    <section>
      <h1 className="text-xl font-bold">集計タブ：履歴</h1>
    </section>
  )
}
