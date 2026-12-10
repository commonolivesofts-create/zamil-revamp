import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { formatAmount } from '../shared/hrFormat.js'

export function OfferCompensationSummary({ compensation, hasLinkedRequisition, basicSalary }) {
  const { salaryBand, headcountAcceptance } = compensation?.summary ?? {}
  const amount = basicSalary.trim() ? Number(basicSalary.replaceAll(',', '')) : NaN
  const warning =
    salaryBand &&
    Number.isFinite(amount) &&
    (amount < salaryBand.min
      ? 'Below the approved range'
      : amount > salaryBand.max
        ? 'Above the approved range'
        : '')
  const unavailable = compensation?.error ? 'Could not load requisition details' : 'Unavailable'
  const emptyText = !hasLinkedRequisition
    ? 'No linked requisition'
    : compensation
      ? unavailable
      : 'Loading…'
  const remaining = headcountAcceptance
    ? Math.max(0, headcountAcceptance.approved - headcountAcceptance.accepted)
    : null

  return (
    <section
      className="zrv-hr-offer-comp-summary"
      aria-label="Requisition compensation and headcount"
    >
      <div className="zrv-hr-offer-comp-summary__item" data-warning={warning ? 'true' : undefined}>
        <OrvexaIcon name={warning ? 'triangle-alert' : 'wallet'} size={20} />
        <div id="of-salary-band-summary">
          <h3>Approved basic salary</h3>
          <p>
            {salaryBand
              ? `SAR ${formatAmount(salaryBand.min)}–${formatAmount(salaryBand.max)} / month`
              : emptyText}
          </p>
          <div className="zrv-hr-offer-comp-summary__warning" role="status">
            {warning}
          </div>
        </div>
      </div>
      <div className="zrv-hr-offer-comp-summary__item">
        <OrvexaIcon name="users" size={20} />
        <div>
          <h3>Headcount acceptance</h3>
          <p>
            {headcountAcceptance
              ? `${headcountAcceptance.accepted} of ${headcountAcceptance.approved} accepted`
              : emptyText}
          </p>
          {headcountAcceptance && (
            <>
              <progress
                aria-label="Approved positions with an accepted offer"
                max={headcountAcceptance.approved}
                value={Math.min(headcountAcceptance.accepted, headcountAcceptance.approved)}
              />
              <small>
                {remaining === 0 ? 'Acceptance limit reached' : `${remaining} remaining`}
              </small>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
