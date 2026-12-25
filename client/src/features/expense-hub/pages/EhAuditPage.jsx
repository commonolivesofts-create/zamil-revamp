import { useState } from 'react'
import { Link } from 'react-router'
import { localList } from '@/features/hr/employee-services/shared/localList.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { Card, Twin } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import EhPage from '../components/EhPage.jsx'
import { EhPill } from '../components/EhBits.jsx'
import ReportRecord from '../components/ReportRecord.jsx'
import { EH_BREADCRUMB, fmtMoney, namesText, plural } from '../ehFormat.js'
import { PERMISSIONS, parseSar } from '../ehRules.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { auditService } from '../services/auditService.js'
import { ageCard, personColumn } from './queue/queueColumns.jsx'
import { HOLDERS, REASON_LABEL, matchAudit, waitingSince } from './queue/queueModel.js'
import '@/styles/expense-hub-finance.css'

const TITLE = 'Audit queue'
const INITIAL = Object.freeze({ holder: '', receipts: '', reason: '', age: '', search: '' })
const FIELDS = [
  {
    key: 'search',
    label: 'Search',
    type: 'search',
    placeholder: 'Employee, report number or purpose',
  },
  { key: 'holder', label: 'Waiting for', type: 'select', options: HOLDERS },
  {
    key: 'reason',
    label: 'Selected because',
    type: 'select',
    options: Object.entries(REASON_LABEL).map(([value, label]) => ({ value, label })),
  },
]
const receiptsText = (row) =>
  row.receipts ? `${row.receiptsVerified} of ${row.receipts} verified` : 'No receipts'

// Who holds the audit: "You", or the people it is with (or the step, when nobody is named).
const holder = (row) =>
  row.mine ? 'You' : namesText(row.waitingOn?.approvers ?? []) || (row.waitingOn?.levelName ?? '–')

const COLUMNS = [
  {
    key: 'reportNumber',
    label: 'Report',
    sort: 'reportNumber',
    width: 160,
    render: (row) => row.reportNumber,
    sub: (row) => plural(row.lineCount, 'expense'),
    subLabel: 'Expenses',
  },
  personColumn,
  {
    key: 'position',
    label: 'Business purpose',
    sort: 'purpose',
    text: (row) => row.purpose,
    render: (row) => <span className="eh-ap-purpose">{row.purpose}</span>,
  },
  {
    key: 'reasons',
    label: 'Selected because',
    text: (row) => row.reasons.map((reason) => REASON_LABEL[reason] ?? reason).join(', '),
    render: (row) => (
      <span className="eh-ap-pills">
        {row.reasons.map((reason) => (
          <EhPill key={reason} tone="warn">
            {REASON_LABEL[reason] ?? reason}
          </EhPill>
        ))}
      </span>
    ),
  },
  {
    key: 'receipts',
    label: 'Receipts',
    sort: 'receiptsVerified',
    width: 120,
    render: receiptsText,
  },
  {
    key: 'waiting',
    label: 'Waiting for',
    sort: 'pendingSince',
    width: 150,
    text: (row) => `${holder(row)}, ${waitingSince(row.pendingSince)}`,
    render: (row) => (
      <>
        {row.mine ? <b>You</b> : <span>{holder(row)}</span>}
        <small>{waitingSince(row.pendingSince)}</small>
      </>
    ),
  },
  {
    key: 'total',
    label: 'Amount',
    sort: 'total',
    width: 130,
    align: 'end',
    text: (row) => fmtMoney(row.totalSar),
    render: (row) => <b>{fmtMoney(row.totalSar)}</b>,
  },
  {
    key: 'actions',
    label: 'Audit',
    width: 120,
    export: false,
    render: (row) => (
      <span className="eh-ap-acts">
        <Link
          className={`zrv-ir-btn${row.mine ? ' zrv-ir-btn--primary' : ''}`}
          to={EH_PATHS.auditReport(row.reportId)}
          onClick={(event) => event.stopPropagation()}
          aria-label={`${row.mine ? 'Audit' : 'View the audit of'} ${row.reportNumber}`}
        >
          {row.mine ? 'Audit' : 'View'}
        </Link>
      </span>
    ),
  },
]

const createSource = () =>
  localList(() => auditService.queue().then((items) => ({ items })), {
    match: matchAudit,
    searchText: (row) =>
      `${row.claimantName} ${row.reportNumber ?? ''} ${row.purpose} ${row.businessUnit}`,
    valueFor: (row, key) =>
      key === 'total' ? parseSar(row.totalSar) : key === 'reportNumber' ? row.reportId : row[key],
  })

const CARDS = [
  {
    key: 'holder',
    load: ({ omit, count }) => {
      const base = omit(['holder'])
      return Promise.all(['me', 'others'].map((key) => count({ ...base, holder: key })))
    },
    render: (data, { pick }) => (
      <Card index={0} icon="shield-check" label="Reports in audit" theme="mint">
        <Twin
          items={[
            { key: 'me', label: 'Waiting for you', icon: 'user-check', tone: 'mint' },
            { key: 'others', label: 'With someone else', icon: 'users-round', tone: 'amber' },
          ].map((item, index) => ({
            ...item,
            count: data?.[index],
            ...pick({ holder: item.key }),
          }))}
        />
      </Card>
    ),
  },
  ageCard,
]
const GROUPS = [
  {
    key: 'receipts',
    title: 'Receipts',
    tone: 'mint',
    items: [
      { key: 'todo', label: 'To verify', patch: { receipts: 'todo' } },
      { key: 'done', label: 'All verified', patch: { receipts: 'done' } },
    ],
  },
  {
    key: 'reason',
    title: 'Selected because',
    tone: 'primary',
    items: Object.entries(REASON_LABEL).map(([reason, label]) => ({
      key: reason,
      label,
      patch: { reason },
    })),
  },
]

export default function EhAuditPage() {
  const [source] = useState(createSource)
  return (
    <EhPage title={TITLE} covers={PERMISSIONS.AUDIT_MANAGE} bare>
      <InsightReport
        variant="eh-ap-audits"
        title={TITLE}
        subtitle="Reports the audit rules chose, in your business units. Verify the receipts, adjust amounts, then release or reject."
        heading="Reports in audit"
        breadcrumb={EH_BREADCRUMB}
        resourceKey="expense-audit"
        list={source.list}
        onRefresh={source.reset}
        empty="Nothing to audit here. Reports the audit rules choose appear once the other approvals are done."
        initial={INITIAL}
        fields={FIELDS}
        columns={COLUMNS}
        cards={CARDS}
        groups={GROUPS}
        defaultSort={{ key: 'pendingSince', order: 'asc' }}
        numberOf={(row) => row.reportNumber}
        rowKey={(row) => row.reportId}
        renderDetail={(row, { onChanged }) => (
          <ReportRecord
            key={row.reportId}
            reportId={row.reportId}
            layout="drawer"
            onChanged={() => onChanged({})}
          />
        )}
      />
    </EhPage>
  )
}
