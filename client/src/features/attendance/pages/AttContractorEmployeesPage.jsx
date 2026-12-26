// Contractor Employees (CI3 /contractor/employees): workers supplied by contractors,
// XX_CON_EMPLOYEE_INFO (ADW-owned, decision D5). Filters division, department, contractor number,
// status, from start / to end date; EMP_ID DESC, 30 a page; Reset clears every filter; CSV with
// the 30 CI3 keys. Add / edit in a dialog (the employee number is assigned by the server), delete
// after confirmation. Jobs, direct bosses and production departments come from the EBS mirror;
// while it is missing those lists are empty and say so.
import { useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import AttExportButton from '../components/AttExportButton.jsx'
import AttFieldGroup from '../components/AttFieldGroup.jsx'
import AttPage from '../components/AttPage.jsx'
import {
  AttConfirmDelete,
  AttFormDialog,
  AttRowActions,
  StatusBadge,
} from '../components/AttSetupUi.jsx'
import {
  CONTRACTOR_DEPARTMENTS,
  CONTRACTOR_DIVISIONS,
  CONTRACTOR_FORM_ERROR,
  CONTRACTOR_STATUS_OPTIONS,
  contractorPatch,
  EMPLOYEE_FLAGS,
  EMPTY_EMPLOYEE,
  employeeBody,
  employeeToValues,
  prodDepDisabled,
  validateEmployee,
  divisionOptions,
  withCurrentOption,
} from '../attContractors.js'
import { focusFirstError } from '../attContractorsForm.js'
import { useAttForm, useAttSave } from '../attSetup.js'
import { ATT_BREADCRUMB, display, formatIsoDate } from '../attFormat.js'
import {
  ATT_CONTRACTOR_REPORTS,
  attendanceContractorService,
} from '../attendanceContractorService.js'
import { attReportSource } from '../attReportSource.js'

const PAGE_SIZE = 30
const MANAGE = 'ATTENDANCE.CONTRACTORS:MANAGE'
const NO_FILTERS = Object.freeze({
  division: '',
  department: '',
  conNumber: '',
  status: '',
  startDate: '',
  endDate: '',
})
const NO_SORT = Object.freeze({ key: '', order: 'asc' })
const NO_OPTIONS = Object.freeze({
  departments: [],
  contractors: [],
  jobs: [],
  bosses: [],
  productionDepartments: [],
  unavailable: [],
})
const MIRROR_LISTS = Object.freeze({
  productionDepartments: 'Production',
  jobs: 'Job Title',
  bosses: 'Direct Boss',
})
/** One line for the group: which lists are empty and why (undefined when all are there). */
function mirrorNote(missing) {
  const labels = Object.keys(MIRROR_LISTS)
    .filter((key) => missing.has(key))
    .map((key) => MIRROR_LISTS[key])
  if (!labels.length) return undefined
  return `Not available yet (EBS mirror tables pending): ${labels.join(', ')}. You can save without them.`
}

const createSource = () =>
  attReportSource(ATT_CONTRACTOR_REPORTS.employees, {
    filterKeys: Object.keys(NO_FILTERS),
    service: attendanceContractorService,
  })

function EmployeeDialog({ row, options, onClose, onSaved }) {
  const isNew = !row
  const form = useAttForm(isNew ? EMPTY_EMPLOYEE : employeeToValues(row))
  const { pending, run } = useAttSave()
  const [formError, setFormError] = useState('')
  const { values, errors, bind, set } = form
  const missing = new Set(options.unavailable)
  const noProdDep = prodDepDisabled(values.department)

  const submit = async () => {
    const local = validateEmployee(values)
    if (Object.keys(local).length) {
      form.setErrors(local)
      setFormError(CONTRACTOR_FORM_ERROR)
      focusFirstError()
      return
    }
    setFormError('')
    const body = employeeBody(values)
    const result = await run(
      () =>
        isNew
          ? attendanceContractorService.createEmployee(body)
          : attendanceContractorService.updateEmployee(row.id, body),
      onSaved,
    )
    if (result.fields) {
      form.setErrors(result.fields)
      setFormError(CONTRACTOR_FORM_ERROR)
      focusFirstError()
    }
  }

  const id = (key) => `att-cone-${key}`
  const input = (key, props = {}) => (
    <input
      id={id(key)}
      className="ux-input zrv-hr-input"
      disabled={pending}
      {...bind(key)}
      {...props}
    />
  )
  const select = (key, list, { placeholder = 'Select', onPick, disabled = false, mirror } = {}) => (
    <select
      id={id(key)}
      className="ux-select zrv-hr-input"
      disabled={pending || disabled}
      aria-describedby={mirror && missing.has(mirror) ? id('mirror') : undefined}
      value={values[key] ?? ''}
      onChange={(event) => (onPick ?? ((value) => set({ [key]: value })))(event.target.value)}
    >
      <option value="">{placeholder}</option>
      {withCurrentOption(list, values[key]).map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
  const contractorOptions = options.contractors.map((c) => ({
    value: c.conNumber,
    label: c.conName ? `${c.conNumber} – ${c.conName}` : c.conNumber,
  }))
  const bossOptions = options.bosses.map((b) => ({
    value: b.value,
    label: `${b.label} (${b.value})`,
  }))

  return (
    <AttFormDialog
      title={isNew ? 'Add Employee' : 'Update Employee'}
      description="Enter contractor employee details below."
      submitLabel={isNew ? 'Save Employee' : 'Update Employee'}
      pending={pending}
      formError={formError}
      onSubmit={submit}
      onClose={onClose}
    >
      <AttFieldGroup title="Contract">
        <HrField id={id('division')} label="Division" required error={errors.division}>
          {select('division', divisionOptions(values.division))}
        </HrField>
        <HrField id={id('conNumber')} label="Contractor #" required error={errors.conNumber}>
          {select('conNumber', contractorOptions, {
            onPick: (conNumber) =>
              set({ conNumber, ...(contractorPatch(options.contractors, conNumber) ?? {}) }),
          })}
        </HrField>
        <HrField id={id('conName')} label="Contractor Name" error={errors.conName}>
          {input('conName', { readOnly: true, placeholder: 'Filled from Contractor #' })}
        </HrField>
        <HrField id={id('startDate')} label="Start Date" required error={errors.startDate}>
          {input('startDate', { type: 'date' })}
        </HrField>
        <HrField id={id('endDate')} label="End Date" error={errors.endDate}>
          {input('endDate', { type: 'date' })}
        </HrField>
        <HrField id={id('rate')} label="Rate / Hour" error={errors.rate}>
          {input('rate', {
            inputMode: 'decimal',
            maxLength: 20,
            placeholder: 'Enter rate per hour',
          })}
        </HrField>
      </AttFieldGroup>
      <AttFieldGroup title="Employee">
        <HrField id={id('employeeNumber')} label="Employee #" error={errors.employeeNumber}>
          {input('employeeNumber', { readOnly: true, placeholder: 'Assigned automatically' })}
        </HrField>
        <HrField
          id={id('employeeName')}
          label="Employee Name"
          required
          error={errors.employeeName}
          lengthUnit="characters"
        >
          {input('employeeName', { maxLength: 200, placeholder: 'Enter employee name' })}
        </HrField>
        <HrField id={id('iqamah')} label="Iqamah" error={errors.iqamah} lengthUnit="characters">
          {input('iqamah', { inputMode: 'numeric', maxLength: 20, placeholder: 'Enter Iqamah #' })}
        </HrField>
      </AttFieldGroup>
      <AttFieldGroup title="Job" note={mirrorNote(missing)} noteId={id('mirror')}>
        <HrField id={id('department')} label="Department" error={errors.department}>
          {select('department', CONTRACTOR_DEPARTMENTS, {
            onPick: (department) =>
              set(prodDepDisabled(department) ? { department, prodDep: '' } : { department }),
          })}
        </HrField>
        <HrField id={id('prodDep')} label="Production" error={errors.prodDep}>
          {select('prodDep', options.productionDepartments, {
            disabled: noProdDep,
            mirror: 'productionDepartments',
          })}
        </HrField>
        <HrField id={id('job')} label="Job Title" error={errors.job}>
          {select('job', options.jobs, {
            mirror: 'jobs',
            onPick: (job) =>
              set({ job, jobTitle: options.jobs.find((j) => j.value === job)?.label ?? '' }),
          })}
        </HrField>
        <HrField id={id('directBossId')} label="Direct Boss" error={errors.directBossId}>
          {select('directBossId', bossOptions, {
            mirror: 'bosses',
            onPick: (directBossId) =>
              set({
                directBossId,
                directBoss: options.bosses.find((b) => b.value === directBossId)?.label ?? '',
              }),
          })}
        </HrField>
        <HrField
          id={id('place')}
          label="Place of Work"
          error={errors.place}
          lengthUnit="characters"
        >
          {input('place', { maxLength: 250, placeholder: 'Enter place of work' })}
        </HrField>
        <HrField id={id('replacement')} label="Replacement #" error={errors.replacement}>
          {input('replacement', {
            inputMode: 'numeric',
            maxLength: 20,
            placeholder: 'Enter replacement #',
          })}
        </HrField>
      </AttFieldGroup>
      <AttFieldGroup title="Status and remarks">
        <HrField id={id('status')} label="Status" required error={errors.status}>
          {select('status', CONTRACTOR_STATUS_OPTIONS)}
        </HrField>
        <fieldset className="zrv-hr-field att-con-flags" disabled={pending}>
          <legend>Flags</legend>
          <div>
            {EMPLOYEE_FLAGS.map((flag) => (
              <label key={flag.key} className="att-check">
                <input
                  type="checkbox"
                  checked={values[flag.key] === 'on'}
                  onChange={(event) => set({ [flag.key]: event.target.checked ? 'on' : '' })}
                />
                {flag.label}
              </label>
            ))}
          </div>
        </fieldset>
        <HrField
          id={id('remark')}
          label="Remark"
          wide
          error={errors.remark}
          lengthUnit="characters"
        >
          <textarea
            id={id('remark')}
            className="ux-input zrv-hr-input"
            rows={3}
            maxLength={1000}
            placeholder="Enter remark"
            disabled={pending}
            {...bind('remark')}
          />
        </HrField>
      </AttFieldGroup>
    </AttFormDialog>
  )
}

export default function AttContractorEmployeesPage() {
  const [source] = useState(createSource)
  const canManage = usePermissions().can(MANAGE)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [reloadToken, setReloadToken] = useState(0)
  const remove = useAttSave()
  const reload = () => setReloadToken((n) => n + 1)
  const loaded = useResource('attendance:contractor-employee-options', (signal) =>
    attendanceContractorService.employeeOptions(signal),
  )
  const options = useMemo(() => ({ ...NO_OPTIONS, ...(loaded.data ?? {}) }), [loaded.data])
  const fields = useMemo(
    () => [
      { key: 'division', label: 'Division', type: 'select', options: CONTRACTOR_DIVISIONS },
      {
        key: 'department',
        label: 'Department',
        type: 'select',
        options: options.departments.map((value) => ({ value, label: value })),
      },
      { key: 'conNumber', label: 'Contractor Number', type: 'text', placeholder: 'Contractor #' },
      { key: 'status', label: 'Status', type: 'select', options: CONTRACTOR_STATUS_OPTIONS },
      { key: 'startDate', label: 'From start date', type: 'date' },
      { key: 'endDate', label: 'To end date', type: 'date' },
    ],
    [options.departments],
  )

  const columns = [
    { key: 'employeeNumber', label: 'Employee #', render: (r) => display(r.employeeNumber) },
    { key: 'division', label: 'Division', render: (r) => display(r.division) },
    { key: 'department', label: 'Department', render: (r) => display(r.department) },
    { key: 'conName', label: 'Contractor Name', render: (r) => display(r.conName) },
    { key: 'conNumber', label: 'Contractor #', render: (r) => display(r.conNumber) },
    {
      key: 'employeeName',
      label: 'Employee Name',
      render: (r) => <b>{display(r.employeeName)}</b>,
    },
    { key: 'startDate', label: 'Start Date', render: (r) => formatIsoDate(r.startDate) },
    { key: 'endDate', label: 'End Date', render: (r) => formatIsoDate(r.endDate) },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    ...(canManage
      ? [
          {
            key: 'actions',
            label: 'Action',
            render: (r) => (
              <AttRowActions
                label={`employee ${r.employeeName ?? r.employeeNumber ?? ''}`}
                onEdit={() => setEditing(r)}
                onDelete={() => setDeleting(r)}
              />
            ),
          },
        ]
      : []),
  ]

  return (
    <AttPage title="Contractor Employees" bare>
      <InsightReport
        variant="att-contractor-employees"
        title="Contractor Employees"
        subtitle="Workers supplied by contractors: division, department, contract dates and status."
        heading="All contractor employee records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-contractor-employees"
        list={source.list}
        pageSize={PAGE_SIZE}
        empty="No employee data available."
        initial={NO_FILTERS}
        resetQuery={NO_FILTERS}
        fields={fields}
        columns={columns}
        cards={[]}
        defaultSort={NO_SORT}
        denseTable
        exportable={false}
        reloadToken={reloadToken}
        tools={
          <>
            <AttExportButton
              source={source}
              permission="ATTENDANCE.CONTRACTORS:EXPORT"
              filePrefix="contractor_employee_data"
            />
            {canManage && (
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary"
                onClick={() => setEditing('new')}
              >
                <OrvexaIcon name="plus" size={16} />
                <span className="zrv-ir-btn__label">Add Employee</span>
              </button>
            )}
          </>
        }
        numberOf={(r) => `Employee # ${display(r.employeeNumber)}`}
        rowKey={(r) => String(r.id)}
        summary={(r) => ({
          heading: display(r.employeeName),
          eyebrow: `${formatIsoDate(r.startDate)} – ${formatIsoDate(r.endDate)}`,
          meta: display(r.conName),
          facts: [
            ['Employee #', display(r.employeeNumber)],
            ['Contractor', `${display(r.conNumber)} · ${display(r.conName)}`],
            ['Division', display(r.division)],
            ['Department', display(r.department)],
            ['Job title', display(r.jobTitle)],
            ['Direct boss', display(r.directBoss)],
            ['Place of work', display(r.place)],
            ['Rate / hour', display(r.rate)],
            ['Status', display(r.status)],
            ['Remark', display(r.remark)],
          ],
        })}
      />
      {editing && (
        <EmployeeDialog
          row={editing === 'new' ? null : editing}
          options={options}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      )}
      {deleting && (
        <AttConfirmDelete
          title="Delete Employee?"
          description={`Are you sure you want to delete "${deleting.employeeName || deleting.employeeNumber || 'this employee'}"?`}
          pending={remove.pending}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            remove.run(
              () => attendanceContractorService.deleteEmployee(deleting.id),
              () => {
                setDeleting(null)
                reload()
              },
            )
          }
        />
      )}
    </AttPage>
  )
}
