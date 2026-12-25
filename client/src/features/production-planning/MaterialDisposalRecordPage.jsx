import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import usePermissions from '@/features/access/usePermissions.js'
import { apiClient } from '@/services/api/apiClient.js'
import { toast } from '@/components/feedback/toastStore.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { RecruitmentShell } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import DisposalDraft from './DisposalDraft.jsx'
import { RequestDetail } from './MaterialDisposalReportPage.jsx'

const base = '/production-planning/material-disposal'
const report = `${base}/report`
const types = ['sell', 'dispose', 'quality dispose', 'qa-hold', 'qa-return']

/**
 * One material disposal request. An unsubmitted draft opens in the editor; any other status is
 * read-only. Both render under RecruitmentShell, which shows the Workflow Manager V2
 * "Submit for approval" action when the form is live for this record.
 */
export default function MaterialDisposalRecordPage() {
  const { headerId } = useParams()
  const navigate = useNavigate()
  const permissions = usePermissions()
  const [version, setVersion] = useState(0)
  const canEdit = permissions.can('PRODUCTION_PLANNING.MATERIAL_DISPOSAL:UPDATE')
  const canCreate = permissions.can('PRODUCTION_PLANNING.MATERIAL_DISPOSAL:CREATE')
  const resource = useResource(
    headerId ? `${headerId}:${version}` : null,
    async (signal) =>
      (await apiClient.get(`${base}/${encodeURIComponent(headerId)}`, { signal })).data,
  )

  if (!headerId)
    return canCreate ? (
      <DisposalDraft
        types={types}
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
    <ResourceState resource={resource} label="Material disposal request">
      {(record) =>
        record.status === 'Draft' && record.isOwner && canEdit && !record.history.length ? (
          <DisposalDraft
            key={version}
            record={record}
            types={types}
            onClose={(saved) => {
              if (!saved) return navigate(report)
              toast.success(`Draft ${saved.reference} saved.`)
              setVersion((value) => value + 1)
            }}
          />
        ) : (
          <RecruitmentShell
            current="material-disposal"
            flow={false}
            compact
            singlePage
            finalAction={false}
            title={`Material disposal request ${record.reference || record.id}`}
            subtitle={`Status: ${record.status}`}
            breadcrumb={['Production & Planning', 'Material Disposal']}
            tools={[
              { icon: 'arrow-left', label: 'Back to report', onClick: () => navigate(report) },
            ]}
            steps={[['Request', record.status]]}
            step={0}
            onStep={() => {}}
            doneSteps={[true]}
            approvalReady
          >
            <RequestDetail id={record.id} />
          </RecruitmentShell>
        )
      }
    </ResourceState>
  )
}
