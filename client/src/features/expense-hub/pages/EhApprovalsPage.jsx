import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { localList } from '@/features/hr/employee-services/shared/localList.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { Card, Hint, Twin } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import EhPage from '../components/EhPage.jsx'
import { EhPill } from '../components/EhBits.jsx'
import ReportRecord from '../components/ReportRecord.jsx'
import { EH_BREADCRUMB, fmtMoney, plural } from '../ehFormat.js'
import { parseSar, sumSar } from '../ehRules.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { approvalsService } from '../services/approvalsService.js'
import { BulkApproveDialog, DecisionButtons, DecisionDialog } from './approvals/Decision.jsx'
import { ageCard, onlyThis, personColumn } from './approvals/queueColumns.jsx'
import ReportLinkDrawer from './approvals/ReportLinkDrawer.jsx'
import { FLAG_LABEL, matchInbox, noBulkReason, waitingSince } from './approvals/queueModel.js'
import { useRowPicks } from './approvals/useRowPicks.js'
import '@/styles/expense-hub-approvals.css'

const TITLE = 'Approval inbox'
const INITIAL = Object.freeze({ kind: '', flagged: '', flag: '', age: '', search: '' })
const FIELDS = [
  {
    key: 'search',
    label: 'Search',
    type: 'search',
    placeholder: 'Employee, report number or purpose',
  },
  {
    key: 'flag',
    label: 'Flag',
    type: 'select',
    options: Object.entries(FLAG_LABEL).map(([value, label]) => ({ value, label })),
  },
]
const flagsText = (row) =>
  [row.kind === 'AUDIT' && 'Audit', ...row.flags.map((flag) => FLAG_LABEL[flag] ?? flag)].filter(
    Boolean,
  )

const COLUMNS = [
  {
    key: 'reportNumber',
    label: 'Report',
    sort: 'reportNumber',
    width: 160,
    render: (row) => row.reportNumber,
    sub: (row) => `as ${row.stepName}`,
    subLabel: 'Your step',
  },
  personColumn,
  {
    key: 'position',
    label: 'Business purpose',
    sort: 'purpose',
    text: (row) => [row.purpose, ...flagsText(row)].join(' · '),
    render: (row) => (
      <>
        <span className="eh-ap-purpose">{row.purpose}</span>
        {flagsText(row).length > 0 && (
          <span className="eh-ap-pills">
            {row.kind === 'AUDIT' && <EhPill>Audit</EhPill>}
            {row.flags.map((flag) => (
              <EhPill key={flag} tone={flag === 'INFO_REQUESTED' ? undefined : 'warn'}>
                {FLAG_LABEL[flag] ?? flag}
              </EhPill>
            ))}
          </span>
        )}
      </>
    ),
  },
  {
    key: 'waiting',
    label: 'Waiting',
    sort: 'pendingSince',
    width: 110,
    render: (row) => waitingSince(row.pendingSince),
  },
  {
    key: 'total',
    label: 'Amount',
    sort: 'total',
    width: 140,
    align: 'end',
    text: (row) => fmtMoney(row.totalSar),
    render: (row) => (
      <>
        <b>{fmtMoney(row.totalSar)}</b>
        <small>{plural(row.lineCount, 'expense')}</small>
      </>
    ),
  },
]

const createSource = () =>
  localList(() => approvalsService.inbox().then((items) => ({ items })), {
    match: matchInbox,
    searchText: (row) =>
      `${row.claimantName} ${row.reportNumber ?? ''} ${row.purpose} ${row.stepName} ${row.businessUnit}`,
    valueFor: (row, key) =>
      key === 'total' ? parseSar(row.totalSar) : key === 'reportNumber' ? row.reportId : row[key],
  })

const twinCard = ({ key, index, icon, label, theme, hint, items }) => ({
  key,
  load: ({ omit, count }) => {
    const base = omit([key])
    return Promise.all(items.map((item) => count({ ...base, [key]: item.key })))
  },
  render: (data, { pick }) => (
    <Card index={index} icon={icon} label={label} theme={theme} aside={hint && <Hint>{hint}</Hint>}>
      <Twin
        items={items.map((item, position) => ({
          ...item,
          count: data?.[position],
          ...pick({ [key]: item.key }),
        }))}
      />
    </Card>
  ),
})
const CARDS = [
  twinCard({
    key: 'kind',
    index: 0,
    icon: 'inbox',
    label: 'Waiting for you',
    theme: 'mint',
    items: [
      { key: 'APPROVAL', label: 'Approvals', icon: 'clipboard-check', tone: 'mint' },
      { key: 'AUDIT', label: 'Audits', icon: 'shield-check', tone: 'amber' },
    ],
  }),
  ageCard,
  twinCard({
    key: 'flagged',
    index: 2,
    icon: 'flag',
    label: 'Policy flags',
    theme: 'primary',
    items: [
      { key: 'no', label: 'No flags', icon: 'badge-check', tone: 'mint' },
      { key: 'yes', label: 'Flagged', icon: 'triangle-alert', tone: 'amber' },
    ],
  }),
]

