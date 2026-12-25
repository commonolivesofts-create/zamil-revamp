import { useEffect, useId, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { apiClient } from '@/services/api/apiClient.js'
import {
  Orbit,
  RecruitmentShell,
  StepHead,
  Ticket,
  Tilt,
} from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import {
  HrField,
  RadioCards,
  SearchableLookup,
} from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-recruitment-responsive.css'
import '@/styles/hr-employee-services.css'
import '@/styles/hr-employee-services-forms.css'
import '@/styles/material-disposal.css'
import '@/styles/material-disposal-print.css'
import '@/styles/overtime-requisition.css'
import OvertimePrintSheet from './OvertimePrintSheet.jsx'
import {
  DIVISION_LABEL,
  MAX_LINES,
  MAX_WORK_ASSIGNMENT_BYTES,
  OVERTIME,
  fromRecord,
  lineDuplicate,
  lineIssues,
  lineProblem,
  newLine,
  snapshot,
  statusLabel,
  toPayload,
} from './overtimeRequisition.js'

const { base } = OVERTIME
const DIVISIONS = [
  { value: 'AAP', title: DIVISION_LABEL.AAP, icon: 'factory' },
  { value: 'PKG', title: DIVISION_LABEL.PKG, icon: 'boxes' },
]
const today = () => new Date().toISOString().slice(0, 10)
const day = (value) => (value ? enDate(value) || value : '—')
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
const option = (employee) => ({
  code: String(employee.employeeNumber),
  name: employee.name
    ? `${employee.employeeNumber} · ${employee.name}`
    : String(employee.employeeNumber),
  description: [employee.department, employee.jobTitle].filter(Boolean).join(' · '),
  employee,
})

// Active employees by number or name; only while a line's lookup is open, so a long slip does
// not query once per line. No search text lists the first page.
function useEmployees(open, search) {
  const term = search.trim()
  const key = open ? term : null
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (key == null) return undefined
    const controller = new AbortController()
    const timeout = window.setTimeout(
      async () => {
        try {
          const { data } = await apiClient.get(`${base}/employees`, {
            params: { q: key },
            signal: controller.signal,
          })
          if (!controller.signal.aborted) setResult({ key, rows: data })
        } catch {
          if (!controller.signal.aborted)
            setResult({ key, rows: [], error: 'Employees are unavailable. Try again.' })
        }
      },
      key ? 300 : 0,
    )
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [key])

  return key != null && result?.key === key ? result : { rows: [], loading: key != null }
}

