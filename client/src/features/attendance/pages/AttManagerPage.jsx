// Manager View (CI3 /manager): the signed-in line manager's direct reports with today's status and
// this payroll period's figures, and the requests waiting for a decision (GET /attendance/manager,
// own team only; anyone without a team gets 403). Read only: Approve / Deny stay in the standalone
// Attendance System until leave decisions move to Workflow Manager V2 (merge decision D6).
import { useResource } from '@/features/security-administration/useAdminData.js'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import AttPage from '../components/AttPage.jsx'
import { display, numberFormat } from '../attFormat.js'
import { attendanceService } from '../attendanceService.js'
import '@/styles/attendance-manager.css'

const TODAY_TONE = Object.freeze({ present: 'good', late: 'warn', absent: 'bad', leave: 'neutral' })
const DECISIONS_NOTE =
  'Decisions: use the Attendance System until approvals move to Workflow Manager V2.'

/** CI3 "This Period" cell: absences first, then late days, then overtime, else 0. */
function periodText(e) {
  const absences = Math.trunc(e.periodAbsenceDays)
  if (absences > 0) return `${numberFormat(absences)} ${absences === 1 ? 'absence' : 'absences'}`
  if (e.periodLateDays > 0) return `${numberFormat(e.periodLateDays)} late days`
  if (parseFloat(e.periodOvertimeHours || '0') > 0) return `${e.periodOvertimeHours} OT hrs`
  return '0'
}

const initials = (name) =>
  (name ?? '')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0].toUpperCase())
    .join('')
    .slice(0, 2)

export default function AttManagerPage() {
  const view = useResource('attendance:manager', (signal) => attendanceService.managerView(signal))
  const data = view.data
  const subtitle = data
    ? `Payroll period ${data.period.fromLabel} – ${data.period.toLabel} · Today: ${data.period.todayLabel}`
    : 'Your direct reports: today’s status, this period’s figures and pending leave requests.'

  return (
    <AttPage title="Manager View" subtitle={subtitle}>
      {view.status === 'error' ? (
        <div className="zrv-admin-state zrv-admin-state--error" role="alert">
          <p>
            {view.error?.status === 403
              ? 'Manager View is available to line managers only.'
              : 'The manager view could not be loaded.'}
          </p>
          {view.error?.status !== 403 && (
            <button type="button" className="btn-secondary" onClick={view.reload}>
              Retry
            </button>
          )}
        </div>
      ) : !data ? (
        <p className="zrv-admin-state" role="status">
          Loading manager view…
        </p>
      ) : (
        <ManagerView data={data} />
      )}
    </AttPage>
  )
}

function ManagerView({ data }) {
  const tiles = [
    ['Team Size', data.summary.teamSize],
    ['Present Today', data.summary.presentToday],
    ['Late Today', data.summary.lateToday],
    ['Absent Today', data.summary.absentToday],
    ['Pending Approvals', data.summary.pendingApprovals],
  ]
  return (
    <div className="att-mgr">
      {!data.ebsAvailable && (
        <p className="zrv-admin-feedback zrv-admin-feedback--error" role="alert">
          {data.ebsMessage} Today&apos;s status and this period&apos;s late days and overtime are
          not shown.
        </p>
      )}
      <section className="zrv-hr-rp-kpis att-mgr__kpis" aria-label="Team summary">
        {tiles.map(([label, value], index) => (
          <div key={label} className="zrv-hr-rp-kpi" style={{ '--i': index }}>
            <small>{label}</small>
            <b>{numberFormat(value)}</b>
          </div>
        ))}
      </section>
      <div className="att-mgr__grid">
        <section className="zrv-ir-card att-mgr__card" aria-labelledby="att-mgr-team">
          <header className="zrv-ir-card__head">
            <h2 id="att-mgr-team">My Team</h2>
          </header>
          <p className="att-mgr__note">
            Today&apos;s status and this period&apos;s rollups, pulled from Timesheet.
          </p>
          {data.employees.length === 0 ? (
            <p className="zrv-admin-state">No employees found for this department.</p>
          ) : (
            <div className="att-mgr__tablewrap">
              <table className="att-mgr__table">
                <thead>
                  <tr>
                    <th scope="col">Employee</th>
                    <th scope="col">Today</th>
                    <th scope="col">This Period</th>
                    <th scope="col">Pending</th>
                  </tr>
                </thead>
                <tbody>
                  {data.employees.map((e) => (
                    <tr key={e.empNo}>
                      <td data-label="Employee">
                        <span className="att-mgr__person">
                          <span className="att-mgr__avatar" aria-hidden="true">
                            {initials(e.fullName)}
                          </span>
                          <span>
                            {e.fullName ?? e.empNo}
                            <small>{display(e.jobTitle)}</small>
                          </span>
                        </span>
                      </td>
                      <td data-label="Today">
                        <Badge tone={TODAY_TONE[e.todayStatus.key] ?? 'neutral'}>
                          {e.todayStatus.label}
                        </Badge>
                      </td>
                      <td data-label="This Period">{periodText(e)}</td>
                      <td data-label="Pending">
                        {e.pendingCount > 0 ? (
                          <Badge tone="warn">{`${numberFormat(e.pendingCount)} pending`}</Badge>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="zrv-ir-card att-mgr__card" aria-labelledby="att-mgr-approvals">
          <header className="zrv-ir-card__head">
            <h2 id="att-mgr-approvals">Approval Queue</h2>
          </header>
          <p className="att-mgr__note att-mgr__note--info" role="note">
            {DECISIONS_NOTE}
          </p>
          {data.approvals.length === 0 ? (
            <p className="zrv-admin-state">No pending requests.</p>
          ) : (
            <ul className="att-mgr__approvals">
              {data.approvals.map((a) => (
                <li key={`${a.empNo}-${a.leaveStartDate}-${a.leaveEndDate}`}>
                  <div>
                    <strong>
                      {a.fullName || a.empNo} - {a.leaveType || 'Leave'}
                    </strong>
                    <small>
                      {a.leaveStartDate} to {a.leaveEndDate}
                      {a.totalDays ? ` | ${a.totalDays} day(s)` : ''}
                    </small>
                  </div>
                  <Badge tone="warn">{display(a.approvalStatus)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
