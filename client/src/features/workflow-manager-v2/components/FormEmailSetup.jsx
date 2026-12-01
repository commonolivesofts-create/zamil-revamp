import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { TEMPLATE_EVENTS } from '../wf2Contract.js'
import {
  MAIN_EMAIL_EVENTS,
  TEMPLATE_EVENT_HINTS,
  TEMPLATE_EVENT_LABELS,
} from '../wf2DesignModel.js'
import { PATHS, setupWorkflowOf } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import SetupTrail from './SetupTrail.jsx'
import { LifecycleBadge } from './Wf2Ui.jsx'

/**
 * Step 2 of a form's set-up (after its data mapping is published, before its workflow): which
 * email goes out at each moment. Templates are shared by moment; the new workflow picks them up.
 */
export default function FormEmailSetup({
  form,
  workflows = [],
  emailsConfigured = false,
  canCreate,
  onCreate,
}) {
  const templates = useResource('wf2-setup-templates', (signal) =>
    wf2Service.listTemplates(
      { pageSize: 100, status: 'ACTIVE', sortBy: 'TEMPLATE_NAME' },
      { signal },
    ),
  )
  const items = templates.data?.items ?? []
  const forEvent = (event) =>
    items.find((t) => t.eventCode === event && t.publishedVersionNo) ??
    items.find((t) => t.eventCode === event)
  const ready = MAIN_EMAIL_EVENTS.filter((event) => forEvent(event)).length
  const extra = TEMPLATE_EVENTS.filter((event) => !MAIN_EMAIL_EVENTS.includes(event))
  // Continue with the form's workflow when it has one (never a second, duplicate workflow).
  const linked = setupWorkflowOf(workflows)
  const next = linked
    ? `${PATHS.workflow(linked.workflowId)}?forForm=${encodeURIComponent(form.formId)}`
    : `${PATHS.workflows}?forForm=${encodeURIComponent(form.formId)}`

  const row = (event) => {
    const t = forEvent(event)
    return (
      <li key={event} className="zrv-wf2-setmail__row" data-state={t ? 'on' : 'none'}>
        <span className="zrv-wf2-setmail__icon" aria-hidden="true">
          <OrvexaIcon name={t ? 'mail-check' : 'mail'} />
        </span>
        <span className="zrv-wf2-setmail__text">
          <b>{TEMPLATE_EVENT_LABELS[event]}</b>
          <small>{TEMPLATE_EVENT_HINTS[event]}</small>
        </span>
        {t ? (
          <span className="zrv-wf2-setmail__pick">
            <Link to={`${PATHS.template(t.templateId)}?forForm=${encodeURIComponent(form.formId)}`}>
              {t.templateName}
            </Link>
            <LifecycleBadge state={t.latestState} />
          </span>
        ) : canCreate ? (
          <button type="button" className="btn-secondary" onClick={() => onCreate(event)}>
            <OrvexaIcon name="plus" className="size-4" /> Create
          </button>
        ) : (
          <span className="zrv-wf2-fine">No email</span>
        )}
      </li>
    )
  }

  return (
    <>
      <SetupTrail
        form={form}
        workflows={workflows}
        emailsConfigured={emailsConfigured}
        here="emails"
      />
      <section className="zrv-admin-panel zrv-wf2-setmail" aria-labelledby="wf2-setmail-title">
        <header className="zrv-wf2-setmail__head">
          <div>
            <h2 id="wf2-setmail-title">Emails for {form.formName}</h2>
            <p>
              {ready} of {MAIN_EMAIL_EVENTS.length} main emails ready. Optional — tasks always show
              in My approvals.
            </p>
          </div>
          <Link className="btn-primary" to={next}>
            {linked ? 'Next: continue the workflow' : 'Next: design the workflow'}{' '}
            <OrvexaIcon name="arrow-right" className="size-4" />
          </Link>
        </header>
        {templates.status === 'loading' ? (
          <p className="zrv-admin-hint">Loading emails…</p>
        ) : (
          <>
            <ul className="zrv-wf2-setmail__list">{MAIN_EMAIL_EVENTS.map(row)}</ul>
            <details className="zrv-wf2-more">
              <summary>More moments ({extra.length})</summary>
              <ul className="zrv-wf2-setmail__list">{extra.map(row)}</ul>
            </details>
          </>
        )}
      </section>
    </>
  )
}
