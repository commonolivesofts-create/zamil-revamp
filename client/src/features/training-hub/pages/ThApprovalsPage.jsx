import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Dialog, Feedback } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import usePermissions from '@/features/access/usePermissions.js'
import { initials } from '@/features/hr/recruitment/shared/hrFormat.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import {
  Card,
  Donut,
  Hint,
  Twin,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { DetailSection } from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { localList } from '@/features/hr/employee-services/shared/localList.js'
import ThPage from '../components/ThPage.jsx'
import { useTrainingHub } from '../TrainingHubContext.js'
import { SESSION_TYPE_LABEL, TH_BREADCRUMB, fmtDateY, fmtRange, fmtSar } from '../thFormat.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { trainingHubService } from '../trainingHubService.js'
import DelegationPanel from './delivery/DelegationPanel.jsx'
import {
  ApprovalTimeline,
  DecisionPanel,
  RequestPill,
  RequestSections,
} from './requester/RequesterBits.jsx'
import {
  MAX_BULK_APPROVE,
  WF2_WORKLIST,
  currentStep,
  requestStatusText,
} from './requester/requesterShared.js'

// New training requests are approved in Workflow Manager V2 (My approvals). This report holds
// the in-flight requests still on the Training Hub's own approval chain until they finish.
const TITLE = 'Training approvals'
const OVERDUE_DAYS = 2
const VIEWS = Object.freeze({
  waiting: { label: 'Waiting for you', icon: 'hourglass', tone: 'amber' },
  decided: { label: 'Recently decided', icon: 'circle-check', tone: 'mint' },
})
const AGES = Object.freeze([
  { key: 'today', label: 'Received today', tone: 'ok' },
  { key: 'recent', label: '1 day', tone: 'progress' },
  { key: 'overdue', label: `${OVERDUE_DAYS}+ days`, tone: 'bad' },
])
const ageOf = (row) =>
  !row.waitingDays ? 'today' : row.waitingDays < OVERDUE_DAYS ? 'recent' : 'overdue'
const INITIAL = Object.freeze({ view: 'waiting', age: '', cost: '', sessionType: '', search: '' })
const FIELDS = [
  {
    key: 'search',
    label: 'Search',
    type: 'search',
    placeholder: 'Request no., employee, session or skill',
  },
  {
    key: 'sessionType',
    label: 'Training type',
    type: 'select',
    options: Object.entries(SESSION_TYPE_LABEL).map(([value, label]) => ({ value, label })),
  },
  {
    key: 'cost',
    label: 'Cost',
    type: 'select',
    options: [
      { value: 'free', label: 'No cost' },
      { value: 'paid', label: 'Paid' },
    ],
  },
]
const keyOf = (row) => `${row.view}-${row.id}`
const isPaid = (row) => Boolean(Number(row.session.costSar))

const stepText = (row) => {
  const step = currentStep(row)
  if (!step) return ['—', '']
  return [
    `Step ${step.stepNo} of ${row.steps.length} · ${step.label}`,
    step.delegatedFromName ? `On behalf of ${step.delegatedFromName}` : '',
  ]
}
const waitingText = (row) =>
  row.view !== 'waiting'
    ? requestStatusText(row.status)
    : row.waitingDays
      ? `${row.waitingDays} day${row.waitingDays === 1 ? '' : 's'} waiting`
      : 'Received today'

