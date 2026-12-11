import assert from 'node:assert/strict';
import { it } from 'node:test';
import oracledb from 'oracledb';
import { findProfileImage } from '../src/modules/users/profile-image/profileImage.repository.js';

it('reads the profile image inline as a Buffer in one round trip', async () => {
  const calls = [];
  const image = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const connection = {
    execute: async (sql, binds, options) => {
      calls.push({ sql, binds, options });
      return { rows: [{ IMAGE_BLOB: image, MIME_TYPE: 'image/png' }] };
    },
  };

  assert.deepEqual(await findProfileImage(connection, 'u1'), {
    data: image,
    mimeType: 'image/png',
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].binds, { userId: 'u1' });
  assert.equal(calls[0].options.fetchInfo.IMAGE_BLOB.type, oracledb.BUFFER);
});

it('returns null when the user has no image', async () => {
  const connection = { execute: async () => ({ rows: [] }) };
  assert.equal(await findProfileImage(connection, 'u1'), null);
});
