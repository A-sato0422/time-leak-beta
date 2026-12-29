import type { ReactElement } from 'react'
import type { Segment } from '../../lib/aggregate'

export type DayBarProps = {
  /** `YYYY-MM-DD`。区間の位置はこの日の 0:00 〜 24:00 に対する割合 */
  date: string
  /** `summarizeDay` の `segments` */
  segments: Segment[]
}

/**
 * 24時間の帯グラフ（SPEC 5.4）。
 *
 * - 名前が「24時間の帯グラフ」のリストで、1区間が1項目。項目の `aria-label` は
 *   「H:MM〜H:MM 名前」（日の終わりは 24:00、学習内容は「自己学習（AI）」、未記録は「未記録」）。
 * - 項目の位置と幅は、インラインの `left`・`width`（%）。色は `background-color`。
 * - 区間がない部分（今日の未来）には何も描かず、未記録のグレーと区別する。
 */
export function DayBar(props: DayBarProps): ReactElement {
  void props
  throw new Error('not implemented')
}