const COLUMNS = [
  {
    key: 'requestNo',
    label: 'Request no.',
    sort: 'requestNo',
    render: (row) => row.requestNo,
    sub: (row) => fmtDateY(row.createdAt),
    subLabel: 'Requested on',
  },
  {
    key: 'employee',
    label: 'Employee',
    sort: 'personName',
    text: (row) => row.personName,
    render: (row) => (
      <>
        <b>{row.personName}</b>
        <small>{row.positionName || 'Position not listed'}</small>
      </>
    ),
  },
  {
    key: 'session',
    label: 'Training session',
    sort: 'title',
    text: (row) => row.session.title,
    render: (row) => (
      <>
        <b>{row.session.title}</b>
        <small>{fmtRange(row.session.startDate, row.session.endDate)}</small>
      </>
    ),
  },
  { key: 'cost', label: 'Cost', sort: 'cost', render: (row) => fmtSar(row.session.costSar) },
  {
    key: 'pendingAt',
    label: 'Step',
    text: (row) => stepText(row).filter(Boolean).join(' · '),
    render: (row) => {
      const [step, behalf] = stepText(row)
      return (
        <>
          <b>{step}</b>
          {behalf && <small>{behalf}</small>}
        </>
      )
    },
  },
  {
    key: 'waiting',
    label: 'Waiting',
    sort: 'waitingDays',
    text: waitingText,
    render: (row) =>
      row.view === 'waiting' ? (
        <span className={ageOf(row) === 'overdue' ? 'th-rq-overdue' : undefined}>
          {waitingText(row)}
        </span>
      ) : (
        <RequestPill status={row.status} />
      ),
  },
]

// GET /approvals answers { waiting, decided } at once; both lists become one local list whose
// rows carry their `view`, so the report filters, sorts and counts them here.
const createSource = () =>
  localList(
    () =>
      trainingHubService.approvals().then(({ waiting = [], decided = [] } = {}) => ({
        items: [
          ...waiting.map((row) => ({ ...row, view: 'waiting' })),
          ...decided.map((row) => ({ ...row, view: 'decided' })),
        ],
      })),
    {
      match: (row, query) =>
        (!query.view || row.view === query.view) &&
        (!query.age || (row.view === 'waiting' && ageOf(row) === query.age)) &&
        (!query.cost || (query.cost === 'paid') === isPaid(row)) &&
        (!query.sessionType || row.session.sessionType === query.sessionType),
      searchText: (row) =>
        `${row.requestNo} ${row.personName} ${row.session.title} ${row.session.skillName ?? ''}`,
      valueFor: (row, key) => {
        if (key === 'requestNo') return row.id
        if (key === 'title') return row.session.title
        if (key === 'cost') return Number(row.session.costSar) || 0
        return row[key]
      },
    },
  )

const CARDS = [
  {
    key: 'view',
    load: ({ omit, count }) => {
      const base = omit(['view', 'age'])
      return Promise.all(Object.keys(VIEWS).map((view) => count({ ...base, view })))
    },
    render: (data, { pick }) => (
      <Card index={0} icon="inbox" label="Your queue" theme="mint">
        <Twin
          items={Object.entries(VIEWS).map(([view, item], index) => ({
            key: view,
            label: item.label,
            icon: item.icon,
            tone: item.tone,
            count: data?.[index],
            ...pick({ view, age: '' }),
          }))}
        />
      </Card>
    ),
  },
  {
    key: 'age',
    load: async ({ omit, count }) => {
      const base = { ...omit(['view', 'age']), view: 'waiting' }
      const [all, ...parts] = await Promise.all([
        count(base),
        ...AGES.map((age) => count({ ...base, age: age.key })),
      ])
      return { all, parts }
    },
    render: (data, { pick }) => (
      <Card
        index={1}
        icon="clock"
        label="Waiting time"
        theme="amber"
        aside={<Hint>{data?.parts[2] ? `${data.parts[2]} overdue` : null}</Hint>}
      >
        <Donut
          total={data?.all}
          all={pick({ view: 'waiting', age: '' }).onPick}
          unit="waiting"
          unitBelow
          items={AGES.map((age, index) => ({
            key: age.key,
            label: age.label,
            tone: age.tone,
            count: data?.parts[index],
            ...pick({ view: 'waiting', age: age.key }),
          }))}
        />
      </Card>
    ),
  },
  {
    key: 'cost',
    load: ({ omit, count }) => {
      const base = omit(['cost'])
      return Promise.all(['free', 'paid'].map((cost) => count({ ...base, cost })))
    },
    render: (data, { pick }) => (
      <Card
        index={2}
        icon="banknote"
        label="Cost"
        theme="primary"
        aside={<Hint>No-cost requests can be approved together</Hint>}
      >
        <Twin
          items={[
            { key: 'free', label: 'No cost', icon: 'badge-check', tone: 'mint' },
            { key: 'paid', label: 'Paid', icon: 'banknote', tone: 'amber' },
          ].map((item, index) => ({ ...item, count: data?.[index], ...pick({ cost: item.key }) }))}
        />
      </Card>
    ),
  },
]

