// Technical: New Tool Trial Request, Trial Request Form and Validation Request Form.
// Each form is one resource; its code is also the form code of its approval in Workflow
// Manager V2. The dashboard has a permission of its own and shows only the forms the user may
// view, so someone who works with one form can still use it.
//
// Every entry is switched by VITE_FEATURE_TECHNICAL: 'true' shows the pages, 'false'
// hides them, unset shows them in development builds only.
import { defineModule } from '../defineModule.js'

const entry = (id, path, title, icon, order, hidden = false) => ({
  id,
  path: `/technical/${path}`,
  title,
  icon,
  group: 'technical',
  subgroup: 'technical-forms',
  order,
  ...(hidden && { hidden }),
  enabledBy: { env: 'VITE_FEATURE_TECHNICAL' },
})
// A form: its page, report, record and material consumption report.
const form = (code, name, id, path, title, icon, order) => ({
  code,
  name,
  actions: ['VIEW', 'CREATE', 'UPDATE'],
  navigation: [
    entry(id, path, title, icon, order),
    entry(`${id}-report`, `${path}/report`, `${title} report`, 'chart-column', order + 1, true),
    entry(`${id}-record`, `${path}/:recordId`, title, icon, order + 2, true),
    entry(
      `${id}-consumption`,
      `${path}/:recordId/consumption`,
      'Material consumption report',
      'package',
      order + 3,
      true,
    ),
  ],
})

export default defineModule({
  code: 'TECHNICAL',
  name: 'Technical',
  description: 'Tool trial, trial and validation requests',
  displayOrder: 10,
  resources: [
    {
      code: 'DASHBOARD',
      name: 'Technical Dashboard',
      description: 'Figures of the forms the user may view',
      actions: ['VIEW'],
      navigation: [
        entry('qt-dashboard', 'dashboard', 'Technical Dashboard', 'layout-dashboard', 100),
      ],
    },
    form(
      'TOOL_TRIAL_REQUESTS',
      'New Tool Trial Requests',
      'qt-tool-trial',
      'tool-trial',
      'New Tool Trial Request',
      'wrench',
      110,
    ),
    form(
      'TRIAL_REQUESTS',
      'Trial Requests',
      'qt-trial',
      'trial',
      'Trial Request Form',
      'flask-conical',
      120,
    ),
    form(
      'VALIDATION_REQUESTS',
      'Validation Requests',
      'qt-validation',
      'validation',
      'Validation Request Form',
      'clipboard-check',
      130,
    ),
  ],
})
