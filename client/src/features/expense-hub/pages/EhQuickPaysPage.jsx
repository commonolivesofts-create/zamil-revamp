import { useState } from 'react'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { localList } from '@/features/hr/employee-services/shared/localList.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { Card, Donut } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import EhPage from '../components/EhPage.jsx'
import { EhPill } from '../components/EhBits.jsx'
import { ReasonDialog } from '../components/EhDialogs.jsx'
import { EH_BREADCRUMB, fmtDate, fmtDateTime, fmtMoney, plural } from '../ehFormat.js'
import { PERMISSIONS, parseSar, sumSar } from '../ehRules.js'
import { payablesService } from '../services/payablesService.js'
import { onlyThis } from './queue/queueColumns.jsx'
import { useRowPicks } from './queue/useRowPicks.js'
import { FusionProblem, PickBar } from './payables/PayablesBits.jsx'
import { amountCard } from './payables/amountCard.jsx'
import SendDialog from './payables/SendDialog.jsx'
import {
  NO_PAYEE,
  QUICK_PAY_FILTERS,
  QUICK_PAY_STATUS,
  cannotInvoice,
  isOpenQuickPay,
  matchQuickPay,
} from './payables/payablesModel.js'
import '@/styles/expense-hub-finance.css'

const TITLE = 'Quick Pays'
const INITIAL = Object.freeze({ status: '', search: '' })
const FIELDS = [
  {
    key: 'search',
    label: 'Search',
    type: 'search',
    placeholder: 'Employee, element or invoice number',
  },
]
const statusLabel = (row) => QUICK_PAY_STATUS[row.status]?.label ?? row.status
const lacksPayee = (row) => !row.payeeReady && isOpenQuickPay(row)
const keyOf = (row) => row.quickPayId
const amountOf = (row) => row.amountSar

const COLUMNS = [
  {
    key: 'employee',
    label: 'Employee',
    sort: 'employeeName',
    render: (row) => row.employeeName,
    sub: (row) => `${row.personNumber} · ${row.businessUnit}`,
    subLabel: 'Person and business unit',
  },
  { key: 'element', label: 'Element', sort: 'elementName', render: (row) => row.elementName },
  {
    key: 'effectiveDate',
    label: 'Effective',
    sort: 'effectiveDate',
    width: 110,
    render: (row) => fmtDate(row.effectiveDate),
  },
  {
    key: 'state',
    label: 'Status',
    sort: 'status',
    text: (row) =>
      [
        statusLabel(row),
        row.invoiceNumber,
        row.paymentRef,
        lacksPayee(row) && NO_PAYEE,
        row.syncError ?? row.excludedReason,
      ]
        .filter(Boolean)
        .join(' · '),
    render: (row) => (
      <>
        <EhPill tone={QUICK_PAY_STATUS[row.status]?.tone}>{statusLabel(row)}</EhPill>
        {row.invoiceNumber && <small>Invoice {row.invoiceNumber}</small>}
        {row.paymentRef && <small>Payment {row.paymentRef}</small>}
        {lacksPayee(row) && <small className="eh-ap-warn">{NO_PAYEE}</small>}
        {row.syncError ? (
          <FusionProblem>{row.syncError}</FusionProblem>
        ) : (
          row.excludedReason && <small>{row.excludedReason}</small>
        )}
      </>
    ),
  },
  {
    key: 'total',
    label: 'Amount',
    sort: 'total',
    width: 140,
    align: 'end',
    text: (row) => fmtMoney(row.amountSar),
    render: (row) => <b>{fmtMoney(row.amountSar)}</b>,
  },
]

const createSource = () =>
  localList(() => payablesService.quickPays().then((items) => ({ items })), {
    match: matchQuickPay,
    searchText: (row) =>
      `${row.employeeName} ${row.personNumber} ${row.elementName} ${row.businessUnit} ${row.invoiceNumber ?? ''}`,
    valueFor: (row, key) => (key === 'total' ? parseSar(row.amountSar) : row[key]),
  })

const statusCard = {
  key: 'status',
  load: async ({ omit, count }) => {
    const base = omit(['status'])
    const [all, ...parts] = await Promise.all([
      count(base),
      ...QUICK_PAY_FILTERS.map((filter) => count({ ...base, status: filter.key })),
    ])
    return { all, parts }
  },
  render: (data, { pick }) => (
    <Card index={0} icon="list-checks" label="Status" theme="mint">
      <Donut
        total={data?.all}
        all={pick({ status: '' }).onPick}
        unit="Quick Pays"
        unitBelow
        items={QUICK_PAY_FILTERS.map((filter, index) => ({
          ...filter,
          count: data?.parts[index],
          ...pick({ status: filter.key }),
        }))}
      />
    </Card>
  ),
}

