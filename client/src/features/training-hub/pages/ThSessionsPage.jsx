// Sessions & schedule (HR admin): every training session as an HR InsightReport — filters,
// overview cards, breakdown, CSV/PDF export and a summary drawer with Edit / Cancel for
// TRAINING_HUB.SESSIONS:MANAGE. GET /sessions returns the whole list; it is paged and counted here.
import { useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import {
  Card,
  Columns,
  Donut,
  Foot,
  Hero,
  Hint,
  Ring,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { monthRanges } from '@/features/hr/recruitment/shared/insightDates.js'
import ThPage from '../components/ThPage.jsx'
import { DELIVERY_MODE_LABEL, TH_BREADCRUMB, fmtRange, fmtSar, todayIso } from '../thFormat.js'
import { trainingHubService } from '../trainingHubService.js'
import { useLookups } from './requester/requesterShared.js'
import { SeatMeter, SessionDetail, SessionPill } from './catalog/SessionBits.jsx'
import { CancelSessionDialog, SessionFormDialog } from './catalog/SessionForms.jsx'
import {
  PHASE,
  bandLabel,
  deliveryLabel,
  inPhase,
  scheduleLabel,
  seatsLabel,
  sessionFacts,
  sessionPhase,
  timeLabel,
  typeLabel,
  whoLabel,
} from './catalog/sessionModel.js'
import { overlaps, reportSource } from './catalog/thReportSource.js'

const MANAGE = 'TRAINING_HUB.SESSIONS:MANAGE'
const MONTHS = 6
const PHASES = Object.freeze(['upcoming', 'running', 'delivered', 'cancelled'])
const PHASE_TONE = Object.freeze({
  upcoming: 'ok',
  running: 'progress',
  delivered: 'primary',
  cancelled: 'bad',
})
const INITIAL = Object.freeze({
  search: '',
  skillId: '',
  type: '',
  delivery: '',
  phase: '',
  dateFrom: '',
  dateTo: '',
})
// Opens on the sessions still to finish; Reset shows them all.
const OPENING = Object.freeze({ ...INITIAL, phase: 'current' })

const fillOf = (s) => (s.capacity ? (s.seatsTaken ?? 0) / s.capacity : 0)

// The whole session list once; filters, sort and counts run here.
const createSource = () =>
  reportSource(() => trainingHubService.sessions(), {
    match: (s, q) =>
      (!q.skillId || String(s.skillId) === q.skillId) &&
      (!q.type || s.sessionType === q.type) &&
      (!q.delivery || s.deliveryMode === q.delivery) &&
      inPhase(s, q.phase, todayIso()) &&
      overlaps(s.startDate, s.endDate, q.dateFrom, q.dateTo),
    searchText: (s) =>
      [s.title, s.skillName, s.trainerName, s.provider, s.location].filter(Boolean).join(' '),
    valueFor: (s, key) =>
      key === 'trainer' ? whoLabel(s) : key === 'fill' ? fillOf(s) : (s[key] ?? null),
  })

const COLUMNS = [
  {
    key: 'name',
    label: 'Session',
    sort: 'title',
    render: (s) => s.title,
    sub: (s) => s.skillName,
    subLabel: 'Skill',
  },
  {
    key: 'schedule',
    label: 'Schedule',
    sort: 'startDate',
    render: (s) => (
      <>
        <b>{fmtRange(s.startDate, s.endDate)}</b>
        <small className="th-hrc-sub">{timeLabel(s)}</small>
      </>
    ),
    text: scheduleLabel,
  },
  { key: 'trainer', label: 'Trainer / provider', sort: 'trainer', render: whoLabel },
  {
    key: 'delivery',
    label: 'Delivery',
    sort: 'deliveryMode',
    render: (s) => (
      <>
        {deliveryLabel(s)}
        {s.location && <small className="th-hrc-sub">{s.location}</small>}
      </>
    ),
    text: (s) => [deliveryLabel(s), s.location].filter(Boolean).join(' · '),
  },
  {
    key: 'band',
    label: 'Level · cost',
    sort: 'costSar',
    render: (s) => (
      <>
        {bandLabel(s)}
        <small className="th-hrc-sub">{fmtSar(s.costSar)}</small>
      </>
    ),
    text: (s) => `${bandLabel(s)} · ${fmtSar(s.costSar)}`,
  },
  {
    key: 'seats',
    label: 'Seats',
    sort: 'fill',
    render: (s) => <SeatMeter session={s} compact />,
    text: seatsLabel,
  },
  {
    key: 'phase',
    label: 'Status',
    render: (s) => <SessionPill session={s} today={todayIso()} />,
    text: (s) => PHASE[sessionPhase(s, todayIso())].label,
  },
]

// Overview: sessions per month, how full the booked sessions are, and where each session is in
// its life cycle (a filter); the breakdown counts each type and delivery mode.
function insight(source) {
  return [
    {
      key: 'months',
      load: async ({ query: applied, omit, today, count, countIn }) => {
        // The opening filter has no past sessions, so the months would be empty: count them all.
        const query = applied.phase === 'current' ? omit(['phase']) : applied
        const months = monthRanges(today, MONTHS)
        const [all, ...counts] = await Promise.all([
          count(query),
          ...months.map((month) => countIn(query, month)),
        ])
        return {
          all,
          months: months.map((m, i) => ({ key: m.key, label: m.label, count: counts[i] })),
        }
      },
      render: (data) => (
        <Card
          index={0}
          icon="calendar-days"
          label="Sessions by month"
          theme="mint"
          aside={<Hint>{data && `${data.months.at(-1).count} this month`}</Hint>}
        >
          <Hero value={data?.all} unit="sessions" />
          <Columns items={data?.months} count={MONTHS} />
        </Card>
      ),
    },
    {
      key: 'seats',
      load: async ({ query }) => {
        const rows = (await source.rows(query)).filter((s) => s.status !== 'CANCELLED')
        return rows.reduce(
          (sum, s) => ({
            taken: sum.taken + (s.seatsTaken ?? 0),
            capacity: sum.capacity + (s.capacity ?? 0),
            waiting: sum.waiting + (s.waitlist ?? 0),
          }),
          { taken: 0, capacity: 0, waiting: 0 },
        )
      },
      render: (data) => (
        <Card index={1} icon="armchair" label="Seats filled" theme="primary">
          <Ring value={data?.taken} of={data?.capacity} restTone="draft" />
          <Foot>
            {data &&
              (data.capacity
                ? `${data.taken} of ${data.capacity} seats booked${data.waiting ? ` · ${data.waiting} waiting` : ''}`
                : 'No seats scheduled yet')}
          </Foot>
        </Card>
      ),
    },
    {
      key: 'phase',
      load: async ({ omit, count }) => {
        const base = omit(['phase'])
        const [all, ...parts] = await Promise.all([
          count(base),
          ...PHASES.map((phase) => count({ ...base, phase })),
        ])
        return { all, parts }
      },
      render: (data, { pick }) => (
        <Card
          index={2}
          icon="list-checks"
          label="Status"
          theme="amber"
          className="zrv-ir-ov--appraisal-status"
        >
          <Donut
            total={data?.all}
            all={pick({ phase: '' }).onPick}
            unit="sessions"
            unitBelow
            items={PHASES.map((phase, index) => ({
              key: phase,
              label: PHASE[phase].label,
              tone: PHASE_TONE[phase],
              count: data?.parts[index],
              ...pick({ phase }),
            }))}
          />
        </Card>
      ),
    },
  ]
}

const GROUPS = [
  {
    key: 'type',
    title: 'Type',
    tone: 'primary',
    items: [
      { key: 'INTERNAL', label: 'Internal', patch: { type: 'INTERNAL' } },
      { key: 'EXTERNAL', label: 'External', patch: { type: 'EXTERNAL' } },
    ],
  },
  {
    key: 'delivery',
    title: 'Delivery',
    tone: 'mint',
    items: Object.entries(DELIVERY_MODE_LABEL).map(([value, label]) => ({
      key: value,
      label,
      patch: { delivery: value },
    })),
  },
]

export default function ThSessionsPage() {
  return (
    <ThPage title="Sessions & schedule" bare>
      <SessionsReport />
    </ThPage>
  )
}

function SessionsReport() {
  const { can } = usePermissions()
  const canManage = can(MANAGE)
  const lookups = useLookups()
  const [source] = useState(createSource)
  const [cards] = useState(() => insight(source))
  const [creating, setCreating] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)

  const fields = useMemo(
    () => [
      {
        key: 'search',
        label: 'Search',
        type: 'search',
        placeholder: 'Session, skill, trainer or location',
      },
      {
        key: 'skillId',
        label: 'Skill',
        type: 'select',
        options: (lookups.data?.skills ?? [])
          .filter((s) => s.active)
          .map((s) => ({ value: String(s.id), label: s.name })),
      },
      {
        key: 'type',
        label: 'Type',
        type: 'select',
        options: [
          { value: 'INTERNAL', label: 'Internal' },
          { value: 'EXTERNAL', label: 'External' },
        ],
      },
      {
        key: 'delivery',
        label: 'Delivery',
        type: 'select',
        options: Object.entries(DELIVERY_MODE_LABEL).map(([value, label]) => ({ value, label })),
      },
      {
        key: 'phase',
        label: 'Status',
        type: 'select',
        options: [
          { value: 'current', label: 'Upcoming and in progress' },
          ...PHASES.map((value) => ({ value, label: PHASE[value].label })),
        ],
      },
      { key: 'dateFrom', label: 'From', type: 'date' },
      { key: 'dateTo', label: 'To', type: 'date' },
    ],
    [lookups.data],
  )

  return (
    <>
      <InsightReport
        variant="th-sessions"
        title="Sessions & schedule"
        subtitle="Delivery dates, trainers, capacity and status of every training session."
        heading="Training sessions"
        breadcrumb={TH_BREADCRUMB}
        resourceKey="training-hub-sessions"
        list={source.list}
        onRefresh={source.reset}
        reloadToken={reloadToken}
        empty={
          canManage
            ? 'No sessions match. Clear the filters, or publish a new session.'
            : 'No sessions match these filters.'
        }
        initial={OPENING}
        resetQuery={INITIAL}
        fields={fields}
        validate={(draft) => ({
          dateTo:
            draft.dateFrom && draft.dateTo && draft.dateTo < draft.dateFrom
              ? 'The end date cannot be before the start date.'
              : '',
        })}
        columns={COLUMNS}
        cards={cards}
        groups={GROUPS}
        defaultSort={{ key: 'startDate', order: 'desc' }}
        numberOf={(s) => `Session #${s.id}`}
        rowKey={(s) => s.id}
        tools={
          canManage && (
            <button
              type="button"
              className="zrv-ir-btn zrv-ir-btn--primary"
              onClick={() => setCreating(true)}
            >
              <OrvexaIcon name="plus" size={16} />
              New session
            </button>
          )
        }
        summary={(s, today) => ({
          heading: s.title,
          eyebrow: s.skillName,
          meta: `${typeLabel(s)} · ${scheduleLabel(s)}`,
          pill: <SessionPill session={s} today={today} />,
          facts: sessionFacts(s),
        })}
        renderDetail={(s, { onClose, onChanged }) => (
          <SessionDetail session={s} withFacts={false}>
            {canManage && (
              <ManageActions
                session={s}
                lookups={lookups.data}
                onDone={() => {
                  onChanged({})
                  onClose()
                }}
              />
            )}
          </SessionDetail>
        )}
      />
      {creating && (
        <SessionFormDialog
          session={null}
          lookups={lookups.data}
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false)
            source.reset()
            setReloadToken((n) => n + 1)
          }}
        />
      )}
    </>
  )
}

/** Edit / Cancel for a scheduled session whose attendance is not locked yet. */
function ManageActions({ session, lookups, onDone }) {
  const [open, setOpen] = useState(null)
  if (session.status === 'CANCELLED') return null
  if (session.attendanceLocked)
    return (
      <p className="th-hrc-issue th-hrc-is-info">
        <OrvexaIcon name="lock" size={16} />
        Attendance is locked, so this session can no longer be edited or cancelled.
      </p>
    )
  return (
    <>
      <div className="zrv-ir-drawer__actions">
        <button type="button" className="zrv-ir-btn" onClick={() => setOpen('edit')}>
          <OrvexaIcon name="pencil" size={16} />
          Edit session
        </button>
        <button
          type="button"
          className="zrv-ir-btn zrv-ir-btn--danger"
          onClick={() => setOpen('cancel')}
        >
          <OrvexaIcon name="ban" size={16} />
          Cancel session
        </button>
      </div>
      {open === 'edit' && (
        <SessionFormDialog
          session={session}
          lookups={lookups}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null)
            onDone()
          }}
        />
      )}
      {open === 'cancel' && (
        <CancelSessionDialog
          session={session}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null)
            onDone()
          }}
        />
      )}
    </>
  )
}
