import { useCallback, useEffect, useRef, type PointerEvent, type ReactElement } from 'react'
import type { Category, Kind } from '../../../shared/types'
import { LONG_PRESS_MOVE_TOLERANCE_PX, LONG_PRESS_MS } from '../../constants/categories'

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
export function CategoryGrid({
  categories,
  disabled,
  onSelect,
  onLongPress,
}: CategoryGridProps): ReactElement {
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
                <CategoryButton
                  key={category.id}
                  category={category}
                  disabled={disabled}
                  onSelect={onSelect}
                  onLongPress={onLongPress}
                />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

type CategoryButtonProps = Pick<CategoryGridProps, 'disabled' | 'onSelect' | 'onLongPress'> & {
  category: Category
}

/** タップで onSelect、長押しで onLongPress を呼ぶボタン */
function CategoryButton({ category, disabled, onSelect, onLongPress }: CategoryButtonProps) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const origin = useRef({ x: 0, y: 0 })
  /** 長押しが成立したら true。指を離したときの click を無視する */
  const longPressed = useRef(false)

  const cancel = useCallback(() => clearTimeout(timer.current), [])
  // 押している間に disabled が変わったときと、ボタンが消えるときは、長押しを取り消す
  useEffect(() => cancel, [disabled, cancel])

  function handlePointerDown(event: PointerEvent) {
    cancel()
    longPressed.current = false
    if (disabled || !onLongPress || event.button !== 0) return
    origin.current = { x: event.clientX, y: event.clientY }
    timer.current = setTimeout(() => {
      longPressed.current = true
      onLongPress(category)
    }, LONG_PRESS_MS)
  }

  function handlePointerMove(event: PointerEvent) {
    const distance = Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y)
    if (distance > LONG_PRESS_MOVE_TOLERANCE_PX) cancel()
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onContextMenu={(e) => e.preventDefault()}
      // 長押し後に指を離した位置の click が、重なった確認ダイアログに届かないようにする
      onTouchEnd={(e) => {
        if (longPressed.current) e.preventDefault()
      }}
      onClick={(e) => {
        // detail が 0 の click はキーボード操作なので、無視しない
        if (longPressed.current && e.detail !== 0) return
        onSelect(category)
      }}
      style={{ borderColor: category.color }}
      // 長押しで、iOS の文字選択と吹き出しが出ないようにする
      className="min-h-14 rounded-lg border-2 px-2 py-2 font-bold break-words select-none [-webkit-touch-callout:none] active:bg-gray-100 disabled:opacity-50"
    >
      {category.name}
    </button>
  )
}
