import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { localList } from '@/features/hr/employee-services/shared/localList.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { Card, Donut } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import EhPage from '../../components/EhPage.jsx'
import { EhPill } from '../../components/EhBits.jsx'
import { EH_BREADCRUMB, REPORT_STATUS_LABEL, fmtDate, fmtMoney, plural } from '../../ehFormat.js'
import { PERMISSIONS } from '../../ehRules.js'
import { EH_PATHS } from '../../expenseHubPaths.js'
import { devService } from '../../services/devService.js'
import { QUICK_PAY_STATUS } from '../payables/payablesModel.js'
import { onlyThis } from '../approvals/queueColumns.jsx'
import { INVOICE_STATES, allowedActions, invoiceState, webLink } from './devModel.js'
import '@/styles/expense-hub-approvals.css'

const TITLE = 'Fusion simulator'
const NEEDS = [PERMISSIONS.PAYABLES_MANAGE, PERMISSIONS.INTEGRATIONS_RUN]
const INITIAL = Object.freeze({ state: '', search: '' })
const FIELDS = [
  { key: 'search', label: 'Search', type: 'search', placeholder: 'Invoice, supplier or unit' },
]
const ACTIONS = Object.freeze({
  validate: { label: 'Validate', done: 'Invoice validated.' },
  pay: { label: 'Pay', done: 'Invoice paid.', look: 'zrv-ir-btn--primary' },
  cancel: { label: 'Cancel', done: 'Invoice cancelled.', look: 'zrv-ir-btn--danger' },
  void: { label: 'Void payment', done: 'Payment voided.', look: 'zrv-ir-btn--danger' },
})
const refText = ({ kind, status }) =>
  kind === 'REPORT'
    ? `Expense report · ${REPORT_STATUS_LABEL[status] ?? status}`
    : `Quick Pay · ${QUICK_PAY_STATUS[status]?.label ?? status}`
const paymentText = (payment) =>
  `${payment.paymentNumber} · ${fmtDate(payment.paymentDate)} · ${payment.status}`

const COLUMNS = [
  {
    key: 'invoiceNumber',
    label: 'Invoice',
    sort: 'invoiceNumber',
    width: 180,
    render: (row) => row.invoiceNumber,
    sub: (row) => `ID ${row.invoiceId} · ${fmtDate(row.invoiceDate)}`,
    subLabel: 'ID and date',
  },
  {
    key: 'name',
    label: 'Supplier',
    sort: 'supplier',
    text: (row) => `${row.supplier} · ${row.supplierNumber} · ${row.businessUnit}`,
    render: (row) => (
      <>
        <b>{row.supplier}</b>
        <small>
          {row.supplierNumber} · {row.businessUnit}
        </small>
        <small>
          {plural(row.lines, 'line')} · {plural(row.attachments, 'attachment')}
        </small>
      </>
    ),
  },
  {
    key: 'ref',
    label: 'In Expense Hub',
    text: (row) => (row.ref ? refText(row.ref) : ''),
    render: (row) =>
      row.ref ? (
        <Link
          className="eh-ap-link"
          to={row.ref.kind === 'REPORT' ? EH_PATHS.report(row.ref.id) : EH_PATHS.quickPays}
          onClick={(event) => event.stopPropagation()}
        >
          {refText(row.ref)}
        </Link>
      ) : (
        'No match'
      ),
  },
  {
    key: 'state',
    label: 'Status',
    text: (row) =>
      [row.canceled && 'Cancelled', row.validationStatus, row.paidStatus]
        .filter(Boolean)
        .join(' · '),
    render: (row) => (
      <>
        <span className="eh-ap-pills">
          {row.canceled && <EhPill tone="bad">Cancelled</EhPill>}
          <EhPill tone={!row.canceled && row.validationStatus === 'Validated' ? 'ok' : undefined}>
            {row.validationStatus}
          </EhPill>
          <EhPill tone={row.paidStatus === 'Paid' ? 'ok' : undefined}>{row.paidStatus}</EhPill>
        </span>
        {row.payments.map((payment) => (
          <small key={payment.paymentNumber}>Payment {paymentText(payment)}</small>
        ))}
      </>
    ),
  },
  {
    key: 'total',
    label: 'Amount',
    sort: 'amount',
    width: 130,
    align: 'end',
    text: (row) => fmtMoney(row.amount),
    render: (row) => <b>{fmtMoney(row.amount)}</b>,
  },
]

const createSource = (onState) =>
  localList(
    () =>
      devService.fusion().then(({ invoices, ...state }) => {
        onState(state)
        return { items: invoices }
      }),
    {
      match: (row, query) => !query.state || invoiceState(row) === query.state,
      searchText: (row) =>
        `${row.invoiceNumber} ${row.supplier} ${row.supplierNumber} ${row.businessUnit}`,
      valueFor: (row, key) => (key === 'amount' ? Number(row.amount) : row[key]),
    },
  )

