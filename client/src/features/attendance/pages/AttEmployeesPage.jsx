// Employee Details (CI3 /report/employee-details): current employees from XX_DIGI_EMP_MASTER,
// paged on the server (POST /attendance/employees/list, 30 rows), CSV from the server's export.
import { useState } from 'react'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import AttExportButton from '../components/AttExportButton.jsx'
import AttPage from '../components/AttPage.jsx'
import { ATT_BREADCRUMB, display, formatIsoDate } from '../attFormat.js'
import { ATT_REPORTS } from '../attendanceService.js'
import { attReportSource } from '../attReportSource.js'

const PAGE_SIZE = 30
const INITIAL = Object.freeze({
  fullName: '',
  employeeNumber: '',
  email: '',
  jobTitle: '',
  department: '',
  joiningDate: '',
})
const FIELDS = [
  { key: 'fullName', label: 'Employee', type: 'text', placeholder: 'Employee name' },
  { key: 'employeeNumber', label: 'Emp No', type: 'text', placeholder: 'Employee number' },
  { key: 'email', label: 'Email', type: 'text', placeholder: 'Email' },
  { key: 'jobTitle', label: 'Job title', type: 'text', placeholder: 'Job title' },
  { key: 'department', label: 'Department', type: 'text', placeholder: 'Department' },
  { key: 'joiningDate', label: 'Joining date', type: 'date' },
]
const COLUMNS = [
  { key: 'employeeNumber', label: 'Emp No', width: 84, render: (r) => display(r.employeeNumber) },
  { key: 'fullName', label: 'Employee Name', render: (r) => <b>{display(r.fullName)}</b> },
  { key: 'email', label: 'Email', render: (r) => display(r.email) },
  { key: 'jobTitle', label: 'Job Title', render: (r) => display(r.jobTitle) },
  { key: 'department', label: 'Department', render: (r) => display(r.department) },
  {
    key: 'joiningDate',
    label: 'Joining Date',
    width: 112,
    render: (r) => formatIsoDate(r.joiningDate),
  },
]
const NO_SORT = Object.freeze({ key: '', order: 'asc' })

const createSource = () =>
  attReportSource(ATT_REPORTS.employees, { filterKeys: Object.keys(INITIAL) })

export default function AttEmployeesPage() {
  const [source] = useState(createSource)
  return (
    <AttPage title="Employee Details" bare>
      <InsightReport
        variant="att-employees"
        title="Employee Details"
        subtitle="All current employee records from the employee master."
        heading="All employee records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-employees"
        list={source.list}
        pageSize={PAGE_SIZE}
        empty="No employees match the selected filters."
        initial={INITIAL}
        fields={FIELDS}
        columns={COLUMNS}
        cards={[]}
        defaultSort={NO_SORT}
        exportable={false}
        tools={
          <AttExportButton
            source={source}
            permission="ATTENDANCE.EMPLOYEE_DETAILS:EXPORT"
            filePrefix="employee_data"
          />
        }
        numberOf={(r) => `Emp # ${display(r.employeeNumber)}`}
        rowKey={(r) => `${r.employeeNumber ?? ''}-${r.userId ?? ''}`}
        summary={(r) => ({
          heading: display(r.fullName),
          eyebrow: display(r.department),
          meta: display(r.jobTitle),
          facts: [
            ['Emp No', display(r.employeeNumber)],
            ['Email', display(r.email)],
            ['Job title', display(r.jobTitle)],
            ['Department', display(r.department)],
            ['Joining date', formatIsoDate(r.joiningDate)],
          ],
        })}
      />
    </AttPage>
  )
}
