import { Link } from 'react-router'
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
        <p>This form has its own connection to Workflow Manager. Nothing else to set up before going live.</p>
      </Callout>
    )
  }
  const problems = connectionProblems(form)
  const target = form.genericConnection?.target
  if (problems.length) {
    return (
      <Callout icon="plug" tone="warn" title="Finish the status mapping to go live">
        <p>This form needs no code: Workflow Manager updates its status itself once the data mapping says how.</p>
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
        When live, Workflow Manager sets <b>{target?.column}</b> of <b>{target?.object}</b> for each request. No
        development work is needed.
      </p>
    </Callout>
  )
}

/** The exact status values V2 will write, for the Go live confirmation of a form without code. */
export function StatusWritePreview({ form }) {
  const target = form.genericConnection?.target
  if (form.handlerRegistered || !target) return null
  return (
    <div className="zrv-wf2-statuswrite">
      <p>
        Workflow Manager will update <b>{target.column}</b> in <b>{target.object}</b> (only the submitted record):
      </p>
      <table className="zrv-admin-table">
        <thead>
          <tr>
            <th scope="col">When the request is</th>
            <th scope="col">The status becomes</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(STATUS_OUTCOME_LABELS).map(([outcome, label]) => (
            <tr key={outcome}>
              <td>{label}</td>
              <td>
                <code>{target.values[outcome] ?? '—'}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
