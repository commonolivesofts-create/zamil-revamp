import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  AreaCard,
  Badge,
  Shimmer,
  Stat,
} from '@/features/hr/talent-management/talent-dashboard/TalentWidgets.jsx'
import ThMasthead from '@/features/training-hub/pages/dashboard/ThMasthead.jsx'
import {
  ActionCentre,
  BentoSkeleton,
  CardEmpty,
  CardError,
} from '@/features/training-hub/pages/dashboard/ThHrBits.jsx'
import EhPage from '../components/EhPage.jsx'
import { StageTrack } from '../components/EhBits.jsx'
import { PATHS as WF2_PATHS } from '@/features/workflow-manager-v2/wf2Model.js'
import { useExpenseHub } from '../ExpenseHubContext.js'
import {
  CONTACT_LABEL,
  EH_BREADCRUMB,
  REPORT_STATUS_LABEL,
  REPORT_STATUS_TONE,
  fmtMoney,
  fmtRelative,
  plural,
  reportTitle,
  riyadhHour,
} from '../ehFormat.js'
import { PERMISSIONS, formatHalalas, parseSar } from '../ehRules.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { useCanOpen } from '../useCanOpen.js'
import { approvalsService } from '../services/approvalsService.js'
import { claimsService } from '../services/claimsService.js'
import { profileService } from '../services/profileService.js'
import {
  attentionItems,
  greeting,
  greetingName,
  monthColumns,
  shortSar,
  topCategories,
  withAmount,
} from './home/homeModel.js'
import '@/styles/training-hub.css'
import '@/styles/hr-talent-dashboard.css'

// Expense dashboard: the signed-in person's claims, what waits for them and, for Finance, its own
// figures, in the Talent and Training dashboards' layout.
export default function EhHomePage() {
  return (
    <EhPage title="Expense dashboard" bare skeleton="dashboard">
      <Dashboard />
    </EhPage>
  )
}

// A figure: undefined while loading (shimmer), null when it could not be loaded (dash).
const figure = (resource, pick) =>
  resource.status === 'error' ? null : resource.data ? pick(resource.data) : undefined

