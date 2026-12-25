import { pollInvoiceStatusJob, sendInvoicesJob } from './payables.js';
import { syncCoa } from './sync/sync-coa.js';
import { syncHcm } from './sync/sync-hcm.js';
import { syncRates } from './sync/sync-rates.js';
import { syncTripsQuickPays } from './sync/sync-trips-quickpays.js';

export const JOBS = [
  syncHcm,
  syncCoa,
  syncTripsQuickPays,
  syncRates,
  sendInvoicesJob,
  pollInvoiceStatusJob,
];

export function jobByName(name) {
  return JOBS.find((j) => j.name === name);
}
