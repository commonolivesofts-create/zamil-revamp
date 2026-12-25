import { useState } from 'react'
import { Link } from 'react-router'
import { localList } from '@/features/hr/employee-services/shared/localList.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { Card, Twin } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import EhPage from '../components/EhPage.jsx'
import { EhPill } from '../components/EhBits.jsx'
import ReportRecord from '../components/ReportRecord.jsx'
import { EH_BREADCRUMB, fmtMoney, plural } from '../ehFormat.js'
import { parseSar } from '../ehRules.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { auditService } from '../services/auditService.js'
import { ageCard, personColumn } from './approvals/queueColumns.jsx'
import { REASON_LABEL, matchAudit, waitingSince } from './approvals/queueModel.js'
import '@/styles/expense-hub-approvals.css'

const TITLE = 'Audit queue'
const INITIAL = Object.freeze({ receipts: '', reason: '', age: '', search: '' })
const FIELDS = [
  {
    key: 'search',
    label: 'Search',
    type: 'search',
    placeholder: 'Employee, report number or purpose',
  },
  {
    key: 'reason',
    label: 'Selected because',
    type: 'select',
    options: Object.entries(REASON_LABEL).map(([value, label]) => ({ value, label })),
  },
]
const receiptsText = (row) =>
  row.receipts ? `${row.receiptsVerified} of ${row.receipts} verified` : 'No receipts'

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
    label: 'Waiting',
    sort: 'pendingSince',
    width: 100,
    render: (row) => waitingSince(row.pendingSince),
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
          className="zrv-ir-btn zrv-ir-btn--primary"
          to={EH_PATHS.auditReport(row.reportId)}
          onClick={(event) => event.stopPropagation()}
          aria-label={`Open the audit of ${row.reportNumber}`}
        >
          Open audit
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
    key: 'receipts',
    load: ({ omit, count }) => {
      const base = omit(['receipts'])
      return Promise.all(['todo', 'done'].map((receipts) => count({ ...base, receipts })))
    },
    render: (data, { pick }) => (
      <Card index={0} icon="shield-check" label="Waiting for your audit" theme="mint">
        <Twin
          items={[
            { key: 'todo', label: 'Receipts to verify', icon: 'receipt', tone: 'amber' },
            { key: 'done', label: 'Ready to release', icon: 'badge-check', tone: 'mint' },
          ].map((item, index) => ({
            ...item,
            count: data?.[index],
            ...pick({ receipts: item.key }),
          }))}
        />
      </Card>
    ),
  },
  ageCard,
]
const GROUPS = [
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
    <EhPage title={TITLE} access="accountant" bare>
      <InsightReport
        variant="eh-ap-audits"
        title={TITLE}
        subtitle="Approved reports chosen for audit. Verify the receipts, adjust amounts, then release or reject."
        heading="Reports in audit"
        breadcrumb={EH_BREADCRUMB}
        resourceKey="expense-audit"
        list={source.list}
        onRefresh={source.reset}
        empty="Nothing to audit. Reports chosen by the audit rules appear here once their approvals are done."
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
