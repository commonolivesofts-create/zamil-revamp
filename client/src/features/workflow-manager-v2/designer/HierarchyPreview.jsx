import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ACTION_LABELS, MODE_LABELS, describeApprover, describeCondition } from '../wf2DesignModel.js'

const APPROVER_ICONS = {
  EMPLOYEE: 'user',
  ROLE: 'users',
  REQUESTER: 'user-round',
  SUPERVISOR: 'network',
  EMPLOYEE_FROM_FIELD: 'id-card',
  LOOKUP_LIST: 'list',
}

const howMany = (level) =>
  level.approvers.length > 1 || level.mode !== 'ANY'
    ? `${MODE_LABELS[level.mode]}${level.mode === 'QUORUM' ? ` (${level.quorum})` : ''}`
    : 'One approval'

// The approval route as a picture: one lane per route (with its condition in Advanced mode),
// each lane a left-to-right flow Submitted → numbered levels → decision. Each level shows who
// approves, how many must approve, the due time and who is informed.
export default function HierarchyPreview({ config, designMode, roles = [] }) {
  const advanced = designMode === 'ADVANCED'
  const lastHasCondition = Boolean(config.routes.at(-1)?.condition)
  return (
    <div className="zrv-wf2-lanes">
      {config.routes.map((route, r) => (
        <section key={route.id} className="zrv-wf2-lane" aria-label={route.name}>
          {advanced && (
            <header className="zrv-wf2-lane__head">
              <span className="zrv-wf2-route-no">{r + 1}</span>
              <b>{route.name}</b>
              <span className="zrv-wf2-lane__when">
                <OrvexaIcon name="filter" className="size-4" />
                {route.condition ? `When ${describeCondition(route.condition, config.fields)}` : 'Every other request'}
              </span>
            </header>
          )}
          <ol className="zrv-wf2-flow">
            <li className="zrv-wf2-fnode zrv-wf2-fnode--start">
              <span className="zrv-wf2-fnode__icon" aria-hidden="true">
                <OrvexaIcon name="send" />
              </span>
              <b>Request submitted</b>
              <small>by the requester</small>
            </li>
            {route.levels.map((level, i) => (
              <li key={level.id} className="zrv-wf2-fnode">
                <span className="zrv-wf2-fnode__step">Level {i + 1}</span>
                <b>{level.name}</b>
                <ul className="zrv-wf2-fnode__people">
                  {level.approvers.map((rule, k) => (
                    <li key={k}>
                      <OrvexaIcon name={APPROVER_ICONS[rule.type] ?? 'user'} className="size-4" />
                      {describeApprover(rule, config.fields, roles)}
                    </li>
                  ))}
                  {!level.approvers.length && <li className="is-missing">No approver yet</li>}
                </ul>
                <span className="zrv-wf2-fnode__meta">
                  <span>
                    <OrvexaIcon name="check-check" className="size-4" /> {howMany(level)}
                  </span>
                  {level.sla?.dueHours ? (
                    <span>
                      <OrvexaIcon name="clock" className="size-4" /> Due in {level.sla.dueHours} h
                    </span>
                  ) : null}
                </span>
                {level.fyi.length > 0 && (
                  <span className="zrv-wf2-fnode__fyi">
                    <OrvexaIcon name="eye" className="size-4" /> Informed:{' '}
                    {level.fyi.map((rule) => describeApprover(rule, config.fields, roles)).join(', ')}
                  </span>
                )}
                <small className="zrv-wf2-fnode__actions">{level.actions.map((a) => ACTION_LABELS[a]).join(' · ')}</small>
              </li>
            ))}
            {!route.levels.length && (
              <li className="zrv-wf2-fnode is-missing">
                <b>No levels yet</b>
                <small>Add a level in step 3.</small>
              </li>
            )}
            <li className="zrv-wf2-fnode zrv-wf2-fnode--end">
              <span className="zrv-wf2-fnode__icon" aria-hidden="true">
                <OrvexaIcon name="flag" />
              </span>
              <b>Decision</b>
              <small>Form status updated · requester informed</small>
            </li>
          </ol>
        </section>
      ))}
      {advanced && lastHasCondition && (
        <p className="zrv-admin-hint">A request that matches no route stops with a problem for an administrator to fix.</p>
      )}
    </div>
  )
}
