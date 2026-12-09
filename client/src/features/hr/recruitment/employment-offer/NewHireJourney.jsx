import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import usePermissions from '@/features/access/usePermissions.js'
import { HR_RECRUITMENT_ACTIONS as ACTIONS } from '../shared/hrRecruitmentActions.js'
import { hrRecruitmentServices } from '../shared/hrRecruitmentService.js'

const ORIENTATION_PATH = '/hr/recruitment/orientation'
const PROBATION_PATH = '/hr/recruitment/probation-evaluation'

const ORIENTATION_LABEL = Object.freeze({
  DRAFT: 'Draft',
  INPROCESS: 'In approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
})
const orientationLabel = (status) =>
  ORIENTATION_LABEL[String(status ?? 'Draft').toUpperCase()] ?? status

/** "4/6 done · 1 not completed"; empty until the schedule is approved and heads start acting. */
function progressText(progress) {
  if (!progress?.total) return ''
  const done = progress.completed + progress.notCompleted
  const missed = progress.notCompleted ? ` · ${progress.notCompleted} not completed` : ''
  return `${done}/${progress.total} activities done${missed}`
}

const orientationCreatePath = (offerId, empNo) =>
  `${ORIENTATION_PATH}?offerId=${encodeURIComponent(offerId)}&empNo=${encodeURIComponent(empNo)}`

// Offers from which HR may start orientation: saved (Complete) or Accepted.
const JOURNEY_STATUSES = Object.freeze(['COMPLETE', 'ACCEPTED'])

/**
 * Bottom of the offer drawer: Offer → Orientation → Probation. HR starts the existing
 * Orientation form from here, prefilled from the offer. A candidate EBS has not created as an
 * employee yet cannot be scheduled; the user is told to finish onboarding first.
 */
export function NewHireJourney({ row, record }) {
  const permissions = usePermissions()
  const navigate = useNavigate()
  const accepted = JOURNEY_STATUSES.includes(row.status)
  const isAccepted = row.status === 'ACCEPTED'
  const [state, setState] = useState({ status: accepted ? 'loading' : 'idle' })
  const [checking, setChecking] = useState(false)
  const [alert, setAlert] = useState('')
  const [choices, setChoices] = useState(null)

  const load = useCallback(async () => {
    const data = await hrRecruitmentServices.offers.getOnboarding(row.offerId)
    setState({ status: 'ready', data })
    return data
  }, [row.offerId])

  useEffect(() => {
    if (!accepted) return undefined
    const controller = new AbortController()
    hrRecruitmentServices.offers
      .getOnboarding(row.offerId, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: 'ready', data })
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        // Non-HR users (403) simply do not see the journey.
        setState({ status: error?.status === 403 ? 'hidden' : 'error' })
      })
    return () => controller.abort()
  }, [accepted, row.offerId])

  if (!accepted || state.status === 'hidden' || state.status === 'idle') return null

  const data = state.status === 'ready' ? state.data : null
  const orientation = data?.orientation ?? null
  const probation = data?.probation ?? null
  const canCreateTraining = permissions.can(ACTIONS.ORIENTATION_CREATE)
  const employeeNo = orientation?.empNo ?? null

  const createTraining = async () => {
    if (checking) return
    setAlert('')
    setChoices(null)
    setChecking(true)
    try {
      // Re-check: EBS may have created the employee since the drawer opened.
      const fresh = await load()
      if (fresh.orientation) return
      if (fresh.reason === 'NOT_AN_EMPLOYEE' || fresh.employeeMatches.length === 0) {
        setAlert(
          `${fresh.candidateName || 'This candidate'} is not an employee yet. Complete the candidate’s onboarding in EBS first, then create the training.`,
        )
        return
      }
      if (fresh.employeeMatches.length === 1) {
        navigate(orientationCreatePath(row.offerId, fresh.employeeMatches[0].empNo))
        return
      }
      setChoices(fresh.employeeMatches)
    } catch {
      setAlert('Could not check the candidate’s employee record. Try again.')
    } finally {
      setChecking(false)
    }
  }

  return (
    <section className="zrv-nhj" aria-label="New-hire journey">
      <h3 className="zrv-nhj__title">New-hire journey</h3>
      <ol className="zrv-nhj__steps">
        <li className={`zrv-nhj__step${isAccepted ? ' zrv-nhj__step--done' : ''}`}>
          <span className="zrv-nhj__label">{isAccepted ? 'Offer accepted' : 'Offer complete'}</span>
          <span className="zrv-nhj__meta">
            {isAccepted ? record?.acceptedDate || '—' : 'Acceptance not recorded yet'}
          </span>
        </li>

        <li className={`zrv-nhj__step${orientation ? ' zrv-nhj__step--done' : ''}`}>
          <span className="zrv-nhj__label">Orientation training</span>
          {state.status === 'loading' && <span className="zrv-nhj__meta">Checking…</span>}
          {state.status === 'error' && (
            <span className="zrv-nhj__meta">Could not load the training status.</span>
          )}
          {orientation && (
            <>
              <span className="zrv-nhj__meta">
                {orientationLabel(orientation.status)}
                {progressText(orientation.progress) && ` · ${progressText(orientation.progress)}`}
              </span>
              <Link
                className="zrv-ir-btn"
                to={`${ORIENTATION_PATH}/${encodeURIComponent(orientation.headerId)}`}
              >
                View training
              </Link>
            </>
          )}
          {data && !orientation && canCreateTraining && (
            <button
              type="button"
              className="zrv-ir-btn zrv-nhj__primary"
              onClick={createTraining}
              disabled={checking}
              aria-busy={checking}
            >
              {checking ? 'Checking…' : 'Create training'}
            </button>
          )}
        </li>

        <li className={`zrv-nhj__step${probation ? ' zrv-nhj__step--done' : ''}`}>
          <span className="zrv-nhj__label">Probation evaluation</span>
          {probation ? (
            <>
              <span className="zrv-nhj__meta">
                {probation.status}
                {probation.totalRating !== null && ` · ${probation.totalRating} pts`}
              </span>
              <Link
                className="zrv-ir-btn"
                to={`${PROBATION_PATH}/${encodeURIComponent(probation.evaluationId)}`}
              >
                View evaluation
              </Link>
            </>
          ) : employeeNo && permissions.can(ACTIONS.PROBATION_CREATE) ? (
            <Link
              className="zrv-ir-btn"
              to={`${PROBATION_PATH}?empNo=${encodeURIComponent(employeeNo)}`}
            >
              Start probation
            </Link>
          ) : (
            <span className="zrv-nhj__meta">After orientation</span>
          )}
        </li>
      </ol>

      {alert && (
        <div className="zrv-nhj__alert" role="alert">
          {alert}
        </div>
      )}

      {choices && (
        <div className="zrv-nhj__choices" role="group" aria-label="Matching employees">
          <p>Several employees match this candidate. Choose the new hire:</p>
          <ul>
            {choices.map((match) => (
              <li key={match.empNo}>
                <button
                  type="button"
                  className="zrv-ir-btn"
                  onClick={() => navigate(orientationCreatePath(row.offerId, match.empNo))}
                >
                  #{match.empNo} · {match.fullName}
                  {match.position ? ` · ${match.position}` : ''}
                  {match.startDate ? ` · joined ${match.startDate}` : ''}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
