// The Fusion settings and employee source the integration routes use, per TrainingHub store.
// trainingHub.module.js configures it from TRAINING_HUB_FUSION_*; until then the routes report
// mock mode and a sync reads no one (so it never changes the directory).
import { createMockEmployeeSource } from './employees.js';

const DEFAULT_FUSION = Object.freeze({
  mode: 'mock',
  baseUrl: null,
  employeeReport: '/Custom/TrainingHub/TH_HCM_EMPLOYEES.xdo',
  employeeReportFallback: '/Custom/ExpenseHub/EH_HCM_EMPLOYEES.xdo',
  syncHour: 2,
  maxDrop: 0.2,
});

const registry = new WeakMap();

export function configureTrainingHubIntegration(store, { fusion, source }) {
  registry.set(store, { fusion: { ...DEFAULT_FUSION, ...fusion }, source });
}

export function integrationFor(store) {
  return registry.get(store) ?? { fusion: DEFAULT_FUSION, source: createMockEmployeeSource() };
}
