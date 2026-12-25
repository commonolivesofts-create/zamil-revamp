import { useState } from 'react'
import { Link, useParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import {
  ConfirmDialog,
  Feedback,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { initials } from '@/features/hr/recruitment/shared/hrFormat.js'
import { Ticket } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import {
  DetailSection,
  DetailSkeleton,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import ThPage from '../components/ThPage.jsx'
import { useTrainingHub } from '../TrainingHubContext.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { trainingHubService } from '../trainingHubService.js'
import { fmtRange } from '../thFormat.js'
import {
  ApprovalTimeline,
  DecisionPanel,
  RequestPill,
  RequestSections,
} from './requester/RequesterBits.jsx'
import { MAX_WITHDRAW_NOTE, isWf2Managed } from './requester/requesterShared.js'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import { emptyCopy } from '@/components/feedback/emptyStateCopy.js'

const NOT_FOUND = 'This request does not exist or you cannot see it.'
// Mirrors the sections below so the loading state settles into the same layout.
const LOADING_SECTIONS = Object.freeze([
  { title: 'Request', icon: 'clipboard-list', columns: 3, rows: 2 },
  { title: 'Training session', icon: 'graduation-cap', tone: 'mint', columns: 3, rows: 3 },
  { title: 'Business reason', icon: 'message-square-text', tone: 'amber', columns: 1, rows: 1 },
])

export default function ThRequestDetailPage() {
  const { requestId } = useParams()
  const valid = Number.isSafeInteger(Number(requestId)) && Number(requestId) > 0
  return (
    <ThPage
      title="Training request"
      subtitle="The request, its training session and where it is in approval."
      actions={
        <>
          <Link className="btn-secondary zrv-hr-btn" to={TH_PATHS.requests}>
            <OrvexaIcon name="arrow-left" size={16} /> All requests
          </Link>
          <Link className="btn-primary zrv-hr-btn" to={TH_PATHS.newRequest}>
            <OrvexaIcon name="plus" size={16} /> New request
          </Link>
        </>
      }
    >
      {valid ? (
        <RequestRecord requestId={requestId} />
      ) : (
        <EmptyState {...emptyCopy(NOT_FOUND, 'missing')} />
      )}
    </ThPage>
  )
}

function RequestRecord({ requestId }) {
  const request = useResource(`training-hub:request:${requestId}`, (signal) =>
    trainingHubService.request(requestId, signal),
  )
  if (request.status === 'loading' && !request.data)
    return (
      <div className="th-rq-record">
        <section className="zrv-hr-card th-rq-record__main">
          <DetailSkeleton sections={LOADING_SECTIONS} />
        </section>
      </div>
    )
  return (
    <ResourceState
      resource={request}
      label="training request"
      notFound={NOT_FOUND}
      empty={NOT_FOUND}
    >
      {(r) => <Record request={r} reload={request.reload} />}
    </ResourceState>
  )
}

function Record({ request: r, reload }) {
  const { reloadMe } = useTrainingHub()
  const withdraw = useAdminAction()
  const [confirming, setConfirming] = useState(false)
  const [comment, setComment] = useState('')

  const doWithdraw = async () => {
    const outcome = await withdraw.run(() => trainingHubService.withdraw(r.id, comment.trim()), {
      success: `${r.requestNo} withdrawn.`,
    })
    if (outcome.status === 'success') {
      setConfirming(false)
      setComment('')
      reloadMe()
      reload()
    }
  }
  const approved = r.steps?.filter((step) => step.status === 'APPROVED').length ?? 0

  return (
    <>
      <Ticket
        avatar={initials(r.personName)}
        code={r.requestNo}
        items={[
          { k: 'Employee', v: r.personName, big: true },
          { k: 'Training session', v: r.session.title },
          { k: 'Training dates', v: fmtRange(r.session.startDate, r.session.endDate) },
          { k: 'Status', v: <RequestPill status={r.status} /> },
        ]}
      />
      {!confirming && (
        <Feedback feedback={withdraw.feedback} onDismiss={() => withdraw.setFeedback(null)} />
      )}

      <div className="th-rq-record">
        <section className="zrv-hr-card th-rq-record__main" aria-label="Request record">
          <RequestSections request={r} columns={3} />
        </section>

        <aside className="th-rq-record__side" aria-label="Approval">
          {r.canDecide && (
            <section className="zrv-hr-card th-rq-record__panel">
              <DetailSection
                label="Your decision"
                icon="badge-check"
                title="Your decision"
                description="This request is waiting for you on the Training Hub approval chain."
                bare
              >
                <DecisionPanel request={r} onDone={reload} />
              </DetailSection>
            </section>
          )}
          <section className="zrv-hr-card th-rq-record__panel">
            <DetailSection
              label="Approval route"
              icon="route"
              title="Approval route"
              description={
                r.steps?.length
                  ? `${approved} of ${r.steps.length} steps approved · fixed at submission`
                  : isWf2Managed(r)
                    ? 'In approval in Workflow Manager V2'
                    : 'Decided in Workflow Manager V2'
              }
              bare
            >
              <ApprovalTimeline request={r} />
            </DetailSection>
          </section>
          {r.canWithdraw && (
            <section className="zrv-hr-card th-rq-record__panel">
              <DetailSection
                label="Withdraw"
                icon="undo-2"
                title="Withdraw request"
                description="Changed plans? Withdraw before the training starts to free the seat."
                bare
              >
                <div className="th-rq-decide__actions">
                  <button
                    type="button"
                    className="zrv-ir-btn zrv-ir-btn--danger"
                    onClick={() => setConfirming(true)}
                  >
                    <OrvexaIcon name="undo-2" size={16} /> Withdraw request
                  </button>
                </div>
              </DetailSection>
            </section>
          )}
        </aside>
      </div>

      {confirming && (
        <ConfirmDialog
          title="Withdraw this request?"
          description={`${r.requestNo} · ${r.session.title}. Approvers stop seeing it and any seat is released.`}
          confirmLabel="Withdraw"
          danger
          pending={withdraw.pending}
          feedback={withdraw.feedback}
          onConfirm={doWithdraw}
          onClose={() => {
            if (!withdraw.pending) setConfirming(false)
          }}
        >
          <HrField id="th-withdraw-note" label="Note (optional)">
            <textarea
              id="th-withdraw-note"
              className="ux-textarea zrv-hr-input"
              rows={3}
              maxLength={MAX_WITHDRAW_NOTE}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
          </HrField>
        </ConfirmDialog>
      )}
    </>
  )
}
