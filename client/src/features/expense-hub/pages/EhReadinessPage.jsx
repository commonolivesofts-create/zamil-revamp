import { useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { RecruitmentHeader } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { Card, Donut, Twin } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { DetailSection } from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { reportSource } from '@/features/training-hub/pages/catalog/thReportSource.js'
import EhPage from '../components/EhPage.jsx'
import { EhPill } from '../components/EhBits.jsx'
import { useExpenseHub } from '../ExpenseHubContext.js'
import { EH_BREADCRUMB, PREREQUISITE_LABEL } from '../ehFormat.js'
import { PREREQUISITE_CODES } from '../ehRules.js'
import { setupService } from '../services/setupService.js'
import {
  MISSING,
  checkOf,
  contactOf,
  matchReadiness,
  missingCounts,
  missingOf,
  missingText,
  readinessText,
} from './readiness/readinessModel.js'
import '@/styles/expense-hub-setup.css'

const TITLE = 'Employee readiness'
const SUBTITLE =
  'Who cannot claim yet, why, and who can fix it. The data comes from the nightly Oracle HCM and Payables sync.'
const EVERYONE = 'everyone'
const INITIAL = Object.freeze({ search: '', businessUnit: '', status: 'blocked', missing: '' })
const TONES = Object.freeze({
  ACTIVE_ASSIGNMENT: 'bad',
  LINE_MANAGER: 'amber',
  DEFAULT_ACCOUNT: 'primary',
  PAYEE: 'progress',
})
const STATUSES = Object.freeze([
  { value: 'blocked', label: 'Blocked' },
  { value: 'ready', label: 'Ready' },
])

const createSource = () =>
  reportSource(
    (scope) => setupService.readiness({ failingOnly: scope === EVERYONE ? undefined : 'true' }),
    {
      // The blocked employees are a small part of the company: only they are read until needed.
      serverKey: ({ status }) => (status === 'blocked' ? 'blocked' : EVERYONE),
      match: matchReadiness,
      searchText: readinessText,
      valueFor: (row, key) =>
        PREREQUISITE_CODES.includes(key) ? Number(checkOf(row, key)?.ok ?? true) : row[key],
    },
  )

function Requirement({ row, code }) {
  const check = checkOf(row, code)
  if (!check) return '–'
  return (
    <span className={`eh-su-check eh-su-check--${check.ok ? 'ok' : 'bad'}`}>
      <OrvexaIcon name={check.ok ? 'circle-check' : 'circle-x'} size={16} />
      {check.ok ? 'Ready' : 'Missing'}
    </span>
  )
}

const COLUMNS = [
  {
    key: 'fullName',
    label: 'Employee',
    sort: 'fullName',
    text: (row) => `${row.fullName} (${row.personNumber})`,
    render: (row) => (
      <span className="eh-su-who">
        <b>{row.fullName}</b>
        <small>
          {[row.personNumber, row.jobName, row.businessUnit].filter(Boolean).join(' · ')}
        </small>
      </span>
    ),
  },
  ...PREREQUISITE_CODES.map((code) => ({
    key: code,
    label: PREREQUISITE_LABEL[code],
    sort: code,
    text: (row) => (checkOf(row, code)?.ok ? 'Ready' : 'Missing'),
    render: (row) => <Requirement row={row} code={code} />,
  })),
  {
    key: 'ok',
    label: 'Status',
    sort: 'ok',
    width: 110,
    text: (row) => (row.ok ? 'Ready' : 'Blocked'),
    render: (row) => <EhPill tone={row.ok ? 'ok' : 'bad'}>{row.ok ? 'Ready' : 'Blocked'}</EhPill>,
  },
]

const cardsOf = (source) => [
  {
    key: 'status',
    load: async ({ omit }) => {
      const rows = await source.rows(omit(['status', 'missing']))
      const blocked = rows.filter((row) => !row.ok).length
      return { blocked, ready: rows.length - blocked }
    },
    render: (data, { pick }) => (
      <Card index={0} icon="users-round" label="Can they claim?" theme="mint">
        <Twin
          items={[
            {
              key: 'blocked',
              label: 'Blocked',
              icon: 'circle-x',
              tone: 'bad',
              count: data?.blocked,
              ...pick({ status: 'blocked' }),
            },
            {
              key: 'ready',
              label: 'Ready',
              icon: 'circle-check',
              tone: 'ok',
              count: data?.ready,
              ...pick({ status: 'ready', missing: '' }),
            },
          ]}
        />
      </Card>
    ),
  },
  {
    key: 'missing',
    load: async ({ omit }) =>
      missingCounts(await source.rows({ ...omit(['missing']), status: 'blocked' })),
    render: (data, { pick }) => (
      <Card index={1} icon="list-checks" label="What is missing" theme="amber" wide>
        <Donut
          total={data?.reduce((sum, { count }) => sum + count, 0)}
          all={pick({ missing: '' }).onPick}
          unit="to fix"
          items={PREREQUISITE_CODES.map((code, index) => ({
            key: code,
            label: PREREQUISITE_LABEL[code],
            tone: TONES[code],
            count: data?.[index].count,
            ...pick({ status: 'blocked', missing: code }),
          }))}
        />
      </Card>
    ),
  },
]

export default function EhReadinessPage() {
  return (
    <EhPage title={TITLE} bare>
      <Readiness />
    </EhPage>
  )
}

function Readiness() {
  const units = useExpenseHub().me.businessUnits
  return units.length ? <Report units={units} /> : <NoScope />
}

function NoScope() {
  return (
    <div className="zrv-hr zrv-hr--report eh-page">
      <RecruitmentHeader title={TITLE} subtitle={SUBTITLE} breadcrumb={EH_BREADCRUMB} />
      <EmptyState
        icon="building-2"
        title="No business unit to show"
        text="This report covers the business units in your Expense Hub scope, and you have none yet. An Expense Hub administrator adds them in Roles and scope."
      />
    </div>
  )
}

function Report({ units }) {
  const [source] = useState(createSource)
  const [cards] = useState(() => cardsOf(source))
  const fields = useMemo(
    () => [
      {
        key: 'search',
        label: 'Search',
        type: 'search',
        placeholder: 'Name, number, job or requirement',
      },
      {
        key: 'businessUnit',
        label: 'Business unit',
        type: 'select',
        options: units.map((unit) => ({ value: unit, label: unit })),
      },
      { key: 'status', label: 'Status', type: 'select', options: STATUSES },
      {
        key: 'missing',
        label: 'Missing',
        type: 'select',
        options: PREREQUISITE_CODES.map((code) => ({
          value: code,
          label: PREREQUISITE_LABEL[code],
        })),
      },
    ],
    [units],
  )
  return (
    <InsightReport
      variant="eh-su-readiness"
      title={TITLE}
      subtitle={SUBTITLE}
      heading="Employees"
      breadcrumb={EH_BREADCRUMB}
      resourceKey="expense-readiness"
      list={source.list}
      onRefresh={source.reset}
      empty="No employee in this view has a missing prerequisite."
      initial={INITIAL}
      fields={fields}
      columns={COLUMNS}
      cards={cards}
      defaultSort={{ key: 'fullName', order: 'asc' }}
      numberOf={(row) => row.personNumber}
      rowKey={(row) => row.personId}
      summary={(row) => ({
        heading: row.fullName,
        meta: row.jobName,
        pill: row.ok ? undefined : 'Blocked',
        facts: [
          ['Position', row.jobName],
          ['Business unit', row.businessUnit],
          ['Missing', missingText(row)],
        ],
      })}
      renderDetail={(row) => <Requirements row={row} />}
    />
  )
}

function Requirements({ row }) {
  const missing = missingOf(row).length
  return (
    <DetailSection
      label="Requirements"
      icon="list-checks"
      title="Requirements"
      description={
        missing
          ? 'Claims are possible once every requirement is met and the nightly sync has run.'
          : 'Everything is in place.'
      }
    >
      <ul className="eh-su-reqs">
        {row.checks.map((check) => (
          <li key={check.code} className={`eh-su-check--${check.ok ? 'ok' : 'bad'}`}>
            <OrvexaIcon name={check.ok ? 'circle-check' : 'circle-x'} size={18} />
            <div>
              <b>{PREREQUISITE_LABEL[check.code]}</b>
              {check.ok ? (
                <small>Ready</small>
              ) : (
                <>
                  <small>{MISSING[check.code]?.reason ?? check.message}</small>
                  <small>
                    <strong>How to fix:</strong> {MISSING[check.code]?.fix ?? contactOf(check)}
                  </small>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </DetailSection>
  )
}
