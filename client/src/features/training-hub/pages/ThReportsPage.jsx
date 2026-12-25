import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { Feedback, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import {
  AreaCard,
  Ring,
  SegmentBar,
  Stat,
  Value,
} from '@/features/hr/talent-management/talent-dashboard/TalentWidgets.jsx'
import { RecruitmentHeader } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import ThPage from '../components/ThPage.jsx'
import { useTrainingHub } from '../TrainingHubContext.js'
import { REQUEST_STATUS_LABEL, TH_BREADCRUMB, todayIso } from '../thFormat.js'
import { saveBlob, trainingHubService } from '../trainingHubService.js'
import { EmptyState } from './skills/skillsUi.jsx'
import ThMasthead from './dashboard/ThMasthead.jsx'
import { BentoSkeleton, CardEmpty } from './dashboard/ThHrBits.jsx'
import { percentOf } from './dashboard/dashboardModel.js'
import '@/styles/hr-talent-dashboard.css'

// Training reports: spend against budget, requests, pass rate, approval time, hours and
// readiness by position and skill demand against free seats (GET /reports, scoped by the
// server to all employees for REPORTS:VIEW or to the caller's team), in the Talent dashboard's
// layout. The requests CSV needs REPORTS:EXPORT.
export default function ThReportsPage() {
  return (
    <ThPage title="Training reports" bare skeleton="dashboard">
      <Reports />
    </ThPage>
  )
}

const loadReports = (signal) => trainingHubService.reports(undefined, signal)
const sar = (n) => `SAR ${Number(n ?? 0).toLocaleString('en-US')}`
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const monthLabel = (month) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  })

// Status order and bar colour (a td accent token) of the requests-by-status bar.
const STATUS_TONES = Object.freeze([
  ['PENDING', 'wait'],
  ['APPROVED', 'matrix'],
  ['WAITLISTED', 'rewards'],
  ['ATTENDED', 'catalog'],
  ['COMPLETED', 'good'],
  ['NOT_PASSED', 'team'],
  ['REJECTED', 'bad'],
  ['NO_SHOW', 'mute'],
  ['WITHDRAWN', 'idle'],
])

/** Headline figures from GET /reports: null where nothing can be measured yet. */
function headline(d) {
  const { kpis, status } = d
  const released = (status.COMPLETED ?? 0) + (status.NOT_PASSED ?? 0)
  return {
    spend: kpis.spend,
    budget: kpis.budget,
    budgetUsed: kpis.budget ? Math.round((kpis.spend / kpis.budget) * 100) : null,
    requests: kpis.requests,
    pending: kpis.pending,
    // The server sends 0 when there is nothing to average; show a dash instead of "0".
    passRate: released ? kpis.completion : null,
    avgApproval: kpis.requests > kpis.pending ? kpis.avgApproval : null,
  }
}

function Reports() {
  const { me } = useTrainingHub()
  const { can } = usePermissions()
  // The server answers only for a team or for REPORTS:VIEW; say so instead of a refusal.
  if (!me.hasTeam && !can('TRAINING_HUB.REPORTS:VIEW')) return <NoReports />
  return <ReportsBody can={can} />
}

function NoReports() {
  return (
    <div className="zrv-hr zrv-hr--report th-page">
      <RecruitmentHeader title="Training reports" breadcrumb={TH_BREADCRUMB} />
      <EmptyState icon="chart-column" title="No reports for you yet">
        Training reports cover the people who report to you. They appear here once you have a team
        in the HR directory, or when Security Administration gives you the company reports.
      </EmptyState>
    </div>
  )
}

