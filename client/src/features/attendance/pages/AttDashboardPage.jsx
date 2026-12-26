// Attendance dashboard (CI3 / home): the CI3 overview figures for the payroll period ending on
// the latest processed date (GET /attendance/dashboard, 60 s server cache), in the Talent
// dashboard's layout: masthead with headline figures and the processing ring, then bento cards
// for the attendance rate, payroll checklist, leave mix, leaderboards and department headcount.
import { useState } from 'react'
import { Link } from 'react-router'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  AreaCard,
  Badge,
  Ring,
  SegmentBar,
  Stat,
  TrendChart,
  Value,
} from '@/features/hr/talent-management/talent-dashboard/TalentWidgets.jsx'
import AttPage from '../components/AttPage.jsx'
import { LOW_RATE, READY_COVERAGE, dashboardView, dayRate, shortDay } from '../attDashboard.js'
import { ATT_BREADCRUMB, numberFormat } from '../attFormat.js'
import { ATT_PATHS } from '../attendancePaths.js'
import { attendanceService } from '../attendanceService.js'
import '@/styles/hr-talent-dashboard.css'

// Series colours of the leave mix: theme mixes defined on .att-dash (attendance.css).
const MIX_TONES = Object.freeze(['mix-1', 'mix-2', 'mix-3', 'mix-4', 'mix-5', 'idle'])
// A figure in a list: a dash when the server did not send it.
const shown = (value, decimals) => (value === null ? '–' : numberFormat(value, decimals))
const clock = (moment) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(moment)

export default function AttDashboardPage() {
  return (
    <AttPage title="Attendance dashboard" bare>
      <Dashboard />
    </AttPage>
  )
}

