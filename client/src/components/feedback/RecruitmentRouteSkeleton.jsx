import ContentSkeleton from './ContentSkeleton.jsx'
import './RecruitmentRouteSkeleton.css'

const FLOW_STEPS = 5

function Block({ className = '' }) {
  return <span className={`zrv-content-skeleton__block ${className}`.trim()} aria-hidden="true" />
}

// Route-level loading fallback for the HR form pages that use RecruitmentLoader.
// It mirrors the page frame (header, workflow stepper, toolbar) and reuses the
// form skeleton for the body, so the page does not replace it with a different
// second skeleton once its chunk has loaded.
export default function RecruitmentRouteSkeleton({
  flow = true,
  current = 0,
  label = 'Loading page',
}) {
  return (
    <div className="zrv-hr zrv-rs">
      <div className="zrv-rs__header" aria-hidden="true">
        <div className="zrv-rs__head">
          <Block className="zrv-rs__crumb" />
          <Block className="zrv-rs__title" />
          <Block className="zrv-rs__sub" />
        </div>
        {flow && (
          <div
            className="zrv-rs__flow"
            style={{ '--n': FLOW_STEPS, '--f': current }}
          >
            {Array.from({ length: FLOW_STEPS }, (_, index) => (
              <span
                key={index}
                className={`zrv-rs__step${index === current ? ' zrv-rs__step--on' : ''}`}
              >
                <Block className="zrv-rs__step-n" />
                <span className="zrv-rs__step-copy">
                  <Block className="zrv-rs__step-name" />
                  <Block className="zrv-rs__step-hint" />
                </span>
              </span>
            ))}
          </div>
        )}
        <div className="zrv-rs__toolbar">
          <span className="zrv-rs__tools">
            <Block className="zrv-rs__tool" />
            <Block className="zrv-rs__tool" />
            <Block className="zrv-rs__tool" />
          </span>
          <Block className="zrv-rs__save" />
        </div>
      </div>
      <div className="zrv-rs__body">
        <ContentSkeleton variant="form" label={label} pageChrome={false} />
      </div>
    </div>
  )
}
