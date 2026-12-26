import { Fragment, useDeferredValue, useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { toast } from '@/components/feedback/toastStore.js'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { downloadCsv, printPdf } from '@/features/hr/recruitment/shared/reportExport.js'
import { ThTable } from '@/features/training-hub/pages/admin/thAdminKit.jsx'
import { useClientPage } from '@/features/training-hub/pages/admin/useClientPage.js'
import { ThCard } from '@/features/training-hub/pages/delivery/deliveryKit.jsx'
import { EhPill } from '../../components/EhBits.jsx'
import { fmtDateTime } from '../../ehFormat.js'
import { LOG_LIMIT, integrationsService } from '../../services/integrationsService.js'
import {
  DIRECTION,
  INTERFACE_LABEL,
  LOG_STATUSES,
  STATUS,
  callText,
  filterLog,
  fmtDuration,
  httpText,
  payloadText,
} from './integrationsModel.js'

const HEAD = ['Time', 'Interface', 'Direction', 'Call', 'Result', 'Status', '']
const EXPORT = [
  { label: 'Time', value: (entry) => fmtDateTime(entry.at) },
  { label: 'Interface', value: (entry) => entry.interface },
  { label: 'Direction', value: (entry) => DIRECTION[entry.direction]?.label },
  { label: 'Call', value: callText },
  { label: 'HTTP status', value: (entry) => entry.httpStatus },
  { label: 'Retries', value: (entry) => entry.retries },
  { label: 'Duration', value: (entry) => fmtDuration(entry.durationMs) },
  { label: 'Status', value: (entry) => STATUS[entry.status]?.label },
]
const NO_FILTERS = Object.freeze({ interface: '', status: '' })

/** The latest calls to and from Oracle Fusion. `refresh` changes when a job has finished. */
export default function CallLog({ refresh }) {
  const [filters, setFilters] = useState(NO_FILTERS)
  const [search, setSearch] = useState('')
  const log = useResource(
    `expense-hub:call-log:${filters.interface}:${filters.status}:${refresh}`,
    (signal) => integrationsService.log(filters, signal),
    { keepPreviousData: true },
  )
  const term = useDeferredValue(search)
  const rows = useMemo(() => filterLog(log.data ?? [], term), [log.data, term])
  const filtered = Boolean(search || filters.interface || filters.status)
  const set = (key) => (event) =>
    setFilters((current) => ({ ...current, [key]: event.target.value }))
  const exportWith = (write) => () => {
    try {
      write(rows, EXPORT)
    } catch (error) {
      toast.error(error.message)
    }
  }
  return (
    <ThCard
      title="Call log"
      count={log.data ? rows.length : undefined}
      icon="scroll-text"
      hint={`The latest ${LOG_LIMIT} calls. Open one to read what was sent and received (the first 32 KB).`}
      actions={
        <>
          <button
            type="button"
            className="zrv-ir-btn"
            disabled={!rows.length}
            onClick={exportWith((items, columns) =>
              downloadCsv(items, columns, 'expense-hub-call-log'),
            )}
          >
            <OrvexaIcon name="download" size={15} />
            CSV
          </button>
          <button
            type="button"
            className="zrv-ir-btn"
            disabled={!rows.length}
            onClick={exportWith((items, columns) =>
              printPdf(items, columns, 'Expense Hub call log'),
            )}
          >
            <OrvexaIcon name="file-text" size={15} />
            PDF
          </button>
        </>
      }
    >
      <div className="eh-su-filters" role="search" aria-label="Call log">
        <label className="zrv-ir-field eh-su-filters__search">
          <span>Search</span>
          <input
            type="search"
            placeholder="Interface, address or reference"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className="zrv-ir-field">
          <span>Interface</span>
          <select value={filters.interface} onChange={set('interface')}>
            <option value="">All interfaces</option>
            {Object.entries(INTERFACE_LABEL).map(([code, label]) => (
              <option key={code} value={code}>
                {code} {label}
              </option>
            ))}
          </select>
        </label>
        <label className="zrv-ir-field">
          <span>Status</span>
          <select value={filters.status} onChange={set('status')}>
            <option value="">All statuses</option>
            {LOG_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS[status].label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="zrv-ir-btn"
          disabled={!filtered}
          onClick={() => {
            setFilters(NO_FILTERS)
            setSearch('')
          }}
        >
          Clear
        </button>
      </div>
      <ResourceState
        resource={log}
        label="the call log"
        loadingVariant="table"
        isEmpty={() => false}
      >
        {() => (
          <Calls
            key={`${term}|${filters.interface}|${filters.status}`}
            rows={rows}
            busy={log.refreshing}
            empty={
              filtered
                ? 'No calls match. Try another word or clear the filters.'
                : 'No calls yet. They appear here when a job runs or an invoice is sent.'
            }
          />
        )}
      </ResourceState>
    </ThCard>
  )
}

function Calls({ rows, busy, empty }) {
  const paged = useClientPage(rows)
  const [openId, setOpenId] = useState(null)
  return (
    <div className="eh-su-log">
      <ThTable
        caption="Calls to and from Oracle Fusion"
        head={HEAD}
        paged={paged}
        pagerLabel="Pages of the call log"
        busy={busy}
        empty={empty}
      >
        {paged.rows.map((entry) => {
          const open = openId === entry.logId
          const status = STATUS[entry.status] ?? { label: entry.status }
          return (
            <Fragment key={entry.logId}>
              <tr>
                <td className="th-ds-nowrap">{fmtDateTime(entry.at)}</td>
                <td>
                  <span className="th-ds-cell">
                    <b>{entry.interface}</b>
                    <small>{INTERFACE_LABEL[entry.interface]}</small>
                  </span>
                </td>
                <td className="th-ds-nowrap">{DIRECTION[entry.direction]?.label}</td>
                <td>
                  <span className="th-ds-cell">
                    <span className="eh-su-log__call">{callText(entry) || 'Report file'}</span>
                    {entry.refId && (
                      <small>{[entry.refType, entry.refId].filter(Boolean).join(' ')}</small>
                    )}
                  </span>
                </td>
                <td className="th-ds-nowrap">{httpText(entry) || '–'}</td>
                <td>
                  <EhPill tone={status.tone}>{status.label}</EhPill>
                </td>
                <td>
                  <button
                    type="button"
                    className="zrv-ir-btn zrv-ir-btn--utility"
                    aria-expanded={open}
                    aria-label={`Details of the ${entry.interface} call at ${fmtDateTime(entry.at)}`}
                    onClick={() => setOpenId(open ? null : entry.logId)}
                  >
                    <OrvexaIcon
                      name="chevron-down"
                      size={16}
                      className={open ? 'eh-su-is-open' : undefined}
                    />
                  </button>
                </td>
              </tr>
              {open && (
                <tr className="eh-su-log__detail">
                  <td colSpan={HEAD.length}>
                    <Payload title="Request" text={entry.request} />
                    <Payload title="Response" text={entry.response} />
                  </td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </ThTable>
    </div>
  )
}

function Payload({ title, text }) {
  return (
    <section>
      <h4>{title}</h4>
      {text ? (
        <pre tabIndex={0}>{payloadText(text)}</pre>
      ) : (
        <p className="eh-quiet">Nothing recorded.</p>
      )}
    </section>
  )
}
