// The session drawer of the requester pages (catalog, calendar): facts, seats, the caller's
// eligibility and own request, with Request / Nominate links to the new-request page.
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { DetailSection } from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE } from '../../thFormat.js'
import { TH_PATHS } from '../../trainingHubPaths.js'
import { trainingHubService } from '../../trainingHubService.js'
import { EligibilitySection, SessionDrawer, Tone } from './SessionBits.jsx'
import { sessionPhase } from './sessionModel.js'

const PILL_TONE = Object.freeze({ good: 'ok', warn: 'warn', bad: 'bad', neutral: 'muted' })

/**
 * @param {{ session: object, today: string, me: object, request?: object | null,
 *   onClose: () => void }} props  `session.eligibility` (catalog rows) is used as is; without it
 *   an upcoming session's eligibility is loaded for the caller.
 */
export default function CatalogDrawer({ session, today, me, request = null, onClose }) {
  const open = session.status !== 'CANCELLED' && sessionPhase(session, today) === 'upcoming'
  const known = Object.hasOwn(session, 'eligibility')
  const loaded = useResource(
    open && !known ? `training-hub:eligibility:${session.id}:${me.personId}` : null,
    (signal) => trainingHubService.eligibility(session.id, me.personId, signal),
  )
  const eligibility = known ? session.eligibility : loaded.data
  const canRequest = open && Boolean(eligibility?.ok) && !request
  const requestTo = `${TH_PATHS.newRequest}?session=${session.id}`

  return (
    <SessionDrawer
      session={session}
      today={today}
      onClose={onClose}
      actions={
        <>
          {canRequest && (
            <Link className="zrv-ir-btn zrv-ir-btn--primary" to={requestTo}>
              <OrvexaIcon name="send" size={16} />
              {eligibility.willWaitlist ? 'Request (waitlist)' : 'Request this session'}
            </Link>
          )}
          {open && me.hasTeam && (
            <Link className="zrv-ir-btn" to={requestTo}>
              <OrvexaIcon name="user-plus" size={16} />
              Nominate a team member
            </Link>
          )}
          {!open && (
            <span className="th-hrc-muted">
              {session.status === 'CANCELLED'
                ? 'This session was cancelled.'
                : 'This session has started, so it no longer takes requests.'}
            </span>
          )}
        </>
      }
    >
      {request && (
        <DetailSection label="Your request" icon="ticket-check" title="Your request">
          <p className="th-hrc-request">
            <Tone tone={PILL_TONE[REQUEST_STATUS_TONE[request.status]] ?? 'muted'}>
              {REQUEST_STATUS_LABEL[request.status] ?? request.status}
            </Tone>
            <Link to={TH_PATHS.request(request.id)}>
              Open {request.requestNo ?? 'request'}
              <OrvexaIcon name="arrow-right" size={14} />
            </Link>
          </p>
        </DetailSection>
      )}
      {open && (
        <EligibilitySection
          eligibility={eligibility}
          loading={!known && loaded.status === 'loading'}
          failed={!known && loaded.status === 'error'}
        />
      )}
    </SessionDrawer>
  )
}
