import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { localList } from '@/features/hr/employee-services/shared/localList.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { Card, Twin } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import EhPage from '../components/EhPage.jsx'
import { EhPill } from '../components/EhBits.jsx'
import ReportRecord from '../components/ReportRecord.jsx'
import { EH_BREADCRUMB, fmtDate, fmtDateTime, fmtMoney, plural } from '../ehFormat.js'
import { PAYABLES_QUEUES, parseSar, sumSar } from '../ehRules.js'
import { payablesService } from '../services/payablesService.js'
import { onlyThis, personColumn } from './approvals/queueColumns.jsx'
import ReportLinkDrawer from './approvals/ReportLinkDrawer.jsx'
import { useRowPicks } from './approvals/useRowPicks.js'
import { webLink } from './dev/devModel.js'
import { FusionProblem, PickBar } from './payables/PayablesBits.jsx'
import { amountCard } from './payables/amountCard.jsx'
import SendDialog from './payables/SendDialog.jsx'
import {
  NO_PAYEE,
  QUEUES,
  cannotSend,
  fusionStatusLabel,
  matchPayable,
} from './payables/payablesModel.js'
import { useUrlQueue } from './payables/useUrlQueue.js'
import '@/styles/expense-hub-approvals.css'

const TITLE = 'Payables'
const FIELDS = [
  {
    key: 'search',
    label: 'Search',
    type: 'search',
    placeholder: 'Employee, report, purpose or invoice number',
  },
]
const EMPTY = Object.freeze({
  READY: 'Nothing ready to send. Fully approved reports appear here.',
  INVOICED:
    'No invoices waiting in Oracle Fusion. Reports you send appear here until they are paid.',
  PAID: 'No payments in the last 90 days.',
  ERROR: 'No errors. Reports Oracle Fusion refuses appear here with its message.',
})

const REPORT = {
  key: 'reportNumber',
  label: 'Report',
  sort: 'reportNumber',
  width: 160,
  render: (row) => row.reportNumber,
}
const PURPOSE = {
  key: 'position',
  label: 'Business purpose',
  sort: 'purpose',
  text: (row) =>
    [row.purpose, row.status === 'READY_FOR_PAYMENT' && !row.payeeReady && NO_PAYEE, row.syncError]
      .filter(Boolean)
      .join(' · '),
  render: (row) => (
    <>
      <span className="eh-ap-purpose">{row.purpose}</span>
      {row.status === 'READY_FOR_PAYMENT' && !row.payeeReady && (
        <span className="eh-ap-pills">
          <EhPill tone="warn">{NO_PAYEE}</EhPill>
        </span>
      )}
      {row.syncError && <FusionProblem>{row.syncError}</FusionProblem>}
    </>
  ),
}
const APPROVED = {
  key: 'approvedAt',
  label: 'Approved',
  sort: 'approvedAt',
  width: 120,
  render: (row) => fmtDate(row.approvedAt),
}
const INVOICE = {
  key: 'invoice',
  label: 'Fusion invoice',
  sort: 'fusionInvoiceNum',
  text: (row) =>
    [row.fusionInvoiceNum, fusionStatusLabel(row.fusionStatus)].filter(Boolean).join(' · '),
  // A report that went back to "ready" keeps the number of its cancelled invoice.
  render: (row) =>
    row.fusionInvoiceNum && row.status !== 'READY_FOR_PAYMENT' ? (
      <>
        <b>{row.fusionInvoiceNum}</b>
        {row.fusionStatus && (
          <EhPill tone={row.status === 'PAID' ? 'ok' : undefined}>
            {fusionStatusLabel(row.fusionStatus)}
          </EhPill>
        )}
      </>
    ) : (
      'Not sent'
    ),
}
const PAYMENT = {
  key: 'payment',
  label: 'Payment',
  sort: 'paidAt',
  text: (row) =>
    [row.paymentRef, row.paidAt && fmtDateTime(row.paidAt)].filter(Boolean).join(' · '),
  render: (row) => (
    <>
      <b>{row.paymentRef}</b>
      <small>{fmtDateTime(row.paidAt)}</small>
    </>
  ),
}
const AMOUNT = {
  key: 'total',
  label: 'Net payable',
  sort: 'total',
  width: 140,
  align: 'end',
  text: (row) => fmtMoney(row.netPayableSar),
  render: (row) => <b>{fmtMoney(row.netPayableSar)}</b>,
}
const COLUMNS = Object.freeze({
  READY: [REPORT, personColumn, PURPOSE, APPROVED, AMOUNT],
  INVOICED: [REPORT, personColumn, PURPOSE, APPROVED, INVOICE, AMOUNT],
  PAID: [REPORT, personColumn, PURPOSE, INVOICE, PAYMENT, AMOUNT],
  ERROR: [REPORT, personColumn, PURPOSE, INVOICE, AMOUNT],
})

