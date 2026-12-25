import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { localList } from '@/features/hr/employee-services/shared/localList.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { Card, Donut } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { PATHS as WF2_PATHS } from '@/features/workflow-manager-v2/wf2Model.js'
import EhPage from '../components/EhPage.jsx'
import { EhPill } from '../components/EhBits.jsx'
import { ReasonDialog } from '../components/EhDialogs.jsx'
import { EH_BREADCRUMB, fmtDate, fmtMoney, plural } from '../ehFormat.js'
import { parseSar } from '../ehRules.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { approvalsService } from '../services/approvalsService.js'
import { requestActions } from '../services/requestActions.js'
import { useCanOpen } from '../useCanOpen.js'
import ApproveDialog from './approvals/ApproveDialog.jsx'
import {
  FLAG_LABEL,
  VIEWS,
  cannotPick,
  decidesHere,
  isOverdue,
  matchWaiting,
  pathOf,
} from './approvals/approvalsModel.js'
import { PickBar } from './payables/PayablesBits.jsx'
import { amountCard } from './payables/amountCard.jsx'
import { ageCard, onlyThis, personColumn } from './queue/queueColumns.jsx'
import { waitingSince } from './queue/queueModel.js'
import { useRowPicks } from './queue/useRowPicks.js'
import '@/styles/expense-hub-finance.css'

