// Payroll File (CI3 /report/payroll-file): one line per employee for the date range, with manual
// adjustments (PAYROLL_FILE:ADJUST). Opens on the 21st of last month to the 20th of this month;
// Reset clears every filter. 30 rows a page; values are Oracle's own text, overtime shown with 2
// decimals, as CI3. Editing needs both dates applied (CI3 message) and saves for exactly that range.
import { useState } from 'react'
import { toast } from '@/components/feedback/toastStore.js'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import AttExportButton from '../components/AttExportButton.jsx'
import AttPage from '../components/AttPage.jsx'
import { useAttForm, useAttSave } from '../attSetup.js'
import { AttFormDialog } from '../components/AttSetupUi.jsx'
import {
  ATT_BREADCRUMB,
  display,
  formatIsoDate,
  payrollPeriodEndingThisMonth,
} from '../attFormat.js'
import { amount, hours, totalDelay, validateAdjustment } from '../attOps.js'
import { ATT_OPS_REPORTS, attendanceOpsService } from '../attendanceOpsService.js'
import { attReportSource } from '../attReportSource.js'
import '@/styles/attendance-ops.css'

const PAGE_SIZE = 30
const NO_FILTERS = Object.freeze({ empNo: '', empName: '', fromDate: '', toDate: '' })
const NO_SORT = Object.freeze({ key: '', order: 'asc' })
const ADJUST = 'ATTENDANCE.PAYROLL_FILE:ADJUST'

const FIELDS = [
  { key: 'empNo', label: 'Employee Number', type: 'text', placeholder: 'Employee Number' },
  { key: 'empName', label: 'Employee Name', type: 'text', placeholder: 'Employee Name' },
  { key: 'fromDate', label: 'From Date', type: 'date' },
  { key: 'toDate', label: 'To Date', type: 'date' },
]

function AdjustmentDialog({ initial, onClose, onSaved }) {
  const { values, set, bind, errors, setErrors } = useAttForm(initial)
  const { pending, run } = useAttSave()
  const [formError, setFormError] = useState('')

  const change = (key) => (event) => {
    const patch = { [key]: event.target.value }
    if (key === 'late' || key === 'early') {
      const next = { ...values, ...patch }
      patch.totDelay = totalDelay(next.late, next.early)
    }
    set(patch)
  }
  const submit = async () => {
    const problems = validateAdjustment(values)
    if (Object.keys(problems).length) {
      setErrors(problems)
      setFormError('Please correct the highlighted errors and try again.')
      return
    }
    setFormError('')
    const outcome = await run(() => attendanceOpsService.saveAdjustment(values), onSaved)
    if (outcome.fields) {
      setErrors(outcome.fields)
      setFormError('Please correct the highlighted errors and try again.')
    }
  }
  const number = (key, label, { readOnly = false, step = '0.01', autoFocus = false } = {}) => (
    <HrField id={`att-pay-${key}`} label={label} error={errors[key]} required={!readOnly}>
      <input
        id={`att-pay-${key}`}
        type="number"
        min="0"
        step={step}
        inputMode={step === '1' ? 'numeric' : 'decimal'}
        className="ux-input zrv-hr-input"
        disabled={pending}
        readOnly={readOnly}
        data-autofocus={autoFocus || undefined}
        value={values[key] ?? ''}
        onChange={change(key)}
      />
    </HrField>
  )

  return (
    <AttFormDialog
      title="Edit Payroll File"
      description={`${initial.empNo} · ${formatIsoDate(initial.fromDate)} to ${formatIsoDate(initial.toDate)}`}
      submitLabel="Save"
      pending={pending}
      formError={formError}
      onSubmit={submit}
      onClose={onClose}
      columns={3}
    >
      <HrField id="att-pay-empName" label="Employee Name" wide>
        <input
          id="att-pay-empName"
          className="ux-input zrv-hr-input"
          readOnly
          {...bind('empName')}
        />
      </HrField>
      {number('late', 'Late', { autoFocus: true })}
      {number('early', 'Early')}
      {number('totDelay', 'Total Delay', { readOnly: true })}
      {number('overtimeHrs', 'Overtime Hours')}
      {number('absenceWo', 'Absence WO', { step: '1' })}
    </AttFormDialog>
  )
}

