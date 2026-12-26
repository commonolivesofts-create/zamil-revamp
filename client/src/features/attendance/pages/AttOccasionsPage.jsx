// Occasions (CI3 /occasion): public holidays and occasions, XX_DIGI_ATT_OCCASIONS, and the shifts
// they apply to. Filters name, type, From / To Date (containment), Count As Present, Paid Holiday,
// Is Active; From Date DESC, 30 a page; Reset clears every filter; CSV with the 22 CI3 keys.
import { useMemo, useState } from 'react'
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
  YesNoBadge,
} from '../components/AttSetupUi.jsx'
import {
  formatDateTime,
  requireFields,
  useAttForm,
  useAttSave,
  YES_NO_OPTIONS,
} from '../attSetup.js'
import { ATT_BREADCRUMB, display, formatIsoDate } from '../attFormat.js'
import { ATT_SETUP_REPORTS, attendanceSetupService } from '../attendanceSetupService.js'
import { attReportSource } from '../attReportSource.js'
import '@/styles/attendance-ops.css'

const PAGE_SIZE = 30
const MANAGE = 'ATTENDANCE.OCCASIONS:MANAGE'
const NO_FILTERS = Object.freeze({
  occasionName: '',
  occasionType: '',
  fromDate: '',
  toDate: '',
  countAsPresent: '',
  paidHoliday: '',
  isActive: '',
})
const NO_SORT = Object.freeze({ key: '', order: 'asc' })
const FIELDS = [
  { key: 'occasionName', label: 'Occasion name', type: 'text', placeholder: 'Occasion name' },
  { key: 'occasionType', label: 'Occasion type', type: 'text', placeholder: 'Occasion type' },
  { key: 'fromDate', label: 'From date', type: 'date' },
  { key: 'toDate', label: 'To date', type: 'date' },
  { key: 'countAsPresent', label: 'Count as present', type: 'select', options: YES_NO_OPTIONS },
  { key: 'paidHoliday', label: 'Paid holiday', type: 'select', options: YES_NO_OPTIONS },
  { key: 'isActive', label: 'Is active', type: 'select', options: YES_NO_OPTIONS },
]

const EMPTY = Object.freeze({
  occasionName: '',
  fromDate: '',
  toDate: '',
  occasionType: '',
  countAsPresent: 'Y',
  paidHoliday: 'Y',
  isActive: 'Y',
  shiftIds: [],
  remarks: '',
})
const toValues = (row) => ({
  occasionName: row.occasionName ?? '',
  fromDate: row.fromDate ?? '',
  toDate: row.toDate ?? '',
  occasionType: row.occasionType ?? '',
  countAsPresent: row.countAsPresent ?? 'Y',
  paidHoliday: row.paidHoliday ?? 'Y',
  isActive: row.isActive ?? 'Y',
  shiftIds: Array.isArray(row.shiftIds) ? row.shiftIds : [],
  remarks: row.remarks ?? '',
})
const LABELS = { occasionName: 'Occasion Name', fromDate: 'From Date', toDate: 'To Date' }
const yesNoText = (value) => (value === 'Y' ? 'Yes' : value === 'N' ? 'No' : '—')

const createSource = () =>
  attReportSource(ATT_SETUP_REPORTS.occasions, {
    filterKeys: Object.keys(NO_FILTERS),
    service: attendanceSetupService,
  })

