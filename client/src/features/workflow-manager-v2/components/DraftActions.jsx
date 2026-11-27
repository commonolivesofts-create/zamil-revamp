import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'

// Shared by every version editor of Workflow Manager V2 (workflow, mapping, template).
// Keeping the wording, button order and disabled states here makes all three editors behave
// the same way: Discard on the left (secondary), Save draft on the right (primary).

/** Unsaved / saved indicator shown next to the version badge. */
export function DraftStatus({ dirty }) {
  return (
    <span className={`zrv-wf2-mapside__dirty${dirty ? ' is-dirty' : ''}`} aria-live="polite">
      <OrvexaIcon name={dirty ? 'circle-dot' : 'cloud-check'} />
      {dirty ? 'Unsaved changes' : 'All changes saved'}
    </span>
  )
}

/** Discard + Save draft actions of a draft version. */
export function DraftSaveActions({ dirty, pending, onDiscard, onSave, saveLabel = 'Save draft' }) {
  return (
    <div className="zrv-wf2-mapside__save">
      <button type="button" className="btn-secondary" disabled={!dirty || pending} onClick={onDiscard}>
        Discard
      </button>
      <button type="button" className="btn-primary" disabled={!dirty || pending} onClick={onSave}>
        <OrvexaIcon name="save" className="size-4" /> {pending ? 'Saving…' : saveLabel}
      </button>
    </div>
  )
}