function Dashboard() {
  const { me, can, units, reloadMe } = useExpenseHub()
  const canOpen = useCanOpen()
  const seesFinance = can(PERMISSIONS.FINANCE_DASHBOARD_VIEW)
  const payables = can(PERMISSIONS.PAYABLES_MANAGE)
  const [updatedAt, setUpdatedAt] = useState(() => new Date())

  // All independent: they load side by side.
  const employee = useResource('expense-hub:dash:employee', profileService.employeeDashboard)
  const reports = useResource('expense-hub:dash:reports', claimsService.reports)
  const finance = useResource(
    seesFinance ? 'expense-hub:dash:finance' : null,
    profileService.financeDashboard,
  )
  const waiting = useResource('expense-hub:dash:waiting', approvalsService.waiting)
  const resources = [employee, reports, finance, waiting]
  const busy = resources.some((resource) => resource.status === 'loading' || resource.refreshing)
  const refresh = () => {
    setUpdatedAt(new Date())
    reloadMe()
    for (const resource of resources) if (resource.status !== 'idle') resource.reload()
  }
  const settled = (resource, empty) =>
    resource.status === 'loading' ? undefined : (resource.data ?? empty)

  const missing = me.prerequisites.checks.filter((check) => !check.ok)
  const attention = attentionItems({
    reports: settled(reports, []),
    employee: settled(employee, null),
    finance: settled(finance, null),
    waiting: waiting.data ? waiting.data.summary : settled(waiting, null),
    payables,
  })
  const { user } = me

  return (
    <div className="td th-hx eh-home">
      <ThMasthead
        breadcrumb={EH_BREADCRUMB}
        titleLead="Expense"
        titleAccent="dashboard"
        subtitle={
          <>
            Good {greeting(riyadhHour())}, {greetingName(user.fullName)}.{' '}
            {[user.jobName, user.businessUnit, `person number ${user.personNumber}`]
              .filter(Boolean)
              .join(' · ')}
          </>
        }
        pulseLabel="Your expenses at a glance"
        pulse={[
          {
            key: 'unreported',
            icon: 'receipt',
            label: withAmount('Unreported expenses', employee.data?.unreported),
            value: figure(employee, (data) => data.unreported.count),
          },
          {
            key: 'drafts',
            icon: 'file-pen',
            label: withAmount('Draft reports', employee.data?.drafts),
            value: figure(employee, (data) => data.drafts.count),
          },
          {
            key: 'way',
            icon: 'route',
            label: 'Approved, waiting for payment',
            value: figure(employee, (data) => data.onItsWay.count),
          },
          {
            key: 'quick',
            icon: 'wallet',
            label: withAmount('Quick Pays pending', employee.data?.quickPaysPending),
            value: figure(employee, (data) => data.quickPaysPending.count),
          },
        ]}
        updatedAt={updatedAt}
        busy={busy}
        onRefresh={refresh}
        actions={
          <>
            <Link className="th-hx-ghost" to={EH_PATHS.status}>
              <OrvexaIcon name="route" size={15} />
              Claim status
            </Link>
            <Link className="td-cta" to={EH_PATHS.newExpense}>
              <OrvexaIcon name="camera" size={15} />
              New expense
            </Link>
          </>
        }
        aside={<OnItsWay resource={employee} />}
      />

      {missing.length > 0 && (
        <section className="td-card eh-blocked" aria-labelledby="eh-blocked">
          <span className="eh-blocked__icon" aria-hidden="true">
            <OrvexaIcon name="shield-alert" size={20} />
          </span>
          <div>
            <h2 id="eh-blocked">Before you can submit a report</h2>
            <p>You can prepare expenses now, but submitting needs these fixed:</p>
            <ul>
              {missing.map((check) => (
                <li key={check.code}>
                  <span>{check.message}</span>
                  {check.contact && (
                    <span className="td-pill td-pill--watch">{CONTACT_LABEL[check.contact]}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {employee.status === 'loading' && reports.status === 'loading' ? (
        <BentoSkeleton spans={['7', '5', '5', '7']} label="Loading your expense dashboard" />
      ) : (
        <div className="td-bento">
          <ReportsCard resource={reports} />
          <section className="td-card td-span-5 td-card--actions" aria-labelledby="eh-attention">
            <header className="td-actions__head">
              <h2 id="eh-attention">Needs your attention</h2>
              {canOpen(WF2_PATHS.worklist) && (
                <Link className="eh-linkbtn" to={WF2_PATHS.worklist}>
                  My approvals
                  <OrvexaIcon name="arrow-right" size={14} />
                </Link>
              )}
            </header>
            <ActionCentre
              items={attention}
              clear={
                missing.length ? (
                  'Nothing else is waiting on you.'
                ) : (
                  <>
                    Nothing is waiting on you, and you are ready to claim.{' '}
                    <Link to={EH_PATHS.newExpense}>Add an expense</Link>
                  </>
                )
              }
            />
          </section>
          <ApproverCard resource={waiting} />
          <CategoryCard resource={employee} />
          <TrendCard resource={employee} />
          {seesFinance && (
            <FinanceCard
              resource={finance}
              units={units(PERMISSIONS.FINANCE_DASHBOARD_VIEW)}
              payables={payables}
              quickPays={can(PERMISSIONS.QUICK_PAYS_MANAGE)}
              integrations={can(PERMISSIONS.INTEGRATIONS_VIEW)}
            />
          )}
        </div>
      )}
    </div>
  )
}

/** The headline: approved money on its way to the employee. */
function OnItsWay({ resource }) {
  const data = resource.data
  return (
    <section className="eh-way" aria-label="On its way to you">
      <span>On its way to you</span>
      <b>
        {data ? (
          <>
            <small>SAR</small> {fmtMoney(data.onItsWay.amountSar).slice(4)}
          </>
        ) : resource.status === 'error' ? (
          '–'
        ) : (
          <Shimmer wide />
        )}
      </b>
      {data && (
        <p>
          {data.onItsWay.count
            ? `${plural(data.onItsWay.count, 'approved report')} waiting for payment`
            : 'No approved report is waiting for payment'}
          {data.paidLast90Days.count > 0 && (
            <>
              <br />
              {fmtMoney(data.paidLast90Days.amountSar)} paid in the last 90 days
            </>
          )}
          {data.openAdvance && (
            <>
              <br />
              {fmtMoney(data.openAdvance.amountSar)} open advance
            </>
          )}
        </p>
      )}
    </section>
  )
}

/** Claims waiting for this person's decision; nothing for the many who approve none. */
function ApproverCard({ resource }) {
  const summary = resource.data?.summary
  if (resource.status !== 'error' && !summary?.count) return null
  return (
    <AreaCard
      area="rewards"
      icon="clipboard-check"
      title="Claims to approve"
      hint="Waiting for your decision"
      to={EH_PATHS.approvals}
      className="td-span-12"
    >
      {resource.status === 'error' ? (
        <CardError what="The claims waiting for you" onRetry={resource.reload} />
      ) : (
        <div className="td-statrow">
          <Stat
            label="Waiting for you"
            value={summary.count}
            note={`${fmtMoney(summary.amountSar)}, oldest ${fmtRelative(summary.oldestAt)}`}
          />
          <Stat label="Flagged" value={summary.flagged} note="Look at them first" />
          <Stat
            label="Information requested"
            value={summary.infoRequested}
            note="Not answered yet"
          />
          <Stat label="To audit" value={summary.audits} note="Chosen by the audit rules" />
        </div>
      )}
    </AreaCard>
  )
}

const TD_TONE = Object.freeze({ ok: 'td-pill--good', warn: 'td-pill--watch', bad: 'td-pill--act' })

function ReportsCard({ resource }) {
  const recent = (resource.data ?? []).slice(0, 5)
  return (
    <AreaCard
      area="appraisals"
      icon="files"
      title="My expense reports"
      hint="Your latest reports and where they are"
      to={EH_PATHS.reports}
      className="td-span-7"
    >
      {resource.status === 'error' ? (
        <CardError what="Your reports" onRetry={resource.reload} />
      ) : resource.status === 'loading' ? (
        <Waiting />
      ) : !recent.length ? (
        <CardEmpty icon="files" to={EH_PATHS.newExpense} cta="Add an expense">
          No reports yet. Add expenses, then group them into a report.
        </CardEmpty>
      ) : (
        <ul className="th-hx-list">
          {recent.map((report) => (
            <li key={report.reportId}>
              <Link
                className="th-hx-list__row eh-home-report"
                to={EH_PATHS.report(report.reportId)}
              >
                <span className="th-hx-list__main">
                  <b title={report.purpose}>{report.purpose}</b>
                  <small>{reportTitle(report)}</small>
                </span>
                <span className="eh-home-report__sum">
                  <b>{fmtMoney(report.totalSar)}</b>
                  <span
                    className={`td-pill ${TD_TONE[REPORT_STATUS_TONE[report.status]] ?? 'th-hx-pill--idle'}`}
                  >
                    {REPORT_STATUS_LABEL[report.status]}
                  </span>
                </span>
                <StageTrack status={report.status} compact />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AreaCard>
  )
}

const Waiting = () => (
  <div className="eh-waiting" aria-busy="true">
    <Shimmer wide />
    <Shimmer wide />
    <Shimmer wide />
  </div>
)
const NoSpend = () => (
  <CardEmpty icon="chart-column">Your spend shows here once you submit reports.</CardEmpty>
)

function CategoryCard({ resource }) {
  const categories = resource.data && topCategories(resource.data.spendByCategory)
  return (
    <AreaCard
      area="matrix"
      icon="chart-pie"
      title="Spend by type"
      hint="Last 90 days"
      className="td-span-5"
    >
      {resource.status === 'error' ? (
        <CardError what="Your spend" onRetry={resource.reload} />
      ) : !categories ? (
        <Waiting />
      ) : !categories.length ? (
        <NoSpend />
      ) : (
        <ul className="th-hx-bars eh-home-bars">
          {categories.map((item) => (
            <li key={item.name}>
              <span className="th-hx-bars__name" title={item.name}>
                {item.name}
              </span>
              <span className="th-hx-bars__track" aria-hidden="true">
                <i style={{ width: `${item.share}%` }} />
              </span>
              <b>{fmtMoney(formatHalalas(item.amount))}</b>
            </li>
          ))}
        </ul>
      )}
    </AreaCard>
  )
}

const scrollToEnd = (node) => {
  if (node) node.scrollLeft = node.scrollWidth
}

function TrendCard({ resource }) {
  const months = resource.data && monthColumns(resource.data.monthlyTrend)
  const empty = months && resource.data.monthlyTrend.every((item) => parseSar(item.amountSar) === 0)
  return (
    <AreaCard
      area="rewards"
      icon="trending-up"
      title="Monthly spend"
      hint="Last 12 months, in SAR"
      className="td-span-7"
    >
      {resource.status === 'error' ? (
        <CardError what="Your spend" onRetry={resource.reload} />
      ) : !months ? (
        <Waiting />
      ) : empty ? (
        <NoSpend />
      ) : (
        // Where the months do not fit (phones), the newest ones show first.
        <ol className="th-hx-cols" aria-label="Monthly spend" ref={scrollToEnd}>
          {months.map((item) => (
            <li
              key={item.month}
              title={`${item.label} ${item.month.slice(0, 4)}: ${fmtMoney(item.amountSar)}`}
            >
              <span aria-hidden="true">{shortSar(item.amountSar)}</span>
              <span className="th-hx-cols__track" aria-hidden="true">
                <i style={{ height: `${item.height}%` }} />
              </span>
              <small>
                {item.label}
                <span className="td-sr"> {fmtMoney(item.amountSar)}</span>
              </small>
            </li>
          ))}
        </ol>
      )}
    </AreaCard>
  )
}

const PIPELINE_AREA = Object.freeze({
  PENDING_APPROVAL: 'rewards',
  PENDING_AUDIT: 'catalog',
  READY_FOR_PAYMENT: 'matrix',
  INVOICED: 'appraisals',
  PAID: 'good',
})

function FinanceCard({ resource, units, payables, quickPays, integrations }) {
  const data = resource.data
  const errors = data?.integrationErrors
  const peak = Math.max(1, ...(data?.pipeline ?? []).map((item) => parseSar(item.amountSar)))
  const go = (path, children) => (payables ? <Link to={path}>{children}</Link> : children)
  return (
    <AreaCard
      area="appraisals"
      icon="landmark"
      title="Finance"
      hint={units.join(' · ')}
      to={payables ? EH_PATHS.payables : undefined}
      className="td-span-12"
      badge={
        errors &&
        (errors.last24h > 0 || errors.failingJobs.length > 0) && (
          <Badge tone="watch" icon="triangle-alert">
            {errors.last24h} failed Oracle Fusion {errors.last24h === 1 ? 'call' : 'calls'} in 24
            hours
            {errors.failingJobs.length > 0 &&
              ` · ${errors.failingJobs.map((job) => job.jobName).join(', ')}`}
          </Badge>
        )
      }
    >
      {resource.status === 'error' ? (
        <CardError what="The Finance figures" onRetry={resource.reload} />
      ) : (
        <>
          <div className="td-statrow">
            <Stat
              label={go(EH_PATHS.payablesTab('READY'), 'Ready for payment')}
              value={data && fmtMoney(data.readyForPayment.amountSar)}
              note={data && plural(data.readyForPayment.count, 'report')}
            />
            <Stat
              label={go(EH_PATHS.payablesTab('INVOICED'), 'Invoiced, not paid')}
              value={data && fmtMoney(data.invoicedUnpaid.amountSar)}
              note={data && plural(data.invoicedUnpaid.count, 'report')}
            />
            <Stat
              label={go(EH_PATHS.payablesTab('PAID'), 'Paid this month')}
              value={data && fmtMoney(data.paidThisMonth.amountSar)}
              note={data && plural(data.paidThisMonth.count, 'report')}
            />
            <Stat
              label={
                quickPays ? (
                  <Link to={EH_PATHS.quickPays}>Quick Pays to invoice</Link>
                ) : (
                  'Quick Pays to invoice'
                )
              }
              value={data?.quickPaysPending.count}
              note={data && fmtMoney(data.quickPaysPending.amountSar)}
            />
          </div>
          {data && (
            <ul className="th-hx-bars eh-home-bars" aria-label="Reports in progress">
              {data.pipeline.map((item) => (
                <li
                  key={item.status}
                  style={{ '--a': `var(--td-${PIPELINE_AREA[item.status] ?? 'matrix'})` }}
                >
                  <span className="th-hx-bars__name">
                    {REPORT_STATUS_LABEL[item.status]}
                    <small>
                      {plural(item.count, 'report')}
                      {item.status === 'PAID' && ' this month'}
                    </small>
                  </span>
                  <span className="th-hx-bars__track" aria-hidden="true">
                    <i style={{ width: `${(parseSar(item.amountSar) / peak) * 100}%` }} />
                  </span>
                  <b>{fmtMoney(item.amountSar)}</b>
                </li>
              ))}
            </ul>
          )}
          {integrations && errors?.last24h > 0 && (
            <Link className="td-card__open" to={EH_PATHS.integrations}>
              See the integrations
              <OrvexaIcon name="arrow-right" size={14} />
            </Link>
          )}
        </>
      )}
    </AreaCard>
  )
}
