import { AttFormDialog } from '@/features/attendance/components/AttSetupUi.jsx'
import { useAttForm } from '@/features/attendance/attSetup.js'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { fmtMoney } from '../../ehFormat.js'
import { setupService } from '../../services/setupService.js'
import {
  CONDITION_LABEL,
  RULE_FIELDS,
  SOURCE_LABEL,
  canBeAudit,
  ruleBody,
  ruleDraft,
  ruleProblems,
} from './approvalRuleModel.js'
import { SwitchField } from './SetupBits.jsx'
import { ROLE_LABEL } from './setupModel.js'
import { useSetupSave } from './useSetupSave.js'

const optionsOf = (labels) =>
  Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ))

/** Adds a step to `chain`, or changes `rule`. `steps`: the chain's stored steps. */
export default function ApprovalRuleDialog({ chain, rule, steps, threshold, onChanged, onClose }) {
  const form = useAttForm(() => ruleDraft(rule, steps))
  const { values, set, bind, errors } = form
  const { pending, problem, save } = useSetupSave(onChanged, form.setErrors)

  const submit = async () => {
    const problems = ruleProblems(values, { rule, steps })
    form.setErrors(problems)
    if (Object.keys(problems).length) return
    const body = ruleBody(values, { rule, chainCode: chain.code })
    const result = await save(
      () =>
        rule
          ? setupService.updateApprovalRule(rule.ruleId, body)
          : setupService.createApprovalRule(body),
      rule ? 'Step saved.' : 'Step added.',
      RULE_FIELDS,
    )
    if (result !== 'refused') onClose()
  }

  return (
    <AttFormDialog
      title={rule ? `Edit step: ${rule.stepName}` : 'Add an approval step'}
      description={`${chain.title}. Changes apply to reports submitted from now on. Approvals already running stay as they are.`}
      submitLabel={rule ? 'Save' : 'Add step'}
      pending={pending}
      formError={problem?.message}
      onSubmit={submit}
      onClose={onClose}
    >
      <HrField
        id="eh-rule-name"
        label="Step name"
        required
        error={errors.stepName}
        lengthUnit="characters"
      >
        <input
          id="eh-rule-name"
          className="ux-input zrv-hr-input"
          maxLength={60}
          data-autofocus
          {...bind('stepName')}
        />
      </HrField>
      <HrField
        id="eh-rule-seq"
        label="Order"
        required
        hint="Steps run from the lowest number to the highest."
        error={errors.seq}
      >
        <input
          id="eh-rule-seq"
          className="ux-input zrv-hr-input"
          inputMode="numeric"
          {...bind('seq')}
        />
      </HrField>
      <HrField
        id="eh-rule-source"
        label="Approver"
        required
        hint="If the approver is the claimant, the step goes to the claimant's supervisor in Oracle HCM."
      >
        <select id="eh-rule-source" className="ux-select zrv-hr-input" {...bind('approverSource')}>
          {optionsOf(SOURCE_LABEL)}
        </select>
      </HrField>
      {values.approverSource === 'ROLE' && (
        <HrField id="eh-rule-role" label="Role" required error={errors.roleCode}>
          <select id="eh-rule-role" className="ux-select zrv-hr-input" {...bind('roleCode')}>
            <option value="">Choose a role</option>
            {optionsOf(ROLE_LABEL)}
          </select>
        </HrField>
      )}
      <HrField id="eh-rule-when" label="When" required>
        <select id="eh-rule-when" className="ux-select zrv-hr-input" {...bind('conditionType')}>
          {optionsOf(CONDITION_LABEL)}
        </select>
      </HrField>
      {values.conditionType === 'TOTAL_GT' && (
        <HrField
          id="eh-rule-amount"
          label="Total above (SAR)"
          hint={`Leave empty to use the CEO threshold option${threshold ? ` (${fmtMoney(threshold)})` : ''}.`}
          error={errors.conditionAmountSar}
        >
          <input
            id="eh-rule-amount"
            className="ux-input zrv-hr-input"
            inputMode="decimal"
            {...bind('conditionAmountSar')}
          />
        </HrField>
      )}
      <div className="eh-su-switches att-span-all">
        <SwitchField
          label="This step is the audit"
          hint="Only the Accountant's step, and only as the last one."
          error={errors.isAuditStep}
          disabled={!canBeAudit(values)}
          checked={canBeAudit(values) && values.isAuditStep}
          onChange={(isAuditStep) => set({ isAuditStep })}
        />
        <SwitchField
          label="Active"
          hint="Inactive steps are left out of new approvals."
          error={errors.active}
          checked={values.active}
          onChange={(active) => set({ active })}
        />
      </div>
    </AttFormDialog>
  )
}