function ReportsBody({ can }) {
  const canExport = can('TRAINING_HUB.REPORTS:EXPORT')
  const report = useResource('training-hub:reports', loadReports, { preserveDataOnError: true })
  const action = useAdminAction()
  const [updatedAt, setUpdatedAt] = useState(() => new Date())

  // A failed refresh keeps the last report on screen (preserveDataOnError) with a notice.
  const d = report.data ?? undefined
  const failed = report.status === 'error' && !d
  const refreshFailed = report.status === 'error' && Boolean(d)
  const h = d ? headline(d) : undefined
  // undefined while loading (shimmer), null after a failure (dash).
  const fig = (key) => (failed ? null : h?.[key])

  const refresh = () => {
    setUpdatedAt(new Date())
    report.reload()
  }
  const exportCsv = () =>
    action.run(async () => {
      const blob = await trainingHubService.requestsCsv()
      saveBlob(blob, `training-requests-${todayIso()}.csv`)
    })

  return (
    <div className="td th-hx">
      <ThMasthead
        titleLead="Training"
        titleAccent="reports"
        subtitle={
          <>
            {d ? <b className="th-hx-scope">{d.scope}</b> : null}
            Live view of training spend, requests, attendance, results and skill demand.
          </>
        }
        pulseLabel="Headline figures"
        pulse={[
          { key: 'spend', icon: 'wallet', label: 'Committed spend (SAR)', value: fig('spend') },
          { key: 'requests', icon: 'clipboard-list', label: 'Requests', value: fig('requests') },
          {
            key: 'pass',
            icon: 'graduation-cap',
            label: 'Pass rate',
            value: fig('passRate'),
            percent: true,
          },
          {
            key: 'approval',
            icon: 'timer',
            label: 'Avg. days to decision',
            value: fig('avgApproval'),
            decimals: 1,
          },
        ]}
        updatedAt={updatedAt}
        busy={report.status === 'loading' || report.refreshing}
        onRefresh={refresh}
        actions={
          canExport && (
            <button
              type="button"
              className="td-cta th-hx-cta-button"
              onClick={exportCsv}
              disabled={action.pending}
            >
              <OrvexaIcon name="download" size={15} />
              {action.pending ? 'Preparing…' : 'Export requests (CSV)'}
            </button>
          )
        }
        aside={!failed && <BudgetRing h={h} />}
      />

      <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />
      {refreshFailed && (
        <div className="td-notice td-notice--error" role="alert">
          <OrvexaIcon name="circle-alert" size={18} />
          <p>
            The reports could not be refreshed. These figures are from the last successful load.
          </p>
          <button type="button" onClick={report.reload}>
            Retry
          </button>
        </div>
      )}

      {failed ? (
        <section className="td-card" aria-label="Training reports">
          <ResourceState resource={report} label="training reports">
            {() => null}
          </ResourceState>
        </section>
      ) : !d ? (
        <BentoSkeleton spans={['5', '7', '7', '5', '12']} label="Loading training reports" />
      ) : (
        <ReportBento d={d} h={h} />
      )}
    </div>
  )
}

function BudgetRing({ h }) {
  const hasBudget = h ? h.budget > 0 : undefined
  return (
    <section className="th-hx-budget" aria-label="Spend against the annual budget">
      <Ring
        value={h ? h.budgetUsed : undefined}
        caption={hasBudget === false ? 'no budget set' : 'of budget'}
        size={148}
      />
      <dl>
        <div>
          <dt>Committed</dt>
          <dd>{h ? sar(h.spend) : <Value value={undefined} />}</dd>
        </div>
        <div>
          <dt>Annual budget</dt>
          <dd>{h ? hasBudget ? sar(h.budget) : 'Not set' : <Value value={undefined} />}</dd>
        </div>
        {hasBudget && (
          <div>
            <dt>{h.spend > h.budget ? 'Over budget' : 'Remaining'}</dt>
            <dd className={h.spend > h.budget ? 'th-hx-bad' : undefined}>
              {sar(Math.abs(h.budget - h.spend))}
            </dd>
          </div>
        )}
      </dl>
    </section>
  )
}

