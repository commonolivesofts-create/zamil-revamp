import type { ApiErrorBody, RequestCreateInput, TrainingRequest } from '@traininghub/shared';
import { api, ApiError } from './api';
import { zamilUrl } from './zamil-login';

async function zamilRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(zamilUrl(`/api/v1${path}`), { credentials: 'include', ...init });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Could not reach Workflow Manager V2. Try again from a Zamil session.');
  }
  const data = (await response.json().catch(() => null)) as { data: T } | ApiErrorBody | null;
  if (!response.ok || !data || !('data' in data)) {
    const error = data && 'error' in data ? data.error : undefined;
    throw new ApiError(
      response.status,
      error?.code ?? 'INTERNAL',
      error?.message ?? 'Workflow Manager V2 could not process this request.',
      error?.details,
    );
  }
  return data.data;
}

type SubmittedTrainingRequest = Pick<TrainingRequest, 'id' | 'steps'> & {
  requestNo?: string;
};

export async function submitTrainingRequest(input: RequestCreateInput): Promise<SubmittedTrainingRequest> {
  const { managedInV2 } = await api.get<{ managedInV2: boolean }>('/requests/approval-mode');
  if (!managedInV2) return api.post<TrainingRequest>('/requests', input);
  const { token } = await zamilRequest<{ token: string }>('/auth/csrf');
  const { requestId } = await zamilRequest<{ requestId: number }>('/workflow-v2/hubs/training-requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
    body: JSON.stringify(input),
  });
  return { id: requestId, steps: [] };
}
