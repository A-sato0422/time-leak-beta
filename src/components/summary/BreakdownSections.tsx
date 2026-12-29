import type { ReactElement } from 'react'
import type { Breakdown } from '../../lib/aggregate'

export type BreakdownSectionsProps = {
  /** `summarizeDay`（T23 では `summarizeWeek`）の内訳 */
  breakdown: Breakdown
}

/**
 * 内訳の表示。日ビューと週ビューで共通（SPEC 5.4、5.5）。
 *
 * 見出しを名前に持つ3つの領域（`region`）を、次の順で置く。各行はリストの項目（`listitem`）で、「名前」と `H:MM`。
 * - 「分類別の合計」：有意義・中立・無駄・未記録（0:00 でも表示する）
 * - 「無駄時間の内訳」：`breakdown.waste`。空なら「記録はありません」
 * - 「自己学習の内訳」：`breakdown.topics`。空なら「記録はありません」
 */
export function BreakdownSections(props: BreakdownSectionsProps): ReactElement {
  void props
  throw new Error('not implemented')
}