const TITLE = 'Claims to approve'
const INITIAL = Object.freeze({ view: '', flag: '', age: '', search: '' })
const FIELDS = [
  {
    key: 'search',
    label: 'Search',
    type: 'search',
    placeholder: 'Employee, report number, purpose or step',
  },
  {
    key: 'view',
    label: 'Show',
    type: 'select',
    options: VIEWS.map(({ key, label }) => ({ value: key, label })),
  },
  {
    key: 'flag',
    label: 'Flag',
    type: 'select',
    options: Object.entries(FLAG_LABEL).map(([value, label]) => ({ value, label })),
  },
]
const keyOf = (row) => row.taskId
const amountOf = (row) => row.totalSar
const flagsText = (row) => row.flags.map((flag) => FLAG_LABEL[flag] ?? flag)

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
    text: (row) =>
      [row.purpose, row.isAudit && 'Audit', ...flagsText(row)].filter(Boolean).join(' · '),
    render: (row) => (
      <>
        <span className="eh-ap-purpose">{row.purpose}</span>
        {(row.isAudit || row.flags.length > 0) && (
          <span className="eh-ap-pills">
            {row.isAudit && <EhPill>Audit</EhPill>}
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
    sort: 'assignedAt',
    width: 150,
    text: (row) => `${waitingSince(row.assignedAt)}, ${row.levelName}`,
    render: (row) => (
      <>
        <span>{waitingSince(row.assignedAt)}</span>
        <small>{row.levelName}</small>
        {isOverdue(row) && <small className="eh-ap-warn">Was due {fmtDate(row.dueAt)}</small>}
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
]

const createSource = () =>
  localList(() => approvalsService.waiting(), {
    match: matchWaiting,
    searchText: (row) =>
      `${row.claimantName} ${row.reportNumber ?? ''} ${row.purpose} ${row.levelName} ${row.businessUnit}`,
    valueFor: (row, key) =>
      key === 'total' ? parseSar(row.totalSar) : key === 'reportNumber' ? row.reportId : row[key],
  })

const viewCard = {
  key: 'view',
  load: async ({ omit, count }) => {
    const base = omit(['view'])
    const [all, ...parts] = await Promise.all([
      count(base),
      ...VIEWS.map(({ key }) => count({ ...base, view: key })),
    ])
    return { all, parts }
  },
  render: (data, { pick }) => (
    <Card index={0} icon="list-checks" label="Waiting for you" theme="mint">
      <Donut
        total={data?.all}
        all={pick({ view: '' }).onPick}
        unit={data?.all === 1 ? 'claim' : 'claims'}
        unitBelow
        items={VIEWS.map((view, index) => ({
          ...view,
          count: data?.parts[index],
          ...pick({ view: view.key }),
        }))}
      />
    </Card>
  ),
}

export default function EhApprovalsPage() {
  const [params] = useSearchParams()
  // Links in the standalone app's emails: /approvals?report=12 opened that claim.
  const linked = Number(params.get('report'))
  if (Number.isSafeInteger(linked) && linked > 0)
    return <Navigate to={EH_PATHS.report(linked)} replace />
  return (
    <EhPage title={TITLE} bare>
      <ClaimsToApprove />
    </EhPage>
  )
}

function ClaimsToApprove() {
  const navigate = useNavigate()
  const canOpen = useCanOpen()
  // Deciding needs the same permission as My approvals.
  const canDecide = canOpen(WF2_PATHS.worklist)
  const [source] = useState(createSource)
  const [cards] = useState(() => [
    viewCard,
    ageCard,
    amountCard(source, { index: 2, label: 'Claimed', noun: 'claim', amountOf }),
  ])
  const [reloadToken, setReloadToken] = useState(0)
  const [approving, setApproving] = useState(null)
  const [rejecting, setRejecting] = useState(null)
  const rejection = useAdminAction()
  const picks = useRowPicks({ keyOf, label: (row) => row.reportNumber, blocked: cannotPick })

  const reset = () => {
    source.reset()
    picks.clear()
  }
  const changed = () => {
    reset()
    setReloadToken((value) => value + 1)
  }
  const reject = async (reason) => {
    const outcome = await rejection.run(() => requestActions.decide(rejecting, 'REJECT', reason), {
      success: `${rejecting.reportNumber} rejected. The claimant has been told.`,
    })
    // The dialog stays open only when its own field is what is missing.
    if (outcome.status === 'ignored' || outcome.error?.code === 'COMMENT_REQUIRED') return
    setRejecting(null)
    changed()
  }

  const actions = {
    key: 'actions',
    label: 'Decision',
    width: 190,
    export: false,
    render: (row) => (
      <span className="eh-ap-acts">
        {canDecide && decidesHere(row) ? (
          <>
            <button
              type="button"
              className="zrv-ir-btn zrv-ir-btn--primary"
              onClick={onlyThis(() => setApproving([row]))}
              aria-label={`Approve ${row.reportNumber}`}
            >
              Approve
            </button>
            <button
              type="button"
              className="zrv-ir-btn zrv-ir-btn--danger"
              onClick={onlyThis(() => setRejecting(row))}
              aria-label={`Reject ${row.reportNumber}`}
            >
              Reject
            </button>
          </>
        ) : (
          <Link
            className={`zrv-ir-btn${row.isAudit ? ' zrv-ir-btn--primary' : ''}`}
            to={pathOf(row, canOpen)}
            onClick={(event) => event.stopPropagation()}
            aria-label={`${row.isAudit ? 'Audit' : 'Open'} ${row.reportNumber}`}
          >
            {row.isAudit ? 'Audit' : 'Open'}
          </Link>
        )}
      </span>
    ),
  }

  return (
    <>
      <InsightReport
        variant="eh-ap-approvals"
        title={TITLE}
        subtitle={
          canDecide
            ? 'Expense claims waiting for your decision. Open a claim to see its receipts and history, or decide here.'
            : 'Expense claims waiting for your decision. You need access to My approvals to decide. Ask your administrator for it.'
        }
        heading="Waiting for you"
        breadcrumb={EH_BREADCRUMB}
        resourceKey="expense-approvals"
        list={source.list}
        onRefresh={reset}
        reloadToken={reloadToken}
        empty="No expense claim is waiting for your decision. Claims appear here when it is your turn."
        initial={INITIAL}
        fields={FIELDS}
        columns={[...COLUMNS, actions]}
        cards={cards}
        defaultSort={{ key: 'assignedAt', order: 'asc' }}
        numberOf={(row) => row.reportNumber}
        rowKey={keyOf}
        onOpenRow={(row) => navigate(pathOf(row, canOpen))}
        rowSelection={canDecide ? picks.rowSelection : null}
        headerLink={
          canDecide
            ? {
                to: WF2_PATHS.worklist,
                label: 'My approvals',
                icon: 'clipboard-check',
                title: 'Every other request waiting for you',
              }
            : null
        }
        tableTools={
          !canDecide ? null : picks.rows.length ? (
            <PickBar
              rows={picks.rows}
              amountOf={amountOf}
              icon="check"
              label="Approve selected"
              onAct={() => setApproving(picks.rows)}
              onClear={picks.clear}
            />
          ) : (
            <span className="eh-ap-hint">
              Choose claims without a flag to approve them together
            </span>
          )
        }
      />
      {approving && (
        <ApproveDialog
          rows={approving}
          onDone={() => {
            setApproving(null)
            changed()
          }}
          onClose={() => setApproving(null)}
        />
      )}
      {rejecting && (
        <ReasonDialog
          title={`Reject ${rejecting.reportNumber}?`}
          description={`${rejecting.claimantName}, ${fmtMoney(rejecting.totalSar)}. The claimant sees your reason and can correct the claim and submit it again.`}
          label="Reason"
          confirmLabel="Reject"
          danger
          action={rejection}
          onConfirm={reject}
          onClose={() => setRejecting(null)}
        />
      )}
    </>
  )
}
