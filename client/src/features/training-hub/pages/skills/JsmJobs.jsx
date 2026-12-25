// Job Skills Matrix → Fusion job mapping: each Fusion job maps to one position; unmapped jobs can
// be imported as draft positions. Changes need SETUP:MANAGE (SETUP:VIEW sees it read-only).
import { useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import {
  ConfirmDialog,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { plural } from '../../thFormat.js'
import { trainingHubService } from '../../trainingHubService.js'
import { EmptyState, Pager, Pill, Search, TableCard } from './skillsUi.jsx'
import { paginate } from './skillsUtils.js'

const loadJobs = (signal) => trainingHubService.jobs(signal)

export default function JsmJobs({ positions, canManage, onChanged }) {
  const jobs = useResource('training-hub:jobs', loadJobs, { preserveDataOnError: true })
  const action = useAdminAction()
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [unmappedOnly, setUnmappedOnly] = useState(false)
  const [confirmImport, setConfirmImport] = useState(false)
  const all = useMemo(() => jobs.data ?? [], [jobs.data])
  const unmapped = all.filter((j) => !j.positionId)
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return all.filter(
      (j) =>
        (!unmappedOnly || !j.positionId) &&
        (!needle ||
          `${j.jobName} ${j.department ?? ''} ${j.positionName ?? ''}`
            .toLowerCase()
            .includes(needle)),
    )
  }, [all, query, unmappedOnly])
  const { visible, pagination } = paginate(list, page)

  const mutate = async (operation, success) => {
    const outcome = await action.run(operation, { success })
    if (outcome.status === 'success' || outcome.status === 'unknown') {
      jobs.reload()
      onChanged()
    }
    return outcome
  }

  return (
    <TableCard
      title="Fusion jobs → positions"
      count={jobs.data ? `${all.length - unmapped.length} of ${all.length} mapped` : undefined}
      refreshing={(jobs.refreshing || action.pending) && Boolean(jobs.data)}
      description="Employees are mapped to a position through their Fusion job. One-off exceptions are set per employee in Setup → Employees."
      tools={
        <>
          <Search
            label="Search jobs"
            placeholder="Job, department or position"
            value={query}
            onChange={(value) => {
              setQuery(value)
              setPage(1)
            }}
          />
          <button
            type="button"
            className={`zrv-hr-rp-toggle${unmappedOnly ? ' zrv-hr-is-on' : ''}`}
            aria-pressed={unmappedOnly}
            onClick={() => {
              setUnmappedOnly((value) => !value)
              setPage(1)
            }}
          >
            Unmapped <b>{unmapped.length}</b>
          </button>
          {canManage && unmapped.length > 0 && (
            <button
              type="button"
              className="zrv-ir-btn zrv-ir-btn--primary"
              disabled={action.pending}
              onClick={() => setConfirmImport(true)}
            >
              <OrvexaIcon name="file-plus-2" size={15} /> Create draft positions
            </button>
          )}
        </>
      }
    >
      <ResourceState
        resource={jobs}
        label="Fusion jobs"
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
                aria-label="Fusion job mapping"
                aria-busy={action.pending || undefined}
              >
                <table className="zrv-report-table th-hs-table">
                  <caption className="zrv-hr-sr">Fusion job mapping</caption>
                  <thead>
                    <tr>
                      <th scope="col">Fusion job</th>
                      <th scope="col">Department</th>
                      <th scope="col" className="th-hs-num">
                        Employees
                      </th>
                      <th scope="col">Position</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((j) => (
                      <tr key={j.jobName}>
                        <td>
                          <b>{j.jobName}</b>
                          {!j.positionId && <small className="th-hs-critical">Not mapped</small>}
                        </td>
                        <td>{j.department ?? '—'}</td>
                        <td className="th-hs-num">{j.employees}</td>
                        <td>
                          {canManage ? (
                            <select
                              className="ux-select zrv-hr-input"
                              aria-label={`Position for ${j.jobName}`}
                              value={j.positionId ?? ''}
                              disabled={action.pending}
                              onChange={(e) =>
                                mutate(
                                  () =>
                                    trainingHubService.saveJobs({
                                      jobName: j.jobName,
                                      positionId: e.target.value ? Number(e.target.value) : null,
                                    }),
                                  e.target.value ? 'Mapping saved' : 'Job unmapped',
                                )
                              }
                            >
                              <option value="">— Not mapped —</option>
                              {positions.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          ) : j.positionName ? (
                            j.positionName
                          ) : (
                            <Pill tone="warn">Not mapped</Pill>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager pagination={pagination} onPage={setPage} label="Fusion job pages" />
            </>
          ) : (
            <EmptyState icon="link" title={all.length ? 'No jobs match' : 'No Fusion jobs yet'}>
              {all.length
                ? 'Try another search, or show all jobs.'
                : 'Jobs appear here after the employee sync from Oracle Fusion.'}
            </EmptyState>
          )
        }
      </ResourceState>
      {confirmImport && (
        <ConfirmDialog
          title={`Create draft positions for ${plural(unmapped.length, 'unmapped job')}?`}
          description="Each unmapped Fusion job becomes a draft position with that name (or is linked to a position that already has it). Their profiles start empty."
          confirmLabel="Create positions"
          pending={action.pending}
          feedback={action.feedback}
          onClose={() => setConfirmImport(false)}
          onConfirm={async () => {
            const outcome = await mutate(
              () => trainingHubService.importJobs({}),
              (r) =>
                `${plural(r?.created ?? 0, 'position')} created, ${plural(r?.linked ?? 0, 'job')} linked`,
            )
            if (outcome.status === 'success' || outcome.status === 'unknown')
              setConfirmImport(false)
          }}
        />
      )}
    </TableCard>
  )
}
