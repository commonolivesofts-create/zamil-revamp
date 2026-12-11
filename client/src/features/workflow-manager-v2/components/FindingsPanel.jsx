import { memo } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'

// Server validation findings: errors block publication, warnings are informational.
// `stepOf(path)` and `onOpen(step)` let a finding jump to the editor step that fixes it.
function FindingsPanel({ findings, stepOf, steps, onOpen }) {
  if (!findings.length) {
    return (
      <p className="zrv-wf2-findings__ok" role="status">
        <OrvexaIcon name="circle-check" /> No problems found against the live database.
      </p>
    )
  }
  const errors = findings.filter((f) => f.severity === 'ERROR')
  const warnings = findings.filter((f) => f.severity === 'WARNING')
  const label = (path) => steps?.find((s) => s.key === stepOf?.(path))?.label
  const list = (items, tone) => (
    <ul className={`zrv-wf2-findings__list zrv-wf2-findings__list--${tone}`}>
      {items.map((finding, index) => (
        <li key={`${finding.path}-${finding.code}-${index}`}>
          <OrvexaIcon name={tone === 'error' ? 'circle-alert' : 'triangle-alert'} />
          <span>{finding.message}</span>
          {onOpen && label(finding.path) && (
            <button type="button" className="zrv-admin-link" onClick={() => onOpen(finding.path)}>
              Find in {label(finding.path)}
            </button>
          )}
        </li>
      ))}
    </ul>
  )
  return (
    <div className="zrv-wf2-findings">
      {errors.length > 0 && (
        <>
          <p className="zrv-wf2-findings__title" role="alert">
            {errors.length} problem{errors.length === 1 ? '' : 's'} to fix before publishing
          </p>
          {list(errors, 'error')}
        </>
      )}
      {warnings.length > 0 && (
        <>
          <p className="zrv-wf2-findings__title">{warnings.length} note{warnings.length === 1 ? '' : 's'}</p>
          {list(warnings, 'warning')}
        </>
      )}
    </div>
  )
}

// Re-renders only when the findings (or how they are grouped) change.
export default memo(FindingsPanel)
