// Sub Shifts (CI3 /shift-details): every shift with its Sunday–Saturday times, even shifts without
// detail rows. Filters shift name and status; ID DESC, 20 a page; no export (as in CI3). CI3 showed
// 21 columns (in / out / gross per day); here each day is one cell with the same data.
import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import AttPage from '../components/AttPage.jsx'
import { StatusBadge } from '../components/AttSetupUi.jsx'
import { STATUS_OPTIONS } from '../attSetup.js'
import { ATT_BREADCRUMB, display } from '../attFormat.js'
import { ATT_PATHS } from '../attendancePaths.js'
import { ATT_SETUP_REPORTS, attendanceSetupService } from '../attendanceSetupService.js'
import { attReportSource } from '../attReportSource.js'
import '@/styles/attendance-ops.css'

const PAGE_SIZE = 20
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const NO_FILTERS = Object.freeze({ shiftName: '', status: '' })
const NO_SORT = Object.freeze({ key: '', order: 'asc' })
const FIELDS = [
  { key: 'shiftName', label: 'Shift name', type: 'text', placeholder: 'Search by shift name' },
  { key: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS },
]

/** "07:00–16:00 · Gross 00:15", or "Off" for a day without times. */
const dayText = (day) =>
  !day?.punchIn && !day?.punchOut
    ? 'Off'
    : `${display(day.punchIn)}–${display(day.punchOut)}${day.grossTime ? ` · Gross ${day.grossTime}` : ''}`

function DayCell({ day }) {
  if (!day?.punchIn && !day?.punchOut) return <span className="att-muted">Off</span>
  return (
    <span className="att-day-cell">
      <b>
        {display(day.punchIn)}–{display(day.punchOut)}
      </b>
      {day.grossTime && <small> Gross {day.grossTime}</small>}
    </span>
  )
}

const weekPath = (uuid) => `${ATT_PATHS.subShifts}/${encodeURIComponent(uuid)}`

const COLUMNS = [
  { key: 'shiftName', label: 'Shift Name', render: (r) => display(r.shiftName) },
  { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
  ...WEEKDAYS.map((name, index) => ({
    key: name.toLowerCase(),
    label: name,
    render: (r) => <DayCell day={r.days?.[index]} />,
  })),
  {
    key: 'manage',
    label: 'Action',
    render: (r) => (
      <Link
        className="zrv-ir-btn zrv-ir-btn--utility"
        to={weekPath(r.uuid)}
        onClick={(e) => e.stopPropagation()}
      >
        <OrvexaIcon name="pencil" size={15} />
        <span className="zrv-ir-btn__label">Manage</span>
      </Link>
    ),
  },
]

const createSource = () =>
  attReportSource(ATT_SETUP_REPORTS.shiftWeeks, {
    filterKeys: Object.keys(NO_FILTERS),
    service: attendanceSetupService,
  })

export default function AttSubShiftsPage() {
  const [source] = useState(createSource)

  return (
    <AttPage title="Sub Shifts" bare>
      <InsightReport
        variant="att-sub-shifts"
        title="Sub Shifts"
        subtitle="Weekday punch-in, punch-out and gross (grace) time per shift. A day without times is an off day."
        heading="All shift detail records"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-sub-shifts"
        list={source.list}
        pageSize={PAGE_SIZE}
        empty="No shift detail data available."
        initial={NO_FILTERS}
        resetQuery={NO_FILTERS}
        fields={FIELDS}
        columns={COLUMNS}
        cards={[]}
        defaultSort={NO_SORT}
        denseTable
        exportable={false}
        tools={
          // CI3 "Manage Shift Details": the weekly editor for a picked shift (read-only without MANAGE).
          <Link className="zrv-ir-btn zrv-ir-btn--primary" to={ATT_PATHS.subShiftsManage}>
            <OrvexaIcon name="plus" size={16} />
            <span className="zrv-ir-btn__label">Manage Shift Details</span>
          </Link>
        }
        numberOf={(r) => display(r.shiftName)}
        rowKey={(r) => r.uuid}
        summary={(r) => ({
          heading: display(r.shiftName),
          eyebrow: 'Weekly times',
          meta: display(r.status),
          facts: WEEKDAYS.map((name, index) => [name, dayText(r.days?.[index])]),
        })}
      />
    </AttPage>
  )
}
