// Browser side of hub forms on Workflow Manager V2 (hub unification plan, Phase 4). A hub page
// creates a record that V2 approves by posting it to the main Zamil server, which runs the hub's
// own rules and the V2 submission in one transaction:
//
//   GET  {zamil}/api/v1/auth/csrf                      -> the Zamil session's CSRF token
//   POST {zamil}/api/v1/workflow-v2/hubs/{formCode}    -> { recordId }
//
// Both calls carry the Zamil session cookie (credentialed CORS; the hub origin must be listed in
// the main server's AUTH_ALLOWED_ORIGINS). The approval then appears in the shared /worklist.

/** A refused or failed call, with the main server's error code (status 0 = unreachable). */
export class HubWorkflowError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'HubWorkflowError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface SubmitToWorkflowOptions {
  /** Builds an absolute URL on the main Zamil origin from a path such as `/api/v1/auth/csrf`. */
  zamilUrl: (path: string) => string | URL;
  /** The V2 form code, e.g. `TRAINING_REQUEST`. */
  formCode: string;
  payload: unknown;
  fetchImpl?: typeof fetch;
}

interface ErrorBody {
  error?: { code?: string; message?: string; details?: unknown };
}

async function call<T>(
  fetchImpl: typeof fetch,
  url: string | URL,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url, { credentials: 'include', ...init });
  } catch {
    throw new HubWorkflowError(
      0,
      'NETWORK',
      'Could not reach Workflow Manager V2. Try again from a Zamil session.',
    );
  }
  const body = (await response.json().catch(() => null)) as ({ data?: T } & ErrorBody) | null;
  if (!response.ok || !body || !('data' in body)) {
    throw new HubWorkflowError(
      response.status,
      body?.error?.code ?? 'INTERNAL',
      body?.error?.message ?? 'Workflow Manager V2 could not process this request.',
      body?.error?.details,
    );
  }
  return body.data as T;
}

/** Creates the hub record and starts its V2 approval; resolves with the new record's id. */
export async function submitToWorkflow({
  zamilUrl,
  formCode,
  payload,
  fetchImpl = globalThis.fetch.bind(globalThis),
}: SubmitToWorkflowOptions): Promise<{ recordId: number }> {
  if (!/^[A-Z][A-Z0-9_]*$/.test(formCode)) throw new TypeError(`Invalid form code ${formCode}`);
  const { token } = await call<{ token: string }>(fetchImpl, zamilUrl('/api/v1/auth/csrf'));
  return call<{ recordId: number }>(fetchImpl, zamilUrl(`/api/v1/workflow-v2/hubs/${formCode}`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
    body: JSON.stringify(payload),
  });
}
