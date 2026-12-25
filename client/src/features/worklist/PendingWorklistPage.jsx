import { Navigate } from 'react-router'
import usePermissions from '@/features/access/usePermissions.js'
import { AdminPage, Panel } from '@/features/security-administration/components/AdminUi.jsx'
import { PATHS, WF2 } from '@/features/workflow-manager-v2/wf2Model.js'

// /worklist/pending: the approvals that wait for the signed-in user are listed on My approvals.
export default function PendingWorklistPage() {
  const access = usePermissions()
  if (access.can(WF2.WORKLIST_VIEW)) return <Navigate to={PATHS.worklist} replace />

  return (
    <AdminPage
      eyebrow="Approvals"
      title="Pending Worklist"
      description="Requests that wait for your decision."
    >
      <Panel title="Your approvals" description="Requests assigned to you.">
        <p className="zrv-admin-state" role="status">
          {access.status === 'loading'
            ? 'Loading your approvals…'
            : 'Your account cannot open approvals yet. Ask your administrator for access to My approvals.'}
        </p>
      </Panel>
    </AdminPage>
  )
}
