import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { setupSteps } from '../wf2Model.js'

const ICONS = {
  register: 'file-plus',
  mapping: 'database',
  emails: 'mail',
  workflow: 'git-branch',
  live: 'zap',
}

/**
 * The five steps of a form's set-up as one connected bar, shown on every page of the flow so it
 * feels like one process. `here` is the step of the page showing it. Done and current steps link
 * to their page; later steps unlock in order.
 */
export default function SetupTrail({ form, workflows = [], emailsConfigured = false, here }) {
  const steps = setupSteps(form, workflows, emailsConfigured)
  const doneCount = steps.filter((s) => s.state === 'done').length
  return (
    <nav className="zrv-wf2-trail" aria-label={`Set-up of ${form.formName}`}>
      <div className="zrv-wf2-trail__head">
        <span className="zrv-wf2-trail__form">
          <OrvexaIcon name="file-stack" className="size-4" /> {form.formName}
        </span>
        <span className="zrv-wf2-trail__count">
          {doneCount} of {steps.length} done
        </span>
      </div>
      <ol className="zrv-wf2-trail__steps">
        {steps.map((step, index) => {
          const body = (
            <>
              <span className="zrv-wf2-trail__no" aria-hidden="true">
                {step.state === 'done' ? (
                  <OrvexaIcon name="check" />
                ) : (
                  <OrvexaIcon name={ICONS[step.key]} />
                )}
              </span>
              <span className="zrv-wf2-trail__label">
                <small>Step {index + 1}</small>
                {step.label}
              </span>
              <span className="sr-only">
                {step.state === 'done'
                  ? ' (done)'
                  : step.state === 'current'
                    ? ' (next step)'
                    : ' (later)'}
              </span>
            </>
          )
          return (
            <li
              key={step.key}
              data-state={step.state}
              data-here={step.key === here ? 'true' : undefined}
            >
              {step.to && step.key !== here ? (
                <Link to={step.to}>{body}</Link>
              ) : (
                <span aria-current={step.key === here ? 'step' : undefined}>{body}</span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/** "Next: …" link to the current set-up step (nothing when it is this page or nothing is left). */
export function SetupNext({
  form,
  workflows = [],
  emailsConfigured = false,
  here,
  className = 'btn-primary',
}) {
  const steps = setupSteps(form, workflows, emailsConfigured)
  const next = steps.find((s) => s.state === 'current')
  if (!next || next.key === here || !next.to || next.key === 'live') return null
  return (
    <Link className={className} to={next.to}>
      Next: {next.action.toLowerCase()} <OrvexaIcon name="arrow-right" className="size-4" />
    </Link>
  )
}
