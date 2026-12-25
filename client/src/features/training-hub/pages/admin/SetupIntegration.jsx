// Setup → Fusion integration: connection status, the employee sync (POST /integration/sync) and
// the sync history.
import { useCallback, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import {
  ConfirmDialog,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { DetailFacts } from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { trainingHubService } from '../../trainingHubService.js'
import { invalidateLookups } from '../../trainingHubLookups.js'
import { fmtDateTime } from '../../thFormat.js'
import { StatTiles, StatusPill, ThCard } from '../delivery/deliveryKit.jsx'
import { ThTable } from './thAdminKit.jsx'
import { useClientPage } from './useClientPage.js'

const RUN_TONE = Object.freeze({ SUCCESS: 'ok', RUNNING: 'warn', BLOCKED: 'warn', FAILED: 'bad' })
const RUN_LABEL = Object.freeze({
  SUCCESS: 'Succeeded',
  RUNNING: 'Running',
  BLOCKED: 'Blocked',
  FAILED: 'Failed',
})
const titleCase = (value) =>
  value ? String(value).charAt(0).toUpperCase() + String(value).slice(1) : '—'

/** @param {{ canRun: boolean }} props */
export default function SetupIntegration({ canRun }) {
  const load = useCallback((signal) => trainingHubService.integrationStatus(signal), [])
  const status = useResource('training-hub:integration', load, { preserveDataOnError: true })
  return (
    <ResourceState resource={status} label="Fusion integration status" loadingVariant="split">
      {(data) => <Integration data={data} canRun={canRun} onSynced={status.reload} />}
    </ResourceState>
  )
}

/** The sync answer as feedback: a blocked or failed run is not a success. */
const syncFeedback = (r) => {
  const message = r?.message || 'Sync finished.'
  if (r?.statusCode === 'SUCCESS') return { kind: 'success', title: 'Sync complete', message }
  if (r?.statusCode === 'BLOCKED') return { kind: 'warning', title: 'Sync blocked', message }
  return { kind: 'error', title: 'Sync failed', message }
}

function Integration({ data, canRun, onSynced }) {
  const [force, setForce] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const action = useAdminAction()
  const runs = data.runs ?? []
  const paged = useClientPage(runs)
  const last = runs[0]
  const live = data.fusionMode === 'live'

  const sync = async () => {
    const outcome = await action.run(() => trainingHubService.runSync({ force }), {
      success: syncFeedback,
    })
    if (outcome.status !== 'ignored') setConfirming(false)
    if (outcome.status === 'success' || outcome.status === 'unknown') {
      setForce(false)
      invalidateLookups()
      onSynced()
    }
  }

  return (
    <>
      <StatTiles
        label="Fusion integration"
        items={[
          [
            'Active employees',
            data.employees?.active ?? 0,
            `${data.employees?.total ?? 0} in total`,
          ],
          [
            'Last sync',
            last ? (RUN_LABEL[last.status] ?? last.status) : 'Never',
            last ? fmtDateTime(last.startedAt) : 'No sync has run yet',
          ],
          [
            'Nightly sync',
            `${String(data.syncHour ?? 0).padStart(2, '0')}:00`,
            'Riyadh time, every day',
          ],
          ['Connection', titleCase(data.fusionMode), live ? 'Reading Fusion HCM' : 'Not live'],
        ]}
      />
      <div className="th-ds-split th-ds-split--even">
        <ThCard
          title="Oracle Fusion HCM"
          hint="Training Hub reads only employees from Fusion; everything else lives in its own tables."
          icon="database"
          actions={
            <StatusPill tone={live ? 'ok' : 'warn'}>
              {live ? 'Live' : titleCase(data.fusionMode)}
            </StatusPill>
          }
        >
          <DetailFacts
            facts={[
              ['Pod', data.fusionUrl],
              ['Data store', data.dataMode === 'oracle' ? 'Oracle ADW' : 'Memory (development)'],
              ['Employee report', data.employeeReport],
              ['Fallback report', data.fallbackReport],
            ]}
          />
          {canRun && (
            <div className="th-ds-sync">
              <label className="th-ds-switch-row">
                <input
                  type="checkbox"
                  role="switch"
                  className="th-ds-switch"
                  checked={force}
                  disabled={action.pending}
                  onChange={(event) => setForce(event.target.checked)}
                />
                <span>
                  <b>Force</b>
                  <small>Skip the mass-deactivation guard for this run.</small>
                </span>
              </label>
              <button
                type="button"
                className="btn-primary zrv-hr-btn"
                disabled={action.pending}
                onClick={() => setConfirming(true)}
              >
                <OrvexaIcon name="refresh-cw" size={16} />{' '}
                {action.pending ? 'Syncing…' : 'Sync employees now'}
              </button>
            </div>
          )}
        </ThCard>
        <ThCard
          title="Sync history"
          count={runs.length ? `last ${runs.length}` : undefined}
          hint="Nightly and manual employee syncs, newest first."
          icon="history"
        >
          <ThTable
            caption="Fusion sync history"
            head={['Started', 'Status', 'Read', 'New', 'Changed', 'Deactivated']}
            numeric={[2, 3, 4, 5]}
            paged={paged}
            pagerLabel="Fusion sync history pages"
            empty="No sync has run yet."
          >
            {paged.rows.map((run) => (
              <tr key={run.id}>
                <td>
                  <span className="th-ds-cell">
                    <span className="th-ds-nowrap">{fmtDateTime(run.startedAt)}</span>
                    {run.message && <small title={run.message}>{run.message}</small>}
                  </span>
                </td>
                <td>
                  <StatusPill tone={RUN_TONE[run.status] ?? 'bad'}>
                    {RUN_LABEL[run.status] ?? run.status}
                  </StatusPill>
                </td>
                <td className="zrv-hr-is-num">{run.rowsRead ?? 0}</td>
                <td className="zrv-hr-is-num">{run.inserted ?? 0}</td>
                <td className="zrv-hr-is-num">{run.updated ?? 0}</td>
                <td className="zrv-hr-is-num">{run.deactivated ?? 0}</td>
              </tr>
            ))}
          </ThTable>
        </ThCard>
      </div>
      {confirming && (
        <ConfirmDialog
          title="Sync employees from Fusion?"
          description={
            force
              ? 'Force skips the mass-deactivation guard: employees missing from the Fusion report are deactivated even if many are missing.'
              : 'Employees are read from Fusion HCM now. The mass-deactivation guard stops the sync if too many people would be deactivated.'
          }
          confirmLabel={force ? 'Force sync' : 'Sync now'}
          danger={force}
          pending={action.pending}
          feedback={action.feedback}
          onConfirm={sync}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  )
}
