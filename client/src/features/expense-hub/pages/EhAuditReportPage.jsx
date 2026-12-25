import { useParams } from 'react-router'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import EhPage from '../components/EhPage.jsx'
import AuditWorkspace from './audit/AuditWorkspace.jsx'
import '@/styles/expense-hub-finance.css'

// For the holders of the audit permission. Only the person whose step it is can change and decide;
// the others see the same page read-only.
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
