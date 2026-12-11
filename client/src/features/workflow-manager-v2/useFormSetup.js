import usePermissions from '@/features/access/usePermissions.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { WF2, setupWorkflowOf } from './wf2Model.js'
import { wf2Service } from './wf2Service.js'
import { wf2ReadCache } from './wf2ReadCache.js'

/**
 * The form, its linked workflows and the email templates, for the guided set-up. The six set-up
 * pages share these reads for a minute (wf2ReadCache; any change clears them), so moving through
 * the steps does not repeat the form → workflows → workflow → version chain. `formId` null
 * loads nothing. Without WORKFLOWS:VIEW the workflow list stays empty (the trail then counts on
 * the form's published-workflow count alone).
 */
export function useFormSetup(formId) {
  const { can } = usePermissions()
  const form = useResource(formId ? `wf2-form:${formId}` : null, () =>
    wf2ReadCache.read(`setup-form:${formId}`, () => wf2Service.getForm(formId)),
  )
  const workflows = useResource(
    formId && can(WF2.WORKFLOWS_VIEW) ? `wf2-form-workflows:${formId}` : null,
    () =>
      wf2ReadCache.read(`setup-workflows:${formId}`, () =>
        wf2Service.listWorkflows({ formId, pageSize: 100, sortBy: 'UPDATED_AT', sortDir: 'desc' }),
      ),
  )
  const workflowItems = workflows.data?.items ?? []
  const setupWorkflow = setupWorkflowOf(workflowItems)
  // Whether THIS form's workflow actually uses email templates, not whether any exist globally.
  const workflowEmails = useResource(
    setupWorkflow
      ? `wf2-setup-emails:${setupWorkflow.workflowId}:${setupWorkflow.publishedVersionNo ?? setupWorkflow.latestVersionNo ?? 'latest'}`
      : null,
    () =>
      wf2ReadCache.read(
        `setup-emails:${setupWorkflow.workflowId}:${setupWorkflow.publishedVersionNo ?? setupWorkflow.latestVersionNo ?? 'latest'}`,
        async () => {
          const detail = await wf2Service.getWorkflow(setupWorkflow.workflowId)
          const version =
            detail.versions.find((item) => item.lifecycleState === 'PUBLISHED') ??
            detail.versions[0]
          if (!version) return false
          const loaded = await wf2Service.getWorkflowVersion(
            setupWorkflow.workflowId,
            version.workflowVersionId,
          )
          return Object.values(loaded.config?.emails ?? {}).some(Boolean)
        },
      ),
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
      wf2ReadCache.forget('setup-')
      form.reload()
      if (workflows.status !== 'idle') workflows.reload()
      if (workflowEmails.status !== 'idle') workflowEmails.reload()
    },
  }
}

export default useFormSetup
