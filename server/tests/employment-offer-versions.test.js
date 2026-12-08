import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmploymentOfferService } from '../src/modules/hr/recruitment/employment-offer/employmentOffer.service.js';

test('HR sends immutable versions of one saved offer and identical retries keep the same version', async () => {
  const header = {
    headerId: '10',
    createdBy: '2',
    offerDate: '2026-12-01',
    status: 'Complete',
    position: 'Analyst',
  };
  let line = { basicSalary: 9000, basicSalaryAr: 'تسعة آلاف' };
  const versions = [];
  const service = createEmploymentOfferService({
    repository: {
      isHrUser: async (_connection, userId) => userId === '1',
      findHeader: async () => ({ ...header }),
      findLine: async () => line,
    },
    versionsRepository: {
      latestVersion: async () => versions.at(-1),
      addVersion: async (_connection, version) => versions.push(version),
      findVersion: async (_connection, _id, versionNo) => versions[versionNo - 1],
    },
    withConnection: async (_pool, work) => work({}),
    withTransaction: async (_pool, work) => work({}),
  });
  const hr = { userId: '1' };
  const body = { acceptByDate: '2026-12-31' };
  await assert.rejects(service.send({ userId: '2' }, '10', body), { code: 'HR_ONLY' });
  await assert.rejects(service.send(hr, '10', { acceptByDate: '2026-11-30' }), {
    code: 'INVALID_ACCEPT_BY_DATE',
  });
  const first = await service.send(hr, '10', body);
  assert.deepEqual(await service.send(hr, '10', body), first);
  line = { ...line, basicSalary: 9500 };
  const second = await service.send(hr, '10', body);
  assert.equal(second.offerNumber, first.offerNumber);
  assert.equal(second.versionNo, first.versionNo + 1);
  assert.equal((await service.version({ userId: '2' }, '10', 1)).snapshot.line.basicSalary, 9000);
  await assert.rejects(service.version({ userId: '3' }, '10', 1), { code: 'RESOURCE_NOT_FOUND' });
});
