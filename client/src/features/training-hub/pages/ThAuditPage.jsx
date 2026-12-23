// Training Hub audit log as an HR InsightReport: the latest decisions and configuration changes
// (GET /audit?q=, newest first, up to 500 entries). The search goes to the server; action, area
// and date filters, sorting, paging and the overview run over the returned entries.
import { useMemo, useState } from 'react'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import {
  Card,
  Columns,
  Donut,
  Foot,
  Hero,
  Hint,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { dayWindows, monthRanges } from '@/features/hr/recruitment/shared/insightDates.js'
import { initials } from '@/features/hr/recruitment/shared/hrFormat.js'
import ThPage from '../components/ThPage.jsx'
import { TH_BREADCRUMB, fmtDateTime } from '../thFormat.js'
import { trainingHubService } from '../trainingHubService.js'
import { reportSource } from './catalog/thReportSource.js'

const DAYS = 7
const TOP_AREAS = 4
const AREA_TONES = Object.freeze(['ok', 'progress', 'amber', 'primary'])
const INITIAL = Object.freeze({ search: '', action: '', entity: '', dateFrom: '', dateTo: '' })
const RIYADH_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' })
const FULL_TIME = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Riyadh',
})

/** The entry's Riyadh business date (YYYY-MM-DD). */
const dayOf = (entry) => (entry.at ? RIYADH_DAY.format(new Date(entry.at)) : '')
const fullTime = (iso) => (iso ? FULL_TIME.format(new Date(iso)) : '—')
const areaLabel = (entity) => {
  const text = String(entity ?? '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
  return text ? text[0].toUpperCase() + text.slice(1) : '—'
}

const createSource = () =>
  reportSource((q) => trainingHubService.audit({ q }), {
    serverKey: (query) => String(query.search ?? '').trim(),
    match: (entry, q) => {
      if (q.action && entry.action !== q.action) return false
      if (q.entity && entry.entity !== q.entity) return false
      if (!q.dateFrom && !q.dateTo) return true
      const day = dayOf(entry)
      return (!q.dateFrom || day >= q.dateFrom) && (!q.dateTo || day <= q.dateTo)
    },
    valueFor: (entry, key) => entry[key] ?? null,
  })

const COLUMNS = [
  {
    key: 'at',
    label: 'When',
    sort: 'at',
    render: (e) => fmtDateTime(e.at),
    text: (e) => fullTime(e.at),
  },
  {
    key: 'name',
    label: 'Who',
    sort: 'byName',
    render: (e) => <b>{e.byName || '—'}</b>,
    text: (e) => e.byName,
  },
  { key: 'action', label: 'Action', sort: 'action', render: (e) => e.action },
  { key: 'entity', label: 'Area', sort: 'entity', render: (e) => areaLabel(e.entity) },
  { key: 'ref', label: 'Reference', render: (e) => e.ref || '—' },
]

// Overview: activity per day this week, who acted, and the busiest areas (a filter); the
// breakdown offers quick date windows.
function insight(source) {
  return [
    {
      key: 'days',
      load: async ({ query, today, count, countIn }) => {
        const days = dayWindows(today, 1, DAYS)
        const [all, ...counts] = await Promise.all([
          count(query),
          ...days.map((day) => countIn(query, day)),
        ])
        return {
          all,
          days: days.map((d, i) => ({ key: d.key, label: d.label, count: counts[i] })),
        }
      },
      render: (data) => (
        <Card
          index={0}
          icon="activity"
          label="Activity this week"
          theme="mint"
          aside={<Hint>{data && `${data.days.at(-1).count} today`}</Hint>}
        >
          <Hero value={data?.all} unit="entries" />
          <Columns items={data?.days} count={DAYS} />
        </Card>
      ),
    },
    {
      key: 'people',
      load: async ({ query }) => {
        const byPerson = new Map()
        for (const entry of await source.rows(query)) {
          const name = entry.byName || 'System'
          byPerson.set(name, (byPerson.get(name) ?? 0) + 1)
        }
        const [top] = [...byPerson].sort((a, b) => b[1] - a[1])
        return { people: byPerson.size, top }
      },
      render: (data) => (
        <Card index={1} icon="users" label="People" theme="primary">
          <Hero value={data?.people} unit="acted" />
          <Foot>
            {data && (data.top ? `Most active: ${data.top[0]} (${data.top[1]})` : 'No activity')}
          </Foot>
        </Card>
      ),
    },
    {
      key: 'areas',
      load: async ({ omit }) => {
        const byArea = new Map()
        for (const entry of await source.rows(omit(['entity']))) {
          byArea.set(entry.entity, (byArea.get(entry.entity) ?? 0) + 1)
        }
        const all = [...byArea.values()].reduce((sum, n) => sum + n, 0)
        return { all, top: [...byArea].sort((a, b) => b[1] - a[1]).slice(0, TOP_AREAS) }
      },
      render: (data, { pick }) => (
        <Card
          index={2}
          icon="layers"
          label="Busiest areas"
          theme="amber"
          className="zrv-ir-ov--appraisal-status"
        >
          <Donut
            total={data?.all}
            all={pick({ entity: '' }).onPick}
            unit="entries"
            unitBelow
            items={(data?.top ?? []).map(([entity, n], index) => ({
              key: entity ?? `area-${index}`,
              label: areaLabel(entity),
              tone: AREA_TONES[index],
              count: n,
              ...pick({ entity }),
            }))}
          />
        </Card>
      ),
    },
  ]
}

function periodGroups(today) {
  const [month] = monthRanges(today, 1)
  return [
    {
      key: 'period',
      title: 'Period',
      tone: 'amber',
      items: [
        { key: 'today', label: 'Today', patch: { dateFrom: today, dateTo: today } },
        {
          key: 'week',
          label: 'Last 7 days',
          patch: { dateFrom: dayWindows(today, DAYS, 1)[0].from, dateTo: today },
        },
        { key: 'month', label: 'This month', patch: { dateFrom: month.from, dateTo: month.to } },
      ],
    },
  ]
}

export default function ThAuditPage() {
  return (
    <ThPage title="Training audit log" bare>
      <AuditReport />
    </ThPage>
  )
}

function AuditReport() {
  const [source] = useState(createSource)
  const [cards] = useState(() => insight(source))
  // The filter choices come from the same (shared) unfiltered load as the report.
  const options = useResource('training-hub:audit:options', () => source.rows({}))
  const fields = useMemo(() => {
    const entries = options.data ?? []
    const distinct = (pick) => [...new Set(entries.map(pick).filter(Boolean))].sort()
    return [
      {
        key: 'search',
        label: 'Search',
        type: 'search',
        placeholder: 'People, actions, references…',
      },
      {
        key: 'action',
        label: 'Action',
        type: 'select',
        options: distinct((e) => e.action).map((value) => ({ value, label: value })),
      },
      {
        key: 'entity',
        label: 'Area',
        type: 'select',
        options: distinct((e) => e.entity).map((value) => ({ value, label: areaLabel(value) })),
      },
      { key: 'dateFrom', label: 'From', type: 'date' },
      { key: 'dateTo', label: 'To', type: 'date' },
    ]
  }, [options.data])

  return (
    <InsightReport
      variant="th-audit"
      title="Training audit log"
      subtitle="The latest decisions and configuration changes in the Training Hub, newest first (up to 500 entries)."
      heading="Recent activity"
      breadcrumb={TH_BREADCRUMB}
      resourceKey="training-hub-audit"
      list={source.list}
      onRefresh={source.reset}
      empty="No audit entries match. Try another name, action or reference, or clear the filters."
      initial={INITIAL}
      fields={fields}
      validate={(draft) => ({
        dateTo:
          draft.dateFrom && draft.dateTo && draft.dateTo < draft.dateFrom
            ? 'The end date cannot be before the start date.'
            : '',
      })}
      columns={COLUMNS}
      cards={cards}
      groups={periodGroups}
      defaultSort={{ key: 'at', order: 'desc' }}
      numberOf={(e) => `Audit #${e.id}`}
      rowKey={(e) => e.id}
      summary={(e) => ({
        heading: e.action,
        eyebrow: areaLabel(e.entity),
        avatar: initials(e.byName || 'System'),
        meta: `${e.byName || 'System'} · ${fmtDateTime(e.at)}`,
        facts: [
          ['When', fullTime(e.at)],
          ['By', e.byName || 'System'],
          ['Action', e.action],
          ['Area', areaLabel(e.entity)],
          ['Reference', e.ref],
          ['Entry no.', String(e.id)],
        ],
      })}
    />
  )
}