export default function AttPayrollFilePage() {
  const permissions = usePermissions()
  const canAdjust = permissions.can(ADJUST)
  const [reloadToken, setReloadToken] = useState(0)
  const [editing, setEditing] = useState(null)
  // Filters of the list shown: the adjustment uses them, not unapplied input (CI3 used the inputs).
  const [tracker] = useState(() => ({ applied: {} }))
  const [source] = useState(() => {
    const base = attReportSource(ATT_OPS_REPORTS.payroll, {
      filterKeys: Object.keys(NO_FILTERS),
      service: attendanceOpsService,
    })
    return Object.freeze({
      ...base,
      // The adjustment uses the dates of the list shown (the applied filters), not unapplied input.
      list: (query = {}, options) => {
        if ((query.limit ?? PAGE_SIZE) > 1) tracker.applied = base.filtersOf(query)
        return base.list(query, options)
      },
    })
  })
  const [initial] = useState(() => {
    const period = payrollPeriodEndingThisMonth(new Date())
    return { ...NO_FILTERS, fromDate: period.from, toDate: period.to }
  })

  const edit = (row) => {
    const { fromDate, toDate } = tracker.applied
    if (!fromDate || !toDate) {
      toast.error('From Date and To Date are required before editing payroll file.')
      return
    }
    setEditing({
      empNo: row.empNo ?? '',
      empName: row.empName ?? '',
      fromDate,
      toDate,
      late: amount(row.late),
      early: amount(row.early),
      totDelay: amount(row.totDelay),
      overtimeHrs: amount(row.overtimeHrs),
      absenceWo: amount(row.absenceWo),
    })
  }

  const columns = [
    { key: 'empNo', label: 'Emp No', render: (r) => display(r.empNo) },
    { key: 'empName', label: 'Emp Name', render: (r) => <b>{display(r.empName)}</b> },
    { key: 'late', label: 'Late', width: 100, align: 'end', render: (r) => display(r.late) },
    { key: 'early', label: 'Early', width: 100, align: 'end', render: (r) => display(r.early) },
    {
      key: 'totDelay',
      label: 'TOT_DELAY',
      width: 110,
      align: 'end',
      render: (r) => display(r.totDelay),
    },
    {
      key: 'overtimeHrs',
      label: 'Overtime hrs',
      width: 120,
      align: 'end',
      render: (r) => hours(r.overtimeHrs),
    },
    {
      key: 'absenceWo',
      label: 'Absence WO',
      width: 110,
      align: 'end',
      render: (r) => display(r.absenceWo),
    },
    ...(canAdjust
      ? [
          {
            key: 'action',
            label: 'Action',
            render: (r) => (
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--utility"
                title="Edit payroll file"
                aria-label={`Edit payroll file of ${r.empName ?? r.empNo ?? 'employee'}`}
                onClick={(event) => {
                  event.stopPropagation()
                  edit(r)
                }}
              >
                <OrvexaIcon name="pencil" size={15} />
              </button>
            ),
          },
        ]
      : []),
  ]

  return (
    <AttPage title="Payroll File" bare>
      <InsightReport
        variant="att-payroll"
        title="Payroll File"
        subtitle="Late, early, overtime and absence per employee for the payroll period, with adjustments."
        heading="All payroll file records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-payroll-file"
        list={source.list}
        reloadToken={reloadToken}
        pageSize={PAGE_SIZE}
        empty="No payroll file data available."
        initial={initial}
        resetQuery={NO_FILTERS}
        fields={FIELDS}
        columns={columns}
        cards={[]}
        defaultSort={NO_SORT}
        exportable={false}
        tools={
          <AttExportButton
            source={source}
            permission="ATTENDANCE.PAYROLL_FILE:EXPORT"
            filePrefix="payroll_file_data"
          />
        }
        numberOf={(r) => `Emp # ${display(r.empNo)}`}
        rowKey={(r) => `${r.empNo ?? ''}-${r.empName ?? ''}`}
        summary={(r) => ({
          heading: display(r.empName),
          eyebrow: `Emp # ${display(r.empNo)}`,
          meta: `Overtime ${hours(r.overtimeHrs)} h`,
          facts: [
            ['Late', display(r.late)],
            ['Early', display(r.early)],
            ['Total delay', display(r.totDelay)],
            ['Overtime hours', hours(r.overtimeHrs)],
            ['Absence WO', display(r.absenceWo)],
          ],
        })}
      />
      {editing && (
        <AdjustmentDialog
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            setReloadToken((n) => n + 1)
          }}
        />
      )}
    </AttPage>
  )
}
