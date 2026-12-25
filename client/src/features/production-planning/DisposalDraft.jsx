import { useEffect, useId, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { apiClient } from '@/services/api/apiClient.js'
import {
  Orbit,
  Pill,
  RecruitmentShell,
  StepHead,
  Ticket,
  Tilt,
} from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import {
  FileDrop,
  HrField,
  LookupSelect,
  RadioCards,
  SearchableLookup,
} from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-recruitment-responsive.css'
import '@/styles/hr-employee-services.css'
import '@/styles/hr-employee-services-forms.css'
import '@/styles/material-disposal.css'
import '@/styles/material-disposal-print.css'
import MaterialPrintSheet from './MaterialPrintSheet.jsx'
import { DIVISION_LABEL, MATERIAL_FORMS, draftIssues, quantityProblem } from './disposalDraft.js'
import { downloadMaterialDisposalAttachment } from './materialDisposalService.js'
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'

const MAX_FILES = 5
const MAX_BYTES = 24 * 1024 * 1024
const ALLOWED_EXTENSIONS = new Set([
  'csv',
  'doc',
  'docx',
  'gif',
  'jpg',
  'jpeg',
  'odt',
  'pdf',
  'png',
  'ppt',
  'pptx',
  'txt',
  'xls',
  'xlsx',
])
const TYPE_OPTIONS = {
  sell: { title: 'Sell', icon: 'badge-dollar-sign', desc: 'Sell the material' },
  dispose: { title: 'Dispose', icon: 'trash-2', desc: 'Dispose of the material' },
  'quality dispose': {
    title: 'Quality dispose',
    icon: 'shield-alert',
    desc: 'Quality reasons · QHSE review',
  },
  'qa-hold': { title: 'QA hold', icon: 'circle-pause', desc: 'Held by QA · QHSE review' },
  'qa-return': { title: 'QA return', icon: 'undo-2', desc: 'Returned by QA · QHSE review' },
  'crf-return': { title: 'CRF return', icon: 'undo-2', desc: 'Returned on a customer return form' },
  'reject-material': { title: 'Reject material', icon: 'circle-x', desc: 'Rejected material' },
  npi: { title: 'NPI', icon: 'archive', desc: 'Non-performing inventory' },
  expired: { title: 'Expired material', icon: 'calendar-x', desc: 'Past its expiry date' },
}
const DIVISIONS = [
  { value: 'AAP', title: DIVISION_LABEL.AAP, icon: 'factory' },
  { value: 'PKG', title: DIVISION_LABEL.PKG, icon: 'boxes' },
]
const typeLabel = (type) => TYPE_OPTIONS[type]?.title ?? type ?? ''
const amount = (value) =>
  value === '' || value == null || !Number.isFinite(Number(value))
    ? '—'
    : Number(value).toLocaleString('en-US', { maximumFractionDigits: 6 })
const newLine = () => ({
  key: crypto.randomUUID(),
  code: '',
  description: '',
  unit: '',
  subinventory: '',
  quantity: '',
  remarks: '',
  available: null,
})

function useInventory(base, division, code, search) {
  const term = search.trim()
  // No search text browses the division's items in stock; typing narrows by code or description.
  const key = division ? JSON.stringify([division, code, term]) : null
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!key) return undefined
    const controller = new AbortController()
    const timeout = window.setTimeout(
      async () => {
        try {
          const params = code ? { division, code } : term ? { division, q: term } : { division }
          const { data } = await apiClient.get(`${base}/inventory`, {
            params,
            signal: controller.signal,
          })
          if (!controller.signal.aborted) setResult({ key, rows: data })
        } catch {
          if (!controller.signal.aborted)
            setResult({ key, rows: [], error: 'Inventory is unavailable. Try again.' })
        }
      },
      code || !term ? 0 : 300,
    )
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [base, division, code, term, key])

  return key && result?.key === key ? result : { rows: [], loading: Boolean(key) }
}

