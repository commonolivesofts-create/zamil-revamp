import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { countSql, purgeFinishedAuthRows, purgeSql } from '../src/modules/auth/retention.js';

function recorder(deletes = []) {
  const calls = [];
  const connection = {
    execute: async (sql, binds, options) => {
      calls.push({ sql, binds, options });
      if (sql.startsWith('SELECT')) return { rows: [{ N: 3 }] };
      return { rowsAffected: deletes.shift() ?? 0 };
    },
  };
  return { calls, withConnection: (work) => work(connection) };
}

describe('auth retention purge', () => {
  it('refuses to run without an explicit retention period of at least 7 days', async () => {
    const { withConnection, calls } = recorder();
    for (const retentionDays of [undefined, Number.NaN, 0, 6, 7.5]) {
      await assert.rejects(purgeFinishedAuthRows(withConnection, { retentionDays }), /at least 7/);
    }
    assert.equal(calls.length, 0);
  });

  it('only counts unless applied', async () => {
    const { withConnection, calls } = recorder();
    assert.deepEqual(await purgeFinishedAuthRows(withConnection, { retentionDays: 90 }), {
      sessions: 3,
      tokens: 3,
    });
    assert.ok(calls.every((call) => call.sql.startsWith('SELECT COUNT(*)')));
    assert.deepEqual(calls[0].binds, { days: 90 });
  });

  it('deletes in committed batches until a short batch', async () => {
    const { withConnection, calls } = recorder([2, 2, 1, 0]);
    const result = await purgeFinishedAuthRows(withConnection, {
      retentionDays: 30,
      apply: true,
      batchSize: 2,
    });
    assert.deepEqual(result, { sessions: 5, tokens: 0 });
    assert.ok(calls.every((call) => call.options.autoCommit === true));
    assert.deepEqual(calls[0].binds, { days: 30, batchSize: 2 });
  });

  it('only finished rows are eligible, and the audit log is never named', () => {
    for (const name of ['sessions', 'tokens']) {
      for (const sql of [countSql(name), purgeSql(name)]) {
        assert.match(sql, /expires_at < .*revoked_at </s);
        assert.doesNotMatch(sql, /audit/i);
      }
    }
    assert.match(purgeSql('tokens'), /consumed_at </);
    assert.match(purgeSql('sessions'), /ROWNUM <= :batchSize/);
  });
});
