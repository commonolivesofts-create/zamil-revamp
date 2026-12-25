// Setup → Employees: the Fusion directory with each person's position (from their Fusion job, or
// an override set here). Access is not managed here: Training Hub permissions are granted in
// Security Administration, like every other module's.
import { useCallback, useDeferredValue, useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Feedback, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { trainingHubService } from '../../trainingHubService.js'
import { invalidateLookups, loadLookups } from '../../trainingHubLookups.js'
import { invalidateMe } from '../../trainingHubMe.js'
import { plural } from '../../thFormat.js'
import { StatusPill, ThCard } from '../delivery/deliveryKit.jsx'
import { initialsOf } from '../delivery/initials.js'
import { ThTable } from './thAdminKit.jsx'
import { useClientPage } from './useClientPage.js'

const PAGE_SIZE = 15

/** @param {{ canManage: boolean }} props */
export default function SetupEmployees({ canManage }) {
  const [q, setQ] = useState('')
  const [inactive, setInactive] = useState(false)
  const query = useDeferredValue(q.trim())

  const loadList = useCallback(
    (signal) => trainingHubService.employees({ q: query, inactive: inactive ? '1' : '' }, signal),
    [query, inactive],
  )
  const list = useResource(`training-hub:setup:employees:${inactive}:${query}`, loadList, {
    keepPreviousData: true,
  })
  const lookups = useResource('training-hub:lookups', loadLookups, { preserveDataOnError: true })
  const action = useAdminAction()

  const setPosition = async (person, positionId) => {
    const outcome = await action.run(
      () => trainingHubService.setEmployeePosition(person.personId, positionId),
      {
        success: positionId
          ? `${person.fullName}: position override saved.`
          : `${person.fullName}: now follows the Fusion job.`,
      },
    )
    if (outcome.status === 'success' || outcome.status === 'unknown') {
      invalidateLookups()
      invalidateMe()
      list.reload()
      lookups.reload()
    }
  }

  return (
    <ThCard
      title="Employees & positions"
      count={list.data ? plural(list.data.length, 'employee') : undefined}
      hint="Names, jobs and managers come from Oracle Fusion HCM. Set a position override where the Fusion job does not map to the right Job Skills Matrix position."
      icon="users"
      actions={
        <Link className="btn-secondary zrv-hr-btn" to="/security/user-roles">
          <OrvexaIcon name="shield" size={16} /> Manage access
        </Link>
      }
    >
      <div className="th-ds-tbar">
        <div className="zrv-hr-rp-search">
          <OrvexaIcon name="search" size={16} />
          <label className="zrv-hr-sr" htmlFor="th-employee-search">
            Search employees
          </label>
          <input
            id="th-employee-search"
            type="search"
            placeholder="Search by name, number, job or department"
            maxLength={100}
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
        </div>
        <button
          type="button"
          className={`zrv-hr-rp-toggle${inactive ? ' zrv-hr-is-on' : ''}`}
          aria-pressed={inactive}
          onClick={() => setInactive((value) => !value)}
        >
          Include inactive
        </button>
        {list.refreshing && (
          <span className="zrv-ir-updating" role="status">
            <OrvexaIcon name="refresh-cw" size={14} /> Updating…
          </span>
        )}
      </div>
      <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />
      <ResourceState resource={list} label="employees" loadingVariant="table" isEmpty={() => false}>
        {(rows) => (
          // Keyed by the filter, so a new search starts on the first page.
          <EmployeesTable
            key={`${inactive}:${query}`}
            rows={rows}
            empty={
              query ? 'No employee matches this search.' : 'No employees have been synced yet.'
            }
            positions={lookups.data?.positions ?? []}
            busy={action.pending}
            canManage={canManage}
            onPosition={setPosition}
          />
        )}
      </ResourceState>
    </ThCard>
  )
}

function EmployeesTable({ rows, empty, positions, busy, canManage, onPosition }) {
  const paged = useClientPage(rows, PAGE_SIZE)
  return (
    <ThTable
      caption="Employees"
      head={['Employee', 'Fusion job', 'Manager', 'Training position']}
      paged={paged}
      pagerLabel="Employee pages"
      busy={busy}
      empty={empty}
    >
      {paged.rows.map((p) => {
        const override = p.positionSource === 'OVERRIDE'
        return (
          <tr key={p.personId} className={p.active ? undefined : 'th-ds-row--off'}>
            <td>
              <span className="th-ds-person">
                <span className="th-ds-person__av" aria-hidden="true">
                  {initialsOf(p.fullName)}
                </span>
                <span className="th-ds-person__t">
                  <b>{p.fullName}</b>
                  <small>
                    #{p.personNumber}
                    {p.buCode ? ` · ${p.buCode}` : ''}
                    {!p.active && ' · inactive'}
                  </small>
                </span>
              </span>
            </td>
            <td>
              <span className="th-ds-cell">
                <span>{p.jobName || '—'}</span>
                {p.department && <small>{p.department}</small>}
              </span>
            </td>
            <td className="th-ds-muted">{p.managerName || 'No manager'}</td>
            <td>
              <span className="th-ds-position">
                <select
                  className="ux-select zrv-hr-input"
                  value={override ? (p.positionId ?? '') : ''}
                  disabled={!canManage || busy}
                  aria-label={`Training position for ${p.fullName}`}
                  onChange={(event) =>
                    onPosition(p, event.target.value ? Number(event.target.value) : null)
                  }
                >
                  <option value="">
                    {p.positionSource === 'JOB' && p.positionName
                      ? `From Fusion job: ${p.positionName}`
                      : 'Not mapped to a position'}
                  </option>
                  {positions.map((x) => (
                    <option key={x.id} value={x.id}>
                      Override: {x.name}
                    </option>
                  ))}
                </select>
                {override ? (
                  <StatusPill tone="warn">Override</StatusPill>
                ) : p.positionSource === 'JOB' && p.positionName ? (
                  <StatusPill tone="ok">From job</StatusPill>
                ) : (
                  <StatusPill tone="muted">Not mapped</StatusPill>
                )}
              </span>
            </td>
          </tr>
        )
      })}
    </ThTable>
  )
}
