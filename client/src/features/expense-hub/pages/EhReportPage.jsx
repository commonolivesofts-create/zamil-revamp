import { Link, useNavigate, useParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import EhPage from '../components/EhPage.jsx'
import ReportRecord from '../components/ReportRecord.jsx'
import { EH_PATHS } from '../expenseHubPaths.js'

const ActionLinks = (
  <>
    <Link className="btn-secondary zrv-hr-btn" to={EH_PATHS.reports}>
      <OrvexaIcon name="arrow-left" size={16} /> All reports
    </Link>
    <Link className="btn-secondary zrv-hr-btn" to={EH_PATHS.expenses}>
      <OrvexaIcon name="receipt" size={16} /> My expenses
    </Link>
  </>
)

// One report by its address: the link in every Expense Hub mail opens here.
export default function EhReportPage() {
  const { reportId } = useParams()
  const navigate = useNavigate()
  const valid = Number.isSafeInteger(Number(reportId)) && Number(reportId) > 0
  return (
    <EhPage
      title="Expense report"
      subtitle="Its expenses and receipts, where it is and who has it now."
      actions={ActionLinks}
    >
      {valid ? (
        <ReportRecord
          key={reportId}
          reportId={Number(reportId)}
          onGone={() => navigate(EH_PATHS.reports, { replace: true })}
        />
      ) : (
        <EmptyState kind="missing" title="This report does not exist" />
      )}
    </EhPage>
  )
}
