// Setup → Approval routing. The hub's own workflow editor (/setup/workflow) is not part of the
// Zamil app: training request approvals are routed by Workflow Manager V2.
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { TH_PATHS } from '../../trainingHubPaths.js'
import { ThCard } from '../delivery/deliveryKit.jsx'

const POINTS = Object.freeze([
  [
    'workflow',
    'One approval engine',
    'Training requests use the TRAINING_REQUEST form in Workflow Manager V2, like every other HR approval.',
  ],
  [
    'git-branch',
    'Running requests keep their route',
    'A changed route applies to new requests. Requests already in approval keep the route they started with.',
  ],
  [
    'user-check',
    'Approvers and delegations',
    'Approvers act from their approvals inbox; delegations cover planned absences.',
  ],
])

export default function SetupRouting() {
  return (
    <ThCard
      title="Training request approval route"
      hint="New training requests are routed by Workflow Manager V2."
      icon="workflow"
      actions={
        <>
          <Link className="btn-secondary zrv-hr-btn" to={TH_PATHS.approvals}>
            <OrvexaIcon name="inbox" size={16} /> Approvals & delegations
          </Link>
          <Link className="btn-primary zrv-hr-btn" to="/workflow-manager-v2/workflows">
            <OrvexaIcon name="external-link" size={16} /> Open Workflow Manager V2
          </Link>
        </>
      }
    >
      <ul className="th-ds-points">
        {POINTS.map(([icon, title, text]) => (
          <li key={title}>
            <span className="zrv-hr-bubble" aria-hidden="true">
              <OrvexaIcon name={icon} size={17} />
            </span>
            <span>
              <b>{title}</b>
              <small>{text}</small>
            </span>
          </li>
        ))}
      </ul>
    </ThCard>
  )
}
