import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Callout } from './Wf2Ui.jsx'
import { PATHS, STATUS_OUTCOME_LABELS, connectionProblems } from '../wf2Model.js'

/**
 * How Workflow Manager V2 drives this form when it is live:
 *   CODE     its module has its own connection (nothing to configure here);
 *   GENERIC  no code — V2 sets the status column named by the published data mapping.
 * A generic form that is not ready lists what to fix in its data mapping.
 */
export function ConnectionCallout({ form }) {
  if (form.handlerRegistered) {
    return (
      <Callout icon="plug" title="Connected in code">
        <p>
          This form has its own connection to Workflow Manager. Nothing else to set up before going
          live.
        </p>
      </Callout>
    )
  }
  const problems = connectionProblems(form)
  const target = form.genericConnection?.target
  if (problems.length) {
    return (
      <Callout icon="plug" tone="warn" title="Finish the status mapping to go live">
        <p>
          This form needs no code: Workflow Manager updates its status itself once the data mapping
          says how.
        </p>
        <ul>
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
        <Link className="zrv-admin-link" to={PATHS.mapping(form.formId)}>
          Open the data mapping
        </Link>
      </Callout>
    )
  }
  return (
    <Callout icon="plug" title="Connected without code">
      <p>
        When live, Workflow Manager sets <b>{target?.column}</b> of <b>{target?.object}</b> for each
        request. No development work is needed.
      </p>
    </Callout>
  )
}

/** The exact status values V2 will write, for the Go live confirmation of a form without code. */
export function StatusWritePreview({ form }) {
  const target = form.genericConnection?.target
  if (form.handlerRegistered || !target) return null
  return (
    <section className="zrv-wf2-statuswrite" aria-label="Status values that will be written">
      <header className="zrv-wf2-statuswrite__head">
        <span className="zrv-wf2-statuswrite__icon" aria-hidden="true">
          <OrvexaIcon name="database" className="size-4" />
        </span>
        <div>
          <b>Status values Workflow Manager will write</b>
          <small>Only the submitted record is updated — never the workflow history.</small>
        </div>
      </header>
      <div className="zrv-wf2-statuswrite__target">
        <span className="zrv-wf2-code">{target.object}</span>
        <OrvexaIcon name="arrow-right" className="size-3" />
        <span className="zrv-wf2-code">{target.column}</span>
      </div>
      <ul className="zrv-wf2-statuswrite__list">
        {Object.entries(STATUS_OUTCOME_LABELS).map(([outcome, label]) => (
          <li key={outcome}>
            <span
              className={`zrv-wf2-statuswrite__dot zrv-wf2-statuswrite__dot--${outcome.toLowerCase()}`}
              aria-hidden="true"
            />
            <span className="zrv-wf2-statuswrite__label">{label}</span>
            <code className="zrv-wf2-statuswrite__value">{target.values[outcome] ?? '—'}</code>
          </li>
        ))}
      </ul>
    </section>
  )
}