function EmployeeLine({ line, index, issues, checked, update, remove }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const matches = useEmployees(open, search)
  const options = matches.rows.map(option)
  // Keep the chosen employee listed even when the current search does not return them.
  const lookupOptions =
    line.employeeNumber && !options.some((item) => item.code === line.employeeNumber)
      ? [option({ employeeNumber: line.employeeNumber, name: line.name }), ...options]
      : options

  const choose = (item) => {
    setSearch('')
    const employee = item?.employee
    update({
      ...line,
      employeeNumber: employee ? String(employee.employeeNumber) : '',
      name: employee?.name ?? '',
      department: employee?.department ?? '',
      jobAssignment: employee?.jobTitle ?? '',
    })
  }

  const show = (field) => (checked ? issues[field] : '')
  // A duplicate is reported as soon as both lines name the same employee and date.
  const dateError = lineDuplicate(issues) ? issues.date : show('date')
  const bad = (checked && lineProblem(issues)) || lineDuplicate(issues)

  return (
    <section
      className={`zrv-md-line${bad ? ' zrv-hr-is-bad' : ''}`}
      aria-labelledby={`${id}-title`}
      style={{ '--i': Math.min(index, 12) }}
    >
      <header className="zrv-md-line__head">
        <span className="zrv-md-line__no" aria-hidden="true">
          {index + 1}
        </span>
        <div className="zrv-md-line__title">
          <h3 id={`${id}-title`}>
            <span className="zrv-hr-sr">Employee {index + 1}: </span>
            {line.name || line.employeeNumber || 'New employee'}
          </h3>
          <small>
            {line.employeeNumber
              ? [line.employeeNumber, line.department].filter(Boolean).join(' · ')
              : 'Search the employee by number or name.'}
          </small>
        </div>
        {remove && (
          <button
            type="button"
            className="zrv-md-line__remove"
            aria-label={`Remove employee ${index + 1}`}
            title="Remove employee"
            onClick={remove}
          >
            <OrvexaIcon name="trash-2" size={16} />
          </button>
        )}
      </header>
      <div className="zrv-md-line__grid zrv-otr-line__grid">
        <HrField
          id={`${id}-employee`}
          label="Employee"
          required
          error={matches.error || show('employeeNumber')}
        >
          <SearchableLookup
            id={`${id}-employee`}
            options={lookupOptions}
            value={line.employeeNumber}
            placeholder="Search by employee number or name"
            onSearch={setSearch}
            onOpenChange={setOpen}
            onClear={() => choose(null)}
            onChange={choose}
            searchPending={matches.loading}
            noResults="No active employee matches"
            required
          />
        </HrField>
        <HrField id={`${id}-date`} label="Date" required error={dateError}>
          <input
            id={`${id}-date`}
            className="ux-input zrv-hr-input"
            type="date"
            required
            value={line.date}
            onChange={(event) => update({ ...line, date: event.target.value })}
          />
        </HrField>
        <dl
          className="zrv-md-line__facts zrv-otr-facts zrv-hr-is-wide"
          aria-label={`Employee ${index + 1} details`}
        >
          <div>
            <dt>Name</dt>
            <dd>{line.name || '—'}</dd>
          </div>
          <div>
            <dt>Department</dt>
            <dd>{line.department || '—'}</dd>
          </div>
          <div>
            <dt>Job assignment</dt>
            <dd>{line.jobAssignment || '—'}</dd>
          </div>
        </dl>
        <HrField
          id={`${id}-work`}
          label="Work assignment"
          required
          wide
          error={show('workAssignment')}
        >
          <input
            id={`${id}-work`}
            className="ux-input zrv-hr-input"
            maxLength={MAX_WORK_ASSIGNMENT_BYTES}
            required
            placeholder="Overtime work to be done"
            value={line.workAssignment}
            onChange={(event) => update({ ...line, workAssignment: event.target.value })}
          />
        </HrField>
      </div>
    </section>
  )
}

function Facts({ record, division }) {
  return (
    <dl className="zrv-md-facts">
      <div>
        <dt>From</dt>
        <dd>{record?.from || 'You'}</dd>
      </div>
      <div>
        <dt>To (direct manager)</dt>
        <dd>{record?.to || 'Your direct manager'}</dd>
      </div>
      <div>
        <dt>Created on</dt>
        <dd>{day(record?.created || today())}</dd>
      </div>
      <div>
        <dt>{division === undefined ? 'Status' : 'Division'}</dt>
        <dd>
          {division === undefined
            ? statusLabel(record?.status || 'Draft')
            : DIVISION_LABEL[division] || 'Not selected'}
        </dd>
      </div>
    </dl>
  )
}

