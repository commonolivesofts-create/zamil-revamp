import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import EhPage from '../components/EhPage.jsx'
import { EhPill, StageTrack, StatusPill } from '../components/EhBits.jsx'
import { fmtDate, fmtMoney, holderText, plural, reportTitle } from '../ehFormat.js'
import { isOpenReport } from '../ehRules.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { claimsService } from '../services/claimsService.js'

const loadOpen = (signal) =>
  claimsService.reports(signal).then((reports) => reports.filter(isOpenReport))

const nextLine = (report) => {
  if (report.infoRequested)
    return 'The approver asked you for more information. Open the report to reply.'
  if (report.status === 'REJECTED') return 'Rejected. Open the report to read why and correct it.'
  if (report.currentStep) return holderText(report.currentStep)
  if (report.status === 'READY_FOR_PAYMENT') return 'With Finance, to be sent to Oracle Fusion.'
  if (report.status === 'INVOICED') return 'Invoiced in Oracle Fusion, waiting for payment.'
  return ''
}

export default function EhStatusPage() {
  return (
    <EhPage
      title="Claim status"
      subtitle="Every report on its way: the step it is at, who has it and since when."
      skeleton="list"
      actions={
        <Link className="btn-secondary zrv-hr-btn" to={EH_PATHS.reports}>
          <OrvexaIcon name="files" size={16} /> All my reports
        </Link>
      }
    >
      <OpenReports />
    </EhPage>
  )
}

function OpenReports() {
  const reports = useResource('expense-hub:open-reports', loadOpen)
  return (
    <ResourceState
      resource={reports}
      label="your open reports"
      loadingVariant="list"
      empty={
        <EmptyState
          icon="route"
          title="No reports on their way"
          text="Submitted reports appear here until they are paid."
          action={
            <Link className="btn-secondary zrv-hr-btn" to={EH_PATHS.expenses}>
              My expenses
            </Link>
          }
        />
      }
    >
      {(items) => (
        <ul className="eh-tracks">
          {items.map((report) => (
            <li key={report.reportId} className="zrv-hr-card eh-track">
              <div className="eh-track__head">
                <div>
                  <h2>
                    <Link to={EH_PATHS.report(report.reportId)}>{report.purpose}</Link>
                  </h2>
                  <p>
                    {reportTitle(report)} · {plural(report.lineCount, 'expense')} · submitted{' '}
                    {fmtDate(report.submittedAt ?? report.reportDate)}
                  </p>
                </div>
                <div className="eh-track__sum">
                  <b>{fmtMoney(report.netPayableSar)}</b>
                  <span>
                    <StatusPill status={report.status} />
                    {report.infoRequested && <EhPill tone="warn">Information requested</EhPill>}
                  </span>
                </div>
              </div>
              <StageTrack status={report.status} holder={nextLine(report)} />
            </li>
          ))}
        </ul>
      )}
    </ResourceState>
  )
}