function ReportBento({ d, h }) {
  const statusParts = STATUS_TONES.filter(([key]) => d.status[key]).map(([key, tone]) => ({
    key,
    tone,
    label: REQUEST_STATUS_LABEL[key],
    count: d.status[key],
  }))
  const peakSpend = Math.max(1, ...d.spendByMonth.map((m) => m.amount))
  const busiest = d.spendByMonth.reduce((top, m) => (!top || m.amount > top.amount ? m : top), null)
  const peakHours = Math.max(1, ...d.hoursByPosition.map((x) => x.delivered + x.pipeline))
  const delivered = d.hoursByPosition.reduce((sum, x) => sum + x.delivered, 0)
  const pipeline = d.hoursByPosition.reduce((sum, x) => sum + x.pipeline, 0)

  return (
    <div className="td-bento">
      <AreaCard
        area="appraisals"
        icon="clipboard-list"
        title="Requests by status"
        hint={`${d.scope} · every request raised`}
        className="td-span-5"
      >
        {h.requests ? (
          <>
            <div className="td-headline">
              <b>
                <Value value={h.requests} />
              </b>
              <span>training requests</span>
            </div>
            <SegmentBar label="Current status" parts={statusParts} />
          </>
        ) : (
          <CardEmpty icon="clipboard-list">No training requests have been raised yet.</CardEmpty>
        )}
        <div className="td-statrow td-statrow--3">
          <Stat label="In approval" value={h.pending} />
          <Stat label="Pass rate" value={h.passRate} percent note="Of results released" />
          <Stat
            label="Days to decision"
            value={h.avgApproval}
            decimals={1}
            note="Average, submission to decision"
          />
        </div>
      </AreaCard>

      <AreaCard
        area="rewards"
        icon="wallet"
        title="External spend by month"
        hint="Committed and in-approval session costs, by session month"
        className="td-span-7"
      >
        {d.spendByMonth.length ? (
          <>
            <ol className="th-hx-cols" aria-label="External spend by month">
              {d.spendByMonth.map((m) => (
                <li key={m.month} title={`${monthLabel(m.month)}: ${sar(m.amount)}`}>
                  <small aria-hidden="true">{compact.format(m.amount)}</small>
                  <span className="th-hx-cols__track" aria-hidden="true">
                    <i style={{ height: `${Math.max(3, (m.amount / peakSpend) * 100)}%` }} />
                  </span>
                  <span>{monthLabel(m.month)}</span>
                  <span className="td-sr">{sar(m.amount)}</span>
                </li>
              ))}
            </ol>
            <div className="td-statrow td-statrow--2">
              <Stat label="Committed spend" value={sar(h.spend)} />
              <Stat
                label="Busiest month"
                value={busiest ? monthLabel(busiest.month) : null}
                note={busiest ? sar(busiest.amount) : undefined}
              />
            </div>
          </>
        ) : (
          <CardEmpty icon="wallet">No external training spend is committed yet.</CardEmpty>
        )}
      </AreaCard>

      <AreaCard
        area="catalog"
        icon="clock"
        title="Training hours by position"
        hint="Delivered, and still in the pipeline"
        className="td-span-7"
      >
        {d.hoursByPosition.length ? (
          <>
            <ul className="td-legend td-legend--inline" aria-label="Legend">
              <li style={{ '--s': 'var(--td-catalog)' }}>
                <i aria-hidden="true" />
                <span>Delivered</span>
                <b>{Math.round(delivered)} h</b>
              </li>
              <li style={{ '--s': 'color-mix(in srgb, var(--td-catalog) 35%, transparent)' }}>
                <i aria-hidden="true" />
                <span>Pipeline</span>
                <b>{Math.round(pipeline)} h</b>
              </li>
            </ul>
            <ul className="th-hx-bars">
              {d.hoursByPosition.map((x) => (
                <li key={x.position}>
                  <span className="th-hx-bars__name" title={x.position}>
                    {x.position}
                  </span>
                  <span
                    className="th-hx-bars__track"
                    role="img"
                    aria-label={`${x.position}: ${Math.round(x.delivered)} hours delivered, ${Math.round(x.pipeline)} in the pipeline`}
                  >
                    <i style={{ width: `${(x.delivered / peakHours) * 100}%` }} />
                    <i
                      className="th-hx-bars__soft"
                      style={{ width: `${(x.pipeline / peakHours) * 100}%` }}
                    />
                  </span>
                  <b>{Math.round(x.delivered + x.pipeline)} h</b>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <CardEmpty icon="clock">No training hours delivered or planned yet.</CardEmpty>
        )}
      </AreaCard>

      <AreaCard
        area="matrix"
        icon="gauge"
        title="Readiness by position"
        hint="Average against the approved profile, lowest first"
        className="td-span-5"
      >
        {d.readiness.length ? (
          <ul className="th-hx-bars">
            {d.readiness.map((x) => (
              <li key={x.position}>
                <span className="th-hx-bars__name" title={x.position}>
                  {x.position}
                  <small>{x.people === 1 ? '1 person' : `${x.people} people`}</small>
                </span>
                <span
                  className="th-hx-bars__track"
                  role="img"
                  aria-label={`${x.position}: ${x.readiness}% ready`}
                  style={{
                    '--a': `var(--td-${x.readiness >= 80 ? 'good' : x.readiness >= 60 ? 'wait' : 'bad'})`,
                  }}
                >
                  <i style={{ width: `${Math.min(100, x.readiness)}%` }} />
                </span>
                <b>{x.readiness}%</b>
              </li>
            ))}
          </ul>
        ) : (
          <CardEmpty icon="gauge">No employees are mapped to a position profile yet.</CardEmpty>
        )}
      </AreaCard>

      <AreaCard
        area="team"
        icon="target"
        title="Skill demand vs upcoming seats"
        hint="Employees with a gap per skill, critical gaps and free seats in scheduled sessions"
        className="td-span-12"
      >
        {d.demand.length ? (
          <DemandTable rows={d.demand} />
        ) : (
          <CardEmpty icon="circle-check">Nobody in scope has an open skill gap.</CardEmpty>
        )}
      </AreaCard>
    </div>
  )
}

function DemandTable({ rows }) {
  return (
    <div className="th-hx-table-wrap">
      <table className="th-hx-table">
        <thead>
          <tr>
            <th scope="col">Skill</th>
            <th scope="col">People with a gap</th>
            <th scope="col">Critical</th>
            <th scope="col">Free seats</th>
            <th scope="col">Seat coverage</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => {
            const covered = percentOf(Math.min(x.seats, x.people), x.people) ?? 0
            const tone = x.seats >= x.people ? 'good' : x.seats > 0 ? 'watch' : 'act'
            return (
              <tr key={x.skillId}>
                <th scope="row">{x.skillName}</th>
                <td>{x.people}</td>
                <td className={x.critical ? 'th-hx-bad' : 'th-hx-muted'}>{x.critical || '–'}</td>
                <td>{x.seats}</td>
                <td>
                  <span className="th-hx-coverage">
                    <span className="th-hx-track" aria-hidden="true">
                      <i style={{ width: `${covered}%` }} />
                    </span>
                    <span className={`td-pill td-pill--${tone}`}>
                      {tone === 'good'
                        ? 'Covered'
                        : tone === 'watch'
                          ? `Short by ${x.people - x.seats}`
                          : 'No seats'}
                    </span>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
