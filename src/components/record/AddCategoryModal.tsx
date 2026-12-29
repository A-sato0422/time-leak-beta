import { useState, type FormEvent, type ReactElement } from 'react'
import type { Kind } from '../../../shared/types'
import { validateCategoryInput, type ValidCategoryInput } from '../../../shared/validation'
import { CATEGORY_COLORS } from '../../constants/categories'

const KIND_OPTIONS: readonly { value: Kind; label: string }[] = [
  { value: 'productive', label: '有意義' },
  { value: 'neutral', label: '中立' },
  { value: 'waste', label: '無駄' },
]

export type AddCategoryModalProps = {
  /** true の間（追加・開始 API の応答待ち）は、「追加して開始」と「閉じる」を押せない */
  disabled: boolean
  /** カテゴリの追加の失敗のメッセージ。なければ null。モーダルの中に表示する */
  errorMessage: string | null
  /** 「追加して開始」で呼ぶ。name は前後の空白を除いた値。追加と開始は呼び出し側（IdleScreen）が行う */
  onSubmit: (input: ValidCategoryInput) => void
  /** 「閉じる」を押したときに呼ぶ */
  onClose: () => void
}

/**
 * カテゴリの追加モーダル（SPEC 4.3、5.2、10）。
 *
 * - `role="dialog"`・`aria-modal="true"` の要素で、名前は「カテゴリを追加」。下部タブより手前に重ねる。
 * - 入力欄：「名前」（テキスト）、「分類」（ラジオボタン：有意義・中立・無駄。初期値は中立）、
 *   「色」（ラジオボタン：`CATEGORY_COLORS` の名前。初期値は先頭）。
 * - ボタン：「追加して開始」（名前が空か空白だけの間は押せない）、「閉じる」。
 */
export function AddCategoryModal({
  disabled,
  errorMessage,
  onSubmit,
  onClose,
}: AddCategoryModalProps): ReactElement {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<Kind>('neutral')
  const [color, setColor] = useState<string>(CATEGORY_COLORS[0].value)
  const input = validateCategoryInput({ name, kind, color })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!disabled && input.ok) onSubmit(input.value)
  }

  return (
    // 下部タブより手前に重ねる。スマホのキーボードに隠れないように上寄せにする
    <div className="fixed inset-0 z-10 flex items-start justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-category-modal-title"
        className="max-h-full w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-4"
      >
        <form onSubmit={submit} className="flex flex-col gap-3">
          <h2 id="add-category-modal-title" className="font-bold">
            カテゴリを追加
          </h2>
          <label className="flex flex-col gap-1 text-sm text-gray-600">
            名前
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-12 rounded-lg border border-gray-300 px-3 text-base text-black"
            />
          </label>
          <fieldset>
            <legend className="text-sm text-gray-600">分類</legend>
            <div className="flex gap-4">
              {KIND_OPTIONS.map((option) => (
                <label key={option.value} className="flex min-h-11 items-center gap-1">
                  <input
                    type="radio"
                    name="kind"
                    checked={kind === option.value}
                    onChange={() => setKind(option.value)}
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm text-gray-600">色</legend>
            <div className="grid grid-cols-4">
              {CATEGORY_COLORS.map((option) => (
                <label key={option.value} className="flex min-h-11 items-center gap-1">
                  <input
                    type="radio"
                    name="color"
                    checked={color === option.value}
                    onChange={() => setColor(option.value)}
                  />
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: option.value }}
                    className="size-4 shrink-0 rounded-full"
                  />
                  {option.name}
                </label>
              ))}
            </div>
          </fieldset>
          {errorMessage ? (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
              {errorMessage}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={disabled || !input.ok}
            className="min-h-12 rounded-lg bg-blue-600 font-bold text-white disabled:opacity-50"
          >
            追加して開始
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onClose}
            className="min-h-12 rounded-lg border border-gray-300 text-gray-600 disabled:opacity-50"
          >
            閉じる
          </button>
        </form>
      </div>
    </div>
  )
}
