import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { DetailFacts } from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import ChargeAccount from '../../components/ChargeAccount.jsx'
import { LevelPill } from '../../components/EhBits.jsx'
import { LEVEL_ICON, RULE_LABEL, fmtDate, fmtMoney } from '../../ehFormat.js'
import { sortedResults } from '../../expenseForm.js'

const WORDS = Object.freeze({ PASS: 'passed', WARN: 'warning', BLOCK: 'blocked' })

/**
 * The expense as it will be saved: its amount in SAR (always the server's figure), the policy
 * checks as they stand, and the account it is charged to.
 */
export default function PolicyPanel({
  evaluation: ev,
  checking,
  failed,
  onRetry,
  hasType,
  facts,
  currency,
  amount,
}) {
  return (
    <section className="zrv-hr-card eh-policy" aria-labelledby="eh-policy-title">
      <header>
        <h2 id="eh-policy-title">Policy check</h2>
        <span aria-live="polite">{ev && <LevelPill level={ev.level} />}</span>
      </header>
      <div className={`eh-policy__sum${checking ? ' eh-is-checking' : ''}`}>
        <small>Amount in SAR</small>
        <b aria-live="polite">{ev?.amountSar ? fmtMoney(ev.amountSar) : '–'}</b>
        {ev?.amountSar && ev.vatRecovery && (
          <span>
            VAT {fmtMoney(ev.vatSar)} · net {fmtMoney(ev.netSar)}
          </span>
        )}
        {ev?.fxRateDate && currency !== 'SAR' && amount && (
          <span>
            {fmtMoney(amount, currency)} at {Number(ev.fxRate)}, the Oracle Fusion rate of{' '}
            {fmtDate(ev.fxRateDate)}
          </span>
        )}
      </div>
      <DetailFacts columns={2} facts={facts} />
      {!hasType ? (
        <p className="eh-quiet">Choose an expense type to see the policy checks.</p>
      ) : failed ? (
        <p className="eh-quiet" role="alert">
          The checks could not run.{' '}
          <button type="button" className="eh-linkbtn" onClick={onRetry}>
            Try again
          </button>
        </p>
      ) : !ev ? (
        <ul className="eh-checks" aria-busy="true" aria-label="Checking">
          {[0, 1, 2].map((index) => (
            <li key={index} className="eh-check eh-check--wait" aria-hidden="true" />
          ))}
        </ul>
      ) : (
        <ul className={`eh-checks${checking ? ' eh-is-checking' : ''}`}>
          {sortedResults(ev.results).map((result) => (
            <li
              key={`${result.rule}-${result.message}`}
              className={`eh-check eh-check--${result.level.toLowerCase()}`}
            >
              <OrvexaIcon name={LEVEL_ICON[result.level]} size={16} />
              <span>
                <b>
                  {RULE_LABEL[result.rule] ?? result.rule}
                  <span className="zrv-hr-sr">, {WORDS[result.level]}</span>
                </b>
                <small>{result.message}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ChargeAccount segments={ev?.segments} />
    </section>
  )
}
