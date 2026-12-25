import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { fmtMoney } from '../ehFormat.js'
import { claimsService } from '../services/claimsService.js'
import { EhPill } from './EhBits.jsx'

const KIND = Object.freeze({
  EXPENSE: 'Expense (net of VAT)',
  INPUT_VAT: 'Input VAT',
  EMPLOYEE_LIABILITY: 'Employee, net payable',
  ADVANCE_CLEARING: 'Advance clearing',
  CARD_PAYABLE: 'Card issuer payable',
})

/** The journal Oracle Fusion will get for a report. `version` reloads it after a change. */
export default function AccountingPreview({ reportId, version }) {
  const preview = useResource(`expense-hub:accounting:${reportId}:${version ?? ''}`, (signal) =>
    claimsService.accountingPreview(reportId, signal),
  )
  return (
    <ResourceState
      resource={preview}
      label="the accounting preview"
      loadingVariant="inline"
      isEmpty={(data) => !data.lines.length}
      empty="Nothing to post yet. The entries appear when the report has an amount."
    >
      {(data) => (
        <div className="eh-journal-wrap" tabIndex={0} role="group" aria-label="Accounting preview">
          <table className="eh-journal">
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col">Debit</th>
                <th scope="col">Credit</th>
              </tr>
            </thead>
            <tbody>
              {data.lines.map((line) => (
                <tr key={`${line.side}-${line.kind}-${line.account}`}>
                  <th scope="row">
                    {KIND[line.kind] ?? line.kind}
                    <small>
                      {line.account}
                      {line.accountName ? ` · ${line.accountName}` : ''}
                    </small>
                  </th>
                  <td>{line.side === 'DR' ? fmtMoney(line.amountSar) : ''}</td>
                  <td>{line.side === 'CR' ? fmtMoney(line.amountSar) : ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">
                  Total{' '}
                  <EhPill tone={data.balanced ? 'ok' : 'bad'}>
                    {data.balanced ? 'Balanced' : 'Not balanced'}
                  </EhPill>
                </th>
                <td>{fmtMoney(data.totalDr)}</td>
                <td>{fmtMoney(data.totalCr)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="eh-quiet">
            Preview: Oracle Fusion creates the accounting. Nothing is posted.
          </p>
        </div>
      )}
    </ResourceState>
  )
}
