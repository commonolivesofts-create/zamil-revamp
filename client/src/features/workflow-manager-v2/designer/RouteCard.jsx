import { memo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { MODE_LABELS, describeApprover, describeCondition } from '../wf2DesignModel.js'
import { issueTone, issuesAt, useAllIssues } from './designIssues.js'

// Who approves decides a level's colour, so the route reads at a glance and changes as you edit.
const KINDS = {
  SUPERVISOR: { tone: 'manager', icon: 'network', label: 'Manager' },
  EMPLOYEE: { tone: 'person', icon: 'user', label: 'Person' },
  ROLE: { tone: 'role', icon: 'users', label: 'Role' },
  EMPLOYEE_FROM_FIELD: { tone: 'field', icon: 'id-card', label: 'From the form' },
  LOOKUP_LIST: { tone: 'list', icon: 'list', label: 'List' },
  REQUESTER: { tone: 'requester', icon: 'user-round', label: 'Requester' },
}
const kindOf = (rule) => KINDS[rule?.type] ?? { tone: 'empty', icon: 'circle-dashed', label: '' }

const howMany = (level) =>
  level.approvers.length < 2 && level.mode === 'ANY' ? null : level.mode === 'QUORUM' ? `${level.quorum} must approve` : MODE_LABELS[level.mode]

/**
 * The approval route as a vertical timeline: Submitted → each level (gradient by who approves,
 * ringed when a check points at it) → Approved. Clicking a level opens the Approvers step.
 */
function RouteCard({ config, designMode, roles = [], onOpen }) {
  const [picked, setPicked] = useState(0)
  const findings = useAllIssues()
  const advanced = designMode === 'ADVANCED' && config.routes.length > 1
  const r = Math.min(picked, config.routes.length - 1)
  const route = config.routes[r]
  if (!route) return null
  const kinds = [...new Set(config.routes.flatMap((x) => x.levels.flatMap((l) => l.approvers.map((a) => a.type))))].filter((t) => KINDS[t])

  return (
    <div className="zrv-wf2-rcard">
      {advanced && (
        <div className="zrv-wf2-rcard__paths" role="tablist" aria-label="Paths">
          {config.routes.map((x, i) => (
            <button key={x.id} type="button" role="tab" aria-selected={i === r} onClick={() => setPicked(i)}>
              {x.name}
            </button>
          ))}
        </div>
      )}
      {advanced && (
        <p className="zrv-wf2-rcard__when">
          <OrvexaIcon name="filter" className="size-4" />
          {route.condition ? `When ${describeCondition(route.condition, config.fields)}` : 'Every other request'}
        </p>
      )}
      <ol className="zrv-wf2-rcard__flow">
        <li className="zrv-wf2-rnode" data-tone="start">
          <span className="zrv-wf2-rnode__dot" aria-hidden="true">
            <OrvexaIcon name="send" />
          </span>
          <span className="zrv-wf2-rnode__body">
            <b>Submitted</b>
            <small>by the requester</small>
          </span>
        </li>
        {route.levels.map((level, i) => {
          const tones = [...new Set(level.approvers.map((a) => kindOf(a).tone))]
          const tone = tones[0] ?? 'empty'
          const issue = issueTone(issuesAt(findings, `routes[${r}].levels[${i}]`))
          const many = howMany(level)
          return (
            <li key={level.id} className="zrv-wf2-rnode" data-tone={tone} data-tone2={tones[1] ?? tone} data-issue={issue}>
              <button type="button" className="zrv-wf2-rnode__hit" onClick={() => onOpen?.('levels')} aria-label={`Open ${level.name}`}>
                <span className="zrv-wf2-rnode__dot" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="zrv-wf2-rnode__body">
                  <b>
                    {level.name}
                    {issue && <OrvexaIcon name={issue === 'error' ? 'circle-alert' : 'triangle-alert'} className="zrv-wf2-rnode__flag size-4" />}
                  </b>
                  {level.approvers.length ? (
                    <span className="zrv-wf2-rnode__who">
                      {level.approvers.map((rule, k) => (
                        <span key={k} className="zrv-wf2-rnode__chip" data-tone={kindOf(rule).tone}>
                          <OrvexaIcon name={kindOf(rule).icon} className="size-4" />
                          {describeApprover(rule, config.fields, roles)}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <small className="zrv-wf2-rnode__missing">No approver yet</small>
                  )}
                  {(many || level.sla?.dueHours || level.fyi.length > 0) && (
                    <small className="zrv-wf2-rnode__meta">
                      {[many, level.sla?.dueHours ? `Due in ${level.sla.dueHours} h` : null, level.fyi.length ? `${level.fyi.length} informed` : null].filter(Boolean).join(' · ')}
                    </small>
                  )}
                </span>
              </button>
            </li>
          )
        })}
        {!route.levels.length && (
          <li className="zrv-wf2-rnode" data-tone="empty" data-issue="error">
            <span className="zrv-wf2-rnode__dot" aria-hidden="true">?</span>
            <span className="zrv-wf2-rnode__body">
              <b>No approval level yet</b>
            </span>
          </li>
        )}
        <li className="zrv-wf2-rnode" data-tone="end">
          <span className="zrv-wf2-rnode__dot" aria-hidden="true">
            <OrvexaIcon name="flag" />
          </span>
          <span className="zrv-wf2-rnode__body">
            <b>Approved</b>
            <small>form updated · requester told</small>
          </span>
        </li>
      </ol>
      {kinds.length > 0 && (
        <ul className="zrv-wf2-rcard__legend" aria-label="Colours">
          {kinds.map((t) => (
            <li key={t} data-tone={KINDS[t].tone}>
              {KINDS[t].label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Re-renders only when the design or the roles change, not on every designer render.
export default memo(RouteCard)
