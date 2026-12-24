// Manager View (CI3 /manager): the signed-in line manager's direct reports with today's status and
// this payroll period's figures, and the requests waiting for a decision (GET /attendance/manager,
// own team only; anyone without a team gets 403). Read only: Approve / Deny stay in the standalone
// Attendance System until leave decisions move to Workflow Manager V2 (merge decision D6).
// Without the biometric punches the page says "Not available", never "absent" (attManager.js).
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { Badge, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { Card, Hero } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import AttPage from '../components/AttPage.jsx'
import { display, numberFormat } from '../attFormat.js'
import {
  managerTiles,
  needsAttention,
  periodOf,
  punchesAvailable,
  requestDates,
  todayOf,
} from '../attManager.js'
import { attendanceService } from '../attendanceService.js'
import '@/styles/hr-insight-report.css'
import '@/styles/report-table.css'
import '@/styles/attendance-manager.css'

const DECISIONS_NOTE =
  'Decisions: use the Attendance System until approvals move to Workflow Manager V2.'

const initials = (name) =>
  (name ?? '')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0].toUpperCase())
    .join('')
    .slice(0, 2)

export default function AttManagerPage() {
  const view = useResource('attendance:manager', (signal) => attendanceService.managerView(signal))
  const period = view.data?.period
  const subtitle = period?.fromLabel
    ? `Payroll period ${period.fromLabel} – ${display(period.toLabel)} · Today: ${display(period.todayLabel)}`
    : 'Your direct reports: today’s status, this period’s figures and pending leave requests.'

  return (
    <AttPage title="Manager View" subtitle={subtitle}>
      {view.error?.status === 403 ? (
        <section className="zrv-ir zrv-ir-card">
          <EmptyState
            icon="lock"
            title="Manager View is available to line managers only"
            text="It opens for employees who have direct reports in the HR system."
          />
        </section>
      ) : (
        <ResourceState
          resource={view}
          label="manager view"
          isEmpty={() => false}
          loadingVariant="table"
          skeletonColumns={4}
          skeletonFilters={false}
        >
          {(data) => <ManagerView data={data ?? {}} />}
        </ResourceState>
      )}
    </AttPage>
  )
}

/** A figure or status that cannot be known without the punches. */
const NotAvailable = () => (
  <>
    <span aria-hidden="true">—</span>
    <span className="zrv-hr-sr">Not available</span>
  </>
)

function ManagerView({ data }) {
  const punches = punchesAvailable(data)
  const employees = data.employees ?? []
  const approvals = data.approvals ?? []
  return (
    <div className="zrv-ir zrv-ir--fitted zrv-ir--responsive att-mgr">
      {!punches && (
        <p className="att-mgr__notice" role="status">
          <OrvexaIcon name="triangle-alert" size={16} />
          <span>
            {data.ebsMessage ?? 'Biometric punches are not available right now.'} Today&apos;s
            status and this period&apos;s late days and overtime are not shown.
          </span>
        </p>
      )}
      <section className="zrv-ir-overview" aria-label="Team summary">
        {managerTiles(data).map((tile, index) => (
          <div key={tile.key} className="zrv-ir-overview__slot">
            <Card
              index={index}
              icon={tile.icon}
              label={tile.label}
              theme={tile.key === 'pending' && tile.value > 0 ? 'amber' : 'plain'}
            >
              {tile.value === null ? (
                <p className="att-mgr__na">Not available</p>
              ) : (
                <Hero value={tile.value} />
              )}
            </Card>
          </div>
        ))}
      </section>
      <div className="att-mgr__grid">
        <TeamCard employees={employees} punches={punches} />
        <ApprovalsCard approvals={approvals} />
      </div>
    </div>
  )
}

function TeamCard({ employees, punches }) {
  return (
    <section className="zrv-ir-card zrv-ir-stream" aria-labelledby="att-mgr-team">
      <header className="zrv-ir-card__head">
        <h2 id="att-mgr-team">My Team</h2>
        {punches && (
          <p className="att-mgr__sub">
            Today&apos;s status and this period&apos;s rollups, pulled from Timesheet.
          </p>
        )}
      </header>
      {employees.length === 0 ? (
        <EmptyState variant="compact" icon="users" title="No employees found for this department" />
      ) : (
        <div className="zrv-ir-tablewrap" tabIndex={0} role="region" aria-label="My Team">
          <table className="zrv-ir-table zrv-report-table att-mgr__table">
            <caption className="zrv-hr-sr">My Team</caption>
            <thead>
              <tr>
                <th scope="col">Employee</th>
                <th scope="col">Today</th>
                <th scope="col">This Period</th>
                <th scope="col">Pending</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((e) => {
                const today = todayOf(e, punches)
                const period = periodOf(e, punches)
                return (
                  <tr key={e.empNo} className={needsAttention(e) ? 'att-mgr__row--on' : undefined}>
                    <td>
                      <span className="att-mgr__person">
                        <span className="att-mgr__avatar" aria-hidden="true">
                          {initials(e.fullName)}
                        </span>
                        <span>
                          <b>{e.fullName ?? e.empNo}</b>
                          <small>{display(e.jobTitle)}</small>
                        </span>
                      </span>
                    </td>
                    <td data-label="Today">
                      {today ? <Badge tone={today.tone}>{today.label}</Badge> : <NotAvailable />}
                    </td>
                    <td data-label="This Period">
                      <span className={`att-mgr__fig att-mgr__fig--${period.kind}`}>
                        {period.text}
                      </span>
                    </td>
                    <td data-label="Pending">
                      {e.pendingCount > 0 ? (
                        <Badge tone="warn">{`${numberFormat(e.pendingCount)} pending`}</Badge>
                      ) : (
                        <span className="att-mgr__fig att-mgr__fig--none">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function ApprovalsCard({ approvals }) {
  return (
    <section className="zrv-ir-card att-mgr__queue" aria-labelledby="att-mgr-approvals">
      <header className="zrv-ir-card__head">
        <h2 id="att-mgr-approvals">Approval Queue</h2>
      </header>
      {approvals.length === 0 ? (
        <EmptyState
          variant="compact"
          icon="circle-check"
          title="No pending requests"
          text="Leave requests from your team appear here."
        />
      ) : (
        <ul className="att-mgr__approvals">
          {approvals.map((a, index) => (
            <li key={`${a.empNo}-${a.leaveStartDate}-${a.leaveEndDate}-${index}`}>
              <div>
                <b>{a.fullName || a.empNo}</b>
                <span>{a.leaveType || 'Leave'}</span>
                <small>{requestDates(a)}</small>
              </div>
              <Badge tone="warn">{display(a.approvalStatus)}</Badge>
            </li>
          ))}
        </ul>
      )}
      <p className="zrv-hr-note att-mgr__decisions" role="note">
        {DECISIONS_NOTE}
      </p>
    </section>
  )
}
