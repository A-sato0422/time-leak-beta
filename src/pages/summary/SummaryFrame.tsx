import type { ReactElement } from 'react'
import { Link, Navigate, Outlet, useParams } from 'react-router'
import { formatLocalDate, getDayRange, getMonday, getWeekRange } from '../../lib/date'
import { NotFoundPage } from '../NotFoundPage'

type View = 'day' | 'week' | 'history'

type LinkItem = { label: string; to: string }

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
  const { date, monday } = useParams()
  const view: View = date !== undefined ? 'day' : monday !== undefined ? 'week' : 'history'
  const param = date ?? monday
  const today = formatLocalDate(new Date())

  // 日付の指すその週の月曜。不正な日付は null（履歴は日付がないので今週）
  const targetMonday = mondayOf(param ?? today)
  if (targetMonday === null) return <NotFoundPage />
  if (view === 'week' && monday !== targetMonday) {
    return <Navigate to={weekPath(targetMonday)} replace />
  }

  // 「日」の移動先：日はその日、週は今日を含めば今日、含まなければ月曜。履歴は今日
  const targetDay = date ?? (targetMonday === getMonday(today) ? today : targetMonday)
  const tabs: (LinkItem & { view: View })[] = [
    { view: 'day', label: '日', to: dayPath(targetDay) },
    { view: 'week', label: '週', to: weekPath(targetMonday) },
    { view: 'history', label: '履歴', to: '/summary/history' },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex overflow-hidden rounded-lg border border-gray-300">
        {tabs.map((tab) => (
          <Link
            key={tab.view}
            to={tab.to}
            aria-current={tab.view === view ? 'page' : undefined}
            className={`flex-1 py-2 text-center ${tab.view === view ? 'bg-blue-600 font-bold text-white' : 'text-gray-600'}`}
          >
            {tab.label}
          </Link>
        ))}
      </div>
      {param === undefined ? null : (
        <div className="flex justify-between">
          {moveLinks(view, param).map((move) => (
            <Link key={move.label} to={move.to} className="px-4 py-2 text-blue-600">
              {move.label}
            </Link>
          ))}
        </div>
      )}
      <Outlet />
    </div>
  )
}

function dayPath(date: string): string {
  return `/summary/day/${date}`
}

function weekPath(monday: string): string {
  return `/summary/week/${monday}`
}

/** `date` を含む週の月曜日。`date` が実在する `YYYY-MM-DD` でなければ null */
function mondayOf(date: string): string | null {
  try {
    return getMonday(date)
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

/** 前後の日・週への移動先。`param` は検証済みの日付（週は月曜日） */
function moveLinks(view: View, param: string): LinkItem[] {
  const { start, end } = view === 'week' ? getWeekRange(param) : getDayRange(param)
  // 開始の直前は前の日（週）、終了（含まない）は次の日（週）の初日
  const previous = formatLocalDate(new Date(start.getTime() - 1))
  const next = formatLocalDate(end)
  return view === 'week'
    ? [
        { label: '前週', to: weekPath(getMonday(previous)) },
        { label: '翌週', to: weekPath(next) },
      ]
    : [
        { label: '前日', to: dayPath(previous) },
        { label: '翌日', to: dayPath(next) },
      ]
}
