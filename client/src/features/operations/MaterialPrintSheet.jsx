// Material Disposal / Recycle print sheet — the CI3 paper form (mdf.php / update-mdf.php).
//
// Print-only: rendered inside .zrv-md-print-cover, which is hidden on screen and becomes the only
// printed content (styles/material-disposal-print.css). Every value comes from the saved record;
// costs and finance values stay masked as on the CI3 form for the requester.
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { DIVISION_LABEL, TYPE_LABEL } from './disposalDraft.js'

const MASK = '***'
const STATUS_TEXT = {
  Draft: 'Draft',
  Inprocess: 'In process',
  Accepted: 'Approved',
  Approved: 'Approved',
  Rejected: 'Rejected',
}
const show = (value) => (value == null || String(value).trim() === '' ? '—' : String(value))

/** Approval blocks in CI3 order; QHSE only on the routes that include it. */
function signatures(form, record) {
  const status = STATUS_TEXT[record.status] ?? show(record.status)
  const pending =
    record.status === 'Draft'
      ? 'Draft'
      : record.status === 'Accepted' || record.status === 'Approved'
        ? 'Approved'
        : ''
  return [
    ['Requested by', status === 'Draft' ? 'Draft' : 'Submitted', record.requester],
    ['Reviewed by (direct manager)', pending, record.manager],
    ...(form.skipsQhse.includes(record.type) ? [] : [['QHSE manager', pending, '']]),
    ['DGM / Operations manager', pending, ''],
    ['Senior accountant', pending, ''],
    ['Finance manager', pending, ''],
    ['General manager (disposal approval)', pending, ''],
  ]
}

export default function MaterialPrintSheet({ form, record }) {
  if (!record) return null
  const { control } = form
  return (
    <article className="zrv-md-print" aria-label={`${form.title} ${show(record.reference)}`}>
      <header className="zrv-md-print__brand">
        <img src="/zamil-logo.png" width="398" height="157" alt="Zamil Plastics" />
      </header>

      <table className="zrv-md-print__control">
        <tbody>
          <tr>
            <th>Title</th>
            <td colSpan="3">{form.title}</td>
            <th>Pages</th>
            <td>Page 1 of 1</td>
          </tr>
          <tr>
            <th>Control number</th>
            <td>{control.number}</td>
            <th>Version</th>
            <td>{control.version}</td>
            <th>Revision date</th>
            <td>{control.revised}</td>
          </tr>
        </tbody>
      </table>

      <table className="zrv-md-print__grid">
        <tbody>
          <tr>
            <th>Type</th>
            <th>Division</th>
            <th>Date</th>
            <th>Ref #</th>
          </tr>
          <tr>
            <td>{TYPE_LABEL[record.type] ?? show(record.type)}</td>
            <td>{DIVISION_LABEL[record.division] ?? show(record.division)}</td>
            <td>{record.created ? enDate(record.created) : '—'}</td>
            <td>{show(record.reference)}</td>
          </tr>
          <tr>
            <th>Attachments (requester)</th>
            <td colSpan="3">
              {record.attachments?.length
                ? record.attachments.map((file) => file.fileName).join(', ')
                : 'None'}
            </td>
          </tr>
        </tbody>
      </table>

      <table className="zrv-md-print__grid zrv-md-print__lines">
        <thead>
          <tr>
            <th>S/N</th>
            <th>Code</th>
            <th>Description</th>
            <th>Sub inventory</th>
            <th className="zrv-md-print__num">Qty</th>
            <th>UoM</th>
            <th className="zrv-md-print__num">Unit cost</th>
            <th className="zrv-md-print__num">Total cost</th>
            <th>Remarks / reasons</th>
          </tr>
        </thead>
        <tbody>
          {record.lines.map((line) => (
            <tr key={line.line}>
              <td>{line.line}</td>
              <td>{show(line.code)}</td>
              <td>{show(line.description)}</td>
              <td>{show(line.subinventory)}</td>
              <td className="zrv-md-print__num">{show(line.quantity)}</td>
              <td>{show(line.unit)}</td>
              <td className="zrv-md-print__num">{MASK}</td>
              <td className="zrv-md-print__num">{MASK}</td>
              <td>{show(line.remarks)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="zrv-md-print__grid">
        <thead>
          <tr>
            <th>Finance department</th>
            <th>Value</th>
            <th>Comments</th>
          </tr>
        </thead>
        <tbody>
          {['Book value (SAR)', 'Value (SAR)', 'Gain / loss'].map((label) => (
            <tr key={label}>
              <th>{label}</th>
              <td>{MASK}</td>
              <td />
            </tr>
          ))}
          <tr>
            <th>Require EMT and EVP for group approval</th>
            <td colSpan="2">{show(record.groupApproval)}</td>
          </tr>
        </tbody>
      </table>

      <div className="zrv-md-print__signs">
        {signatures(form, record).map(([role, status, name]) => (
          <div key={role}>
            <b>{role}</b>
            <span className="zrv-md-print__status">{status || ' '}</span>
            <span>{name || ' '}</span>
          </div>
        ))}
      </div>

      <footer className="zrv-md-print__foot">
        Status: {STATUS_TEXT[record.status] ?? show(record.status)} · This is a computer-generated
        document. No signature is required.
      </footer>
    </article>
  )
}
