import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { fmtMoney } from '../../ehFormat.js'
import { sumSar } from '../../ehRules.js'

/** "3 chosen · SAR 1,200.00" with the action on them, beside the list's heading. */
export function PickBar({ rows, amountOf, icon, label, onAct, onClear }) {
  return (
    <div className="eh-ap-bulk" role="group" aria-label="Chosen rows">
      <span>
        {rows.length} chosen · {fmtMoney(sumSar(rows.map(amountOf)))}
      </span>
      <button type="button" className="zrv-ir-btn zrv-ir-btn--primary" onClick={onAct}>
        <OrvexaIcon name={icon} size={15} />
        {label}
      </button>
      <button type="button" className="zrv-ir-btn" onClick={onClear}>
        Clear
      </button>
    </div>
  )
}

/** Fusion's own message about a row. */
export const FusionProblem = ({ children }) => (
  <small className="eh-ap-problem">
    <OrvexaIcon name="circle-x" size={13} />
    <span>{children}</span>
  </small>
)
