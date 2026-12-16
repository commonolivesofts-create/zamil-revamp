// TrainingHub (traininghub/, a separate app on the same sign-in). Security Administration decides
// who may open it: the hub's backend reads the caller's TRAINING_HUB permissions from
// GET /api/v1/access-control/me/hub-context (packages/hub-kit) and refuses everyone without
// TRAINING_HUB.HUB:VIEW. Register with
// `npm run db:rbac-register -- --target=TEST --module=TRAINING_HUB`; per-function resources are
// added in Phase 2 of the hub unification plan (docs/server/rbac-hubs.md).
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
  ],
})
