import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  AreaCard,
  Badge,
  IndexGauge,
  Ring,
  SegmentBar,
  Shimmer,
  Stat,
  Value,
} from '@/features/hr/talent-management/talent-dashboard/TalentWidgets.jsx'
import ThPage from '../components/ThPage.jsx'
import { useTrainingHub } from '../TrainingHubContext.js'
import { byId } from '../trainingHubLookups.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { trainingHubService } from '../trainingHubService.js'
import { DELIVERY_MODE_LABEL, fmtDateY, fmtRange, fmtSar, todayIso } from '../thFormat.js'
import { useLookups } from './requester/requesterShared.js'
import ThMasthead from './dashboard/ThMasthead.jsx'
import {
  ActionCentre,
  BentoSkeleton,
  CardEmpty,
  CardError,
  DateTile,
  StatusPill,
} from './dashboard/ThHrBits.jsx'
import {
  attentionItems,
  nextSession,
  requestMix,
  skillSummary,
} from './dashboard/dashboardModel.js'
import '@/styles/hr-talent-dashboard.css'

// Training dashboard: the signed-in person's skills, requests, sessions and everything waiting
// on them, in the Talent Management dashboard's layout (masthead, bento area cards, action
// centre). ThPage resolves the Training Hub profile; `bare` lets this page draw its own header.
export default function ThDashboardPage() {
  return (
    <ThPage title="Training dashboard" bare skeleton="dashboard">
      <Dashboard />
    </ThPage>
  )
}

const GAUGE_LABELS = Object.freeze({
  title: 'Skill readiness',
  parts: 'Readiness breakdown',
  bands: Object.freeze({
    excellent: 'Ready',
    healthy: 'On track',
    focus: 'Building',
    risk: 'Gaps to close',
  }),
})

