import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import SampleKeyCombobox from '../components/SampleKeyCombobox.jsx'
import { Callout } from '../components/Wf2Ui.jsx'
import {
  OUTCOME_LABELS,
  REQUIRED_OUTCOMES,
  ROLE_LABELS,
  displayValue,
  fieldFor,
  filterColumns,
  localName,
  removeLine,
  removeLookup,
  setMainObject,
  sourcesOf,
  toggleField,
  updateField,
} from '../wf2MappingModel.js'
import { describeWf2Failure } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import ObjectPicker from './ObjectPicker.jsx'
import { ColumnSelect, KeyColumns, TypeBadge } from './ColumnParts.jsx'
import { columnsOf } from './useSourceDetails.js'
import EmptyState, { EmptyTableRow } from '@/components/feedback/EmptyState.jsx'

// Stable filter for ColumnSelect (an inline function would defeat its memoized list).
const isTextColumn = (column) => column.type === 'STRING'

// The six steps of the guided form-mapping editor. Each step edits the plain mapping config
// (`config` / `onChange(next)`); `details` holds the dictionary description of every source.

function Loading({ details, object }) {
  const entry = details.get(object)
  if (!object) return null
  if (!entry || entry.status === 'loading')
    return <p className="zrv-admin-hint">Reading {object}…</p>
  if (entry.status === 'error') {
    return (
      <p className="zrv-auth-field-error" role="alert">
        {object} could not be read.{' '}
        {entry.retry && (
          <button type="button" className="zrv-admin-link" onClick={entry.retry}>
            Try again
          </button>
        )}
      </p>
    )
  }
  return null
}

