import type { ReactElement } from 'react'
import { Link, useParams } from 'react-router'
import { BreakdownSections } from '../../components/summary/BreakdownSections'
import { DayBar } from '../../components/summary/DayBar'
import { SummaryData } from '../../components/summary/SummaryData'
import { summarizeDay } from '../../lib/aggregate'
import { getDayEntriesRange } from '../../lib/summaryRange'

/** 集計タブ：日（`/summary/day/:date`）。SPEC 5.1・5.4。`:date` の検証は SummaryFrame が行う。 */
export function DayView(): ReactElement {
  // このルートには必ず :date がある
  const { date = '' } = useParams()
  const { from, to } = getDayEntriesRange(date)

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold">集計タブ：日</h1>
        <p>対象日：{date}</p>
      </div>
      <SummaryData from={from} to={to}>
        {(data) => {
          const summary = summarizeDay({ date, ...data, now: new Date() })
          return (
            <>
              <DayBar date={date} segments={summary.segments} />
              <BreakdownSections breakdown={summary} />
            </>
          )
        }}
      </SummaryData>
      <Link
        to={`/summary/day/${date}/edit`}
        className="flex min-h-12 items-center justify-center rounded-lg bg-blue-600 font-bold text-white"
      >
        編集
      </Link>
    </section>
  )
}
