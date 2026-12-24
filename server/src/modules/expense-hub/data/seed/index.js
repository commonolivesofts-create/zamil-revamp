// Dev seed (DRD §6, D-35). Loads only through the repository interfaces, so the same code
// seeds the Oracle store in M8. Refuses to run on a store that already has data.
import { parseSar } from '../../shared/index.js';
import { loadMockMasterData } from '../../integrations/fusion/mock/fixtures.js';
import { DEMO_USERS } from './demo-users.js';
import {
  APPROVAL_RULES,
  AUDIT_RULES,
  BU_SCOPES,
  EXPENSE_TYPES,
  ROLE_ASSIGNMENTS,
  ROLE_START_DATE,
  SYSTEM_OPTIONS,
} from './setup-data.js';

const SYSTEM = { actorId: null };

export async function seedDatabase(data, { now = new Date() } = {}) {
  const master = loadMockMasterData(now.toISOString());

  return data.withTransaction(async (r) => {
    if ((await r.employees.count()) > 0) {
      throw new Error('Seed refused: the data store is not empty. Run "npm run data:reset" first.');
    }

    // Fusion mirrors — same fixtures and mappers the sync jobs use.
    for (const row of master.employees) await r.employees.upsert(row);
    for (const row of master.coaValues) await r.coaValues.upsert(row);
    for (const row of master.businessTrips) await r.businessTrips.upsert(row);
    for (const row of master.rates) await r.rates.upsert(row);
    for (const row of master.quickPays) await r.quickPays.upsertByFusionKey(row);

    // Setup.
    for (const row of EXPENSE_TYPES) await r.expenseTypes.insert(row, SYSTEM);
    for (const row of SYSTEM_OPTIONS) await r.systemOptions.insert(row, SYSTEM);
    for (const row of APPROVAL_RULES) await r.approvalRules.insert(row, SYSTEM);
    for (const row of AUDIT_RULES) await r.auditRules.insert(row, SYSTEM);

    const personId = async (personNumber) => {
      const employee = await r.employees.getByPersonNumber(personNumber);
      if (!employee) throw new Error(`Seed: no employee ${personNumber} in the HCM fixture`);
      return employee.personId;
    };

    for (const [personNumber, roleCode, businessUnit, backup] of ROLE_ASSIGNMENTS) {
      await r.roleAssignments.insert(
        {
          personId: await personId(personNumber),
          roleCode,
          businessUnit,
          isBackup: backup ? 'Y' : 'N',
          startDate: ROLE_START_DATE,
          endDate: null,
        },
        SYSTEM,
      );
    }

    for (const [personNumber, businessUnit] of BU_SCOPES) {
      await r.buScopes.insert({ personId: await personId(personNumber), businessUnit }, SYSTEM);
    }

    // One Quick Pay already invoiced and paid in Fusion (FR-QP-04 edge case).
    const paidQuickPay = await r.quickPays.getByFusionKey(300000040003, 300000041003);
    if (!paidQuickPay) throw new Error('Seed: Quick Pay 300000040003/300000041003 missing');
    // This fixture represents an invoice already issued in Fusion under the former BU name.
    const seq = await r.sequences.next('QP-IPP-2026');
    await r.quickPayInvoices.insert(
      {
        quickPayId: paidQuickPay.quickPayId,
        status: 'PAID',
        invoiceNumber: `QP-IPP-2026-${String(seq).padStart(6, '0')}`,
        fusionInvoiceId: 300000050001,
        fusionStatus: 'Paid',
        paymentRef: 'PAY-2026-004512',
        paidAt: '2026-09-28T10:00:00.000Z',
        syncError: null,
        excludedReason: null,
        requestedBy: await personId('1007'),
      },
      SYSTEM,
    );
    await r.reportHistory.append({
      entityType: 'QUICK_PAY',
      entityId: paidQuickPay.quickPayId,
      actorId: null,
      action: 'SEEDED',
      fromStatus: null,
      toStatus: 'PAID',
      detail: { amountSar: parseSar('2400.00') },
    });

    return {
      employees: master.employees.length,
      users: DEMO_USERS.length,
      expenseTypes: EXPENSE_TYPES.length,
      approvalRules: APPROVAL_RULES.length,
      quickPays: master.quickPays.length,
    };
  });
}
