import { useEffect, useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { EhPill, Money, TypeBubble } from '../../components/EhBits.jsx'
import { ReasonDialog } from '../../components/EhDialogs.jsx'
import { ReceiptView } from '../../components/ReceiptView.jsx'
import { RULE_LABEL, expenseTitle, fmtDate } from '../../ehFormat.js'
import { REASON_MAX, checkAdjustment, draftOf, isChanged } from './auditModel.js'

/** One expense beside its receipt, with the accountant's changes to it. */
export default function AuditLine({
  line,
  mayAct,
  busy,
  draft,
  onDraft,
  onVerify,
  onAdjust,
  action,
}) {
  const [errors, setErrors] = useState({})
  const [disallowing, setDisallowing] = useState(false)
  const name = expenseTitle(line)
  const values = draft ?? draftOf(line)
  const changed = isChanged(line, draft)
  const id = `eh-audit-${line.expenseId}`
  const { receipt } = line

  const change = (key) => (event) => {
    onDraft({ ...values, [key]: event.target.value })
    setErrors((current) => ({ ...current, [key]: undefined }))
  }
  const save = (event) => {
    event.preventDefault()
    const check = checkAdjustment(line, values)
    setErrors(check.errors)
    if (check.body) onAdjust(line.expenseId, check.body)
  }
  const disallow = async (reason) => {
    await onAdjust(line.expenseId, { approvedAmount: '0.00', reason })
    setErrors({})
    setDisallowing(false)
  }

  return (
    <article className="zrv-hr-card eh-ap-line" aria-labelledby={`${id}-name`}>
      <div className="eh-ap-line__receipt">
        {receipt ? (
          <>
            <WhenNear>
              <ReceiptView receipt={receipt} />
            </WhenNear>
            <div className="eh-ap-line__check">
              {receipt.qrValid === true && <EhPill tone="ok">Valid ZATCA QR</EhPill>}
              {receipt.qrValid === false && <EhPill tone="warn">Invalid QR code</EhPill>}
              {receipt.verified ? (
                <EhPill tone="ok">Verified</EhPill>
              ) : mayAct ? (
                <button
                  type="button"
                  className="zrv-ir-btn"
                  disabled={busy}
                  onClick={() => onVerify(receipt.receiptId)}
                  aria-label={`Mark the receipt of ${name} as verified`}
                >
                  <OrvexaIcon name="check" size={15} />
                  Mark verified
                </button>
              ) : (
                <EhPill>Not verified</EhPill>
              )}
            </div>
          </>
        ) : (
          <p className="eh-ap-line__none">
            <OrvexaIcon name="file-x-2" size={22} />
            No receipt attached
            {line.receiptRequired && <EhPill tone="warn">A receipt is required</EhPill>}
          </p>
        )}
      </div>
      <div className="eh-ap-line__body">
        <header>
          <TypeBubble icon={line.typeIcon} />
          <div>
            <h2 id={`${id}-name`}>{name}</h2>
            <small>
              {[line.typeName !== name && line.typeName, fmtDate(line.expenseDate)]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
          <Money
            amount={line.amountSar}
            original={line.amount}
            currency={line.currency}
            approved={line.approvedAmountSar}
            reason={line.adjustmentReason}
          />
        </header>
        <dl className="eh-ap-line__facts">
          {[
            ['Purpose', line.description],
            ['Justification', line.justification],
            ['Attendees', line.attendees],
            ['Charge account', line.chargeAccount],
          ].map(
            ([label, value]) =>
              value && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ),
          )}
        </dl>
        {line.violations.length > 0 && (
          <ul className="eh-ap-line__rules">
            {line.violations.map((violation) => {
              const block = violation.level === 'BLOCK'
              return (
                <li key={`${violation.ruleCode}-${violation.message}`}>
                  <EhPill tone={block ? 'bad' : 'warn'}>
                    {RULE_LABEL[violation.ruleCode] ?? violation.ruleCode}
                  </EhPill>
                  <span>{violation.message}</span>
                </li>
              )
            })}
          </ul>
        )}
        {mayAct ? (
          <form className="eh-ap-line__form" onSubmit={save} noValidate>
            <HrField id={`${id}-amount`} label="Approved (SAR)" error={errors.amount}>
              <input
                id={`${id}-amount`}
                className="ux-input zrv-hr-input"
                inputMode="decimal"
                autoComplete="off"
                value={values.amount}
                onChange={change('amount')}
              />
            </HrField>
            <HrField
              id={`${id}-reason`}
              label="Reason for the change"
              lengthUnit="characters"
              error={errors.reason}
            >
              <input
                id={`${id}-reason`}
                className="ux-input zrv-hr-input"
                maxLength={REASON_MAX}
                autoComplete="off"
                value={values.reason}
                onChange={change('reason')}
              />
            </HrField>
            <div className="eh-ap-line__acts">
              <button type="submit" className="zrv-ir-btn" disabled={busy || !changed}>
                Save amount
              </button>
              {changed && (
                <button
                  type="button"
                  className="zrv-ir-btn"
                  disabled={busy}
                  onClick={() => {
                    onDraft(undefined)
                    setErrors({})
                  }}
                >
                  Undo
                </button>
              )}
              {Number(line.approvedAmountSar) > 0 && (
                <button
                  type="button"
                  className="zrv-ir-btn zrv-ir-btn--danger"
                  disabled={busy}
                  onClick={() => setDisallowing(true)}
                  aria-label={`Disallow ${name}`}
                >
                  Disallow
                </button>
              )}
            </div>
          </form>
        ) : (
          line.adjustmentReason && (
            <p className="eh-ap-line__why">Changed in audit: {line.adjustmentReason}</p>
          )
        )}
      </div>
      {disallowing && (
        <ReasonDialog
          title={`Disallow ${name}?`}
          description="Nothing is paid for this expense. The claimed amount is kept on the report, and the claimant is told your reason."
          label="Reason"
          initial={values.reason}
          confirmLabel="Disallow"
          danger
          action={action}
          onConfirm={disallow}
          onClose={() => setDisallowing(false)}
        />
      )}
    </article>
  )
}

/** Mounts its children once they come near the screen: a long report has many receipts. */
function WhenNear({ children }) {
  const ref = useRef(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (near) return undefined
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && setNear(true),
      { rootMargin: '600px' },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [near])
  return near ? children : <div ref={ref} className="eh-ap-line__wait" />
}
