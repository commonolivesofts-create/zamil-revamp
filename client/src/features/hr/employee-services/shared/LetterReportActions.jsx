import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import usePermissions from '@/features/access/usePermissions.js'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { usePrintLetter } from './printLetter.js'

// Toolbar above a saved letter in a report drawer: the permission-aware Edit
// and Print actions, the print feedback and the hidden print target. Approval
// decisions are made in the Workflow Manager worklist, not here.
export function LetterReportActions({
  row,
  reference,
  editPath,
  editPermission,
  viewPermission,
  canEdit = () => true,
  loadRecord,
  paper,
  moduleClass,
  printNoun,
  language = 'bi',
  previewRecord = null,
}) {
  const permissions = usePermissions()
  const printer = usePrintLetter()
  const { printing, printError } = printer
  const record = previewRecord ?? row
  const editable = canEdit(record)

  const printLetter = async (event) => {
    event.stopPropagation()
    if (printing) return
    // Update the action immediately; the saved letter fetch can take a moment.
    printer.setPrintError('')
    printer.setPrinting(true)
    try {
      const loaded = previewRecord ?? (await loadRecord())
      printer.updateRecord(loaded)
      const printed = await printer.printLetter()
      if (!printed) printer.setPrintError('The print dialog could not be opened. Try again.')
    } catch {
      printer.setPrinting(false)
      printer.setPrintError(`Could not load this ${printNoun} for printing. Try again.`)
    }
  }

  return (
    <div className="zrv-ir-letter-actions">
      {editable && permissions.can(editPermission) && (
        <Link
          className="zrv-ir-btn"
          to={editPath}
          onClick={(event) => event.stopPropagation()}
          aria-label={`Edit ${printNoun} ${reference}`}
          title={`Edit ${printNoun} ${reference}`}
        >
          <OrvexaIcon name="pencil" size={15} />
          <span>Edit</span>
        </Link>
      )}
      {permissions.can(viewPermission) && (
        <button
          type="button"
          className="zrv-ir-btn zrv-ir-btn--primary zrv-ir-letter-print-btn"
          onClick={printLetter}
          disabled={printing}
          aria-label={`${printing ? 'Preparing' : 'Print'} ${printNoun} ${reference}`}
          title={`Print ${printNoun} ${reference}`}
        >
          <OrvexaIcon name="printer" size={15} />
          <span>{printing ? 'Preparing' : 'Print'}</span>
        </button>
      )}
      {printError && (
        <span className="zrv-ir-letter-print-error" role="status">
          {printError}
        </span>
      )}
      {printer.printRecord &&
        createPortal(
          <div className={`zrv-hr ${moduleClass} zrv-ir-letter-print`} aria-hidden="true">
            <div className="zrv-hr-body">
              <div className="zrv-hr-side">{paper(printer.printRecord, language)}</div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
