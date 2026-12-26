// Overtime Requisition Slip print sheet — the CI3 slip (updateotr.php) on paper.
//
// Print-only: rendered inside .zrv-md-print-cover, which is hidden on screen and becomes the only
// printed content (styles/material-disposal-print.css). Every value comes from the saved record.
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import {
  APPROVAL_ROLES,
  DIVISION_LABEL,
  OVERTIME,
  approvalLabel,
  statusLabel,
} from './overtimeRequisition.js'

const show = (value) => (value == null || String(value).trim() === '' ? '—' : String(value))
const day = (value) => (value ? enDate(value) || show(value) : '—')

export default function OvertimePrintSheet({ record }) {
  if (!record) return null
  return (
    <article
      className="zrv-md-print zrv-otr-print"
      aria-label={`${OVERTIME.title} ${show(record.reference)}`}
    >
      <header className="zrv-md-print__brand zrv-otr-print__brand">
        <img src="/zamil-logo.png" width="398" height="157" alt="Zamil Plastics" />
        <h1>{OVERTIME.title}</h1>
      </header>

      <table className="zrv-md-print__grid">
        <tbody>
          <tr>
            <th>Division</th>
            <td>{DIVISION_LABEL[record.division] ?? show(record.division)}</td>
            <th>Ref #</th>
            <td>{show(record.reference)}</td>
          </tr>
          <tr>
            <th>From</th>
            <td>{show(record.from)}</td>
            <th>To</th>
            <td>{show(record.to)}</td>
          </tr>
          <tr>
            <th>Created on</th>
            <td>{day(record.created)}</td>
            <th>Status</th>
            <td>{statusLabel(record.status)}</td>
          </tr>
        </tbody>
      </table>

      <table className="zrv-md-print__grid zrv-md-print__lines">
        <thead>
          <tr>
            <th>S/N</th>
            <th>Emp no</th>
            <th>Name</th>
            <th>Department</th>
            <th>Job assignment</th>
            <th>Work assignment</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>
          {record.lines.map((line, index) => (
            <tr key={line.line ?? index}>
              <td>{line.line ?? index + 1}</td>
              <td>{show(line.employeeNumber)}</td>
              <td>{show(line.name)}</td>
              <td>{show(line.department)}</td>
              <td>{show(line.jobAssignment)}</td>
              <td>{show(line.workAssignment)}</td>
              <td className="zrv-md-print__num">{day(line.date)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="zrv-md-print__signs zrv-otr-print__signs">
        {APPROVAL_ROLES.map(([key, role]) => (
          <div key={key}>
            <b>{role}</b>
            <span className="zrv-md-print__status">{approvalLabel(record.approvals?.[key])}</span>
          </div>
        ))}
      </div>

      <footer className="zrv-md-print__foot">
        Status: {statusLabel(record.status)} · This is a computer-generated document. No signature
        is required.
      </footer>
    </article>
  )
}
