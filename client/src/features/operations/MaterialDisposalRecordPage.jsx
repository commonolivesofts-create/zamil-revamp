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
import { MATERIAL_FORMS, capitalize, statusLabel } from './disposalDraft.js'
import MaterialPrintSheet from './MaterialPrintSheet.jsx'
import '@/styles/material-disposal-print.css'

/**
 * One material disposal or recycle request. An unsubmitted draft opens in the editor; any other status is
 * read-only. Both render under RecruitmentShell, which shows the Workflow Manager V2
 * "Submit for approval" action when the form is live for this record.
 */
export default function MaterialDisposalRecordPage({ form = MATERIAL_FORMS.disposal }) {
  const { base } = form
  const report = `${base}/report`
  const { headerId } = useParams()
  const navigate = useNavigate()
  const permissions = usePermissions()
  const [version, setVersion] = useState(0)
  const canEdit = permissions.can(`${form.resource}:UPDATE`)
  const canCreate = permissions.can(`${form.resource}:CREATE`)
  const resource = useResource(
    headerId ? `${headerId}:${version}` : null,
    async (signal) =>
      (await apiClient.get(`${base}/${encodeURIComponent(headerId)}`, { signal })).data,
  )

  if (!headerId)
    return canCreate ? (
      <DisposalDraft
        form={form}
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
    <ResourceState resource={resource} label={capitalize(form.noun)}>
      {(record) =>
        record.status === 'Draft' && record.isOwner && canEdit && !record.history.length ? (
          <DisposalDraft
            key={version}
            record={record}
            form={form}
            onClose={(saved) => {
              if (!saved) return navigate(report)
              toast.success(`Draft ${saved.reference} saved.`)
              setVersion((value) => value + 1)
            }}
          />
        ) : (
          <>
            <RecruitmentShell
              current="material-disposal"
              flow={false}
              compact
              singlePage
              finalAction={false}
              title={`${capitalize(form.noun)} ${record.reference || record.id}`}
              subtitle={`Status: ${statusLabel(record.status)}`}
              breadcrumb={['Operations', form.short]}
              tools={[
                { icon: 'arrow-left', label: 'Back to report', onClick: () => navigate(report) },
                { icon: 'printer', label: 'Print', onClick: () => window.print() },
              ]}
              steps={[['Request', statusLabel(record.status)]]}
              step={0}
              onStep={() => {}}
              doneSteps={[true]}
              approvalReady
            >
              <RequestDetail form={form} id={record.id} />
            </RecruitmentShell>
            <div className="zrv-md-print-cover" aria-hidden="true">
              <MaterialPrintSheet form={form} record={record} />
            </div>
          </>
        )
      }
    </ResourceState>
  )
}