// --- 1. Business record -------------------------------------------------------------------------
export function RecordStep({ config, onChange, details, readOnly, form }) {
  const main = details.get(config.main.object)?.data
  const columns = main?.columns ?? []
  const enforced = main?.uniqueKeys ?? []
  const keySet = new Set(config.main.key)
  const isEnforced = enforced.some((k) => k.columns.length && k.columns.every((c) => keySet.has(c)))
  const setKey = (key) => onChange({ ...config, main: { ...config.main, key } })

  return (
    <div className="zrv-wf2-step">
      <ObjectPicker
        label="Business record table or view"
        value={config.main.object}
        disabled={readOnly}
        form={form}
        detail={main}
        onChange={(object) => onChange(setMainObject(config, object))}
      />
      <Loading details={details} object={config.main.object} />
      {main && (
        <>
          <fieldset className="field zrv-admin-field">
            <legend>Record key — the column(s) that identify one request</legend>
            {enforced.length > 0 ? (
              <p className="zrv-admin-hint">
                Enforced by the database:{' '}
                {enforced.map((k) => (
                  <button
                    key={k.name}
                    type="button"
                    className="zrv-admin-link"
                    disabled={readOnly}
                    onClick={() => setKey([...k.columns])}
                  >
                    {k.columns.join(' + ')}
                  </button>
                ))}
              </p>
            ) : (
              <p className="zrv-admin-hint">The database enforces no unique key on this object.</p>
            )}
            <KeyColumns
              columns={columns.filter((c) => c.type && c.type !== 'DATE')}
              value={config.main.key}
              enforced={enforced}
              disabled={readOnly}
              onChange={setKey}
            />
          </fieldset>
          {config.main.key.length > 0 && !isEnforced && (
            <label className="zrv-wf2-check zrv-wf2-attest">
              <input
                type="checkbox"
                checked={config.main.keyAttested}
                disabled={readOnly}
                onChange={(e) =>
                  onChange({ ...config, main: { ...config.main, keyAttested: e.target.checked } })
                }
              />
              The form owner confirmed that {config.main.key.join(' + ')} always identifies exactly
              one record.
            </label>
          )}
        </>
      )}
      <fieldset className="field zrv-admin-field">
        <legend>Mapping mode</legend>
        <div className="zrv-wf2-checks">
          {[
            ['SIMPLE', 'Simple', 'Business record and records linked directly to it.'],
            [
              'ADVANCED',
              'Advanced',
              'Also chains of links (requester → supervisor) and detail lines.',
            ],
          ].map(([mode, title, hint]) => (
            <label key={mode} className="zrv-wf2-check zrv-wf2-check--card">
              <input
                type="radio"
                name="wf2-mode"
                checked={config.mode === mode}
                disabled={readOnly}
                onChange={() => onChange({ ...config, mode })}
              />
              <span>
                <b>{title}</b>
                <small>{hint}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}

// --- 2. Related data (single linked records) ------------------------------------------------------
export function RelatedStep({ config, onChange, details, readOnly }) {
  const update = (id, changes) =>
    onChange({
      ...config,
      lookups: config.lookups.map((l) => (l.id === id ? { ...l, ...changes } : l)),
    })
  const add = () => {
    // A second linked record can start from the first one; that needs Advanced mode.
    const label = config.lookups.length
      ? `Linked record ${config.lookups.length + 1}`
      : 'Related record'
    const lookupId = localName(label, [
      ...config.lookups.map((l) => l.id),
      ...config.lines.map((l) => l.id),
    ])
    onChange({
      ...config,
      mode: config.lookups.length ? 'ADVANCED' : config.mode,
      // Chain the second (and later) linked records from the previous one by default.
      lookups: [
        ...config.lookups,
        {
          id: lookupId,
          label,
          parent: config.lookups.at(-1)?.id ?? 'main',
          object: '',
          join: [{ parentColumn: '', column: '' }],
          required: true,
        },
      ],
    })
  }
  const parentObject = (parent) =>
    parent === 'main' ? config.main.object : config.lookups.find((l) => l.id === parent)?.object

  return (
    <div className="zrv-wf2-step">
      <Callout>
        <p>
          For example, to use the requester&apos;s department: add linked info, pick the employee
          table, and match <b>Requested by</b> = <b>Employee number</b>.
        </p>
      </Callout>
      {config.lookups.map((lookup, index) => {
        const parents = [
          { id: 'main', label: 'Business record' },
          ...config.lookups.slice(0, index).map((earlier, i) => ({
            id: earlier.id,
            label: `${i + 1} · ${earlier.label || earlier.object || `Linked record ${i + 1}`}`,
          })),
        ]
        const fromColumns = columnsOf(details, parentObject(lookup.parent))
        const toColumns = columnsOf(details, lookup.object)
        const fromLabel = parents.find((p) => p.id === lookup.parent)?.label ?? 'Business record'
        const setPair = (j, changes) =>
          update(lookup.id, {
            join: lookup.join.map((x, k) => (k === j ? { ...x, ...changes } : x)),
          })
        return (
          <section key={lookup.id} className="zrv-wf2-linkcard" aria-label={lookup.label}>
            <header className="zrv-wf2-linkcard__head">
              <span className="zrv-wf2-linkcard__no" aria-hidden="true">
                {index + 1}
              </span>
              <div className="zrv-wf2-linkcard__title">
                <b>{lookup.label || `Linked info ${index + 1}`}</b>
                <small>
                  From {fromLabel}
                  {lookup.object ? ` → ${lookup.object}` : ''}
                </small>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  className="zrv-wf2-iconbtn zrv-wf2-iconbtn--danger"
                  onClick={() => onChange(removeLookup(config, lookup.id))}
                >
                  <OrvexaIcon name="trash-2" className="size-4" /> Remove
                  <span className="sr-only"> {lookup.label}</span>
                </button>
              )}
            </header>

            <div className="zrv-wf2-fgrid zrv-wf2-fgrid--2">
              <div className="zrv-wf2-lf">
                <label className="zrv-wf2-lf__label" htmlFor={`wf2-lk-${lookup.id}-label`}>
                  Name
                </label>
                <input
                  id={`wf2-lk-${lookup.id}-label`}
                  className="ux-input zrv-wf2-lf__control"
                  maxLength={120}
                  placeholder="e.g. Requester"
                  value={lookup.label}
                  disabled={readOnly}
                  onChange={(e) => update(lookup.id, { label: e.target.value })}
                />
              </div>
              <div className="zrv-wf2-lf">
                <label className="zrv-wf2-lf__label" htmlFor={`wf2-lk-${lookup.id}-parent`}>
                  Start from
                </label>
                <select
                  id={`wf2-lk-${lookup.id}-parent`}
                  className="ux-select zrv-wf2-lf__control"
                  value={lookup.parent}
                  disabled={readOnly}
                  onChange={(e) => {
                    const parent = e.target.value
                    onChange({
                      ...config,
                      mode: parent === 'main' ? config.mode : 'ADVANCED',
                      lookups: config.lookups.map((l) =>
                        l.id === lookup.id
                          ? {
                              ...l,
                              parent,
                              join: [{ parentColumn: '', column: l.join[0]?.column ?? '' }],
                            }
                          : l,
                      ),
                    })
                  }}
                >
                  {parents.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <small className="zrv-admin-hint">
                  Business record, or a record you linked above. The table itself is chosen below.
                </small>
              </div>
            </div>

            <ObjectPicker
              label="Table or view with the extra details"
              value={lookup.object}
              disabled={readOnly}
              detail={details.get(lookup.object)?.data}
              onChange={(object) =>
                update(lookup.id, { object, join: lookup.join.map((j) => ({ ...j, column: '' })) })
              }
            />
            <Loading details={details} object={lookup.object} />

            {lookup.object && (
              <div className="zrv-wf2-match">
                <span className="zrv-wf2-lf__label">How the two records match</span>
                <div className="zrv-wf2-match__cols" aria-hidden="true">
                  <span>{fromLabel}</span>
                  <span />
                  <span>{lookup.object}</span>
                  <span />
                </div>
                {lookup.join.map((pair, j) => (
                  <div key={j} className="zrv-wf2-match__row">
                    <ColumnSelect
                      id={`wf2-lk-${lookup.id}-from-${j}`}
                      columns={fromColumns}
                      value={pair.parentColumn}
                      disabled={readOnly}
                      label={`Match ${j + 1}: column of ${fromLabel}`}
                      placeholder={`Column of ${fromLabel}`}
                      onChange={(value) => setPair(j, { parentColumn: value })}
                    />
                    <span className="zrv-wf2-match__eq" aria-hidden="true">
                      =
                    </span>
                    <ColumnSelect
                      id={`wf2-lk-${lookup.id}-to-${j}`}
                      columns={toColumns}
                      value={pair.column}
                      disabled={readOnly}
                      label={`Match ${j + 1}: column of ${lookup.object}`}
                      placeholder="Matching column"
                      onChange={(value) => setPair(j, { column: value })}
                    />
                    {!readOnly && lookup.join.length > 1 ? (
                      <button
                        type="button"
                        className="zrv-wf2-iconbtn"
                        aria-label={`Remove match ${j + 1}`}
                        onClick={() =>
                          update(lookup.id, { join: lookup.join.filter((_, k) => k !== j) })
                        }
                      >
                        <OrvexaIcon name="x" className="size-4" />
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
                {!readOnly && lookup.join.length < 5 && (
                  <button
                    type="button"
                    className="zrv-admin-link zrv-wf2-match__add"
                    onClick={() =>
                      update(lookup.id, {
                        join: [...lookup.join, { parentColumn: '', column: '' }],
                      })
                    }
                  >
                    <OrvexaIcon name="plus" className="size-4" /> Add another matching column
                  </button>
                )}
              </div>
            )}

            <label className="zrv-wf2-toggle">
              <input
                type="checkbox"
                checked={lookup.required}
                disabled={readOnly}
                onChange={(e) => update(lookup.id, { required: e.target.checked })}
              />
              <span className="zrv-wf2-toggle__track" aria-hidden="true" />
              <span>
                <b>Required</b>
                <small>Stop the request with a problem when this record is missing.</small>
              </span>
            </label>
          </section>
        )
      })}
      {!readOnly && config.lookups.length < 15 && (
        <button type="button" className="btn-secondary" onClick={add}>
          <OrvexaIcon name="plus" className="size-4" /> Add linked info
        </button>
      )}
      {!config.lookups.length && (
        <p className="zrv-wf2-empty-line">No linked info — that is fine for most forms.</p>
      )}
    </div>
  )
}

// --- 3. Detail lines (Advanced) ---------------------------------------------------------------------
export function LinesStep({ config, onChange, details, readOnly }) {
  if (config.mode !== 'ADVANCED') {
    return (
      <Callout>
        <p>
          Detail lines (repeating rows such as items or trainees) need Advanced mode. Switch the
          mode in the Business record step.
        </p>
      </Callout>
    )
  }
  const update = (id, changes) =>
    onChange({
      ...config,
      lines: config.lines.map((l) => (l.id === id ? { ...l, ...changes } : l)),
    })
  const add = () => {
    const label = 'Detail lines'
    const lineId = localName(label, [
      ...config.lookups.map((l) => l.id),
      ...config.lines.map((l) => l.id),
    ])
    onChange({
      ...config,
      lines: [
        ...config.lines,
        {
          id: lineId,
          label,
          object: '',
          join: [{ parentColumn: '', column: '' }],
          orderBy: [],
          maxRows: 50,
        },
      ],
    })
  }
  const mainColumns = columnsOf(details, config.main.object)
  return (
    <div className="zrv-wf2-step">
      {config.lines.map((line) => {
        const columns = columnsOf(details, line.object)
        return (
          <section key={line.id} className="zrv-wf2-card" aria-label={line.label}>
            <div className="zrv-wf2-form-grid">
              <div className="field zrv-admin-field">
                <label htmlFor={`wf2-ln-${line.id}-label`}>Name</label>
                <input
                  id={`wf2-ln-${line.id}-label`}
                  className="ux-input"
                  maxLength={120}
                  value={line.label}
                  disabled={readOnly}
                  onChange={(e) => update(line.id, { label: e.target.value })}
                />
              </div>
              <div className="field zrv-admin-field">
                <label htmlFor={`wf2-ln-${line.id}-max`}>Maximum rows used</label>
                <input
                  id={`wf2-ln-${line.id}-max`}
                  className="ux-input"
                  type="number"
                  min={1}
                  max={200}
                  value={line.maxRows}
                  disabled={readOnly}
                  onChange={(e) =>
                    update(line.id, {
                      maxRows: Math.max(1, Math.min(200, Number.parseInt(e.target.value, 10) || 1)),
                    })
                  }
                />
              </div>
            </div>
            <ObjectPicker
              label="Lines table or view"
              value={line.object}
              disabled={readOnly}
              onChange={(object) =>
                update(line.id, {
                  object,
                  join: line.join.map((j) => ({ ...j, column: '' })),
                  orderBy: [],
                })
              }
            />
            <Loading details={details} object={line.object} />
            {line.join.map((pair, j) => (
              <div key={j} className="zrv-wf2-join">
                <ColumnSelect
                  id={`wf2-ln-${line.id}-from-${j}`}
                  columns={mainColumns}
                  value={pair.parentColumn}
                  disabled={readOnly}
                  label={`Link ${j + 1}: business record column`}
                  placeholder="Business record column"
                  onChange={(value) =>
                    update(line.id, {
                      join: line.join.map((x, k) => (k === j ? { ...x, parentColumn: value } : x)),
                    })
                  }
                />
                <OrvexaIcon name="arrow-right" aria-hidden="true" />
                <ColumnSelect
                  id={`wf2-ln-${line.id}-to-${j}`}
                  columns={columns}
                  value={pair.column}
                  disabled={readOnly}
                  label={`Link ${j + 1}: line column`}
                  placeholder="Line column"
                  onChange={(value) =>
                    update(line.id, {
                      join: line.join.map((x, k) => (k === j ? { ...x, column: value } : x)),
                    })
                  }
                />
              </div>
            ))}
            <div className="zrv-wf2-join">
              <ColumnSelect
                id={`wf2-ln-${line.id}-order`}
                columns={columns}
                value={line.orderBy[0]?.column ?? ''}
                disabled={readOnly}
                label="Order lines by"
                placeholder="Order lines by (optional)"
                onChange={(value) =>
                  update(line.id, {
                    orderBy: value ? [{ column: value, dir: line.orderBy[0]?.dir ?? 'ASC' }] : [],
                  })
                }
              />
              {line.orderBy[0] && (
                <select
                  className="ux-select"
                  aria-label="Order direction"
                  value={line.orderBy[0].dir}
                  disabled={readOnly}
                  onChange={(e) =>
                    update(line.id, { orderBy: [{ ...line.orderBy[0], dir: e.target.value }] })
                  }
                >
                  <option value="ASC">Ascending</option>
                  <option value="DESC">Descending</option>
                </select>
              )}
            </div>
            {!readOnly && (
              <button
                type="button"
                className="zrv-wf2-iconbtn zrv-wf2-iconbtn--danger"
                onClick={() => onChange(removeLine(config, line.id))}
              >
                <OrvexaIcon name="trash-2" className="size-4" /> Remove
                <span className="sr-only"> {line.label}</span>
              </button>
            )}
          </section>
        )
      })}
      {!readOnly && config.lines.length < 5 && (
        <button type="button" className="btn-secondary" onClick={add}>
          <OrvexaIcon name="plus" className="size-4" /> Add detail lines
        </button>
      )}
    </div>
  )
}

// --- 4. Business fields --------------------------------------------------------------------------
export function FieldsStep({ config, onChange, details, readOnly }) {
  const sources = sourcesOf(config).filter((s) => s.object)
  const [open, setOpen] = useState(sources[0]?.id ?? 'main')
  const [text, setText] = useState('')
  const [show, setShow] = useState('ALL')
  return (
    <div className="zrv-wf2-step">
      <Callout>
        <p>
          Tick the values the workflow needs and give them business names. Mark the requester&apos;s
          employee number with the <b>Requester</b> role — dynamic approvers start from it.
        </p>
      </Callout>
      <div className="zrv-wf2-tabs" role="group" aria-label="Sources">
        {sources.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={open === s.id}
            className="zrv-wf2-tab"
            onClick={() => setOpen(s.id)}
          >
            {s.label}{' '}
            <Badge tone="neutral">{config.fields.filter((f) => f.source === s.id).length}</Badge>
          </button>
        ))}
      </div>
      {sources
        .filter((s) => s.id === open)
        .map((s) => {
          const all = columnsOf(details, s.object).filter((c) => c.type)
          const used = all.filter((c) => fieldFor(config, s.id, c.name))
          const shown = filterColumns(all, text).filter((c) =>
            show === 'USED'
              ? fieldFor(config, s.id, c.name)
              : show === 'FREE'
                ? !fieldFor(config, s.id, c.name)
                : true,
          )
          return (
            <div key={s.id} className="zrv-wf2-fields">
              <Loading details={details} object={s.object} />
              <div className="zrv-wf2-fields__bar">
                <div className="zrv-wf2-search__box">
                  <OrvexaIcon name="search" className="size-4" />
                  <input
                    aria-label={`Search columns of ${s.label}`}
                    placeholder="Search by business name, column or type"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                </div>
                <div className="zrv-wf2-seg" role="group" aria-label="Show">
                  {[
                    ['ALL', `All ${all.length}`],
                    ['USED', `Used ${used.length}`],
                    ['FREE', 'Not used'],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={show === value}
                      onClick={() => setShow(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {!readOnly && shown.some((c) => !fieldFor(config, s.id, c.name)) && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      onChange(
                        shown
                          .filter((c) => !fieldFor(config, s.id, c.name))
                          .reduce((next, c) => toggleField(next, s.id, c), config),
                      )
                    }
                  >
                    <OrvexaIcon name="list-checks" className="size-4" /> Use all shown
                  </button>
                )}
              </div>
              <div className="ux-table-wrap">
                <table className="ux-table zrv-admin-table zrv-wf2-fields__table">
                  <caption className="sr-only">Columns of {s.label}</caption>
                  <thead>
                    <tr>
                      <th scope="col">
                        <span className="sr-only">Use</span>
                      </th>
                      <th scope="col">Column</th>
                      <th scope="col">Type</th>
                      <th scope="col">Business name</th>
                      <th scope="col">Role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((column) => {
                      const field = fieldFor(config, s.id, column.name)
                      return (
                        <tr key={column.name} className={field ? 'is-used' : undefined}>
                          <td className="zrv-wf2-fields__use">
                            <input
                              type="checkbox"
                              aria-label={`Use ${column.label}`}
                              checked={Boolean(field)}
                              disabled={readOnly}
                              onChange={() => onChange(toggleField(config, s.id, column))}
                            />
                          </td>
                          <td>
                            <span className="zrv-wf2-fields__col">
                              <b>{column.label}</b>
                              <small className="zrv-wf2-code">{column.name}</small>
                            </span>
                          </td>
                          <td>
                            <TypeBadge type={column.type} dataType={column.dataType} />
                          </td>
                          <td>
                            {field ? (
                              <input
                                className="ux-input zrv-wf2-fields__input"
                                aria-label={`Business name of ${column.name}`}
                                maxLength={120}
                                value={field.label}
                                disabled={readOnly}
                                onChange={(e) =>
                                  onChange(
                                    updateField(config, field.key, { label: e.target.value }),
                                  )
                                }
                              />
                            ) : (
                              <span className="zrv-wf2-fine">Tick to use</span>
                            )}
                          </td>
                          <td>
                            {field && s.kind !== 'line' && (
                              <select
                                className="ux-select zrv-wf2-fields__input"
                                aria-label={`Role of ${column.name}`}
                                value={field.role ?? ''}
                                disabled={readOnly}
                                onChange={(e) =>
                                  onChange(
                                    updateField(config, field.key, {
                                      role: e.target.value || null,
                                    }),
                                  )
                                }
                              >
                                <option value="">No role</option>
                                {Object.entries(ROLE_LABELS).map(([role, label]) => (
                                  <option key={role} value={role}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                    {!shown.length && (
                      <EmptyTableRow
                        colSpan={5}
                        kind="filtered"
                        title="No column matches"
                        text="Check the spelling or try a different search."
                      />
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )
        })}
    </div>
  )
}

// --- 5. Status and scope -------------------------------------------------------------------------
export function StatusStep({ config, onChange, details, readOnly }) {
  const columns = columnsOf(details, config.main.object)
  const [loadKey, setLoadKey] = useState(null)
  const stored = useResource(loadKey, (signal) =>
    wf2Service.columnValues(config.main.object, config.status.column, { signal }),
  )
  const values =
    stored.status === 'ready' && loadKey === `${config.main.object}.${config.status.column}`
      ? stored.data
      : []
  const setValue = (outcome, value) =>
    onChange({
      ...config,
      status: { ...config.status, values: { ...config.status.values, [outcome]: value || null } },
    })
  const headerFields = config.fields.filter((f) => !config.lines.some((l) => l.id === f.source))

  return (
    <div className="zrv-wf2-step">
      <div className="zrv-wf2-form-grid">
        <div className="field zrv-admin-field">
          <label htmlFor="wf2-status-column">Status column of the business record</label>
          <ColumnSelect
            id="wf2-status-column"
            columns={columns}
            value={config.status.column}
            disabled={readOnly}
            filter={isTextColumn}
            onChange={(column) => onChange({ ...config, status: { ...config.status, column } })}
          />
        </div>
        <div className="zrv-wf2-form-actions zrv-wf2-form-actions--start">
          <button
            type="button"
            className="btn-secondary"
            disabled={!config.status.column}
            onClick={() => setLoadKey(`${config.main.object}.${config.status.column}`)}
          >
            <OrvexaIcon name="list" className="size-4" /> Show stored values
          </button>
        </div>
      </div>
      {stored.status === 'loading' && loadKey && (
        <p className="zrv-admin-hint">Reading stored values…</p>
      )}
      <div className="zrv-wf2-form-grid">
        {Object.entries(OUTCOME_LABELS).map(([outcome, label]) => {
          const current = config.status.values[outcome] ?? ''
          return (
            <div key={outcome} className="field zrv-admin-field">
              <label htmlFor={`wf2-status-${outcome}`}>
                {label}
                {REQUIRED_OUTCOMES.includes(outcome) ? ' *' : ' (if the form supports it)'}
              </label>
              {values.length ? (
                <select
                  id={`wf2-status-${outcome}`}
                  className="ux-select"
                  value={current}
                  disabled={readOnly}
                  onChange={(e) => setValue(outcome, e.target.value)}
                >
                  <option value="">Not used</option>
                  {values
                    .filter((v) => v.value !== null)
                    .map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.value} ({v.count} records)
                      </option>
                    ))}
                  {current && !values.some((v) => v.value === current) && (
                    <option value={current}>{current}</option>
                  )}
                </select>
              ) : (
                <input
                  id={`wf2-status-${outcome}`}
                  className="ux-input"
                  maxLength={100}
                  value={current}
                  disabled={readOnly}
                  placeholder="Exact stored value"
                  onChange={(e) => setValue(outcome, e.target.value)}
                />
              )}
            </div>
          )
        })}
      </div>
      <fieldset className="field zrv-admin-field">
        <legend>Organization scope</legend>
        <div className="zrv-wf2-checks">
          {[
            ['NONE', 'Whole company'],
            ['FIELD', 'From a business field'],
            ['FIXED', 'Fixed value'],
          ].map(([type, label]) => (
            <label key={type} className="zrv-wf2-check">
              <input
                type="radio"
                name="wf2-scope"
                checked={config.scope.type === type}
                disabled={readOnly}
                onChange={() =>
                  onChange({
                    ...config,
                    scope:
                      type === 'FIELD'
                        ? { type, field: headerFields[0]?.key ?? '' }
                        : type === 'FIXED'
                          ? { type, value: '' }
                          : { type },
                  })
                }
              />
              {label}
            </label>
          ))}
        </div>
        {config.scope.type === 'FIELD' && (
          <select
            className="ux-select"
            aria-label="Scope field"
            value={config.scope.field}
            disabled={readOnly}
            onChange={(e) =>
              onChange({ ...config, scope: { type: 'FIELD', field: e.target.value } })
            }
          >
            {headerFields.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        )}
        {config.scope.type === 'FIXED' && (
          <input
            className="ux-input"
            aria-label="Scope value"
            maxLength={100}
            value={config.scope.value}
            disabled={readOnly}
            onChange={(e) =>
              onChange({ ...config, scope: { type: 'FIXED', value: e.target.value } })
            }
          />
        )}
      </fieldset>
    </div>
  )
}

// --- 6. Preview ----------------------------------------------------------------------------------
export function PreviewStep({ formId, version, config, dirty, samples: prefetched }) {
  // Normally prefetched by the page while earlier steps are being filled in.
  const ownSamples = useResource(
    prefetched || dirty ? null : `wf2-samples:${version.mappingId}:${version.rowVersion}`,
    (signal) => wf2Service.sampleKeys(formId, version.mappingId, { signal }),
  )
  const samples = prefetched ?? ownSamples
  const [key, setKey] = useState(() => Object.fromEntries(config.main.key.map((k) => [k, ''])))
  const [result, setResult] = useState(null)
  const [state, setState] = useState({ pending: false, error: null })
  if (dirty) {
    return (
      <Callout icon="save">
        <p>Save the draft first; the preview reads the saved mapping.</p>
      </Callout>
    )
  }
  const run = async (values = key) => {
    setState({ pending: true, error: null })
    try {
      setResult(await wf2Service.previewMapping(formId, version.mappingId, values))
      setState({ pending: false, error: null })
    } catch (error) {
      setResult(null)
      setState({ pending: false, error: describeWf2Failure(error) })
    }
  }
  const headerFields = config.fields.filter((f) => !config.lines.some((l) => l.id === f.source))
  const keyText = config.main.key.map((column) => key[column] ?? '').join(' / ')
  const setKeyText = (text) => {
    const parts = text.split(/\s*\/\s*|\s*,\s*/)
    setKey(Object.fromEntries(config.main.key.map((column, index) => [column, parts[index] ?? ''])))
  }
  const pickSample = (sample) => {
    const next = Object.fromEntries(
      Object.entries(sample.key).map(([column, value]) => [column, String(value ?? '')]),
    )
    setKey(next)
    run(next)
  }

  return (
    <div className="zrv-wf2-step">
      <form
        className="zrv-wf2-previewbar"
        onSubmit={(e) => {
          e.preventDefault()
          run()
        }}
      >
        <div className="zrv-wf2-previewbar__head">
          <span className="zrv-wf2-previewbar__icon" aria-hidden="true">
            <OrvexaIcon name="search" />
          </span>
          <div>
            <b>Record to preview</b>
            <small>Type a key, or start typing a name and pick a recent record.</small>
          </div>
        </div>
        <div className="zrv-wf2-previewbar__row">
          <SampleKeyCombobox
            samples={samples.data ?? []}
            loading={samples.status === 'loading'}
            value={keyText}
            onChange={setKeyText}
            onPick={pickSample}
            disabled={state.pending}
            keyColumns={config.main.key}
          />
          <button
            type="submit"
            className="btn-primary"
            disabled={state.pending || config.main.key.some((k) => !String(key[k] ?? '').trim())}
          >
            <OrvexaIcon name="eye" className="size-4" />{' '}
            {state.pending ? 'Reading…' : 'Preview record'}
          </button>
        </div>
        {samples.status === 'error' && (
          <p className="zrv-auth-field-error">
            Recent records could not be loaded — you can still type a key.
          </p>
        )}
        {config.main.key.length > 1 && (
          <details className="zrv-wf2-more">
            <summary>Edit all key columns</summary>
            <div className="zrv-wf2-form-grid">
              {config.main.key.map((column) => (
                <div key={column} className="field zrv-admin-field">
                  <label htmlFor={`wf2-key-${column}`}>{column}</label>
                  <input
                    id={`wf2-key-${column}`}
                    className="ux-input"
                    maxLength={200}
                    value={key[column] ?? ''}
                    onChange={(e) => setKey({ ...key, [column]: e.target.value })}
                  />
                </div>
              ))}
            </div>
          </details>
        )}
      </form>
      {state.error && (
        <p className="zrv-auth-field-error" role="alert">
          {state.error.message}
        </p>
      )}
      {result && !result.found && (
        <EmptyState kind="filtered" variant="compact" title="No record has this key" />
      )}
      {result?.found && (
        <>
          {result.issues.length > 0 && (
            <ul className="zrv-wf2-findings__list zrv-wf2-findings__list--warning">
              {result.issues.map((issue, index) => (
                <li key={index}>
                  <OrvexaIcon
                    name={issue.severity === 'ERROR' ? 'circle-alert' : 'triangle-alert'}
                  />
                  <span>{issue.message}</span>
                </li>
              ))}
            </ul>
          )}
          <dl className="zrv-admin-dl">
            <div>
              <dt>Stored status</dt>
              <dd>
                {displayValue(result.status?.stored)}{' '}
                {result.status?.outcome && (
                  <Badge tone="good">{OUTCOME_LABELS[result.status.outcome]}</Badge>
                )}
              </dd>
            </div>
            {headerFields.map((field) => (
              <div key={field.key}>
                <dt>
                  {field.label}
                  {field.role && <small className="zrv-admin-sub">{ROLE_LABELS[field.role]}</small>}
                </dt>
                <dd>{displayValue(result.values[field.key])}</dd>
              </div>
            ))}
          </dl>
          {config.lines.map((line) => {
            const lineFields = config.fields.filter((f) => f.source === line.id)
            const rows = result.lines[line.id] ?? []
            return (
              <div key={line.id} className="ux-table-wrap">
                <table className="ux-table zrv-admin-table">
                  <caption>
                    {line.label} ({rows.length}
                    {result.truncated[line.id] ? '+' : ''})
                  </caption>
                  <thead>
                    <tr>
                      {lineFields.map((f) => (
                        <th key={f.key} scope="col">
                          {f.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      <tr key={index}>
                        {lineFields.map((f) => (
                          <td key={f.key}>{displayValue(row[f.key])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
