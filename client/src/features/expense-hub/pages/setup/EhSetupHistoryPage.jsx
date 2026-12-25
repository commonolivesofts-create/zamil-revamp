import { useState } from 'react'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { DetailSection } from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { reportSource } from '@/features/training-hub/pages/catalog/thReportSource.js'
import EhPage from '../../components/EhPage.jsx'
import { EhPill } from '../../components/EhBits.jsx'
import { EH_BREADCRUMB, fmtDateTime, plural, riyadhDate } from '../../ehFormat.js'
import { HISTORY_LIMIT, setupService } from '../../services/setupService.js'
import {
  ACTION,
  SETUP_LABEL,
  actionOf,
  changeLines,
  changedFields,
  fieldLabel,
  fieldValue,
  recordText,
  tableLabel,
} from './historyModel.js'
import '@/styles/expense-hub-setup.css'

const TITLE = 'Setup history'
const FIELDS = [
  {
    key: 'search',
    label: 'Search',
    type: 'search',
    placeholder: 'Record, value or who changed it',
  },
  {
    key: 'table',
    label: 'Changed',
    type: 'select',
    options: Object.entries(SETUP_LABEL).map(([value, label]) => ({ value, label })),
  },
  { key: 'dateFrom', label: 'From', type: 'date' },
  { key: 'dateTo', label: 'To', type: 'date' },
]
const INITIAL = Object.freeze({ search: '', table: '', dateFrom: '', dateTo: '' })
const actorOf = (entry) => entry.actor?.fullName ?? 'System'

const createSource = () =>
  reportSource((table) => setupService.history(table), {
    serverKey: (query) => query.table ?? '',
    match: (entry, { dateFrom, dateTo }) => {
      const day = riyadhDate(entry.at)
      return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo)
    },
    searchText: (entry) =>
      [
        actorOf(entry),
        tableLabel(entry.tableName),
        entry.rowKey,
        recordText(entry),
        ...changeLines(entry),
      ].join(' '),
    valueFor: (entry, key) =>
      key === 'actor'
        ? actorOf(entry)
        : key === 'record'
          ? recordText(entry)
          : (entry[key] ?? null),
  })

/** The first two changes in the table; the rest is in the drawer. */
function ChangeSummary({ entry }) {
  const changes = changedFields(entry)
  const action = actionOf(entry)
  return (
    <span className="eh-su-change">
      <EhPill tone={ACTION[action].tone}>{ACTION[action].label}</EhPill>
      {action === 'CHANGED' &&
        changes.slice(0, 2).map(({ key, from, to }) => (
          <span key={key}>
            {fieldLabel(key)}: <s>{fieldValue(key, from)}</s> <span className="zrv-hr-sr">to </span>
            <b>{fieldValue(key, to)}</b>
          </span>
        ))}
      {changes.length === 0 && <small>No value changed</small>}
      {action === 'CHANGED' && changes.length > 2 && (
        <small>and {plural(changes.length - 2, 'more field')}</small>
      )}
    </span>
  )
}

const COLUMNS = [
  {
    key: 'at',
    label: 'When',
    sort: 'at',
    width: 170,
    render: (entry) => fmtDateTime(entry.at),
  },
  { key: 'actor', label: 'Who', sort: 'actor', render: (entry) => <b>{actorOf(entry)}</b> },
  {
    key: 'record',
    label: 'What',
    sort: 'record',
    text: (entry) => `${tableLabel(entry.tableName)}: ${recordText(entry)}`,
    render: (entry) => (
      <>
        {recordText(entry)}
        <small>{tableLabel(entry.tableName)}</small>
      </>
    ),
  },
  {
    key: 'change',
    label: 'Change',
    text: (entry) => [ACTION[actionOf(entry)].label, ...changeLines(entry)].join('. '),
    render: (entry) => <ChangeSummary entry={entry} />,
  },
]

export default function EhSetupHistoryPage() {
  return (
    <EhPage title={TITLE} bare>
      <History />
    </EhPage>
  )
}

function History() {
  const [source] = useState(createSource)
  return (
    <InsightReport
      variant="eh-su-history"
      title={TITLE}
      subtitle={`Who changed what, when, and the value before and after. Shows the latest ${HISTORY_LIMIT}; choose what changed to go further back.`}
      heading="Latest changes"
      breadcrumb={EH_BREADCRUMB}
      resourceKey="expense-setup-history"
      list={source.list}
      onRefresh={source.reset}
      empty="No setup changes match. Try another word, or clear the filters."
      initial={INITIAL}
      fields={FIELDS}
      validate={({ dateFrom, dateTo }) => ({
        dateTo:
          dateFrom && dateTo && dateTo < dateFrom
            ? 'The end date cannot be before the start date.'
            : '',
      })}
      columns={COLUMNS}
      cards={[]}
      defaultSort={{ key: 'at', order: 'desc' }}
      numberOf={(entry) => `Change ${entry.id}`}
      rowKey={(entry) => entry.id}
      summary={(entry) => ({
        heading: recordText(entry),
        meta: `${actorOf(entry)} · ${fmtDateTime(entry.at)}`,
        facts: [
          ['Changed', tableLabel(entry.tableName)],
          ['Action', ACTION[actionOf(entry)].label],
          ['Key', entry.rowKey],
        ],
      })}
      renderDetail={(entry) => <BeforeAfter entry={entry} />}
    />
  )
}

function BeforeAfter({ entry }) {
  const action = actionOf(entry)
  const changes = changedFields(entry)
  const columns = [
    action !== 'CREATED' && ['Before', 'from'],
    action !== 'REMOVED' && ['After', 'to'],
  ].filter(Boolean)
  return (
    <DetailSection label="Values" icon="history" title="Values">
      {changes.length === 0 ? (
        <p className="eh-quiet">Saved without a change to any value.</p>
      ) : (
        <table className="eh-su-diff">
          <thead>
            <tr>
              <th scope="col">Field</th>
              {columns.map(([label]) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <tr key={change.key}>
                <th scope="row">{fieldLabel(change.key)}</th>
                {columns.map(([label, side]) => (
                  <td key={label} className={`eh-su-diff__${side}`}>
                    {fieldValue(change.key, change[side])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </DetailSection>
  )
}
