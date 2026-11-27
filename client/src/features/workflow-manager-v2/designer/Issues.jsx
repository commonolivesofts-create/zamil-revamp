import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'

/** The messages of a card or row, in red (must fix) or amber (good to know). */
export function IssueList({ items }) {
  if (!items.length) return null
  return (
    <ul className="zrv-wf2-issues">
      {items.map((f, i) => (
        <li key={`${f.path}-${f.code}-${i}`} data-severity={f.severity === 'ERROR' ? 'error' : 'warning'}>
          <OrvexaIcon name={f.severity === 'ERROR' ? 'circle-alert' : 'triangle-alert'} className="size-4" />
          <span>{f.message}</span>
        </li>
      ))}
    </ul>
  )
}
