// A training request is approved in Workflow Manager V2 once TRAINING_REQUEST is live there:
// the request is then created through the main Zamil server (one transaction with the V2
// submission, packages/hub-kit/src/workflow.ts); until then the hub's own approval runs.
import type { ErrorCode, RequestCreateInput, TrainingRequest } from '@traininghub/shared';
import { HubWorkflowError, submitToWorkflow } from '@zamil/hub-kit/workflow';
import { api, ApiError } from './api';
import { zamilUrl } from './zamil-login';

type SubmittedTrainingRequest = Pick<TrainingRequest, 'id' | 'steps'> & {
  requestNo?: string;
};

export async function submitTrainingRequest(input: RequestCreateInput): Promise<SubmittedTrainingRequest> {
  const { managedInV2 } = await api.get<{ managedInV2: boolean }>('/requests/approval-mode');
  if (!managedInV2) return api.post<TrainingRequest>('/requests', input);
  try {
    const { recordId } = await submitToWorkflow({ zamilUrl, formCode: 'TRAINING_REQUEST', payload: input });
    return { id: recordId, steps: [] };
  } catch (error) {
    if (error instanceof HubWorkflowError) {
      throw new ApiError(error.status, error.code as ErrorCode | 'NETWORK', error.message, error.details);
    }
    throw error;
  }
}
