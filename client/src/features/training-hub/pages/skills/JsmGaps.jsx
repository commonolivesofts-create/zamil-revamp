// Job Skills Matrix → Gap analysis: people against their position's approved profile, the most
// common gaps (pick one to narrow the list) and a CSV export.
import { useCallback, useMemo, useState } from 'react'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { Card, Foot, Rank } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { downloadCsv } from '@/features/hr/recruitment/shared/reportExport.js'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { trainingHubService } from '../../trainingHubService.js'
import { byId } from '../../trainingHubLookups.js'
import {
  Avatar,
  EmptyState,
  FilterSelect,
  Pager,
  Pill,
  ReadinessBar,
  Search,
  TableCard,
} from './skillsUi.jsx'
import { paginate } from './skillsUtils.js'

const SHOWN_GAPS = 5

export default function JsmGaps({ positions, lookups }) {
  const [pos, setPos] = useState('')
  const [query, setQuery] = useState('')
  const [gapSkill, setGapSkill] = useState(null)
  const [page, setPage] = useState(1)
  const load = useCallback(
    (signal) => trainingHubService.gaps(pos ? Number(pos) : undefined, signal),
    [pos],
  )
  const gaps = useResource(`training-hub:gaps:${pos}`, load, { keepPreviousData: true })
  const skills = useMemo(() => byId(lookups.data?.skills), [lookups.data])
  const nameOf = (skillId) => skills.get(skillId)?.name ?? `Skill ${skillId}`

  // Lowest readiness first: who needs attention most.
  const sorted = useMemo(
    () =>
      [...(gaps.data ?? [])].sort(
        (a, b) => a.readiness - b.readiness || a.fullName.localeCompare(b.fullName),
      ),
    [gaps.data],
  )
  const tally = useMemo(() => {
    const t = new Map()
    for (const p of sorted)
      for (const x of p.gaps) {
        const v = t.get(x.skillId) ?? { n: 0, crit: 0 }
        v.n += 1
        if (x.critical) v.crit += 1
        t.set(x.skillId, v)
      }
    return [...t.entries()].sort((a, b) => b[1].crit - a[1].crit || b[1].n - a[1].n).slice(0, 8)
  }, [sorted])
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return sorted.filter(
      (p) =>
        (!gapSkill || p.gaps.some((g) => g.skillId === gapSkill)) &&
        (!needle ||
          `${p.fullName} ${p.personNumber} ${p.positionName ?? ''}`.toLowerCase().includes(needle)),
    )
  }, [sorted, query, gapSkill])
  const { visible, pagination } = paginate(filtered, page)
  const ready = gaps.status === 'ready' && gaps.data
  const average = sorted.length
    ? Math.round(sorted.reduce((sum, p) => sum + p.readiness, 0) / sorted.length)
    : 0

  const exportCsv = () =>
    downloadCsv(
      filtered,
      [
        { label: 'Employee number', value: (p) => p.personNumber },
        { label: 'Employee', value: (p) => p.fullName },
        { label: 'Position', value: (p) => p.positionName ?? '' },
        { label: 'Readiness %', value: (p) => p.readiness },
        { label: 'Gaps', value: (p) => p.gaps.length },
        { label: 'Critical gaps', value: (p) => p.gaps.filter((g) => g.critical).length },
        {
          label: 'Gap detail',
          value: (p) =>
            p.gaps.map((g) => `${nameOf(g.skillId)} L${g.current}→L${g.target}`).join('; '),
        },
      ],
      'skill_gaps',
    )

  return (
    <div className="th-hs-split th-hs-split--end">
      <TableCard
        title="People and their gaps"
        count={
          ready
            ? `${filtered.length} ${filtered.length === 1 ? 'person' : 'people'} · ${average}% average readiness`
            : undefined
        }
        refreshing={gaps.refreshing && Boolean(ready)}
        description="Measured against each position's approved profile, lowest readiness first."
        tools={
          <>
            <Search
              label="Search people"
              placeholder="Name, number or position"
              value={query}
              onChange={(value) => {
                setQuery(value)
                setPage(1)
              }}
            />
            <FilterSelect
              label="Position"
              value={pos}
              onChange={(value) => {
                setPos(value)
                setGapSkill(null)
                setPage(1)
              }}
            >
              <option value="">All positions</option>
              {positions.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                </option>
              ))}
            </FilterSelect>
            <button
              type="button"
              className="zrv-ir-btn"
              onClick={exportCsv}
              disabled={!filtered.length}
            >
              <OrvexaIcon name="download" size={15} /> Export CSV
            </button>
          </>
        }
      >
        {gapSkill && (
          <p className="th-hs-card__desc">
            <button
              type="button"
              className="zrv-ir-btn th-hs-btn-sm"
              onClick={() => setGapSkill(null)}
            >
              Gap: {nameOf(gapSkill)}
              <OrvexaIcon name="x" size={12} />
            </button>
          </p>
        )}
        <ResourceState
          resource={gaps}
          label="gap analysis"
          loadingVariant="table"
          skeletonColumns={4}
          skeletonPageChrome={false}
          skeletonTableChrome={false}
          isEmpty={() => false}
        >
          {() =>
            visible.length ? (
              <>
                <div
                  className="zrv-ir-tablewrap"
                  tabIndex={0}
                  role="region"
                  aria-label="People and their gaps"
                >
                  <table className="zrv-report-table th-hs-table">
                    <caption className="zrv-hr-sr">People and their gaps</caption>
                    <thead>
                      <tr>
                        <th scope="col">Employee</th>
                        <th scope="col">Position</th>
                        <th scope="col">Readiness</th>
                        <th scope="col">Gaps (current → target)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((p) => (
                        <tr key={p.personId}>
                          <td>
                            <span className="th-hs-skill">
                              <Avatar name={p.fullName} small />
                              <span>
                                <b>{p.fullName}</b>
                                <small>#{p.personNumber}</small>
                              </span>
                            </span>
                          </td>
                          <td>{p.positionName ?? '—'}</td>
                          <td>
                            <ReadinessBar value={p.readiness} label={`${p.fullName} readiness`} />
                          </td>
                          <td>
                            {p.gaps.length ? (
                              <span className="th-hs-inline">
                                {p.gaps.slice(0, SHOWN_GAPS).map((x) => (
                                  <Pill key={x.skillId} tone={x.critical ? 'bad' : 'warn'}>
                                    {nameOf(x.skillId)} L{x.current}→L{x.target}
                                  </Pill>
                                ))}
                                {p.gaps.length > SHOWN_GAPS && (
                                  <Pill>+{p.gaps.length - SHOWN_GAPS} more</Pill>
                                )}
                              </span>
                            ) : (
                              <Pill tone="ok">No gaps</Pill>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager pagination={pagination} onPage={setPage} label="Gap analysis pages" />
              </>
            ) : (
              <EmptyState
                icon="users"
                title={sorted.length ? 'No people match' : 'No people to show'}
              >
                {sorted.length
                  ? 'Try another search, or clear the gap filter.'
                  : 'Nobody is mapped to these positions yet.'}
              </EmptyState>
            )
          }
        </ResourceState>
      </TableCard>

      <div className="th-hs-stack">
        <Card index={0} icon="chart-bar-decreasing" label="Most common gaps" theme="amber">
          {ready && !tally.length ? (
            <Foot>No gaps — everyone meets their position targets.</Foot>
          ) : (
            <Rank
              items={(ready ? tally : [[1], [2], [3], [4]]).map(([skillId, v]) => ({
                key: skillId,
                label: ready ? `${nameOf(skillId)}${v.crit ? ` (${v.crit} critical)` : ''}` : '',
                count: ready ? v.n : undefined,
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
          {ready && tally.length > 0 && (
            <Foot>
              Where training would help most. Select a skill to list the people who need it.
            </Foot>
          )}
        </Card>
      </div>
    </div>
  )
}
