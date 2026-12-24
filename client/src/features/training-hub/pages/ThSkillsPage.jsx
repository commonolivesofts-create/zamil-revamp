import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  Card,
  Distribution,
  Foot,
  Hero,
  Ring,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { downloadCsv, printPdf } from '@/features/hr/recruitment/shared/reportExport.js'
import ThPage from '../components/ThPage.jsx'
import { LevelMeter } from '../components/ThBits.jsx'
import { REQUIREMENT_LABEL, fmtDateY, levelName, plural } from '../thFormat.js'
import { trainingHubService } from '../trainingHubService.js'
import { byId, loadLookups } from '../trainingHubLookups.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { CatDot, ReqChip } from './skills/skillsBits.jsx'
import {
  EmptyState,
  FilterSelect,
  Pager,
  Pill,
  Search,
  SkillsFrame,
  TableCard,
  Ticket,
  Toolbar,
} from './skills/skillsUi.jsx'
import { paginate } from './skills/skillsUtils.js'

// My skills: the signed-in person's levels against their position's approved profile, with the
// readiness, gaps and assessment history, in the HR report layout (overview cards that filter the
// table, report table, CSV / PDF export).
const loadMySkills = (signal) => trainingHubService.mySkills(signal)

/** Measured rows: in the profile as required or optional (U is listed but not measured). */
const isMeasured = (row) => row.requirement === 'R' || row.requirement === 'O'
const isGap = (row) => isMeasured(row) && row.currentLevel < row.targetLevel
/** gaps | on-track | other (not in the profile or not needed). */
const progressOf = (row) => (isGap(row) ? 'gaps' : isMeasured(row) ? 'on-track' : 'other')
const PROGRESS = Object.freeze([
  ['gaps', 'Needs development', 'bad'],
  ['on-track', 'On track', 'ok'],
  ['other', 'Not required', 'draft'],
])
const SOURCE_LABEL = Object.freeze({
  ASSESSMENT: 'Assessment',
  TRAINING: 'Training',
  IMPORT: 'Import',
  SELF: 'Self',
})
const sourceLabel = (code) => SOURCE_LABEL[code] ?? (code ? String(code).toLowerCase() : '—')

function exportColumns(skills, cats) {
  const skill = (r) => skills.get(r.skillId)
  return [
    { label: 'Skill', value: (r) => skill(r)?.name ?? `Skill ${r.skillId}` },
    { label: 'Category', value: (r) => cats.get(skill(r)?.categoryId)?.name ?? '' },
    {
      label: 'Requirement',
      value: (r) =>
        r.requirement
          ? `${REQUIREMENT_LABEL[r.requirement]}${r.critical ? ' (critical)' : ''}`
          : 'Not in profile',
    },
    { label: 'Target level', value: (r) => (isMeasured(r) ? levelName(r.targetLevel) : '') },
    { label: 'Current level', value: (r) => levelName(r.currentLevel) },
    { label: 'Levels to go', value: (r) => (isGap(r) ? r.targetLevel - r.currentLevel : 0) },
    {
      label: 'Last assessed',
      value: (r) => (r.assessedAt ? `${fmtDateY(r.assessedAt)} (${sourceLabel(r.source)})` : ''),
    },
  ]
}

export default function ThSkillsPage() {
  return (
    <ThPage
      title="My skills"
      subtitle="Your current skill levels against the approved profile of your position."
    >
      <MySkills />
    </ThPage>
  )
}