function MaterialLine({ base, line, index, division, update, remove, checked, error }) {
  const id = useId()
  const [search, setSearch] = useState('')
  const matches = useInventory(base, division, '', search)
  const stock = useInventory(base, division, line.code, '')
  const items = matches.rows.map((item) => ({ ...item, name: item.code }))
  const selectedItem = line.code
    ? [{ code: line.code, name: line.code, description: line.description }]
    : []
  // Keep the chosen item listed even when it is outside the loaded page.
  const codeOptions =
    line.code && !items.some((item) => item.code === line.code)
      ? [...selectedItem, ...items]
      : items

  const choose = (item) => {
    setSearch('')
    update({
      ...line,
      code: item?.code ?? '',
      description: item?.description ?? '',
      unit: item?.unit ?? '',
      subinventory: '',
      quantity: '',
      available: null,
    })
  }

  const stockRows = stock.rows.filter(
    (row) =>
      row.subinventory && Number.isFinite(Number(row.available)) && Number(row.available) > 0,
  )
  const available = line.subinventory
    ? (stockRows.find((row) => row.subinventory === line.subinventory)?.available ?? line.available)
    : null
  const liveError = line.quantity !== '' ? quantityProblem(line.quantity, available) : ''
  const quantityError = liveError || (/quantity|stock/i.test(error ?? '') ? error : '')
  const duplicateError = error?.startsWith('Combine quantities') ? error : ''
  const noStock = line.code && !stock.loading && !stock.error && !stockRows.length

  return (
    <section
      className={`zrv-md-line${error || liveError ? ' zrv-hr-is-bad' : ''}`}
      aria-labelledby={`${id}-title`}
      style={{ '--i': index }}
    >
      <header className="zrv-md-line__head">
        <span className="zrv-md-line__no" aria-hidden="true">
          {index + 1}
        </span>
        <div className="zrv-md-line__title">
          <h3 id={`${id}-title`}>
            <span className="zrv-hr-sr">Material {index + 1}: </span>
            {line.code || 'New material'}
          </h3>
          <small>
            {line.description ||
              (division ? 'Search the item code below.' : 'Select a division first.')}
          </small>
        </div>
        {available != null && (
          <Pill tone="ok">
            {amount(available)} {line.unit} on hand
          </Pill>
        )}
        {remove && (
          <button
            type="button"
            className="zrv-md-line__remove"
            aria-label={`Remove material ${index + 1}`}
            title="Remove material"
            onClick={remove}
          >
            <OrvexaIcon name="trash-2" size={16} />
          </button>
        )}
      </header>
      <div className="zrv-md-line__grid">
        <HrField
          id={`${id}-code`}
          label="Item code"
          required
          error={matches.error || (checked && !line.code ? 'Select a material code.' : '')}
        >
          <SearchableLookup
            id={`${id}-code`}
            options={codeOptions}
            value={line.code}
            placeholder={
              division ? 'Choose or search by code or description' : 'Select a division first'
            }
            onSearch={setSearch}
            onClear={() => choose(null)}
            onChange={choose}
            searchPending={matches.loading}
            disabled={!division}
            required
          />
        </HrField>
        <HrField
          id={`${id}-subinventory`}
          label="Subinventory (optional)"
          hint={
            line.code && stock.loading
              ? 'Checking stock…'
              : noStock
                ? 'No stock on hand for this item; you can continue without a subinventory.'
                : 'Optional. Choose one to check the quantity against its stock.'
          }
          error={stock.error || duplicateError}
        >
          <LookupSelect
            id={`${id}-subinventory`}
            options={stockRows.map((row) => ({
              code: row.subinventory,
              name: `${row.subinventory} · ${amount(row.available)}`,
            }))}
            value={line.subinventory}
            disabled={!line.code}
            loading={stock.loading}
            placeholder="Not specified"
            onChange={(event) => {
              const subinventory = event.target.value
              const selected = stockRows.find((row) => row.subinventory === subinventory)
              update({ ...line, subinventory, available: selected?.available ?? null })
            }}
          />
        </HrField>
        <HrField
          id={`${id}-quantity`}
          label={line.unit ? `Quantity (${line.unit})` : 'Quantity'}
          required
          error={quantityError}
        >
          <input
            id={`${id}-quantity`}
            className="ux-input zrv-hr-input zrv-md-num"
            type="number"
            inputMode="decimal"
            step="0.000001"
            min="0.000001"
            max={available ?? undefined}
            required
            disabled={!line.code}
            placeholder={available != null ? `Max ${amount(available)}` : 'Quantity'}
            value={line.quantity}
            onChange={(event) => update({ ...line, quantity: event.target.value })}
          />
        </HrField>
        <dl
          className="zrv-md-line__facts zrv-hr-is-wide"
          aria-label={`Material ${index + 1} details`}
        >
          <div className="zrv-md-line__desc">
            <dt>Description</dt>
            <dd>{line.description || '—'}</dd>
          </div>
          <div>
            <dt>UoM</dt>
            <dd>{line.unit || '—'}</dd>
          </div>
          <div>
            <dt>Unit cost</dt>
            <dd className="zrv-md-num">{line.code ? '***' : '—'}</dd>
          </div>
          <div>
            <dt>Total cost</dt>
            <dd className="zrv-md-num">{line.code ? '***' : '—'}</dd>
          </div>
        </dl>
        <HrField id={`${id}-remarks`} label="Reason / remarks" wide>
          <input
            id={`${id}-remarks`}
            className="ux-input zrv-hr-input"
            maxLength="500"
            placeholder="Why this material is being disposed of"
            value={line.remarks}
            onChange={(event) => update({ ...line, remarks: event.target.value })}
          />
        </HrField>
      </div>
    </section>
  )
}

