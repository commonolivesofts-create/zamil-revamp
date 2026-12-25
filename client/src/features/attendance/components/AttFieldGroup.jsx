import '@/styles/attendance-contractor-summary.css'

/**
 * A titled group of fields inside AttFormDialog, for the long Contractor Employee form. `note` is
 * one line about the whole group (for example lists that are not available yet);
 * fields it explains point to `noteId` with aria-describedby.
 */
export default function AttFieldGroup({ title, note, noteId, children }) {
  return (
    <fieldset className="zrv-hr-field zrv-hr-is-wide att-con-group">
      <legend>{title}</legend>
      {note && (
        <p id={noteId} className="zrv-hr-note att-con-group__note">
          {note}
        </p>
      )}
      <div className="zrv-hr-grid zrv-hr-is-3">{children}</div>
    </fieldset>
  )
}
