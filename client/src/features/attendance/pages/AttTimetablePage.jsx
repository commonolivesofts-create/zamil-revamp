// Timetable (CI3 /timetable): employee-to-shift assignments, XX_DIGI_TIMETABLE_PR. Every version
// is listed (ACTIVE and INACTIVE), ID DESC, 30 a page; Reset clears every filter; CSV with the 17
// CI3 keys. Editing keeps history: the edited row becomes INACTIVE and a new ACTIVE row is saved.
// The employee name is looked up as the number is typed (3+ digits, newest lookup wins).
import { useEffect, useMemo, useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import AttExportButton from '../components/AttExportButton.jsx'
import AttPage from '../components/AttPage.jsx'
import {
  AttConfirmDelete,
  AttFormDialog,
  AttRowActions,
  StatusBadge,
  YesNoBadge,
} from '../components/AttSetupUi.jsx'
import {
  formatDateTime,
  requireFields,
  STATUS_OPTIONS,
  useAttForm,
  useAttSave,
  YES_NO_OPTIONS,
} from '../attSetup.js'
import { ATT_BREADCRUMB, display, formatIsoDate } from '../attFormat.js'
import { ATT_SETUP_REPORTS, attendanceSetupService } from '../attendanceSetupService.js'
import { attReportSource } from '../attReportSource.js'
import '@/styles/attendance-ops.css'

const PAGE_SIZE = 30
const MANAGE = 'ATTENDANCE.TIMETABLES:MANAGE'
const NO_FILTERS = Object.freeze({
  empNo: '',
  empName: '',
  shiftId: '',
  status: '',
  startDate: '',
  endDate: '',
})
const NO_SORT = Object.freeze({ key: '', order: 'asc' })

const EMPTY = Object.freeze({
  empNo: '',
  empName: '',
  shiftId: '',
  // CI3: no default; the user picks a status (a new version is saved ACTIVE regardless).
  status: '',
  startDate: '',
  endDate: '',
  overtimeAllowed: 'N',
  excludeTimesheet: 'N',
})
const toValues = (row) => ({
  empNo: row.empNo ?? '',
  empName: row.empName ?? '',
  shiftId: row.shiftId ? String(row.shiftId) : '',
  status: row.status ?? 'ACTIVE',
  startDate: row.startDate ?? '',
  endDate: row.endDate ?? '',
  overtimeAllowed: row.overtimeAllowed === 'Y' ? 'Y' : 'N',
  excludeTimesheet: row.excludeTimesheet === 'Y' ? 'Y' : 'N',
})
const LABELS = {
  empNo: 'Employee Number',
  empName: 'Employee Name',
  shiftId: 'Shift',
  status: 'Status',
  startDate: 'Start Date',
}

const createSource = () =>
  attReportSource(ATT_SETUP_REPORTS.timetables, {
    filterKeys: Object.keys(NO_FILTERS),
    service: attendanceSetupService,
  })

function TimetableDialog({ row, shiftOptions, onClose, onSaved }) {
  const isNew = !row
  const form = useAttForm(isNew ? EMPTY : toValues(row))
  const { pending, run } = useAttSave()
  const [formError, setFormError] = useState('')
  const [lookup, setLookup] = useState('')
  const lookupAbort = useRef(null)
  const autoFilled = useRef(false)
  const { values, errors, bind, set } = form

  useEffect(() => () => lookupAbort.current?.abort(), [])

  /** CI3 scheduleEmployeeLookup: from 3 digits, the newest lookup wins. */
  const lookupEmployee = (raw) => {
    lookupAbort.current?.abort()
    const empNo = raw.trim()
    const clearAutoFilled = () => {
      if (autoFilled.current) set({ empName: '' })
      autoFilled.current = false
    }
    if (!/^\d{3,15}$/.test(empNo)) {
      clearAutoFilled()
      setLookup('')
      return
    }
    const controller = new AbortController()
    lookupAbort.current = controller
    setLookup('Looking up employee...')
    attendanceSetupService.lookupEmployee(empNo, controller.signal).then(
      (employee) => {
        if (controller.signal.aborted) return
        set({ empName: employee?.fullName ?? '' })
        autoFilled.current = true
        setLookup('Employee found.')
      },
      (error) => {
        if (controller.signal.aborted) return
        if (error?.status === 404) {
          clearAutoFilled()
          setLookup('Employee not found.')
        } else setLookup('Unable to verify employee right now.')
      },
    )
  }

  const submit = async () => {
    const local = requireFields(values, LABELS)
    if (!local.empNo && !/^0*[1-9]\d{0,14}$/.test(values.empNo.trim()))
      local.empNo = 'The Employee Number field must be a valid positive number.'
    if (!local.startDate && values.endDate && values.endDate < values.startDate)
      local.endDate = 'End Date must be on or after Start Date.'
    if (Object.keys(local).length) {
      form.setErrors(local)
      setFormError('Please correct the highlighted errors and try again.')
      return
    }
    setFormError('')
    const result = await run(
      () =>
        isNew
          ? attendanceSetupService.createTimetable(values)
          : attendanceSetupService.updateTimetable(row.uuid, values),
      onSaved,
    )
    if (result.fields) {
      form.setErrors(result.fields)
      setFormError('Please correct the highlighted errors and try again.')
    }
  }

  const id = (key) => `att-tt-${key}`
  const select = (key, options, placeholder) => (
    <select id={id(key)} className="ux-select zrv-hr-input" disabled={pending} {...bind(key)}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )

  return (
    <AttFormDialog
      title={isNew ? 'Add Timetable' : 'Edit Timetable'}
      description={
        isNew
          ? undefined
          : 'Saving keeps the current row as history (INACTIVE) and stores a new row.'
      }
      submitLabel={isNew ? 'Save Timetable' : 'Update Timetable'}
      pending={pending}
      formError={formError}
      onSubmit={submit}
      onClose={onClose}
    >
      <HrField
        id={id('empNo')}
        label="Employee Number"
        required
        error={errors.empNo}
        hint={lookup || 'The name is filled in from the employee master.'}
      >
        <input
          id={id('empNo')}
          className="ux-input zrv-hr-input"
          inputMode="numeric"
          maxLength={15}
          disabled={pending}
          value={values.empNo}
          onChange={(event) => {
            set({ empNo: event.target.value })
            lookupEmployee(event.target.value)
          }}
        />
      </HrField>
      <HrField
        id={id('empName')}
        label="Employee Name"
        required
        error={errors.empName}
        lengthUnit="characters"
      >
        <input
          id={id('empName')}
          className="ux-input zrv-hr-input"
          maxLength={150}
          disabled={pending}
          {...bind('empName')}
        />
      </HrField>
      <HrField id={id('shiftId')} label="Shift" required error={errors.shiftId}>
        {select(
          'shiftId',
          shiftOptions.map((o) => ({ ...o, label: `${o.label} (#${o.value})` })),
          'Select shift',
        )}
      </HrField>
      <HrField id={id('status')} label="Status" required error={errors.status}>
        {select('status', STATUS_OPTIONS, 'Select status')}
      </HrField>
      <HrField id={id('startDate')} label="Start Date" required error={errors.startDate}>
        <input
          id={id('startDate')}
          type="date"
          className="ux-input zrv-hr-input"
          disabled={pending}
          {...bind('startDate')}
        />
      </HrField>
      <HrField id={id('endDate')} label="End Date" error={errors.endDate}>
        <input
          id={id('endDate')}
          type="date"
          className="ux-input zrv-hr-input"
          disabled={pending}
          {...bind('endDate')}
        />
      </HrField>
      <HrField
        id={id('overtimeAllowed')}
        label="Overtime Allowed"
        required
        error={errors.overtimeAllowed}
      >
        {select('overtimeAllowed', YES_NO_OPTIONS)}
      </HrField>
      <HrField
        id={id('excludeTimesheet')}
        label="Exclude Timesheet"
        required
        error={errors.excludeTimesheet}
      >
        {select('excludeTimesheet', YES_NO_OPTIONS)}
      </HrField>
    </AttFormDialog>
  )
}

export default function AttTimetablePage() {
  const [source] = useState(createSource)
  const canManage = usePermissions().can(MANAGE)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [reloadToken, setReloadToken] = useState(0)
  const remove = useAttSave()
  const reload = () => setReloadToken((n) => n + 1)
  const shifts = useResource('attendance:shift-choices', (signal) =>
    attendanceSetupService.shiftChoices(signal),
  )
  const shiftOptions = useMemo(
    () =>
      (Array.isArray(shifts.data) ? shifts.data : []).map((s) => ({
        value: String(s.id),
        label: s.name,
      })),
    [shifts.data],
  )
  const fields = useMemo(
    () => [
      { key: 'empNo', label: 'Emp No', type: 'text', placeholder: 'Emp No' },
      { key: 'empName', label: 'Employee', type: 'text', placeholder: 'Employee name' },
      { key: 'shiftId', label: 'Shift', type: 'select', options: shiftOptions },
      { key: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS },
      { key: 'startDate', label: 'Start date', type: 'date' },
      { key: 'endDate', label: 'End date', type: 'date' },
    ],
    [shiftOptions],
  )

  const columns = [
    { key: 'empNo', label: 'Emp No', render: (r) => display(r.empNo) },
    { key: 'empName', label: 'Emp Name', render: (r) => <b>{display(r.empName)}</b> },
    { key: 'shiftName', label: 'Shift', render: (r) => display(r.shiftName) },
    { key: 'startDate', label: 'Start Date', width: 92, render: (r) => formatIsoDate(r.startDate) },
    { key: 'endDate', label: 'End Date', width: 92, render: (r) => formatIsoDate(r.endDate) },
    {
      key: 'overtimeAllowed',
      label: 'Overtime Allowed',
      render: (r) => <YesNoBadge value={r.overtimeAllowed} />,
    },
    {
      key: 'excludeTimesheet',
      label: 'Exclude Timesheet',
      render: (r) => <YesNoBadge value={r.excludeTimesheet} />,
    },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'createdAt',
      label: 'Created At',
      width: 150,
      render: (r) => formatDateTime(r.createdAt),
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            label: 'Action',
            width: 80,
            render: (r) => (
              <AttRowActions
                label={`timetable of ${r.empName ?? r.empNo ?? ''}`}
                onEdit={() => setEditing(r)}
                onDelete={() => setDeleting(r)}
              />
            ),
          },
        ]
      : []),
  ]

  return (
    <AttPage title="Timetable" bare>
      <InsightReport
        variant="att-timetable"
        title="Timetable List"
        subtitle="Which shift each employee works, from when, and whether overtime is allowed."
        heading="All timetable records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-timetable"
        list={source.list}
        pageSize={PAGE_SIZE}
        empty="No timetable data available."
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
              permission="ATTENDANCE.TIMETABLES:EXPORT"
              filePrefix="timetable_data"
            />
            {canManage && (
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary"
                onClick={() => setEditing('new')}
              >
                <OrvexaIcon name="plus" size={16} />
                <span className="zrv-ir-btn__label">Add Timetable</span>
              </button>
            )}
          </>
        }
        numberOf={(r) => `Emp # ${display(r.empNo)}`}
        rowKey={(r) => r.uuid}
        summary={(r) => ({
          heading: display(r.empName),
          eyebrow: `${formatIsoDate(r.startDate)} – ${formatIsoDate(r.endDate)}`,
          meta: display(r.shiftName),
          facts: [
            ['Emp #', display(r.empNo)],
            ['Shift', display(r.shiftName)],
            ['Status', display(r.status)],
            ['Overtime allowed', r.overtimeAllowed === 'Y' ? 'Yes' : 'No'],
            ['Exclude timesheet', r.excludeTimesheet === 'Y' ? 'Yes' : 'No'],
            ['Created at', formatDateTime(r.createdAt)],
            ['Updated at', formatDateTime(r.updatedAt)],
          ],
        })}
      />
      {editing && (
        <TimetableDialog
          row={editing === 'new' ? null : editing}
          shiftOptions={shiftOptions}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      )}
      {deleting && (
        <AttConfirmDelete
          title="Delete Timetable?"
          description={`Are you sure you want to delete "${deleting.empName || 'this timetable'}"? Only this version row is removed.`}
          pending={remove.pending}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            remove.run(
              () => attendanceSetupService.deleteTimetable(deleting.uuid),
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
