/*
 * Attachment files are never written inside a database transaction: they are staged on disk
 * before it, given their final name after it committed, and discarded if anything fails. Stored
 * files are only removed after a delete committed. Sick Leave resolves its RBAC HR check before
 * taking a pool connection (the check opens one of its own).
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { createSickLeaveService } from '../src/modules/hr/employee-services/sick-leave/sickLeave.service.js';
import { createRequisitionService } from '../src/modules/hr/recruitment/personnel-requisition/requisition.service.js';
import { createDiskStorage } from '../src/shared/storage/diskStorage.js';
import {
  promoteUploads,
  removeLeftoverUploads,
  stageUploads,
} from '../src/shared/storage/stagedUploads.js';

const temps = [];
const tempDir = async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zrv-attachments-'));
  temps.push(dir);
  return dir;
};
after(() => Promise.all(temps.map((dir) => rm(dir, { recursive: true, force: true }))));

// A storage double and a transaction double that log their steps in one shared timeline.
function timeline({ failStageAt = 0, failCommit = false } = {}) {
  const events = [];
  let staged = 0;
  const storage = {
    async stage() {
      staged += 1;
      if (failStageAt && staged === failStageAt) throw new Error('disk full');
      events.push(`stage ${staged}`);
      return { n: staged };
    },
    async promote(handle, { attachmentId }) {
      events.push(`promote ${handle.n}->${attachmentId}`);
    },
    async discard(handle) {
      events.push(`discard ${handle.n}`);
    },
    async remove({ attachmentId }) {
      events.push(`remove ${attachmentId}`);
    },
  };
  let held = 0;
  const withConnection = async (_pool, work) => {
    held += 1;
    try {
      return await work({});
    } finally {
      held -= 1;
    }
  };
  const withTransaction = async (_pool, work) => {
    held += 1;
    events.push('begin');
    try {
      const result = await work({});
      if (failCommit) throw new Error('commit failed');
      events.push('commit');
      return result;
    } finally {
      held -= 1;
    }
  };
  return { events, storage, withConnection, withTransaction, held: () => held };
}

const file = (name) => ({ originalname: name, buffer: Buffer.from('%PDF-1.4\n'), size: 9 });

describe('disk storage staging', () => {
  it('stages outside the final name, promotes by rename, and discards', async () => {
    const dir = await tempDir();
    const storage = createDiskStorage({ dir });
    const handle = await storage.stage({ buffer: Buffer.from('abc') });
    assert.deepEqual(await readdir(dir), ['.staging']);
    await storage.promote(handle, { attachmentId: 7, fileName: 'my file.pdf' });
    assert.equal(await readFile(path.join(dir, '7_my_file.pdf'), 'utf8'), 'abc');
    assert.deepEqual(await readdir(path.join(dir, '.staging')), []);

    const dropped = await storage.stage({ buffer: Buffer.from('x') });
    await storage.discard(dropped);
    assert.deepEqual(await readdir(path.join(dir, '.staging')), []);
  });

  it('keeps a file multer already wrote as the staged file', async () => {
    const dir = await tempDir();
    const incoming = path.join(dir, 'upload.tmp');
    await writeFile(incoming, 'streamed');
    const storage = createDiskStorage({ dir });
    const handle = await storage.stage({ path: incoming });
    await storage.promote(handle, { attachmentId: 3, fileName: 'a.pdf' });
    assert.equal(await readFile(path.join(dir, '3_a.pdf'), 'utf8'), 'streamed');
  });

  it('a failed staging discards the files staged before it', async () => {
    const { events, storage } = timeline({ failStageAt: 2 });
    await assert.rejects(stageUploads(storage, [{}, {}, {}]), /disk full/);
    assert.deepEqual(events, ['stage 1', 'discard 1']);
  });

  it('doubles without staging keep the bytes and save them when promoted', async () => {
    const saved = [];
    const double = { save: async (f) => saved.push(f) };
    const staged = await stageUploads(double, [{ buffer: Buffer.from('b') }]);
    assert.deepEqual(saved, [], 'nothing is written before the transaction');
    await promoteUploads(double, [{ staged: staged[0], attachmentId: 5, fileName: 'b.txt' }]);
    assert.equal(saved[0].attachmentId, 5);
  });

  it('deletes temporary upload files nobody took over once the response is done', async () => {
    const dir = await tempDir();
    const leftover = path.join(dir, 'left.upload');
    await writeFile(leftover, 'x');
    const req = { files: [{ path: leftover }] };
    const res = new EventEmitter();
    let passed = false;
    removeLeftoverUploads(req, res, () => {
      passed = true;
    });
    assert.ok(passed);
    res.emit('finish');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(await readdir(dir), []);
  });
});

describe('Requisition attachments around the transaction', () => {
  const actor = { userId: 'hr', employeeNumber: '1' };
  const serviceWith = (t) => {
    let nextId = 100;
    return createRequisitionService({
      storage: t.storage,
      withConnection: t.withConnection,
      withTransaction: t.withTransaction,
      repository: {
        findHeader: async () => ({ requisitionStatus: 'Draft', createdBy: '1' }),
        isHrUser: async () => true,
        insertAttachment: async () => {
          t.events.push('insert row');
          nextId += 1;
          return nextId;
        },
        listAttachments: async () => [],
        findAttachment: async () => ({ attachmentId: 101, fileName: 'a.pdf' }),
        deleteAttachment: async () => true,
      },
    });
  };

  it('stages before the transaction and promotes only after commit', async () => {
    const t = timeline();
    await serviceWith(t).uploadAttachments(actor, '1', [file('a.pdf'), file('b.pdf')]);
    assert.deepEqual(t.events, [
      'stage 1',
      'stage 2',
      'begin',
      'insert row',
      'insert row',
      'commit',
      'promote 1->101',
      'promote 2->102',
    ]);
  });

  it('discards the staged files when the transaction fails', async () => {
    const t = timeline({ failCommit: true });
    await assert.rejects(serviceWith(t).uploadAttachments(actor, '1', [file('a.pdf')]));
    assert.deepEqual(t.events, ['stage 1', 'begin', 'insert row', 'discard 1']);
  });

  it('refuses html and xml uploads before anything is written', async () => {
    for (const name of ['page.html', 'data.xml']) {
      const t = timeline();
      await assert.rejects(serviceWith(t).uploadAttachments(actor, '1', [file(name)]), {
        statusCode: 400,
      });
      assert.deepEqual(t.events, []);
    }
  });

  it('removes a stored file only after its delete committed', async () => {
    const t = timeline();
    await serviceWith(t).removeAttachment(actor, '1', '101');
    assert.deepEqual(t.events, ['begin', 'commit', 'remove 101']);

    const failing = timeline({ failCommit: true });
    await assert.rejects(serviceWith(failing).removeAttachment(actor, '1', '101'));
    assert.ok(!failing.events.some((e) => e.startsWith('remove')), 'the file stays');
  });
});

describe('Sick Leave attachments and the HR check', () => {
  const body = {
    empNumber: '1001',
    fromDate: '2026-10-05',
    toDate: '2026-10-06',
    fromDayType: 'FULL',
    toDayType: 'FULL',
    comments: 'Fever',
  };
  const header = { HEADER_ID: 31, EMP_ID: '1001', CREATED_BY: 9, STATUS: 'Draft' };
  const serviceWith = (t, hrChecks = []) =>
    createSickLeaveService({
      storage: t.storage,
      withConnection: t.withConnection,
      withTransaction: t.withTransaction,
      hrCheck: async () => {
        hrChecks.push(t.held());
        return false;
      },
      repository: {
        ensureWriteSchema: async () => ({}),
        capabilities: async () => ({}),
        resolveSelf: async () => '1001',
        findEmployee: async () => ({ empNumber: '1001', empName: 'Test Employee' }),
        insert: async () => 31,
        update: async () => true,
        header: async () => header,
        attachments: async () => [],
        attachment: async () => ({ FILE_NAME: 'a.pdf' }),
        deleteAttachment: async () => true,
        deleteHeader: async () => true,
        list: async () => ({ items: [], total: 0 }),
        addAttachment: async () => {
          t.events.push('insert row');
          return 41;
        },
      },
    });
  const actor = { userId: 9, employeeNumber: '1001' };

  it('stages before the transaction and promotes only after commit', async () => {
    const t = timeline();
    const created = await serviceWith(t).create(actor, body, [file('note.pdf')]);
    assert.deepEqual(created.attachments, [{ attachmentId: 41, fileName: 'note.pdf' }]);
    assert.deepEqual(t.events, ['stage 1', 'begin', 'insert row', 'commit', 'promote 1->41']);

    const failing = timeline({ failCommit: true });
    await assert.rejects(serviceWith(failing).upload(actor, '31', [file('a.pdf')]));
    assert.deepEqual(failing.events, ['stage 1', 'begin', 'insert row', 'discard 1']);
  });

  it('refuses html and xml uploads', async () => {
    for (const name of ['page.html', 'data.xml']) {
      const t = timeline();
      await assert.rejects(serviceWith(t).create(actor, body, [file(name)]), {
        statusCode: 400,
      });
      assert.deepEqual(t.events, []);
    }
  });

  it('never runs the HR check while holding a pool connection', async () => {
    const t = timeline();
    const checks = [];
    const service = serviceWith(t, checks);
    await service.get(actor, '31');
    await service.update(actor, '31', body);
    await service.upload(actor, '31', [file('a.pdf')]);
    await service.removeAttachment(actor, '31', '41');
    await service.list(actor, { page: 1, pageSize: 20 });
    await service.remove(actor, '31');
    assert.equal(checks.length, 6);
    assert.deepEqual(checks, [0, 0, 0, 0, 0, 0], 'no connection was held during the check');
  });
});