const statesCard = {
  key: 'states',
  load: async ({ omit, count }) => {
    const base = omit(['state'])
    const [all, ...parts] = await Promise.all([
      count(base),
      ...Object.keys(INVOICE_STATES).map((state) => count({ ...base, state })),
    ])
    return { all, parts }
  },
  render: (data, { pick }) => (
    <Card index={0} icon="server-cog" label="Invoices" theme="mint">
      <Donut
        total={data?.all}
        all={pick({ state: '' }).onPick}
        unit="invoices"
        unitBelow
        items={Object.entries(INVOICE_STATES).map(([key, state], index) => ({
          ...state,
          key,
          count: data?.parts[index],
          ...pick({ state: key }),
        }))}
      />
    </Card>
  ),
}

const summary = (row) => ({
  heading: row.supplier,
  meta: `${row.supplierNumber} · ${row.businessUnit}`,
  facts: [
    ['Invoice', row.invoiceNumber],
    ['Invoice date', fmtDate(row.invoiceDate)],
    ['Amount', fmtMoney(row.amount)],
    [
      'Status',
      [row.canceled && 'Cancelled', row.validationStatus, row.paidStatus]
        .filter(Boolean)
        .join(' · '),
    ],
    ['Lines', String(row.lines)],
    ['Attachments', String(row.attachments)],
    ['Payments', row.payments.map(paymentText).join(', ')],
    ['In Expense Hub', row.ref && refText(row.ref)],
  ],
})

export default function EhFusionPage() {
  return (
    <EhPage title={TITLE} access="devTools" needs={NEEDS} bare>
      <Simulator />
    </EhPage>
  )
}

function Simulator() {
  const [state, setState] = useState(null)
  const [source] = useState(() => createSource(setState))
  const [reloadToken, setReloadToken] = useState(0)
  const action = useAdminAction()
  const pod = webLink(state?.fusionPodUrl)
  const armed = state?.pendingFailures[0]

  const run = async (operation, success) => {
    const outcome = await action.run(operation, { success })
    if (outcome.status === 'ignored') return
    source.reset()
    setReloadToken((value) => value + 1)
  }
  const cards = [
    statesCard,
    {
      key: 'auto',
      load: async () => null,
      render: () => (
        <Card index={1} icon="skip-forward" label="Move on by itself" theme="primary">
          <label className="eh-switch eh-ap-switch">
            <input
              type="checkbox"
              role="switch"
              checked={state?.autoAdvance ?? false}
              disabled={!state || action.pending}
              onChange={(event) => {
                const enabled = event.target.checked
                run(
                  () => devService.setAutoAdvance(enabled),
                  enabled ? 'Invoices now move on by themselves.' : 'Invoices wait for you again.',
                )
              }}
            />
            <span>
              Advance on every status refresh
              <small>Each refresh moves an open invoice one step: validated, then paid.</small>
            </span>
          </label>
        </Card>
      ),
    },
    {
      key: 'fail',
      load: async () => null,
      render: () => (
        <Card index={2} icon="triangle-alert" label="Fail the next send" theme="amber">
          <p className="zrv-ir-ov__foot">
            {armed
              ? `Set: the next send gets HTTP ${armed.httpStatus ?? 'network error'}.`
              : 'Fusion answers the next new invoice with HTTP 400, to try the Errors queue.'}
          </p>
          <button
            type="button"
            className="zrv-ir-btn eh-start"
            disabled={!state || action.pending}
            onClick={() =>
              run(() => devService.failNextSend(400), 'The next send will fail with HTTP 400.')
            }
          >
            Fail with 400
          </button>
        </Card>
      ),
    },
  ]
  const columns = [
    ...COLUMNS,
    {
      key: 'actions',
      label: 'Do as Fusion',
      width: 230,
      export: false,
      render: (row) => (
        <span className="eh-ap-acts">
          {allowedActions(row).map((name) => (
            <button
              key={name}
              type="button"
              className={`zrv-ir-btn ${ACTIONS[name].look ?? ''}`.trim()}
              disabled={action.pending}
              onClick={onlyThis(() =>
                run(() => devService.actOnInvoice(row.invoiceId, name), ACTIONS[name].done),
              )}
              aria-label={`${ACTIONS[name].label} ${row.invoiceNumber}`}
            >
              {ACTIONS[name].label}
            </button>
          ))}
        </span>
      ),
    },
  ]

  return (
    <InsightReport
      variant="eh-ap-fusion"
      title={TITLE}
      subtitle="For testing only. Do what Oracle Fusion Payables would do to the invoices Expense Hub created. Every action also refreshes their status."
      heading="Simulated Payables invoices"
      breadcrumb={EH_BREADCRUMB}
      resourceKey="expense-fusion-simulator"
      list={source.list}
      onRefresh={source.reset}
      reloadToken={reloadToken}
      empty="No invoices in simulated Fusion yet. Send a report from Payables, or create a Quick Pay invoice."
      initial={INITIAL}
      fields={FIELDS}
      columns={columns}
      cards={cards}
      defaultSort={{ key: 'invoiceNumber', order: 'desc' }}
      numberOf={(row) => row.invoiceNumber}
      rowKey={(row) => row.invoiceId}
      summary={summary}
      tools={
        pod && (
          <a className="zrv-ir-btn" href={pod} target="_blank" rel="noreferrer">
            <OrvexaIcon name="external-link" size={16} />
            Open Oracle Fusion
          </a>
        )
      }
    />
  )
}