function MySkills() {
  const data = useResource('training-hub:skills:me', loadMySkills, { preserveDataOnError: true })
  const lookups = useResource('training-hub:lookups', loadLookups, { preserveDataOnError: true })
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [progress, setProgress] = useState('')
  const [page, setPage] = useState(1)
  const [historyPage, setHistoryPage] = useState(1)

  const skills = useMemo(() => byId(lookups.data?.skills), [lookups.data])
  const cats = useMemo(() => byId(lookups.data?.categories), [lookups.data])
  const d = data.data
  const ready = data.status === 'ready' && d

  // Category order, then name (stable across reloads).
  const rows = useMemo(() => {
    const order = (r) => cats.get(skills.get(r.skillId)?.categoryId)?.sortOrder ?? 9999
    const name = (r) => skills.get(r.skillId)?.name ?? ''
    return [...(d?.rows ?? [])].sort(
      (a, b) => order(a) - order(b) || name(a).localeCompare(name(b)),
    )
  }, [d, skills, cats])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return rows.filter((row) => {
      const skill = skills.get(row.skillId)
      if (category && String(skill?.categoryId ?? '') !== category) return false
      if (progress && progressOf(row) !== progress) return false
      if (!needle) return true
      const text = `${skill?.name ?? ''} ${skill?.code ?? ''} ${cats.get(skill?.categoryId)?.name ?? ''}`
      return text.toLowerCase().includes(needle)
    })
  }, [rows, skills, cats, query, category, progress])

  const tally = useMemo(() => {
    const count = { gaps: 0, 'on-track': 0, other: 0, critical: 0 }
    for (const row of rows) {
      count[progressOf(row)] += 1
      if (isGap(row) && row.critical) count.critical += 1
    }
    return count
  }, [rows])

  const reset = (setter) => (value) => {
    setter(value)
    setPage(1)
  }
  const pickProgress = (value) => reset(setProgress)(progress === value ? '' : value)
  const columns = () => exportColumns(skills, cats)
  const exportCsv = () => downloadCsv(filtered, columns(), 'my_skills')
  const exportPdf = () => printPdf(filtered, columns(), 'My skills')

  const { visible, pagination } = paginate(filtered, page)
  const history = d?.history ?? []
  const historyView = paginate(history, historyPage)
  const lastChange = history[0]
  const person = d?.person

  return (
    <SkillsFrame>
      <Toolbar
        label="My skills tools"
        tools={[
          {
            label: 'Refresh',
            icon: 'refresh-cw',
            onClick: () => {
              data.reload()
              lookups.reload()
            },
            disabled: data.refreshing,
          },
          { label: 'Export CSV', icon: 'download', onClick: exportCsv, disabled: !filtered.length },
          {
            label: 'Export PDF',
            icon: 'file-text',
            onClick: exportPdf,
            disabled: !filtered.length,
          },
        ]}
      >
        <Link className="btn-primary zrv-hr-btn" to={TH_PATHS.catalog}>
          <OrvexaIcon name="graduation-cap" size={16} />
          <span className="zrv-hr-btn__label">Find training for my gaps</span>
        </Link>
      </Toolbar>

      {ready && (
        <Ticket
          label="Employee"
          name={person?.fullName}
          items={[
            { k: 'Employee', v: person?.fullName, big: true },
            { k: 'Position', v: person?.positionName ?? 'Not assigned' },
            { k: 'Department', v: person?.department },
            { k: 'Reports to', v: d.managerName },
          ]}
          refLabel="Employee no."
          refValue={person?.personNumber}
        />
      )}

      {data.status !== 'error' && (
        <section className="zrv-ir-overview" aria-label="Skills overview">
          <div className="zrv-ir-overview__slot">
            <Card index={0} icon="list-checks" label="Skill progress" theme="mint">
              <Distribution
                total={ready ? rows.length : undefined}
                all={() => reset(setProgress)('')}
                items={PROGRESS.map(([key, label, tone]) => ({
                  key,
                  label,
                  tone,
                  count: ready ? tally[key] : undefined,
                  active: progress === key,
                  onPick: () => pickProgress(key),
                }))}
              />
            </Card>
          </div>
          <div className="zrv-ir-overview__slot">
            <Card index={1} icon="gauge" label="Readiness" theme="primary">
              <Ring value={ready ? d.readiness : undefined} of={100} />
              <Foot>
                {ready &&
                  (person?.positionName
                    ? `Against the ${person.positionName} profile`
                    : 'No position assigned yet')}
              </Foot>
            </Card>
          </div>
          <div className="zrv-ir-overview__slot">
            <Card index={2} icon="target" label="Skill gaps" theme="amber">
              <Hero
                value={ready ? tally.gaps : undefined}
                unit={tally.gaps === 1 ? 'skill below target' : 'skills below target'}
              />
              <Foot>
                {ready &&
                  (tally.critical
                    ? `${plural(tally.critical, 'critical gap')} to close first`
                    : 'No critical gaps')}
              </Foot>
            </Card>
          </div>
          <div className="zrv-ir-overview__slot">
            <Card index={3} icon="history" label="Assessments" theme="mint">
              <Hero value={ready ? history.length : undefined} unit="level changes" />
              <Foot>
                {ready &&
                  (lastChange
                    ? `Last change ${fmtDateY(lastChange.changedAt)} by ${lastChange.byName}`
                    : 'Not assessed yet')}
              </Foot>
            </Card>
          </div>
        </section>
      )}

      <TableCard
        title="Skill profile"
        count={ready ? `${filtered.length} of ${rows.length}` : undefined}
        refreshing={data.refreshing && ready}
        tools={
          <>
            <Search
              label="Search skills"
              placeholder="Skill, code or category"
              value={query}
              onChange={reset(setQuery)}
            />
            <FilterSelect label="Category" value={category} onChange={reset(setCategory)}>
              <option value="">All categories</option>
              {(lookups.data?.categories ?? []).map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </FilterSelect>
          </>
        }
      >
        <ResourceState
          resource={data}
          label="your skills"
          loadingVariant="table"
          skeletonColumns={6}
          skeletonRows={6}
          skeletonPageChrome={false}
          skeletonTableChrome={false}
          isEmpty={() => false}
        >
          {() =>
            visible.length ? (
              <>
                <div className="zrv-ir-tablewrap" tabIndex={0} role="region" aria-label="My skills">
                  <table className="zrv-report-table th-hs-table">
                    <caption className="zrv-hr-sr">My skills</caption>
                    <thead>
                      <tr>
                        <th scope="col">Skill</th>
                        <th scope="col">Requirement</th>
                        <th scope="col">Current level</th>
                        <th scope="col">Progress</th>
                        <th scope="col">Last assessed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((r) => (
                        <SkillRow key={r.skillId} row={r} skills={skills} cats={cats} />
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager pagination={pagination} onPage={setPage} label="My skills pages" />
              </>
            ) : rows.length ? (
              <EmptyState
                icon="search-x"
                title="No skills match these filters"
                action={
                  <button
                    type="button"
                    className="zrv-ir-btn"
                    onClick={() => {
                      setQuery('')
                      setCategory('')
                      setProgress('')
                      setPage(1)
                    }}
                  >
                    <OrvexaIcon name="rotate-ccw" size={15} /> Clear filters
                  </button>
                }
              >
                Try another search, category or progress filter.
              </EmptyState>
            ) : (
              <EmptyState icon="clipboard-list" title="No skills in your profile yet">
                {person?.positionName
                  ? 'Your position profile has no skills yet. HR or the profile owner adds them in the Job Skills Matrix.'
                  : 'You are not mapped to a position yet. HR maps employees to positions in Training Hub setup.'}
              </EmptyState>
            )
          }
        </ResourceState>
      </TableCard>

      {ready && (
        <TableCard title="Assessment history" count={history.length || undefined}>
          {history.length ? (
            <>
              <div
                className="zrv-ir-tablewrap"
                tabIndex={0}
                role="region"
                aria-label="Assessment history"
              >
                <table className="zrv-report-table th-hs-table">
                  <caption className="zrv-hr-sr">Assessment history</caption>
                  <thead>
                    <tr>
                      <th scope="col">Skill</th>
                      <th scope="col">Change</th>
                      <th scope="col">Source</th>
                      <th scope="col">Changed</th>
                      <th scope="col">By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyView.visible.map((h, i) => (
                      <tr key={`${h.skillId}-${h.changedAt}-${i}`}>
                        <td>
                          <b>{skills.get(h.skillId)?.name ?? `Skill ${h.skillId}`}</b>
                        </td>
                        <td>
                          <span className="th-hs-inline">
                            L{h.fromLevel}
                            <OrvexaIcon
                              name={h.toLevel >= h.fromLevel ? 'trending-up' : 'trending-down'}
                              size={14}
                            />
                            <b>L{h.toLevel}</b>
                          </span>
                        </td>
                        <td>
                          <Pill tone={h.source === 'TRAINING' ? 'ok' : 'info'}>
                            {sourceLabel(h.source)}
                          </Pill>
                        </td>
                        <td>{fmtDateY(h.changedAt)}</td>
                        <td>{h.byName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager
                pagination={historyView.pagination}
                onPage={setHistoryPage}
                label="Assessment history pages"
              />
            </>
          ) : (
            <EmptyState icon="history" title="No assessment history yet">
              Level changes from manager assessments and completed training appear here.
            </EmptyState>
          )}
        </TableCard>
      )}
    </SkillsFrame>
  )
}

function SkillRow({ row: r, skills, cats }) {
  const skill = skills.get(r.skillId)
  const cat = cats.get(skill?.categoryId)
  const progress = progressOf(r)
  const toGo = r.targetLevel - r.currentLevel
  return (
    <tr>
      <td>
        <span className="th-hs-skill">
          <CatDot colorIndex={cat?.colorIndex} />
          <span>
            <b>{skill?.name ?? `Skill ${r.skillId}`}</b>
            <small>{cat?.name ?? 'Uncategorised'}</small>
          </span>
        </span>
      </td>
      <td>
        <span className="th-hs-inline">
          <ReqChip
            requirement={r.requirement}
            level={isMeasured(r) ? r.targetLevel : 0}
            critical={r.critical}
          />
          <span>
            {r.requirement ? REQUIREMENT_LABEL[r.requirement] : 'Not in profile'}
            {r.critical && <small className="th-hs-critical">Critical</small>}
          </span>
        </span>
      </td>
      <td>
        <span className="th-hs-inline">
          <LevelMeter current={r.currentLevel} target={isMeasured(r) ? r.targetLevel : 0} />
          {levelName(r.currentLevel)}
        </span>
      </td>
      <td>
        {progress === 'gaps' ? (
          <Pill tone={r.critical ? 'bad' : 'warn'}>{plural(toGo, 'level')} to go</Pill>
        ) : progress === 'on-track' ? (
          <Pill tone="ok">On track</Pill>
        ) : (
          <Pill>Not required</Pill>
        )}
      </td>
      <td>
        {r.assessedAt ? fmtDateY(r.assessedAt) : <span className="th-hs-muted">Not assessed</span>}
        {r.assessedAt && <small>{sourceLabel(r.source)}</small>}
      </td>
    </tr>
  )
}
