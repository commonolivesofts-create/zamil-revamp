// Contractors (CI3 /contractor): contractor companies, XX_CONTRACTOR_INFO (ADW-owned, decision D5).
// Filters contractor number, name, status; CON_ID DESC, 30 a page; Reset clears every filter; CSV
// with the 14 CI3 keys. Add / edit in a dialog, delete after confirmation (refused while the
// contractor still has employees).
import { useState } from 'react'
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
  CONTRACTOR_FORM_ERROR,
  CONTRACTOR_STATUS_OPTIONS,
  contractorToValues,
  EMPTY_CONTRACTOR,
  validateContractor,
  withCurrentOption,
} from '../attContractors.js'
import { focusFirstError } from '../attContractorsForm.js'
import { useAttForm, useAttSave } from '../attSetup.js'
import { ATT_BREADCRUMB, display, formatIsoDate, formatStoredDate } from '../attFormat.js'
import {
  ATT_CONTRACTOR_REPORTS,
  attendanceContractorService,
} from '../attendanceContractorService.js'
import { attReportSource } from '../attReportSource.js'
import '@/styles/attendance-contractor-summary.css'

const PAGE_SIZE = 30
const MANAGE = 'ATTENDANCE.CONTRACTORS:MANAGE'
const NO_FILTERS = Object.freeze({ conNumber: '', conName: '', status: '' })
const NO_SORT = Object.freeze({ key: '', order: 'asc' })

const FIELDS = [
  { key: 'conNumber', label: 'Contractor Number', type: 'text', placeholder: 'Contractor #' },
  { key: 'conName', label: 'Contractor Name', type: 'text', placeholder: 'Contractor Name' },
  { key: 'status', label: 'Status', type: 'select', options: CONTRACTOR_STATUS_OPTIONS },
]

const createSource = () =>
  attReportSource(ATT_CONTRACTOR_REPORTS.contractors, {
    filterKeys: Object.keys(NO_FILTERS),
    service: attendanceContractorService,
  })

