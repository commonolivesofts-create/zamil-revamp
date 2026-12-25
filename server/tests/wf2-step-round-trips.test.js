/*
 * Workflow Manager V2 — round trips of one approval step. A submission or decision runs while the
 * request row is locked, so its history is written in one statement, each employee is read once
 * per submission, and published template versions / workflow designs are read once per process
 * (drafts never). The fakes count repository calls; each is one database round trip.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createResolverEngine } from '../src/modules/workflow-manager-v2/resolvers/resolverEngine.js';
import { createHistoryWriter } from '../src/modules/workflow-manager-v2/runtime/historyWriter.js';
import {
  createPublishedCache,
  publishedVersion,
} from '../src/modules/workflow-manager-v2/runtime/publishedCache.js';
import { insertActions } from '../src/modules/workflow-manager-v2/runtime/runtime.repository.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { legacyLevels, setupLiveForm } from './helpers/wf2Live.js';

const twoLevels = (n) => [
  { ...defaultLevel('l1', 'Direct supervisor') },
  { ...defaultLevel('l2', 'HR'), approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }] },
];
const EMAILS = {
  TASK_ASSIGNED: { to: ['TASK_ASSIGNEES'] },
  APPROVED: { to: ['REQUESTER'], cc: ['PRIOR_APPROVERS'] },
};
const count = (calls, name) => calls.filter((c) => c === name).length;

describe('V2 approval step round trips', () => {
  it('writes the history of a submission and of a decision in one statement each', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels: twoLevels, emails: EMAILS });
    const calls = f.wf2.calls;

    calls.length = 0;
    const submitted = await submit(1);
    assert.equal(count(calls, 'insertAction'), 0);
    assert.equal(count(calls, 'insertActions'), 1);
    // 33 before batching (fake-nested template reads included); a generous ceiling.
    assert.ok(calls.length <= 30, `submit made ${calls.length} calls`);

    const decide = async (as) => {
      const { myTask } = ok(await f.get(`/requests/${submitted.instanceId}`, as));
      calls.length = 0;
      ok(
        await f.send(
          'post',
          `/tasks/${myTask.taskId}/decision`,
          { action: 'APPROVE', comment: null, rowVersion: myTask.rowVersion },
          as,
        ),
      );
      // The step's own transaction ends before its e-mails are claimed for sending.
      const end = calls.indexOf('findOutbox');
      return end === -1 ? calls.slice() : calls.slice(0, end);
    };
    const first = await decide('mahmood');
    assert.equal(count(first, 'insertAction'), 0);
    assert.equal(count(first, 'insertActions'), 1);
    assert.ok(first.length <= 19, `decision made ${first.length} calls`); // 24 before

    const last = await decide('bader');
    assert.equal(count(last, 'insertActions'), 1);
    assert.equal(count(last, 'findProgress'), 1);
    assert.equal(count(last, 'listTasks'), 0, 'the final e-mail reuses the task list');
    assert.equal(count(last, 'userEmail'), 0, 'addresses are read together');
    assert.ok(last.length <= 19, `final decision made ${last.length} calls`); // 28 before

    const history = f.wf2.state().actions.map((a) => a.actionCode);
    assert.deepEqual(history.slice(0, 4), [
      'SUBMITTED',
      'STAGE_ACTIVATED',
      'TASK_ASSIGNED',
      'STATUS_APPLIED',
    ]);
    assert.deepEqual(history.slice(-4), [
      'APPROVED',
      'STAGE_APPROVED',
      'REQUEST_APPROVED',
      'STATUS_APPLIED',
    ]);
  });

  it('reads each employee once per submission along a supervisor chain', async () => {
    const { f, submit } = await setupLiveForm({ levels: legacyLevels });
    f.wf2.calls.length = 0;
    await submit(1);
    const numbers = count(f.wf2.calls, 'employeesByNumber');
    assert.ok(numbers <= 2, `employeesByNumber ${numbers}`);
    assert.equal(count(f.wf2.calls, 'supervisorLine'), 1, 'the whole line at once');
    assert.equal(count(f.wf2.calls, 'employeesByPersonId'), 0);
  });

  it('a memoized resolver shares answers only within itself', async () => {
    let reads = 0;
    const engine = createResolverEngine({
      repository: {
        employeesByNumber: async (_c, n) => {
          reads += 1;
          return [{ employeeNumber: n, userId: `u${n}`, fullName: n }];
        },
      },
    });
    const once = engine.memoized();
    const rule = [{ type: 'EMPLOYEE', employeeNumber: '7' }];
    await once.resolvePeople(null, rule, { values: {}, fields: [] });
    await once.resolvePeople(null, rule, { values: {}, fields: [] });
    assert.equal(reads, 1);
    await engine.memoized().resolvePeople(null, rule, { values: {}, fields: [] });
    assert.equal(reads, 2, 'a new submission reads fresh');
  });
});

describe('V2 published version cache', () => {
  it('serves published versions from the cache and always reads drafts', async () => {
    const cache = createPublishedCache();
    let reads = 0;
    const load = (lifecycleState) => async () => {
      reads += 1;
      return { lifecycleState, config: { subject: { en: `v${reads}` } } };
    };

    const draft1 = await publishedVersion(cache, 'template:1', load('DRAFT'));
    const draft2 = await publishedVersion(cache, 'template:1', load('DRAFT'));
    assert.equal(reads, 2, 'a draft is never served from the cache');
    assert.notEqual(draft1.config.subject.en, draft2.config.subject.en);
    await publishedVersion(cache, 'template:2', load('REVIEW'));
    await publishedVersion(cache, 'template:2', load('REVIEW'));
    assert.equal(reads, 4, 'nor a version in review');

    const published = await publishedVersion(cache, 'template:3', load('PUBLISHED'));
    assert.equal(await publishedVersion(cache, 'template:3', load('PUBLISHED')), published);
    assert.equal(reads, 5);
    assert.equal(await publishedVersion(cache, 'template:4', async () => null), null);
    assert.equal(
      (await publishedVersion(null, 'template:3', load('PUBLISHED'))) !== published,
      true,
    );
  });

  it('expires entries after the time to live', async () => {
    let time = 0;
    const cache = createPublishedCache({ ttlMs: 1000, now: () => time });
    let reads = 0;
    const load = async () => {
      reads += 1;
      return { lifecycleState: 'PUBLISHED', config: {} };
    };
    await publishedVersion(cache, 'workflow:1', load);
    time = 999;
    await publishedVersion(cache, 'workflow:1', load);
    assert.equal(reads, 1);
    time = 1000;
    await publishedVersion(cache, 'workflow:1', load);
    assert.equal(reads, 2);
  });
});

describe('V2 history batch insert', () => {
  const recording = ({ executeMany = true } = {}) => {
    const calls = [];
    const connection = {
      execute: async (sql, binds) => {
        calls.push({ kind: 'execute', sql, binds });
        return { rowsAffected: 1 };
      },
    };
    if (executeMany)
      connection.executeMany = async (sql, binds, options) => {
        calls.push({ kind: 'executeMany', sql, binds, options });
        return { rowsAffected: binds.length };
      };
    return { connection, calls };
  };
  const at = '2026-12-11T08:00:00.000Z';
  const rows = [
    { instanceId: '5', at, actionCode: 'APPROVED', actorUserId: 9, comment: 'ok', stageId: '2' },
    { instanceId: '5', at, actionCode: 'STATUS_APPLIED', detail: { status: 'APPROVED' } },
  ];

  it('inserts several rows with one executeMany, in order, with fixed bind types', async () => {
    const { connection, calls } = recording();
    await insertActions(connection, rows);
    assert.equal(calls.length, 1);
    const [{ kind, sql, binds, options }] = calls;
    assert.equal(kind, 'executeMany');
    assert.match(sql, /INSERT INTO xx_zrv_wf2_actions/);
    assert.deepEqual(
      binds.map((b) => b.actionCode),
      ['APPROVED', 'STATUS_APPLIED'],
    );
    assert.equal(binds[0].actorUserId, '9');
    assert.equal(binds[1].detail, '{"status":"APPROVED"}');
    assert.equal(binds[1].commentText, null);
    assert.ok(binds[0].at instanceof Date);
    assert.deepEqual(Object.keys(options.bindDefs).sort(), Object.keys(binds[0]).sort());
  });

  it('falls back to single inserts for one row, oversized text, or no executeMany', async () => {
    for (const [input, options] of [
      [[rows[0]], {}],
      [[rows[0], { ...rows[1], comment: 'x'.repeat(16001) }], {}],
      [rows, { executeMany: false }],
    ]) {
      const { connection, calls } = recording(options);
      await insertActions(connection, input);
      assert.deepEqual(
        calls.map((c) => c.kind),
        input.map(() => 'execute'),
      );
    }
  });

  it('the writer flushes pending rows once and keeps nothing after a flush', async () => {
    const written = [];
    const repository = {
      insertActions: async (_c, batch) => written.push(batch.map((a) => a.actionCode)),
      insertAction: async (_c, a) => written.push([a.actionCode]),
    };
    const log = createHistoryWriter(null, repository);
    await log.flush();
    log.add({ actionCode: 'A' });
    log.add({ actionCode: 'B' });
    await log.flush();
    log.add({ actionCode: 'C' });
    await log.flush();
    await log.flush();
    assert.deepEqual(written, [['A', 'B'], ['C']]);
  });
});
