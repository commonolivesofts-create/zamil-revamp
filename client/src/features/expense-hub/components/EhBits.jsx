// Small Expense Hub pieces in the HR module's look, shared by every area.
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Pill } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import {
  LEVEL_LABEL,
  LEVEL_TONE,
  REPORT_STATUS_LABEL,
  REPORT_STATUS_TONE,
  STAGE_LABEL,
  fmtMoney,
} from '../ehFormat.js'
import { STAGES, stageOf, typeIcon } from '../ehRules.js'

/** The HR pill; tone `ok` | `warn` | `bad`, or nothing for a quiet one. */
export function EhPill({ tone, title, children }) {
  if (tone && !title) return <Pill tone={tone}>{children}</Pill>
  return (
    <span className={`zrv-hr-pill ${tone ? `zrv-hr-is-${tone}` : 'eh-pill--quiet'}`} title={title}>
      {children}
    </span>
  )
}

/** Status of a report. */
export const StatusPill = ({ status }) => (
  <EhPill tone={REPORT_STATUS_TONE[status]}>{REPORT_STATUS_LABEL[status] ?? status}</EhPill>
)

/** Beside the status while an approver waits for the claimant's answer. */
export const QuestionPill = ({ report }) =>
  report.infoRequested ? <EhPill tone="warn">Question for you</EhPill> : null

/** Overall result of the policy checks. */
export const LevelPill = ({ level }) => (
  <EhPill tone={LEVEL_TONE[level]}>{LEVEL_LABEL[level] ?? level}</EhPill>
)

/**
 * An amount from the API in SAR, with the original currency below when it differs. `approved`
 * shows an amount an accountant changed, with the claimed one struck through.
 */
export function Money({ amount, original, currency = 'SAR', approved, reason }) {
  const changed = approved !== undefined && approved !== null && approved !== amount
  return (
    <span className="eh-money">
      {changed ? (
        <>
          <s>
            <span className="zrv-hr-sr">Claimed </span>
            {fmtMoney(amount)}
          </s>
          <b title={reason || undefined}>
            <span className="zrv-hr-sr">Approved </span>
            {fmtMoney(approved)}
          </b>
        </>
      ) : (
        <b>{fmtMoney(amount)}</b>
      )}
      {currency !== 'SAR' && original && <small>{fmtMoney(original, currency)}</small>}
    </span>
  )
}

/** Icon of an expense type in the HR bubble. */
export const TypeBubble = ({ icon, size = 17 }) => (
  <span className="zrv-hr-bubble eh-bubble" aria-hidden="true">
    <OrvexaIcon name={typeIcon(icon)} size={size} />
  </span>
)

/**
 * Where a report is: submitted, approved, audited, invoiced, paid. `compact` keeps only the bar
 * (the stage in words is still read out). `holder`: who has it now, in one line.
 */
export function StageTrack({ status, compact = false, holder }) {
  const { done, current, failed } = stageOf(status)
  const stateOf = (index) =>
    index < done ? 'done' : index === current ? (failed ? 'failed' : 'current') : 'todo'
  const words = { done: 'done', current: 'in progress', failed: 'rejected', todo: 'not started' }
  return (
    <div className={`eh-stages${compact ? ' eh-stages--compact' : ''}`}>
      <ol aria-label={`Progress: ${done} of ${STAGES.length} steps complete`}>
        {STAGES.map((stage, index) => {
          const state = stateOf(index)
          return (
            <li key={stage} className={`eh-stage eh-stage--${state}`}>
              <i aria-hidden="true">
                {!compact && state === 'done' && <OrvexaIcon name="check" size={12} />}
                {!compact && state === 'failed' && <OrvexaIcon name="x" size={12} />}
              </i>
              <span className={compact ? 'zrv-hr-sr' : undefined}>
                {STAGE_LABEL[stage]}
                <span className="zrv-hr-sr"> {words[state]}</span>
              </span>
            </li>
          )
        })}
      </ol>
      {holder && <p>{holder}</p>}
    </div>
  )
}

/** One line telling the reader something they must know or act on. */
export function EhNote({ icon = 'info', tone, title, children }) {
  return (
    <div className={`eh-note${tone ? ` eh-note--${tone}` : ''}`} role="note">
      <OrvexaIcon name={icon} size={17} />
      <div>
        {title && <b>{title}</b>}
        {children}
      </div>
    </div>
  )
}
