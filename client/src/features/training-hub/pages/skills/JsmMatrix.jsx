// Job Skills Matrix → Matrix: position × skill grid of the draft profiles. A position heading
// opens its profile.
import { useMemo, useState } from 'react'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { trainingHubService } from '../../trainingHubService.js'
import { byId } from '../../trainingHubLookups.js'
import { CatDot, ReqChip } from './skillsBits.jsx'
import { EmptyState, FilterSelect, Search, TableCard } from './skillsUi.jsx'

const loadMatrix = (signal) => trainingHubService.matrix(signal)
const STATUS_TEXT = Object.freeze({
  APPROVED: 'Approved',
  PENDING: 'Pending HR',
  RETURNED: 'Returned',
  DRAFT: 'Draft',
})

export default function JsmMatrix({ lookups, onOpen }) {
  const matrix = useResource('training-hub:matrix', loadMatrix, { preserveDataOnError: true })
  const [cat, setCat] = useState('')
  const [skillQuery, setSkillQuery] = useState('')
  const [positionQuery, setPositionQuery] = useState('')
  const L = lookups.data
  const cats = useMemo(() => byId(L?.categories), [L])
  const m = matrix.data

  // Skills used by at least one profile (retired ones too: they still need replacing).
  const skills = useMemo(() => {
    if (!m) return []
    const needle = skillQuery.trim().toLowerCase()
    return (L?.skills ?? []).filter(
      (s) =>
        (!cat || String(s.categoryId) === cat) &&
        (!needle || `${s.name} ${s.code}`.toLowerCase().includes(needle)) &&
        m.positions.some((p) => m.cells[p.id]?.[s.id]),
    )
  }, [m, L, cat, skillQuery])
  const positions = useMemo(() => {
    const needle = positionQuery.trim().toLowerCase()
    return (m?.positions ?? []).filter((p) => !needle || p.name.toLowerCase().includes(needle))
  }, [m, positionQuery])

  return (
    <TableCard
      title="Position × skill matrix"
      count={m ? `${skills.length} skills · ${positions.length} positions` : undefined}
      refreshing={matrix.refreshing && Boolean(m)}
      description="Draft profiles, as their owners are editing them. Select a position to open its profile."
      tools={
        <>
          <span className="th-hs-mix-legend" aria-label="Legend">
            <span>
              <ReqChip requirement="R" /> Required
            </span>
            <span>
              <ReqChip requirement="O" /> Optional
            </span>
            <span>
              <ReqChip requirement="U" /> Not needed
            </span>
            <span>Number = target level · ★ critical</span>
          </span>
          <Search
            label="Filter skills"
            placeholder="Filter skills"
            value={skillQuery}
            onChange={setSkillQuery}
          />
          <Search
            label="Filter positions"
            placeholder="Filter positions"
            value={positionQuery}
            onChange={setPositionQuery}
          />
          <FilterSelect label="Category" value={cat} onChange={setCat}>
            <option value="">All categories</option>
            {(L?.categories ?? []).map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </FilterSelect>
        </>
      }
    >
      <ResourceState
        resource={matrix}
        label="matrix"
        loadingVariant="table"
        skeletonPageChrome={false}
        skeletonTableChrome={false}
        isEmpty={() => false}
      >
        {() =>
          !skills.length || !positions.length ? (
            <EmptyState icon="grid-3x3" title="Nothing to show">
              {m.positions.length
                ? 'No profile uses a skill that matches these filters.'
                : 'Create positions and add skills to their profiles to fill the matrix.'}
            </EmptyState>
          ) : (
            <div
              className="th-hs-matrix-wrap"
              tabIndex={0}
              role="region"
              aria-label="Position by skill matrix"
            >
              <table className="th-hs-matrix">
                <caption className="zrv-hr-sr">Position by skill matrix</caption>
                <thead>
                  <tr>
                    <th scope="col">Skill</th>
                    {positions.map((p) => (
                      <th key={p.id} scope="col">
                        <button
                          type="button"
                          className="th-hs-matrix__pos"
                          title={`Open the ${p.name} profile`}
                          onClick={() => onOpen(p.id)}
                        >
                          <span>{p.name}</span>
                          <small>
                            {[
                              p.grade,
                              STATUS_TEXT[p.status] ?? p.status,
                              p.versionNo ? `v${p.versionNo}` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {skills.map((s) => (
                    <tr key={s.id}>
                      <th scope="row">
                        <span className="th-hs-skill">
                          <CatDot colorIndex={cats.get(s.categoryId)?.colorIndex} />
                          <span>
                            <b>{s.name}</b>
                            <small className="th-hs-muted">
                              {cats.get(s.categoryId)?.name ?? 'Uncategorised'}
                              {!s.active && <span className="th-hs-critical"> · Retired</span>}
                            </small>
                          </span>
                        </span>
                      </th>
                      {positions.map((p) => {
                        const c = m.cells[p.id]?.[s.id]
                        return (
                          <td key={p.id}>
                            {c ? (
                              <ReqChip
                                requirement={c.requirement}
                                level={c.targetLevel}
                                critical={c.critical}
                              />
                            ) : (
                              <span
                                className="th-hs-muted"
                                aria-label={`Not in the ${p.name} profile`}
                              >
                                ·
                              </span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </ResourceState>
    </TableCard>
  )
}
