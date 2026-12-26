/*
 * database/writeBatch.js: writes issued together are one PL/SQL block, each caller gets its own
 * result, the order of statements never changes, and errors reach the right caller.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import oracledb from 'oracledb';
import { batchWrites } from '../src/database/writeBatch.js';

const oracleError = (errorNum) => Object.assign(new Error(`ORA-${errorNum}`), { errorNum });
const newId = () => ({ dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 40 });

/** Records what is sent; `onBlock` answers a block, `onOne` a single statement. */
function recorder({ onBlock, onOne } = {}) {
  const sent = [];
  const connection = {
    callTimeout: 1,
    async execute(sql, binds, options) {
      sent.push({ sql, binds, options });
      if (sql.startsWith('BEGIN')) {
        if (onBlock) return onBlock(binds);
        return {
          outBinds: Object.fromEntries(
            Object.entries(binds)
              .filter(([, b]) => b?.dir === oracledb.BIND_OUT)
              .map(([name]) => [name, name.startsWith('n') ? 1 : `out-${name}`]),
          ),
        };
      }
      return onOne ? onOne(sql, binds) : { rowsAffected: 1, rows: [] };
    },
    async executeMany(sql, rows, options) {
      sent.push({ sql, binds: rows, options, many: true });
      return { rowsAffected: rows.length };
    },
    async commit() {
      sent.push({ sql: 'COMMIT' });
    },
  };
  return { sent, c: batchWrites(connection), connection };
}
const update = (c, id) => c.execute('UPDATE t SET a = :a WHERE id = :id', { a: 'x', id });

describe('batchWrites', () => {
  it('sends writes issued together as one block and gives each caller its result', async () => {
    const { c, sent } = recorder();
    const [first, second] = await Promise.all([
      update(c, 1),
      c.execute('INSERT INTO t (id) VALUES (:id) RETURNING pk INTO :pk', { id: 2, pk: newId() }),
    ]);
    assert.equal(sent.length, 1);
    assert.equal(
      sent[0].sql,
      'BEGIN\nUPDATE t SET a = :s0_a WHERE id = :s0_id;\n:n0 := SQL%ROWCOUNT;\n' +
        'INSERT INTO t (id) VALUES (:s1_id) RETURNING pk INTO :s1_pk;\n:n1 := SQL%ROWCOUNT;\nEND;',
    );
    assert.equal(sent[0].binds.s0_id, 1);
    assert.deepEqual(first, { rowsAffected: 1 });
    assert.deepEqual(second, { rowsAffected: 1, outBinds: { pk: ['out-s1_pk'] } });
  });

  it('reports no returned value for a write that matched no row', async () => {
    const { c } = recorder({
      onBlock: () => ({ outBinds: { n0: 0, s0_v: null, n1: 1 } }),
    });
    const [none] = await Promise.all([
      c.execute('UPDATE t SET a = 1 WHERE id = :id RETURNING a INTO :v', { id: 1, v: newId() }),
      update(c, 2),
    ]);
    assert.deepEqual(none, { rowsAffected: 0, outBinds: { v: [] } });
  });

  it('runs a write that is awaited alone exactly as it was given', async () => {
    const { c, sent } = recorder();
    await update(c, 1);
    await update(c, 2);
    assert.deepEqual(
      sent.map((s) => [s.sql, s.binds.id]),
      [1, 2].map((id) => ['UPDATE t SET a = :a WHERE id = :id', id]),
    );
  });

  it('keeps the order: waiting writes go before a query or a commit', async () => {
    const { c, sent } = recorder();
    await Promise.all([
      update(c, 1),
      update(c, 2),
      c.execute('SELECT 1 FROM t', {}),
      update(c, 3),
      c.commit(),
    ]);
    assert.deepEqual(
      sent.map((s) => s.sql.split(/[\s]/)[0]),
      ['BEGIN', 'SELECT', 'UPDATE', 'COMMIT'],
    );
  });

  it('leaves text literals, quoted names and comments alone', async () => {
    const { c, sent } = recorder();
    const sql = `UPDATE t SET "A:a" = TO_DATE(:a, 'HH24:MI:SS "it''s :a"') /* :z */ WHERE id = :id`;
    await Promise.all([c.execute(sql, { a: 'x', id: 1 }), update(c, 2)]);
    assert.ok(
      sent[0].sql.includes(
        `UPDATE t SET "A:a" = TO_DATE(:s0_a, 'HH24:MI:SS "it''s :a"') /* :z */ WHERE id = :s0_id;`,
      ),
    );
  });

  it('expands a typed executeMany and adds up its rows', async () => {
    const { c, sent } = recorder();
    const at = new Date(0);
    const [many] = await Promise.all([
      c.executeMany(
        'INSERT INTO h (a, at) VALUES (:a, :at)',
        [
          { a: 'x', at },
          { a: null, at },
        ],
        { bindDefs: { a: { type: oracledb.STRING, maxSize: 10 }, at: { type: oracledb.DATE } } },
      ),
      update(c, 1),
    ]);
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].binds.s1_a, { val: null, type: oracledb.STRING });
    assert.deepEqual(sent[0].binds.s0_at, { val: at, type: oracledb.DATE });
    assert.deepEqual(many, { rowsAffected: 2 });
  });

  it('sends text that PL/SQL cannot hold, and positional binds, on their own', async () => {
    const { c, sent } = recorder();
    const long = 'é'.repeat(20000);
    await Promise.all([
      c.execute('UPDATE t SET a = :a', { a: long }),
      c.execute('UPDATE t SET a = :1', ['x']),
      update(c, 1),
    ]);
    assert.equal(sent.length, 3);
    assert.ok(sent.every((s) => s.sql.startsWith('UPDATE')));
  });

  it('runs one by one after a duplicate key, so only its caller sees it', async () => {
    const { c, sent } = recorder({
      onBlock: () => {
        throw oracleError(1);
      },
      onOne: (_sql, binds) => {
        if (binds.id === 2) throw oracleError(1);
        return { rowsAffected: 1 };
      },
    });
    const results = await Promise.allSettled([update(c, 1), update(c, 2), update(c, 3)]);
    assert.deepEqual(
      results.map((r) => r.status),
      ['fulfilled', 'rejected', 'fulfilled'],
    );
    assert.equal(sent.length, 4);
  });

  it('gives any other error to every caller without trying again', async () => {
    const { c, sent } = recorder({
      onBlock: () => {
        throw oracleError(60);
      },
    });
    const results = await Promise.allSettled([update(c, 1), update(c, 2)]);
    assert.ok(results.every((r) => r.reason?.errorNum === 60));
    assert.equal(sent.length, 1);
  });

  it('wraps a connection once and passes everything else through', () => {
    const { c, connection } = recorder();
    assert.equal(batchWrites(c), c);
    c.callTimeout = 9;
    assert.equal(connection.callTimeout, 9);
    const stub = {};
    assert.equal(batchWrites(stub), stub);
  });
});
