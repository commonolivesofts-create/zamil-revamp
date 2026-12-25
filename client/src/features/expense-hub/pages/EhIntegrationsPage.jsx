import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { ThCard } from '@/features/training-hub/pages/delivery/deliveryKit.jsx'
import EhPage from '../components/EhPage.jsx'
import { EhNote, EhPill } from '../components/EhBits.jsx'
import { useExpenseHub } from '../ExpenseHubContext.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { fmtDateTime, fmtRelative, plural } from '../ehFormat.js'
import { PERMISSIONS } from '../ehRules.js'
import { integrationsService } from '../services/integrationsService.js'
import CallLog from './integrations/CallLog.jsx'
import JobList from './integrations/JobList.jsx'
import { DIRECTION, INTERFACE_LABEL, STATUS } from './integrations/integrationsModel.js'
import '@/styles/training-hub.css'
import '@/styles/expense-hub-setup.css'

const POLL_MS = 15_000

export default function EhIntegrationsPage() {
  return (
    <EhPage
      title="Expense integrations"
      subtitle="What Expense Hub reads from Oracle Fusion and sends to it, and whether it worked."
      skeleton="split"
    >
      <Integrations />
    </EhPage>
  )
}

function Integrations() {
  const { can, me } = useExpenseHub()
  const monitor = useResource('expense-hub:integrations', integrationsService.monitor, {
    preserveDataOnError: true,
  })
  const { reload, status } = monitor
  const [finished, setFinished] = useState(0)
  useEffect(() => {
    if (status !== 'ready') return undefined
    const timer = setInterval(() => document.hidden || reload(), POLL_MS)
    return () => clearInterval(timer)
  }, [reload, status])
  const onFinished = () => {
    reload()
    setFinished((value) => value + 1)
  }

  return (
    <div className="th-ds-work">
      {me.devTools && can(PERMISSIONS.INTEGRATIONS_RUN) && (
        <EhNote icon="flask-conical" tone="warn" title="Test tools">
          <p>Move simulated invoices to paid, and read the emails that would have been sent.</p>
          <div className="eh-head-actions">
            <Link className="zrv-ir-btn" to={EH_PATHS.devFusion}>
              <OrvexaIcon name="landmark" size={15} />
              Fusion simulator
            </Link>
            <Link className="zrv-ir-btn" to={EH_PATHS.devMail}>
              <OrvexaIcon name="mail" size={15} />
              Mail outbox
            </Link>
          </div>
        </EhNote>
      )}
      <ResourceState resource={monitor} label="the integrations" loadingVariant="split">
        {({ fusionMode, canRun, jobs, interfaces }) => (
          <>
            {fusionMode === 'mock' && (
              <EhNote icon="flask-conical" tone="warn" title="Simulated Oracle Fusion">
                <p>
                  This server reads sample files and sends nothing to the real Oracle Fusion.
                  {jobs.some((job) => job.importsOff) &&
                    ' Imports are off, so sample people and amounts cannot mix with the real data.'}
                </p>
              </EhNote>
            )}
            <ThCard
              title="Sync jobs"
              count={plural(jobs.length, 'job')}
              icon="refresh-cw"
              hint={`Jobs run on their own at these times.${canRun ? ' Run one now when you cannot wait for it.' : ''}`}
              actions={
                fusionMode === 'live' && <EhPill tone="ok">Connected to Oracle Fusion</EhPill>
              }
            >
              <JobList jobs={jobs} canRun={canRun} onFinished={onFinished} />
            </ThCard>
            <Interfaces items={interfaces} />
          </>
        )}
      </ResourceState>
      {can(PERMISSIONS.SETUP_VIEW) || can(PERMISSIONS.SETUP_MANAGE) ? (
        <CallLog refresh={finished} />
      ) : (
        <p className="eh-quiet">The call log is visible to system administrators.</p>
      )}
    </div>
  )
}

function Interfaces({ items }) {
  return (
    <ThCard
      title="Interfaces"
      count={plural(items.length, 'interface')}
      icon="arrow-left-right"
      hint="The latest call of each connection."
    >
      <ul className="eh-su-links">
        {items.map((item) => {
          const direction = DIRECTION[item.direction]
          const status = STATUS[item.lastStatus]
          return (
            <li key={item.interface}>
              <div className="eh-su-links__what">
                <b>{INTERFACE_LABEL[item.interface] ?? item.interface}</b>
                <small>{item.interface}</small>
                {item.lastError && <p className="eh-su-links__error">{item.lastError}</p>}
              </div>
              <span className="eh-su-links__way">
                <OrvexaIcon name={direction.icon} size={15} />
                {direction.label}
              </span>
              <span
                className="eh-su-links__when"
                title={item.lastAt ? fmtDateTime(item.lastAt) : undefined}
              >
                {item.lastAt ? fmtRelative(item.lastAt) : 'No calls yet'}
              </span>
              <span className="eh-su-links__status">
                {status && <EhPill tone={status.tone}>{status.label}</EhPill>}
              </span>
            </li>
          )
        })}
      </ul>
    </ThCard>
  )
}
