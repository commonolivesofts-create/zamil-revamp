import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ThCard } from '@/features/training-hub/pages/delivery/deliveryKit.jsx'
import { PATHS as WF2_PATHS } from '@/features/workflow-manager-v2/wf2Model.js'
import { useCanOpen } from '../../useCanOpen.js'

const USER_ROLES = '/security/user-roles'
const POINTS = Object.freeze([
  [
    'workflow',
    'Who approves',
    'The steps of the expense claim workflow in Workflow Manager V2. A changed route applies to reports submitted after it.',
  ],
  [
    'shield-check',
    'Who audits',
    'The last step of that workflow. The audit rules decide which reports are checked in full there.',
  ],
  [
    'users-round',
    'Who may do what',
    'Roles in Security Administration. A role can be limited to business units when it is given to someone.',
  ],
])

/** Where approvals and access are set, now that Expense Hub has no settings of its own for them. */
export default function ApprovalRouting() {
  const canOpen = useCanOpen()
  const links = [
    canOpen(USER_ROLES) && [USER_ROLES, 'users-round', 'Open user roles'],
    canOpen(WF2_PATHS.workflows) && [WF2_PATHS.workflows, 'git-branch', 'Open the workflows'],
  ].filter(Boolean)
  return (
    <ThCard
      title="Approval routing and access"
      icon="workflow"
      hint="These are not set in Expense Hub."
      actions={links.map(([to, icon, label]) => (
        <Link key={to} className="btn-secondary zrv-hr-btn" to={to}>
          <OrvexaIcon name={icon} size={16} /> {label}
        </Link>
      ))}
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
