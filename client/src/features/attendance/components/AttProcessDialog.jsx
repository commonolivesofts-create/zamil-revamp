// Process Attendance (CI3 mdl-generate-attendance): department, employee and date range, then a
// confirmation step, then the CI3 summary. Same choices, defaults (21st of last month to the 20th
// of this month), checks and messages as CI3; the server repeats every rule.
import { useState } from 'react'
import { toast } from '@/components/feedback/toastStore.js'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { fieldErrorsOf } from '../attSetup.js'
import { AttFormDialog, AttNotice } from './AttSetupUi.jsx'
import { formatIsoDate, payrollPeriodEndingThisMonth } from '../attFormat.js'
import { validateProcess } from '../attOps.js'
import { ALL, attendanceOpsService } from '../attendanceOpsService.js'

const Fact = ({ label, value }) => (
  <div>
    <dt>{label}</dt>
    <dd>{Number(value ?? 0).toLocaleString()}</dd>
  </div>
)

const MAX_ERRORS = 20
/** The first errors of a run; says how many more there are. */
function RunErrors({ items }) {
  if (!items.length) return null
  const more = items.length - MAX_ERRORS
  return (
    <ul className="att-text-danger">
      {items.slice(0, MAX_ERRORS).map(({ key, text }) => (
        <li key={key}>{text}</li>
      ))}
      {more > 0 && <li>{`and ${more.toLocaleString()} more`}</li>}
    </ul>
  )
}

/**
 * @param {{ onClose: () => void, onProcessed?: () => void, service?: object }} props
 */
export default function AttProcessDialog({ onClose, onProcessed, service = attendanceOpsService }) {
  const [values, setValues] = useState(() => {
    const period = payrollPeriodEndingThisMonth(new Date())
    return { department: '', employeeNumber: '', fromDate: period.from, toDate: period.to }
  })
  const [errors, setErrors] = useState({})
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [formError, setFormError] = useState('')
  const [summary, setSummary] = useState(null)

  const departments = useResource('attendance:processing-departments', (signal) =>
    service.departments(signal),
  )
  const department = values.department
  const employees = useResource(
    department && department !== ALL ? `attendance:processing-employees:${department}` : null,
    (signal) => service.employees(department, signal),
  )
  const employeesLoading =
    Boolean(department && department !== ALL) && employees.status === 'loading'

  const set = (patch) => {
    setValues((current) => ({ ...current, ...patch }))
    setErrors({})
    setFormError('')
    setConfirming(false)
    setSummary(null)
  }

  const submit = async () => {
    const problems = validateProcess(values)
    if (Object.keys(problems).length) {
      setErrors(problems)
      return
    }
    if (!confirming) {
      setConfirming(true)
      return
    }
    setPending(true)
    setFormError('')
    try {
      const result = await service.runProcessing(values)
      setSummary(result?.summary ?? null)
      setConfirming(false)
      toast.success(result?.message || 'Attendance process completed.')
      onProcessed?.()
    } catch (error) {
      const fields = fieldErrorsOf(error)
      if (Object.keys(fields).length) setErrors(fields)
      setConfirming(false)
      setFormError(error?.message || 'Attendance process failed. Please try again.')
    } finally {
      setPending(false)
    }
  }

  const departmentList = Array.isArray(departments.data) ? departments.data : []
  const employeeList = Array.isArray(employees.data) ? employees.data : []
  const selectedEmployee =
    values.employeeNumber === ALL
      ? 'every employee'
      : employeeList.find((e) => e.employeeNumber === values.employeeNumber)?.fullName ||
        values.employeeNumber

  return (
    <AttFormDialog
      title="Process Attendance"
      description="Choose department, employee and date range."
      submitLabel={confirming ? 'Yes, process attendance' : 'Process Attendance'}
      pendingLabel="Processing…"
      cancelLabel={summary ? 'Close' : 'Cancel'}
      pending={pending}
      formError={formError}
      notice={
        pending ? (
          <p className="zrv-admin-feedback" role="status">
            Processing attendance. A whole department can take a few minutes; keep this window open.
          </p>
        ) : confirming ? (
          <AttNotice tone="warn">
            This recalculates and overwrites the timesheet of{' '}
            {values.department === ALL ? 'every department' : values.department} ({selectedEmployee}
            ) from {formatIsoDate(values.fromDate)} to {formatIsoDate(values.toDate)}. Continue?
          </AttNotice>
        ) : null
      }
      onSubmit={submit}
      onClose={onClose}
    >
      <HrField
        id="att-process-department"
        label="Department"
        required
        error={errors.department}
        wide
      >
        <select
          id="att-process-department"
          className="ux-select zrv-hr-input"
          disabled={pending}
          value={values.department}
          onChange={(e) =>
            set({
              department: e.target.value,
              employeeNumber: e.target.value === ALL ? ALL : '',
            })
          }
        >
          <option value="">
            {departments.status === 'loading' ? 'Loading Departments...' : 'Select Department'}
          </option>
          <option value={ALL}>{ALL}</option>
          {departmentList.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </HrField>
      <HrField
        id="att-process-employee"
        label="Employee"
        required
        error={errors.employeeNumber}
        hint={employees.status === 'error' ? 'Unable to load employee list.' : undefined}
        wide
      >
        <select
          id="att-process-employee"
          className="ux-select zrv-hr-input"
          disabled={pending || !department || department === ALL || employeesLoading}
          value={values.employeeNumber}
          onChange={(e) => set({ employeeNumber: e.target.value })}
        >
          <option value="">{employeesLoading ? 'Loading Employees...' : 'Select Employee'}</option>
          <option value={ALL}>{ALL}</option>
          {department !== ALL &&
            employeeList.map((e) => (
              <option key={e.employeeNumber} value={e.employeeNumber}>
                {`${e.employeeNumber} - ${e.fullName ?? ''}`}
              </option>
            ))}
        </select>
      </HrField>
      <HrField id="att-process-from" label="From Date" required error={errors.fromDate}>
        <input
          id="att-process-from"
          type="date"
          className="ux-input zrv-hr-input"
          disabled={pending}
          value={values.fromDate}
          onChange={(e) => set({ fromDate: e.target.value })}
        />
      </HrField>
      <HrField id="att-process-to" label="To Date" required error={errors.toDate}>
        <input
          id="att-process-to"
          type="date"
          className="ux-input zrv-hr-input"
          disabled={pending}
          value={values.toDate}
          onChange={(e) => set({ toDate: e.target.value })}
        />
      </HrField>
      {summary && (
        <div className="att-span-all att-process-result" role="status">
          <h3>Attendance process completed.</h3>
          <dl className="att-facts">
            <Fact label="Employees" value={summary.totalEmployees} />
            <Fact label="Processed Rows" value={summary.processedRows} />
            <Fact label="Inserted Rows" value={summary.insertedRows} />
            <Fact label="Updated Rows" value={summary.updatedRows} />
            {summary.errorRows > 0 && <Fact label="Error Rows" value={summary.errorRows} />}
          </dl>
          <RunErrors items={(summary.employeeErrors ?? []).map((text, key) => ({ key, text }))} />
          <RunErrors
            items={(summary.rowErrors ?? []).map((r) => ({
              key: `${r.employeeNumber}-${r.attendanceDate}`,
              text: `${r.employeeNumber} · ${formatIsoDate(r.attendanceDate)}: ${r.error}`,
            }))}
          />
        </div>
      )}
    </AttFormDialog>
  )
}
