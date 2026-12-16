// ExpenseHub (expensehub/, a separate app on the same sign-in). Security Administration decides
// who may open it: the hub's backend reads the caller's EXPENSE_HUB permissions from
// GET /api/v1/access-control/me/hub-context (packages/hub-kit) and refuses everyone without
// EXPENSE_HUB.HUB:VIEW. Each function below needs its own permission; the business units it
// covers come from the user's business-unit scope in ExpenseHub (Setup → Roles & scope). Own
// claims, line-manager approvals and approval steps (Accountant audit included) need HUB:VIEW
// alone. Keep in step with expensehub/packages/shared/src/permissions.ts (a test checks).
// Register with `npm run db:rbac-register -- --target=TEST --module=EXPENSE_HUB`
// (docs/server/rbac-hubs.md).
import { defineModule } from '../defineModule.js'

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
        },
      ],
    },
    {
      code: 'CLAIMS',
      name: 'Claims of a business unit',
      description:
        'Every expense report and receipt of the business units in the user\'s scope (Finance).',
      actions: ['VIEW'],
    },
    {
      code: 'FINANCE_DASHBOARD',
      name: 'Finance dashboard',
      description: 'Finance figures on the home page for the business units in scope.',
      actions: ['VIEW'],
    },
    {
      code: 'PAYABLES',
      name: 'Payables',
      description:
        'Send approved claims to Oracle Fusion Payables, retry failures and refresh payment status.',
      actions: ['MANAGE'],
    },
    {
      code: 'QUICK_PAYS',
      name: 'Quick Pays',
      description: 'The Quick Pay queue: invoice or exclude Quick Pay lines.',
      actions: ['MANAGE'],
    },
    {
      code: 'PREREQUISITES',
      name: 'Employee readiness',
      description:
        'Which employees cannot submit yet (bank, line manager, default account), for the business units in scope.',
      actions: ['VIEW'],
    },
    {
      code: 'SETUP',
      name: 'Setup',
      description:
        'Expense types, options, approval and audit rules, approval roles, business-unit scope, setup history and the integration log. MANAGE changes them.',
      actions: ['VIEW', 'MANAGE'],
    },
    {
      code: 'INTEGRATIONS',
      name: 'Integrations',
      description: 'Oracle Fusion interface status. RUN starts a sync job on demand.',
      actions: ['VIEW', 'RUN'],
    },
  ],
})
