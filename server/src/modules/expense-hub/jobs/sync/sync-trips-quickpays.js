// Implements: INT-05a (EH_HCM_BUSINESS_TRIPS) + INT-05b (EH_PAY_QUICK_PAYS), TRD §7.
// Both are windowed extracts (trips: start ≥ today − 365; Quick Pays: last 90 days), so their
// counts rise and fall naturally and the 50 % guard does not apply (INTEGRATION §2.5 note).
import { addDays, riyadhDate } from '../../lib/dates.js';
import { businessTripCsv, parseRows, quickPayCsv } from '../../integrations/fusion/contracts.js';
import {
  DEFAULT_TRIP_DESTINATION_FIELD,
  toBusinessTrips,
  toQuickPays,
  withDestination,
} from '../../integrations/fusion/mappers.js';
import { countChanges, sameMirrorRow } from './common.js';

export const TRIP_WINDOW_DAYS = 365;

function jsonList(value, fallback) {
  try {
    const parsed = JSON.parse(value ?? '');
    return Array.isArray(parsed) ? parsed.map(String) : fallback;
  } catch {
    return fallback;
  }
}

export const syncTripsQuickPays = {
  name: 'sync-trips-quickpays',
  imports: true,
  interfaces: ['INT-05a', 'INT-05b'],
  dailyAt: { hour: 2, minute: 0 },
  async run({ data, fusion, clock }) {
    const now = clock();
    const today = riyadhDate(now);
    const windowStart = addDays(today, -TRIP_WINDOW_DAYS);
    const [absenceTypes, elements, destinationField] = await data.read(async (r) => [
      // OQ-10 / OQ-07 proposals: filters are system options passed to the BIP reports.
      jsonList((await r.systemOptions.resolve('TRIP_ABSENCE_TYPES', 'AAP'))?.optionValue, [
        'Business Leave',
      ]),
      jsonList((await r.systemOptions.resolve('QUICKPAY_ELEMENTS', 'AAP'))?.optionValue, []),
      // D-46: which field of the business leave request holds the destination.
      (
        (await r.systemOptions.resolve('TRIP_DESTINATION_FIELD', 'AAP'))?.optionValue ||
        DEFAULT_TRIP_DESTINATION_FIELD
      )
        .trim()
        .toUpperCase(),
    ]);

    const tripRows = withDestination(
      await fusion.bip('INT-05a', 'EH_HCM_BUSINESS_TRIPS', {
        P_ABSENCE_TYPES: absenceTypes.join(','),
        P_FROM_DATE: windowStart,
      }),
      destinationField,
    );
    const quickPayRows = await fusion.bip('INT-05b', 'EH_PAY_QUICK_PAYS', {
      P_ELEMENTS: elements.join(','),
      P_FROM_DATE: addDays(today, -90),
    });

    const trips = toBusinessTrips(
      parseRows(businessTripCsv, tripRows, 'EH_HCM_BUSINESS_TRIPS'),
      now.toISOString(),
    );
    const quickPays = toQuickPays(
      parseRows(quickPayCsv, quickPayRows, 'EH_PAY_QUICK_PAYS'),
      now.toISOString(),
    );

    return data.withTransaction(async (r) => {
      const heldTrips = await r.businessTrips.list();
      let changed = countChanges(heldTrips, trips, (row) => row.tripId);
      const seenTrips = new Set(trips.map((row) => row.tripId));
      // A trip inside the extract window that Fusion no longer sends was withdrawn; trips older
      // than the window simply left the extract and stay as they are.
      const withdrawn = heldTrips
        .filter(
          (row) =>
            !seenTrips.has(row.tripId) &&
            row.startDate >= windowStart &&
            row.approvalStatus === 'APPROVED',
        )
        .map((row) => ({ ...row, approvalStatus: 'WITHDRAWN', syncedAt: now.toISOString() }));
      await r.businessTrips.upsertMany([...trips, ...withdrawn]);
      changed += withdrawn.length;

      // Locked before their invoices are read: sending one locks it too, so an amount cannot
      // change here while its invoice is being created.
      const keyOf = (row) => `${row.payrollActionId}|${row.runResultId}`;
      const held = new Map((await r.quickPays.listForUpdate()).map((row) => [keyOf(row), row]));
      const sent = new Set((await r.quickPayInvoices.list()).map((row) => row.quickPayId));
      for (const row of quickPays) {
        const existing = held.get(keyOf(row));
        // INT-05b: a Quick Pay already sent to Payables is never updated.
        if (existing && sent.has(existing.quickPayId)) continue;
        const content = existing && { ...existing };
        if (content) delete content.quickPayId;
        if (sameMirrorRow(content, row)) continue;
        changed += 1;
        held.set(keyOf(row), await r.quickPays.upsertByFusionKey(row));
      }

      return { rowsRead: trips.length + quickPays.length, rowsChanged: changed };
    });
  },
};
