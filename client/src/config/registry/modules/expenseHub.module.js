// ExpenseHub (expensehub/, a separate app on the same sign-in). Security Administration decides
// who may open it: the hub's backend reads the caller's EXPENSE_HUB permissions from
// GET /api/v1/access-control/me/hub-context (packages/hub-kit) and refuses everyone without
// EXPENSE_HUB.HUB:VIEW. Register with
// `npm run db:rbac-register -- --target=TEST --module=EXPENSE_HUB`; per-function resources are
// added in Phase 2 of the hub unification plan (docs/server/rbac-hubs.md).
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
  ],
})
