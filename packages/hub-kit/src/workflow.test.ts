import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HubWorkflowError, submitToWorkflow } from './workflow.ts';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const zamilUrl = (path: string) => new URL(path, 'https://zamil.example');

describe('submitToWorkflow', () => {
  it('fetches the CSRF token, then posts the payload with it and the session cookie', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string | URL, init: RequestInit = {}) => {
      calls.push({ url: String(url), init });
      return calls.length === 1
        ? json(200, { data: { token: 'csrf-1' } })
        : json(201, { data: { recordId: 303 } });
    }) as typeof fetch;

    const result = await submitToWorkflow({
      zamilUrl,
      formCode: 'TRAINING_REQUEST',
      payload: { personId: 1 },
      fetchImpl,
    });

    assert.deepEqual(result, { recordId: 303 });
    assert.equal(calls[0]!.url, 'https://zamil.example/api/v1/auth/csrf');
    assert.equal(calls[1]!.url, 'https://zamil.example/api/v1/workflow-v2/hubs/TRAINING_REQUEST');
    assert.equal(calls[1]!.init.method, 'POST');
    assert.equal(calls[1]!.init.credentials, 'include');
    assert.equal(new Headers(calls[1]!.init.headers).get('X-CSRF-Token'), 'csrf-1');
    assert.equal(calls[1]!.init.body, JSON.stringify({ personId: 1 }));
  });

  it("passes the main server's error through", async () => {
    let n = 0;
    const fetchImpl = (async () =>
      ++n === 1
        ? json(200, { data: { token: 't' } })
        : json(409, { error: { code: 'APPROVAL_NOT_LIVE', message: 'Not live' } })) as typeof fetch;
    await assert.rejects(
      submitToWorkflow({ zamilUrl, formCode: 'TRAINING_REQUEST', payload: {}, fetchImpl }),
      (error: unknown) =>
        error instanceof HubWorkflowError &&
        error.status === 409 &&
        error.code === 'APPROVAL_NOT_LIVE' &&
        error.message === 'Not live',
    );
  });

  it('reports an unreachable server and refuses a malformed form code', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    await assert.rejects(
      submitToWorkflow({ zamilUrl, formCode: 'TRAINING_REQUEST', payload: {}, fetchImpl }),
      (error: unknown) => error instanceof HubWorkflowError && error.code === 'NETWORK',
    );
    await assert.rejects(
      submitToWorkflow({ zamilUrl, formCode: '../auth', payload: {}, fetchImpl }),
      TypeError,
    );
  });
});