function OccasionDialog({ row, shifts, onClose, onSaved }) {
  const isNew = !row
  const form = useAttForm(isNew ? EMPTY : toValues(row))
  const { pending, run } = useAttSave()
  const [formError, setFormError] = useState('')
  const { values, errors, bind, set } = form
  const id = (key) => `att-occ-${key}`

  const toggleShift = (shiftId) =>
    set({
      shiftIds: values.shiftIds.includes(shiftId)
        ? values.shiftIds.filter((v) => v !== shiftId)
        : [...values.shiftIds, shiftId],
    })

  const submit = async () => {
    const local = requireFields(values, LABELS)
    if (!local.toDate && !local.fromDate && values.toDate < values.fromDate)
      local.toDate = 'To Date must be on or after From Date.'
    if (Object.keys(local).length) {
      form.setErrors(local)
      setFormError('Please correct the highlighted errors and try again.')
      return
    }
    setFormError('')
    const result = await run(
      () =>
        isNew
          ? attendanceSetupService.createOccasion(values)
          : attendanceSetupService.updateOccasion(row.occasionId, values),
      onSaved,
    )
    if (result.fields) {
      form.setErrors(result.fields)
      setFormError('Please correct the highlighted errors and try again.')
    }
  }

  const yesNo = (key, label) => (
    <HrField id={id(key)} label={label} required error={errors[key]}>
      <select id={id(key)} className="ux-select zrv-hr-input" disabled={pending} {...bind(key)}>
        {YES_NO_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </HrField>
  )
  const shiftError = Object.entries(errors).find(([key]) => key.startsWith('shiftIds'))?.[1]

  return (
    <AttFormDialog
      title={isNew ? 'Add Occasion' : 'Edit Occasion'}
      description="Enter occasion details below."
      submitLabel={isNew ? 'Save Occasion' : 'Update Occasion'}
      pending={pending}
      formError={formError}
      onSubmit={submit}
      onClose={onClose}
    >
      <HrField
        id={id('occasionName')}
        label="Occasion Name"
        required
        wide
        error={errors.occasionName}
        lengthUnit="characters"
      >
        <input
          id={id('occasionName')}
          className="ux-input zrv-hr-input"
          maxLength={255}
          placeholder="Enter occasion name"
          disabled={pending}
          {...bind('occasionName')}
        />
      </HrField>
      <HrField id={id('fromDate')} label="From Date" required error={errors.fromDate}>
        <input
          id={id('fromDate')}
          type="date"
          className="ux-input zrv-hr-input"
          disabled={pending}
          {...bind('fromDate')}
        />
      </HrField>
      <HrField id={id('toDate')} label="To Date" required error={errors.toDate}>
        <input
          id={id('toDate')}
          type="date"
          className="ux-input zrv-hr-input"
          disabled={pending}
          {...bind('toDate')}
        />
      </HrField>
      <HrField
        id={id('occasionType')}
        label="Occasion Type"
        error={errors.occasionType}
        lengthUnit="characters"
      >
        <input
          id={id('occasionType')}
          className="ux-input zrv-hr-input"
          maxLength={100}
          placeholder="Enter occasion type"
          disabled={pending}
          {...bind('occasionType')}
        />
      </HrField>
      {yesNo('isActive', 'Is Active')}
      {yesNo('countAsPresent', 'Count As Present')}
      {yesNo('paidHoliday', 'Paid Holiday')}
      <fieldset className="zrv-hr-field zrv-hr-is-wide att-shift-checks" disabled={pending}>
        <legend>Shifts</legend>
        {shifts.length === 0 ? (
          <p className="att-muted">No shifts available.</p>
        ) : (
          shifts.map((shift) => {
            const value = String(shift.id)
            return (
              <label key={value} className="att-check">
                <input
                  type="checkbox"
                  checked={values.shiftIds.includes(value)}
                  onChange={() => toggleShift(value)}
                />
                {shift.name}
              </label>
            )
          })
        )}
        {shiftError && <small className="zrv-auth-field-error">{shiftError}</small>}
      </fieldset>
      <HrField
        id={id('remarks')}
        label="Remarks"
        wide
        error={errors.remarks}
        lengthUnit="characters"
      >
        <textarea
          id={id('remarks')}
          className="ux-input zrv-hr-input"
          rows={3}
          maxLength={500}
          placeholder="Enter remarks"
          disabled={pending}
          {...bind('remarks')}
        />
      </HrField>
    </AttFormDialog>
  )
}

export default function AttOccasionsPage() {
  const [source] = useState(createSource)
  const canManage = usePermissions().can(MANAGE)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [reloadToken, setReloadToken] = useState(0)
  const remove = useAttSave()
  const reload = () => setReloadToken((n) => n + 1)
  const choices = useResource(canManage ? 'attendance:shift-choices' : null, (signal) =>
    attendanceSetupService.shiftChoices(signal),
  )
  const shifts = useMemo(
    () => (Array.isArray(choices.data) ? choices.data.filter((s) => s?.name) : []),
    [choices.data],
  )

  const columns = [
    {
      key: 'occasionName',
      label: 'Occasion Name',
      render: (r) => <b>{display(r.occasionName)}</b>,
    },
    { key: 'fromDate', label: 'From Date', width: 92, render: (r) => formatIsoDate(r.fromDate) },
    { key: 'toDate', label: 'To Date', width: 92, render: (r) => formatIsoDate(r.toDate) },
    { key: 'shiftNames', label: 'Shift', render: (r) => display(r.shiftNames) },
    { key: 'occasionType', label: 'Occasion Type', render: (r) => display(r.occasionType) },
    {
      key: 'countAsPresent',
      label: 'Count As Present',
      render: (r) => <YesNoBadge value={r.countAsPresent} />,
    },
    {
      key: 'paidHoliday',
      label: 'Paid Holiday',
      render: (r) => <YesNoBadge value={r.paidHoliday} />,
    },
    { key: 'isActive', label: 'Is Active', render: (r) => <YesNoBadge value={r.isActive} /> },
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
                label={`occasion ${r.occasionName ?? ''}`}
                onEdit={() => setEditing(r)}
                onDelete={() => setDeleting(r)}
              />
            ),
          },
        ]
      : []),
  ]

  return (
    <AttPage title="Occasions" bare>
      <InsightReport
        variant="att-occasions"
        title="Occasion List"
        subtitle="Holidays and occasions; attendance processing uses them for the shifts listed."
        heading="All occasion records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-occasions"
        list={source.list}
        pageSize={PAGE_SIZE}
        empty="No occasion data available."
        initial={NO_FILTERS}
        resetQuery={NO_FILTERS}
        fields={FIELDS}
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
              permission="ATTENDANCE.OCCASIONS:EXPORT"
              filePrefix="occasion_data"
            />
            {canManage && (
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary"
                onClick={() => setEditing('new')}
              >
                <OrvexaIcon name="plus" size={16} />
                <span className="zrv-ir-btn__label">Add Occasion</span>
              </button>
            )}
          </>
        }
        numberOf={(r) => formatIsoDate(r.fromDate)}
        rowKey={(r) => String(r.occasionId)}
        summary={(r) => ({
          heading: display(r.occasionName),
          eyebrow: `${formatIsoDate(r.fromDate)} – ${formatIsoDate(r.toDate)}`,
          meta: display(r.occasionType),
          facts: [
            ['Shifts', display(r.shiftNames)],
            ['Count as present', yesNoText(r.countAsPresent)],
            ['Paid holiday', yesNoText(r.paidHoliday)],
            ['Is active', yesNoText(r.isActive)],
            ['Remarks', display(r.remarks)],
            ['Created by', display(r.createdBy)],
            ['Created at', formatDateTime(r.createdAt)],
            ['Updated by', display(r.updatedBy)],
            ['Updated at', formatDateTime(r.updatedAt)],
          ],
        })}
      />
      {editing && (
        <OccasionDialog
          row={editing === 'new' ? null : editing}
          shifts={shifts}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      )}
      {deleting && (
        <AttConfirmDelete
          title="Delete Occasion?"
          description={`Are you sure you want to delete "${deleting.occasionName || 'this occasion'}"?`}
          pending={remove.pending}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            remove.run(
              () => attendanceSetupService.deleteOccasion(deleting.occasionId),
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
