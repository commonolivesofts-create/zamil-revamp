// Implements: INT-04 (EH_GL_SEGMENT_VALUES), TRD §7 sync-coa.
// Values missing from the full extract are disabled, never deleted (expense lines reference them).
import { glSegmentValueCsv, parseRows } from '../../integrations/fusion/contracts.js';
import { toCoaValues } from '../../integrations/fusion/mappers.js';
import { assertNotShrunk, countChanges, previousCount } from './common.js';

export const syncCoa = {
  name: 'sync-coa',
  imports: true,
  interfaces: ['INT-04'],
  dailyAt: { hour: 1, minute: 30 },
  async run({ data, fusion, clock }) {
    const now = clock().toISOString();
    const rows = await fusion.bip('INT-04', 'EH_GL_SEGMENT_VALUES');
    const values = toCoaValues(parseRows(glSegmentValueCsv, rows, 'EH_GL_SEGMENT_VALUES'), now);
    assertNotShrunk(
      'EH_GL_SEGMENT_VALUES',
      values.length,
      await previousCount(data, 'sync-coa', () => data.read((r) => r.coaValues.count())),
    );

    return data.withTransaction(async (r) => {
      const keyOf = (row) => `${row.segment}|${row.value}`;
      const held = await r.coaValues.list();
      const changed = countChanges(held, values, keyOf);
      const seen = new Set(values.map(keyOf));
      const gone = held
        .filter((row) => !seen.has(keyOf(row)) && row.enabled === 'Y')
        .map((row) => ({ ...row, enabled: 'N', syncedAt: now }));
      await r.coaValues.upsertMany([...values, ...gone]);
      return { rowsRead: values.length, rowsChanged: changed + gone.length };
    });
  },
};
