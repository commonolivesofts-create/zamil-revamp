import usePermissions from '@/features/access/usePermissions.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { WF2, setupWorkflowOf } from './wf2Model.js'
import { wf2Service } from './wf2Service.js'

/**
 * The form, its linked workflows and the email templates, for the guided set-up. `formId` null
 * loads nothing. Without WORKFLOWS:VIEW the workflow list stays empty (the trail then counts on
 * the form's published-workflow count alone).
 */
export function useFormSetup(formId) {
  const { can } = usePermissions()
  const form = useResource(formId ? `wf2-form:${formId}` : null, (signal) =>
    wf2Service.getForm(formId, { signal }),
  )
  const workflows = useResource(
    formId && can(WF2.WORKFLOWS_VIEW) ? `wf2-form-workflows:${formId}` : null,
    (signal) =>
      wf2Service.listWorkflows(
        { formId, pageSize: 100, sortBy: 'UPDATED_AT', sortDir: 'desc' },
        { signal },
      ),
  )
  const workflowItems = workflows.data?.items ?? []
  const setupWorkflow = setupWorkflowOf(workflowItems)
  // Whether THIS form's workflow actually uses email templates, not whether any exist globally.
  const workflowEmails = useResource(
    setupWorkflow
      ? `wf2-setup-emails:${setupWorkflow.workflowId}:${setupWorkflow.publishedVersionNo ?? setupWorkflow.latestVersionNo ?? 'latest'}`
      : null,
    async (signal) => {
      const detail = await wf2Service.getWorkflow(setupWorkflow.workflowId, { signal })
      const version =
        detail.versions.find((item) => item.lifecycleState === 'PUBLISHED') ?? detail.versions[0]
      if (!version) return false
      const loaded = await wf2Service.getWorkflowVersion(
        setupWorkflow.workflowId,
        version.workflowVersionId,
        { signal },
      )
      return Object.values(loaded.config?.emails ?? {}).some(Boolean)
    },
  )
  return {
    form,
    workflows,
    items: workflowItems,
    emailsConfigured: workflowEmails.data === true,
    ready:
      Boolean(form.data) &&
      (workflows.status === 'idle' ||
        workflows.status === 'success' ||
        workflows.status === 'error' ||
        Boolean(workflows.data)),
    reload: () => {
      form.reload()
      if (workflows.status !== 'idle') workflows.reload()
      if (workflowEmails.status !== 'idle') workflowEmails.reload()
    },
  }
}

export default useFormSetup
