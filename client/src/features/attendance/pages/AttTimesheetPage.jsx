// Timesheet (CI3 /report/timesheet): the processed daily rows of XX_DIGI_ATT_ATT_SHEET. Opens on
// the 21st of last month to the 20th of this month; Reset clears every filter, as in CI3. 50 rows
// a page; CSV (13 columns, no row limit) from the server's export.
import { useMemo, useState } from 'react'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import AttExportButton from '../components/AttExportButton.jsx'
import AttPage from '../components/AttPage.jsx'
import {
  ATT_BREADCRUMB,
  display,
  formatIsoDate,
  isAfter,
  payrollPeriodEndingThisMonth,
  weekdayName,
} from '../attFormat.js'
import { ATT_REPORTS, attendanceService } from '../attendanceService.js'
import { attReportSource } from '../attReportSource.js'

const PAGE_SIZE = 50
const NO_FILTERS = Object.freeze({
  empNo: '',
  empName: '',
  shift: '',
  attDateStart: '',
  attDateEnd: '',
})
const NO_SORT = Object.freeze({ key: '', order: 'asc' })
const ABSENCE_WITHOUT_PERMISSION = 'absence without permission'

/** CI3 highlighted a punch-in after check-in and a punch-out before check-out. */
const Punch = ({ value, late }) => (
  <span className={late ? 'att-text-danger' : undefined}>{display(value)}</span>
)

const COLUMNS = [
  { key: 'empNo', label: 'Emp #', width: 66, render: (r) => display(r.empNo) },
  { key: 'empName', label: 'Employee Name', render: (r) => <b>{display(r.empName)}</b> },
  { key: 'shift', label: 'Shift', render: (r) => display(r.shift) },
  {
    key: 'attDate',
    label: 'Attendance Date',
    width: 84,
    render: (r) => formatIsoDate(r.attDate),
  },
  { key: 'day', label: 'Attendance Day', width: 78, render: (r) => weekdayName(r.attDate) },
  { key: 'checkIn', label: 'Check In', width: 48, render: (r) => display(r.checkIn) },
  {
    key: 'punchIn',
    label: 'Punch In',
    width: 48,
    render: (r) => <Punch value={r.punchIn} late={isAfter(r.punchIn, r.checkIn)} />,
  },
  { key: 'checkOut', label: 'Check Out', width: 50, render: (r) => display(r.checkOut) },
  {
    key: 'punchOut',
    label: 'Punch Out',
    width: 50,
    render: (r) => <Punch value={r.punchOut} late={isAfter(r.checkOut, r.punchOut)} />,
  },
  {
    key: 'totalMinutes',
    label: 'Total Minutes',
    width: 60,
    align: 'end',
    render: (r) => display(r.totalMinutes),
  },
  { key: 'early', label: 'Early', width: 50, align: 'end', render: (r) => display(r.early) },
  { key: 'late', label: 'Late', width: 50, align: 'end', render: (r) => display(r.late) },
  {
    key: 'overtime',
    label: 'Overtime',
    width: 66,
    align: 'end',
    render: (r) => display(r.overtime),
  },
  {
    key: 'absence',
    label: 'Absence',
    // CI3 tinted the whole row; InsightReport rows have no class hook, so the cell is tinted.
    render: (r) =>
      String(r.absence ?? '')
        .trim()
        .toLowerCase() === ABSENCE_WITHOUT_PERMISSION ? (
        <span className="att-text-danger">{display(r.absence)}</span>
      ) : (
        display(r.absence)
      ),
  },
  { key: 'totDelay', label: 'Delay', width: 54, align: 'end', render: (r) => display(r.totDelay) },
  {
    key: 'overtimeHrs',
    label: 'Total Overtime',
    width: 76,
    align: 'end',
    render: (r) => display(r.overtimeHrs),
  },
]

const createSource = () =>
  attReportSource(ATT_REPORTS.timesheet, { filterKeys: Object.keys(NO_FILTERS) })

export default function AttTimesheetPage() {
  const [source] = useState(createSource)
  const [initial] = useState(() => {
    const period = payrollPeriodEndingThisMonth(new Date())
    return { ...NO_FILTERS, attDateStart: period.from, attDateEnd: period.to }
  })
  const shifts = useResource('attendance:shift-choices', (signal) =>
    attendanceService.shiftChoices(signal),
  )
  // CI3: every shift name (Timetable_model::get_shift_options), empty names skipped.
  const fields = useMemo(
    () => [
      { key: 'empNo', label: 'Employee Number', type: 'text', placeholder: 'Employee Number' },
      { key: 'empName', label: 'Employee Name', type: 'text', placeholder: 'Employee Name' },
      {
        key: 'shift',
        label: 'Shift',
        type: 'select',
        options: (Array.isArray(shifts.data) ? shifts.data : [])
          .filter((s) => s?.name)
          .map((s) => ({ value: s.name, label: s.name })),
      },
      { key: 'attDateStart', label: 'Attendance Date Start', type: 'date' },
      { key: 'attDateEnd', label: 'Attendance Date End', type: 'date' },
    ],
    [shifts.data],
  )

  return (
    <AttPage title="Timesheet" bare>
      <InsightReport
        variant="att-timesheet"
        title="Timesheet"
        subtitle="Processed attendance per employee and day: punches, late, early, overtime and absence."
        heading="All timesheet records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-timesheet"
        list={source.list}
        pageSize={PAGE_SIZE}
        empty="No timesheet data available."
        initial={initial}
        resetQuery={NO_FILTERS}
        fields={fields}
        columns={COLUMNS}
        cards={[]}
        defaultSort={NO_SORT}
        denseTable
        exportable={false}
        tools={
          <AttExportButton
            source={source}
            permission="ATTENDANCE.TIMESHEET:EXPORT"
            filePrefix="timesheet_data"
          />
        }
        numberOf={(r) => `Emp # ${display(r.empNo)}`}
        rowKey={(r) => `${r.empNo ?? ''}-${r.attDate ?? ''}-${r.shift ?? ''}`}
        summary={(r) => ({
          heading: display(r.empName),
          eyebrow: `${formatIsoDate(r.attDate)} · ${weekdayName(r.attDate)}`,
          meta: display(r.shift),
          facts: [
            ['Emp #', display(r.empNo)],
            ['Shift', display(r.shift)],
            ['Check in', display(r.checkIn)],
            ['Punch in', display(r.punchIn)],
            ['Check out', display(r.checkOut)],
            ['Punch out', display(r.punchOut)],
            ['Total minutes', display(r.totalMinutes)],
            ['Early', display(r.early)],
            ['Late', display(r.late)],
            ['Overtime', display(r.overtime)],
            ['Absence', display(r.absence)],
            ['Delay', display(r.totDelay)],
            ['Total overtime', display(r.overtimeHrs)],
          ],
        })}
      />
    </AttPage>
  )
}
