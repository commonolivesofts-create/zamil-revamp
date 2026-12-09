import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'

// Shared by every version editor of Workflow Manager V2 (workflow, mapping, template).
// Keeping the wording, button order and disabled states here makes all three editors behave
// the same way: an optional leading action, then Discard (secondary), Save draft (primary).

/** Unsaved / saved indicator shown next to the version badge. */
export function DraftStatus({ dirty }) {
  return (
    <span className={`zrv-wf2-mapside__dirty${dirty ? ' is-dirty' : ''}`} aria-live="polite">
      <OrvexaIcon name={dirty ? 'circle-dot' : 'cloud-check'} />
      {dirty ? 'Unsaved changes' : 'All changes saved'}
    </span>
  )
}

/**
 * Draft actions. `leading` renders an extra action (Delete draft) in the same row as
 * Discard and Save draft; `canEdit` hides the save actions on a read-only draft.
 */
export function DraftSaveActions({
  dirty,
  pending,
  onDiscard,
  onSave,
  saveLabel = 'Save draft',
  discardLabel = 'Discard',
  leading = null,
  canEdit = true,
}) {
  const classes = ['zrv-wf2-mapside__save']
  if (leading) classes.push('has-leading')
  if (!canEdit) classes.push('no-edit')
  return (
    <div className={classes.join(' ')}>
      {leading}
      {canEdit && (
        <>
          <button
            type="button"
            className="btn-secondary"
            disabled={!dirty || pending}
            onClick={onDiscard}
          >
            <OrvexaIcon name="rotate-ccw" className="size-4" /> {discardLabel}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!dirty || pending}
            onClick={onSave}
          >
            <OrvexaIcon name="save" className="size-4" /> {pending ? 'Saving…' : saveLabel}
          </button>
        </>
      )}
    </div>
  )
}
