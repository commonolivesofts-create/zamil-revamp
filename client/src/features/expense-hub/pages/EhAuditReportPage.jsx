import { useParams } from 'react-router'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import EhPage from '../components/EhPage.jsx'
import AuditWorkspace from './audit/AuditWorkspace.jsx'
import '@/styles/expense-hub-approvals.css'

// Open to everyone who may read the report, not only accountants: the audit of an accountant's
// own claim goes to their supervisor. The server decides who may act; others see it read-only.
export default function EhAuditReportPage() {
  const { reportId } = useParams()
  const id = Number(reportId)
  return (
    <EhPage
      title="Audit a report"
      subtitle="Check each receipt and amount, then release or reject the report."
      skeleton="detail"
    >
      {Number.isSafeInteger(id) && id > 0 ? (
        <AuditWorkspace key={id} reportId={id} />
      ) : (
        <EmptyState kind="missing" title="This report does not exist" />
      )}
    </EhPage>
  )
}
