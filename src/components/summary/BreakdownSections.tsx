import { useId, type ReactElement, type ReactNode } from 'react'
import type { Breakdown, KindTotals } from '../../lib/aggregate'
import { formatDuration } from '../../lib/date'

export type BreakdownSectionsProps = {
  /** `summarizeDay`（T23 では `summarizeWeek`）の内訳 */
  breakdown: Breakdown
  /** 「無駄時間の内訳」の末尾に表示する内容（週ビューの前週比） */
  wasteFooter?: ReactNode
}

/** 分類別の合計の行。この順に表示する */
const KIND_ROWS: { key: keyof KindTotals; name: string }[] = [
  { key: 'productive', name: '有意義' },
  { key: 'neutral', name: '中立' },
  { key: 'waste', name: '無駄' },
  { key: 'unrecorded', name: '未記録' },
]

type Row = {
  id: string
  name: string
  ms: number
  /** 帯グラフと対応させる色。分類別の合計にはない */
  color?: string
}

/**
 * 内訳の表示。日ビューと週ビューで共通（SPEC 5.4、5.5）。
 *
 * 見出しを名前に持つ3つの領域（`region`）を、次の順で置く。各行はリストの項目（`listitem`）で、「名前」と `H:MM`。
 * - 「分類別の合計」：有意義・中立・無駄・未記録（0:00 でも表示する）
 * - 「無駄時間の内訳」：`breakdown.waste`。空なら「記録はありません」
 * - 「自己学習の内訳」：`breakdown.topics`。空なら「記録はありません」
 */
export function BreakdownSections({
  breakdown,
  wasteFooter,
}: BreakdownSectionsProps): ReactElement {
  const { kinds, waste, topics } = breakdown
  return (
    <div className="flex flex-col gap-4">
      <Section
        title="分類別の合計"
        rows={KIND_ROWS.map(({ key, name }) => ({ id: key, name, ms: kinds[key] }))}
      />
      <Section
        title="無駄時間の内訳"
        rows={waste.map(({ category, ms }) => ({ ...pick(category), ms }))}
        footer={wasteFooter}
      />
      <Section
        title="自己学習の内訳"
        rows={topics.map(({ topic, ms }) => ({ ...pick(topic), ms }))}
      />
    </div>
  )
}

function pick({ id, name, color }: { id: string; name: string; color: string }) {
  return { id, name, color }
}

function Section({ title, rows, footer }: { title: string; rows: Row[]; footer?: ReactNode }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="font-bold">
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className="py-1 text-gray-500">記録はありません</p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-2 border-b border-gray-200 py-1">
              {row.color === undefined ? null : (
                <span
                  aria-hidden="true"
                  className="size-3 shrink-0 rounded-sm"
                  style={{ backgroundColor: row.color }}
                />
              )}
              <span className="min-w-0 flex-1 break-words">{row.name}</span>
              <span className="tabular-nums">{formatDuration(row.ms)}</span>
            </li>
          ))}
        </ul>
      )}
      {footer}
    </section>
  )
}
