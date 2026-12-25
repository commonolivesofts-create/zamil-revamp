import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMaterialDisposalService } from '../src/modules/production-planning/material-disposal/materialDisposal.service.js';

const payload = {
  type: 'dispose',
  division: 'AAP',
  lines: [{ code: 'ITEM-1', subinventory: 'MAIN', quantity: 2, remarks: 'Damaged' }],
};

function fixture({ draft = null, attachment = null } = {}) {
  const calls = [];
  const repository = {
    async requester(_connection, userId) {
      calls.push(['requester', userId]);
      return { OWNER_ID: '456', REQUESTOR_NAME: 'Synthetic User' };
    },
    async verifiedLines(_connection, value) {
      calls.push(['verifiedLines', value]);
      return {
        lines: value.lines.map((line, index) => ({
          ...line,
          line: index + 1,
          description: 'Synthetic item',
          unit: 'Kg',
          unitCost: 2,
          totalCost: line.quantity * 2,
          available: 10,
        })),
      };
    },
    async lockDraft(_connection, owner, id) {
      calls.push(['lockDraft', owner, id]);
      return draft;
    },
    async insertHeader(_connection, input) {
      calls.push(['insertHeader', input.owner, input.type, input.division]);
      return '77';
    },
    async updateHeader(_connection, input) {
      calls.push(['updateHeader', input.id]);
    },
    async insertLines(_connection, id, lines) {
      calls.push(['insertLines', id, lines.length]);
    },
    async insertAttachment(_connection, id, fileName) {
      calls.push(['insertAttachment', id, fileName]);
      return '91';
    },
    async detail(_connection, owner, id) {
      calls.push(['detail', owner, id]);
      return { id: String(id), status: 'Draft', lines: [], attachments: [], history: [] };
    },
    async legacyOwner(_connection, userId) {
      calls.push(['legacyOwner', userId]);
      return '456';
    },
    async attachment(_connection, owner, id, attachmentId) {
      calls.push(['attachment', owner, id, attachmentId]);
      return attachment;
    },
  };
  const storage = {
    async stage(value) {
      calls.push(['stage', value.buffer.length]);
      return { key: 'staged' };
    },
    async promote(handle, target) {
      calls.push(['promote', handle.key, target.attachmentId]);
    },
    async discard(handle) {
      calls.push(['discard', handle.key]);
    },
    async read(target) {
      calls.push(['read', target.attachmentId, target.fileName]);
      return Buffer.from('saved attachment');
    },
  };
  const service = createMaterialDisposalService({
    repository,
    storage,
    withConnection: async (_pool, work) => work({}),
    withTransaction: async (_pool, work) => work({}),
  });
  return { service, calls };
}

test('creates an owner-mapped draft with verified lines and no workflow action', async () => {
  const { service, calls } = fixture();
  const result = await service.saveDraft({ userId: '123' }, null, JSON.stringify(payload));

  assert.equal(result.id, '77');
  assert.deepEqual(calls[0], ['requester', '123']);
  assert.deepEqual(
    calls.find(([name]) => name === 'insertHeader'),
    ['insertHeader', '456', 'dispose', 'AAP'],
  );
  assert.ok(calls.some(([name]) => name === 'insertLines'));
  assert.ok(calls.some(([name]) => name === 'detail'));
  assert.equal(
    calls.some(([name]) => name.includes('workflow')),
    false,
  );
});

test('updates only an owner draft and replaces its material lines', async () => {
  const { service, calls } = fixture({ draft: { id: '77', reference: 'AAP BU-77', status: null } });
  const result = await service.saveDraft({ userId: '123' }, '77', JSON.stringify(payload));

  assert.equal(result.id, '77');
  assert.ok(
    calls.some(([name, owner, id]) => name === 'lockDraft' && owner === '456' && id === '77'),
  );
  assert.ok(calls.some(([name, id]) => name === 'updateHeader' && id === '77'));
});

test('rejects missing and submitted drafts before updating them', async (t) => {
  await t.test('missing or out-of-scope', async () => {
    const { service, calls } = fixture();
    await assert.rejects(service.saveDraft({ userId: '123' }, '88', JSON.stringify(payload)), {
      statusCode: 404,
    });
    assert.equal(
      calls.some(([name]) => name === 'updateHeader'),
      false,
    );
  });

  await t.test('submitted', async () => {
    const { service, calls } = fixture({
      draft: { id: '77', reference: 'AAP BU-77', status: 'Inprocess' },
    });
    await assert.rejects(service.saveDraft({ userId: '123' }, '77', JSON.stringify(payload)), {
      statusCode: 409,
    });
    assert.equal(
      calls.some(([name]) => name === 'updateHeader'),
      false,
    );
  });
});

test('rejects repeated material-subinventory pairs and malformed draft properties', async () => {
  const { service, calls } = fixture();
  const duplicate = {
    ...payload,
    lines: [...payload.lines, { ...payload.lines[0], quantity: 1 }],
  };
  await assert.rejects(service.saveDraft({ userId: '123' }, null, JSON.stringify(duplicate)), {
    statusCode: 400,
  });
  await assert.rejects(
    service.saveDraft({ userId: '123' }, null, JSON.stringify({ ...payload, uuid: 'ignored' })),
    { statusCode: 400 },
  );
  assert.equal(
    calls.some(([name]) => name === 'insertHeader'),
    false,
  );
});

test('stages validated attachments and scopes attachment reads to the mapped owner', async () => {
  const { service, calls } = fixture({
    attachment: { id: '91', fileName: 'support.pdf' },
  });
  const file = {
    originalname: 'support.pdf',
    size: 9,
    buffer: Buffer.from('%PDF-1.4'),
  };
  await service.saveDraft({ userId: '123' }, null, JSON.stringify(payload), [file]);
  const downloaded = await service.readAttachment({ userId: '123' }, '77', '91');

  assert.equal(downloaded.buffer.toString(), 'saved attachment');
  assert.ok(calls.some(([name]) => name === 'promote'));
  assert.ok(calls.some(([name, owner]) => name === 'attachment' && owner === '456'));
  assert.deepEqual(
    calls.find(([name]) => name === 'read'),
    ['read', '91', 'support.pdf'],
  );
});
