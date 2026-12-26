// Where the Talent dashboard reads TrainingHub figures from, and which pages its cards open.
// With VITE_FEATURE_TRAINING_HUB_MODULE on (the same switch as the merged pages) it uses the
// module in this app; otherwise the standalone hub, kept as the rollback until cutover.
import { isFeatureEnabled } from '@/config/appNavigation.js'
import { trainingHubService } from '@/features/training-hub/trainingHubService.js'
import { createMergedTrainingHubClient, trainingHub as standaloneHub } from './trainingHubClient.js'

export const TRAINING_HUB_MERGED = isFeatureEnabled({ env: 'VITE_FEATURE_TRAINING_HUB_MODULE' })

export const HUB_SOURCE = Object.freeze(
  TRAINING_HUB_MERGED
    ? {
        internal: true,
        client: createMergedTrainingHubClient(trainingHubService),
        // Registry entries of the merged pages (internal routes).
        entries: Object.freeze({ matrix: 'th-jsm', catalog: 'th-catalog', team: 'th-team' }),
      }
    : {
        internal: false,
        client: standaloneHub,
        // Registry external entries of the standalone hub.
        entries: Object.freeze({
          matrix: 'training-hub-job-skill-matrix',
          catalog: 'training-hub-catalog',
          team: 'training-hub-team-skills',
        }),
      },
)
