import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import usePermissions from '@/features/access/usePermissions.js'
import { apiClient } from '@/services/api/apiClient.js'
import { toast } from '@/components/feedback/toastStore.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { RecruitmentShell } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import '@/styles/material-disposal-print.css'
import '@/styles/overtime-requisition.css'
import OvertimeDraft from './OvertimeDraft.jsx'
import { OvertimeRecordView } from './OvertimeDetail.jsx'
import OvertimePrintSheet from './OvertimePrintSheet.jsx'
import { OVERTIME, statusLabel } from './overtimeRequisition.js'

const { base } = OVERTIME
const report = `${base}/report`

/**
 * One Overtime Requisition Slip. No id opens a new draft (or the report without CREATE); the
 * owner's unsubmitted draft opens in the editor; any other record is read-only. Both render under
 * RecruitmentShell, which shows the Workflow Manager V2 "Submit for approval" action when the
 * form is live for this record.
 */
export default function OvertimeRecordPage() {
  const { headerId } = useParams()
  const navigate = useNavigate()
  const permissions = usePermissions()
  const [version, setVersion] = useState(0)
  const canEdit = permissions.can(`${OVERTIME.resource}:UPDATE`)
  const canCreate = permissions.can(`${OVERTIME.resource}:CREATE`)
  const resource = useResource(
    headerId ? `overtime-requisition:${headerId}:${version}` : null,
    async (signal) =>
      (await apiClient.get(`${base}/${encodeURIComponent(headerId)}`, { signal })).data,
  )

  if (!headerId)
    return canCreate ? (
      <OvertimeDraft
        onClose={(saved) => {
          if (!saved) return navigate(report)
          toast.success(`Draft ${saved.reference} saved.`)
          navigate(`${base}/${encodeURIComponent(saved.id)}`, { replace: true })
        }}
      />
    ) : (
      <Navigate to={report} replace />
    )

  return (
    <ResourceState resource={resource} label="Overtime requisition">
      {(record) =>
        record.status === 'Draft' && record.isOwner && canEdit && !record.history?.length ? (
          <OvertimeDraft
            key={version}
            record={record}
            onClose={(saved) => {
              if (!saved) return navigate(report)
              toast.success(`Draft ${saved.reference} saved.`)
              setVersion((value) => value + 1)
            }}
          />
        ) : (
          <>
            <RecruitmentShell
              current="overtime-requisition"
              flow={false}
              compact
              singlePage
              finalAction={false}
              title={`Overtime requisition ${record.reference || record.id}`}
              subtitle={`Status: ${statusLabel(record.status)}`}
              breadcrumb={['Production & Planning', OVERTIME.short]}
              tools={[
                { icon: 'arrow-left', label: 'Back to report', onClick: () => navigate(report) },
                { icon: 'printer', label: 'Print', onClick: () => window.print() },
              ]}
              steps={[['Requisition', statusLabel(record.status)]]}
              step={0}
              onStep={() => {}}
              doneSteps={[true]}
              approvalReady
            >
              <OvertimeRecordView record={record} />
            </RecruitmentShell>
            <div className="zrv-md-print-cover" aria-hidden="true">
              <OvertimePrintSheet record={record} />
            </div>
          </>
        )
      }
    </ResourceState>
  )
}
