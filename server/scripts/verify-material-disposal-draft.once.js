import assert from 'node:assert/strict';
import {
  closeDatabase,
  initializeDatabase,
  POOLS,
  withConnection,
} from '../src/database/oracle.js';
import { executeRows } from '../src/database/queryHelpers.js';
import { APPROVED_TARGETS, assertDatabaseIdentity } from './lib/rbacRegistration.js';
import * as repository from '../src/modules/production-planning/material-disposal/materialDisposal.repository.js';
import { createMaterialDisposalService } from '../src/modules/production-planning/material-disposal/materialDisposal.service.js';

const division = 'AAP';
const organization = '300000003595398';

function testQuantity(available) {
  const value = Number(available);
  if (!Number.isFinite(value) || value < 0.000001) return null;
  return value >= 1 ? 1 : Number(value.toFixed(6));
}

async function verifiedTestLine(connection) {
  const candidates = await executeRows(
    connection,
    `SELECT m.segment1 AS "code"
     FROM XX_DIGI_ITEM_MASTER m
     WHERE m.organization_id = :organization
       AND EXISTS (
         SELECT 1 FROM XX_DIGI_ITEM_ONHAND_QTY s
         WHERE s.organization_id = m.organization_id
           AND s.inventory_item_id = m.inventory_item_id
           AND NVL(s.transaction_quantity, 0) > 0)
       AND EXISTS (
         SELECT 1 FROM XX_DIGI_ITEM_COST c
         WHERE c.organization_id = m.organization_id
           AND c.inventory_item_id = m.inventory_item_id
         GROUP BY c.inventory_item_id, c.organization_id
         HAVING COUNT(DISTINCT c.item_cost) = 1)
     ORDER BY m.segment1
     FETCH FIRST 100 ROWS ONLY`,
    { organization },
  );

  for (const candidate of candidates) {
    const stock = await repository.inventory(connection, { division, code: candidate.code });
    for (const row of stock) {
      const quantity = testQuantity(row.available);
      if (!quantity) continue;
      const draft = {
        division,
        lines: [{ code: candidate.code, subinventory: row.subinventory, quantity }],
      };
      const verified = await repository.verifiedLines(connection, draft);
      if (!verified.error && verified.lines?.length === 1) {
        return { code: candidate.code, subinventory: row.subinventory, quantity };
      }
    }
  }
  throw new Error('No uniquely costed in-stock AAP material could be verified.');
}

async function main() {
  const target = APPROVED_TARGETS.TEST;
  assert.ok(target, 'Approved TEST database target is unavailable.');
  await initializeDatabase();
  try {
    const { profile, line } = await withConnection(POOLS.LOW, async (connection) => {
      await assertDatabaseIdentity(connection, target);
      const profile = await repository.requester(connection, '1');
      assert.ok(profile, 'Approved TEST requester mapping is unavailable.');
      return { profile: true, line: await verifiedTestLine(connection) };
    });
    assert.ok(profile);

    const service = createMaterialDisposalService();
    const first = await service.saveDraft(
      { userId: '1' },
      null,
      JSON.stringify({
        type: 'dispose',
        division,
        lines: [
          {
            ...line,
            remarks: 'Synthetic Phase 2 TEST draft verification.',
          },
        ],
      }),
    );
    assert.equal(first.status, 'Draft');
    assert.ok(first.id && first.reference);

    const updated = await service.saveDraft(
      { userId: '1' },
      first.id,
      JSON.stringify({
        type: 'dispose',
        division,
        lines: [
          {
            ...line,
            remarks: 'Synthetic Phase 2 TEST draft update verification.',
          },
        ],
      }),
    );
    assert.equal(updated.id, first.id);
    assert.equal(updated.status, 'Draft');
    assert.equal(updated.lines[0]?.remarks, 'Synthetic Phase 2 TEST draft update verification.');
    console.log(`PASS TEST MDF draft create/update: ${first.reference}`);
  } finally {
    await closeDatabase();
  }
}

main().catch((error) => {
  console.error(`TEST MDF draft verification failed (${error?.code ?? error?.name ?? 'unknown'}).`);
  process.exitCode = 1;
});
