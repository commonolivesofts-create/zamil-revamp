// Expense Hub (expensehub/, a separate app on the same sign-in, and its merged module below).
// Security Administration alone decides who may do what here: every function has its own permission
// below, and the business units it covers are set on the user's role assignment there. Everything
// also needs EXPENSE_HUB.HUB:VIEW, which the server asks for on every call. Who approves a claim is
// not a permission: approvals run in Workflow Manager V2 (form EXPENSE_CLAIM), in its worklist.
// Keep in step with expensehub/packages/shared/src/permissions.ts (a test checks).
// Register with `npm run db:rbac-register -- --target=TEST --module=EXPENSE_HUB`
// (docs/server/rbac-hubs.md).
import { defineModule } from '../defineModule.js'

// The standalone app's link: hidden while the merged module below is switched on, so the sidebar
// never shows both.
const REPLACED_BY = Object.freeze({ env: 'VITE_FEATURE_EXPENSE_HUB_MODULE' })

// The merged module: the same pages as React routes in this app, on /api/v1/expense-hub. Switched
// by VITE_FEATURE_EXPENSE_HUB_MODULE; at cutover also unset VITE_EXTERNAL_EXPENSE_HUB.
// A page's permission is exactly what its own API calls need, so the menu never lists a page that
// then refuses the person. `HUB` pages need HUB:VIEW alone; `part` pages need it as well.
const page = (entry) => ({
  group: 'human-resources',
  subgroup: 'hr-expense-hub',
  enabledBy: { env: 'VITE_FEATURE_EXPENSE_HUB_MODULE' },
  ...entry,
})
const part = (entry) => page({ alsoRequires: ['HUB:VIEW'], ...entry })