function Dashboard() {
  const [updatedAt, setUpdatedAt] = useState(() => new Date())
  const dash = useResource(
    'attendance:dashboard',
    (signal) => attendanceService.dashboard(signal),
    {
      preserveDataOnError: true,
    },
  )
  const d = dashboardView(dash.data)
  const busy = dash.status === 'loading' || Boolean(dash.refreshing)
  const refresh = () => {
    setUpdatedAt(new Date())
    dash.reload()
  }
  // A figure: undefined while loading (shimmer), null when it was not sent (dash).
  const fig = (pick) => (d ? pick(d) : undefined)

  const pulse = [
    { key: 'workforce', icon: 'users', label: 'Workforce', value: fig((x) => x.totalEmployees) },
    {
      key: 'present',
      icon: 'user-check',
      label: 'Present per day',
      value: fig((x) => x.presentPerDay),
    },
    {
      key: 'overtime',
      icon: 'timer',
      label: 'Overtime (h)',
      value: fig((x) => x.overtimeHours),
      decimals: 1,
    },
    {
      key: 'late',
      icon: 'alarm-clock',
      label: 'Late arrivals (h)',
      value: fig((x) => x.lateHours),
      decimals: 1,
    },
    {
      key: 'absent',
      icon: 'user-x',
      label: 'Unauthorised absence (days)',
      value: fig((x) => x.absentDays),
    },
  ]

  return (
    <div className="td att-dash">
      <header className="td-masthead">
        <div className="td-masthead__glow" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="td-masthead__bar">
          <nav aria-label="Breadcrumb">
            <ol className="td-crumbs">
              {ATT_BREADCRUMB.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          </nav>
          <div className="td-masthead__tools">
            <button
              type="button"
              className="td-iconbtn"
              onClick={refresh}
              disabled={busy}
              title="Refresh"
              aria-label="Refresh"
            >
              <OrvexaIcon name="refresh-cw" size={16} className={busy ? 'td-spin' : undefined} />
            </button>
          </div>
        </div>
        <div className="td-masthead__hero">
          <div className="td-masthead__intro">
            <h1>
              Attendance &amp; payroll <em>overview</em>
            </h1>
            <p>
              Workforce attendance, overtime, absence and payroll readiness for the current payroll
              period
              {d?.period?.fromDate ? ` (${d.period.fromLabel} – ${d.period.toLabel})` : ''}.
            </p>
            <ul className="td-pulse" aria-label="Attendance at a glance">
              {pulse.map((item) => (
                <li key={item.key}>
                  <span className="td-pulse__icon" aria-hidden="true">
                    <OrvexaIcon name={item.icon} size={16} />
                  </span>
                  <span className="td-pulse__label">{item.label}</span>
                  <span className="td-pulse__row">
                    <b className="td-pulse__value">
                      <Value value={item.value} decimals={item.decimals} />
                    </b>
                  </span>
                </li>
              ))}
            </ul>
            <p className="td-masthead__stamp" role="status">
              <i aria-hidden="true" />
              {busy ? 'Updating…' : `Updated ${clock(updatedAt)}`}
              {d?.period?.generatedAt ? ` · generated ${d.period.generatedAt}` : ''}
            </p>
          </div>
          <div className="att-dash-ring">
            <Ring value={fig((x) => x.coverage)} caption="processed" size={148} />
            {d?.statusText && (
              <span
                className={`td-pill td-pill--${d.coverage >= READY_COVERAGE ? 'good' : 'watch'} att-dash-status`}
              >
                {d.statusText}
              </span>
            )}
          </div>
        </div>
      </header>

      {dash.status === 'error' && !d ? (
        <div className="td-notice td-notice--error" role="alert">
          <OrvexaIcon name="circle-alert" size={18} />
          <p>The dashboard could not be loaded. {dash.error?.message}</p>
          <button type="button" onClick={dash.reload}>
            Retry
          </button>
        </div>
      ) : (
        <div className="td-bento">
          <RateCard trend={d?.trend} />
          <ChecklistCard d={d} />
          <LeaveMixCard rows={d?.absenceTypes} />
          <RankingCard
            id="overtime"
            icon="trending-up"
            area="appraisals"
            title="Overtime leaders"
            hint="Hours this period"
            rows={d?.topOvertime}
            unit="h"
            decimals={1}
            empty="No overtime recorded this period."
          />
          <RankingCard
            id="late"
            icon="clock-alert"
            area="rewards"
            title="Lateness watchlist"
            hint="Late minutes this period"
            rows={d?.topLate}
            unit="min"
            decimals={0}
            empty="No late arrivals this period."
          />
          <DepartmentsCard
            rows={d?.departments}
            count={d?.departmentCount}
            total={d?.totalEmployees}
          />
        </div>
      )}
    </div>
  )
}

function RateCard({ trend }) {
  const low = trend?.filter((r) => dayRate(r) < LOW_RATE).length
  return (
    <AreaCard
      area="appraisals"
      icon="activity"
      title="Attendance rate"
      hint="Share of scheduled employees present on each processed day"
      to={ATT_PATHS.timesheet}
      className="td-span-7"
      badge={
        low ? (
          <Badge tone="watch" icon="triangle-alert">
            {low} {low === 1 ? 'day' : 'days'} below {LOW_RATE}%
          </Badge>
        ) : null
      }
    >
      {trend && trend.length === 0 ? (
        <CardEmpty>No processed days in this period yet.</CardEmpty>
      ) : (
        <TrendChart
          labels={(trend ?? []).map(shortDay)}
          values={trend?.map((r) => Math.round(dayRate(r)))}
          caption="Attendance rate per processed day (%)"
        />
      )}
    </AreaCard>
  )
}

function ChecklistCard({ d }) {
  const ready = d ? d.coverage >= READY_COVERAGE : false
  const items = d
    ? [
        {
          key: 'processed',
          label: 'Attendance processed',
          detail: `${shown(d.processedEmployees)} of ${shown(d.assignedEmployees)} employees`,
          value: d.coverage === null ? '–' : `${numberFormat(d.coverage, 1)}%`,
          done: ready,
        },
        {
          key: 'timetables',
          label: 'Timetables assigned',
          detail: 'Active employees without a shift',
          value: shown(d.missingTimetableEmployees),
          done: d.missingTimetableEmployees === 0,
        },
        {
          key: 'absence',
          label: 'Unauthorised absence reviewed',
          detail: 'Days absent without permission',
          value: shown(d.absentDays),
          done: d.absentDays === 0,
          to: ATT_PATHS.alerts,
        },
        {
          key: 'low',
          label: 'Low-attendance days checked',
          detail: `Days below ${LOW_RATE}% attendance`,
          value: shown(d.lowDays),
          done: d.lowDays === 0,
          to: ATT_PATHS.timesheet,
        },
        {
          key: 'blank',
          label: 'Blank punch employees',
          detail: 'CI3 figure (distinct supervisors)',
          value: shown(d.blankPunchEmployees),
          done: d.blankPunchEmployees === 0,
        },
      ]
    : null
  return (
    <AreaCard
      area="appraisals"
      icon="list-checks"
      title="Payroll checklist"
      hint="Before the payroll file"
      className="td-span-5"
    >
      {!items ? (
        <Skeleton rows={5} />
      ) : (
        <ul className="att-checklist">
          {items.map((item) => {
            const body = (
              <>
                <OrvexaIcon
                  name={item.done ? 'circle-check' : 'circle-alert'}
                  size={18}
                  className={item.done ? 'att-ok' : 'att-warn'}
                />
                <span className="td-sr">{item.done ? 'Done:' : 'To do:'}</span>
                <span className="att-checklist__text">
                  <span>{item.label}</span>
                  <small>{item.detail}</small>
                </span>
                <b>{item.value}</b>
                {item.to && (
                  <OrvexaIcon name="chevron-right" size={15} className="att-checklist__go" />
                )}
              </>
            )
            return (
              <li key={item.key}>
                {item.to ? (
                  <Link className="att-checklist__row" to={item.to}>
                    {body}
                  </Link>
                ) : (
                  <span className="att-checklist__row">{body}</span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </AreaCard>
  )
}

function LeaveMixCard({ rows }) {
  const top = rows?.slice(0, MIX_TONES.length - 1)
  const rest = rows?.slice(MIX_TONES.length - 1).reduce((s, r) => s + r.days, 0)
  const parts = rows
    ? [
        ...top.map((r, i) => ({ key: r.type, label: r.type, tone: MIX_TONES[i], count: r.days })),
        ...(rest ? [{ key: 'other', label: 'Other', tone: 'idle', count: rest }] : []),
      ]
    : [{ key: 'loading', label: 'Loading', tone: 'idle', count: undefined }]
  return (
    <AreaCard
      area="appraisals"
      icon="calendar-x"
      title="Leave & absence mix"
      hint="Days by type, weekends excluded"
      className="td-span-4"
    >
      {rows && rows.length === 0 ? (
        <CardEmpty>No leave or absence this period.</CardEmpty>
      ) : (
        <SegmentBar label="Days by type" parts={parts} />
      )}
    </AreaCard>
  )
}

function RankingCard({ id, icon, area, title, hint, rows, unit, decimals, empty }) {
  const top = rows?.[0]?.value || 0
  return (
    <AreaCard area={area} icon={icon} title={title} hint={hint} className="td-span-4">
      {!rows ? (
        <Skeleton rows={5} />
      ) : rows.length === 0 ? (
        <CardEmpty>{empty}</CardEmpty>
      ) : (
        <ol className="att-rank" aria-label={title}>
          {rows.map((r) => (
            <li key={`${id}-${r.empNo}`}>
              <span className="att-rank__name">
                {r.empName}
                <small>Emp # {r.empNo}</small>
              </span>
              <span className="att-rank__bar" aria-hidden="true">
                <i style={{ width: `${top ? (r.value / top) * 100 : 0}%` }} />
              </span>
              <b>
                {numberFormat(r.value, decimals)} {unit}
              </b>
            </li>
          ))}
        </ol>
      )}
    </AreaCard>
  )
}

function DepartmentsCard({ rows, count, total }) {
  const top = rows?.[0]?.employeeCount || 0
  return (
    <AreaCard
      area="rewards"
      icon="building-2"
      title="Department headcount"
      hint="Current employees by department, largest first"
      to={ATT_PATHS.employees}
      className="td-span-12"
    >
      <div className="att-dash-stats">
        <Stat label="Departments" value={count} />
        <Stat label="Employees" value={total} />
      </div>
      {rows?.length === 0 && <CardEmpty>No departments to show.</CardEmpty>}
      {rows?.length > 0 && (
        <ul className="att-depts">
          {rows.map((r) => (
            <li key={r.department}>
              <span className="att-depts__name">{r.department || '—'}</span>
              <span className="att-rank__bar" aria-hidden="true">
                <i style={{ width: `${top ? (r.employeeCount / top) * 100 : 0}%` }} />
              </span>
              <b>{numberFormat(r.employeeCount)}</b>
            </li>
          ))}
        </ul>
      )}
    </AreaCard>
  )
}

/** Nothing to show in one card: the application's empty state, compact. */
function CardEmpty({ children }) {
  return <EmptyState variant="compact" title={children} />
}

function Skeleton({ rows }) {
  return (
    <ul className="att-skel" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i}>
          <span className="td-shimmer td-shimmer--wide" />
        </li>
      ))}
    </ul>
  )
}
