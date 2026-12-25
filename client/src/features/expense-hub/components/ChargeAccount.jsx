import { SEGMENT_LABEL } from '../ehFormat.js'

/** The charge account an expense goes to, segment by segment, naming the ones Fusion refuses. */
export default function ChargeAccount({ segments }) {
  if (!segments?.length) return null
  const refused = segments.filter((segment) => !segment.ok)
  return (
    <section className="eh-account" aria-label="Charge account">
      <h3>Charge account</h3>
      <dl>
        {segments.map((segment) => (
          <div key={segment.segment} className={segment.ok ? undefined : 'eh-is-bad'}>
            <dt>{SEGMENT_LABEL[segment.segment] ?? segment.segment}</dt>
            <dd>
              <b>{segment.value}</b>
              <span>{segment.description ?? 'Not in Oracle Fusion'}</span>
            </dd>
          </div>
        ))}
      </dl>
      {refused.length > 0 && (
        <p role="alert">
          Not usable in Oracle Fusion:{' '}
          {refused.map((segment) => SEGMENT_LABEL[segment.segment] ?? segment.segment).join(', ')}.
        </p>
      )}
    </section>
  )
}
