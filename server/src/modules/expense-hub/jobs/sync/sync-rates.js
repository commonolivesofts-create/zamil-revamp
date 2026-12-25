// Implements: INT-06 daily corporate rates (REST currencyRates), TRD §7 sync-rates.
// Incremental (since yesterday) and rates are never deleted, so the 50 % guard does not apply.
import { addDays, riyadhDate } from '../../lib/dates.js';
import { currencyRatesResponse } from '../../integrations/fusion/contracts.js';
import { toRates } from '../../integrations/fusion/mappers.js';
import { countChanges } from './common.js';

export const syncRates = {
  name: 'sync-rates',
  imports: true,
  interfaces: ['INT-06'],
  dailyAt: { hour: 6, minute: 0 },
  async run({ data, fusion, clock }) {
    const now = clock();
    const [rateType, haveRates] = await data.read(async (r) => [
      (await r.systemOptions.resolve('RATE_TYPE', 'AAP'))?.optionValue ?? 'Corporate',
      (await r.rates.count()) > 0,
    ]);
    const body = await fusion.currencyRates({
      toCurrency: 'SAR',
      rateType: rateType,
      // First run (empty store): a year of history, so expenses have the latest rate on or
      // before their date even when Fusion's rates are months old (test pod: Jan 2026).
      since: addDays(riyadhDate(now), haveRates ? -1 : -365),
    });
    const parsed = currencyRatesResponse.safeParse(body);
    if (!parsed.success) {
      throw new Error(
        `currencyRates response does not match its contract: ${parsed.error.issues[0]?.message}`,
      );
    }
    const rates = toRates(parsed.data, now.toISOString()).filter((r) => r.rateType === rateType);

    return data.withTransaction(async (r) => {
      const keyOf = (row) => `${row.fromCcy}|${row.toCcy}|${row.rateDate}`;
      const oldest = rates.map((row) => row.rateDate).sort()[0] ?? riyadhDate(now);
      const held = await r.rates.listSince(rateType, oldest);
      const changed = countChanges(held, rates, keyOf);
      await r.rates.upsertMany(rates);
      return { rowsRead: rates.length, rowsChanged: changed };
    });
  },
};
