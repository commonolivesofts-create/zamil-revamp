// Shifts (CI3 /shifts): XX_DIGI_SHIFT_PR. Filters name, status, start / end day, check in / out;
// ID DESC, 30 a page; Reset clears every filter; CSV with the 19 CI3 keys. The shift name opens
// its weekly Sub Shifts editor, as in CI3. Add / edit in a dialog, delete after confirmation
// (the weekly rows are deleted with the shift; refused while active timetables use it).
import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import AttExportButton from '../components/AttExportButton.jsx'
import AttPage from '../components/AttPage.jsx'
import {
  AttConfirmDelete,
  AttFormDialog,
  AttRowActions,
  StatusBadge,
} from '../components/AttSetupUi.jsx'
import {
  formatDateTime,
  requireFields,
  STATUS_OPTIONS,
  useAttForm,
  useAttSave,
} from '../attSetup.js'
import { ATT_BREADCRUMB, display, formatIsoDate } from '../attFormat.js'
import { ATT_PATHS } from '../attendancePaths.js'
import { ATT_SETUP_REPORTS, attendanceSetupService } from '../attendanceSetupService.js'
import { attReportSource } from '../attReportSource.js'
import '@/styles/attendance-ops.css'

const PAGE_SIZE = 30
const MANAGE = 'ATTENDANCE.SHIFTS:MANAGE'
const NO_FILTERS = Object.freeze({
  shiftName: '',
  status: '',
  startDate: '',
  endDate: '',
  checkIn: '',
  checkOut: '',
})
const NO_SORT = Object.freeze({ key: '', order: 'asc' })

const FIELDS = [
  { key: 'shiftName', label: 'Shift name', type: 'text', placeholder: 'Shift name' },
  { key: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS },
  { key: 'startDate', label: 'Start date', type: 'date' },
  { key: 'endDate', label: 'End date', type: 'date' },
  { key: 'checkIn', label: 'Check in', type: 'text', placeholder: 'HH:MM' },
  { key: 'checkOut', label: 'Check out', type: 'text', placeholder: 'HH:MM' },
]
const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/
/** The filter bar has no time input: check in / out are typed as HH:MM (an exact match, CI3). */
const validateFilters = (draft) =>
  Object.fromEntries(
    ['checkIn', 'checkOut']
      .filter((key) => draft[key] && !HHMM.test(String(draft[key]).trim()))
      .map((key) => [key, 'Use the HH:MM format, for example 07:30.']),
  )

const EMPTY = Object.freeze({
  shiftName: '',
  status: 'ACTIVE',
  startDate: '',
  endDate: '',
  checkIn: '',
  checkOut: '',
  weekdayOvertimeCap: '',
  weekendOvertimeCap: '',
})
const toValues = (row) => ({
  shiftName: row.shiftName ?? '',
  status: row.status ?? 'ACTIVE',
  startDate: row.startDate ?? '',
  endDate: row.endDate ?? '',
  checkIn: row.checkIn ?? '',
  checkOut: row.checkOut ?? '',
  weekdayOvertimeCap: row.weekdayOvertimeCap ?? '',
  weekendOvertimeCap: row.weekendOvertimeCap ?? '',
})
const LABELS = {
  shiftName: 'Shift Name',
  status: 'Status',
  startDate: 'Start Date',
  endDate: 'End Date',
  checkIn: 'Check In',
  checkOut: 'Check Out',
}
const weekPath = (uuid) => `${ATT_PATHS.subShifts}/${encodeURIComponent(uuid)}`

const createSource = () =>
  attReportSource(ATT_SETUP_REPORTS.shifts, {
    filterKeys: Object.keys(NO_FILTERS),
    service: attendanceSetupService,
  })

