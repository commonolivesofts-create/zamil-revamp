// TrainingHub (traininghub/, a separate app on the same sign-in). Security Administration decides
// who may open it: the hub's backend reads the caller's TRAINING_HUB permissions from
// GET /api/v1/access-control/me/hub-context (packages/hub-kit) and refuses everyone without
// TRAINING_HUB.HUB:VIEW. Each function below needs its own permission; self-service (own requests,
// skills and exams), line managers (their team, HCM hierarchy), approval-step participants and a
// session's trainer need HUB:VIEW alone. Keep in step with
// traininghub/packages/shared/src/permissions.ts (a test checks). Register with
// `npm run db:rbac-register -- --target=TEST --module=TRAINING_HUB` (docs/server/rbac-hubs.md).
import { defineModule } from '../defineModule.js'

// Links out to the standalone hub. Hidden while the merged module below is switched on, so the
// sidebar never shows both (or the standalone hub's links next to the in-app pages).
const hub = (entry) => ({
  type: 'external',
  group: 'human-resources',
  replacedBy: { env: 'VITE_FEATURE_TRAINING_HUB_MODULE' },
  ...entry,
})

// The merged module (Phase 2 of the TrainingHub merge): the same pages as React routes in this
// app, on /api/v1/training-hub. Switched by VITE_FEATURE_TRAINING_HUB_MODULE; at cutover also
// unset VITE_EXTERNAL_TRAINING_HUB so the standalone hub's links disappear.
// Pages for managers, trainers and approvers are listed (`listedWhen`) by permission or by what
// GET /me says about the person (features/training-hub/trainingHubFacts.js); anyone with
// HUB:VIEW can still open them.
const page = (entry) => ({
  group: 'human-resources',
  subgroup: 'hr-training-hub',
  enabledBy: { env: 'VITE_FEATURE_TRAINING_HUB_MODULE' },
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
        page({
          id: 'th-dashboard',
          path: '/hr/training-hub',
          title: 'Training dashboard',
          icon: 'layout-dashboard',
          order: 400,
          exact: true,
        }),
        page({
          id: 'th-catalog',
          path: '/hr/training-hub/catalog',
          title: 'Training catalog',
          icon: 'book-open',
          order: 401,
        }),
        page({
          id: 'th-calendar',
          path: '/hr/training-hub/calendar',
          title: 'Training calendar',
          icon: 'calendar-days',
          order: 402,
        }),
        page({
          id: 'th-requests',
          path: '/hr/training-hub/requests',
          title: 'My training requests',
          icon: 'clipboard-list',
          order: 403,
        }),
        page({
          id: 'th-request-new',
          path: '/hr/training-hub/requests/new',
          title: 'New training request',
          icon: 'file-plus',
          order: 404,
          hidden: true,
        }),
        page({
          id: 'th-request',
          path: '/hr/training-hub/requests/:requestId',
          title: 'Training request',
          icon: 'clipboard-list',
          order: 405,
          hidden: true,
        }),
        page({
          id: 'th-skills',
          path: '/hr/training-hub/skills',
          title: 'My skills',
          icon: 'gauge',
          order: 406,
        }),
        page({
          id: 'th-assessments',
          path: '/hr/training-hub/assessments',
          title: 'My assessments',
          icon: 'clipboard-check',
          order: 407,
        }),
        page({
          id: 'th-approvals',
          path: '/hr/training-hub/approvals',
          title: 'Training approvals',
          icon: 'inbox',
          order: 408,
          listedWhen: {
            anyOf: ['REQUESTS:VIEW', 'REQUESTS:MANAGE', 'DELEGATIONS:MANAGE'],
            facts: ['trainingHub.approver'],
          },
        }),
        page({
          id: 'th-team',
          path: '/hr/training-hub/team',
          title: 'Team skills',
          icon: 'users',
          order: 409,
          listedWhen: {
            anyOf: ['SKILLS:VIEW'],
            facts: ['trainingHub.team'],
          },
        }),
        page({
          id: 'th-jsm',
          path: '/hr/training-hub/jsm',
          title: 'Job skill matrix',
          icon: 'grid-3x3',
          order: 410,
          listedWhen: {
            anyOf: [
              'POSITIONS:MANAGE',
              'POSITIONS:APPROVE',
              'SKILLS:VIEW',
              'SETUP:VIEW',
              'SETUP:MANAGE',
            ],
            facts: ['trainingHub.profileOwner'],
          },
        }),
        page({
          id: 'th-attendance',
          path: '/hr/training-hub/attendance',
          title: 'Trainer: attendance',
          icon: 'user-check',
          order: 411,
          listedWhen: {
            anyOf: ['SESSIONS:MANAGE'],
            facts: ['trainingHub.trainer'],
          },
        }),
        page({
          id: 'th-exams',
          path: '/hr/training-hub/exams',
          title: 'Trainer: exams',
          icon: 'list-checks',
          order: 412,
          listedWhen: {
            anyOf: ['SESSIONS:MANAGE'],
            facts: ['trainingHub.trainer'],
          },
        }),
        // Its sections need different permissions; the page shows the ones the user holds.
        page({
          id: 'th-setup',
          path: '/hr/training-hub/setup',
          title: 'Training setup',
          icon: 'settings',
          order: 414,
          anyOf: [
            'SETUP:VIEW',
            'SETUP:MANAGE',
            'DIRECTORY:VIEW',
            'INTEGRATION:VIEW',
            'INTEGRATION:RUN',
          ],
        }),
        page({
          id: 'th-reports',
          path: '/hr/training-hub/reports',
          title: 'Training reports',
          icon: 'chart-column',
          order: 415,
          listedWhen: {
            anyOf: ['REPORTS:VIEW'],
            facts: ['trainingHub.team'],
          },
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
      navigation: [
        page({
          id: 'th-sessions',
          path: '/hr/training-hub/sessions',
          title: 'Training sessions',
          icon: 'presentation',
          order: 413,
          requiredAction: 'MANAGE',
        }),
      ],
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
      navigation: [
        page({
          id: 'th-audit',
          path: '/hr/training-hub/audit',
          title: 'Training audit log',
          icon: 'scroll-text',
          order: 416,
        }),
      ],
    },
    {
      code: 'INTEGRATION',
      name: 'Fusion integration',
      description: 'Employee sync status. RUN starts a sync.',
      actions: ['VIEW', 'RUN'],
    },
  ],
})
