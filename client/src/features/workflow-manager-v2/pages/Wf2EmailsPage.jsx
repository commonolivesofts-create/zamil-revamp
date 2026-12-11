import { Link, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  Badge,
  Pagination,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { EmptyState, ListCard, Segmented, StatTile, Wf2Feedback, Wf2Page } from '../components/Wf2Ui.jsx'
import useWf2Action from '../useWf2Action.js'
import { OUTBOX_STATUSES } from '../wf2Contract.js'
import { TEMPLATE_EVENT_LABELS } from '../wf2DesignModel.js'
import { PAGE_SIZE, PATHS } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import '@/styles/workflow-manager-v2.css'

const STATUS = {
  PENDING: ['Waiting', 'warn'],
  SENDING: ['Sending', 'warn'],
  FAILED: ['Failed', 'bad'],
  SENT: ['Sent', 'good'],
  CANCELLED: ['Cancelled', 'neutral'],
}
const REASONS = {
  DELIVERY_FAILED: 'The mail server did not accept it.',
  NO_CHANNEL_CONFIGURED: 'E-mail sending is not configured on this server.',
  RECIPIENT_NOT_PERMITTED: 'The address is not valid.',
}

// /workflow-manager-v2/emails (RECOVERY:MANAGE): workflow e-mails with retry / cancel, "send
// waiting e-mails" and "run reminders and escalations now".
export default function Wf2EmailsPage() {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const status = OUTBOX_STATUSES.includes(params.get('status')) ? params.get('status') : 'FAILED'
  const query = { page, pageSize: PAGE_SIZE, status }
  const emails = useResource(`wf2-outbox:${JSON.stringify(query)}`, (signal) => wf2Service.listOutbox(query, { signal }))
  const summary = useResource('wf2-outbox-summary', (signal) => wf2Service.outboxSummary({ signal }))
  const action = useWf2Action()
  const reload = () => {
    emails.reload()
    summary.reload()
  }
  const run = async (work, success) => {
    const outcome = await action.run(work, { success })
    if (outcome.status !== 'ignored') reload()
  }

  return (
    <Wf2Page
      eyebrow="Workflow Manager V2"
      title="Emails and reminders"
      description="Workflow emails and their delivery. Retrying an email never repeats the approval step."
      actions={
        <>
          <button
            type="button"
            className="btn-secondary"
            disabled={action.pending}
            onClick={() => run(() => wf2Service.sendPendingEmails(), (r) => `Sent ${r.sent} waiting e-mail(s)${r.failed ? `; ${r.failed} failed` : ''}.`)}
          >
            <OrvexaIcon name="send" className="size-4" /> Send waiting e-mails
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={action.pending}
            onClick={() =>
              run(
                () => wf2Service.runSla(),
                (r) =>
                  `Checked ${r.checked} task(s): ${r.reminders} reminder(s), ${r.escalations} escalation(s)` +
                  `${r.waitingForInformation ? `, ${r.waitingForInformation} waiting for information` : ''}; ${r.emailsSent} e-mail(s) sent` +
                  `${r.emailsFailed ? `, ${r.emailsFailed} failed` : ''}.`,
              )
            }
          >
            <OrvexaIcon name="alarm-clock" className="size-4" /> Run reminders and escalations now
          </button>
        </>
      }
    >
      <Wf2Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} onReload={reload} focus />
      <ResourceState resource={summary} label="e-mail counts" empty="" isEmpty={() => false} loadingVariant="inline">
        {(counts) => (
          <div className="zrv-wf2-stats">
            {OUTBOX_STATUSES.map((s) => (
              <StatTile key={s} icon={s === 'FAILED' ? 'circle-alert' : s === 'SENT' ? 'circle-check' : s === 'PENDING' ? 'clock' : s === 'SENDING' ? 'send' : 'circle-slash'} label={STATUS[s][0]} value={counts[s] ?? 0} />
            ))}
          </div>
        )}
      </ResourceState>
      <ListCard
        title="Workflow emails"
        count={emails.data?.pagination?.total}
        tools={
          <Segmented
            label="Status"
            value={status}
            options={OUTBOX_STATUSES.map((s) => [s, STATUS[s][0], summary.data?.[s]])}
            onChange={(value) => setParams({ status: value })}
          />
        }
      >
        <ResourceState resource={emails} label="e-mails" loadingVariant="table" empty={status === 'FAILED' ? <EmptyState icon="circle-check" title="No failed emails" text="Every workflow email was delivered or is still waiting to be sent." /> : <EmptyState icon="mail" title="Nothing here" />}>
          {({ items, pagination }) => (
            <>
              <div className="ux-table-wrap">
                <table className="ux-table zrv-admin-table">
                  <caption className="sr-only">Workflow e-mails</caption>
                  <thead>
                    <tr>
                      <th scope="col">E-mail</th>
                      <th scope="col">To</th>
                      <th scope="col">Status</th>
                      <th scope="col">Written</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((m) => (
                      <tr key={m.outboxId}>
                        <td>
                          <b>{m.subject}</b>
                          <small className="zrv-admin-sub">
                            {TEMPLATE_EVENT_LABELS[m.eventCode] ?? m.eventCode} ·{' '}
                            <Link className="zrv-admin-link" to={PATHS.request(m.instanceId)}>
                              {m.formName ?? 'Request'} {m.reference ?? ''}
                            </Link>
                          </small>
                        </td>
                        <td className="zrv-wf2-code">{m.to.join(', ')}</td>
                        <td>
                          <Badge tone={STATUS[m.status][1]}>{STATUS[m.status][0]}</Badge>
                          {m.lastError && <small className="zrv-admin-sub">{REASONS[m.lastError] ?? m.lastError}</small>}
                          {m.attempts > 0 && <small className="zrv-admin-sub">{m.attempts} attempt(s)</small>}
                        </td>
                        <td>
                          {formatInstant(m.createdAt)}
                          {m.sentAt && <small className="zrv-admin-sub">Sent {formatInstant(m.sentAt)}</small>}
                        </td>
                        <td>
                          {['PENDING', 'FAILED'].includes(m.status) && (
                            <div className="zrv-wf2-row-actions">
                              <button type="button" className="zrv-admin-link" disabled={action.pending} onClick={() => run(() => wf2Service.retryEmail(m.outboxId), (r) => (r.status === 'SENT' ? 'E-mail sent.' : 'Sending failed again.'))}>
                                Retry<span className="sr-only"> {m.subject}</span>
                              </button>
                              <button type="button" className="zrv-wf2-remove" disabled={action.pending} onClick={() => run(() => wf2Service.cancelEmail(m.outboxId, m.rowVersion), 'E-mail cancelled; it will not be sent.')}>
                                Cancel<span className="sr-only"> {m.subject}</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination pagination={pagination} onPage={(n) => setParams({ status, page: String(n) })} disabled={emails.refreshing} label="E-mail pages" />
            </>
          )}
        </ResourceState>
      </ListCard>
    </Wf2Page>
  )
}
