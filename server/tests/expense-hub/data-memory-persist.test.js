import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from './support/spec.js';
import { SYSTEM, expenseType } from './support/builders.js';
import { emptyState } from '../../src/modules/expense-hub/data/memory/state.js';
import { DataFileError, loadState } from '../../src/modules/expense-hub/data/memory/persist.js';
import { MemoryDataLayer } from '../../src/modules/expense-hub/data/memory/store.js';

let dir;
let file;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'eh-data-'));
  file = path.join(dir, 'nested', 'dev-data.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('memory store persistence (D-33)', () => {
  it('writes every commit to disk and reloads it after a restart', async () => {
    const first = new MemoryDataLayer({ file });
    await first.withTransaction((r) => r.expenseTypes.insert(expenseType('MEALS'), SYSTEM));
    await first.close();
    expect(existsSync(file)).toBe(true);
    expect(existsSync(`${file}.tmp`)).toBe(false);

    const second = new MemoryDataLayer({ file, initialState: loadState(file) });
    expect((await second.read((r) => r.expenseTypes.getByCode('MEALS')))?.typeId).toBe(1);
    // Identity counters survive too.
    const next = await second.withTransaction((r) =>
      r.expenseTypes.insert(expenseType('HOTEL'), SYSTEM),
    );
    expect(next.typeId).toBe(2);
  });

  it('does not write a failed transaction', async () => {
    const data = new MemoryDataLayer({ file });
    await data.withTransaction((r) => r.expenseTypes.insert(expenseType('MEALS'), SYSTEM));
    const before = readFileSync(file, 'utf8');
    await expect(
      data.withTransaction(async (r) => {
        await r.expenseTypes.insert(expenseType('HOTEL'), SYSTEM);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  it('does not commit in memory when the disk write fails', async () => {
    // A non-empty directory where the file should be: the atomic rename cannot replace it.
    const blocked = path.join(dir, 'blocked');
    mkdirSync(path.join(blocked, 'inner'), { recursive: true });
    const data = new MemoryDataLayer({ file: blocked });

    await expect(
      data.withTransaction((r) => r.expenseTypes.insert(expenseType('MEALS'), SYSTEM)),
    ).rejects.toThrow();
    expect(await data.read((r) => r.expenseTypes.list())).toEqual([]);
    expect(existsSync(`${blocked}.tmp`)).toBe(false);
  });

  it('returns undefined when there is no file yet', () => {
    expect(loadState(path.join(dir, 'missing.json'))).toBeUndefined();
  });

  it('explains how to recover from a corrupt or old file', () => {
    const bad = path.join(dir, 'bad.json');
    writeFileSync(bad, '{not json');
    expect(() => loadState(bad)).toThrow(DataFileError);
    writeFileSync(bad, JSON.stringify({ schemaVersion: 0, tables: {} }));
    expect(() => loadState(bad)).toThrow(/start again from seed data/);
  });

  it('resolves and updates a legacy BU option through its canonical code', async () => {
    const state = emptyState('2026-12-19T00:00:00.000Z');
    state.tables.systemOptions['ACCT_INPUT_VAT|IPP'] = {
      optionKey: 'ACCT_INPUT_VAT',
      businessUnit: 'IPP',
      optionValue: 'IPP.001.110.13410.000.000000',
      valueType: 'STRING',
      description: 'Input VAT',
      createdAt: '2026-12-19T00:00:00.000Z',
      createdBy: null,
      updatedAt: '2026-12-19T00:00:00.000Z',
      updatedBy: null,
      version: 1,
    };
    const data = new MemoryDataLayer({ initialState: state });

    const found = await data.read((r) => r.systemOptions.resolve('ACCT_INPUT_VAT', 'AAP'));
    expect(found?.businessUnit).toBe('IPP');
    const updated = await data.withTransaction((r) =>
      r.systemOptions.update(
        { optionKey: 'ACCT_INPUT_VAT', businessUnit: 'AAP' },
        { optionValue: 'IPP.001.110.13410.000.000000' },
        { actorId: 7, expectedVersion: 1 },
      ),
    );

    expect(updated.businessUnit).toBe('IPP');
    expect(updated.version).toBe(2);
    expect(Object.keys(data.snapshot().tables.systemOptions)).toEqual(['ACCT_INPUT_VAT|IPP']);
  });
});
