import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import {
  Card,
  Foot,
  Hero,
  Rank,
  Ring,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import ThPage from '../components/ThPage.jsx'
import { useTrainingHub } from '../TrainingHubContext.js'
import { REQUIREMENT_LABEL, fmtDateY, levelName, plural } from '../thFormat.js'
import { trainingHubService } from '../trainingHubService.js'
import { byId, loadLookups } from '../trainingHubLookups.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { CatDot, ReqChip } from './skills/skillsBits.jsx'
import {
  Avatar,
  EmptyState,
  LevelPips,
  LevelScale,
  Pager,
  Pill,
  Search,
  SkillsFrame,
  TableCard,
  Ticket,
  Toolbar,
} from './skills/skillsUi.jsx'
import { paginate } from './skills/skillsUtils.js'

// Team skills: a manager's team (two levels; everyone mapped for SKILLS:VIEW without a team) with
// readiness and gaps, and one person's position skills rated L0–L4. Unsaved ratings are kept per
// person while moving between people, and saved per person.
const loadTeam = (signal) => trainingHubService.team(signal)
const LIST_SIZE = 12

/** Share of the target levels reached, as the server computes readiness (100 with no target). */
function readinessOf(rows, levelOf) {
  let need = 0
  let have = 0
  for (const r of rows) {
    if (r.targetLevel <= 0) continue
    need += r.targetLevel
    have += Math.min(r.targetLevel, levelOf(r))
  }
  return need ? Math.round((have / need) * 100) : 100
}

export default function ThTeamPage() {
  return (
    <ThPage
      title="Team skills"
      subtitle="Review your team's readiness and rate their skills against their position profiles."
    >
      <Team />
    </ThPage>
  )
}

function Team() {
  const { me } = useTrainingHub()
  const { can } = usePermissions()
  const team = useResource('training-hub:team', loadTeam, { preserveDataOnError: true })
  const lookups = useResource('training-hub:lookups', loadLookups, { preserveDataOnError: true })
  const [picked, setPicked] = useState(null)
  const [query, setQuery] = useState('')
  const [gapSkill, setGapSkill] = useState(null)
  const [page, setPage] = useState(1)
  // Unsaved ratings per person: { [personId]: { [skillId]: level } }.
  const [drafts, setDrafts] = useState({})
  const skills = useMemo(() => byId(lookups.data?.skills), [lookups.data])
  // Managers rate their own team; without a team only SKILLS:UPDATE may rate (never oneself).
  const mayRate = me.hasTeam || can('TRAINING_HUB.SKILLS:UPDATE')

  const people = useMemo(
    () => [...(team.data ?? [])].sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [team.data],
  )
  const summary = useMemo(() => {
    const tally = new Map()
    let readiness = 0
    let low = 0
    let critical = 0
    for (const p of people) {
      readiness += p.readiness
      if (p.readiness < 60) low += 1
      for (const g of p.gaps) {
        tally.set(g.skillId, (tally.get(g.skillId) ?? 0) + 1)
        if (g.critical) critical += 1
      }
    }
    const top = [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
    return {
      readiness: people.length ? Math.round(readiness / people.length) : 0,
      low,
      critical,
      top,
    }
  }, [people])

  const list = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return people.filter(
      (p) =>
        (!gapSkill || p.gaps.some((g) => g.skillId === gapSkill)) &&
        (!needle ||
          `${p.fullName} ${p.personNumber} ${p.positionName ?? ''} ${p.department ?? ''}`
            .toLowerCase()
            .includes(needle)),
    )
  }, [people, query, gapSkill])

  const ready = team.status === 'ready' && team.data
  // Default to the first person until someone is picked (derived, no effect needed).
  const selected = people.find((p) => p.personId === picked) ?? list[0] ?? people[0] ?? null
  const { visible, pagination } = paginate(list, page, LIST_SIZE)
  const unsaved = (personId) => Object.keys(drafts[personId] ?? {}).length
  const setDraft = useCallback(
    (personId, update) =>
      setDrafts((all) => {
        const next = update(all[personId] ?? {})
        const copy = { ...all }
        if (Object.keys(next).length) copy[personId] = next
        else delete copy[personId]
        return copy
      }),
    [],
  )

  if (team.status === 'ready' && !people.length) {
    return (
      <SkillsFrame>
        <EmptyState icon="users" title="No team members">
          People who report to you, directly or one level below, appear here once they are mapped in
          the HR directory.
        </EmptyState>
      </SkillsFrame>
    )
  }

  return (
    <SkillsFrame>
      {team.status !== 'error' && (
        <section className="zrv-ir-overview" aria-label="Team overview">
          <div className="zrv-ir-overview__slot">
            <Card index={0} icon="chart-bar-decreasing" label="Most common gaps" theme="mint">
              {ready && !summary.top.length ? (
                <Foot>No gaps in the team — everyone meets their position targets.</Foot>
              ) : (
                <Rank
                  items={(ready ? summary.top : [[1], [2], [3]]).map(([skillId, count]) => ({
                    key: skillId,
                    label: ready ? (skills.get(skillId)?.name ?? `Skill ${skillId}`) : '',
                    count: ready ? count : undefined,
                    active: gapSkill === skillId,
                    onPick: ready
                      ? () => {
                          setGapSkill((value) => (value === skillId ? null : skillId))
                          setPage(1)
                        }
                      : undefined,
                  }))}
                />
              )}
            </Card>
          </div>
          <div className="zrv-ir-overview__slot">
            <Card index={1} icon="gauge" label="Average readiness" theme="primary">
              <Ring value={ready ? summary.readiness : undefined} of={100} />
              <Foot>{ready && `Across ${plural(people.length, 'person')}`}</Foot>
            </Card>
          </div>
          <div className="zrv-ir-overview__slot">
            <Card index={2} icon="user-round-x" label="Below 60% ready" theme="amber">
              <Hero
                value={ready ? summary.low : undefined}
                unit={summary.low === 1 ? 'person' : 'people'}
              />
              <Foot>{ready && 'Prioritise them for training nominations'}</Foot>
            </Card>
          </div>
          <div className="zrv-ir-overview__slot">
            <Card index={3} icon="triangle-alert" label="Critical gaps" theme="mint">
              <Hero value={ready ? summary.critical : undefined} unit="across the team" />
              <Foot>{ready && 'Required skills flagged critical in a profile'}</Foot>
            </Card>
          </div>
        </section>
      )}

      <div className="th-hs-split">
        <TableCard
          title="Team members"
          count={
            ready
              ? list.length === people.length
                ? people.length
                : `${list.length} of ${people.length}`
              : undefined
          }
          refreshing={team.refreshing && ready}
          tools={
            <Search
              full
              label="Search team members"
              placeholder="Name, number or position"
              value={query}
              onChange={(value) => {
                setQuery(value)
                setPage(1)
              }}
            />
          }
        >
          {gapSkill && (
            <p className="th-hs-card__desc">
              <button
                type="button"
                className="zrv-ir-btn th-hs-btn-sm"
                onClick={() => setGapSkill(null)}
              >
                Gap: {skills.get(gapSkill)?.name ?? `Skill ${gapSkill}`}
                <OrvexaIcon name="x" size={12} />
              </button>
            </p>
          )}
          <ResourceState
            resource={team}
            label="team"
            loadingVariant="list"
            skeletonRows={6}
            isEmpty={() => false}
          >
            {() =>
              list.length ? (
                <>
                  <ul className="th-hs-list" aria-label="Team members">
                    {visible.map((p) => {
                      const pending = unsaved(p.personId)
                      return (
                        <li key={p.personId}>
                          <button
                            type="button"
                            className="th-hs-item"
                            aria-pressed={selected?.personId === p.personId}
                            onClick={() => setPicked(p.personId)}
                          >
                            <Avatar name={p.fullName} small />
                            <span>
                              <b>{p.fullName}</b>
                              <small>{p.positionName ?? 'No position assigned'}</small>
                            </span>
                            <span className="th-hs-item__end">
                              <span
                                className={`th-hs-item__score${p.readiness < 60 ? ' th-hs-low' : ''}`}
                              >
                                {p.readiness}%
                              </span>
                              {pending > 0 ? (
                                <span className="th-hs-unsaved">{pending} unsaved</span>
                              ) : (
                                <small>{plural(p.gaps.length, 'gap')}</small>
                              )}
                            </span>
                            <span className="zrv-hr-bar" aria-hidden="true">
                              <i style={{ transform: `scaleX(${p.readiness / 100})` }} />
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  <Pager pagination={pagination} onPage={setPage} label="Team member pages" />
                </>
              ) : (
                <EmptyState icon="search-x" title="No team members match">
                  Try another name, or clear the gap filter.
                </EmptyState>
              )
            }
          </ResourceState>
        </TableCard>

        {selected ? (
          <Assess
            key={selected.personId}
            row={selected}
            skills={skills}
            cats={lookups.data?.categories}
            canRate={mayRate && selected.personId !== me.personId}
            draft={drafts[selected.personId] ?? {}}
            setDraft={(update) => setDraft(selected.personId, update)}
            onSaved={team.reload}
          />
        ) : (
          team.status === 'loading' && (
            <TableCard title="Position skills">
              <ResourceState resource={team} label="team member" loadingVariant="table">
                {() => null}
              </ResourceState>
            </TableCard>
          )
        )}
      </div>
    </SkillsFrame>
  )
}

/** One person's position skills with an L0–L4 rating per skill. */
function Assess({ row, skills, cats: categories, canRate, draft, setDraft, onSaved }) {
  const { personId } = row
  const load = useCallback(
    (signal) => trainingHubService.personSkills(personId, signal),
    [personId],
  )
  const data = useResource(`training-hub:skills:person:${personId}`, load, {
    preserveDataOnError: true,
  })
  const action = useAdminAction()
  const [page, setPage] = useState(1)
  const cats = useMemo(() => byId(categories), [categories])

  // Required and optional skills of the approved profile; critical first, then by name.
  const rows = useMemo(
    () =>
      (data.data?.rows ?? [])
        .filter((r) => r.requirement === 'R' || r.requirement === 'O')
        .sort(
          (a, b) =>
            Number(b.critical) - Number(a.critical) ||
            (skills.get(a.skillId)?.name ?? '').localeCompare(skills.get(b.skillId)?.name ?? ''),
        ),
    [data.data, skills],
  )
  const current = useMemo(
    () => new Map((data.data?.rows ?? []).map((r) => [r.skillId, r.currentLevel])),
    [data.data],
  )
  // Only ratings that differ from the saved level count (and are sent).
  const changes = Object.fromEntries(
    Object.entries(draft).filter(([skillId, level]) => current.get(Number(skillId)) !== level),
  )
  const changed = Object.keys(changes).length
  const levelOf = (r) => draft[r.skillId] ?? r.currentLevel
  const gaps = rows.filter((r) => levelOf(r) < r.targetLevel)
  const criticalGaps = gaps.filter((r) => r.critical).length
  const readiness = data.data ? readinessOf(rows, levelOf) : row.readiness

  const rate = (skillId, level) =>
    setDraft((d) => {
      const next = { ...d }
      if (current.get(skillId) === level) delete next[skillId]
      else next[skillId] = level
      return next
    })

  const save = async () => {
    const outcome = await action.run(
      () => trainingHubService.assess({ personId, levels: changes }),
      { success: (r) => `Saved ${plural(r?.changed ?? 0, 'rating')} for ${row.fullName}` },
    )
    if (outcome.status === 'success' || outcome.status === 'unknown') {
      setDraft(() => ({}))
      data.reload()
      onSaved()
    }
  }

  const { visible, pagination } = paginate(rows, page)
  const lastAssessed = data.data?.history?.[0]?.changedAt ?? row.lastAssessed

  return (
    <div className="th-hs-stack">
      <Ticket
        label="Team member"
        name={row.fullName}
        items={[
          { k: 'Employee', v: row.fullName, big: true },
          { k: 'Position', v: row.positionName ?? 'Not assigned' },
          { k: 'Department', v: row.department },
          { k: 'Reports to', v: row.managerName },
        ]}
        refLabel="Employee no."
        refValue={row.personNumber}
      />

      <Toolbar
        label={`${row.fullName} tools`}
        tools={[
          {
            label: 'Discard changes',
            icon: 'rotate-ccw',
            onClick: () => setDraft(() => ({})),
            disabled: !changed || action.pending,
            hidden: !canRate,
          },
          {
            label: 'Refresh',
            icon: 'refresh-cw',
            onClick: data.reload,
            disabled: data.refreshing,
          },
        ]}
      >
        <Link
          className="btn-secondary zrv-hr-btn"
          to={`${TH_PATHS.newRequest}?person=${encodeURIComponent(personId)}`}
        >
          <OrvexaIcon name="user-plus" size={16} />
          <span>Nominate for training</span>
        </Link>
        {canRate && (
          <button
            type="button"
            className="btn-primary zrv-hr-btn"
            disabled={!changed || action.pending}
            onClick={save}
          >
            <OrvexaIcon name="save" size={16} />
            <span className="zrv-hr-btn__label">
              {action.pending
                ? 'Saving…'
                : changed
                  ? `Save ${plural(changed, 'rating')}`
                  : 'Save ratings'}
            </span>
          </button>
        )}
      </Toolbar>

      <section className="th-hs-kpis" aria-label={`${row.fullName} summary`}>
        <div className="zrv-hr-rp-kpi" style={{ '--i': 0 }}>
          <small>{changed ? 'Readiness with changes' : 'Readiness'}</small>
          <b>{readiness}%</b>
          <span>
            {changed ? `Saved: ${row.readiness}%` : `Against the ${row.positionName ?? ''} profile`}
          </span>
        </div>
        <div className="zrv-hr-rp-kpi" style={{ '--i': 1 }}>
          <small>Skill gaps</small>
          <b>{data.data ? gaps.length : row.gaps.length}</b>
          <span>{plural(rows.length, 'profile skill')}</span>
        </div>
        <div className="zrv-hr-rp-kpi" style={{ '--i': 2 }}>
          <small>Critical gaps</small>
          <b>{data.data ? criticalGaps : row.gaps.filter((g) => g.critical).length}</b>
          <span>Close these first</span>
        </div>
        <div className="zrv-hr-rp-kpi" style={{ '--i': 3 }}>
          <small>Last assessed</small>
          <b className="th-hs-kpi-date">{lastAssessed ? fmtDateY(lastAssessed) : '—'}</b>
          <span>{changed ? `${changed} unsaved` : 'All ratings saved'}</span>
        </div>
      </section>

      <TableCard
        title="Position skills"
        count={data.data ? rows.length : undefined}
        refreshing={data.refreshing && Boolean(data.data)}
        tools={<LevelScale />}
      >
        <ResourceState
          resource={data}
          label="this person's skills"
          loadingVariant="table"
          skeletonColumns={4}
          skeletonRows={6}
          skeletonPageChrome={false}
          skeletonTableChrome={false}
          isEmpty={() => false}
        >
          {() =>
            rows.length ? (
              <>
                <div
                  className="zrv-ir-tablewrap"
                  tabIndex={0}
                  role="region"
                  aria-label={`${row.fullName} position skills`}
                  aria-busy={action.pending || undefined}
                >
                  <table className="zrv-report-table th-hs-table">
                    <caption className="zrv-hr-sr">Position skills of {row.fullName}</caption>
                    <thead>
                      <tr>
                        <th scope="col">Skill</th>
                        <th scope="col">Position target</th>
                        <th scope="col">Current level</th>
                        <th scope="col">Gap</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((r) => {
                        const level = levelOf(r)
                        const gap = Math.max(0, r.targetLevel - level)
                        const skill = skills.get(r.skillId)
                        const name = skill?.name ?? `Skill ${r.skillId}`
                        const cat = cats.get(skill?.categoryId)
                        return (
                          <tr
                            key={r.skillId}
                            className={r.skillId in changes ? 'th-hs-row--changed' : undefined}
                          >
                            <td>
                              <span className="th-hs-skill">
                                <CatDot colorIndex={cat?.colorIndex} />
                                <span>
                                  <b>{name}</b>
                                  <small>
                                    {cat?.name ?? 'Uncategorised'}
                                    {r.critical && (
                                      <span className="th-hs-critical"> · Critical</span>
                                    )}
                                  </small>
                                </span>
                              </span>
                            </td>
                            <td>
                              <span className="th-hs-inline">
                                <ReqChip
                                  requirement={r.requirement}
                                  level={r.targetLevel}
                                  critical={r.critical}
                                />
                                <span>
                                  {REQUIREMENT_LABEL[r.requirement]}
                                  <small>Target {levelName(r.targetLevel)}</small>
                                </span>
                              </span>
                            </td>
                            <td>
                              {canRate ? (
                                <LevelPips
                                  name={`th-rate-${personId}-${r.skillId}`}
                                  label={`Current level for ${name}`}
                                  value={level}
                                  target={r.targetLevel}
                                  disabled={action.pending}
                                  onChange={(next) => rate(r.skillId, next)}
                                />
                              ) : (
                                <b>{levelName(level)}</b>
                              )}
                            </td>
                            <td>
                              {gap ? (
                                <Pill tone={r.critical ? 'bad' : 'warn'}>
                                  {plural(gap, 'level')} below
                                </Pill>
                              ) : (
                                <Pill tone="ok">Met</Pill>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <Pager pagination={pagination} onPage={setPage} label="Position skill pages" />
              </>
            ) : (
              <EmptyState icon="clipboard-list" title="No position skills to rate">
                {row.positionName
                  ? `The approved ${row.positionName} profile has no required or optional skills yet.`
                  : 'This person is not mapped to a position yet.'}
              </EmptyState>
            )
          }
        </ResourceState>
        {!canRate && rows.length > 0 && (
          <p className="th-hs-card__desc">
            You can view these levels; the person&apos;s manager or HR rates them.
          </p>
        )}
      </TableCard>
    </div>
  )
}
