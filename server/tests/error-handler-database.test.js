import assert from 'node:assert/strict';
import express from 'express';
import test from 'node:test';
import request from 'supertest';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { AppError } from '../src/shared/errors/AppError.js';

// An error shaped like node-oracledb's: `code` 'ORA-nnnnn' / 'NJS-nnn' and `errorNum`.
const oracleError = (code, errorNum, message = `${code}: detail with CONSTRAINT_NAME`) =>
  Object.assign(new Error(message), { code, errorNum });

function appThrowing(error) {
  const app = express();
  app.use((req, _res, next) => {
    req.id = 'req-1';
    next();
  });
  app.get('/boom', () => {
    throw error;
  });
  app.use(errorHandler);
  return app;
}

test('Oracle errors a module did not translate get a safe, specific response', async () => {
  const cases = [
    [oracleError('ORA-00001', 1), 409, 'DUPLICATE_RECORD'],
    [oracleError('ORA-00054', 54), 409, 'RECORD_BUSY'],
    [oracleError('ORA-30006', 30006), 409, 'RECORD_BUSY'],
    [oracleError('ORA-02291', 2291), 409, 'REFERENCE_NOT_FOUND'],
    [oracleError('ORA-02292', 2292), 409, 'RECORD_IN_USE'],
    [oracleError('ORA-01400', 1400), 400, 'VALUE_REQUIRED'],
    [oracleError('ORA-12899', 12899), 400, 'VALUE_TOO_LARGE'],
    [oracleError('ORA-01438', 1438), 400, 'VALUE_TOO_LARGE'],
  ];
  for (const [error, status, code] of cases) {
    const response = await request(appThrowing(error)).get('/boom');
    assert.equal(response.status, status, error.code);
    assert.equal(response.body.error.code, code, error.code);
    assert.doesNotMatch(JSON.stringify(response.body), /CONSTRAINT_NAME|ORA-/, 'no internals leak');
  }
});

test('a wrapped Oracle error (as `cause`) is recognised too', async () => {
  const wrapped = new Error('insert failed', { cause: oracleError('ORA-00001', 1) });
  const response = await request(appThrowing(wrapped)).get('/boom');
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'DUPLICATE_RECORD');
});

test('timeouts and lost connections answer 503 with Retry-After', async () => {
  for (const code of ['NJS-123', 'NJS-040', 'NJS-076', 'NJS-500', 'DPI-1067']) {
    const response = await request(appThrowing(oracleError(code, undefined))).get('/boom');
    assert.equal(response.status, 503, code);
    assert.equal(response.body.error.code, 'SERVICE_UNAVAILABLE', code);
    assert.equal(response.headers['retry-after'], '5', code);
  }
});

test('other Oracle errors stay a generic 500, and AppErrors are untouched', async () => {
  const unknown = await request(appThrowing(oracleError('ORA-00942', 942))).get('/boom');
  assert.equal(unknown.status, 500);
  assert.equal(unknown.body.error.code, 'INTERNAL_ERROR');

  const own = await request(
    appThrowing(new AppError(409, 'TRANSFER_REQUEST_LOCKED', 'Locked')),
  ).get('/boom');
  assert.equal(own.status, 409);
  assert.equal(own.body.error.code, 'TRANSFER_REQUEST_LOCKED');
});
