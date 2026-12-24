// Attendance Card (CI3 /report/attendance-card): the raw first/last punch per employee and day,
// as loaded from the attendance devices. 30 rows a page, CI3 order (date DESC, employee); CSV from
// the server. The header button opens Process Attendance, as in CI3 (PROCESSING:RUN only).
import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import AttExportButton from '../components/AttExportButton.jsx'
import AttPage from '../components/AttPage.jsx'
import AttProcessDialog from '../components/AttProcessDialog.jsx'
import { ATT_BREADCRUMB, display, formatIsoDate, weekdayName } from '../attFormat.js'
import { ATT_OPS_REPORTS, attendanceOpsService } from '../attendanceOpsService.js'
import { attReportSource } from '../attReportSource.js'
import '@/styles/attendance-ops.css'

const PAGE_SIZE = 30
const NO_FILTERS = Object.freeze({ empNo: '', empName: '', attDate: '' })
const NO_SORT = Object.freeze({ key: '', order: 'asc' })

const FIELDS = [
  { key: 'empNo', label: 'Employee number', type: 'text', placeholder: 'Employee number' },
  { key: 'empName', label: 'Employee name', type: 'text', placeholder: 'Employee name' },
  { key: 'attDate', label: 'Attendance date', type: 'date' },
]

const COLUMNS = [
  { key: 'empNo', label: 'Employee Number', render: (r) => display(r.empNo) },
  { key: 'empName', label: 'Employee Name', render: (r) => <b>{display(r.empName)}</b> },
  { key: 'attDate', label: 'Attendance Date', render: (r) => formatIsoDate(r.attDate) },
  { key: 'punchIn', label: 'Punch In', render: (r) => display(r.punchIn) },
  { key: 'punchOut', label: 'Punch Out', render: (r) => display(r.punchOut) },
]

const createSource = () =>
  attReportSource(ATT_OPS_REPORTS.attendanceCard, {
    filterKeys: Object.keys(NO_FILTERS),
    service: attendanceOpsService,
  })

export default function AttAttendanceCardPage() {
  const [source] = useState(createSource)
  const [processing, setProcessing] = useState(false)
  const permissions = usePermissions()
  const canProcess = permissions.can('ATTENDANCE.PROCESSING:RUN')

  return (
    <AttPage title="Attendance Card" bare>
      <InsightReport
        variant="att-card"
        title="Attendance Card"
        subtitle="First and last punch per employee per day, as loaded from the attendance devices."
        heading="All attendance card records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-card"
        list={source.list}
        pageSize={PAGE_SIZE}
        empty="No attendance card data available."
        initial={NO_FILTERS}
        resetQuery={NO_FILTERS}
        fields={FIELDS}
        columns={COLUMNS}
        cards={[]}
        defaultSort={NO_SORT}
        exportable={false}
        tools={
          <>
            <AttExportButton
              source={source}
              permission="ATTENDANCE.ATTENDANCE_CARD:EXPORT"
              filePrefix="attendance_card_data"
            />
            {canProcess && (
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary"
                onClick={() => setProcessing(true)}
              >
                <OrvexaIcon name="calendar-check" size={16} />
                <span className="zrv-ir-btn__label">Generate Attendance</span>
              </button>
            )}
          </>
        }
        numberOf={(r) => `Emp # ${display(r.empNo)}`}
        rowKey={(r) => `${r.empNo ?? ''}-${r.attDate ?? ''}`}
        summary={(r) => ({
          heading: display(r.empName),
          eyebrow: `${formatIsoDate(r.attDate)} · ${weekdayName(r.attDate)}`,
          meta: `Emp # ${display(r.empNo)}`,
          facts: [
            ['Emp #', display(r.empNo)],
            ['Attendance date', formatIsoDate(r.attDate)],
            ['Punch in', display(r.punchIn)],
            ['Punch out', display(r.punchOut)],
          ],
        })}
      />
      {processing && <AttProcessDialog onClose={() => setProcessing(false)} />}
    </AttPage>
  )
}
