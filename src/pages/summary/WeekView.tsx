import type { ReactElement } from 'react'
import { useParams } from 'react-router'
import { BreakdownSections } from '../../components/summary/BreakdownSections'
import { GoalCard } from '../../components/summary/GoalCard'
import { SummaryData } from '../../components/summary/SummaryData'
import { WasteDiff } from '../../components/summary/WasteDiff'
import { WeekChart } from '../../components/summary/WeekChart'
import { summarizeWeek } from '../../lib/aggregate'
import { getWeekEntriesRange } from '../../lib/summaryRange'

/** 集計タブ：週（`/summary/week/:monday`）。SPEC 5.1・5.5。`:monday` の検証は SummaryFrame が行う。 */
export function WeekView(): ReactElement {
  // このルートには必ず :monday がある
  const { monday = '' } = useParams()
  const { from, to } = getWeekEntriesRange(monday)

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold">集計タブ：週</h1>
        <p>週の月曜日：{monday}</p>
      </div>
      <SummaryData from={from} to={to}>
        {(data) => {
          const summary = summarizeWeek({ date: monday, ...data, now: new Date() })
          return (
            <>
              <GoalCard goal={summary.goal} />
              <WeekChart days={summary.days} />
              <BreakdownSections
                breakdown={summary}
                wasteFooter={<WasteDiff diffMs={summary.wasteDiffMs} />}
              />
            </>
          )
        }}
      </SummaryData>
    </section>
  )
}