export default function ThApprovalsPage() {
  return (
    <ThPage title={TITLE} bare>
      <ApprovalsReport />
    </ThPage>
  )
}

function ApprovalsReport() {
  const { me, reloadMe } = useTrainingHub()
  const { can } = usePermissions()
  const [source] = useState(createSource)
  const [reloadToken, setReloadToken] = useState(0)
  const [selected, setSelected] = useState(() => [])
  const [delegating, setDelegating] = useState(false)
  const bulk = useAdminAction()

  const changed = () => {
    source.reset()
    setReloadToken((value) => value + 1)
    reloadMe()
  }
  const toggle = (row) =>
    setSelected((current) =>
      current.includes(keyOf(row))
        ? current.filter((key) => key !== keyOf(row))
        : [...current, keyOf(row)],
    )
  const blocked = (row) =>
    row.view !== 'waiting'
      ? 'Already decided'
      : isPaid(row)
        ? 'Paid sessions are approved one by one'
        : null
  const toggleAll = (rows, on) =>
    setSelected((current) => {
      const keys = rows.filter((row) => !blocked(row)).map(keyOf)
      // Blocked rows keep the header box unchecked: a second click clears the page instead.
      const allOn = keys.every((key) => current.includes(key))
      return on && !allOn
        ? [...new Set([...current, ...keys])]
        : current.filter((key) => !keys.includes(key))
    })
  const approveSelected = async () => {
    const ids = selected
      .filter((key) => key.startsWith('waiting-'))
      .map((key) => Number(key.slice('waiting-'.length)))
      .slice(0, MAX_BULK_APPROVE)
    const outcome = await bulk.run(() => trainingHubService.bulkApprove(ids), {
      success: (result) =>
        `${result.approved} approved${
          result.skipped?.length
            ? ` · ${result.skipped.length} skipped (${result.skipped[0].reason})`
            : ''
        }.`,
    })
    if (outcome.status === 'success') {
      setSelected([])
      changed()
    }
  }

  return (
    <>
      <InsightReport
        variant="th-approvals"
        title={TITLE}
        subtitle={
          me.delegatedTo
            ? `Your approvals are delegated to ${me.delegatedTo.name} until ${fmtDateY(me.delegatedTo.until)}. New requests are approved in Workflow Manager V2.`
            : 'Training requests still on the Training Hub approval chain. New requests are approved in Workflow Manager V2.'
        }
        heading="Approval queue"
        breadcrumb={TH_BREADCRUMB}
        resourceKey="th-approvals"
        list={source.list}
        onRefresh={source.reset}
        reloadToken={reloadToken}
        openLabel="Open request"
        empty="Nothing here. Requests waiting for your decision on the Training Hub chain appear here; new requests arrive in Workflow Manager V2."
        initial={INITIAL}
        required={['view']}
        fields={FIELDS}
        columns={COLUMNS}
        cards={CARDS}
        defaultSort={{ key: 'waitingDays', order: 'desc' }}
        numberOf={(row) => row.requestNo}
        rowKey={keyOf}
        pathOf={(row) => TH_PATHS.request(row.id)}
        headerLink={{
          to: WF2_WORKLIST,
          label: 'My approvals (Workflow Manager)',
          icon: 'workflow',
          title: 'New training requests are approved in Workflow Manager V2',
        }}
        tools={
          <button type="button" className="zrv-ir-btn" onClick={() => setDelegating(true)}>
            <OrvexaIcon name="repeat-2" size={16} />
            Delegate
          </button>
        }
        highlight={<ApprovalNotes me={me} />}
        highlightLabel="How approvals work"
        rowSelection={{
          selectedKeys: selected,
          onToggle: toggle,
          onToggleAll: toggleAll,
          label: (row) => row.requestNo,
          disabled: blocked,
        }}
        tableTools={
          selected.length > 0 ? (
            <div className="th-rq-bulk" role="group" aria-label="Selected requests">
              <span>{selected.length} selected</span>
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary"
                disabled={bulk.pending}
                onClick={approveSelected}
              >
                <OrvexaIcon name="check" size={15} />
                {bulk.pending ? 'Approving…' : 'Approve selected'}
              </button>
              <button
                type="button"
                className="zrv-ir-btn"
                disabled={bulk.pending}
                onClick={() => setSelected([])}
              >
                Clear
              </button>
            </div>
          ) : (
            <span className="th-rq-bulk__hint">
              Select no-cost requests to approve them together
            </span>
          )
        }
        resizableDrawer
        summary={(row) => ({
          heading: row.personName,
          eyebrow: row.view === 'waiting' ? 'Waiting for your decision' : 'Decided by you',
          avatar: initials(row.personName),
          meta: `${row.requestNo} · ${row.session.title}`,
          pill: <RequestPill status={row.status} />,
          facts: [
            ['Position', row.positionName],
            ['Training dates', fmtRange(row.session.startDate, row.session.endDate)],
            ['Cost', fmtSar(row.session.costSar)],
            ['Raised by', row.createdByName],
          ],
          timing:
            row.view === 'waiting'
              ? {
                  tone:
                    ageOf(row) === 'overdue' ? 'bad' : ageOf(row) === 'recent' ? 'warn' : 'calm',
                  text: waitingText(row),
                }
              : null,
        })}
        renderDetail={(row, { onClose }) => (
          <ApprovalDrawerDetail
            row={row}
            onDecided={() => {
              setSelected((current) => current.filter((key) => key !== keyOf(row)))
              onClose()
              changed()
            }}
          />
        )}
      />
      <Feedback feedback={bulk.feedback} onDismiss={() => bulk.setFeedback(null)} />
      {delegating && (
        <Dialog
          wide
          title="Delegate approvals"
          description="While a delegation is active, new approval steps assigned to the person go to their delegate."
          onClose={() => setDelegating(false)}
        >
          <DelegationPanel forOthers={can('TRAINING_HUB.DELEGATIONS:MANAGE')} onChanged={changed} />
          <div className="zrv-dialog__actions">
            <button type="button" className="btn-secondary" onClick={() => setDelegating(false)}>
              Close
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}

/** The expandable note: where new requests are approved, and the caller's delegation. */
function ApprovalNotes({ me }) {
  return (
    <div className="th-rq-notes">
      <p className="zrv-ir-detail-note" role="note">
        <OrvexaIcon name="workflow" size={15} /> New training requests are approved in{' '}
        <Link className="zrv-admin-link" to={WF2_WORKLIST}>
          Workflow Manager V2 · My approvals
        </Link>
        . Requests raised before the move finish their approval here, oldest first. Requests waiting{' '}
        {OVERDUE_DAYS} days or more are overdue.
      </p>
      {me.delegatedTo && (
        <p className="zrv-ir-detail-note" role="note">
          <OrvexaIcon name="repeat-2" size={15} /> Your approvals are delegated to{' '}
          <b>{me.delegatedTo.name}</b> until {fmtDateY(me.delegatedTo.until)}. New steps assigned to
          you go to your delegate.
        </p>
      )}
    </div>
  )
}

/** Drawer body: the decision (waiting requests), the approval route and the request record. */
function ApprovalDrawerDetail({ row, onDecided }) {
  return (
    <>
      {row.view === 'waiting' && (
        <DetailSection
          label="Your decision"
          icon="badge-check"
          title="Your decision"
          description={
            isPaid(row) ? 'Paid session: approve it on its own.' : 'Approve, reject or forward.'
          }
          bare
        >
          <DecisionPanel request={row} onDone={onDecided} />
        </DetailSection>
      )}
      <DetailSection
        label="Approval route"
        icon="route"
        title="Approval route"
        description="Fixed when the request was submitted"
        bare={row.view !== 'waiting'}
      >
        <ApprovalTimeline request={row} />
      </DetailSection>
      <RequestSections request={row} first={false} />
    </>
  )
}