function ShiftDialog({ row, onClose, onSaved }) {
  const isNew = !row
  const form = useAttForm(isNew ? EMPTY : toValues(row))
  const { pending, run } = useAttSave()
  const [formError, setFormError] = useState('')
  const { values, errors, bind } = form

  const submit = async () => {
    const local = requireFields(values, LABELS)
    if (!local.endDate && values.endDate < values.startDate)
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
          ? attendanceSetupService.createShift(values)
          : attendanceSetupService.updateShift(row.uuid, values),
      onSaved,
    )
    if (result.fields) {
      form.setErrors(result.fields)
      setFormError('Please correct the highlighted errors and try again.')
    }
  }

  const field = (key, label, input, extra = {}) => (
    <HrField id={`att-shift-${key}`} label={label} error={errors[key]} {...extra}>
      {input}
    </HrField>
  )
  const text = (key, props = {}) => (
    <input
      id={`att-shift-${key}`}
      className="ux-input zrv-hr-input"
      disabled={pending}
      {...bind(key)}
      {...props}
    />
  )

  return (
    <AttFormDialog
      title={isNew ? 'Add Shift' : 'Edit Shift'}
      description="Enter shift details below."
      submitLabel={isNew ? 'Save Shift' : 'Update Shift'}
      pending={pending}
      formError={formError}
      onSubmit={submit}
      onClose={onClose}
    >
      {field(
        'shiftName',
        'Shift Name',
        text('shiftName', { type: 'text', maxLength: 100, placeholder: 'Enter shift name' }),
        { required: true, lengthUnit: 'characters' },
      )}
      {field(
        'status',
        'Status',
        <select
          id="att-shift-status"
          className="ux-select zrv-hr-input"
          disabled={pending}
          {...bind('status')}
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>,
        { required: true },
      )}
      {field('startDate', 'Start Date', text('startDate', { type: 'date' }), { required: true })}
      {field('endDate', 'End Date', text('endDate', { type: 'date' }), { required: true })}
      {field('checkIn', 'Check In', text('checkIn', { type: 'time', step: 60 }), {
        required: true,
      })}
      {field('checkOut', 'Check Out', text('checkOut', { type: 'time', step: 60 }), {
        required: true,
      })}
      {field(
        'weekdayOvertimeCap',
        'Weekday Overtime Cap',
        text('weekdayOvertimeCap', {
          type: 'text',
          maxLength: 20,
          placeholder: 'Enter weekday overtime cap',
        }),
        { lengthUnit: 'characters' },
      )}
      {field(
        'weekendOvertimeCap',
        'Weekend Overtime Cap',
        text('weekendOvertimeCap', {
          type: 'text',
          maxLength: 20,
          placeholder: 'Enter weekend overtime cap',
        }),
        { lengthUnit: 'characters' },
      )}
    </AttFormDialog>
  )
}

export default function AttShiftsPage() {
  const [source] = useState(createSource)
  const canManage = usePermissions().can(MANAGE)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [reloadToken, setReloadToken] = useState(0)
  const remove = useAttSave()
  const reload = () => setReloadToken((n) => n + 1)

  const columns = [
    {
      key: 'shiftName',
      label: 'Shift Name',
      render: (r) => (
        <Link
          to={weekPath(r.uuid)}
          title="Manage shift details"
          onClick={(e) => e.stopPropagation()}
        >
          {display(r.shiftName)}
        </Link>
      ),
    },
    { key: 'startDate', label: 'Start Date', width: 92, render: (r) => formatIsoDate(r.startDate) },
    { key: 'endDate', label: 'End Date', width: 92, render: (r) => formatIsoDate(r.endDate) },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'checkIn', label: 'Check In', render: (r) => display(r.checkIn) },
    { key: 'checkOut', label: 'Check Out', render: (r) => display(r.checkOut) },
    {
      key: 'weekdayOvertimeCap',
      label: 'Weekday OT Cap',
      render: (r) => display(r.weekdayOvertimeCap),
    },
    {
      key: 'weekendOvertimeCap',
      label: 'Weekend OT Cap',
      render: (r) => display(r.weekendOvertimeCap),
    },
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
                label={`shift ${r.shiftName ?? ''}`}
                onEdit={() => setEditing(r)}
                onDelete={() => setDeleting(r)}
              />
            ),
          },
        ]
      : []),
  ]

  return (
    <AttPage title="Shifts" bare>
      <InsightReport
        variant="att-shifts"
        title="Shift List"
        subtitle="Working schedules: validity dates, check-in and check-out times and overtime caps."
        heading="All shift records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-shifts"
        list={source.list}
        pageSize={PAGE_SIZE}
        empty="No shift data available."
        initial={NO_FILTERS}
        resetQuery={NO_FILTERS}
        fields={FIELDS}
        columns={columns}
        cards={[]}
        defaultSort={NO_SORT}
        validate={validateFilters}
        denseTable
        exportable={false}
        reloadToken={reloadToken}
        tools={
          <>
            <AttExportButton
              source={source}
              permission="ATTENDANCE.SHIFTS:EXPORT"
              filePrefix="shift_data"
            />
            {canManage && (
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary"
                onClick={() => setEditing('new')}
              >
                <OrvexaIcon name="plus" size={16} />
                <span className="zrv-ir-btn__label">Add Shift</span>
              </button>
            )}
          </>
        }
        numberOf={(r) => display(r.shiftName)}
        rowKey={(r) => r.uuid}
        summary={(r) => ({
          heading: display(r.shiftName),
          eyebrow: `${formatIsoDate(r.startDate)} – ${formatIsoDate(r.endDate)}`,
          meta: display(r.status),
          facts: [
            ['Status', display(r.status)],
            ['Check in', display(r.checkIn)],
            ['Check out', display(r.checkOut)],
            ['Weekday OT cap', display(r.weekdayOvertimeCap)],
            ['Weekend OT cap', display(r.weekendOvertimeCap)],
            ['Created at', formatDateTime(r.createdAt)],
            ['Updated at', formatDateTime(r.updatedAt)],
          ],
        })}
      />
      {editing && (
        <ShiftDialog
          row={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      )}
      {deleting && (
        <AttConfirmDelete
          title="Delete Shift?"
          description={`Are you sure you want to delete "${deleting.shiftName || 'this shift'}"? Its weekly sub-shift times are deleted too.`}
          pending={remove.pending}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            remove.run(
              () => attendanceSetupService.deleteShift(deleting.uuid),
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
