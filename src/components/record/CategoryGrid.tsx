import type { ReactElement } from 'react'
import type { Category } from '../../../shared/types'

export type CategoryGridProps = {
  /** API が返した一覧（アーカイブ済みを含む）。非表示の判定と分類分けはこの部品が行う */
  categories: readonly Category[]
  /** true の間は、すべてのボタンを押せない */
  disabled: boolean
  onSelect: (category: Category) => void
}

/** 分類ごと（有意義 → 中立 → 無駄）に見出しを付け、2列で並べるカテゴリボタン（SPEC 5.2） */
export function CategoryGrid(props: CategoryGridProps): ReactElement {
  void props
  throw new Error('not implemented')
}
