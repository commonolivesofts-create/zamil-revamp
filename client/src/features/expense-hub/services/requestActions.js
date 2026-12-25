// What a person decides on an expense report. Approvals run in Workflow Manager V2, so these are its
// own calls; only its refusals are said in Expense Hub's words.
import { ApiError } from '../../../services/api/apiClient.js'
import { wf2Service } from '../../workflow-manager-v2/wf2Service.js'

const REFUSALS = Object.freeze({
  STALE_RECORD:
    'This report changed after you opened it. Check the latest version, then try again.',
  TASK_CLOSED: 'This step was already decided. The latest version is shown now.',
  REQUEST_CLOSED: 'This report is no longer in approval. The latest version is shown now.',
  NOT_YOUR_TASK: 'This report is not waiting for you any more.',
  WAITING_FOR_INFORMATION:
    'Someone was asked a question about this report. You can decide once it is answered.',
  OWN_REQUEST: 'You cannot decide your own report.',
})

const inWords = (operation) =>
  operation.catch((error) => {
    const message = REFUSALS[error?.code]
    throw message ? new ApiError(message, { code: error.code, status: error.status }) : error
  })

export const createRequestActions = (wf2 = wf2Service) =>
  Object.freeze({
    /** `task`: report.workflow.myTask; `action`: APPROVE or REJECT (needs a comment). */
    decide: (task, action, comment) =>
      inWords(
        wf2.decide(task.taskId, {
          action,
          comment: comment?.trim() || null,
          rowVersion: task.rowVersion,
        }),
      ),
    /** Answers an approver's question; `question`: report.workflow.question. */
    answer: (question, answer) =>
      inWords(wf2.answerInfo(question.rfiId, { answer, rowVersion: question.rowVersion })),
    /** Takes the claimant's own request back; `request`: report.workflow.current. */
    withdraw: (request, comment) =>
      inWords(wf2.cancelRequest(request.instanceId, { comment, rowVersion: request.rowVersion })),
  })

export const requestActions = createRequestActions()