const greeting = (hour) => (hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening')
// Fusion names come as "LAST, FIRST MIDDLE": greet by the first given name.
const firstName = (name) => {
  const [last, given] = String(name ?? '').split(',')
  return (given ?? last).trim().split(/\s+/)[0] || 'there'
}

// How many rows the skill and request cards show; each card links to the full list.
const TOP_GAPS = 6
const RECENT_REQUESTS = 5

function Dashboard() {
  const { me, reloadMe } = useTrainingHub()
  const today = todayIso()
  const [updatedAt, setUpdatedAt] = useState(() => new Date())
  const counts = me.counts ?? {}
  const mapped = Boolean(me.positionId)

  // All independent: they load in parallel.
  const lookups = useLookups()
  const mine = useResource('training-hub:requests:mine', (signal) =>
    trainingHubService.requests('mine', signal),
  )
  const mySkills = useResource(mapped ? 'training-hub:skills:me' : null, (signal) =>
    trainingHubService.mySkills(signal),
  )
  const upcoming = useResource(`training-hub:sessions:from:${today}`, (signal) =>
    trainingHubService.sessions({ from: today }, signal),
  )
  const trainer = useResource(me.isTrainer ? 'training-hub:trainer-sessions' : null, (signal) =>
    trainingHubService.trainerSessions(signal),
  )

  const skills = useMemo(() => byId(lookups.data?.skills), [lookups.data])
  const summary = useMemo(
    () => (mySkills.status === 'ready' ? skillSummary(mySkills.data?.rows) : undefined),
    [mySkills.status, mySkills.data],
  )
  const skillName = (skillId) => skills.get(skillId)?.name
  const skillsLoading = mapped && mySkills.status === 'loading'
  const skillsFailed = mapped && mySkills.status === 'error'
  // A figure: undefined while loading (shimmer), null when it cannot be measured (dash).
  const skillFigure = (pick) =>
    !mapped || skillsFailed ? null : summary === undefined ? undefined : pick(summary)
  const readiness = skillFigure(() => mySkills.data?.readiness ?? null)

  const resources = [mine, mySkills, upcoming, trainer, lookups]
  const busy = resources.some((r) => r.status === 'loading' || r.refreshing)
  const refresh = () => {
    setUpdatedAt(new Date())
    reloadMe()
    for (const r of resources) if (r.status !== 'idle') r.reload()
  }

  const requests = mine.status === 'ready' ? (mine.data ?? []) : undefined
  const next = nextSession(requests, today)
  const comingUp = (upcoming.data ?? []).filter((s) => s.status === 'SCHEDULED').slice(0, 4)
  const attentionLoading = skillsLoading || (me.isTrainer && trainer.status === 'loading')
  const attention = attentionLoading
    ? undefined
    : attentionItems({
        counts,
        trainerSessions: trainer.data ?? [],
        criticalGaps: summary?.criticalGaps ?? [],
        skillName,
        today,
      })
  // The bento waits for the first load of the main figures; later cards fill in on their own.
  const initialLoading = mine.status === 'loading' && (!mapped || skillsLoading)
  const now = new Date()

  const pulse = [
    {
      key: 'readiness',
      icon: 'gauge',
      label: 'Skill readiness',
      value: readiness,
      percent: true,
    },
    {
      key: 'gaps',
      icon: 'target',
      label: 'Open skill gaps',
      value: skillFigure((s) => s.gaps.length),
    },
    {
      key: 'open',
      icon: 'clipboard-list',
      label: 'Requests in approval',
      value: counts.myOpen ?? 0,
    },
    { key: 'waiting', icon: 'inbox', label: 'Waiting for you', value: counts.approvals ?? 0 },
  ]

  return (
    <div className="td th-hx">
      <ThMasthead
        titleLead="Training"
        titleAccent="dashboard"
        subtitle={
          <>
            Good {greeting(now.getHours())}, {firstName(me.fullName)}.{' '}
            {me.positionName
              ? `${me.positionName}${me.managerName ? ` · reports to ${me.managerName}` : ''}.`
              : 'Your position is not mapped in the Job Skills Matrix yet.'}
          </>
        }
        pulse={pulse}
        pulseLabel="Your training at a glance"
        updatedAt={updatedAt}
        busy={busy}
        onRefresh={refresh}
        actions={
          <>
            <Link className="th-hx-ghost" to={TH_PATHS.catalog}>
              <OrvexaIcon name="book-open" size={15} />
              Browse catalog
            </Link>
            <Link className="td-cta" to={TH_PATHS.newRequest}>
              <OrvexaIcon name="plus" size={15} />
              Request training
            </Link>
          </>
        }
        aside={
          mapped && !skillsFailed ? (
            <IndexGauge
              value={readiness}
              labels={GAUGE_LABELS}
              parts={[
                {
                  key: 'required',
                  area: 'appraisals',
                  label: 'Required skills met',
                  value: skillFigure((s) => s.requiredMet),
                },
                {
                  key: 'critical',
                  area: 'team',
                  label: 'Critical skills met',
                  value: skillFigure((s) => s.criticalMet),
                },
                {
                  key: 'assessed',
                  area: 'matrix',
                  label: 'Skills assessed',
                  value: skillFigure((s) => s.assessed),
                },
              ]}
            />
          ) : null
        }
      />

      {me.delegatedTo && (
        <div className="td-notice" role="note">
          <OrvexaIcon name="repeat-2" size={18} />
          <p>
            Your approvals are delegated to <b>{me.delegatedTo.name}</b> until{' '}
            {fmtDateY(me.delegatedTo.until)}.
          </p>
          <Link to={TH_PATHS.approvals}>See approvals</Link>
        </div>
      )}

      {initialLoading ? (
        <BentoSkeleton spans={['7', '5', '4', '4', '4']} label="Loading your training dashboard" />
      ) : (
        <div className="td-bento">
          <SkillsCard
            me={me}
            resource={mySkills}
            summary={summary}
            readiness={readiness}
            skillName={skillName}
          />

          <section className="td-card td-span-5 td-card--actions" aria-labelledby="th-hx-attn">
            <header className="td-actions__head">
              <span className="td-eyebrow">Your to-do list</span>
              <h2 id="th-hx-attn">Needs your attention</h2>
            </header>
            <ActionCentre
              items={attention}
              clear={
                <>
                  Nothing is waiting on you.{' '}
                  <Link to={TH_PATHS.catalog}>Plan your next session</Link>
                </>
              }
            />
            {me.isTrainer && trainer.status === 'error' && (
              <CardError what="Your trainer sessions" onRetry={trainer.reload} />
            )}
          </section>

          <RequestsCard resource={mine} requests={requests} />
          <NextSessionCard resource={mine} next={next} />
          <ComingUpCard resource={upcoming} sessions={comingUp} />
        </div>
      )}
    </div>
  )
}

function SkillsCard({ me, resource, summary, readiness, skillName }) {
  const mapped = Boolean(me.positionId)
  const critical = summary?.criticalGaps.length ?? 0
  return (
    <AreaCard
      area="matrix"
      icon="gauge"
      title="My skills"
      hint={
        me.positionName
          ? `Against the approved ${me.positionName} profile`
          : 'Against your approved position profile'
      }
      to={TH_PATHS.skills}
      className="td-span-7"
      badge={
        summary &&
        (critical ? (
          <Badge tone="watch" icon="target">
            {critical} critical {critical === 1 ? 'gap' : 'gaps'}
          </Badge>
        ) : summary.gaps.length === 0 && summary.profile > 0 ? (
          <Badge icon="rocket">Profile met</Badge>
        ) : null)
      }
    >
      {!mapped ? (
        <CardEmpty icon="grid-3x3">
          Your position has no skill profile yet. Ask HR to map your Fusion job to a position in the
          Job Skills Matrix.
        </CardEmpty>
      ) : resource.status === 'error' ? (
        <CardError what="Your skills" onRetry={resource.reload} />
      ) : (
        <>
          <div className="th-hx-skills">
            <Ring value={readiness} caption="ready" size={124} />
            <div className="th-hx-skills__gaps">
              <span className="td-eyebrow">Top gaps</span>
              {!summary ? (
                <ul className="th-hx-gaps" aria-busy="true">
                  {[0, 1, 2].map((index) => (
                    <li key={index}>
                      <Shimmer wide />
                    </li>
                  ))}
                </ul>
              ) : summary.gaps.length ? (
                <ul className="th-hx-gaps">
                  {summary.gaps.slice(0, TOP_GAPS).map((g) => {
                    const name = skillName(g.skillId) ?? `Skill ${g.skillId}`
                    return (
                      <li key={g.skillId}>
                        <span className="th-hx-gaps__name" title={name}>
                          {g.critical && (
                            <>
                              <OrvexaIcon name="star" size={12} className="th-hx-critical" />
                              <span className="td-sr">Critical: </span>
                            </>
                          )}
                          {name}
                        </span>
                        <span
                          className="th-hx-track"
                          role="img"
                          aria-label={`Level ${g.currentLevel} of ${g.targetLevel}`}
                        >
                          <i
                            style={{
                              width: `${g.targetLevel ? (g.currentLevel / g.targetLevel) * 100 : 0}%`,
                            }}
                          />
                        </span>
                        <small>
                          L{g.currentLevel} → L{g.targetLevel}
                        </small>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="td-lane__clear">
                  <OrvexaIcon name="circle-check" size={16} />
                  {summary.profile
                    ? 'You meet every skill in your profile.'
                    : 'Your position profile has no required skills yet.'}
                </p>
              )}
            </div>
          </div>
          <div className="td-statrow">
            <Stat label="Profile skills" value={summary?.profile} />
            <Stat label="Open gaps" value={summary?.gaps.length} />
            <Stat label="Critical gaps" value={summary?.criticalGaps.length} />
            <Stat
              label="Last assessed"
              value={
                summary ? (summary.lastAssessed ? fmtDateY(summary.lastAssessed) : null) : undefined
              }
            />
          </div>
        </>
      )}
    </AreaCard>
  )
}

function RequestsCard({ resource, requests }) {
  return (
    <AreaCard
      area="appraisals"
      icon="clipboard-list"
      title="My requests"
      hint="Your training requests and where they stand"
      to={TH_PATHS.requests}
      className="td-span-4"
    >
      {resource.status === 'error' ? (
        <CardError what="Your requests" onRetry={resource.reload} />
      ) : requests && !requests.length ? (
        <CardEmpty icon="clipboard-list" to={TH_PATHS.catalog} cta="Find a session">
          You have not requested any training yet.
        </CardEmpty>
      ) : (
        <>
          <div className="td-headline">
            <b>
              <Value value={requests?.length} />
            </b>
            <span>requests raised</span>
          </div>
          <SegmentBar label="By status" parts={requestMix(requests)} />
          <ul className="th-hx-list" aria-label="Recent requests">
            {(requests ?? []).slice(0, RECENT_REQUESTS).map((r) => (
              <li key={r.id}>
                <Link className="th-hx-list__row" to={TH_PATHS.request(r.id)}>
                  <span className="th-hx-list__main">
                    <b>{r.session?.title ?? 'Training session'}</b>
                    <small>
                      {r.requestNo} · {fmtDateY(r.session?.startDate)}
                    </small>
                  </span>
                  <StatusPill status={r.status} />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </AreaCard>
  )
}

function NextSessionCard({ resource, next }) {
  const s = next?.session
  return (
    <AreaCard
      area="rewards"
      icon="calendar-check"
      title="Your next session"
      hint="Approved and coming up"
      to={next ? TH_PATHS.request(next.id) : undefined}
      className="td-span-4"
    >
      {resource.status === 'error' ? (
        <CardError what="Your sessions" onRetry={resource.reload} />
      ) : resource.status !== 'ready' ? (
        <Shimmer wide />
      ) : !s ? (
        <CardEmpty icon="calendar-days" to={TH_PATHS.calendar} cta="Open the calendar">
          No approved session is coming up.
        </CardEmpty>
      ) : (
        <div className="th-hx-next">
          <DateTile iso={s.startDate} />
          <div className="th-hx-next__main">
            <h3>{s.title}</h3>
            <ul className="th-hx-facts">
              <li>
                <OrvexaIcon name="calendar-days" size={14} />
                {fmtRange(s.startDate, s.endDate)}
              </li>
              {s.startTime && (
                <li>
                  <OrvexaIcon name="clock" size={14} />
                  {s.startTime}–{s.endTime}
                </li>
              )}
              {(s.location || s.deliveryMode) && (
                <li>
                  <OrvexaIcon name="map-pin" size={14} />
                  {s.location || DELIVERY_MODE_LABEL[s.deliveryMode]}
                </li>
              )}
              {s.trainerName && (
                <li>
                  <OrvexaIcon name="user" size={14} />
                  {s.trainerName}
                </li>
              )}
            </ul>
          </div>
        </div>
      )}
    </AreaCard>
  )
}

function ComingUpCard({ resource, sessions }) {
  return (
    <AreaCard
      area="catalog"
      icon="book-open"
      title="Coming up"
      hint="Scheduled sessions open in the catalog"
      to={TH_PATHS.catalog}
      className="td-span-4"
    >
      {resource.status === 'error' ? (
        <CardError what="Upcoming sessions" onRetry={resource.reload} />
      ) : resource.status !== 'ready' ? (
        <Shimmer wide />
      ) : !sessions.length ? (
        <CardEmpty icon="calendar-days">No sessions are scheduled yet.</CardEmpty>
      ) : (
        <ul className="th-hx-list" aria-label="Upcoming sessions">
          {sessions.map((s) => (
            <li key={s.id}>
              <Link className="th-hx-list__row" to={`${TH_PATHS.catalog}?session=${s.id}`}>
                <DateTile iso={s.startDate} />
                <span className="th-hx-list__main">
                  <b>{s.title}</b>
                  <small>
                    {s.startTime ? `${s.startTime}–${s.endTime} · ` : ''}
                    {fmtSar(s.costSar)}
                  </small>
                </span>
                <span className={`td-pill ${s.seatsLeft ? 'th-hx-pill--idle' : 'td-pill--watch'}`}>
                  {s.seatsLeft ? `${s.seatsLeft} seats` : 'Full'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AreaCard>
  )
}
