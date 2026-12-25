import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { PATHS as WF2_PATHS } from '@/features/workflow-manager-v2/wf2Model.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { useCanOpen } from '../useCanOpen.js'

/**
 * The signed-in person holds the open step of this report (`report.workflow.myTask`): says so and
 * leads to the page where it is decided, the audit page for an audit and the approval request for
 * every other step.
 */
export default function WaitingForYou({ report }) {
  const canOpen = useCanOpen()
  const { myTask } = report.workflow
  if (!myTask) return null
  const audit = report.permissions.canAudit
  const to = audit ? EH_PATHS.auditReport(report.reportId) : WF2_PATHS.request(myTask.instanceId)
  return (
    <section className="eh-decide" aria-label="Your decision">
      <OrvexaIcon name="clipboard-check" size={20} />
      <div>
        <b>
          {audit
            ? 'This report is waiting for your audit'
            : 'This report is waiting for your decision'}
        </b>
        <small>
          {canOpen(to)
            ? `Step: ${myTask.levelName}`
            : 'You need access to My approvals to decide. Ask your administrator for it.'}
        </small>
      </div>
      {canOpen(to) && (
        <Link className="zrv-ir-btn zrv-ir-btn--primary" to={to}>
          {audit ? 'Open the audit' : 'Review and decide'}
          <OrvexaIcon name="arrow-right" size={16} />
        </Link>
      )}
    </section>
  )
}
