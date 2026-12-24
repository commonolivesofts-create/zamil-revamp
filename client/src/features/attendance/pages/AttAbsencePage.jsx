// Absence (CI3 /report/absence): leave records from XX_DIGI_EMP_ABSENCE_TYPE. Opens on the
// current payroll period (21st of last month to the 20th of this month); Reset clears every
// filter, the dates included, as in CI3. 30 rows a page; CSV from the server's export.
import { useState } from 'react'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import AttExportButton from '../components/AttExportButton.jsx'
import AttPage from '../components/AttPage.jsx'
import {
  ATT_BREADCRUMB,
  display,
  formatStoredDate,
  payrollPeriodEndingThisMonth,
} from '../attFormat.js'
import { ATT_REPORTS } from '../attendanceService.js'
import { attReportSource } from '../attReportSource.js'

const PAGE_SIZE = 30
const APPROVAL_STATUSES = Object.freeze(['APPROVED', 'AWAITING', 'DENIED'])
const STATUS_TONES = Object.freeze({ APPROVED: 'good', AWAITING: 'warn', DENIED: 'bad' })
/** Badge tone for an approval status (CI3 absence-status-approved / awaiting / denied). */
const statusTone = (status) =>
  STATUS_TONES[
    String(status ?? '')
      .trim()
      .toUpperCase()
  ] ?? 'neutral'

const NO_FILTERS = Object.freeze({
  empName: '',
  empNo: '',
  departmentName: '',
  position: '',
  leaveType: '',
  approvalStatus: '',
  leaveFrom: '',
  leaveTo: '',
})
const FIELDS = [
  { key: 'empName', label: 'Employee', type: 'text', placeholder: 'Employee name' },
  { key: 'empNo', label: 'Emp No', type: 'text', placeholder: 'Employee number' },
  { key: 'departmentName', label: 'Department', type: 'text', placeholder: 'Department name' },
  { key: 'position', label: 'Position', type: 'text', placeholder: 'Position' },
  { key: 'leaveType', label: 'Leave type', type: 'text', placeholder: 'Leave type' },
  {
    key: 'approvalStatus',
    label: 'Approval status',
    type: 'select',
    options: APPROVAL_STATUSES.map((value) => ({ value, label: value })),
  },
  { key: 'leaveFrom', label: 'Leave from', type: 'date' },
  { key: 'leaveTo', label: 'Leave to', type: 'date' },
]
const COLUMNS = [
  { key: 'empNo', label: 'Emp No', width: 72, render: (r) => display(r.empNo) },
  { key: 'departmentName', label: 'Department', render: (r) => display(r.departmentName) },
  { key: 'empName', label: 'Employee Name', render: (r) => <b>{display(r.empName)}</b> },
  { key: 'position', label: 'Position', render: (r) => display(r.position) },
  {
    key: 'leaveStartDate',
    label: 'Leave Start Date',
    width: 110,
    render: (r) => formatStoredDate(r.leaveStartDate),
  },
  {
    key: 'leaveEndDate',
    label: 'Leave End Date',
    width: 106,
    render: (r) => formatStoredDate(r.leaveEndDate),
  },
  {
    key: 'totalDays',
    label: 'Total Days',
    width: 82,
    align: 'end',
    render: (r) => display(r.totalDays),
  },
  { key: 'leaveType', label: 'Leave Type', render: (r) => display(r.leaveType) },
  {
    key: 'approvalStatus',
    label: 'Approval Status',
    width: 118,
    render: (r) => <Badge tone={statusTone(r.approvalStatus)}>{display(r.approvalStatus)}</Badge>,
  },
]
const NO_SORT = Object.freeze({ key: '', order: 'asc' })

const createSource = () =>
  attReportSource(ATT_REPORTS.absences, { filterKeys: Object.keys(NO_FILTERS) })

export default function AttAbsencePage() {
  const [source] = useState(createSource)
  const [initial] = useState(() => {
    const period = payrollPeriodEndingThisMonth(new Date())
    return { ...NO_FILTERS, leaveFrom: period.from, leaveTo: period.to }
  })
  return (
    <AttPage title="Absence Details" bare>
      <InsightReport
        variant="att-absence"
        title="Absence Details"
        subtitle="Leave and absence records, from the 21st of last month to the 20th of this month."
        heading="All absence records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-absences"
        list={source.list}
        pageSize={PAGE_SIZE}
        empty="No absence records match the selected filters."
        initial={initial}
        resetQuery={NO_FILTERS}
        fields={FIELDS}
        columns={COLUMNS}
        cards={[]}
        defaultSort={NO_SORT}
        exportable={false}
        tools={
          <AttExportButton
            source={source}
            permission="ATTENDANCE.ABSENCES:EXPORT"
            filePrefix="absence_data"
          />
        }
        numberOf={(r) => `Emp # ${display(r.empNo)}`}
        rowKey={(r) =>
          `${r.empNo ?? ''}-${r.leaveStartDate ?? ''}-${r.leaveEndDate ?? ''}-${r.leaveType ?? ''}-${r.approvalStatus ?? ''}`
        }
        summary={(r) => ({
          heading: display(r.empName),
          eyebrow: display(r.leaveType),
          meta: `${formatStoredDate(r.leaveStartDate)} – ${formatStoredDate(r.leaveEndDate)}`,
          facts: [
            ['Emp No', display(r.empNo)],
            ['Department', display(r.departmentName)],
            ['Position', display(r.position)],
            ['Leave type', display(r.leaveType)],
            ['Leave start', formatStoredDate(r.leaveStartDate)],
            ['Leave end', formatStoredDate(r.leaveEndDate)],
            ['Total days', display(r.totalDays)],
            ['Approval status', display(r.approvalStatus)],
          ],
        })}
      />
    </AttPage>
  )
}
