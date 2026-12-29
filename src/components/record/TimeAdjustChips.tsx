import type { ReactElement } from 'react'

/** 何分前の時刻にするか。0 は「今」（SPEC 5.2、5.3） */
export type MinutesAgo = 0 | 5 | 10 | 15

const OPTIONS: readonly MinutesAgo[] = [0, 5, 10, 15]

export type TimeAdjustChipsProps = {
  /** チップのまとまりの名前（例：「開始時刻」。T16 は「停止時刻」） */
  label: string
  value: MinutesAgo
  onChange: (value: MinutesAgo) => void
}

/** 時刻の微調整チップ「今」「−5分」「−10分」「−15分」。選択中のチップは aria-pressed で表す */
export function TimeAdjustChips({ label, value, onChange }: TimeAdjustChipsProps): ReactElement {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-4 gap-2">
      {OPTIONS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className="min-h-11 rounded-full border border-gray-300 text-sm aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:font-bold aria-pressed:text-white"
        >
          {option === 0 ? '今' : `−${option}分`}
        </button>
      ))}
    </div>
  )
}
