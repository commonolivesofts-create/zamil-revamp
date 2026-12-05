import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import express from 'express';
import oracledb from 'oracledb';
import { withConnection, withTransaction } from '../src/database/oracle.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { requestAbortMiddleware } from '../src/middleware/requestAbort.js';
import { createSurveyReportService } from '../src/modules/hr/reports/survey-report/surveyReport.service.js';
import { cachedCounts } from '../src/shared/cache/cachedCounts.js';
import { createTtlCache } from '../src/shared/cache/ttlCache.js';
import { runWithRequestSignal } from '../src/shared/utils/requestContext.js';

afterEach(() => mock.restoreAll());

describe('request-scoped cancellation and Oracle connection lifecycle', () => {
  it('fast-fails before entering the pool queue when already aborted', async () => {
    const getConnection = mock.fn(async () => ({}));
    mock.method(oracledb, 'getPool', () => ({ getConnection }));

    const controller = new AbortController();
    controller.abort();

    await assert.rejects(
      runWithRequestSignal(controller.signal, () => withConnection('LOW', async () => 'ok')),
      { statusCode: 499, code: 'CLIENT_CLOSED_REQUEST' },
    );
    assert.equal(getConnection.mock.callCount(), 0);
  });

  it('releases late-acquired connections without executing SQL if aborted while queued', async () => {
    let resolveConnection;
    const execute = mock.fn(async () => ({ rows: [] }));
    const close = mock.fn(async () => {});
    const fakeConnection = {
      callTimeout: 0,
      execute,
      close,
      breakExecution: mock.fn(async () => {}),
    };

    mock.method(oracledb, 'getPool', () => ({
      getConnection: () =>
        new Promise((resolve) => {
          resolveConnection = resolve;
        }),
    }));

    const controller = new AbortController();
    const pending = runWithRequestSignal(controller.signal, () =>
      withConnection('LOW', async (conn) => conn.execute('SELECT 1 FROM DUAL')),
    );

    await new Promise((resolve) => setTimeout(resolve, 10));
    controller.abort();

    await assert.rejects(pending, { statusCode: 499, code: 'CLIENT_CLOSED_REQUEST' });
    assert.equal(execute.mock.callCount(), 0);

    // Simulate the queued driver acquisition completing later.
    resolveConnection(fakeConnection);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(close.mock.callCount(), 1);
  });

  it('calls breakExecution on active reads and waits for execution to settle before release', async () => {
    const lifecycle = [];
    let finishQuery;
    const fakeConnection = {
      callTimeout: 0,
      breakExecution: mock.fn(async () => {
        lifecycle.push('breakExecution');
      }),
      execute: mock.fn(
        () =>
          new Promise((_, reject) => {
            finishQuery = () => {
              lifecycle.push('query-settled');
              reject(new Error('ORA-01013'));
            };
          }),
      ),
      close: mock.fn(async () => {
        lifecycle.push('released');
      }),
    };

    mock.method(oracledb, 'getPool', () => ({
      getConnection: async () => fakeConnection,
    }));

    const controller = new AbortController();
    const pending = runWithRequestSignal(controller.signal, () =>
      withConnection('LOW', async (conn) => conn.execute('SELECT * FROM huge_table')),
    );

    await new Promise((resolve) => setTimeout(resolve, 10));
    controller.abort();
    assert.deepEqual(lifecycle, ['breakExecution'], 'must not release while execute is running');

    finishQuery();
    await assert.rejects(pending, { statusCode: 499, code: 'CLIENT_CLOSED_REQUEST' });
    assert.deepEqual(lifecycle, ['breakExecution', 'query-settled', 'released']);
  });

  it('never breaks active transactions mid-flight', async () => {
    const breakExecution = mock.fn(async () => {});
    const commit = mock.fn(async () => {});
    const close = mock.fn(async () => {});
    mock.method(oracledb, 'getPool', () => ({
      getConnection: async () => ({
        callTimeout: 0,
        breakExecution,
        commit,
        rollback: async () => {},
        close,
      }),
    }));

    const controller = new AbortController();
    const result = await runWithRequestSignal(controller.signal, () =>
      withTransaction('LOW', async () => {
        controller.abort();
        return 'committed';
      }),
    );

    assert.equal(result, 'committed');
    assert.equal(breakExecution.mock.callCount(), 0);
    assert.equal(commit.mock.callCount(), 1);
    assert.equal(close.mock.callCount(), 1);
  });

  it('propagates HTTP disconnect cleanly and leaves normal requests untouched', async () => {
    const seen = [];
    const app = express();
    app.use(requestAbortMiddleware);
    app.get('/ok', (req, res) => {
      res.once('finish', () => seen.push(`ok:${req.abortSignal.aborted}`));
      res.json({ ok: true });
    });
    app.get('/slow', (req, res) => {
      req.abortSignal.addEventListener('abort', () => seen.push('slow-aborted'), { once: true });
      setTimeout(() => {
        if (!res.writableEnded) res.json({ slow: true });
      }, 120);
    });
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    try {
      const okRes = await fetch(`${base}/ok`).then((r) => r.json());
      assert.deepEqual(okRes, { ok: true });

      const ac = new AbortController();
      setTimeout(() => ac.abort(), 20);
      await fetch(`${base}/slow`, { signal: ac.signal }).catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 60));

      assert.deepEqual(seen, ['ok:false', 'slow-aborted']);
    } finally {
      server.close();
    }
  });
});

