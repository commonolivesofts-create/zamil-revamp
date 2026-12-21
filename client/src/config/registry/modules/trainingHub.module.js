// TrainingHub (traininghub/, a separate app on the same sign-in). Security Administration decides
// who may open it: the hub's backend reads the caller's TRAINING_HUB permissions from
// GET /api/v1/access-control/me/hub-context (packages/hub-kit) and refuses everyone without
// TRAINING_HUB.HUB:VIEW. Each function below needs its own permission; self-service (own requests,
// skills and exams), line managers (their team, HCM hierarchy), approval-step participants and a
// session's trainer need HUB:VIEW alone. Keep in step with
// traininghub/packages/shared/src/permissions.ts (a test checks). Register with
// `npm run db:rbac-register -- --target=TEST --module=TRAINING_HUB` (docs/server/rbac-hubs.md).
import { defineModule } from '../defineModule.js'

const hub = (entry) => ({
  type: 'external',
  group: 'human-resources',
  ...entry,
})

export default defineModule({
  code: 'TRAINING_HUB',
  name: 'Training Hub',
  description: 'Training requests, the job skill matrix, training catalogue and team skills.',
  displayOrder: 0,
  resources: [
    {
      code: 'HUB',
      name: 'Training Hub access',
      description: 'Open Training Hub. Every other Training Hub permission also needs this one.',
      actions: ['VIEW'],
      navigation: [
        // Talent Management pages served by TrainingHub.
        hub({
          id: 'training-hub-job-skill-matrix',
          href: { env: 'VITE_EXTERNAL_TRAINING_HUB', path: '/jsm' },
          title: 'Job skill matrix',
          icon: 'grid-3x3',
          subgroup: 'hr-talent-management',
          order: 300,
        }),
        hub({
          id: 'training-hub-catalog',
          href: { env: 'VITE_EXTERNAL_TRAINING_HUB', path: '/catalog' },
          title: 'Training catalog',
          icon: 'book-open',
          subgroup: 'hr-talent-management',
          order: 310,
        }),
        hub({
          id: 'training-hub-team-skills',
          href: { env: 'VITE_EXTERNAL_TRAINING_HUB', path: '/team' },
          title: 'Team skills',
          icon: 'users',
          subgroup: 'hr-talent-management',
          order: 320,
        }),
        hub({
          id: 'training-hub',
          href: { env: 'VITE_EXTERNAL_TRAINING_HUB' },
          title: 'Training Hub',
          icon: 'graduation-cap',
          order: 510,
        }),
      ],
    },
    {
      code: 'DIRECTORY',
      name: 'Employee directory',
      description: 'Every active employee with position, manager and job (Setup → Employees).',
      actions: ['VIEW'],
    },
    {
      code: 'SETUP',
      name: 'Setup',
      description:
        'Skills library, settings, eligibility rules, approval workflow, job mapping and employee positions. MANAGE changes them.',
      actions: ['VIEW', 'MANAGE'],
    },
    {
      code: 'SESSIONS',
      name: 'Training sessions',
      description: 'Schedule, edit and cancel sessions, and run any session as its trainer.',
      actions: ['MANAGE'],
    },
    {
      code: 'POSITIONS',
      name: 'Job skill matrix',
      description:
        "MANAGE creates, edits and deletes any position's skill profile (owners edit their own). APPROVE approves or returns submitted profiles.",
      actions: ['MANAGE', 'APPROVE'],
    },
    {
      code: 'REQUESTS',
      name: 'Training requests',
      description: 'VIEW sees every request. MANAGE raises and withdraws requests for anyone.',
      actions: ['VIEW', 'MANAGE'],
    },
    {
      code: 'SKILLS',
      name: 'Employee skills',
      description:
        "VIEW sees anyone's skills and the company-wide gap pages. UPDATE assesses anyone (managers assess their team without it).",
      actions: ['VIEW', 'UPDATE'],
    },
    {
      code: 'REPORTS',
      name: 'Reports',
      description: 'Company-wide training reports. EXPORT downloads the requests file.',
      actions: ['VIEW', 'EXPORT'],
    },
    {
      code: 'DELEGATIONS',
      name: 'Delegations',
      description: 'Create, see and end approval delegations on behalf of others.',
      actions: ['MANAGE'],
    },
    {
      code: 'AUDIT',
      name: 'Audit log',
      description: 'The Training Hub audit log.',
      actions: ['VIEW'],
    },
    {
      code: 'INTEGRATION',
      name: 'Fusion integration',
      description: 'Employee sync status. RUN starts a sync.',
      actions: ['VIEW', 'RUN'],
    },
  ],
})
