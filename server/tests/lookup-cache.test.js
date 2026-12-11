import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cachedLookup } from '../src/shared/cache/cachedLookup.js';
import { createTtlCache } from '../src/shared/cache/ttlCache.js';
import { createBusinessVisaRequestService } from '../src/modules/hr/letters/business-visa-request/businessVisaRequest.service.js';
import { createSickLeaveService } from '../src/modules/hr/employee-services/sick-leave/sickLeave.service.js';
import { createTransferRequestService } from '../src/modules/hr/employee-services/transfer-request/transferRequest.service.js';

const newCache = () => createTtlCache({ ttlMs: 60000, maxEntries: 50 });
const withConnection = async (_pool, work) => work({});

describe('cachedLookup', () => {
  it('loads once and serves the cached value afterwards', async () => {
    const cache = newCache();
    let loads = 0;
    const load = async () => {
      loads += 1;
      return ['A'];
    };
    assert.deepEqual(await cachedLookup(cache, 'k', load), ['A']);
    assert.deepEqual(await cachedLookup(cache, 'k', load), ['A']);
    assert.equal(loads, 1);
  });

  it('shares one load between concurrent misses', async () => {
    const cache = newCache();
    let loads = 0;
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    const load = async () => {
      loads += 1;
      await gate;
      return 'v';
    };
    const pending = [cachedLookup(cache, 'k', load), cachedLookup(cache, 'k', load)];
    release();
    assert.deepEqual(await Promise.all(pending), ['v', 'v']);
    assert.equal(loads, 1);
  });

  it('does not cache a failed load', async () => {
    const cache = newCache();
    let loads = 0;
    const failing = async () => {
      loads += 1;
      throw new Error('ORA-12545');
    };
    await assert.rejects(cachedLookup(cache, 'k', failing), /ORA-12545/);
    assert.equal(await cachedLookup(cache, 'k', async () => 'ok'), 'ok');
    assert.equal(loads, 1);
  });

  it('simply loads without a cache', async () => {
    let loads = 0;
    const load = async () => (loads += 1);
    await cachedLookup(null, 'k', load);
    await cachedLookup(undefined, 'k', load);
    assert.equal(loads, 2);
  });
});

describe('services cache user-independent lookups only', () => {
  it('transfer request: organization, directors and blood types load once; employees every time', async () => {
    const calls = { organization: 0, directors: 0, bloodTypes: 0, employees: 0 };
    const repository = {
      async listOrganizationAssignments() {
        calls.organization += 1;
        return [
          {
            JOB_ID: 1,
            JOB_NAME: 'Engineer',
            DEPARTMENT_ID: 10,
            DEPARTMENT_NAME: 'IT',
            SECTION_ID: 100,
            SECTION_NAME: 'Apps',
          },
        ];
      },
      async listDirectors() {
        calls.directors += 1;
        return [{ name: 'D', empNo: '1' }];
      },
      async listBloodTypes() {
        calls.bloodTypes += 1;
        return [{ code: 'O+' }];
      },
      async listEmployeeNames() {
        calls.employees += 1;
        return [];
      },
    };
    const service = createTransferRequestService({
      repository,
      withConnection,
      lookupCache: newCache(),
    });

    for (let i = 0; i < 2; i += 1) {
      assert.equal((await service.jobs())[0].jobId, '1');
      assert.equal((await service.sections())[0].sectionId, '100');
      assert.equal((await service.departments())[0].sections.length, 1);
      await service.directors();
      await service.bloodTypes();
      await service.employees();
    }
    assert.deepEqual(calls, { organization: 1, directors: 1, bloodTypes: 1, employees: 2 });

    // A caller changing the returned list does not change the cached one.
    (await service.directors()).push({ name: 'X' });
    assert.equal((await service.directors()).length, 1);
  });

  it('transfer request without a cache keeps reading every time', async () => {
    let reads = 0;
    const service = createTransferRequestService({
      repository: {
        async listBloodTypes() {
          reads += 1;
          return [];
        },
      },
      withConnection,
    });
    await service.bloodTypes();
    await service.bloodTypes();
    assert.equal(reads, 2);
  });

  it('business visa request: the department list is read once, also for validation', async () => {
    let reads = 0;
    const service = createBusinessVisaRequestService({
      repository: {
        async departments() {
          reads += 1;
          return ['Finance'];
        },
      },
      withConnection,
      lookupCache: newCache(),
    });
    assert.deepEqual((await service.options()).departments, ['Finance']);
    assert.deepEqual((await service.options()).departments, ['Finance']);
    assert.equal(reads, 1);
  });

  it('sick leave: the dictionary capability read is cached and the write check still refuses', async () => {
    let reads = 0;
    const repository = {
      async capabilities() {
        reads += 1;
        return {
          dayTypes: true,
          fractional: true,
          headerGenerated: false,
          attachmentGenerated: true,
        };
      },
      async ensureWriteSchema(_connection, known) {
        const result = known ?? (await repository.capabilities());
        if (!result.headerGenerated) throw new Error('SCHEMA_UNVERIFIED');
        return result;
      },
    };
    const service = createSickLeaveService({
      repository,
      withConnection,
      withTransaction: withConnection,
      lookupCache: newCache(),
    });
    assert.deepEqual(await service.capabilities(), { halfDays: true });
    assert.deepEqual(await service.capabilities(), { halfDays: true });
    assert.equal(reads, 1);
    await assert.rejects(service.update({ userId: '1' }, 5, {}), /SCHEMA_UNVERIFIED/);
    assert.equal(reads, 1);
  });
});
