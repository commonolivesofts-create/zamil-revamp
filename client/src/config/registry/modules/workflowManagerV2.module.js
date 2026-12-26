// Workflow Manager V2 (docs/workflow-manager-v2/): a separate workstream from the Workflow
// Manager (workflowManager.module.js) with its own routes, permissions and tables.
// Codes mirror the backend permission keys
// (server/src/modules/workflow-manager-v2/wf2.catalog.js). The Oracle catalogue entries are
// registered from this definition by
// `npm run db:rbac-register -- --target=TEST --module=WORKFLOW_MANAGER_V2` (gate G1); until they
// exist and are granted, the backend denies every route and these pages are never listed.
// All entries are switched by VITE_FEATURE_WORKFLOW_MANAGER_V2 ('true' shows, 'false' hides,
// unset shows in development builds only).
// `hidden: true`: a record page reached from its list.
import { defineModule } from '../defineModule.js'

const FLAG = Object.freeze({ env: 'VITE_FEATURE_WORKFLOW_MANAGER_V2' })
const page = (entry) => ({ group: 'workflow-manager-v2', enabledBy: FLAG, ...entry })

export default defineModule({
  code: 'WORKFLOW_MANAGER_V2',
  name: 'Workflow Manager V2',
  description:
    'Workflow Manager V2: dynamic approval workflows for registered forms, the action portal and monitoring.',
  displayOrder: 0,
  resources: [
    {
      code: 'OVERVIEW',
      name: 'Workflow V2 Overview',
      description: 'Open the Workflow Manager V2 overview.',
      actions: ['VIEW'],
      navigation: [
        page({
          id: 'wf2-overview',
          subgroup: 'wf2-setup',
          path: '/workflow-manager-v2',
          title: 'Overview',
          icon: 'workflow',
          order: 10,
          exact: true,
        }),
      ],
    },
    {
      code: 'FORMS',
      name: 'Workflow V2 Forms',
      description: 'Forms registered for Workflow Manager V2 approval workflows.',
      actions: ['VIEW', 'CREATE', 'UPDATE', 'ACTIVATE', 'DEACTIVATE'],
      navigation: [
        page({
          id: 'wf2-forms',
          subgroup: 'wf2-setup',
          path: '/workflow-manager-v2/forms',
          title: 'Forms',
          icon: 'file-stack',
          order: 20,
        }),
        page({
          id: 'wf2-form-new',
          subgroup: 'wf2-setup',
          path: '/workflow-manager-v2/forms/new',
          title: 'Register form',
          icon: 'file-plus',
          order: 21,
          requiredAction: 'CREATE',
          hidden: true,
        }),
        page({
          id: 'wf2-form',
          subgroup: 'wf2-setup',
          path: '/workflow-manager-v2/forms/:formId',
          title: 'Form',
          icon: 'file-text',
          order: 22,
          hidden: true,
        }),
      ],
    },
    {
      code: 'FORM_RUNTIME',
      name: 'Workflow V2 Live Execution',
      description: 'Switch live Workflow Manager V2 execution on or off for a registered form.',
      actions: ['ACTIVATE', 'DEACTIVATE'],
    },
    {
      code: 'MAPPINGS',
      name: 'Workflow V2 Form Data Mapping',
      description: 'Versioned data mappings that connect a form to its Oracle records.',
      actions: ['VIEW', 'CREATE', 'UPDATE', 'DELETE'],
      navigation: [
        // Reached from a form's page; also needs the form registry.
        page({
          id: 'wf2-form-mapping',
          subgroup: 'wf2-setup',
          path: '/workflow-manager-v2/forms/:formId/mapping',
          title: 'Data mapping',
          icon: 'database',
          order: 23,
          hidden: true,
          alsoRequires: ['FORMS:VIEW'],
        }),
      ],
    },
    {
      code: 'TEMPLATES',
      name: 'Workflow V2 Email Templates',
      description: 'Reusable email templates; RUN sends an authorized test email.',
      actions: ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'RUN'],
      // Set-up order: emails come before the workflow that uses them.
      navigation: [
        page({
          id: 'wf2-templates',
          subgroup: 'wf2-setup',
          path: '/workflow-manager-v2/templates',
          title: 'Email templates',
          icon: 'mail',
          order: 26,
        }),
        page({
          id: 'wf2-template',
          subgroup: 'wf2-setup',
          path: '/workflow-manager-v2/templates/:templateId',
          title: 'Email template',
          icon: 'mail',
          order: 27,
          hidden: true,
        }),
      ],
    },
    {
      code: 'WORKFLOWS',
      name: 'Workflow V2 Designs',
      description: 'Reusable approval workflow designs and their versions.',
      actions: ['VIEW', 'CREATE', 'UPDATE', 'DELETE'],
      navigation: [
        page({
          id: 'wf2-workflows',
          subgroup: 'wf2-setup',
          path: '/workflow-manager-v2/workflows',
          title: 'Workflows',
          icon: 'git-branch',
          order: 30,
        }),
        page({
          id: 'wf2-workflow',
          subgroup: 'wf2-setup',
          path: '/workflow-manager-v2/workflows/:workflowId',
          title: 'Workflow',
          icon: 'git-branch',
          order: 31,
          hidden: true,
        }),
      ],
    },
    {
      code: 'PUBLICATION',
      name: 'Workflow V2 Review and Publication',
      description:
        'Submit for review, approve or request changes, publish (RELEASE) and retire (CLOSE) configuration versions.',
      actions: ['SUBMIT', 'APPROVE', 'REJECT', 'RELEASE', 'CLOSE'],
    },
    {
      code: 'MY_DELEGATIONS',
      name: 'Workflow V2 My Delegations',
      description: 'Manage your own approval delegation rules.',
      actions: ['VIEW', 'CREATE', 'REVOKE'],
      navigation: [
        page({
          id: 'wf2-my-delegations',
          subgroup: 'wf2-work',
          path: '/workflow-manager-v2/my-delegations',
          title: 'My delegations',
          icon: 'user-check',
          order: 50,
        }),
      ],
    },
    {
      code: 'DELEGATION_ADMIN',
      name: 'Workflow V2 Delegation Administration',
      description: 'Manage approval delegation rules on behalf of other users.',
      actions: ['VIEW', 'CREATE', 'REVOKE'],
      navigation: [
        page({
          id: 'wf2-delegations',
          subgroup: 'wf2-admin',
          path: '/workflow-manager-v2/delegations',
          title: 'All delegations',
          icon: 'users',
          order: 51,
        }),
      ],
    },
    {
      code: 'WORKLIST',
      name: 'Workflow V2 Approvals',
      description: 'Open the approval action portal; actions are checked per task.',
      actions: ['VIEW'],
      navigation: [
        page({
          id: 'wf2-worklist',
          subgroup: 'wf2-work',
          path: '/workflow-manager-v2/worklist',
          title: 'My approvals',
          icon: 'inbox',
          order: 5,
        }),
        page({
          id: 'wf2-request',
          subgroup: 'wf2-work',
          path: '/workflow-manager-v2/requests/:instanceId',
          title: 'Request',
          icon: 'file-check',
          order: 6,
          hidden: true,
        }),
      ],
    },
    {
      code: 'MONITOR',
      name: 'Workflow V2 Monitoring',
      description: 'Monitor workflow requests and export audit data.',
      actions: ['VIEW', 'EXPORT'],
      navigation: [
        page({
          id: 'wf2-monitor',
          subgroup: 'wf2-admin',
          path: '/workflow-manager-v2/monitor',
          title: 'Monitoring',
          icon: 'activity',
          order: 55,
        }),
      ],
    },
    {
      code: 'RECOVERY',
      name: 'Workflow V2 Recovery',
      description: 'Resolve workflow exceptions, retry failed emails and run reminders.',
      actions: ['MANAGE'],
      navigation: [
        page({
          id: 'wf2-problems',
          subgroup: 'wf2-admin',
          path: '/workflow-manager-v2/problems',
          title: 'Runtime problems',
          icon: 'triangle-alert',
          order: 60,
          requiredAction: 'MANAGE',
        }),
        page({
          id: 'wf2-emails',
          subgroup: 'wf2-admin',
          path: '/workflow-manager-v2/emails',
          title: 'Emails and reminders',
          icon: 'mail-check',
          order: 61,
          requiredAction: 'MANAGE',
        }),
      ],
    },
  ],
})
