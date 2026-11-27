import { useEffect, useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import { LifecycleBadge } from '../components/Wf2Ui.jsx'
import { STEPS, changedSinceSave, explainNotes, stepOf } from '../wf2MappingModel.js'

const stepLabel = (key) => STEPS.find((s) => s.key === key)?.label ?? ''

/** Ids that just turned from "to do" to "done" (shown as "Fixed" for a few seconds). */
function useJustFixed(checks) {
  const previous = useRef(null)
  const [fixed, setFixed] = useState(() => new Set())
  const signature = checks.map((c) => `${c.id}:${c.ok ? 1 : 0}`).join('|')
  useEffect(() => {
    const before = previous.current
    previous.current = new Map(checks.map((c) => [c.id, c.ok]))
    if (!before) return undefined
    const now = checks.filter((c) => c.ok && before.get(c.id) === false).map((c) => c.id)
    if (!now.length) return undefined
    setFixed((current) => new Set([...current, ...now]))
    const timer = window.setTimeout(
      () => setFixed((current) => new Set([...current].filter((id) => !now.includes(id)))),
      4000,
    )
    return () => window.clearTimeout(timer)
    // The signature captures every change of the checks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])
  return fixed
}

/**
 * Right-hand column of the mapping editor: version and save, the live checklist (updates as
 * the user edits; a solved item ticks and briefly shows "Fixed"), the database checks of the last
 * save (an item whose part was edited shows "Edited — save to re-check"), and review/publication.
 */
export default function MappingSidebar({ detail, checks, findings, savedConfig, config, dirty, canEdit, pending, onSave, onDiscard, onOpen, publication, history }) {
  const done = checks.filter((c) => c.ok).length
  const fixed = useJustFixed(checks)
  const errors = findings.filter((f) => f.severity === 'ERROR')
  const notes = explainNotes(findings.filter((f) => f.severity === 'WARNING'), savedConfig)
  const todo = checks.filter((c) => !c.ok)
  const doneItems = checks.filter((c) => c.ok && !fixed.has(c.id))
  const percent = checks.length ? Math.round((done / checks.length) * 100) : 100

  return (
    <aside className="zrv-wf2-mapside" aria-label="Checks and publication">
      <section className="zrv-wf2-mapside__card zrv-wf2-mapside__savecard">
        <div className="zrv-wf2-mapside__version">
          <div>
            <span className="zrv-wf2-mapside__eyebrow">Version {detail.versionNo}</span>
            <LifecycleBadge state={detail.lifecycleState} />
          </div>
          {canEdit && (
            <span className={`zrv-wf2-mapside__dirty${dirty ? ' is-dirty' : ''}`}>
              <OrvexaIcon name={dirty ? 'circle-dot' : 'cloud-check'} /> {dirty ? 'Unsaved changes' : 'All changes saved'}
            </span>
          )}
        </div>
        {canEdit && (
          <div className="zrv-wf2-mapside__save">
            <button type="button" className="btn-secondary" disabled={!dirty || pending} onClick={onDiscard}>
              Discard
            </button>
            <button type="button" className="btn-primary" disabled={!dirty || pending} onClick={onSave}>
              <OrvexaIcon name="save" className="size-4" /> {pending ? 'Saving…' : 'Save draft'}
            </button>
          </div>
        )}
      </section>

      <section className="zrv-wf2-mapside__card" aria-labelledby="wf2-live-checks">
        <div className="zrv-wf2-mapside__head">
          <h2 id="wf2-live-checks">What is left to do</h2>
          <span className={`zrv-wf2-mapside__score${done === checks.length ? ' is-done' : ''}`}>
            {done} of {checks.length} ready
          </span>
        </div>
        <div className="zrv-wf2-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Mapping completeness">
          <span style={{ width: `${percent}%` }} />
        </div>
        {todo.length === 0 && (
          <p className="zrv-wf2-mapside__clean">
            <OrvexaIcon name="party-popper" /> Everything is filled in. Save, then send it for review.
          </p>
        )}
        <ul className="zrv-wf2-checklist">
          {[...todo, ...checks.filter((c) => c.ok && fixed.has(c.id))].map((check) => (
            <li key={check.id} className={check.ok ? 'is-ok' : 'is-todo'}>
              <button type="button" onClick={() => onOpen(check.step)}>
                <span className="zrv-wf2-checklist__mark" aria-hidden="true">
                  <OrvexaIcon name={check.ok ? 'check' : 'circle'} />
                </span>
                <span className="zrv-wf2-checklist__text">
                  <b>{check.label}</b>
                  {!check.ok && check.hint && <small>{check.hint}</small>}
                  {!check.ok && <small className="zrv-wf2-checklist__where">In “{stepLabel(check.step)}”</small>}
                </span>
                {fixed.has(check.id) && <span className="zrv-wf2-checklist__fixed">Fixed</span>}
                <span className="sr-only">{check.ok ? ' (done)' : ' (to do)'}</span>
              </button>
            </li>
          ))}
        </ul>
        {doneItems.length > 0 && (
          <details className="zrv-wf2-checklist__done">
            <summary>
              <OrvexaIcon name="circle-check" className="size-4" /> Done ({doneItems.length})
            </summary>
            <ul className="zrv-wf2-checklist">{doneItems.map((check) => (
            <li key={check.id} className={check.ok ? 'is-ok' : 'is-todo'}>
              <button type="button" onClick={() => onOpen(check.step)}>
                <span className="zrv-wf2-checklist__mark" aria-hidden="true">
                  <OrvexaIcon name={check.ok ? 'check' : 'circle'} />
                </span>
                <span className="zrv-wf2-checklist__text">
                  <b>{check.label}</b>
                  {!check.ok && check.hint && <small>{check.hint}</small>}
                  {!check.ok && <small className="zrv-wf2-checklist__where">In “{stepLabel(check.step)}”</small>}
                </span>
                {fixed.has(check.id) && <span className="zrv-wf2-checklist__fixed">Fixed</span>}
                <span className="sr-only">{check.ok ? ' (done)' : ' (to do)'}</span>
              </button>
            </li>
          ))}</ul>
          </details>
        )}

        <div className="zrv-wf2-mapside__db">
          <span className="zrv-wf2-mapside__eyebrow">Checked against the database when you saved</span>
          {!errors.length && (
            <p className="zrv-wf2-mapside__clean">
              <OrvexaIcon name="shield-check" />{' '}
              {dirty ? 'No problems at the last save. Save to check your changes.' : 'No problems against the live database.'}
            </p>
          )}
          {errors.length > 0 && (
            <>
              <span className="zrv-wf2-mapside__subhead is-bad">Problems to fix ({errors.length})</span>
              <ul className="zrv-wf2-dbchecks">
                {errors.map((finding, index) => {
                  const edited = dirty && changedSinceSave(finding.path, savedConfig, config)
                  return (
                    <li key={`${finding.path}-${finding.code}-${index}`} data-tone={edited ? 'edited' : 'error'}>
                      <button type="button" onClick={() => onOpen(stepOf(finding.path))}>
                        <OrvexaIcon name={edited ? 'pencil-line' : 'circle-alert'} />
                        <span>
                          {finding.message}
                          {edited && <small>Edited — save to re-check</small>}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {notes.length > 0 && (
            <details className="zrv-wf2-notes">
              <summary>
                <OrvexaIcon name="info" className="size-4" /> Good to know ({notes.length})
                <small>Does not stop publishing</small>
              </summary>
              <ul>
                {notes.map((note) => (
                  <li key={note.key}>
                    <button type="button" onClick={() => onOpen(note.step)}>
                      {note.text}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </section>

      <section className="zrv-wf2-mapside__card" aria-labelledby="wf2-publish">
        <div className="zrv-wf2-mapside__head">
          <h2 id="wf2-publish">Publish</h2>
        </div>
        <p className="zrv-wf2-mapside__note">No approval is needed. After publishing, design the workflow that uses these values.</p>
        {publication}
        <details className="zrv-wf2-mapside__history">
          <summary>
            <OrvexaIcon name="history" className="size-4" /> Activity
          </summary>
          {history.status === 'ready' && history.data.length ? (
            <ol>
              {history.data.map((item) => (
                <li key={item.reviewId}>
                  <b>{item.action.replace('_', ' ').toLowerCase()}</b> · {item.actorName ?? 'unknown'}
                  <small>{formatInstant(item.actedAt)}</small>
                  {item.comment && <q>{item.comment}</q>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="zrv-wf2-mapside__note">{history.status === 'loading' ? 'Loading…' : 'No review activity yet.'}</p>
          )}
        </details>
      </section>
    </aside>
  )
}
