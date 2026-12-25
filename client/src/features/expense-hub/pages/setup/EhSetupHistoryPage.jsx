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
  TABLE_LABEL,
  actionOf,
  changeLines,
  changedFields,
  fieldLabel,
  fieldValue,
  recordText,
} from './historyModel.js'
import '@/styles/expense-hub-setup.css'

const TITLE = 'Setup history'
const FIELDS = [
  { key: 'search', label: 'Search', type: 'search', placeholder: 'Person, record or value' },
  {
    key: 'table',
    label: 'Changed',
    type: 'select',
    options: Object.entries(TABLE_LABEL).map(([value, label]) => ({ value, label })),
  },
  { key: 'dateFrom', label: 'From', type: 'date' },
  { key: 'dateTo', label: 'To', type: 'date' },
]
const INITIAL = Object.freeze({ search: '', table: '', dateFrom: '', dateTo: '' })
const actorOf = (entry) => entry.actor?.fullName ?? 'System'

const createSource = () => {
  // The entries hold person ids; the names come from the roles and scopes as they are now.
  let people = new Map()
  const source = reportSource(
    async (table) => {
      const [entries, roles, scopes] = await Promise.all([
        setupService.history(table),
        setupService.roles(),
        setupService.scopes(),
      ])
      people = new Map([...roles, ...scopes].map((row) => [row.personId, row.fullName]))
      return entries
    },
    {
      serverKey: (query) => query.table ?? '',
      match: (entry, { dateFrom, dateTo }) => {
        const day = riyadhDate(entry.at)
        return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo)
      },
      searchText: (entry) =>
        [
          actorOf(entry),
          TABLE_LABEL[entry.tableName],
          entry.rowKey,
          recordText(entry, people),
          ...changeLines(entry, people),
        ].join(' '),
      valueFor: (entry, key) =>
        key === 'actor'
          ? actorOf(entry)
          : key === 'record'
            ? recordText(entry, people)
            : (entry[key] ?? null),
    },
  )
  return { ...source, people: () => people }
}

/** The first two changes in the table; the rest is in the drawer. */
function ChangeSummary({ entry, people }) {
  const changes = changedFields(entry)
  const action = actionOf(entry)
  return (
    <span className="eh-su-change">
      <EhPill tone={ACTION[action].tone}>{ACTION[action].label}</EhPill>
      {action === 'CHANGED' &&
        changes.slice(0, 2).map(({ key, from, to }) => (
          <span key={key}>
            {fieldLabel(key)}: <s>{fieldValue(key, from, people)}</s>{' '}
            <span className="zrv-hr-sr">to </span>
            <b>{fieldValue(key, to, people)}</b>
          </span>
        ))}
      {changes.length === 0 && <small>No value changed</small>}
      {action === 'CHANGED' && changes.length > 2 && (
        <small>and {plural(changes.length - 2, 'more field')}</small>
      )}
    </span>
  )
}

const columnsOf = (people) => [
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
    text: (entry) => `${TABLE_LABEL[entry.tableName]}: ${recordText(entry, people())}`,
    render: (entry) => (
      <>
        {recordText(entry, people())}
        <small>{TABLE_LABEL[entry.tableName] ?? entry.tableName}</small>
      </>
    ),
  },
  {
    key: 'change',
    label: 'Change',
    text: (entry) => [ACTION[actionOf(entry)].label, ...changeLines(entry, people())].join('. '),
    render: (entry) => <ChangeSummary entry={entry} people={people()} />,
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
  const [columns] = useState(() => columnsOf(source.people))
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
      columns={columns}
      cards={[]}
      defaultSort={{ key: 'at', order: 'desc' }}
      numberOf={(entry) => `Change ${entry.id}`}
      rowKey={(entry) => entry.id}
      summary={(entry) => ({
        heading: recordText(entry, source.people()),
        meta: `${actorOf(entry)} · ${fmtDateTime(entry.at)}`,
        facts: [
          ['Changed', TABLE_LABEL[entry.tableName] ?? entry.tableName],
          ['Action', ACTION[actionOf(entry)].label],
          ['Key', entry.rowKey],
        ],
      })}
      renderDetail={(entry) => <BeforeAfter entry={entry} people={source.people()} />}
    />
  )
}

function BeforeAfter({ entry, people }) {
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
                    {fieldValue(change.key, change[side], people)}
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
