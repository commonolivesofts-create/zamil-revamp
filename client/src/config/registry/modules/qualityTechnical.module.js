// Quality & Technical: New Tool Trial Request, Trial Request Form and Validation Request
// Form. Phase 1 is frontend only, on in-memory demo data (development builds), so the pages
// have no permissions yet; phase 2 replaces `rbac: false` with real permission codes.
//
// Every entry is switched by VITE_FEATURE_QUALITY_TECHNICAL: 'true' shows the pages, 'false'
// hides them, unset shows them in development builds only.
import { defineModule } from '../defineModule.js'

const entry = (id, path, title, icon, order, hidden = false) => ({
  id,
  path: `/quality-technical/${path}`,
  title,
  icon,
  group: 'quality-technical',
  order,
  ...(hidden && { hidden }),
  enabledBy: { env: 'VITE_FEATURE_QUALITY_TECHNICAL' },
})
// A form's own page, then its report, record and (where it has one) consumption pages.
const form = (id, path, title, icon, order, consumption) => [
  entry(id, path, title, icon, order),
  entry(`${id}-report`, `${path}/report`, `${title} report`, 'chart-column', order + 1, true),
  entry(`${id}-record`, `${path}/:recordId`, title, icon, order + 2, true),
  ...(consumption
    ? [
        entry(
          `${id}-consumption`,
          `${path}/:recordId/consumption`,
          'Material consumption report',
          'package',
          order + 3,
          true,
        ),
      ]
    : []),
]

export default defineModule({
  code: 'QUALITY_TECHNICAL',
  name: 'Quality & Technical',
  rbac: false,
  navigation: [
    entry('qt-dashboard', 'dashboard', 'Quality dashboard', 'layout-dashboard', 100),
    ...form('qt-tool-trial', 'tool-trial', 'New Tool Trial Request', 'wrench', 110, false),
    ...form('qt-trial', 'trial', 'Trial Request Form', 'flask-conical', 120, true),
    ...form('qt-validation', 'validation', 'Validation Request Form', 'clipboard-check', 130, true),
  ],
})