function ContractorDialog({ row, onClose, onSaved }) {
  const isNew = !row
  const form = useAttForm(isNew ? EMPTY_CONTRACTOR : contractorToValues(row))
  const { pending, run } = useAttSave()
  const [formError, setFormError] = useState('')
  const { values, errors, bind } = form

  const submit = async () => {
    const local = validateContractor(values)
    if (Object.keys(local).length) {
      form.setErrors(local)
      setFormError(CONTRACTOR_FORM_ERROR)
      focusFirstError()
      return
    }
    setFormError('')
    const result = await run(
      () =>
        isNew
          ? attendanceContractorService.createContractor(values)
          : attendanceContractorService.updateContractor(row.id, values),
      onSaved,
    )
    if (result.fields) {
      form.setErrors(result.fields)
      setFormError(CONTRACTOR_FORM_ERROR)
      focusFirstError()
    }
  }

  const id = (key) => `att-con-${key}`
  const input = (key, props = {}) => (
    <input
      id={id(key)}
      className="ux-input zrv-hr-input"
      disabled={pending}
      {...bind(key)}
      {...props}
    />
  )

  return (
    <AttFormDialog
      title={isNew ? 'Add Contractor' : 'Update Contractor'}
      description="Enter contractor details below."
      submitLabel={isNew ? 'Save Contractor' : 'Update Contractor'}
      pending={pending}
      formError={formError}
      onSubmit={submit}
      onClose={onClose}
    >
      <HrField
        id={id('conNumber')}
        label="Contractor Number"
        required
        error={errors.conNumber}
        lengthUnit="characters"
      >
        {input('conNumber', {
          inputMode: 'numeric',
          maxLength: 50,
          placeholder: 'Enter contractor number',
        })}
      </HrField>
      <HrField
        id={id('conName')}
        label="Contractor Name"
        required
        error={errors.conName}
        lengthUnit="characters"
      >
        {input('conName', { maxLength: 200, placeholder: 'Enter contractor name' })}
      </HrField>
      <HrField id={id('status')} label="Status" required error={errors.status}>
        <select
          id={id('status')}
          className="ux-select zrv-hr-input"
          disabled={pending}
          {...bind('status')}
        >
          <option value="">Select status</option>
          {withCurrentOption(CONTRACTOR_STATUS_OPTIONS, values.status).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </HrField>
      <HrField id={id('rate')} label="Rate / Hour" error={errors.rate}>
        {input('rate', { inputMode: 'decimal', maxLength: 20, placeholder: 'Enter rate per hour' })}
      </HrField>
      <HrField id={id('startDate')} label="Start Date" error={errors.startDate}>
        {input('startDate', { type: 'date' })}
      </HrField>
      <HrField id={id('endDate')} label="End Date" error={errors.endDate}>
        {input('endDate', { type: 'date' })}
      </HrField>
    </AttFormDialog>
  )
}

export default function AttContractorsPage() {
  const [source] = useState(createSource)
  const canManage = usePermissions().can(MANAGE)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [reloadToken, setReloadToken] = useState(0)
  const remove = useAttSave()
  const reload = () => setReloadToken((n) => n + 1)

  const columns = [
    { key: 'conNumber', label: 'Contractor Number', render: (r) => display(r.conNumber) },
    { key: 'conName', label: 'Contractor Name', render: (r) => <b>{display(r.conName)}</b> },
    { key: 'startDate', label: 'Start Date', render: (r) => formatIsoDate(r.startDate) },
    { key: 'endDate', label: 'End Date', render: (r) => formatIsoDate(r.endDate) },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'rate', label: 'Rate / Hour', render: (r) => display(r.rate) },
    { key: 'createdDate', label: 'Created', render: (r) => formatStoredDate(r.createdDate) },
    ...(canManage
      ? [
          {
            key: 'actions',
            label: 'Action',
            render: (r) => (
              <AttRowActions
                label={`contractor ${r.conName ?? r.conNumber ?? ''}`}
                onEdit={() => setEditing(r)}
                onDelete={() => setDeleting(r)}
              />
            ),
          },
        ]
      : []),
  ]

  return (
    <AttPage title="Contractors" bare>
      <InsightReport
        variant="att-contractors"
        title="Contractors"
        subtitle="Contractor companies, their hourly rates and validity dates."
        heading="All contractor records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-contractors"
        list={source.list}
        pageSize={PAGE_SIZE}
        empty="No contractor data available."
        initial={NO_FILTERS}
        resetQuery={NO_FILTERS}
        fields={FIELDS}
        columns={columns}
        cards={[]}
        defaultSort={NO_SORT}
        exportable={false}
        reloadToken={reloadToken}
        tools={
          <>
            <AttExportButton
              source={source}
              permission="ATTENDANCE.CONTRACTORS:EXPORT"
              filePrefix="contractor_data"
            />
            {canManage && (
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary"
                onClick={() => setEditing('new')}
              >
                <OrvexaIcon name="plus" size={16} />
                <span className="zrv-ir-btn__label">Add Contractor</span>
              </button>
            )}
          </>
        }
        numberOf={(r) => `Contractor # ${display(r.conNumber)}`}
        rowKey={(r) => `${r.id}-${r.conNumber}-${r.conName}`} // copied CI3 rows can share an id
        summary={(r) => ({
          heading: display(r.conName),
          eyebrow: `${formatIsoDate(r.startDate)} – ${formatIsoDate(r.endDate)}`,
          meta: display(r.status),
          facts: [
            ['Contractor #', display(r.conNumber)],
            ['Status', display(r.status)],
            ['Rate / hour', display(r.rate)],
            ['Created', formatStoredDate(r.createdDate)],
            ['Updated', formatStoredDate(r.updatedDate)],
          ],
        })}
      />
      {editing && (
        <ContractorDialog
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
          title="Delete Contractor?"
          description={`Are you sure you want to delete "${deleting.conName || deleting.conNumber || 'this contractor'}"? A contractor that still has employees cannot be deleted.`}
          pending={remove.pending}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            remove.run(
              () => attendanceContractorService.deleteContractor(deleting.id),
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
