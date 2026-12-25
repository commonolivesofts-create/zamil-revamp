// Implements: INT-01/02/03 (EH_HCM_EMPLOYEES) + INT-07 (EH_AP_EMPLOYEE_PAYEES), TRD §7 sync-hcm.
// Upsert + deactivate: employees missing from the full extract become active='N' (§2.5).
import { riyadhDate } from '../../lib/dates.js';
import { apPayeeCsv, hcmEmployeeCsv, parseRows } from '../../integrations/fusion/contracts.js';
import { toEmployees } from '../../integrations/fusion/mappers.js';
import { assertNotShrunk, countChanges, previousCount } from './common.js';

export const syncHcm = {
  name: 'sync-hcm',
  imports: true,
  interfaces: ['INT-01', 'INT-02', 'INT-03', 'INT-07'],
  dailyAt: { hour: 1, minute: 0 },
  async run({ data, fusion, clock }) {
    const now = clock();
    // 1. Fetch (outside any transaction — each call is logged on its own).
    const employeeRows = await fusion.bip('INT-01', 'EH_HCM_EMPLOYEES', {
      P_AS_OF_DATE: riyadhDate(now),
    });
    const payeeRows = await fusion.bip('INT-07', 'EH_AP_EMPLOYEE_PAYEES');

    // 2. Validate against the contract and guard against a broken extract.
    const employees = toEmployees(
      parseRows(hcmEmployeeCsv, employeeRows, 'EH_HCM_EMPLOYEES'),
      parseRows(apPayeeCsv, payeeRows, 'EH_AP_EMPLOYEE_PAYEES'),
      now.toISOString(),
    );
    assertNotShrunk(
      'EH_HCM_EMPLOYEES',
      employees.length,
      await previousCount(data, 'sync-hcm', () => data.read((r) => r.employees.count())),
    );

    // 3. Apply all-or-nothing.
    return data.withTransaction(async (r) => {
      const held = await r.employees.list();
      const changed = countChanges(held, employees, (row) => row.personId);
      const seen = new Set(employees.map((row) => row.personId));
      const gone = held
        .filter((row) => !seen.has(row.personId) && row.active === 'Y')
        .map((row) => ({ ...row, active: 'N', syncedAt: now.toISOString() }));
      await r.employees.upsertMany([...employees, ...gone]);
      return { rowsRead: employees.length, rowsChanged: changed + gone.length };
    });
  },
};