const keyOf = (row) => row.stepId

export default function EhApprovalsPage() {
  return (
    <EhPage title={TITLE} access="approver" bare>
      <Inbox />
    </EhPage>
  )
}

function Inbox() {
  const [source] = useState(createSource)
  const [reloadToken, setReloadToken] = useState(0)
  const [dialog, setDialog] = useState(null)
  const picks = useRowPicks({ keyOf, label: (row) => row.reportNumber, blocked: noBulkReason })

  const reset = () => {
    source.reset()
    picks.clear()
  }
  const changed = () => {
    reset()
    setReloadToken((value) => value + 1)
  }
  const columns = [
    ...COLUMNS,
    {
      key: 'actions',
      label: 'Decision',
      width: 196,
      export: false,
      render: (row) => <RowActions row={row} onDecide={(kind) => setDialog({ kind, row })} />,
    },
  ]
  // A decision ends the approver's work on the report; a question does not.
  const decision = (report, finish, close) => (
    <DecisionButtons
      report={report}
      onDone={(kind, ok) => {
        finish()
        if (ok && kind !== 'info') close()
      }}
    />
  )

  return (
    <>
      <InsightReport
        variant="eh-ap-inbox"
        title={TITLE}
        subtitle="Expense reports waiting for your decision, oldest first. Open one to see its expenses and receipts."
        heading="Reports waiting for you"
        breadcrumb={EH_BREADCRUMB}
        resourceKey="expense-approvals"
        list={source.list}
        onRefresh={reset}
        reloadToken={reloadToken}
        empty="Nothing to approve. Reports that need your approval appear here, and you get an email for each one."
        initial={INITIAL}
        fields={FIELDS}
        columns={columns}
        cards={CARDS}
        defaultSort={{ key: 'pendingSince', order: 'asc' }}
        numberOf={(row) => row.reportNumber}
        rowKey={keyOf}
        rowSelection={picks.rowSelection}
        tableTools={
          picks.rows.length ? (
            <div className="eh-ap-bulk" role="group" aria-label="Chosen reports">
              <span>
                {picks.rows.length} chosen ·{' '}
                {fmtMoney(sumSar(picks.rows.map((row) => row.totalSar)))}
              </span>
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary"
                onClick={() => setDialog({ kind: 'bulk' })}
              >
                <OrvexaIcon name="check-check" size={15} />
                Approve chosen
              </button>
              <button type="button" className="zrv-ir-btn" onClick={picks.clear}>
                Clear
              </button>
            </div>
          ) : (
            <span className="eh-ap-hint">
              Choose reports without flags to approve them together
            </span>
          )
        }
        renderDetail={(row, { onChanged, onClose }) => (
          <ReportRecord
            key={row.reportId}
            reportId={row.reportId}
            layout="drawer"
            onChanged={() => onChanged({})}
            decision={(report, finish) => decision(report, finish, onClose)}
          />
        )}
      />
      <ReportLinkDrawer onChanged={changed} decision={decision} />
      {dialog?.kind === 'bulk' && (
        <BulkApproveDialog
          rows={picks.rows}
          onDone={() => {
            setDialog(null)
            changed()
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.row && (
        <DecisionDialog
          kind={dialog.kind}
          step={dialog.row}
          onDone={() => {
            setDialog(null)
            changed()
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}

function RowActions({ row, onDecide }) {
  if (row.kind === 'AUDIT')
    return (
      <span className="eh-ap-acts">
        <Link
          className="zrv-ir-btn zrv-ir-btn--primary"
          to={EH_PATHS.auditReport(row.reportId)}
          onClick={(event) => event.stopPropagation()}
          aria-label={`Open the audit of ${row.reportNumber}`}
        >
          Open audit
        </Link>
      </span>
    )
  return (
    <span className="eh-ap-acts">
      <button
        type="button"
        className="zrv-ir-btn zrv-ir-btn--danger"
        onClick={onlyThis(() => onDecide('reject'))}
        aria-label={`Reject ${row.reportNumber}`}
      >
        Reject
      </button>
      {row.flags.length ? (
        // No handler: the click opens the row, where the expenses and receipts are.
        <button
          type="button"
          className="zrv-ir-btn zrv-ir-btn--primary"
          aria-label={`Review ${row.reportNumber}`}
        >
          Review
        </button>
      ) : (
        <button
          type="button"
          className="zrv-ir-btn zrv-ir-btn--primary"
          onClick={onlyThis(() => onDecide('approve'))}
          aria-label={`Approve ${row.reportNumber}`}
        >
          Approve
        </button>
      )}
    </span>
  )
}
