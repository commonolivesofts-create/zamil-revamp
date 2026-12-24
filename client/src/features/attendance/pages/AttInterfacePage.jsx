// Attendance Interface (CI3 /interface): the two data-loading jobs. Upload Attendance File
// (ATTENDANCE_CARD:UPLOAD, the route's permission) and Generate Attendance (PROCESSING:RUN).
import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import AttPage from '../components/AttPage.jsx'
import AttProcessDialog from '../components/AttProcessDialog.jsx'
import AttUploadDialog from '../components/AttUploadDialog.jsx'
import { formatIsoDate, payrollPeriodEndingThisMonth } from '../attFormat.js'
import '@/styles/hr-insight-report.css'
import '@/styles/attendance-ops.css'

/**
 * One data-loading job: what it does, what it needs, and the button that opens its dialog.
 * `step` is its place in the order when the user can run both; one job alone shows its icon.
 */
function Job({ id, step, icon, title, text, facts, action, onStart }) {
  return (
    <li className="att-job">
      <span className="zrv-hr-bubble" aria-hidden="true">
        {step ?? <OrvexaIcon name={icon} size={18} />}
      </span>
      <div>
        <h2 id={id}>{title}</h2>
        <p className="att-muted">{text}</p>
        <dl className="att-job__facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <button
        type="button"
        className="zrv-ir-btn zrv-ir-btn--primary"
        aria-describedby={id}
        onClick={onStart}
      >
        {action}
      </button>
    </li>
  )
}

export default function AttInterfacePage() {
  const permissions = usePermissions()
  const [uploading, setUploading] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [period] = useState(() => payrollPeriodEndingThisMonth(new Date()))
  const canUpload = permissions.can('ATTENDANCE.ATTENDANCE_CARD:UPLOAD')
  const canProcess = permissions.can('ATTENDANCE.PROCESSING:RUN')

  return (
    <AttPage
      title="Attendance Interface"
      subtitle="Load punches from the attendance devices and generate the timesheet."
    >
      <ol className="att-jobs zrv-hr-card att-ops">
        {canUpload && (
          <Job
            id="att-job-upload"
            step={canProcess ? 1 : undefined}
            icon="upload"
            title="Upload Attendance File"
            text="Load a CSV or XLSX biometric export into the attendance card. Preview first; only valid rows of active employees are imported."
            facts={[
              ['Required columns', 'Employee ID, Date, First Punch, Last Punch'],
              ['File', 'CSV or XLSX, up to 10 MB'],
            ]}
            action="Upload file"
            onStart={() => setUploading(true)}
          />
        )}
        {canProcess && (
          <Job
            id="att-job-generate"
            step={canUpload ? 2 : undefined}
            icon="calendar-check"
            title="Generate Attendance"
            text="Calculates late, early, overtime and absence for a department, employee and date range, and saves the timesheet."
            facts={[
              ['Default period', `${formatIsoDate(period.from)} to ${formatIsoDate(period.to)}`],
            ]}
            action="Generate Attendance"
            onStart={() => setProcessing(true)}
          />
        )}
      </ol>
      {uploading && <AttUploadDialog onClose={() => setUploading(false)} />}
      {processing && <AttProcessDialog onClose={() => setProcessing(false)} />}
    </AttPage>
  )
}
