import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { RULE_LABEL, expenseTitle, fmtDate } from '../ehFormat.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { EhPill, Money, TypeBubble } from './EhBits.jsx'
import { ReceiptDialog } from './ReceiptView.jsx'

/**
 * The expenses on a report. `canOpen`: the claimant may edit a line; `onRemove(expenseId)` when
 * lines may leave the report (never the last one); `lineActions(line)`: extra buttons per line
 * (the audit page adds its own).
 */
export default function ReportLines({
  lines,
  canOpen = false,
  onRemove,
  busy = false,
  lineActions,
}) {
  const [receipt, setReceipt] = useState(null)
  if (!lines.length) return <p className="eh-quiet">This report has no expenses.</p>
  return (
    <>
      <ul className="eh-lines">
        {lines.map((line) => {
          const name = expenseTitle(line)
          const noReceipt =
            line.receiptRequired &&
            !line.receiptAttached &&
            !line.violations.some((violation) => violation.ruleCode === 'RECEIPT')
          return (
            <li key={line.expenseId} className="eh-line">
              <TypeBubble icon={line.typeIcon} />
              <div className="eh-line__what">
                <b>{name}</b>
                <small>
                  {[
                    line.typeName !== name && line.typeName,
                    fmtDate(line.expenseDate),
                    line.description,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                {line.adjustmentReason && (
                  <small className="eh-line__why">Changed in audit: {line.adjustmentReason}</small>
                )}
                {line.violations.map((violation) => (
                  <small
                    key={`${violation.ruleCode}-${violation.message}`}
                    className={`eh-line__rule eh-line__rule--${violation.level === 'BLOCK' ? 'bad' : 'warn'}`}
                  >
                    <OrvexaIcon
                      name={violation.level === 'BLOCK' ? 'circle-x' : 'triangle-alert'}
                      size={13}
                    />
                    <span>
                      <span className="zrv-hr-sr">
                        {RULE_LABEL[violation.ruleCode] ?? violation.ruleCode}:{' '}
                      </span>
                      {violation.message}
                    </span>
                  </small>
                ))}
              </div>
              <Money
                amount={line.amountSar}
                original={line.amount}
                currency={line.currency}
                approved={line.approvedAmountSar}
                reason={line.adjustmentReason}
              />
              <div className="eh-line__tools">
                {noReceipt && <EhPill tone="warn">No receipt</EhPill>}
                {line.receipt && (
                  <button
                    type="button"
                    className="eh-linkbtn"
                    onClick={() => setReceipt(line.receipt)}
                    aria-label={`Open the receipt of ${name}`}
                  >
                    <OrvexaIcon name="paperclip" size={14} />
                    Receipt
                    {line.receipt.qrValid && <span> · valid ZATCA QR</span>}
                  </button>
                )}
                {lineActions?.(line)}
                {canOpen && (
                  <Link
                    className="eh-linkbtn"
                    to={EH_PATHS.expense(line.expenseId)}
                    aria-label={`Edit ${name}`}
                  >
                    <OrvexaIcon name="pencil" size={14} />
                    Edit
                  </Link>
                )}
                {onRemove && (
                  <button
                    type="button"
                    className="eh-linkbtn eh-linkbtn--bad"
                    disabled={busy || lines.length === 1}
                    title={lines.length === 1 ? 'A report needs at least one expense' : undefined}
                    aria-label={`Remove ${name} from the report`}
                    onClick={() => onRemove(line.expenseId)}
                  >
                    <OrvexaIcon name="x" size={14} />
                    Remove
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {receipt && <ReceiptDialog receipt={receipt} onClose={() => setReceipt(null)} />}
    </>
  )
}