export default defineModule({
  code: 'EXPENSE_HUB',
  name: 'Expense Hub',
  description: 'Employee expense claims, advances and their payment through Oracle Fusion.',
  displayOrder: 0,
  resources: [
    {
      code: 'HUB',
      name: 'Expense Hub access',
      description: 'Open Expense Hub. Every other Expense Hub permission also needs this one.',
      actions: ['VIEW'],
      navigation: [
        {
          id: 'expense-hub',
          type: 'external',
          href: { env: 'VITE_EXTERNAL_EXPENSE_HUB' },
          title: 'Expense Hub',
          icon: 'wallet-cards',
          group: 'human-resources',
          order: 520,
          replacedBy: REPLACED_BY,
        },
        page({
          id: 'eh-home',
          path: '/hr/expense-hub',
          title: 'Expense dashboard',
          icon: 'layout-dashboard',
          order: 700,
          exact: true,
        }),
        page({
          id: 'eh-expenses',
          path: '/hr/expense-hub/expenses',
          title: 'My expenses',
          icon: 'receipt',
          order: 702,
          exact: true,
        }),
        page({
          id: 'eh-expense-new',
          path: '/hr/expense-hub/expenses/new',
          title: 'New expense',
          icon: 'circle-plus',
          order: 704,
        }),
        page({
          id: 'eh-expense',
          path: '/hr/expense-hub/expenses/:expenseId',
          title: 'Expense',
          icon: 'receipt',
          order: 705,
          hidden: true,
        }),
        page({
          id: 'eh-reports',
          path: '/hr/expense-hub/reports',
          title: 'My expense reports',
          icon: 'files',
          order: 706,
          exact: true,
        }),
        page({
          id: 'eh-report',
          path: '/hr/expense-hub/reports/:reportId',
          title: 'Expense report',
          icon: 'file-text',
          order: 707,
          hidden: true,
        }),
        page({
          id: 'eh-status',
          path: '/hr/expense-hub/status',
          title: 'Claim status',
          icon: 'route',
          order: 708,
        }),
        // Not in the menu: most people approve nothing. The dashboard links here when claims wait.
        page({
          id: 'eh-approvals',
          path: '/hr/expense-hub/approvals',
          title: 'Claims to approve',
          icon: 'clipboard-check',
          order: 709,
          hidden: true,
        }),
      ],
    },
    {
      code: 'CLAIMS',
      name: 'Claims of a business unit',
      description:
        "Every expense report and receipt of the business units in the user's scope (Finance).",
      actions: ['VIEW'],
    },
    {
      code: 'FINANCE_DASHBOARD',
      name: 'Finance dashboard',
      description: 'Finance figures on the home page for the business units in scope.',
      actions: ['VIEW'],
    },
    {
      code: 'AUDIT',
      name: 'Expense audit',
      description:
        'The audit queue: verify receipts and adjust amounts of claims chosen by the audit rules, for the business units the role is given for. Deciding a claim also needs its approval step in Workflow Manager V2.',
      actions: ['MANAGE'],
      navigation: [
        part({
          id: 'eh-audit',
          path: '/hr/expense-hub/audit',
          title: 'Expense audit',
          icon: 'shield-check',
          order: 712,
          requiredAction: 'MANAGE',
          exact: true,
        }),
        part({
          id: 'eh-audit-report',
          path: '/hr/expense-hub/audit/:reportId',
          title: 'Audit a report',
          icon: 'shield-check',
          order: 713,
          requiredAction: 'MANAGE',
          hidden: true,
        }),
      ],
    },
    {
      code: 'PAYABLES',
      name: 'Payables',
      description:
        'Send approved claims to Oracle Fusion Payables, retry failures and refresh payment status.',
      actions: ['MANAGE'],
      navigation: [
        part({
          id: 'eh-payables',
          path: '/hr/expense-hub/payables',
          title: 'Payables',
          icon: 'landmark',
          order: 720,
          requiredAction: 'MANAGE',
        }),
      ],
    },
    {
      code: 'QUICK_PAYS',
      name: 'Quick Pays',
      description: 'The Quick Pay queue: invoice or exclude Quick Pay lines.',
      actions: ['MANAGE'],
      navigation: [
        part({
          id: 'eh-quick-pays',
          path: '/hr/expense-hub/quick-pays',
          title: 'Quick Pays',
          icon: 'wallet',
          order: 722,
          requiredAction: 'MANAGE',
        }),
      ],
    },
    {
      code: 'PREREQUISITES',
      name: 'Employee readiness',
      description:
        'Which employees cannot submit yet (bank, line manager, default account), for the business units in scope.',
      actions: ['VIEW'],
      navigation: [
        part({
          id: 'eh-readiness',
          path: '/hr/expense-hub/readiness',
          title: 'Employee readiness',
          icon: 'user-check',
          order: 724,
        }),
      ],
    },
    {
      code: 'SETUP',
      name: 'Setup',
      description:
        'Expense types, options, approval and audit rules, approval roles, business-unit scope, setup history and the integration log. MANAGE changes them.',
      actions: ['VIEW', 'MANAGE'],
      navigation: [
        part({
          id: 'eh-setup-types',
          path: '/hr/expense-hub/setup/expense-types',
          title: 'Expense types',
          icon: 'list-checks',
          order: 730,
        }),
        part({
          id: 'eh-setup-options',
          path: '/hr/expense-hub/setup/options',
          title: 'Expense options',
          icon: 'sliders-horizontal',
          order: 732,
        }),
        part({
          id: 'eh-setup-audit-rules',
          path: '/hr/expense-hub/setup/audit-rules',
          title: 'Audit rules',
          icon: 'scan-search',
          order: 736,
        }),
        part({
          id: 'eh-setup-history',
          path: '/hr/expense-hub/setup/history',
          title: 'Setup history',
          icon: 'history',
          order: 740,
        }),
      ],
    },
    {
      code: 'INTEGRATIONS',
      name: 'Integrations',
      description: 'Oracle Fusion interface status. RUN starts a sync job on demand.',
      actions: ['VIEW', 'RUN'],
      navigation: [
        part({
          id: 'eh-integrations',
          path: '/hr/expense-hub/integrations',
          title: 'Fusion integrations',
          icon: 'plug',
          order: 742,
        }),
        part({
          id: 'eh-dev-mail',
          path: '/hr/expense-hub/dev/mail',
          title: 'Mail outbox',
          icon: 'mail',
          order: 744,
          requiredAction: 'RUN',
          hidden: true,
        }),
        part({
          id: 'eh-dev-fusion',
          path: '/hr/expense-hub/dev/fusion',
          title: 'Fusion simulator',
          icon: 'flask-conical',
          order: 746,
          requiredAction: 'RUN',
          hidden: true,
        }),
      ],
    },
  ],
})
