// Attendance dashboard (CI3 / home): the CI3 overview figures for the payroll period ending on
// the latest processed date (GET /attendance/dashboard, 60 s server cache), in the Talent
// dashboard's layout: masthead with headline figures and the processing ring, then bento cards
// for the attendance rate, payroll checklist, leave mix, leaderboards and department headcount.
import { useState } from 'react'
import { Link } from 'react-router'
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
import { ATT_BREADCRUMB, numberFormat } from '../attFormat.js'
import { ATT_PATHS } from '../attendancePaths.js'
import { attendanceService } from '../attendanceService.js'
import '@/styles/hr-talent-dashboard.css'

const READY_COVERAGE = 95
const LOW_RATE = 70
const MIX_TONES = Object.freeze(['matrix', 'rewards', 'catalog', 'team', 'appraisals', 'idle'])
const clock = (moment) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(moment)

/** Attendance rate of a processed day: present / (present + on leave + absent). */
const dayRate = (r) => {
  const scheduled = r.present + r.onLeave + r.absent
  return scheduled === 0 ? 0 : (r.present / scheduled) * 100
}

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
  const d = dash.data
  const busy = dash.status === 'loading' || Boolean(dash.refreshing)
  const refresh = () => {
    setUpdatedAt(new Date())
    dash.reload()
  }
  // A figure: undefined while loading (shimmer).
  const fig = (pick) => (d ? pick(d) : undefined)
  const trend = d?.trend ?? []
  const days = Math.max(1, trend.length)

  const pulse = [
    { key: 'workforce', icon: 'users', label: 'Workforce', value: fig((x) => x.totalEmployees) },
    {
      key: 'present',
      icon: 'user-check',
      label: 'Present per day',
      value: fig(() => trend.reduce((s, r) => s + r.present, 0) / days),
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
      value: fig((x) => x.exceptions.lateMinutes / 60),
      decimals: 1,
    },
    {
      key: 'absent',
      icon: 'user-x',
      label: 'Unauthorised absence (days)',
      value: fig((x) => x.exceptions.absentDays),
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
              {d?.period.fromDate ? ` (${d.period.fromLabel} – ${d.period.toLabel})` : ''}.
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
              {d?.period.generatedAt ? ` · generated ${d.period.generatedAt}` : ''}
            </p>
          </div>
          <div className="att-dash-ring">
            <Ring value={fig((x) => x.process.coverage)} caption="processed" size={132} />
            {d && <small>{d.process.statusText}</small>}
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
          <RateCard trend={d ? trend : undefined} />
          <ChecklistCard d={d} />
          <LeaveMixCard rows={d?.absenceTypes} />
          <RankingCard
            id="overtime"
            icon="trending-up"
            area="catalog"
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
            area="team"
            title="Lateness watchlist"
            hint="Late minutes this period"
            rows={d?.topLate}
            unit="min"
            decimals={0}
            empty="No late arrivals this period."
          />
          <DepartmentsCard rows={d?.departments} total={d?.totalEmployees} />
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
        <p className="att-empty">No processed days in this period yet.</p>
      ) : (
        <TrendChart
          labels={(trend ?? []).map((r) => r.label)}
          values={trend?.map((r) => Math.round(dayRate(r)))}
          caption="Attendance rate per processed day (%)"
        />
      )}
    </AreaCard>
  )
}

function ChecklistCard({ d }) {
  const lowDays = d ? d.trend.filter((r) => dayRate(r) < LOW_RATE).length : undefined
  const ready = d ? d.process.coverage >= READY_COVERAGE : false
  const items = d
    ? [
        {
          key: 'processed',
          label: 'Attendance processed',
          detail: `${d.process.processedEmployees} of ${d.process.assignedEmployees} employees`,
          value: `${numberFormat(d.process.coverage, 1)}%`,
          done: ready,
        },
        {
          key: 'timetables',
          label: 'Timetables assigned',
          detail: 'Active employees without a shift',
          value: numberFormat(d.missingTimetableEmployees),
          done: d.missingTimetableEmployees === 0,
        },
        {
          key: 'absence',
          label: 'Unauthorised absence reviewed',
          detail: 'Days absent without permission',
          value: numberFormat(d.exceptions.absentDays),
          done: d.exceptions.absentDays === 0,
          to: ATT_PATHS.alerts,
        },
        {
          key: 'low',
          label: 'Low-attendance days checked',
          detail: `Days below ${LOW_RATE}% attendance`,
          value: numberFormat(lowDays),
          done: lowDays === 0,
          to: ATT_PATHS.timesheet,
        },
        {
          key: 'blank',
          label: 'Blank punch employees',
          detail: 'CI3 figure (distinct supervisors)',
          value: numberFormat(d.blankPunchEmployees),
          done: d.blankPunchEmployees === 0,
        },
      ]
    : null
  return (
    <section className="td-card td-span-5" aria-labelledby="att-dash-checklist">
      <header className="td-actions__head">
        <span className="td-eyebrow">Before the payroll file</span>
        <h2 id="att-dash-checklist">Payroll checklist</h2>
      </header>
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
                <span className="att-checklist__text">
                  <span>{item.label}</span>
                  <small>{item.detail}</small>
                </span>
                <b>{item.value}</b>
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
    </section>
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
      area="matrix"
      icon="calendar-x"
      title="Leave & absence mix"
      hint="Days by type, weekends excluded"
      className="td-span-4"
    >
      {rows && rows.length === 0 ? (
        <p className="att-empty">No leave or absence this period.</p>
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
        <p className="att-empty">{empty}</p>
      ) : (
        <ol className="att-rank" aria-label={title}>
          {rows.map((r) => (
            <li key={`${id}-${r.empNo}`}>
              <span className="att-rank__name" title={r.empName}>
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

function DepartmentsCard({ rows, total }) {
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
      <Stat label="Departments" value={rows?.length} note={total ? `${total} employees` : null} />
      {rows && (
        <ul className="att-depts">
          {rows.map((r) => (
            <li key={r.department}>
              <span title={r.department}>{r.department || '—'}</span>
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