const summary = (row) => ({
  heading: row.employeeName,
  meta: `${row.personNumber} · ${row.businessUnit}`,
  pill: <EhPill tone={QUICK_PAY_STATUS[row.status]?.tone}>{statusLabel(row)}</EhPill>,
  facts: [
    ['Element', row.elementName],
    ['Effective', fmtDate(row.effectiveDate)],
    ['Amount', fmtMoney(row.amountSar)],
    ['Invoice', [row.invoiceNumber, row.fusionStatus].filter(Boolean).join(' · ')],
    [
      'Payment',
      row.paymentRef &&
        [row.paymentRef, row.paidAt && fmtDateTime(row.paidAt)].filter(Boolean).join(' · '),
    ],
    ...(row.excludedReason ? [['Why it is excluded', row.excludedReason]] : []),
    ...(row.syncError ? [['Message from Fusion', row.syncError]] : []),
    ...(lacksPayee(row) ? [['Cannot be invoiced', NO_PAYEE]] : []),
  ],
})

export default function EhQuickPaysPage() {
  return (
    <EhPage title={TITLE} covers={PERMISSIONS.QUICK_PAYS_MANAGE} bare>
      <QuickPays />
    </EhPage>
  )
}

function QuickPays() {
  const [source] = useState(createSource)
  const [cards] = useState(() => [
    statusCard,
    amountCard(source, { index: 1, label: 'Amount', noun: 'Quick Pay', amountOf }),
  ])
  const [reloadToken, setReloadToken] = useState(0)
  const [invoicing, setInvoicing] = useState(false)
  const [excluding, setExcluding] = useState(null)
  const exclude = useAdminAction()
  const picks = useRowPicks({
    keyOf,
    label: (row) => `${row.employeeName}, ${row.elementName}`,
    blocked: cannotInvoice,
  })
  const create = picks.rows.length === 1 ? 'Create invoice' : `Create ${picks.rows.length} invoices`

  const reset = () => {
    source.reset()
    picks.clear()
  }
  const changed = () => {
    reset()
    setReloadToken((value) => value + 1)
  }
  const confirmExclude = async (reason) => {
    const outcome = await exclude.run(
      () => payablesService.excludeQuickPay(excluding.quickPayId, reason),
      { success: 'Quick Pay excluded.' },
    )
    if (outcome.status === 'ignored') return
    setExcluding(null)
    changed()
  }
  const columns = [
    ...COLUMNS,
    {
      key: 'actions',
      label: 'Action',
      width: 110,
      export: false,
      render: (row) =>
        isOpenQuickPay(row) && (
          <span className="eh-ap-acts">
            <button
              type="button"
              className="zrv-ir-btn"
              onClick={onlyThis(() => setExcluding(row))}
              aria-label={`Exclude ${row.employeeName}, ${row.elementName}`}
            >
              Exclude
            </button>
          </span>
        ),
    },
  ]

  return (
    <>
      <InsightReport
        variant="eh-ap-quickpays"
        title={TITLE}
        subtitle="Quick Pays from Fusion Payroll to reimburse through Payables. Create an invoice, or exclude one with a reason."
        heading="Quick Pays"
        breadcrumb={EH_BREADCRUMB}
        resourceKey="expense-quick-pays"
        list={source.list}
        onRefresh={reset}
        reloadToken={reloadToken}
        empty="No Quick Pays here. Quick Pays arrive from Fusion Payroll every night."
        initial={INITIAL}
        fields={FIELDS}
        columns={columns}
        cards={cards}
        defaultSort={{ key: 'effectiveDate', order: 'desc' }}
        numberOf={(row) => `Quick Pay of ${row.employeeName}`}
        rowKey={keyOf}
        summary={summary}
        rowSelection={picks.rowSelection}
        tableTools={
          picks.rows.length ? (
            <PickBar
              rows={picks.rows}
              amountOf={amountOf}
              icon="send"
              label={create}
              onAct={() => setInvoicing(true)}
              onClear={picks.clear}
            />
          ) : (
            <span className="eh-ap-hint">Choose Quick Pays to create their invoices</span>
          )
        }
      />
      {invoicing && (
        <SendDialog
          rows={picks.rows}
          title={`Create ${plural(picks.rows.length, 'Payables invoice')}?`}
          description={`${fmtMoney(sumSar(picks.rows.map(amountOf)))} in total, numbered QP-<unit>-<year>-<number>. A Quick Pay is invoiced only once.`}
          confirmLabel={create}
          noun="Quick Pay"
          lineOf={(row) => ({
            key: row.quickPayId,
            name: `${row.employeeName} · ${row.elementName}`,
            amount: fmtMoney(row.amountSar),
          })}
          send={(row) => payablesService.invoiceQuickPay(row.quickPayId)}
          onDone={() => {
            setInvoicing(false)
            changed()
          }}
          onClose={() => setInvoicing(false)}
        />
      )}
      {excluding && (
        <ReasonDialog
          title={`Exclude the Quick Pay of ${excluding.employeeName}?`}
          description={`${fmtMoney(excluding.amountSar)}, ${excluding.elementName}. It will not be invoiced through Payables. The reason is kept in the history.`}
          label="Reason"
          confirmLabel="Exclude"
          danger
          action={exclude}
          onConfirm={confirmExclude}
          onClose={() => setExcluding(null)}
        />
      )}
    </>
  )
}