function ReviewList({ record, division, lines }) {
  return (
    <>
      <StepHead
        title="Review draft"
        desc="Saving keeps this requisition in Draft. It does not start the approval workflow."
      />
      <Facts record={record} division={division} />
      <dl className="zrv-md-facts zrv-hr-mt">
        <div>
          <dt>Reference</dt>
          <dd>{record?.reference || 'Assigned when saved'}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{statusLabel(record?.status || 'Draft')}</dd>
        </div>
        <div>
          <dt>Employees</dt>
          <dd>{lines.length}</dd>
        </div>
      </dl>
      <div className="zrv-md-tablewrap zrv-hr-mt">
        <table className="zrv-md-table">
          <caption className="zrv-hr-sr">Overtime employees</caption>
          <thead>
            <tr>
              <th scope="col">S/N</th>
              <th scope="col">Emp no</th>
              <th scope="col">Name</th>
              <th scope="col">Department</th>
              <th scope="col">Job assignment</th>
              <th scope="col">Work assignment</th>
              <th scope="col">Date</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={line.key}>
                <td>{index + 1}</td>
                <td>{line.employeeNumber || '—'}</td>
                <td>{line.name || '—'}</td>
                <td>{line.department || '—'}</td>
                <td>{line.jobAssignment || '—'}</td>
                <td>{line.workAssignment || '—'}</td>
                <td>{day(line.date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

export default function OvertimeDraft({ record, onClose }) {
  const [division, setDivision] = useState(record?.division ?? '')
  const [lines, setLines] = useState(() => fromRecord(record))
  const [step, setStep] = useState(0)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [checked, setChecked] = useState(false)
  const [focusError, setFocusError] = useState(0)
  const current = snapshot(division, lines)
  const [saved] = useState(current)
  const dirty = current !== saved
  const issues = lineIssues(lines)
  const headerComplete = Boolean(division)
  const linesComplete = lines.length > 0 && issues.every((item) => !lineProblem(item))
  const readyLines = issues.filter((item) => !lineProblem(item)).length

  function fail(nextStep) {
    setChecked(true)
    if (nextStep != null) setStep(nextStep)
    setFeedback(null)
    setFocusError((value) => value + 1)
    return false
  }

  function checkStep(index) {
    if (index === 0 && !headerComplete) return fail()
    if (index === 1 && !linesComplete) return fail()
    setFeedback(null)
    return true
  }

  function close() {
    if (!dirty || window.confirm('Discard your unsaved changes and return to the report?'))
      onClose()
  }

  async function save() {
    if (!headerComplete) return fail(0)
    if (!linesComplete) return fail(1)
    setPending(true)
    setFeedback(null)
    try {
      const body = toPayload(division, lines)
      const response = record
        ? await apiClient.put(`${base}/${encodeURIComponent(record.id)}`, body)
        : await apiClient.post(base, body)
      onClose(response.data)
    } catch (error) {
      setFeedback({
        kind: 'error',
        details: [],
        message:
          error?.code === 'TIMEOUT' || error?.code === 'NETWORK_ERROR'
            ? 'The save outcome is unknown. Check the report for this requisition before retrying.'
            : error?.message || 'Could not save this requisition. Try again.',
      })
    } finally {
      setPending(false)
    }
  }

  const updateLine = (key) => (next) =>
    setLines((items) => items.map((item) => (item.key === key ? next : item)))
  const steps = [
    ['Request', headerComplete ? DIVISION_LABEL[division] : 'Division'],
    ['Employees', linesComplete ? plural(lines.length, 'employee') : 'Required'],
    ['Review', 'Check and save'],
  ]

  return (
    <>
      <RecruitmentShell
        current="overtime-requisition"
        flow={false}
        compact
        title={`${record ? 'Edit' : 'New'} overtime requisition`}
        subtitle="Request overtime approval for one or more employees."
        breadcrumb={['Production & Planning', OVERTIME.short]}
        tools={[
          { icon: 'arrow-left', label: 'Back to report', onClick: close },
          // Prints the saved slip, so it is offered only when there are no unsaved changes.
          {
            icon: 'printer',
            label: 'Print',
            onClick: () => window.print(),
            visible: Boolean(record) && !dirty,
          },
        ]}
        primary={{ label: 'Save draft', icon: 'save', onClick: save }}
        pending={pending}
        pendingMessage="Saving overtime requisition draft"
        focusError={focusError}
        approvalReady={Boolean(record) && !dirty}
        feedback={feedback}
        onDismissFeedback={() => setFeedback(null)}
        steps={steps}
        step={step}
        onStep={setStep}
        doneSteps={[headerComplete, linesComplete, false]}
        lockedSteps={[false, !headerComplete, !headerComplete || !linesComplete]}
        onContinue={() => checkStep(step)}
        finalLabel="Save draft"
        onFinal={save}
        ticket={
          <Ticket
            avatar="OT"
            items={[
              { k: 'From', v: record?.from || 'You' },
              { k: 'To', v: record?.to || 'Your direct manager' },
              { k: 'Division', v: division ? DIVISION_LABEL[division] : 'Not selected' },
              { k: 'Status', v: statusLabel(record?.status || 'Draft') },
            ]}
            code={record?.reference || 'New request'}
          />
        }
        side={
          <>
            <Tilt aria-label="Draft summary">
              <div className="zrv-hr-dark__top">
                <span className="zrv-hr-mono">{record?.reference || 'New request'}</span>
                <span className="zrv-hr-mono">{statusLabel(record?.status || 'Draft')}</span>
              </div>
              <div className="zrv-hr-dark__who">
                <span className="zrv-hr-dark__av" aria-hidden="true">
                  <OrvexaIcon name={OVERTIME.icon} size={18} />
                </span>
                <div>
                  <h3 className="zrv-hr-dark__title">{OVERTIME.title}</h3>
                  <div className="zrv-hr-dark__sub">
                    {division ? DIVISION_LABEL[division] : 'Choose a division'}
                  </div>
                </div>
              </div>
              <div className="zrv-hr-dark__badges">
                <span>To {record?.to || 'your direct manager'}</span>
                {dirty && record && <span>Unsaved changes</span>}
              </div>
              <div className="zrv-hr-dark__grid">
                <div>
                  <small>Employees ready</small>
                  <b>
                    {readyLines} / {lines.length}
                  </b>
                </div>
                <div>
                  <small>Created on</small>
                  <b>{day(record?.created || today())}</b>
                </div>
              </div>
            </Tilt>
            <Orbit
              done={[headerComplete, linesComplete].filter(Boolean).length}
              total={2}
              hint={
                !record
                  ? 'Save the draft, then submit it for approval.'
                  : dirty
                    ? 'Save your changes before submitting.'
                    : 'Ready — use Submit for approval.'
              }
            />
          </>
        }
      >
        {step === 0 && (
          <>
            <StepHead
              title="Request"
              desc="Choose the division. The requester and the direct manager come from your profile."
            />
            <RadioCards
              name="otr-division"
              label="Division"
              options={DIVISIONS}
              value={division}
              onChange={(next) => {
                setDivision(next)
                setFeedback(null)
              }}
              error={checked && !division ? 'Select a division.' : ''}
            />
            <div className="zrv-hr-mt">
              <Facts record={record} />
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <StepHead
              title="Employees"
              desc="Pick each employee, then enter the overtime work and date. Name, department and job assignment fill in automatically."
            />
            <div className="zrv-md-lines">
              {lines.map((line, index) => (
                <EmployeeLine
                  key={line.key}
                  line={line}
                  index={index}
                  issues={issues[index]}
                  checked={checked}
                  update={updateLine(line.key)}
                  remove={
                    lines.length > 1
                      ? () => setLines((items) => items.filter((item) => item.key !== line.key))
                      : null
                  }
                />
              ))}
            </div>
            <button
              type="button"
              className="zrv-md-add"
              disabled={lines.length >= MAX_LINES}
              onClick={() => setLines((items) => [...items, newLine()])}
            >
              <OrvexaIcon name="plus" size={16} /> Add employee
            </button>
            {lines.length >= MAX_LINES && (
              <p className="zrv-otr-limit">A requisition can list up to {MAX_LINES} employees.</p>
            )}
          </>
        )}

        {step === 2 && <ReviewList record={record} division={division} lines={lines} />}
      </RecruitmentShell>
      {record && !dirty && (
        <div className="zrv-md-print-cover" aria-hidden="true">
          <OvertimePrintSheet record={record} />
        </div>
      )}
    </>
  )
}
