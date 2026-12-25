import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { ThCard } from '@/features/training-hub/pages/delivery/deliveryKit.jsx'
import EhPage from '../../components/EhPage.jsx'
import { EhPill } from '../../components/EhBits.jsx'
import { useExpenseHub } from '../../ExpenseHubContext.js'
import { PERMISSIONS } from '../../ehRules.js'
import { plural } from '../../ehFormat.js'
import { setupService } from '../../services/setupService.js'
import ApprovalRuleDialog from './ApprovalRuleDialog.jsx'
import { CHAINS, approverText, chainSteps, whenText } from './approvalRuleModel.js'
import { ViewOnly } from './SetupBits.jsx'

export default function EhApprovalRulesPage() {
  return (
    <EhPage
      title="Approval rules"
      subtitle="Who approves a claim, in which order. Changes apply to reports submitted from now on."
      skeleton="split"
    >
      <ApprovalRules />
    </EhPage>
  )
}

const load = (signal) =>
  Promise.all([setupService.approvalRules(signal), setupService.options(signal)]).then(
    ([rules, options]) => ({
      rules,
      threshold: options.find((option) => option.optionKey === 'CEO_THRESHOLD_SAR')?.optionValue,
    }),
  )

function ApprovalRules() {
  const canManage = useExpenseHub().can(PERMISSIONS.SETUP_MANAGE)
  const resource = useResource('expense-hub:approval-rules', load, { preserveDataOnError: true })
  // { chain, rule } while the dialog is open; `rule` is null for a new step.
  const [editing, setEditing] = useState(null)
  return (
    <ResourceState resource={resource} label="the approval rules" loadingVariant="split">
      {({ rules, threshold }) => (
        <div className="th-ds-work">
          <ViewOnly canManage={canManage} />
          {CHAINS.map((chain) => (
            <Chain
              key={chain.code}
              chain={chain}
              steps={chainSteps(rules, chain.code)}
              threshold={threshold}
              canManage={canManage}
              onEdit={(rule) => setEditing({ chain, rule })}
            />
          ))}
          {editing && (
            <ApprovalRuleDialog
              chain={editing.chain}
              rule={editing.rule}
              steps={chainSteps(rules, editing.chain.code)}
              threshold={threshold}
              onChanged={resource.reload}
              onClose={() => setEditing(null)}
            />
          )}
        </div>
      )}
    </ResourceState>
  )
}

function Chain({ chain, steps, threshold, canManage, onEdit }) {
  const active = steps.filter((step) => step.active).length
  return (
    <ThCard
      title={chain.title}
      count={plural(active, 'active step')}
      hint={chain.text}
      icon="workflow"
      actions={
        canManage && (
          <button type="button" className="zrv-ir-btn" onClick={() => onEdit(null)}>
            <OrvexaIcon name="plus" size={16} />
            Add step
            <span className="zrv-hr-sr"> to {chain.title}</span>
          </button>
        )
      }
    >
      {steps.length === 0 ? (
        <p className="eh-quiet">No steps yet. Claims cannot be submitted without one.</p>
      ) : (
        <ol className="eh-su-steps">
          {steps.map((step) => (
            <li key={step.ruleId} className={step.active ? undefined : 'eh-su-is-off'}>
              <span className="eh-su-steps__n">
                <span className="zrv-hr-sr">Step </span>
                {step.seq}
              </span>
              <div className="eh-su-steps__what">
                <b>{step.stepName}</b>
                <small>{approverText(step)}</small>
              </div>
              <span className="eh-su-steps__when">{whenText(step, threshold)}</span>
              <span className="eh-su-pills">
                {step.isAuditStep && <EhPill>Audit</EhPill>}
                <EhPill tone={step.active ? 'ok' : undefined}>
                  {step.active ? 'Active' : 'Inactive'}
                </EhPill>
              </span>
              {canManage && (
                <button
                  type="button"
                  className="zrv-ir-btn zrv-ir-btn--utility"
                  title={`Edit ${step.stepName}`}
                  aria-label={`Edit ${step.stepName}, ${chain.title}`}
                  onClick={() => onEdit(step)}
                >
                  <OrvexaIcon name="pencil" size={15} />
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </ThCard>
  )
}
