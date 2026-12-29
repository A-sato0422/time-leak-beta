import type { ReactElement } from 'react'

/**
 * 集計タブの枠（SPEC 5.1、5.4〜5.6）。日・週・履歴のルートを子に持つレイアウトルートで、
 * ビューは `<Outlet />` に描画する。タイムライン編集（`/summary/day/:date/edit`）は含めない。
 *
 * - 「日｜週｜履歴」の切り替え（リンク。選択中は `aria-current="page"`）と、
 *   前後への移動（リンク。「前日」「翌日」、「前週」「翌週」。履歴にはない）を置く。
 * - 状態は URL だけで持つ。移動は履歴に積む。
 * - `:date`・`:monday` が `YYYY-MM-DD` の実在する日付でなければ、ビューの代わりに `NotFoundPage` を表示する。
 * - `:monday` が月曜日でなければ、その週の月曜日の URL に置き換える（replace）。
 * - ビューには、正しい日付（週は月曜日）のときだけ描画が渡る。記録の取得は各ビューが行う。
 * - `<nav>` は使わず、対象日の文字列（`YYYY-MM-DD`）は表示しない
 *   （下部タブの navigation と、各ビューの日付表示と重ならないようにする）。
 */
export function SummaryFrame(): ReactElement {
  throw new Error('not implemented')
}
