// Upload Attendance File (CI3 mdl-upload-attendance): preview a CSV/XLSX export, confirm, then
// import the valid rows into the attendance card. The same file is sent again for the import (the
// server keeps nothing between the two calls). Limits are checked here and again on the server.
import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { toast } from '@/components/feedback/toastStore.js'
import { Badge, Dialog } from '@/features/security-administration/components/AdminUi.jsx'
import { AttNotice } from './AttSetupUi.jsx'
import { formatIsoDate } from '../attFormat.js'
import { checkUploadFile } from '../attOps.js'
import { attendanceOpsService, UPLOAD_ACCEPT } from '../attendanceOpsService.js'
import '@/styles/report-table.css'

function MiniTable({ caption, head, rows, danger = false }) {
  return (
    <div className="att-mini-table">
      <h3 className={danger ? 'att-text-danger' : undefined}>{caption}</h3>
      <div className="att-mini-table__wrap" role="region" aria-label={caption} tabIndex={0}>
        <table className="zrv-report-table">
          <caption className="zrv-hr-sr">{caption}</caption>
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ErrorTable({ errors, total }) {
  if (!errors?.length) return null
  return (
    <MiniTable
      caption={`Validation errors${total > errors.length ? ` (first ${errors.length} of ${total})` : ''}`}
      head={['Row', 'Employee ID', 'Error']}
      rows={errors.map((e) => [e.row, e.employeeId || '—', e.errors])}
      danger
    />
  )
}

/**
 * @param {{ onClose: () => void, onImported?: () => void, service?: object }} props
 */
export default function AttUploadDialog({ onClose, onImported, service = attendanceOpsService }) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [over, setOver] = useState(false)

  const choose = (next) => {
    setFile(next ?? null)
    setPreview(null)
    setResult(null)
    setError('')
    setConfirming(false)
  }

  const run = async (mode) => {
    const problem = checkUploadFile(file)
    if (problem) {
      setError(problem)
      return
    }
    if (mode === 'import' && !confirming) {
      setConfirming(true)
      return
    }
    setError('')
    setConfirming(false)
    setPending(mode)
    try {
      const data = await service.uploadCard(file, mode)
      if (mode === 'preview') {
        setResult(null)
        setPreview(data)
      } else {
        setResult(data)
        setPreview(null)
        toast.success(data?.message || 'Attendance file imported successfully.')
        onImported?.()
      }
    } catch (failure) {
      setError(failure?.message || 'The file could not be processed. Please try again.')
    } finally {
      setPending(null)
    }
  }

  const busy = pending !== null
  return (
    <Dialog
      title="Upload Attendance File"
      description="Load a biometric attendance export into the attendance card."
      onClose={onClose}
      busy={busy}
      wide
    >
      <div className="zrv-hr att-form">
        <dl className="att-upload-rules">
          <dt>Required columns</dt>
          <dd>Employee ID, Date, First Punch and Last Punch (First Name is optional)</dd>
          <dt>Ignored</dt>
          <dd>Other columns such as Department, Weekday and Total Time</dd>
          <dt>Supported files</dt>
          <dd>CSV and XLSX, up to 10 MB</dd>
        </dl>
        <label
          className={`zrv-hr-drop att-drop${over ? ' zrv-hr-is-over' : ''}`}
          aria-disabled={busy || undefined}
          onDragEnter={(event) => {
            event.preventDefault()
            if (!busy) setOver(true)
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setOver(false)
          }}
          onDrop={(event) => {
            event.preventDefault()
            setOver(false)
            if (!busy && event.dataTransfer.files[0]) choose(event.dataTransfer.files[0])
          }}
        >
          <span className="zrv-hr-bubble">
            <OrvexaIcon name={file ? 'file-text' : 'upload'} size={18} />
          </span>
          <span>
            <b>{file ? file.name : 'Attendance file'}</b>
            <small>
              {file
                ? 'Click or drop another file to replace it'
                : 'Click to choose a file, or drop it here'}
            </small>
          </span>
          <input
            type="file"
            accept={UPLOAD_ACCEPT}
            className="zrv-hr-sr"
            aria-label={file ? `Attendance file: ${file.name}` : 'Attendance file'}
            disabled={busy}
            onChange={(event) => choose(event.target.files?.[0])}
          />
        </label>
        {preview && (
          <section aria-label="Preview">
            <p className="att-badge-row" role="status">
              <Badge tone="neutral">Rows: {preview.summary?.totalDataRows ?? 0}</Badge>
              <Badge tone="good">Valid: {preview.summary?.validRows ?? 0}</Badge>
              <Badge tone={preview.summary?.invalidRows ? 'bad' : 'neutral'}>
                Invalid: {preview.summary?.invalidRows ?? 0}
              </Badge>
            </p>
            {preview.rows?.length > 0 && (
              <MiniTable
                caption={`Valid rows${preview.summary.validRows > preview.rows.length ? ` (first ${preview.rows.length})` : ''}`}
                head={['Row', 'Emp No', 'Name (file)', 'Date', 'Punch In', 'Punch Out']}
                rows={preview.rows.map((r) => [
                  r.row,
                  r.empNo,
                  r.empName || '—',
                  formatIsoDate(r.attDate),
                  r.punchIn,
                  r.punchOut,
                ])}
              />
            )}
            <ErrorTable errors={preview.errors} total={preview.summary?.invalidRows ?? 0} />
          </section>
        )}
        {result && (
          <section aria-label="Import result">
            <AttNotice tone="success">
              {result.message} Inserted: {result.insertedRows}, Updated: {result.updatedRows},
              Skipped (inactive or unknown employee): {result.skippedRows}, Invalid rows:{' '}
              {result.invalidRows}.
            </AttNotice>
            {result.skipped?.length > 0 && (
              <MiniTable
                caption="Skipped rows"
                head={['Row', 'Emp No', 'Reason']}
                rows={result.skipped.map((s) => [s.row, s.empNo, s.message])}
              />
            )}
            <ErrorTable errors={result.validationErrors} total={result.invalidRows} />
          </section>
        )}
        <div className="att-form__foot">
          {error && <AttNotice>{error}</AttNotice>}
          {confirming && (
            <AttNotice tone="warn">
              Import {preview?.summary?.validRows ?? 0} valid rows? Existing punches of the same
              employee and day are replaced.
            </AttNotice>
          )}
          {/* The filled button is always the next step: preview, import, close. */}
          <div className="zrv-dialog__actions">
            <button
              type="button"
              className={result ? 'btn-primary' : 'btn-secondary'}
              onClick={onClose}
              disabled={busy}
            >
              Close
            </button>
            <button
              type="button"
              className={preview || result ? 'btn-secondary' : 'btn-primary'}
              onClick={() => run('preview')}
              disabled={busy || !file}
              aria-busy={pending === 'preview' || undefined}
            >
              {pending === 'preview' ? 'Processing…' : 'Preview'}
            </button>
            <button
              type="button"
              className={preview ? 'btn-primary' : 'btn-secondary'}
              onClick={() => run('import')}
              disabled={busy || !preview || !preview.summary?.validRows}
              aria-busy={pending === 'import' || undefined}
            >
              {pending === 'import'
                ? 'Processing…'
                : confirming
                  ? 'Yes, import'
                  : 'Import Attendance'}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
