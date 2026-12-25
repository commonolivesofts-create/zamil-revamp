// My assessments: the tests and results of the caller's training sessions as an HR InsightReport
// (GET /assessments returns them all; filtered, counted and paged here). An open test starts from
// its drawer and is taken in the HR exam workspace (catalog/ExamWorkspace.jsx).
import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import {
  Card,
  Distribution,
  Foot,
  Hero,
  Hint,
  Ring,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import ThPage from '../components/ThPage.jsx'
import { TH_BREADCRUMB, fmtDateY } from '../thFormat.js'
import { trainingHubService } from '../trainingHubService.js'
import ExamWorkspace from './catalog/ExamWorkspace.jsx'
import { Tone } from './catalog/SessionBits.jsx'
import { overlaps, reportSource } from './catalog/thReportSource.js'

const STATES = Object.freeze(['open', 'marking', 'released', 'notready'])
const STATE = Object.freeze({
  open: { label: 'Ready to take', tone: 'warn', bar: 'amber' },
  marking: { label: 'Awaiting practical mark', tone: 'muted', bar: 'progress' },
  released: { label: 'Result released', tone: 'ok', bar: 'ok' },
  notready: { label: 'Not open yet', tone: 'muted', bar: 'primary' },
})
const INITIAL = Object.freeze({ search: '', state: '', result: '', dateFrom: '', dateTo: '' })
const FIELDS = [
  { key: 'search', label: 'Search', type: 'search', placeholder: 'Session or skill' },
  {
    key: 'state',
    label: 'Status',
    type: 'select',
    options: STATES.map((value) => ({ value, label: STATE[value].label })),
  },
  { key: 'dateFrom', label: 'Session from', type: 'date' },
  { key: 'dateTo', label: 'Session to', type: 'date' },
]

const resultOf = (a) => (a.passed == null ? '' : a.passed ? 'passed' : 'failed')
const statePill = (a) => (
  <Tone tone={STATE[a.state]?.tone ?? 'muted'}>{STATE[a.state]?.label ?? a.state}</Tone>
)
const resultPill = (a) =>
  a.passed == null ? (
    '—'
  ) : (
    <Tone tone={a.passed ? 'ok' : 'bad'}>{a.passed ? 'Passed' : 'Not passed'}</Tone>
  )
const theory = (a) => (a.theory == null ? '—' : `${a.theory}%`)
const practical = (a) => (a.practical == null ? '—' : `${a.practical}/10`)
const passMark = (a) =>
  `Theory ${a.passTheory}%${a.passPractical != null ? ` · Practical ${a.passPractical}/10` : ''}`

const createSource = () =>
  reportSource(() => trainingHubService.assessments(), {
    match: (a, q) =>
      (!q.state || a.state === q.state) &&
      (!q.result || resultOf(a) === q.result) &&
      overlaps(a.session?.startDate, a.session?.endDate, q.dateFrom, q.dateTo),
    searchText: (a) => `${a.session?.title ?? ''} ${a.session?.skillName ?? ''}`,
    valueFor: (a, key) =>
      key === 'title'
        ? a.session?.title
        : key === 'startDate'
          ? a.session?.startDate
          : (a[key] ?? null),
  })

const COLUMNS = [
  {
    key: 'name',
    label: 'Session',
    sort: 'title',
    render: (a) => a.session.title,
    sub: (a) => a.session.skillName,
    subLabel: 'Skill',
  },
  {
    key: 'date',
    label: 'Session date',
    sort: 'startDate',
    render: (a) => fmtDateY(a.session.startDate),
  },
  {
    key: 'state',
    label: 'Status',
    sort: 'state',
    render: statePill,
    text: (a) => STATE[a.state]?.label,
  },
  { key: 'theory', label: 'Theory', sort: 'theory', render: theory },
  { key: 'practical', label: 'Practical', sort: 'practical', render: practical },
  {
    key: 'outcome',
    label: 'Result',
    render: resultPill,
    text: (a) => (a.passed == null ? '' : a.passed ? 'Passed' : 'Not passed'),
  },
]

// Overview: where my assessments are (a filter), what is ready to take, and my pass rate;
// the breakdown filters released results by outcome.
function insight() {
  return [
    {
      key: 'states',
      load: async ({ omit, count }) => {
        const base = omit(['state'])
        const [all, ...parts] = await Promise.all([
          count(base),
          ...STATES.map((state) => count({ ...base, state })),
        ])
        return { all, parts }
      },
      render: (data, { pick }) => (
        <Card
          index={0}
          icon="clipboard-check"
          label="My assessments"
          theme="mint"
          aside={<Hint>{data && `${data.parts[0]} ready`}</Hint>}
        >
          <Hero value={data?.all} unit="assessments" />
          <Distribution
            total={data?.all}
            all={pick({ state: '' }).onPick}
            items={STATES.map((state, index) => ({
              key: state,
              label: STATE[state].label,
              tone: STATE[state].bar,
              count: data?.parts[index],
              ...pick({ state }),
            }))}
          />
        </Card>
      ),
    },
    {
      key: 'open',
      load: ({ query, count }) => count({ ...query, state: 'open' }),
      render: (open, { pick }) => (
        <Card index={1} icon="pencil-line" label="Ready to take" theme="amber">
          <Hero value={open} unit={open === 1 ? 'test' : 'tests'} />
          {open > 0 ? (
            <button
              type="button"
              className="zrv-ir-btn th-hrc-card-link"
              aria-pressed={pick({ state: 'open' }).active}
              onClick={pick({ state: 'open' }).onPick}
            >
              {pick({ state: 'open' }).active ? 'Show all' : 'Show tests to take'}
            </button>
          ) : (
            <Foot>{open !== undefined && 'Nothing to take right now.'}</Foot>
          )}
        </Card>
      ),
    },
    {
      key: 'passRate',
      load: async ({ query, count }) => {
        const [passed, failed] = await Promise.all([
          count({ ...query, result: 'passed' }),
          count({ ...query, result: 'failed' }),
        ])
        return { passed, results: passed + failed }
      },
      render: (data) => (
        <Card index={2} icon="award" label="Pass rate" theme="primary">
          <Ring value={data?.passed} of={data?.results} />
          <Foot>
            {data &&
              (data.results
                ? `${data.passed} of ${data.results} results passed`
                : 'No results released yet')}
          </Foot>
        </Card>
      ),
    },
  ]
}

const GROUPS = [
  {
    key: 'result',
    title: 'Result',
    tone: 'primary',
    items: [
      { key: 'passed', label: 'Passed', patch: { result: 'passed' } },
      { key: 'failed', label: 'Not passed', patch: { result: 'failed' } },
    ],
  },
]

export default function ThAssessmentsPage() {
  return (
    <ThPage title="Assessments" bare>
      <Assessments />
    </ThPage>
  )
}

function Assessments() {
  const [taking, setTaking] = useState(null)
  if (taking)
    return (
      <ExamWorkspace
        assessment={taking}
        onLeave={() => setTaking(null)}
        onDone={() => setTaking(null)}
      />
    )
  return <AssessmentReport onTake={setTaking} />
}

function AssessmentReport({ onTake }) {
  const [source] = useState(createSource)
  const [cards] = useState(insight)
  return (
    <InsightReport
      variant="th-assessments"
      title="Assessments"
      subtitle="Tests and results from your training sessions."
      heading="My assessments"
      breadcrumb={TH_BREADCRUMB}
      resourceKey="training-hub-assessments"
      list={source.list}
      onRefresh={source.reset}
      exportable={false}
      empty="No assessments here yet. A test appears once your attendance is confirmed and the trainer opens it."
      initial={INITIAL}
      fields={FIELDS}
      columns={COLUMNS}
      cards={cards}
      groups={GROUPS}
      defaultSort={{ key: 'startDate', order: 'desc' }}
      numberOf={(a) => `Assessment #${a.requestId}`}
      rowKey={(a) => a.requestId}
      summary={(a) => ({
        heading: a.session.title,
        eyebrow: a.session.skillName,
        meta: fmtDateY(a.session.startDate),
        pill: statePill(a),
        facts: [
          ['Session date', fmtDateY(a.session.startDate)],
          ['Skill', a.session.skillName],
          ['Pass mark', passMark(a)],
          ['Questions', a.questions?.length ? String(a.questions.length) : null],
          ['Theory score', theory(a)],
          ['Practical score', practical(a)],
          ['Result', a.passed == null ? 'Not released' : a.passed ? 'Passed' : 'Not passed'],
          ['Status', STATE[a.state]?.label ?? a.state],
        ],
        timing:
          a.state === 'open'
            ? { tone: 'warn', text: 'Ready to take · one attempt, answers are final' }
            : a.state === 'marking'
              ? { tone: 'calm', text: 'Theory submitted · waiting for the practical mark' }
              : null,
      })}
      drawerActions={(a) =>
        a.state === 'open' && (
          <button
            type="button"
            className="zrv-ir-btn zrv-ir-btn--primary"
            onClick={() => onTake(a)}
          >
            <OrvexaIcon name="play" size={16} />
            Start test
          </button>
        )
      }
    />
  )
}
