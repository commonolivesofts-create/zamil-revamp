import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { toast } from '@/components/feedback/toastStore.js'
import usePermissions from '@/features/access/usePermissions.js'
import { csvFileName, saveBlob } from '../attFormat.js'

/**
 * The CI3 "Export" button: the server writes the CSV (same columns, header and file name as CI3)
 * for the filters the table shows. Hidden without the report's EXPORT permission; the API checks
 * it too. `fileName` (optional) names the download when CI3 did not use `<prefix>_<timestamp>`;
 * `label`, `icon` and `disabled` are for pages with a second export (Contractor Summary's Excel files).
 *
 * @param {{ source: { exportCsv: () => Promise<Blob> }, permission: string, filePrefix?: string, fileName?: () => string, label?: string, icon?: string, disabled?: boolean }} props
 */
export default function AttExportButton({
  source,
  permission,
  filePrefix,
  fileName,
  label = 'Export CSV',
  icon = 'download',
  disabled = false,
}) {
  const permissions = usePermissions()
  const [busy, setBusy] = useState(false)
  if (!permissions.can(permission)) return null

  const run = async () => {
    setBusy(true)
    try {
      saveBlob(await source.exportCsv(), fileName?.() ?? csvFileName(filePrefix))
      toast.success('Export downloaded.')
    } catch (error) {
      toast.error(error?.message || 'The export could not be downloaded. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      className="zrv-ir-btn zrv-ir-btn--utility"
      title={label}
      aria-label={busy ? undefined : label}
      onClick={run}
      disabled={busy || disabled}
    >
      <OrvexaIcon name={icon} size={16} />
      <span className="zrv-ir-btn__label">{busy ? 'Exporting…' : label}</span>
    </button>
  )
}
