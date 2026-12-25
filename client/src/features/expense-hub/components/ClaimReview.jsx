import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Panel, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { fmtMoney, plural } from '../ehFormat.js'
import { flaggedLines } from '../reportModel.js'
import { claimsService } from '../services/claimsService.js'
import AccountingPreview from './AccountingPreview.jsx'
import { EhNote } from './EhBits.jsx'
import ReportLines from './ReportLines.jsx'
import '@/styles/hr-recruitment.css'
import '@/styles/expense-hub.css'

/**
 * What an approver decides on, beside the decision: the claim's expenses with their receipts and
 * policy warnings, its totals and its accounting. Works outside an EhPage, because an approver may
 * have no Expense Hub profile of their own.
 */
export default function ClaimReview({ reportId }) {
  const claim = useResource(`expense-hub:claim-review:${reportId}`, (signal) =>
    claimsService.report(reportId, signal),
  )
  const [accounting, setAccounting] = useState(false)
  return (
    <Panel
      title="Expenses in this claim"
      description="Check the receipts and warnings before you decide."
    >
      <ResourceState resource={claim} label="the claim" loadingVariant="list">
        {(report) => {
          const flagged = flaggedLines(report.lines)
          return (
            <div className="zrv-hr eh-page">
              <div className="eh-figure">
                <span>
                  <b>{fmtMoney(report.netPayableSar)}</b>
                  <small>
                    Net payable · {plural(report.lineCount, 'expense')} · VAT{' '}
                    {fmtMoney(report.vatSar)}
                  </small>
                </span>
              </div>
              {flagged.length > 0 && (
                <EhNote
                  icon="triangle-alert"
                  tone="warn"
                  title={`${plural(flagged.length, 'expense')} to look at`}
                >
                  <p>The warnings are shown under each expense.</p>
                </EhNote>
              )}
              <ReportLines lines={report.lines} />
              <button
                type="button"
                className="zrv-ir-btn eh-start"
                aria-expanded={accounting}
                onClick={() => setAccounting((value) => !value)}
              >
                <OrvexaIcon name={accounting ? 'chevron-up' : 'chevron-down'} size={15} />
                {accounting ? 'Hide accounting' : 'Show accounting'}
              </button>
              {accounting && <AccountingPreview reportId={reportId} version={report.version} />}
            </div>
          )
        }}
      </ResourceState>
    </Panel>
  )
}
