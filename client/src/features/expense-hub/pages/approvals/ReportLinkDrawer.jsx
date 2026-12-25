import { useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Dialog } from '@/features/security-administration/components/AdminUi.jsx'
import ReportRecord from '../../components/ReportRecord.jsx'

/**
 * The report named in the address (`?report=12`, the link in approval mails), in the same drawer
 * a row of the list opens. `decision(report, finish, close)` as in ReportRecord.
 */
export default function ReportLinkDrawer({ onChanged, decision }) {
  const [params, setParams] = useSearchParams()
  const reportId = Number(params.get('report'))
  if (!Number.isSafeInteger(reportId) || reportId <= 0) return null
  const close = () =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('report')
        return next
      },
      { replace: true },
    )
  return (
    // The outer classes carry the colours a drawer inside the list gets from its page.
    <div className="zrv-hr zrv-ir eh-ap-linkdrawer">
      <div className="zrv-hr-rp-drawer zrv-ir-drawer zrv-ir-drawer--plain">
        <Dialog title="Expense report" onClose={close}>
          <button
            type="button"
            className="zrv-hr-rp-drawer__x"
            onClick={close}
            aria-label="Close"
            data-autofocus
          >
            <OrvexaIcon name="x" size={18} />
          </button>
          <div className="zrv-ir-drawer__body">
            <ReportRecord
              key={reportId}
              reportId={reportId}
              layout="drawer"
              onChanged={onChanged}
              onGone={close}
              decision={decision && ((report, finish) => decision(report, finish, close))}
            />
          </div>
        </Dialog>
      </div>
    </div>
  )
}