const keyOf = (row) => row.reportId
const netOf = (row) => row.netPayableSar

const createSource = (onMeta) =>
  localList(
    () =>
      payablesService.payables().then(({ items, ...meta }) => {
        onMeta(meta)
        return { items }
      }),
    {
      match: matchPayable,
      searchText: (row) =>
        `${row.claimantName} ${row.reportNumber} ${row.purpose} ${row.businessUnit} ${row.fusionInvoiceNum ?? ''} ${row.paymentRef ?? ''}`,
      valueFor: (row, key) =>
        key === 'total'
          ? parseSar(row.netPayableSar)
          : key === 'reportNumber'
            ? row.reportId
            : row[key],
    },
  )

export default function EhPayablesPage() {
  return (
    <EhPage title={TITLE} bare>
      <Payables />
    </EhPage>
  )
}

function Payables() {
  const { queue, entry, choose } = useUrlQueue()
  const [meta, setMeta] = useState(null)
  const [source] = useState(() => createSource(setMeta))
  const [reloadToken, setReloadToken] = useState(0)
  const [sending, setSending] = useState(null)
  const refresh = useAdminAction()
  const picks = useRowPicks({ keyOf, label: (row) => row.reportNumber, blocked: cannotSend })
  const simulated = meta?.fusionMode === 'mock'
  const pod = webLink(meta?.fusionPodUrl)

  const reset = () => {
    source.reset()
    picks.clear()
  }
  const changed = () => {
    reset()
    setReloadToken((value) => value + 1)
  }
  const refreshStatus = async () => {
    const outcome = await refresh.run(() => payablesService.refreshStatus(), {
      success: (run) =>
        run.status === 'OK'
          ? `Status read from Oracle Fusion: ${plural(run.rowsChanged ?? 0, 'change')}.`
          : {
              kind: 'error',
              title: 'Status not updated',
              message:
                run.errorText ?? 'The status update failed. See Expense integrations for details.',
            },
    })
    if (outcome.status === 'success') changed()
  }
  const pickQueue = (key, pick) => ({
    active: pick.active,
    onPick: () => {
      pick.onPick()
      picks.clear()
      choose(key)
    },
  })

  const cards = [
    {
      key: 'queue',
      load: ({ omit, count }) => {
        const base = omit(['queue'])
        return Promise.all(PAYABLES_QUEUES.map((key) => count({ ...base, queue: key })))
      },
      render: (data, { pick }) => (
        <Card index={0} icon="list-checks" label="Queue" theme="mint" className="eh-ap-queues">
          <Twin
            items={PAYABLES_QUEUES.map((key, index) => ({
              ...QUEUES[key],
              key,
              count: data?.[index],
              ...pickQueue(key, pick({ queue: key })),
            }))}
          />
        </Card>
      ),
    },
    amountCard(source, {
      index: 1,
      label: `${QUEUES[queue].label}, net payable`,
      noun: 'report',
      amountOf: netOf,
    }),
  ]
  const columns =
    queue === 'ERROR'
      ? [
          ...COLUMNS.ERROR,
          {
            key: 'actions',
            label: 'Action',
            width: 110,
            export: false,
            render: (row) =>
              row.status === 'READY_FOR_PAYMENT' && (
                <span className="eh-ap-acts">
                  <button
                    type="button"
                    className="zrv-ir-btn zrv-ir-btn--primary"
                    disabled={!row.payeeReady}
                    title={row.payeeReady ? undefined : NO_PAYEE}
                    onClick={onlyThis(() => setSending({ retry: true, rows: [row] }))}
                    aria-label={`Send ${row.reportNumber} again`}
                  >
                    Retry
                  </button>
                </span>
              ),
          },
        ]
      : COLUMNS[queue]

  return (
    <>
      <InsightReport
        key={entry}
        variant="eh-ap-payables"
        title={TITLE}
        subtitle="Send approved reports to Oracle Fusion Payables as invoices and follow them until they are paid. The payment itself runs in Fusion."
        heading={QUEUES[queue].label}
        breadcrumb={EH_BREADCRUMB}
        resourceKey="expense-payables"
        list={source.list}
        onRefresh={reset}
        reloadToken={reloadToken}
        empty={EMPTY[queue]}
        initial={{ queue, search: '' }}
        required={['queue']}
        fields={FIELDS}
        columns={columns}
        cards={cards}
        defaultSort={{ key: 'approvedAt', order: 'asc' }}
        numberOf={(row) => row.reportNumber}
        rowKey={keyOf}
        rowSelection={queue === 'READY' ? picks.rowSelection : null}
        tools={
          <>
            {pod && (
              <a className="zrv-ir-btn" href={pod} target="_blank" rel="noreferrer">
                <OrvexaIcon name="external-link" size={16} />
                Open Oracle Fusion
              </a>
            )}
            <button
              type="button"
              className="zrv-ir-btn"
              disabled={refresh.pending}
              onClick={refreshStatus}
            >
              <OrvexaIcon name="cloud-download" size={16} />
              {refresh.pending ? 'Reading status…' : 'Refresh status'}
            </button>
          </>
        }
        tableTools={
          queue !== 'READY' ? null : picks.rows.length ? (
            <PickBar
              rows={picks.rows}
              amountOf={netOf}
              icon="send"
              label="Send to Payables"
              onAct={() => setSending({ rows: picks.rows })}
              onClear={picks.clear}
            />
          ) : (
            <span className="eh-ap-hint">Choose reports to send them to Payables</span>
          )
        }
        renderDetail={(row, { onChanged }) => (
          <ReportRecord
            key={row.reportId}
            reportId={row.reportId}
            layout="drawer"
            onChanged={() => onChanged({})}
          />
        )}
      />
      <ReportLinkDrawer onChanged={changed} />
      {sending && (
        <SendDialog
          rows={sending.rows}
          title={
            sending.retry
              ? `Send ${sending.rows[0].reportNumber} again?`
              : `Send ${plural(sending.rows.length, 'report')} to Payables?`
          }
          description={`${fmtMoney(sumSar(sending.rows.map(netOf)))} in total. Each report becomes one Oracle Fusion invoice with the report's number. Sending again never creates a second one.${
            simulated ? ' This server uses the Fusion simulator: no real invoice is created.' : ''
          }`}
          confirmLabel="Send to Payables"
          noun="report"
          lineOf={(row) => ({
            key: row.reportId,
            name: `${row.reportNumber} · ${row.claimantName}`,
            amount: fmtMoney(row.netPayableSar),
          })}
          send={(row) =>
            sending.retry ? payablesService.retry(row.reportId) : payablesService.send(row.reportId)
          }
          onDone={() => {
            setSending(null)
            changed()
          }}
          onClose={() => setSending(null)}
        />
      )}
    </>
  )
}
