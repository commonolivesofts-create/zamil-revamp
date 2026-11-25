import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { ACTION_LABELS, MODE_LABELS, describeApprover, describeCondition } from '../wf2DesignModel.js'

// Read-only picture of the complete approval hierarchy: routes in order, each with its
// condition and numbered levels (approvers, parallel rule, FYI, actions and timing).
export default function HierarchyPreview({ config, designMode, roles = [] }) {
  const lastHasCondition = Boolean(config.routes.at(-1)?.condition)
  return (
    <div className="zrv-wf2-hierarchy">
      {config.routes.map((route, r) => (
        <section key={route.id} className="zrv-wf2-hierarchy__route" aria-label={route.name}>
          <header>
            {designMode === 'ADVANCED' && <span className="zrv-wf2-route-no">{r + 1}</span>}
            <b>{route.name}</b>
            <small>{designMode === 'ADVANCED' ? `When: ${describeCondition(route.condition, config.fields)}` : 'Every request'}</small>
          </header>
          <ol className="zrv-wf2-hierarchy__levels">
            <li className="zrv-wf2-hierarchy__start">Request submitted</li>
            {route.levels.map((level) => (
              <li key={level.id}>
                <b>{level.name}</b>
                <ul className="zrv-wf2-chips">
                  {level.approvers.map((rule, i) => (
                    <li key={i}>{describeApprover(rule, config.fields, roles)}</li>
                  ))}
                </ul>
                <small>
                  {level.approvers.length > 1 || level.mode !== 'ANY'
                    ? `${MODE_LABELS[level.mode]}${level.mode === 'QUORUM' ? ` (${level.quorum})` : ''}`
                    : 'Single approval'}
                  {' · '}
                  {level.actions.map((a) => ACTION_LABELS[a]).join(', ')}
                  {level.sla.dueHours ? ` · due in ${level.sla.dueHours} h` : ''}
                </small>
                {level.fyi.length > 0 && (
                  <small>
                    <Badge tone="neutral">FYI</Badge> {level.fyi.map((rule) => describeApprover(rule, config.fields, roles)).join(', ')}
                  </small>
                )}
              </li>
            ))}
            <li className="zrv-wf2-hierarchy__end">Form status updated · requester informed</li>
          </ol>
        </section>
      ))}
      {designMode === 'ADVANCED' && lastHasCondition && (
        <p className="zrv-admin-hint">A request that matches no route stops with an exception for an administrator.</p>
      )}
    </div>
  )
}
