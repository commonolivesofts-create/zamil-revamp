import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { PATHS } from '@/features/workflow-manager-v2/wf2Model.js'

// Above the form: where the approval stands, or that the record belongs to the old application.
export function RecordNote({ record }) {
  if (record?.legacy)
    return (
      <div className="zrv-qt-recordnote" role="note">
        <OrvexaIcon name="lock" size={16} />
        <span>
          This record was created in the old application. It can be viewed and printed, not changed.
        </span>
      </div>
    )
  const approval = record?.approval
  if (!approval) return null
  const waiting = record.status === 'INPROCESS'
  return (
    <div className="zrv-qt-recordnote" role="note">
      <OrvexaIcon name={waiting ? 'hourglass' : 'eye'} size={16} />
      <span>
        {waiting ? (
          <>
            <b>
              Approval level {approval.levelNo}
              {approval.levelName && `: ${approval.levelName}`}
            </b>
            {approval.waitingOn.length > 0 && ` · Waiting for ${approval.waitingOn.join(', ')}`}
          </>
        ) : (
          'The approval steps and comments are in the approval request.'
        )}
      </span>
      {approval.instanceId && (
        <Link className="btn-secondary zrv-hr-btn" to={PATHS.request(approval.instanceId)}>
          View approval request
        </Link>
      )}
    </div>
  )
}
