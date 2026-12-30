import type { ReactElement } from 'react'

/**
 * 記録タブの読み込み中の表示（U01）。
 * 回転するスピナーだけを見せ、role="status" の中にスクリーンリーダー向けの「読み込み中」を置く。
 */
export function Loading(): ReactElement {
  return (
    <div role="status" className="flex justify-center py-2">
      <span
        aria-hidden="true"
        className="h-8 w-8 animate-spin rounded-full border-4 border-gray-200 border-t-blue-600"
      />
      <span className="sr-only">読み込み中</span>
    </div>
  )
}
