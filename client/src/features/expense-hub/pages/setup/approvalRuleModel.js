import { fmtMoney } from '../../ehFormat.js'
import { ROLE_LABEL, amountIn, amountOut } from './setupModel.js'

export const CHAINS = Object.freeze([
  {
    code: 'STANDARD',
    title: 'Standard chain',
    text: 'Every claim, unless the claimant is the CEO.',
  },
  {
    code: 'CEO_CLAIMANT',
    title: "The CEO's own claims",
    text: 'Used when the claimant holds the CEO role.',
  },
])
export const SOURCE_LABEL = Object.freeze({
  SUPERVISOR: 'Line manager (HCM supervisor)',
  SUPERVISOR_HIERARCHY: 'Line-manager hierarchy, up to the top',
  ROLE: 'Role holder',
})
export const CONDITION_LABEL = Object.freeze({
  ALWAYS: 'Always',
  TOTAL_GT: 'Only when the report total is above an amount',
})
export const RULE_FIELDS = Object.freeze([
  'seq',
  'stepName',
  'roleCode',
  'conditionAmountSar',
  'isAuditStep',
  'active',
])

export const chainSteps = (rules, chainCode) =>
  rules.filter((rule) => rule.chainCode === chainCode).sort((a, b) => a.seq - b.seq)

export const approverText = (rule) =>
  rule.approverSource === 'ROLE'
    ? `Holder of the ${ROLE_LABEL[rule.roleCode]} role`
    : SOURCE_LABEL[rule.approverSource]

/** `threshold`: the CEO_THRESHOLD_SAR option, used by a step without its own amount. */
export function whenText(rule, threshold) {
  if (rule.conditionType === 'ALWAYS') return CONDITION_LABEL.ALWAYS
  if (rule.conditionAmountSar) return `Total above ${fmtMoney(rule.conditionAmountSar)}`
  return `Total above the CEO threshold option${threshold ? ` (${fmtMoney(threshold)})` : ''}`
}

/** The highest free number before the active audit step, or 0 when there is none. */
function freeBeforeAudit(steps) {
  const audit = steps.find((step) => step.active && step.isAuditStep)
  if (!audit) return 0
  const taken = new Set(steps.map((step) => step.seq))
  let seq = audit.seq - 1
  while (taken.has(seq)) seq -= 1
  return seq
}

/** The form's values for a step, or for a new one: before the audit if a number is free there. */
export const ruleDraft = (rule, steps = []) =>
  rule
    ? {
        ...rule,
        seq: String(rule.seq),
        roleCode: rule.roleCode ?? '',
        conditionAmountSar: amountOut(rule.conditionAmountSar),
      }
    : {
        seq: String(freeBeforeAudit(steps) || Math.max(0, ...steps.map((step) => step.seq)) + 1),
        stepName: '',
        approverSource: 'ROLE',
        roleCode: 'APPROVER_FIN_MGR',
        conditionType: 'ALWAYS',
        conditionAmountSar: '',
        isAuditStep: false,
        active: true,
      }

export const canBeAudit = ({ approverSource, roleCode }) =>
  approverSource === 'ROLE' && roleCode === 'ACCOUNTANT'

/** The step as the API stores it: fields that do not apply are cleared. */
export function ruleBody(values, { rule, chainCode }) {
  const byRole = values.approverSource === 'ROLE'
  return {
    ...(rule ? { version: rule.version } : { chainCode }),
    seq: Number(values.seq),
    stepName: values.stepName.trim(),
    approverSource: values.approverSource,
    roleCode: byRole ? values.roleCode : null,
    conditionType: values.conditionType,
    conditionAmountSar:
      values.conditionType === 'TOTAL_GT' ? amountIn(values.conditionAmountSar) : null,
    isAuditStep: canBeAudit(values) && values.isAuditStep,
    active: values.active,
  }
}

/** Form checks, including the ones over the whole chain (`steps`: its stored steps). */
export function ruleProblems(values, { rule, steps }) {
  const problems = {}
  const seq = Number(values.seq)
  const others = steps.filter((step) => step.ruleId !== rule?.ruleId)
  if (!/^\d{1,2}$/.test(String(values.seq).trim()) || seq < 1)
    problems.seq = 'Enter a whole number from 1 to 99.'
  else if (others.some((step) => step.seq === seq))
    problems.seq = `Step ${seq} already exists in this chain.`
  if (!values.stepName.trim()) problems.stepName = 'Enter a step name.'
  if (values.approverSource === 'ROLE' && !values.roleCode)
    problems.roleCode = 'Choose the role that approves.'
  if (values.conditionType === 'TOTAL_GT' && amountIn(values.conditionAmountSar) === undefined)
    problems.conditionAmountSar = 'Enter an amount in SAR, or leave it empty.'

  const running = others.filter((step) => step.active)
  if (!values.active) {
    if (!running.length) problems.active = 'A chain needs at least one active step.'
    return problems
  }
  const isAudit = canBeAudit(values) && values.isAuditStep
  if (isAudit && running.some((step) => step.isAuditStep))
    problems.isAuditStep = 'A chain can have only one audit step.'
  else if (!problems.seq && isAudit && running.some((step) => step.seq > seq))
    problems.isAuditStep = 'The audit step must be the last step of the chain.'
  else if (!problems.seq && !isAudit && running.some((step) => step.isAuditStep && step.seq < seq))
    problems.seq = freeBeforeAudit(others)
      ? 'The audit step must stay last. Use a lower number.'
      : 'The audit step must stay last. Give it a higher number first, then add this step before it.'
  return problems
}
