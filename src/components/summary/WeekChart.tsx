import type { ReactElement } from 'react'
import type { WeekDay } from '../../lib/aggregate'

export type WeekChartProps = {
  /** `summarizeWeek` の `days`（月〜日の7件） */
  days: WeekDay[]
}

/**
 * 曜日別の積み上げ棒グラフ（SPEC 5.5）。
 *
 * - 名前が「曜日別の積み上げ棒グラフ」のリストで、1日が1項目（月〜日の順）。
 * - 各項目は `/summary/day/:date` へのリンク（棒全体）。リンクの `aria-label` は「M/D（曜）の記録を見る」。
 * - 段は `role="img"` の要素で、`days[].stacks` の順（DOM の順）に下から積む。
 *   `aria-label` は「名前 H:MM」（学習内容は「自己学習（AI） H:MM」）。
 * - 段の高さは、インラインの `height`（%）。棒の高さ全体を24時間とする。色は `background-color`。
 */
export function WeekChart(props: WeekChartProps): ReactElement {
  void props
  throw new Error('not implemented')
}
