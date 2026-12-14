/*
 * Employee lookups never return the whole employee master per request: the forms' unfiltered
 * datalists (legacy parity) are cached once for every caller, typed searches need two
 * characters and return at most 50 matches, and exact-key lookups are unchanged.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTtlCache } from '../src/shared/cache/ttlCache.js';
import { createPersonalStatusService } from '../src/modules/hr/employee-services/personal-status-change/personalStatusChange.service.js';
import { createPersonalStatusRepository } from '../src/modules/hr/employee-services/personal-status-change/personalStatusChange.repository.js';
import { createInterviewAssessmentService } from '../src/modules/hr/recruitment/interview-assessment/interviewAssessment.service.js';
import { createVisitingVisaService } from '../src/modules/hr/letters/business-visa-letter/businessVisaLetter.service.js';
import * as businessVisaRepository from '../src/modules/hr/letters/business-visa-letter/businessVisaLetter.repository.js';
import { createOrientationTrainingService } from '../src/modules/hr/recruitment/orientation-training/orientationTraining.service.js';
import * as orientationRepository from '../src/modules/hr/recruitment/orientation-training/orientationTraining.repository.js';

const newCache = () => createTtlCache({ ttlMs: 60000, maxEntries: 50 });
const withConnection = async (_pool, work) => work({});

function recordingConnection(rows = []) {
  const calls = [];
  return {
    calls,
    connection: {
      execute: async (sql, binds) => {
        calls.push({ sql, binds });
        return { rows };
      },
    },
  };
}

describe('personal status employee datalist', () => {
  it('caches the unfiltered list; a typed term needs 2 characters and is read fresh', async () => {
    const searches = [];
    const service = createPersonalStatusService({
      repository: {
        async employees(_c, search) {
          searches.push(search ?? '');
          return [{ empNo: '1', name: 'A' }];
        },
      },
      withConnection,
      lookupCache: newCache(),
    });
    await service.employees('');
    await service.employees(undefined);
    assert.deepEqual(searches, [''], 'the unfiltered list is read once');
    assert.deepEqual(await service.employees('a'), [], 'one character returns nothing');
    await service.employees('ab');
    await service.employees('ab');
    assert.deepEqual(searches, ['', 'ab', 'ab']);
  });

  it('a typed term is capped at 50 rows; the unfiltered list is not', async () => {
    const repository = createPersonalStatusRepository();
    const { calls, connection } = recordingConnection();
    await repository.employees(connection, 'ab');
    await repository.employees(connection, '');
    assert.match(calls[0].sql, /FETCH FIRST 50 ROWS ONLY/);
    assert.doesNotMatch(calls[1].sql, /FETCH FIRST/);
    assert.deepEqual(calls[1].binds, { search: null });
  });
});

describe('interview employee datalist', () => {
  it('is read once for every caller', async () => {
    let reads = 0;
    const service = createInterviewAssessmentService({
      repository: {
        async listEmployeeNames() {
          reads += 1;
          return ['A', 'B'];
        },
      },
      withConnection,
      lookupCache: newCache(),
    });
    const first = await service.employees();
    first.push('X');
    assert.deepEqual(await service.employees(), ['A', 'B'], 'callers get a copy');
    assert.equal(reads, 1);
  });
});

describe('business visa letter employee datalist', () => {
  it('caches the unfiltered list only; a search is read fresh', async () => {
    const terms = [];
    const service = createVisitingVisaService({
      repository: {
        async employees(_c, term) {
          terms.push(term);
          return [];
        },
      },
      withConnection,
      lookupCache: newCache(),
    });
    await service.employees({});
    await service.employees({ q: '' });
    await service.employees({ q: 'ali' });
    await service.employees({ q: 'ali' });
    assert.deepEqual(terms, [undefined, 'ali', 'ali']);
  });

  it('a search is capped at 50 rows; the unfiltered list is not', async () => {
    const { calls, connection } = recordingConnection();
    await businessVisaRepository.employees(connection, 'ali');
    await businessVisaRepository.employees(connection, '');
    assert.match(calls[0].sql, /FETCH FIRST 50 ROWS ONLY/);
    assert.doesNotMatch(calls[1].sql, /FETCH FIRST/);
  });
});

describe('orientation employee lookup', () => {
  const serviceWith = (isHr, listed) =>
    createOrientationTrainingService({
      repository: {
        async isHrUser() {
          return isHr;
        },
        async listEmployees(_c, args) {
          listed.push(args);
          return [];
        },
      },
      withConnection,
      lookupCache: newCache(),
    });

  it("caches HR's unfiltered list; searches and non-HR lists are read fresh", async () => {
    const hrCalls = [];
    const hr = serviceWith(true, hrCalls);
    await hr.employees({ userId: '1' }, '');
    await hr.employees({ userId: '2' }, '');
    await hr.employees({ userId: '1' }, 'ab');
    assert.deepEqual(hrCalls, [
      { search: '', employeeNumber: null },
      { search: 'ab', employeeNumber: null },
    ]);

    const ownCalls = [];
    const own = serviceWith(false, ownCalls);
    await own.employees({ userId: '3', employeeNumber: '30' }, '');
    await own.employees({ userId: '3', employeeNumber: '30' }, '');
    assert.equal(ownCalls.length, 2, 'a scoped list is never cached');
  });

  it('a one-character search returns nothing without a read', async () => {
    const calls = [];
    assert.deepEqual(await serviceWith(true, calls).employees({ userId: '1' }, 'a'), []);
    assert.equal(calls.length, 0);
  });

  it('a search is capped at 50 rows; the unfiltered list is not', async () => {
    const { calls, connection } = recordingConnection();
    await orientationRepository.listEmployees(connection, { search: 'ab' });
    await orientationRepository.listEmployees(connection, { search: '' });
    assert.match(calls[0].sql, /FETCH FIRST 50 ROWS ONLY/);
    assert.doesNotMatch(calls[1].sql, /FETCH FIRST/);
  });
});