function ReviewList({ form, lines, division, type, record, attachments, files, onDownload }) {
  return (
    <>
      <StepHead
        title="Review draft"
        desc="Saving keeps this request in Draft. It does not start the approval workflow."
      />
      <dl className="zrv-md-facts">
        <div>
          <dt>Reference</dt>
          <dd>{record?.reference || 'Assigned when saved'}</dd>
        </div>
        <div>
          <dt>{form.typeLabel}</dt>
          <dd>{typeLabel(type)}</dd>
        </div>
        <div>
          <dt>Division</dt>
          <dd>{DIVISION_LABEL[division]}</dd>
        </div>
        <div>
          <dt>Attachments</dt>
          <dd>{attachments.length + files.length}</dd>
        </div>
        <div>
          <dt>Date</dt>
          <dd>{enDate(record?.created || new Date().toISOString().slice(0, 10))}</dd>
        </div>
        <div>
          <dt>Reviewed by (direct manager)</dt>
          <dd>{record?.manager || 'Your supervisor, set when saved'}</dd>
        </div>
      </dl>
      <div className="zrv-md-tablewrap zrv-hr-mt">
        <table className="zrv-md-table">
          <caption className="zrv-hr-sr">Material lines</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Item</th>
              <th scope="col">Subinventory</th>
              <th scope="col" className="zrv-md-num">
                Quantity
              </th>
              <th scope="col">UoM</th>
              <th scope="col" className="zrv-md-num">
                Unit cost
              </th>
              <th scope="col" className="zrv-md-num">
                Total cost
              </th>
              <th scope="col">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={line.key}>
                <td>{index + 1}</td>
                <td>
                  <b>{line.code || '—'}</b>
                  {line.description && <small>{line.description}</small>}
                </td>
                <td>{line.subinventory || '—'}</td>
                <td className="zrv-md-num">{amount(line.quantity)}</td>
                <td>{line.unit || '—'}</td>
                <td className="zrv-md-num">***</td>
                <td className="zrv-md-num">***</td>
                <td>{line.remarks || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="zrv-md-subhead">Finance department</h3>
      <dl className="zrv-md-facts zrv-md-facts--3">
        {['Book value (SAR)', 'Value (SAR)', 'Gain / loss'].map((label) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>***</dd>
          </div>
        ))}
      </dl>
      <p className="zrv-admin-hint">Costs and Finance values are hidden in the requester view.</p>
      {(attachments.length > 0 || files.length > 0) && (
        <ul className="zrv-hr-files zrv-hr-mt">
          {attachments.map((file) => (
            <li className="zrv-hr-file" key={file.id}>
              <span className="zrv-hr-file__name">{file.fileName}</span>
              <button className="zrv-hr-esf-link" type="button" onClick={() => onDownload(file)}>
                Download
              </button>
            </li>
          ))}
          {files.map((file, index) => (
            <li className="zrv-hr-file" key={`${file.fileName}-${index}`}>
              <span className="zrv-hr-file__name">{file.fileName}</span>
              <small>Ready to save</small>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

const snapshot = (type, division, lines, files) =>
  JSON.stringify([
    type,
    division,
    lines.map(({ code, subinventory, quantity, remarks }) => [
      code,
      subinventory,
      String(quantity),
      remarks,
    ]),
    files.length,
  ])

export default function DisposalDraft({ form = MATERIAL_FORMS.disposal, record, onClose }) {
  const { base, types } = form
  const [type, setType] = useState(record?.type ?? '')
  const [division, setDivision] = useState(record?.division ?? '')
  const [files, setFiles] = useState([])
  const [lines, setLines] = useState(() =>
    record?.lines?.length
      ? record.lines.map((line) => ({
          ...line,
          key: crypto.randomUUID(),
          description: line.description ?? '',
          unit: line.unit ?? '',
          remarks: line.remarks ?? '',
          subinventory: line.subinventory ?? '',
          available: null,
          quantity: line.quantity ?? '',
        }))
      : [newLine()],
  )
  const [step, setStep] = useState(0)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const problem = (message) => setFeedback({ kind: 'error', message, details: [] })
  const [fileError, setFileError] = useState('')
  const [checked, setChecked] = useState(false)
  const [focusError, setFocusError] = useState(0)
  const [downloading, setDownloading] = useState(null)
  const current = snapshot(type, division, lines, files)
  const [saved] = useState(current)
  const dirty = current !== saved
  const lineErrors = draftIssues(lines)
  const headerComplete = Boolean(type && division)
  const materialsComplete = lines.length > 0 && lineErrors.every((error) => !error)
  const existingAttachments = record?.attachments ?? []
  const fileCount = existingAttachments.length + files.length
  const readyLines = lineErrors.filter((error) => !error).length
  const skipsQhse = form.skipsQhse.includes(type)

  function checkStep(index) {
    setChecked(true)
    if (index === 0 && !headerComplete) {
      setFeedback(null)
      setFocusError((value) => value + 1)
      return false
    }
    if (index === 1 && !materialsComplete) {
      setFeedback(null)
      setFocusError((value) => value + 1)
      return false
    }
    if (index === 2 && fileError) {
      problem(fileError)
      setFocusError((value) => value + 1)
      return false
    }
    setFeedback(null)
    return true
  }

  function updateFiles(nextFiles) {
    const invalidType = nextFiles.find((item) => {
      const extension = item.fileName.split('.').pop()?.toLowerCase()
      return !ALLOWED_EXTENSIONS.has(extension)
    })
    if (invalidType) {
      setFileError(`${invalidType.fileName} has a file type that is not supported.`)
      return
    }
    if (nextFiles.length > MAX_FILES) {
      setFileError(`Choose up to ${MAX_FILES} attachments per save.`)
      return
    }
    const totalBytes = nextFiles.reduce((total, item) => total + (item.sizeBytes ?? 0), 0)
    if (totalBytes > MAX_BYTES) {
      setFileError('Attachments must total 24 MB or less per save.')
      return
    }
    setFileError('')
    setFiles(nextFiles)
  }

  async function download(file) {
    setDownloading(file.id)
    try {
      await downloadMaterialDisposalAttachment(record.id, file.id, file.fileName, base)
    } catch (error) {
      problem(error.message || 'The attachment could not be downloaded.')
    } finally {
      setDownloading(null)
    }
  }

  function close() {
    if (!dirty || window.confirm('Discard your unsaved changes and return to the report?'))
      onClose()
  }

  async function save() {
    setChecked(true)
    if (!headerComplete) {
      setStep(0)
      setFeedback(null)
      setFocusError((value) => value + 1)
      return
    }
    if (!materialsComplete) {
      setStep(1)
      setFeedback(null)
      setFocusError((value) => value + 1)
      return
    }
    if (fileError) {
      setStep(2)
      problem(fileError)
      setFocusError((value) => value + 1)
      return
    }

    setPending(true)
    setFeedback(null)
    try {
      const body = new FormData()
      body.set(
        'draft',
        JSON.stringify({
          type,
          division,
          lines: lines.map(({ code, subinventory, quantity, remarks }) => ({
            code,
            subinventory,
            quantity: Number(quantity),
            remarks,
          })),
        }),
      )
      for (const file of files) body.append('files', file.file)
      const response = record
        ? await apiClient.put(`${base}/${record.id}`, body)
        : await apiClient.post(base, body)
      onClose(response.data)
    } catch (error) {
      problem(
        error?.code === 'TIMEOUT' || error?.code === 'NETWORK_ERROR'
          ? 'The save outcome is unknown. Check the report for this draft before retrying.'
          : error.message || 'Could not save this draft. Try again.',
      )
    } finally {
      setPending(false)
    }
  }

  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
  const steps = [
    [
      'Request details',
      headerComplete ? `${typeLabel(type)} · ${DIVISION_LABEL[division]}` : 'Type and division',
    ],
    ['Materials', materialsComplete ? plural(lines.length, 'line') : 'Required'],
    ['Attachments', fileCount ? plural(fileCount, 'file') : 'Optional'],
    ['Review', 'Check and save'],
  ]
  const lockedSteps = [
    false,
    !headerComplete,
    !headerComplete || !materialsComplete,
    !headerComplete || !materialsComplete,
  ]

  return (
    <>
      <RecruitmentShell
        current="material-disposal"
        flow={false}
        compact
        title={`${record ? 'Edit' : 'New'} ${form.noun}`}
        subtitle={
          form.key === 'recycle'
            ? 'List the material to recycle or re-grind from current division stock.'
            : 'List the material to sell or dispose of from current division stock.'
        }
        breadcrumb={['Production & Planning', form.short]}
        tools={[
          { icon: 'arrow-left', label: 'Back to report', onClick: close },
          // Prints the saved request, so it is offered only when there are no unsaved changes.
          {
            icon: 'printer',
            label: 'Print',
            onClick: () => window.print(),
            visible: Boolean(record) && !dirty,
          },
        ]}
        primary={{ label: 'Save draft', icon: 'save', onClick: save }}
        pending={pending}
        pendingMessage={`Saving ${form.noun} draft`}
        focusError={focusError}
        approvalReady={Boolean(record) && !dirty}
        feedback={feedback}
        onDismissFeedback={() => setFeedback(null)}
        steps={steps}
        step={step}
        onStep={setStep}
        doneSteps={[headerComplete, materialsComplete, fileCount > 0, false]}
        lockedSteps={lockedSteps}
        onContinue={() => checkStep(step)}
        finalLabel="Save draft"
        onFinal={save}
        ticket={
          <Ticket
            avatar="MD"
            items={[
              { k: 'Requester', v: record?.requester || 'You' },
              { k: 'Date', v: enDate(record?.created || new Date().toISOString().slice(0, 10)) },
              { k: 'Division', v: division ? DIVISION_LABEL[division] : 'Not selected' },
              { k: 'Status', v: record?.status || 'Draft' },
            ]}
            code={record?.reference || 'New request'}
          />
        }
        side={
          <>
            <Tilt aria-label="Draft summary">
              <div className="zrv-hr-dark__top">
                <span className="zrv-hr-mono">{record?.reference || 'New request'}</span>
                <span className="zrv-hr-mono">{record?.status || 'Draft'}</span>
              </div>
              <div className="zrv-hr-dark__who">
                <span className="zrv-hr-dark__av" aria-hidden="true">
                  <OrvexaIcon name={TYPE_OPTIONS[type]?.icon || form.icon} size={18} />
                </span>
                <div>
                  <h3 className="zrv-hr-dark__title">
                    {type ? `${typeLabel(type)} request` : form.short}
                  </h3>
                  <div className="zrv-hr-dark__sub">
                    {division
                      ? `${DIVISION_LABEL[division]} inventory`
                      : 'Choose a type and division'}
                  </div>
                </div>
              </div>
              <div className="zrv-hr-dark__badges">
                {type ? (
                  <span className="zrv-hr-is-solid">
                    {skipsQhse ? 'QHSE review skipped' : 'Includes QHSE review'}
                  </span>
                ) : (
                  <span>Route set by type</span>
                )}
                {dirty && record && <span>Unsaved changes</span>}
              </div>
              <div className="zrv-hr-dark__grid">
                <div>
                  <small>Material lines</small>
                  <b>
                    {readyLines} / {lines.length}
                  </b>
                </div>
                <div>
                  <small>Attachments</small>
                  <b>{fileCount}</b>
                </div>
              </div>
            </Tilt>
            <Orbit
              done={[headerComplete, materialsComplete].filter(Boolean).length}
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
              title="Request details"
              desc="Choose what happens to the material and whose stock it comes from."
            />
            <RadioCards
              name="mdf-type"
              label={form.typeLabel}
              options={types.map((value) => ({ value, ...TYPE_OPTIONS[value] }))}
              value={type}
              onChange={(value) => {
                setType(value)
                setFeedback(null)
              }}
              error={checked && !type ? `Select a ${form.typeLabel.toLowerCase()}.` : ''}
            />
            <div className="zrv-hr-mt">
              <RadioCards
                name="mdf-division"
                label="Division"
                options={DIVISIONS}
                value={division}
                onChange={(nextDivision) => {
                  if (
                    nextDivision !== division &&
                    lines.some((line) => line.code || line.remarks) &&
                    !window.confirm('Changing division clears the material lines. Continue?')
                  )
                    return
                  setDivision(nextDivision)
                  setLines([newLine()])
                  setChecked(false)
                  setFeedback(null)
                }}
                error={checked && !division ? 'Select a division.' : ''}
              />
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <StepHead
              title="Material lines"
              desc="Pick an item, optionally a subinventory, then enter the quantity."
            />
            <div className="zrv-md-lines">
              {lines.map((line, index) => (
                <MaterialLine
                  base={base}
                  key={line.key}
                  line={line}
                  index={index}
                  division={division}
                  checked={checked}
                  error={checked ? lineErrors[index] : ''}
                  update={(next) =>
                    setLines((current) =>
                      current.map((item) => (item.key === line.key ? next : item)),
                    )
                  }
                  remove={
                    lines.length > 1
                      ? () => setLines((current) => current.filter((item) => item.key !== line.key))
                      : null
                  }
                />
              ))}
            </div>
            <button
              type="button"
              className="zrv-md-add"
              onClick={() => setLines((current) => [...current, newLine()])}
            >
              <OrvexaIcon name="plus" size={16} /> Add material
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <StepHead
              title="Attachments"
              desc="Add documents that support this request. Files are scanned before they are saved."
            />
            {existingAttachments.length > 0 && (
              <ul className="zrv-hr-files">
                {existingAttachments.map((file) => (
                  <li className="zrv-hr-file" key={file.id}>
                    <span className="zrv-hr-file__name">{file.fileName}</span>
                    <button
                      type="button"
                      className="zrv-hr-esf-link"
                      disabled={downloading === file.id}
                      onClick={() => download(file)}
                    >
                      {downloading === file.id ? 'Downloading…' : 'Download'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <HrField
              id="mdf-files"
              label={existingAttachments.length ? 'Add more files' : 'Files'}
              hint="Up to 5 files and 24 MB total per save."
              error={fileError}
            >
              <FileDrop
                files={files}
                onChange={updateFiles}
                text={{
                  title: 'Select files or drop them here',
                  hint: 'PDF, Office, image, CSV or text files',
                  uploadNote: 'Files stay on your device until you save the draft.',
                  size: (kb) => `${kb} KB`,
                  remove: (name) => `Remove ${name}`,
                }}
              />
            </HrField>
          </>
        )}

        {step === 3 && (
          <ReviewList
            form={form}
            lines={lines}
            division={division}
            type={type}
            record={record}
            attachments={existingAttachments}
            files={files}
            onDownload={download}
          />
        )}
      </RecruitmentShell>
      {record && !dirty && (
        <div className="zrv-md-print-cover" aria-hidden="true">
          <MaterialPrintSheet form={form} record={record} />
        </div>
      )}
    </>
  )
}