describe('cachedCounts in-flight coalescing', () => {
  it('coalesces concurrent cold requests per user without sharing across users', async () => {
    const cache = createTtlCache({ ttlMs: 30000, maxEntries: 50 });
    let loads = 0;
    const queries = [{ status: 'Draft' }, { status: 'Approved' }];

    const [a1, a2, b1] = await Promise.all([
      cachedCounts(
        cache,
        { module: 'req', userId: 'u1', queries, fresh: false },
        async (missing) => {
          loads += 1;
          await new Promise((resolve) => setTimeout(resolve, 20));
          return missing.map((q) => (q.status === 'Draft' ? 2 : 5));
        },
      ),
      cachedCounts(cache, { module: 'req', userId: 'u1', queries, fresh: false }, async () => {
        loads += 1;
        return [99, 99];
      }),
      cachedCounts(cache, { module: 'req', userId: 'u2', queries, fresh: false }, async () => {
        loads += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return [1, 3];
      }),
    ]);

    assert.equal(loads, 2, 'u1 shared one load while u2 stayed isolated');
    assert.deepEqual(a1, [2, 5]);
    assert.deepEqual(a2, [2, 5]);
    assert.deepEqual(b1, [1, 3]);
  });

  it('recovers cleanly for surviving callers when an originating waiter aborts', async () => {
    const cache = createTtlCache({ ttlMs: 30000, maxEntries: 50 });
    let calls = 0;
    const queries = [{ status: 'Draft' }];

    const first = cachedCounts(cache, { module: 'req', userId: 'u1', queries }, async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 15));
      const err = new Error('aborted');
      err.code = 'CLIENT_CLOSED_REQUEST';
      throw err;
    });

    const second = cachedCounts(cache, { module: 'req', userId: 'u1', queries }, async () => {
      calls += 1;
      return [7];
    });

    await assert.rejects(first, { code: 'CLIENT_CLOSED_REQUEST' });
    assert.deepEqual(await second, [7]);
    assert.equal(calls, 2);
  });
});

describe('surveyReport batching and single-connection reads', () => {
  it('checks out one connection for get() and uses createLines batch when provided', async () => {
    let connectionCheckouts = 0;
    let batchCount = 0;
    const service = createSurveyReportService({
      repository: {
        createHeader: async () => 99,
        createLines: async (_c, items) => {
          batchCount = items.length;
          return { rowsAffected: items.length };
        },
        header: async () => ({
          HEADER_ID: 99,
          AGE_BAND: '20-29',
          JOB_LEVEL: 'Engineer',
          DEPARTMENT: 'IT',
          EXPERIENCE: '1-2 Years',
          SUBMITTED_AT: '2026-12-01',
          YEAR: 2026,
        }),
        lines: async () => [{ LINE_ID: 1, ANSWER: 'Agree', REMARK: null }],
      },
      withConnection: async (_pool, work) => {
        connectionCheckouts += 1;
        return work({});
      },
      withTransaction: async (_pool, work) => work({}),
    });

    const detail = await service.get(99);
    assert.equal(connectionCheckouts, 1);
    assert.equal(detail.sections[0].answers[0].answer, 'Agree');

    const answers = Object.fromEntries(
      (await service.questions()).map((q) => [q.question_key, 'Agree']),
    );
    const created = await service.create({
      language: 'en',
      demographics: {
        age: '20-29',
        jobLevel: 'Engineer',
        department: 'IT',
        experience: '1-2 Years',
      },
      answers,
    });
    assert.deepEqual(created, { headerId: 99, lineCount: 33 });
    assert.equal(batchCount, 33);
  });
});
