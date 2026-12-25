import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { toast } from '@/components/feedback/toastStore.js'
import usePermissions from '@/features/access/usePermissions.js'
import { describeFailure } from '@/features/security-administration/adminFeedback.js'
import { createSubmissionGuard } from '@/features/security-administration/adminRequests.js'
import { EhPill } from '../../components/EhBits.jsx'
import { fmtDateTime, fmtRelative } from '../../ehFormat.js'
import { integrationsService } from '../../services/integrationsService.js'
import {
  JOB_LABEL,
  STATUS,
  fmtDuration,
  rowsText,
  runResult,
  scheduleText,
} from './integrationsModel.js'

/** The sync jobs; each row runs on its own, so a long job does not block the others. */
export default function JobList({ jobs, canRun, onFinished }) {
  return (
    <ul className="eh-su-jobs">
      {jobs.map((job) => (
        <Job key={job.jobName} job={job} canRun={canRun} onFinished={onFinished} />
      ))}
    </ul>
  )
}

function useRunJob(jobName, onFinished) {
  const { reload: reloadPermissions } = usePermissions()
  const [guard] = useState(createSubmissionGuard)
  const [running, setRunning] = useState(false)
  const start = async () => {
    if (guard.isPending()) return
    setRunning(true)
    const outcome = await guard.run(() => integrationsService.runJob(jobName))
    setRunning(false)
    if (outcome.status === 'success') {
      const { kind, message, title } = runResult(outcome.value)
      toast[kind](message, title && { title })
    } else if (outcome.status === 'failed') {
      const failure = describeFailure(outcome.error)
      if (failure.permissionChanged) reloadPermissions()
      toast.warning(failure.message, { title: 'The job was not started' })
    }
    onFinished()
  }
  return { running, start }
}

function Job({ job, canRun, onFinished }) {
  const { running, start } = useRunJob(job.jobName, onFinished)
  const label = JOB_LABEL[job.jobName] ?? job.jobName
  const last = job.lastRun
  // Also busy when the nightly schedule or a colleague started it.
  const busy = running || last?.status === 'RUNNING'
  const status = busy ? STATUS.RUNNING : last && (STATUS[last.status] ?? { label: last.status })
  return (
    <li aria-busy={busy || undefined}>
      <div className="eh-su-jobs__what">
        <b>{label}</b>
        <small>{job.interfaces.join(', ')}</small>
      </div>
      <div className="eh-su-jobs__plan">
        <span>{scheduleText(job.dailyAt)}</span>
        {job.nextRunAt && <small>Next run {fmtRelative(job.nextRunAt)}</small>}
      </div>
      <div className="eh-su-jobs__last">
        {last ? (
          <>
            <span title={fmtDateTime(last.startedAt)}>
              Last run {fmtRelative(last.startedAt)}
              {last.durationMs !== null && `, took ${fmtDuration(last.durationMs)}`}
            </span>
            <small>
              {last.status === 'ERROR' && job.lastSuccessAt
                ? `Last success ${fmtRelative(job.lastSuccessAt)}`
                : rowsText(last)}
            </small>
          </>
        ) : (
          <span>Never run</span>
        )}
      </div>
      <span className="eh-su-jobs__status" role="status">
        {status && <EhPill tone={status.tone}>{status.label}</EhPill>}
      </span>
      {canRun && (
        <button
          type="button"
          className="zrv-ir-btn"
          disabled={busy || job.importsOff}
          onClick={start}
          aria-label={`${busy ? 'Running' : 'Run now'}: ${label}`}
        >
          <OrvexaIcon
            name={busy ? 'loader-circle' : 'play'}
            size={15}
            className={busy ? 'eh-su-spin' : undefined}
          />
          {busy ? 'Running…' : 'Run now'}
        </button>
      )}
      {last?.status === 'ERROR' && last.errorText && !busy && (
        <p className="eh-su-jobs__error">
          <OrvexaIcon name="triangle-alert" size={15} />
          {last.errorText}
        </p>
      )}
    </li>
  )
}
