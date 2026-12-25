import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import './EmptyState.css'

const ICONS = Object.freeze({
  empty: 'inbox',
  filtered: 'search-x',
  missing: 'file-search',
  error: 'triangle-alert',
})

/**
 * The application's "nothing here" state: icon, title, one helping line and an optional action,
 * centred in the space it is given.
 *
 *   kind: empty (nothing exists yet) | filtered (nothing matches the search or filters) |
 *     missing (the record does not exist) | error (the data could not be loaded; an alert);
 *   variant: page (panels and whole lists) | compact (cards, table cells, dialogs) |
 *     inline (one line, for dropdown lists; no text or action);
 *   icon: overrides the icon of the kind; action: a button or link that really works here;
 *   role: pass null inside a container that already is a live region.
 */
export default function EmptyState({
  kind = 'empty',
  variant = 'page',
  icon,
  title,
  text,
  action,
  role = kind === 'error' ? 'alert' : 'status',
}) {
  return (
    <div className={`zrv-empty zrv-empty--${variant} zrv-empty--${kind}`} role={role ?? undefined}>
      <span className="zrv-empty__icon" aria-hidden="true">
        <OrvexaIcon name={icon || ICONS[kind]} />
      </span>
      <div className="zrv-empty__copy">
        <p className="zrv-empty__title">
          {typeof title === 'string' ? title.replace(/\.$/, '') : title}
        </p>
        {text && variant !== 'inline' && <p className="zrv-empty__text">{text}</p>}
      </div>
      {action && variant !== 'inline' && <div className="zrv-empty__action">{action}</div>}
    </div>
  )
}

/** The empty state as the only row of a table; stays in view when the table scrolls sideways. */
export function EmptyTableRow({ colSpan, ...state }) {
  return (
    <tr className="zrv-empty-row">
      <td colSpan={colSpan} className="zrv-empty-cell">
        <EmptyState variant="compact" {...state} />
      </td>
    </tr>
  )
}
