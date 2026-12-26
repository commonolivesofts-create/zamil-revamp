// The active module registry: the only list of registered modules.
//
// Pure JavaScript (relative imports, no React/Vite), so future Node.js tooling
// can import the same definitions. To register a module, import its definition
// file and add it to `registeredModules` (see module-registry.example.js, which
// is documentation only and must never be imported here).
import { buildRegistry } from './defineModule.js'
import { NAVIGATION_GROUPS } from './navigationGroups.js'
import commonModule from './modules/common.module.js'
import securityAdministrationModule from './modules/securityAdministration.module.js'
import hrFormsModule from './modules/hrForms.module.js'
import hrEmployeeServicesModule from './modules/hrEmployeeServices.module.js'
import qualityTechnicalModule from './modules/qualityTechnical.module.js'
import workflowManagerModule from './modules/workflowManager.module.js'
import workflowManagerV2Module from './modules/workflowManagerV2.module.js'
import trainingHubModule from './modules/trainingHub.module.js'
import expenseHubModule from './modules/expenseHub.module.js'
import attendanceModule from './modules/attendance.module.js'
import productionPlanningModule from './modules/productionPlanning.module.js'

export const registeredModules = Object.freeze([
  commonModule,
  securityAdministrationModule,
  hrFormsModule,
  hrEmployeeServicesModule,
  qualityTechnicalModule,
  workflowManagerModule,
  workflowManagerV2Module,
  trainingHubModule,
  expenseHubModule,
  attendanceModule,
  productionPlanningModule,
])

// Validated once at import; any definition error throws here.
export const registry = buildRegistry(registeredModules, NAVIGATION_GROUPS)

export { NAVIGATION_GROUPS }
