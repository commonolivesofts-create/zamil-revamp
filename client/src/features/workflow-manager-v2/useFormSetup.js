import usePermissions from '@/features/access/usePermissions.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { WF2 } from './wf2Model.js'
import { wf2Service } from './wf2Service.js'

/**
 * The form, its linked workflows and the email templates, for the guided set-up. `formId` null
 * loads nothing. Without WORKFLOWS:VIEW the workflow list stays empty (the trail then counts on
 * the form's published-workflow count alone).
 */
export function useFormSetup(formId) {
  const { can } = usePermissions()
  const form = useResource(formId ? `wf2-form:${formId}` : null, (signal) => wf2Service.getForm(formId, { signal }))
  const workflows = useResource(formId && can(WF2.WORKFLOWS_VIEW) ? `wf2-form-workflows:${formId}` : null, (signal) =>
    wf2Service.listWorkflows({ formId, pageSize: 100, sortBy: 'UPDATED_AT', sortDir: 'desc' }, { signal }),
  )
  const templates = useResource(can(WF2.TEMPLATES_VIEW) ? 'wf2-setup-templates' : null, (signal) =>
    wf2Service.listTemplates({ pageSize: 100, status: 'ACTIVE', sortBy: 'TEMPLATE_NAME' }, { signal }),
  )
  const workflowItems = workflows.data?.items ?? []
  return {
    form,
    workflows,
    templates,
    items: workflowItems,
    templateItems: templates.data?.items ?? [],
    ready: Boolean(form.data) && (workflows.status === 'idle' || workflows.status === 'success' || workflows.status === 'error' || Boolean(workflows.data)),
    reload: () => {
      form.reload()
      if (workflows.status !== 'idle') workflows.reload()
      if (templates.status !== 'idle') templates.reload()
    },
  }
}

export default useFormSetup
