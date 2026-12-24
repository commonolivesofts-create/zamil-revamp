// Attendance Interface (CI3 /interface): the two data-loading jobs. Upload Attendance File
// (ATTENDANCE_CARD:UPLOAD, the route's permission) and Generate Attendance (PROCESSING:RUN).
import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import AttPage from '../components/AttPage.jsx'
import AttProcessDialog from '../components/AttProcessDialog.jsx'
import AttUploadDialog from '../components/AttUploadDialog.jsx'
import '@/styles/attendance-ops.css'

export default function AttInterfacePage() {
  const permissions = usePermissions()
  const [uploading, setUploading] = useState(false)
  const [processing, setProcessing] = useState(false)
  const canUpload = permissions.can('ATTENDANCE.ATTENDANCE_CARD:UPLOAD')
  const canProcess = permissions.can('ATTENDANCE.PROCESSING:RUN')

  return (
    <AttPage
      title="Attendance Interface"
      subtitle="Load punches from the attendance devices and generate the timesheet."
    >
      <div className="att-job-grid">
        {canUpload && (
          <section className="zrv-ir-card att-job" aria-labelledby="att-job-upload">
            <OrvexaIcon name="upload" size={22} />
            <div>
              <h2 id="att-job-upload">Upload Attendance File</h2>
              <p className="att-muted">
                Load a CSV or XLSX biometric export (Employee ID, Date, First Punch, Last Punch)
                into the attendance card. Preview first; only valid rows of active employees are
                imported.
              </p>
            </div>
            <button type="button" className="btn-primary" onClick={() => setUploading(true)}>
              Upload file
            </button>
          </section>
        )}
        {canProcess && (
          <section className="zrv-ir-card att-job" aria-labelledby="att-job-generate">
            <OrvexaIcon name="calendar-check" size={22} />
            <div>
              <h2 id="att-job-generate">Generate Attendance</h2>
              <p className="att-muted">
                Calculates late, early, overtime and absence for a department, employee and date
                range, and saves the timesheet.
              </p>
            </div>
            <button type="button" className="btn-primary" onClick={() => setProcessing(true)}>
              Generate Attendance
            </button>
          </section>
        )}
      </div>
      {uploading && <AttUploadDialog onClose={() => setUploading(false)} />}
      {processing && <AttProcessDialog onClose={() => setProcessing(false)} />}
    </AttPage>
  )
}
