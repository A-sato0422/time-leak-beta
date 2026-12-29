import type { ReactElement } from 'react'
import type { Category, Kind } from '../../../shared/types'

/** 見出しを並べる順（SPEC 5.2） */
const GROUPS: readonly { kind: Kind; title: string }[] = [
  { kind: 'productive', title: '有意義' },
  { kind: 'neutral', title: '中立' },
  { kind: 'waste', title: '無駄' },
]

export type CategoryGridProps = {
  /** API が返した一覧（アーカイブ済みを含む）。非表示の判定と分類分けはこの部品が行う */
  categories: readonly Category[]
  /** true の間は、すべてのボタンを押せない */
  disabled: boolean
  onSelect: (category: Category) => void
  /**
   * ボタンを `LONG_PRESS_MS` 押し続けたときに呼ぶ（SPEC 4.3）。このときは、指を離しても onSelect を呼ばない。
   * 押した位置から `LONG_PRESS_MOVE_TOLERANCE_PX` を超えて動いた、pointercancel・pointerleave が起きた、
   * `disabled` が true の場合は呼ばない。ボタンの contextmenu は抑止する。
   */
  onLongPress?: (category: Category) => void
}

/** 分類ごと（有意義 → 中立 → 無駄）に見出しを付け、2列で並べるカテゴリボタン（SPEC 5.2） */
export function CategoryGrid({ categories, disabled, onSelect }: CategoryGridProps): ReactElement {
  return (
    <div className="flex flex-col gap-4">
      {GROUPS.map(({ kind, title }) => {
        const items = categories.filter((c) => c.kind === kind && !c.is_archived)
        if (items.length === 0) return null
        const headingId = `category-group-${kind}`
        return (
          <section key={kind} aria-labelledby={headingId}>
            <h2 id={headingId} className="mb-2 text-sm font-bold text-gray-500">
              {title}
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {items.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelect(category)}
                  style={{ borderColor: category.color }}
                  className="min-h-14 rounded-lg border-2 px-2 py-2 font-bold break-words active:bg-gray-100 disabled:opacity-50"
                >
                  {category.name}
                </button>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
